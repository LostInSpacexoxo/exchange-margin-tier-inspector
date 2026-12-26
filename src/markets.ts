import { exchanges, positive, type Market, type Exchange, type MarginMode } from './model.js'
import { binance, coinbase, kucoin } from './adapters/metadata.js'
import { bybit, bitget, gateio, okx } from './adapters/limits.js'
import { hyperliquid, kraken, htx } from './adapters/schedules.js'

const adapters = { gateio, kucoin, coinbase, hyperliquid, kraken, htx, binance, bybit, okx, bitget }
export interface MarketOptions {
  exchanges?: readonly Exchange[]
  marginMode?: MarginMode
  leverage?: string
}

export async function fetchMarkets(symbol: string, options: MarketOptions = {}): Promise<Market[]> {
  symbol = symbol.toUpperCase()
  if (!/^[A-Z0-9]{1,24}\/USDT$/.test(symbol)) throw new Error('Expected symbol BASE/USDT')
  const base = symbol.slice(0, -5)
  const selected = options.exchanges ?? exchanges
  if (!selected.length || selected.some((e) => !exchanges.includes(e)))
    throw new Error('Invalid exchange selection')
  const marginMode = options.marginMode ?? 'isolated'
  if (marginMode !== 'isolated' && marginMode !== 'cross')
    throw new Error('margin-mode must be isolated or cross')
  const leverage = positive(options.leverage ?? '5', 'leverage')
  if (leverage.lt(1)) throw new Error('leverage must be at least 1')
  return Promise.all(
    [...new Set(selected)].map(async (exchange) => {
      const market: Market = {
        exchange,
        symbol,
        instrument: '',
        marginMode,
        markPrice: null,
        maxLeverage: null,
        contractSize: null,
        tickSize: null,
        scheduleLeverage: null,
        contractInitialRate: null,
        contractMaintenanceRate: null,
        status: 'error',
        note: null,
        tiers: [],
      }
      try {
        await adapters[exchange](market, base, leverage.toFixed())
      } catch {
        // SDK errors can contain raw request config. Only expose a bounded diagnostic.
        market.status = 'error'
        market.note =
          market.markPrice || market.contractSize
            ? 'Public tier request or normalization failed'
            : 'Public market data failed or instrument missing'
      }
      if (market.markPrice === '0') market.markPrice = null
      return market
    }),
  )
}
