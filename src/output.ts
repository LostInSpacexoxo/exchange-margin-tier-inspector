import { D, type Market } from './model.js'

export function tierRows(market: Market): Row[] {
  const { tiers, ...info } = market
  if (!tiers.length)
    return [
      {
        ...info,
        tier: null,
        notionalFloor: null,
        notionalCap: null,
        initialMarginRate: null,
        maintenanceMarginRate: null,
        maintenanceAmount: null,
      },
    ]
  return tiers.map((t) => ({ ...info, ...t }))
}

export type Format = 'table' | 'csv' | 'json'
type Cell = string | number | null
type Row = Record<string, Cell>
const labels: Record<string, string> = {
  exchange: 'Exchange',
  instrument: 'Instrument',
  markPrice: 'Mark',
  contractSize: 'Contract',
  tickSize: 'Tick',
  scheduleLeverage: 'Ladder x',
  maxLeverage: 'Max x',
  tier: 'Tier',
  notionalFloor: 'Floor',
  notionalCap: 'Cap',
  initialMarginRate: 'IMR',
  maintenanceMarginRate: 'MMR',
  maintenanceAmount: 'Deduction',
  minMaintenanceRate: 'Min MMR',
  initialMargin: 'IM',
  maintenanceMargin: 'MM',
  maxPositionNotional: 'Max notional',
  liquidationPrice: 'Liq. est.',
  distancePct: 'Dist. %',
  status: 'Tiers',
  side: 'Side',
  leverage: 'Lev',
  notional: 'Notional',
  note: 'Note',
}
function compact(cell: Cell | undefined) {
  if (cell == null) return '-'
  const text = String(cell)
  if (!/^\d+\.\d{9,}$/.test(text)) return text
  const value = new D(text)
  const rounded = value.toDecimalPlaces(8)
  return rounded.isZero() ? value.toSignificantDigits(6).toFixed() : rounded.toFixed()
}
function csv(value: Cell | undefined) {
  const str = String(value ?? '')
  return /[",\r\n]/.test(str) ? '"' + str.replaceAll('"', '""') + '"' : str
}

export function formatRows(rows: readonly Row[], format: Format = 'table') {
  if (format === 'json') return JSON.stringify(rows, null, 2)
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  if (format === 'csv')
    return [keys, ...rows.map((row) => keys.map((k) => row[k]))]
      .map((line) => line.map(csv).join(','))
      .join('\r\n')
  const hidden = keys.includes('minMaintenanceRate')
    ? ['side', 'leverage', 'notional', 'tickSize', 'contractSize', 'scheduleLeverage']
    : keys.includes('initialMargin')
      ? ['tickSize', 'contractSize', 'scheduleLeverage']
      : []
  const columns = Object.keys(labels).filter(
    (k) => !hidden.includes(k) && keys.includes(k) && rows.some((r) => r[k] != null),
  )
  const visible = columns.length ? columns : keys
  const lines = [
    visible.map((k) => labels[k] ?? k),
    ...rows.map((row) => visible.map((k) => compact(row[k]))),
  ]
  const widths = visible.map((_, i) => Math.max(...lines.map((line) => line[i]?.length ?? 0)))
  return lines
    .map((line) =>
      line
        .map((cell, i) => cell.padEnd(widths[i] ?? 0))
        .join('  ')
        .trimEnd(),
    )
    .join('\n')
}
