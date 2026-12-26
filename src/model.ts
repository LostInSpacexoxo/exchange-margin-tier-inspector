import { Decimal } from 'decimal.js'

export const D = Decimal.clone({ precision: 80 })
export const exchanges = [
  'gateio',
  'kucoin',
  'coinbase',
  'hyperliquid',
  'kraken',
  'htx',
  'binance',
  'bybit',
  'okx',
  'bitget',
] as const
export type Exchange = (typeof exchanges)[number]
export type MarginMode = 'isolated' | 'cross'

export interface Tier {
  exchange: Exchange
  symbol: string
  tier: number
  notionalFloor: string
  notionalCap: string | null
  maxLeverage: string
  initialMarginRate: string
  maintenanceMarginRate: string
  maintenanceAmount: string | null
}

export interface Market {
  exchange: Exchange
  symbol: string
  instrument: string
  marginMode: MarginMode
  markPrice: string | null
  maxLeverage: string | null
  contractSize: string | null
  tickSize: string | null
  scheduleLeverage: string | null
  contractInitialRate: string | null
  contractMaintenanceRate: string | null
  status: 'available' | 'unavailable' | 'error'
  note: string | null
  tiers: Tier[]
}

export type Position = {
  side: 'long' | 'short'
  entry: string
  leverage: string
} & ({ notional: string; size?: never } | { size: string; notional?: never })

export function positive(value: string, name: string) {
  if (typeof value !== 'string' || !/^\d{1,20}(?:\.\d{1,18})?$/.test(value) || !new D(value).gt(0))
    throw new Error(`${name} must be a positive decimal string`)
  return new D(value)
}

export function display(value: Decimal) {
  const rounded = value.toDecimalPlaces(18)
  return rounded.isZero() && !value.isZero()
    ? value.toSignificantDigits(18).toFixed()
    : rounded.toFixed()
}
