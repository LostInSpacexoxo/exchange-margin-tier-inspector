import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

if (process.env.RUN_LIVE_TESTS !== '1') {
  console.error('Live exchange requests disabled. Explicitly set RUN_LIVE_TESTS=1 to opt in.')
  process.exit(1)
}
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' })
const { exchanges } = await import('../dist/index.js')
function run(command, ...args) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      ['dist/cli.js', command, '--symbol', 'BTC/USDT', '--json', ...args],
      { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
    ),
  )
}
const tiers = run('tiers', '--leverage', '5')
const entry = tiers.find((t) => t.markPrice)?.markPrice
assert.ok(entry, 'No BTC mark returned')
const estimates = run(
  'inspect',
  '--side',
  'long',
  '--leverage',
  '5',
  '--notional',
  '1000',
  '--entry',
  entry,
)
const failures = []
for (const name of exchanges) {
  const rows = tiers.filter((t) => t.exchange === name)
  const result = estimates.find((t) => t.exchange === name)
  console.log(
    name,
    rows[0]?.instrument,
    rows[0]?.markPrice,
    rows[0]?.status,
    rows[0]?.note ?? rows.length,
    result?.liquidationPrice ?? result?.note,
  )
  try {
    for (const snapshot of [rows[0], result]) {
      assert.ok(
        snapshot?.markPrice ||
          snapshot?.tickSize ||
          snapshot?.contractSize ||
          snapshot?.maxLeverage,
        'No public metadata or mark',
      )
      assert.notEqual(snapshot.status, 'error', snapshot.note)
      if (snapshot.status === 'unavailable') assert.ok(snapshot.note)
    }
    if (rows[0].status === 'available')
      assert.ok(rows.every((t) => t.tier && t.maxLeverage && t.maintenanceMarginRate))
    assert.equal(result.initialMargin, '200')
    if (result.status === 'available')
      assert.ok(result.liquidationPrice, 'Missing BTC liquidation estimate')
    else assert.equal(result.liquidationPrice, null)
  } catch (error) {
    failures.push(name + ' ' + error.message)
  }
}
assert.deepEqual(failures, [])
