import nock from 'nock'

nock.disableNetConnect()
const symbol = 'BTCUSDT'
const markPrice = '100'
const instId = 'BTC-USDT-SWAP'
const contract_code = 'BTC-USDT'
const instrument_name = 'BTC_USDC-PERPETUAL'
const level = {
  symbol,
  level: '1',
  startUnit: '0',
  endUnit: '50000',
  leverage: '20',
  keepMarginRate: '0.01',
}
const bitget = 'https://api.bitget.com'
export function mockBitget() {
  const api = nock(bitget, { reqheaders: { 'x-channel-api-code': 'hbnni' } })
  const query = { productType: 'USDT-FUTURES', symbol }
  api
    .get('/api/v2/mix/market/ticker')
    .query(query)
    .reply(200, { code: '00000', data: [{ symbol, markPrice }] })
  api
    .get('/api/v2/mix/market/query-position-lever')
    .query(query)
    .reply(200, {
      code: '00000',
      data: [
        level,
        {
          ...level,
          level: '2',
          startUnit: '50000',
          endUnit: '200000',
          leverage: '10',
          keepMarginRate: '0.02',
        },
      ],
    })
}

export function mockMarkets() {
  mockBitget()
  nock('https://api.gateio.ws', { reqheaders: { 'x-gate-channel-id': 'gateapinode' } })
    .get('/api/v4/futures/usdt/contracts/BTC_USDT')
    .reply(200, {
      name: 'BTC_USDT',
      mark_price: markPrice,
      leverage_max: '50',
      quanto_multiplier: '0.001',
    })
    .get('/api/v4/futures/usdt/risk_limit_tiers')
    .query({ contract: 'BTC_USDT' })
    .reply(200, [
      {
        deduction: '0',
        tier: 1,
        risk_limit: '20000',
        initial_rate: '0.02',
        maintenance_rate: '0.01',
        leverage_max: '50',
      },
    ])
  nock('https://api-futures.kucoin.com')
    .get('/api/v1/contracts/XBTUSDTM')
    .reply(200, {
      code: '200000',
      data: { symbol: 'XBTUSDTM', markPrice: 100, maxLeverage: 50, multiplier: 0.001 },
    })
  const cb = nock('https://drb.coinbase.com', { reqheaders: { 'user-agent': 'cbnode/1.4.0' } })
  for (const [method, result] of [
    ['public/get_instrument', { instrument_name, max_leverage: 25, tick_size: 0.1 }],
    ['public/ticker', { instrument_name, mark_price: 100 }],
  ]) {
    cb.post('/api/v2', {
      jsonrpc: '2.0',
      id: method === 'public/ticker' ? 2 : 1,
      method,
      params: { instrument_name },
    }).reply(200, (_uri, body) => ({ jsonrpc: '2.0', id: body.id, result }))
  }
  nock('https://api.hyperliquid.xyz', { reqheaders: { 'user-agent': '@siebly/hyperliquid-api' } })
    .post('/info', { type: 'metaAndAssetCtxs' })
    .reply(200, [
      {
        universe: [{ name: 'BTC', maxLeverage: 20, marginTableId: 73 }],
        marginTables: [
          [
            73,
            {
              marginTiers: [
                { lowerBound: '0', maxLeverage: 20 },
                { lowerBound: '10000', maxLeverage: 10 },
              ],
            },
          ],
        ],
      },
      [{ markPx: markPrice }],
    ])
  nock('https://futures.kraken.com', { reqheaders: { useragent: '@siebly/kraken-api' } })
    .get('/derivatives/api/v3/instruments')
    .reply(200, {
      result: 'success',
      instruments: [
        {
          symbol: 'PF_XBTUSD',
          contractSize: 1,
          maxPositionSize: 100,
          marginLevels: [
            { numNonContractUnits: 0, initialMargin: 0.02, maintenanceMargin: 0.01 },
            { numNonContractUnits: 5000, initialMargin: 0.04, maintenanceMargin: 0.02 },
          ],
        },
      ],
    })
    .get('/derivatives/api/v3/tickers/PF_XBTUSD')
    .reply(200, { result: 'success', ticker: { symbol: 'PF_XBTUSD', markPrice: 100 } })
  nock('https://api.hbdm.com', { reqheaders: { 'user-agent': '@siebly/htx-api' } })
    .get('/linear-swap-api/v1/swap_contract_info')
    .query({ contract_code })
    .reply(200, { status: 'ok', data: [{ contract_code, contract_size: 0.01, price_tick: 0.1 }] })
    .get('/index/market/history/linear_swap_mark_price_kline')
    .query({ contract_code, period: '1min', size: 1 })
    .reply(200, { status: 'ok', data: [{ close: markPrice }] })
    .get('/linear-swap-api/v1/swap_adjustfactor')
    .query({ contract_code })
    .reply(200, {
      status: 'ok',
      data: [
        {
          contract_code,
          list: [
            {
              lever_rate: 5,
              ladders: [
                { min_size: 0, max_size: 2000, adjust_factor: 0.05 },
                { min_size: 2001, max_size: null, adjust_factor: 0.1 },
              ],
            },
          ],
        },
      ],
    })
  nock('https://fapi.binance.com')
    .get('/fapi/v1/exchangeInfo')
    .reply(200, {
      symbols: [
        {
          symbol,
          contractType: 'PERPETUAL',
          filters: [{ filterType: 'PRICE_FILTER', tickSize: '0.01' }],
        },
      ],
    })
    .get('/fapi/v1/premiumIndex')
    .query({ symbol })
    .reply(200, { symbol, markPrice })
  const params = { category: 'linear', symbol }
  const risk = {
    symbol,
    riskLimitValue: '5000',
    initialMargin: 0.05,
    maintenanceMargin: 0.01,
    maxLeverage: '20',
    mmDeduction: '0',
  }
  nock('https://api.bybit.com', { reqheaders: { 'x-referer': 'bybitapinode' } })
    .get('/v5/market/tickers')
    .query(params)
    .reply(200, { retCode: 0, result: { list: [{ symbol, markPrice }] } })
    .get('/v5/market/instruments-info')
    .query(params)
    .reply(200, {
      retCode: 0,
      result: {
        list: [{ symbol, leverageFilter: { maxLeverage: '20' }, priceFilter: { tickSize: '0.1' } }],
      },
    })
    .get('/v5/market/risk-limit')
    .query(params)
    .reply(200, { retCode: 0, result: { list: [risk], nextPageCursor: 'next' } })
    .get('/v5/market/risk-limit')
    .query({ ...params, cursor: 'next' })
    .reply(200, {
      retCode: 0,
      result: {
        list: [{ ...risk, riskLimitValue: '10000', maintenanceMargin: 0.02, mmDeduction: '50' }],
      },
    })
  const swap = { instType: 'SWAP', instId }
  nock('https://www.okx.com')
    .get('/api/v5/public/instruments')
    .query(swap)
    .reply(200, {
      code: '0',
      msg: '',
      data: [{ instId, ctVal: '0.01', ctValCcy: 'BTC', lever: '50' }],
    })
    .get('/api/v5/public/mark-price')
    .query(swap)
    .reply(200, { code: '0', msg: '', data: [{ instId, markPx: markPrice }] })
    .get('/api/v5/public/position-tiers')
    .query({ instType: 'SWAP', instFamily: 'BTC-USDT', tdMode: 'isolated' })
    .reply(200, {
      code: '0',
      msg: '',
      data: [{ minSz: '0', maxSz: '10000', maxLever: '50', imr: '0.02', mmr: '0.01' }],
    })
}
