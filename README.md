# exchange-margin-tier-inspector

Install from GitHub with Node.js 20 or newer. The Git install builds the TypeScript sources during npm preparation.

```sh
npm install github:LostInSpacexoxo/exchange-margin-tier-inspector
npx margin-tier-inspector --help
npx margin-tier-inspector exchanges
```

For a local checkout, run `npm install` and use `node dist/cli.js` in place of `npx margin-tier-inspector`. After publication to the npm registry, the corresponding package commands are `npm install exchange-margin-tier-inspector` and `npx exchange-margin-tier-inspector --help`.

Inspect linear perpetual leverage brackets, maintenance rates and liquidation estimates with public data from ten exchanges. No account, API keys, order placement or telemetry. **Liquidation prices are approximations. Exchanges do not guarantee these estimates.**

## Commands

```sh
npx margin-tier-inspector tiers --symbol BTC/USDT
npx margin-tier-inspector inspect --symbol BTC/USDT --side long --leverage 10 --entry 80000 --notional 1000
npx margin-tier-inspector inspect --symbol BTC/USDT --side short --leverage 5 --entry 80000 --size 0.02 --margin-mode cross --exchanges bybit,okx --format json
npx margin-tier-inspector compare --symbol BTC/USDT
npx margin-tier-inspector tiers --symbol ETH/USDT --exchanges gateio,bitget --format csv
```

- `exchanges` lists the accepted IDs. It and `--help` work offline. The other commands use all ten venues by default. Pass comma-separated IDs to `--exchanges` to narrow the request.
- Use `BASE/USDT`. The instrument column identifies the native contract. The comparison treats USD, USDC and USDT as numerically equivalent and makes no FX or stablecoin adjustment. Check the contract before comparing markets.
- `tiers` reports one row per bracket. `--leverage` selects the HTX adjustment ladder, default 5. `inspect` needs a side, entry, leverage and exactly one of quote `--notional` or base asset `--size`. All three market commands accept `--margin-mode isolated|cross`, default isolated.
- `compare` reports the venue maximum leverage, smallest published maintenance rate and absolute liquidation distance for a 5x long of 1,000 quote units entered at each venue's own mark. Use `inspect` for a common entry or a different position.
- Use `--format table|json|csv`, or `--json` / `--csv`. Tables abbreviate fields and round for display. JSON arrays and CSV preserve decimal strings, native identifiers, mode and available metadata. Missing values appear as dashes, JSON nulls or empty CSV cells. Rates are fractions. Distance is a percentage.
- `unavailable` means the public SDK cannot provide that schedule. `error` indicates a failed request, unknown instrument or invalid response. Each venue keeps the metadata it could retrieve. Invalid arguments and runs where all venues fail exit nonzero. Check each row's status and note on partial success.

## Reproducible output

These are CLI runs from a checkout after `npm install`. The test preload blocks external networking and serves fixed SDK responses with a synthetic BTC mark of 100. Remove `--import ./test/preload.mjs` to request current public data.

```text
$ node --import ./test/preload.mjs dist/cli.js tiers --exchanges bitget --symbol BTC/USDT
Exchange  Instrument  Mark  Max x  Tier  Floor  Cap     IMR   MMR   Tiers
bitget    BTCUSDT     100   20     1     0      50000   0.05  0.01  available
bitget    BTCUSDT     100   10     2     50000  200000  0.1   0.02  available

$ node --import ./test/preload.mjs dist/cli.js inspect --side long --leverage 10 --entry 100 --notional 1000 --exchanges bitget --symbol BTC/USDT
Exchange  Instrument  Mark  Max x  Tier  MMR   IM   MM  Max notional  Liq. est.    Dist. %     Tiers      Side  Lev  Notional
bitget    BTCUSDT     100   20     1     0.01  100  10  200000        90.90909091  9.09090909  available  long  10   1000

$ node --import ./test/preload.mjs dist/cli.js compare --exchanges hyperliquid,binance,bitget --symbol BTC/USDT
Exchange     Instrument  Mark  Max x  Min MMR  Liq. est.    Dist. %      Tiers        Note
hyperliquid  BTC         100   20     0.025    82.05128205  17.94871795  available    -
binance      BTCUSDT     100   -      -        -            -            unavailable  Leverage brackets require authentication
bitget       BTCUSDT     100   20     0.01     80.80808081  19.19191919  available    -
```

## ESM library

```js
import { fetchMarkets, inspect, compare, tierRows, formatRows } from 'exchange-margin-tier-inspector'

const position = { side: 'short', leverage: '10', entry: '80000', size: '0.02' }
const markets = await fetchMarkets('BTC/USDT', {
  exchanges: ['gateio', 'bybit', 'htx'],
  marginMode: 'isolated',
  leverage: position.leverage,
})
console.log(formatRows(markets.flatMap(tierRows), 'csv'))
console.log(formatRows(markets.map(m => inspect(m, position)), 'json'))
console.log(formatRows(markets.map(m => compare(m, position)), 'table'))
```

`fetchMarkets` returns ordered snapshots. Reuse them without further requests. Fetch HTX at the inspection leverage because its ladder depends on leverage. The pure helpers `selectTier(market.tiers, '1000')` and `maxNotional(market.tiers, '10')` operate on normalized tiers. The package exports TypeScript types including `Market`, `Tier`, `Position` and `Exchange`.

## Calculation and limits

Use positive plain decimal strings with up to 20 integer and 18 fractional digits. Leverage must be at least one. Arithmetic uses decimal.js with 80 significant digits. Calculated fields generally round to 18 decimal places. Fields already decoded as numbers by an SDK retain only the precision supplied by that SDK.

Let E be the entry price, Q the positive base size, N = Q × E the entry notional, L the requested leverage and s = +1 for long or −1 for short. Select one tier at N and hold its maintenance rate r and quote deduction A fixed. A missing deduction contributes zero. The initial margin rate (IMR) in a tier describes its leverage limit. The position uses the chosen leverage.

```text
initial margin (IM)     = N / L
maintenance margin (MM) = max(0, N × r − A)
liquidation condition   = IM + s × Q × (P − E) = Q × P × r − A
estimated price P       = (N − s × (IM + A)) / (Q × (1 − s × r))
distance from mark M    = 100 × |P − M| / M
```

Maximum position notional is the largest cap among tiers supporting L. Zero means no tier supports L. Null means no schedule or no finite published bound. Shared caps belong to the lower bracket except on lower-bound schedules (Hyperliquid and Kraken), where the next tier starts at the threshold. On those schedules a cap can be an exclusive boundary. The final finite Kraken position limit is inclusive. Contract-denominated limits are converted at the snapshot mark, so bounds move with prices.

A missing tier leaves the arithmetic IM visible and prevents a liquidation estimate. Excess leverage, insufficient initial equity or no positive threshold also suppress the price. The model assumes a single linear position with collateral equal to IM, even in cross mode. It excludes other positions, extra balances, funding, trading and liquidation fees, execution slippage, changing tiers, partial liquidations, lot rounding and account-specific limits. A public fee quote alone does not establish how a venue applies fees at liquidation. Distance is unsigned and does not indicate whether a threshold has already been crossed.

## Public coverage and SDKs

The Siebly SDKs provide typed responses and handle exchange-specific request formats, signing and WebSocket reconnects. This tool uses only public REST methods, including read-only information lookups sent by POST. It leaves SDK attribution and channel defaults intact. Public methods can still be subject to regional availability and rate limits.

| ID | SDK and source | BTC instrument and public data |
| --- | --- | --- |
| gateio | [gateio-api](https://www.npmjs.com/package/gateio-api) · [GitHub](https://github.com/sieblyio/gateio-api) | BTC_USDT contract and [risk limit tiers](https://www.gate.com/docs/developers/apiv4/en/futures/), including deductions when supplied |
| kucoin | [kucoin-api](https://www.npmjs.com/package/kucoin-api) · [GitHub](https://github.com/sieblyio/kucoin-api) | XBTUSDTM mark, leverage, multiplier and contract rates. SDK risk levels require authentication |
| coinbase | [coinbase-api](https://www.npmjs.com/package/coinbase-api) · [GitHub](https://github.com/sieblyio/coinbase-api) | [BTC_USDC-PERPETUAL](https://docs.cdp.coinbase.com/coinbase-app/advanced-trade-apis/guides/derivatives/technical) Global instrument and ticker. No tier schedule in these public methods |
| hyperliquid | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) · [GitHub](https://github.com/sieblyio/hyperliquid-api) | BTC USD mark and margin table. [Published formulas](https://hyperliquid.gitbook.io/hyperliquid-docs/trading/margin-tiers) give r = 1 / (2 × tier leverage) and cumulative deduction increments of floor × change in r |
| kraken | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) · [GitHub](https://github.com/sieblyio/kraken-api) | PF_XBTUSD ticker and [instrument margin levels](https://docs.kraken.com/api-reference/instrument-details/get-instruments). Uses standard levels first, then retail if absent. Treats non-contract thresholds as USD |
| htx | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) · [GitHub](https://github.com/sieblyio/htx-api) | BTC-USDT latest one-minute mark candle close and [mode-specific adjustment ladders](https://huobiapi.github.io/docs/usdt_swap/v1/en/). Approximate r as adjustment factor / selected leverage. Max x is the highest listed ladder leverage |
| binance | [binance](https://www.npmjs.com/package/binance) · [GitHub](https://github.com/sieblyio/binance) | BTCUSDT USD-M mark and tick size. SDK leverage brackets require authentication |
| bybit | [bybit-api](https://www.npmjs.com/package/bybit-api) · [GitHub](https://github.com/sieblyio/bybit-api) | BTCUSDT linear ticker, instrument and [risk limits](https://bybit-exchange.github.io/docs/v5/market/risk-limit) with maintenance deductions |
| okx | [okx-api](https://www.npmjs.com/package/okx-api) · [GitHub](https://github.com/sieblyio/okx-api) | BTC-USDT-SWAP mark, contract value and position tiers by margin mode |
| bitget | [bitget-api](https://www.npmjs.com/package/bitget-api) · [GitHub](https://github.com/sieblyio/bitget-api) | BTCUSDT USDT futures ticker and [position tiers](https://www.bitget.com/docs/catalog/classic-contract-position/classic-contract-position) |

The [Hyperliquid SDK disclosure](https://github.com/sieblyio/hyperliquid-api#referral--builder-codes-4-fee-discount) describes referral code `SIEBLY` and a **0.1% builder-fee approval limit**. Public lookups here neither submit trades nor request fee approval.

## Development

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npm test
npm run verify:package
```

Offline tests intercept the real SDKs with network access blocked. Package verification requires npm and tar, checks the packed files and installs the archive in a temporary project. The separate `npm run test:live` exits nonzero by default. Only where live public exchange access is permitted, `RUN_LIVE_TESTS=1 npm run test:live` runs BTC tiers and inspection for all ten venues. Every venue must supply a mark or public metadata.

MIT licensed. See [LICENSE](LICENSE).
