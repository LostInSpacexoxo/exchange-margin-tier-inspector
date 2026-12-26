import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { formatRows } from '../dist/index.js'

test('CSV escapes headers, quotes, delimiters and embedded lines, JSON preserves nulls and decimals', () => {
  const rows = [
    { 'a,b': 'one "two"\nthree', cap: null },
    { 'a,b': '0.000000000000001', cap: '12' },
  ]
  assert.equal(
    formatRows(rows, 'csv'),
    '"a,b",cap\r\n"one ""two""\nthree",\r\n0.000000000000001,12',
  )
  assert.deepEqual(JSON.parse(formatRows(rows, 'json')), rows)
  assert.match(formatRows(rows, 'table'), /cap/)
})
function cli(...args) {
  return execFileSync(
    process.execPath,
    ['--import', './test/preload.mjs', 'dist/cli.js', ...args],
    { encoding: 'utf8', stdio: 'pipe' },
  ).trimEnd()
}
const btc = ['--symbol', 'BTC/USDT', '--exchanges', 'bitget']
test('offline help and exchange list', () => {
  assert.match(cli('--help'), /inspect/)
  assert.equal(JSON.parse(cli('exchanges', '--json')).length, 10)
})
test('real CLI parses fixture tiers, inspect and compare', () => {
  const tiers = JSON.parse(cli('tiers', ...btc, '--format', 'json'))
  assert.equal(tiers[1].notionalCap, '200000')
  assert.equal(tiers[0].maxLeverage, '20')
  const result = cli(
    'inspect',
    ...btc,
    '--side',
    'long',
    '--leverage',
    '10',
    '--entry',
    '100',
    '--notional',
    '1000',
  )
  assert.match(result, /90\.90909091/)
  const [short] = JSON.parse(
    cli(
      'inspect',
      ...btc,
      '--side',
      'short',
      '--leverage',
      '10',
      '--entry',
      '100',
      '--size',
      '10',
      '--margin-mode',
      'cross',
      '--json',
    ),
  )
  assert.equal(short.liquidationPrice, '108.910891089108910891')
  assert.equal(short.marginMode, 'cross')
  const csv = cli('compare', ...btc, '--csv')
  assert.match(csv, /minMaintenanceRate/)
  assert.match(csv, /bitget,BTC\/USDT,BTCUSDT/)
})
test('invalid input fails before requests', () => {
  for (const args of [
    ['inspect', ...btc],
    ['tiers', '--symbol', '../USDT'],
    ['compare', ...btc, '--side', 'short'],
    ['tiers', ...btc, '--format', 'xml'],
    ['tiers', ...btc, '--exchanges', 'other'],
  ]) {
    assert.throws(
      () => cli(...args),
      (error) => error.status === 1 && error.stderr.includes('Error:'),
    )
  }
})

test('all-venue comparison retains unsupported schedules and marks', () => {
  const rows = JSON.parse(cli('compare', '--symbol', 'BTC/USDT', '--json'))
  assert.equal(rows.length, 10)
  const missing = rows.filter((r) => r.status === 'unavailable')
  assert.deepEqual(
    missing.map((r) => r.exchange),
    ['kucoin', 'coinbase', 'binance'],
  )
  assert.ok(missing.every((r) => r.note && r.markPrice === '100' && r.liquidationPrice === null))
  assert.equal(rows.filter((r) => r.distancePct).length, 7)
})
