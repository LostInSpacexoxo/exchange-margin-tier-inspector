import { D, display, type Market, type Tier } from '../model.js'

type Numeric = string | number
export function value(raw: Numeric | null | undefined) {
  if (raw == null || raw === '') return null
  const v = new D(raw)
  if (!v.isFinite() || v.lt(0)) throw new Error('Invalid public numeric field')
  return v.toFixed()
}

export function required(raw: Numeric | null | undefined) {
  const result = value(raw)
  if (result === null) throw new Error('Missing public numeric field')
  return result
}

export interface Band {
  floor?: Numeric
  cap?: Numeric | null
  leverage?: Numeric
  initial?: Numeric
  maintenance: Numeric
  deduction?: Numeric | null
}

export function schedule(m: Market, bands: Band[]) {
  if (!bands.length) throw new Error('Empty public schedule')
  const lowerBounds = m.exchange === 'hyperliquid' || m.exchange === 'kraken'
  const key = lowerBounds ? 'floor' : 'cap'
  for (const band of bands) {
    if (lowerBounds) required(band.floor)
    else if (m.exchange !== 'htx' || band.cap !== null) required(band.cap)
  }
  bands.sort((a, b) => {
    if (a[key] == null) return 1
    if (b[key] == null) return -1
    return new D(required(a[key])).cmp(required(b[key]))
  })
  const tiers: Tier[] = []
  for (const [i, b] of bands.entries()) {
    const floor = required(b.floor ?? (i === 0 ? '0' : tiers[i - 1]?.notionalCap))
    const cap = value(b.cap === undefined ? bands[i + 1]?.floor : b.cap)
    const published = required(b.leverage ?? display(new D(1).div(required(b.initial))))
    const leverage = m.maxLeverage ? D.min(m.maxLeverage, published).toFixed() : published
    const initial = required(b.initial ?? display(new D(1).div(leverage)))
    const maintenance = required(b.maintenance)
    const previousCap = tiers.at(-1)?.notionalCap
    if (
      (cap !== null && new D(cap).lte(floor)) ||
      (i > 0 && (previousCap == null || new D(floor).lt(previousCap))) ||
      new D(leverage).lt(1) ||
      new D(initial).lte(0) ||
      new D(initial).gt(1) ||
      new D(maintenance).gte(1)
    )
      throw new Error('Invalid public schedule')
    tiers.push({
      exchange: m.exchange,
      symbol: m.symbol,
      tier: i + 1,
      notionalFloor: floor,
      notionalCap: cap,
      maxLeverage: leverage,
      initialMarginRate: initial,
      maintenanceMarginRate: maintenance,
      maintenanceAmount: value(b.deduction),
    })
  }
  m.tiers = tiers
  m.maxLeverage ??= D.max(...tiers.map((t) => t.maxLeverage)).toFixed()
  m.status = 'available'
}

export function unavailable(m: Market, reason: string) {
  m.status = 'unavailable'
  m.note = reason
}
