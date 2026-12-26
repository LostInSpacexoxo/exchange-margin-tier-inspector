import { USDMClient } from 'binance'
import { FuturesClient } from 'kucoin-api'
import { CBAdvancedTradeGlobalClient } from 'coinbase-api'
import type { Market } from '../model.js'
import { required, unavailable, value } from './normalize.js'

export async function kucoin(m: Market, base: string) {
  const symbol = (m.instrument = (base === 'BTC' ? 'XBT' : base) + 'USDTM')
  const { data } = await new FuturesClient().getSymbol({ symbol })
  if (data.symbol !== symbol || data.expireDate != null) throw new Error('Missing perpetual')
  m.markPrice = value(data.markPrice)
  m.maxLeverage = value(data.maxLeverage)
  m.contractSize = value(data.multiplier)
  m.tickSize = value(data.tickSize)
  m.contractInitialRate = value(data.initialMargin)
  m.contractMaintenanceRate = value(data.maintainMargin)
  unavailable(m, 'Risk levels require authentication')
}

export async function coinbase(m: Market, base: string) {
  const instrument_name = (m.instrument = base + '_USDC-PERPETUAL')
  const client = new CBAdvancedTradeGlobalClient()
  const [info, ticker] = await Promise.all([
    client.getInstrument({ instrument_name }).catch(() => null),
    client.getTicker({ instrument_name }).catch(() => null),
  ])
  if (info?.instrument_name === instrument_name) {
    m.maxLeverage = value(info.max_leverage)
    m.contractSize = value(info.contract_size)
    m.tickSize = value(info.tick_size)
  }
  if (ticker?.instrument_name === instrument_name) m.markPrice = value(ticker.mark_price)
  if (!m.markPrice && !m.tickSize) throw new Error('Missing perpetual')
  unavailable(m, 'No public tier schedule in Global market data')
}

export async function binance(m: Market, base: string) {
  const symbol = (m.instrument = base + 'USDT')
  const client = new USDMClient()
  const [info, mark] = await Promise.all([
    client.getExchangeInfo().catch(() => null),
    client.getMarkPrice({ symbol }).catch(() => null),
  ])
  const contract = info?.symbols.find((x) => x.symbol === symbol && x.contractType === 'PERPETUAL')
  const filter = contract?.filters.find((x) => x.filterType === 'PRICE_FILTER')
  if (filter && 'tickSize' in filter) m.tickSize = required(filter.tickSize)
  if (mark?.symbol === symbol) m.markPrice = value(mark.markPrice)
  if (!contract && !m.markPrice) throw new Error('Missing perpetual')
  unavailable(m, 'Leverage brackets require authentication')
}
