import { RestClient } from '@siebly/hyperliquid-api'
import { DerivativesClient } from '@siebly/kraken-api'
import { FuturesClient } from '@siebly/htx-api'
import { D, display, type Market } from '../model.js'
import { required, schedule, unavailable, value, type Band } from './normalize.js'

export async function hyperliquid(m: Market, base: string) {
  m.instrument = base
  const client = new RestClient()
  const [meta, contexts] = await client.getPerpAssetContexts()
  const index = meta.universe.findIndex((t) => t.name === base && !t.isDelisted)
  const asset = meta.universe[index]
  if (!asset) throw new Error('Missing perpetual')
  m.markPrice = value(contexts[index]?.markPx)
  m.maxLeverage = value(asset.maxLeverage)
  if (m.marginMode === 'cross' && (asset.onlyIsolated || asset.marginMode)) {
    return unavailable(m, 'Isolated margin only')
  }
  const id = asset.marginTableId
  const table =
    meta.marginTables?.find(([key]) => key === id)?.[1] ?? (await client.getMarginTable({ id }))
  let previous = new D(0)
  let deduction = new D(0)
  const rows = [...table.marginTiers].sort((a, b) => new D(a.lowerBound).cmp(b.lowerBound))
  schedule(
    m,
    rows.map((t) => {
      const rate = new D(1).div(t.maxLeverage).div(2)
      deduction = deduction.plus(rate.minus(previous).mul(t.lowerBound))
      previous = rate
      return {
        floor: t.lowerBound,
        leverage: t.maxLeverage,
        maintenance: display(rate),
        deduction: display(deduction),
      }
    }),
  )
}

export async function kraken(m: Market, base: string) {
  const symbol = (m.instrument = 'PF_' + (base === 'BTC' ? 'XBT' : base) + 'USD')
  const client = new DerivativesClient()
  const [info, quote] = await Promise.all([
    client.getInstruments().catch(() => null),
    client.getTicker({ symbol }).catch(() => null),
  ])
  if (quote?.ticker.symbol === symbol) m.markPrice = value(quote.ticker.markPrice)
  const contract = info?.instruments.find((t) => t.symbol === symbol)
  if (!contract) throw new Error('Missing perpetual')
  m.tickSize = value(contract.tickSize)
  m.contractSize = value(contract.contractSize)
  const levels = contract.marginLevels ?? contract.retailMarginLevels
  if (!levels?.length) return unavailable(m, 'No margin levels published for this instrument')
  const unit = () => new D(required(m.markPrice)).mul(required(m.contractSize))
  const limit = contract.maxPositionSize ? unit().mul(contract.maxPositionSize) : null
  const bands: Band[] = levels
    .map((t) => ({
      floor: t.numNonContractUnits ?? unit().mul(required(t.contracts)).toFixed(),
      initial: t.initialMargin,
      maintenance: t.maintenanceMargin,
    }))
    .filter((t) => !limit || limit.gt(t.floor))
    .sort((a, b) => new D(a.floor).cmp(b.floor))
  const last = bands.at(-1)
  if (last && limit) last.cap = limit.toFixed()
  schedule(m, bands)
}

export async function htx(m: Market, base: string, leverage: string) {
  const contract_code = (m.instrument = base + '-USDT')
  const client = new FuturesClient()
  const params = { contract_code }
  const [info, marks, factors] = await Promise.all([
    client.getLinearSwapContractInfo(params).catch(() => null),
    client.getLinearSwapMarkKlines({ ...params, period: '1min', size: 1 }).catch(() => null),
    (m.marginMode === 'cross'
      ? client.getLinearSwapCrossAdjustFactor(params)
      : client.getLinearSwapIsolatedAdjustFactor(params)
    ).catch(() => null),
  ])
  m.markPrice = value(marks?.data[0]?.close)
  const contract = info?.data.find((t) => t.contract_code === contract_code)
  m.contractSize = value(contract?.contract_size)
  m.tickSize = value(contract?.price_tick)
  const list = factors?.data.find((t) => t.contract_code === contract_code)?.list
  if (!list?.length) throw new Error('Missing adjustment factors')
  m.maxLeverage = D.max(...list.map((t) => t.lever_rate)).toFixed()
  const group = list.find((t) => new D(leverage).eq(t.lever_rate))
  if (!group) return unavailable(m, 'No adjustment ladder for requested leverage')
  m.scheduleLeverage = leverage
  const unit = new D(required(m.contractSize)).mul(required(m.markPrice))
  // HTX factors are fractions of used margin for a particular leverage.
  schedule(
    m,
    group.ladders.map((t) => ({
      floor: unit.mul(t.min_size).toFixed(),
      cap: t.max_size == null ? null : unit.mul(t.max_size).toFixed(),
      leverage: required(m.maxLeverage),
      maintenance: display(new D(t.adjust_factor).div(leverage)),
    })),
  )
}
