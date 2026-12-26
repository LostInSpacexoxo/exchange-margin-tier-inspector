import { D, display, positive, type Market, type Position, type Tier } from './model.js'

export function selectTier(tiers: readonly Tier[], notional: string) {
  const n = new D(notional)
  if (!n.isFinite() || n.lte(0)) return null
  // Lower-bound schedules change at the threshold. Other venues publish inclusive caps.
  return (
    tiers.find(
      (t) =>
        n.gte(t.notionalFloor) &&
        (t.notionalCap === null ||
          (t.exchange === 'hyperliquid' || (t.exchange === 'kraken' && t !== tiers.at(-1))
            ? n.lt(t.notionalCap)
            : n.lte(t.notionalCap))),
    ) ?? null
  )
}

export function maxNotional(tiers: readonly Tier[], leverage: string) {
  if (!tiers.length) return null
  const requested = positive(leverage, 'leverage')
  if (requested.lt(1)) throw new Error('leverage must be at least 1')
  let limit = new D(0)
  for (const tier of tiers) {
    if (requested.gt(tier.maxLeverage)) continue
    if (tier.notionalCap === null) return null
    limit = D.max(limit, tier.notionalCap)
  }
  return limit.toFixed()
}

export function validatePosition(p: Position) {
  if (p.side !== 'long' && p.side !== 'short') throw new Error('side must be long or short')
  if ((p.notional === undefined) === (p.size === undefined))
    throw new Error('Specify exactly one of notional or size')
  const entry = positive(p.entry, 'entry')
  const leverage = positive(p.leverage, 'leverage')
  if (leverage.lt(1)) throw new Error('leverage must be at least 1')
  const notional =
    p.notional === undefined
      ? positive(p.size, 'size').mul(entry)
      : positive(p.notional, 'notional')
  return { entry, leverage, notional }
}

export function inspect(market: Market, position: Position) {
  const { entry, leverage, notional } = validatePosition(position)
  if (market.scheduleLeverage && !leverage.eq(market.scheduleLeverage))
    throw new Error('Fetch this schedule at the requested leverage')
  const { tiers, ...info } = market
  const tier = selectTier(tiers, notional.toFixed())
  const initial = notional.div(leverage)
  const maxPositionNotional = maxNotional(tiers, position.leverage)
  const maintenance = tier
    ? D.max(0, notional.mul(tier.maintenanceMarginRate).minus(tier.maintenanceAmount ?? 0))
    : null
  let note = info.note
  let price = null
  if (tiers.length && !tier) note = 'Position outside published tiers'
  else if (leverage.gt(tier?.maxLeverage ?? market.maxLeverage ?? leverage))
    note = [note, 'Leverage exceeds published maximum'].filter(Boolean).join('. ')
  else if (tier && maintenance) {
    // Solve initial + side * size * (P - entry) = size * P * rate - deduction.
    const sign = position.side === 'long' ? 1 : -1
    const equity = initial.plus(tier.maintenanceAmount ?? 0)
    const estimate = entry
      .mul(notional.minus(equity.mul(sign)))
      .div(notional.mul(new D(1).minus(new D(tier.maintenanceMarginRate).mul(sign))))
    if (estimate.gt(0) && maintenance.lt(initial)) price = estimate
    else note = 'No positive liquidation threshold or insufficient initial margin'
  }
  const distance =
    price && info.markPrice ? price.minus(info.markPrice).abs().div(info.markPrice).mul(100) : null
  return {
    ...info,
    side: position.side,
    entry: entry.toFixed(),
    leverage: leverage.toFixed(),
    size: display(notional.div(entry)),
    notional: notional.toFixed(),
    tier: tier?.tier ?? null,
    tierMaxLeverage: tier?.maxLeverage ?? null,
    maintenanceMarginRate: tier?.maintenanceMarginRate ?? null,
    initialMargin: display(initial),
    maintenanceMargin: maintenance ? display(maintenance) : null,
    maxPositionNotional,
    liquidationPrice: price ? display(price) : null,
    distancePct: distance ? display(distance) : null,
    note,
  }
}

export function compare(market: Market, position?: Position) {
  const { tiers, ...info } = market
  const reference =
    position ??
    (market.markPrice
      ? ({
          side: 'long',
          entry: market.markPrice,
          leverage: market.scheduleLeverage ?? '5',
          notional: '1000',
        } as const)
      : null)
  const result = reference ? inspect(market, reference) : null
  return {
    ...info,
    minMaintenanceRate: tiers.length
      ? D.min(...tiers.map((t) => t.maintenanceMarginRate)).toFixed()
      : null,
    side: result?.side ?? null,
    entry: result?.entry ?? null,
    notional: result?.notional ?? null,
    leverage: result?.leverage ?? null,
    liquidationPrice: result?.liquidationPrice ?? null,
    distancePct: result?.distancePct ?? null,
    note: result?.note ?? info.note,
  }
}
