import { RestClient as Gate } from 'gateio-api'
import { RestClient as Okx } from 'okx-api'
import { RestClientV2 } from 'bitget-api'
import { RestClientV5 } from 'bybit-api'
import { D, type Market } from '../model.js'
import { required, schedule, value, type Band } from './normalize.js'

export async function gateio(m: Market, base: string) {
  const contract = (m.instrument = base + '_USDT')
  const client = new Gate()
  const params = { settle: 'usdt', contract } as const
  const [info, tiers] = await Promise.all([
    client.getFuturesContract(params).catch(() => null),
    client.getRiskLimitTiers(params).catch(() => null),
  ])
  if (info?.name === contract) {
    m.markPrice = value(info.mark_price)
    m.maxLeverage = value(info.leverage_max)
    m.contractSize = value(info.quanto_multiplier)
    m.tickSize = value(info.order_price_round)
  }
  schedule(
    m,
    (tiers ?? [])
      .filter((t) => !t.contract || t.contract === contract)
      .map((t) => ({
        cap: t.risk_limit,
        leverage: t.leverage_max,
        initial: t.initial_rate,
        maintenance: t.maintenance_rate,
        deduction: 'deduction' in t && t.deduction != null ? String(t.deduction) : null,
      })),
  )
}

export async function bitget(m: Market, base: string) {
  const symbol = (m.instrument = base + 'USDT')
  const client = new RestClientV2()
  const params = { productType: 'USDT-FUTURES', symbol } as const
  const [ticker, tiers] = await Promise.all([
    client.getFuturesTicker(params).catch(() => null),
    client.getFuturesPositionTier(params).catch(() => null),
  ])
  m.markPrice = value(ticker?.data.find((t) => t.symbol === symbol)?.markPrice)
  schedule(
    m,
    (tiers?.data ?? [])
      .filter((t) => t.symbol === symbol)
      .map((t) => ({
        floor: t.startUnit,
        cap: t.endUnit,
        leverage: t.leverage,
        maintenance: t.keepMarginRate,
      })),
  )
}

export async function bybit(m: Market, base: string) {
  const symbol = (m.instrument = base + 'USDT')
  const client = new RestClientV5()
  const params = { category: 'linear', symbol } as const
  const [ticker, info] = await Promise.all([
    client.getTickers(params).catch(() => null),
    client.getInstrumentsInfo(params).catch(() => null),
  ])
  m.markPrice = value(ticker?.result?.list?.find((t) => t.symbol === symbol)?.markPrice)
  const contract = info?.result?.list?.find((t) => t.symbol === symbol)
  m.maxLeverage = value(contract?.leverageFilter?.maxLeverage)
  m.tickSize = value(contract?.priceFilter?.tickSize)
  const bands: Band[] = []
  const cursors = new Set<string>()
  let cursor: string | undefined
  do {
    const page = await client.getRiskLimit({ ...params, ...(cursor ? { cursor } : {}) })
    if (page.retCode !== 0) throw new Error('Risk limit request failed')
    for (const t of page.result.list) {
      if (t.symbol === symbol)
        bands.push({
          cap: t.riskLimitValue,
          leverage: t.maxLeverage,
          initial: t.initialMargin,
          maintenance: t.maintenanceMargin,
          deduction: t.mmDeduction,
        })
    }
    cursor =
      'nextPageCursor' in page.result && typeof page.result.nextPageCursor === 'string'
        ? page.result.nextPageCursor
        : undefined
    if (cursor && cursors.has(cursor)) throw new Error('Repeated risk limit cursor')
    if (cursor) cursors.add(cursor)
  } while (cursor)
  schedule(m, bands)
}

// The SDK currently types public OKX mark and position tier responses as any[].
interface OkxTier {
  instFamily?: string
  minSz: string
  maxSz: string
  maxLever: string
  imr: string
  mmr: string
}
export async function okx(m: Market, base: string) {
  const instFamily = base + '-USDT'
  const instId = (m.instrument = instFamily + '-SWAP')
  const client = new Okx()
  const params = { instType: 'SWAP', instId } as const
  const [info, marks, tiers] = await Promise.all([
    client.getInstruments(params).catch(() => null),
    client.getMarkPrice(params).catch(() => null),
    client
      .getPositionTiers({ instType: 'SWAP', instFamily, tdMode: m.marginMode })
      .catch(() => null),
  ])
  const mark: { markPx: string } | undefined = marks?.find((t) => t.instId === instId)
  m.markPrice = value(mark?.markPx)
  const contract = info?.find((t) => t.instId === instId)
  if (!contract || contract.ctValCcy !== base) throw new Error('Missing linear contract')
  m.tickSize = value(contract.tickSz)
  m.maxLeverage = value(contract.lever)
  m.contractSize = required(contract.ctVal)
  const unit = new D(m.contractSize).mul(required(m.markPrice))
  const rows: OkxTier[] = tiers ?? []
  schedule(
    m,
    rows
      .filter((t) => !t.instFamily || t.instFamily === instFamily)
      .map((t) => ({
        floor: unit.mul(t.minSz).toFixed(),
        cap: unit.mul(t.maxSz).toFixed(),
        leverage: t.maxLever,
        initial: t.imr,
        maintenance: t.mmr,
      })),
  )
}
