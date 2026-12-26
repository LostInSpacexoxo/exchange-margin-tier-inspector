import assert from 'node:assert/strict'
import { test } from 'node:test'
import nock from 'nock'
import { mockMarkets, mockBitget } from './fixtures.mjs'
import { RestClient as Gate } from 'gateio-api'
import { FuturesClient as Kucoin } from 'kucoin-api'
import { CBAdvancedTradeGlobalClient } from 'coinbase-api'
import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api'
import { DerivativesClient } from '@siebly/kraken-api'
import { FuturesClient as Htx } from '@siebly/htx-api'
import { USDMClient } from 'binance'
import { RestClientV5 } from 'bybit-api'
import { RestClient as Okx } from 'okx-api'
import { RestClientV2 } from 'bitget-api'
import { fetchMarkets, exchanges, inspect } from '../dist/index.js'

test('all ten real SDKs send only the expected public requests with default attribution', async (t) => {
  const methods = [
    [Gate, 'getRiskLimitTiers'],
    [Kucoin, 'getSymbol'],
    [CBAdvancedTradeGlobalClient, 'getInstrument'],
    [Hyperliquid, 'getPerpAssetContexts'],
    [DerivativesClient, 'getInstruments'],
    [Htx, 'getLinearSwapIsolatedAdjustFactor'],
    [USDMClient, 'getExchangeInfo'],
    [RestClientV5, 'getRiskLimit'],
    [Okx, 'getPositionTiers'],
    [RestClientV2, 'getFuturesPositionTier'],
  ]
  const spies = methods.map(([client, method]) => t.mock.method(client.prototype, method))
  const unexpected = []
  const record = () => unexpected.push('unmatched request')
  nock.emitter.on('no match', record)
  t.after(() => nock.emitter.off('no match', record))
  mockMarkets()
  const markets = await fetchMarkets('BTC/USDT')
  assert.deepEqual(nock.pendingMocks(), [])
  assert.deepEqual(unexpected, [])
  for (const spy of spies) assert.ok(spy.mock.callCount())
  assert.deepEqual(
    markets.map((m) => m.exchange),
    exchanges,
  )
  for (const market of markets) {
    const { exchange, status, tiers, markPrice } = market
    assert.equal(markPrice, '100', exchange)
    if (['kucoin', 'binance', 'coinbase'].includes(exchange)) {
      assert.equal(status, 'unavailable')
      assert.equal(tiers.length, 0)
      assert.ok(market.note)
    } else {
      assert.equal(status, 'available', exchange)
      assert.ok(
        inspect(market, { side: 'long', entry: '100', notional: '1000', leverage: '5' })
          .liquidationPrice,
      )
    }
  }
  const byName = Object.fromEntries(markets.map((m) => [m.exchange, m]))
  assert.equal(byName.hyperliquid.tiers[1].maintenanceAmount, '250')
  assert.equal(byName.bybit.tiers[1].maintenanceAmount, '50')
  assert.equal(byName.htx.tiers[0].maintenanceMarginRate, '0.01')
  assert.equal(byName.okx.tiers[0].notionalCap, '10000')
  assert.equal(byName.kraken.tiers[1].notionalCap, '10000')
  assert.equal(byName.binance.tickSize, '0.01')
  assert.equal(byName.coinbase.maxLeverage, '25')
})
test('keeps peer results and mark on tier endpoint failure', async () => {
  mockBitget()
  nock('https://api.gateio.ws')
    .get('/api/v4/futures/usdt/contracts/BTC_USDT')
    .reply(200, { name: 'BTC_USDT', mark_price: '123' })
    .get('/api/v4/futures/usdt/risk_limit_tiers')
    .query(true)
    .reply(503)
  const [gate, bitget] = await fetchMarkets('BTC/USDT', { exchanges: ['gateio', 'bitget'] })
  assert.equal(gate.markPrice, '123')
  assert.equal(gate.status, 'error')
  assert.equal(bitget.status, 'available')
})
