#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { exchanges, type Exchange, type Position } from './model.js'
import { compare, inspect, validatePosition } from './math.js'
import { formatRows, tierRows } from './output.js'

const help = `margin-tier-inspector — public linear perpetual risk and liquidation estimates

  margin-tier-inspector exchanges
  margin-tier-inspector tiers --symbol BTC/USDT [--leverage 5]
  margin-tier-inspector inspect --symbol BTC/USDT --side long --leverage 10 --entry 100 --notional 1000
  margin-tier-inspector compare --symbol BTC/USDT

  --exchanges NAME,...     Default: all ten venues
  --format table|csv|json  Table by default. Also --csv or --json
  --margin-mode isolated|cross   Default: isolated. Cross assumes no extra equity
  --size BASE              Alternative to --notional USD for inspect
  --side long|short        Position direction for inspect
  --help, -h               Show this help without network access

Compare uses a 5x long of 1000 quote units at each mark. Prices are estimates only.
See README for USD and USDC equivalents, fees and tier assumptions.`

async function main(args: string[]) {
  if (!args.length || args.includes('--help') || args.includes('-h')) return console.log(help)
  const { positionals, values: v } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      symbol: { type: 'string' },
      exchanges: { type: 'string' },
      format: { type: 'string' },
      csv: { type: 'boolean' },
      json: { type: 'boolean' },
      'margin-mode': { type: 'string' },
      side: { type: 'string' },
      leverage: { type: 'string' },
      entry: { type: 'string' },
      size: { type: 'string' },
      notional: { type: 'string' },
    },
  })
  const [command] = positionals
  if (
    positionals.length !== 1 ||
    !command ||
    !['tiers', 'inspect', 'compare', 'exchanges'].includes(command)
  )
    throw new Error('Expected tiers, inspect, compare or exchanges')
  if ([v.format, v.json, v.csv].filter((x) => x !== undefined).length > 1)
    throw new Error('Choose one output format')
  const format = v.format ?? (v.json ? 'json' : v.csv ? 'csv' : 'table')
  if (format !== 'json' && format !== 'csv' && format !== 'table')
    throw new Error('Expected table, json or csv')
  const allowed = ['format', 'csv', 'json']
  if (command !== 'exchanges') allowed.push('symbol', 'exchanges', 'margin-mode')
  if (command === 'tiers' || command === 'inspect') allowed.push('leverage')
  if (command === 'inspect') allowed.push('size', 'notional', 'side', 'entry')
  for (const option of Object.keys(v))
    if (!allowed.includes(option)) throw new Error(`Unexpected --${option} for ${command}`)
  if (command === 'exchanges')
    return console.log(
      formatRows(
        exchanges.map((exchange) => ({ exchange })),
        format,
      ),
    )
  if (!v.symbol) throw new Error('Missing --symbol')
  const marginMode = v['margin-mode'] ?? 'isolated'
  if (marginMode !== 'isolated' && marginMode !== 'cross')
    throw new Error('Expected isolated or cross')
  let position: Position | undefined
  if (command === 'inspect') {
    if (v.side !== 'long' && v.side !== 'short') throw new Error('Expected --side long or short')
    if (!v.entry || !v.leverage) throw new Error('Missing --entry or --leverage')
    if ((v.notional === undefined) === (v.size === undefined))
      throw new Error('Choose --size or --notional')
    position = {
      side: v.side,
      entry: v.entry,
      leverage: v.leverage,
      ...(v.size !== undefined ? { size: v.size } : { notional: v.notional! }),
    }
    validatePosition(position)
  }
  const selected = v.exchanges?.split(',').map((name) => name.trim().toLowerCase()) as
    Exchange[] | undefined
  const { fetchMarkets } = await import('./markets.js')
  const markets = await fetchMarkets(v.symbol, {
    exchanges: selected,
    marginMode,
    leverage: v.leverage,
  })
  const rows = position
    ? markets.map((m) => inspect(m, position))
    : command === 'compare'
      ? markets.map((m) => compare(m))
      : markets.flatMap(tierRows)
  console.log(formatRows(rows, format))
  if (markets.every((m) => m.status === 'error')) process.exitCode = 1
}

main(process.argv.slice(2)).catch((error) => {
  console.error('Error:', error instanceof Error ? error.message : 'Inspection failed')
  process.exitCode = 1
})
