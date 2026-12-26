import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const cwd = mkdtempSync(join(tmpdir(), 'margin-tier-'))
function run(program, args, dir = cwd) {
  return execFileSync(program, args, { cwd: dir, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
}
try {
  const output = run('npm', ['pack', '--json', '--pack-destination', cwd], process.cwd())
  const [pack] = JSON.parse(output)
  const files = run('tar', ['-tzf', pack.filename]).trim().split('\n')
  for (const required of [
    'package.json',
    'README.md',
    'LICENSE',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/cli.js',
  ])
    assert.ok(files.includes('package/' + required), required)
  for (const file of files) {
    assert.match(
      file,
      /^package\/(?:package\.json|README\.md|LICENSE|dist\/(?:adapters\/)?[a-z-]+\.(?:js|d\.ts))$/,
    )
    const content = run('tar', ['-xOzf', pack.filename, file])
    assert.ok(!content.includes(process.cwd()), file)
    assert.doesNotMatch(
      content,
      /\/(?:home|workspace|Users|private\/tmp|tmp)\/|[a-z]:\\Users\\|BEGIN [\w ]*PRIVATE KEY|(?:password|api[_-]?key|secret|access[_-]?token)\s*["']?\s*[:=]\s*["']?\S+|(?:ghp_|npm_)[a-zA-Z0-9]{20,}/i,
      file,
    )
  }
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'smoke', private: true }))
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', './' + pack.filename])
  const help = run(join(cwd, 'node_modules', '.bin', 'margin-tier-inspector'), ['--help'])
  assert.match(help, /margin-tier-inspector inspect/)
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `import { exchanges, inspect, fetchMarkets, formatRows } from 'exchange-margin-tier-inspector'
 if (exchanges.length!==10 || [inspect,fetchMarkets,formatRows].some(f=>typeof f!=='function')) process.exit(1)`,
  ])
  console.log(
    pack.filename,
    files.length,
    'files checked. Installed CLI help and ESM import passed.',
  )
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
