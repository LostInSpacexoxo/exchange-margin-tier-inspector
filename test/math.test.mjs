import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectTier, inspect, compare, maxNotional } from '../dist/index.js'

const market = {
  exchange: 'bybit',
  symbol: 'BTC/USDT',
  instrument: 'BTCUSDT',
  markPrice: '100',
  maxLeverage: '20',
  marginMode: 'isolated',
  status: 'available',
  note: null,
  tiers: [
    {
      exchange: 'bybit',
      symbol: 'BTC/USDT',
      tier: 1,
      notionalFloor: '0',
      notionalCap: '1000',
      maxLeverage: '20',
      initialMarginRate: '0.05',
      maintenanceMarginRate: '0.01',
      maintenanceAmount: null,
    },
    {
      exchange: 'bybit',
      symbol: 'BTC/USDT',
      tier: 2,
      notionalFloor: '1000',
      notionalCap: '5000',
      maxLeverage: '5',
      initialMarginRate: '0.2',
      maintenanceMarginRate: '0.02',
      maintenanceAmount: '10',
    },
  ],
}
const position = { entry: '100', notional: '1000', side: 'long', leverage: '10' }
test('selects by exact quote notional, respecting shared boundaries and gaps', () => {
  assert.equal(selectTier(market.tiers, '1000').tier, 1)
  assert.equal(selectTier(market.tiers, '1000.000000000000001').tier, 2)
  assert.equal(selectTier(market.tiers, '5001'), null)
  assert.equal(selectTier(market.tiers.slice(1), '900'), null)
  assert.equal(maxNotional(market.tiers, '10'), '1000')
  assert.equal(maxNotional(market.tiers, '5'), '5000')
  assert.equal(maxNotional(market.tiers, '21'), '0')
  assert.equal(maxNotional([{ ...market.tiers[0], notionalCap: null }], '5'), null)
})
test('linear liquidation with maintenance on liquidation notional', () => {
  const long = inspect(market, position)
  assert.equal(long.initialMargin, '100')
  assert.equal(long.maintenanceMargin, '10')
  assert.equal(long.liquidationPrice, '90.909090909090909091')
  assert.equal(long.distancePct, '9.090909090909090909')
  const short = inspect(market, { side: 'short', size: '10', entry: '100', leverage: '10' })
  assert.equal(short.liquidationPrice, '108.910891089108910891')
  assert.equal(short.distancePct, '8.910891089108910891')
  assert.equal(compare(market).minMaintenanceRate, '0.01')
})
test('deducts maintenance amount and respects the leverage ceiling', () => {
  const large = { ...position, notional: '2000' }
  const result = inspect(market, { ...large, leverage: '5' })
  assert.equal(result.maintenanceMargin, '30')
  assert.equal(result.liquidationPrice, '81.122448979591836735')
  assert.equal(inspect(market, large).liquidationPrice, null)
  assert.equal(inspect(market, large).maxPositionNotional, '1000')
  assert.match(inspect(market, large).note, /leverage/i)
  assert.match(inspect(market, { ...large, notional: '6000' }).note, /outside/i)
})
test('no guesses when a schedule or mark is unavailable', () => {
  const missing = inspect(
    { ...market, tiers: [], status: 'unavailable', note: 'Private schedule' },
    position,
  )
  assert.equal(missing.initialMargin, '100')
  assert.equal(missing.maintenanceMargin, null)
  assert.equal(missing.maxPositionNotional, null)
  assert.equal(missing.liquidationPrice, null)
  assert.equal(missing.note, 'Private schedule')
  assert.equal(inspect({ ...market, markPrice: null }, position).distancePct, null)
})
test('validates input without floating-point coercion', () => {
  for (const bad of [
    { side: 'flat' },
    { leverage: '0.5' },
    { entry: '1e50000' },
    { notional: '0' },
    { size: '2' },
    { entry: 'NaN' },
    { entry: 1.2 },
  ])
    assert.throws(() => inspect(market, { ...position, ...bad }))
  assert.equal(
    inspect(market, { side: 'long', size: '0.1', entry: '0.2', leverage: '2' }).initialMargin,
    '0.01',
  )
})

test('lower bounds are inclusive and a finite Kraken position cap is reachable', () => {
  const levels = market.tiers.map((t) => ({ ...t, exchange: 'kraken' }))
  assert.equal(selectTier(levels, '1000').tier, 2)
  assert.equal(selectTier(levels, '5000').tier, 2)
  assert.equal(selectTier(levels, '5000.01'), null)
  assert.equal(selectTier(levels, '0'), null)
})
