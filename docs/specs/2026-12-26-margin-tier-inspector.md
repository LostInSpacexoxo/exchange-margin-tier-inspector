# Margin tier inspector v0.1.0

## Goal
Ship a Node 20+ TypeScript ESM library and CLI to inspect public perpetual risk limits and approximate liquidation across ten exchanges.

## Decisions
- Use only keyless public methods of the ten Siebly SDKs with their defaults. Keep venue failures separate from unpublished schedules and retain public metadata.
- Focus on linear perpetuals. Show native instrument identifiers, document quote substitutions and convert contract limits using public marks and multipliers.
- Keep financial values as decimal strings, estimate at a fixed tier, and make the collateral assumption for cross mode explicit. Do not extrapolate missing tiers or finite limits.
- Support table, JSON and CSV for exchanges, tiers, inspect and compare. Use a documented reference position when comparing.

## Acceptance criteria
- All ten adapters return a normalized snapshot or an explicit failure. Available brackets expose bounds and rates, with missing fields visible.
- Inspect handles long/short, base size or quote notional, leverage constraints, margin and liquidation estimates. Compare includes leverage, minimum maintenance rate and mark distance.
- Offline help and import work from an installed tarball. Document formulas, limitations, attribution and reproducible examples.

## Test plan
Test decimal math, boundaries, incomplete schedules, formatting and CLI output offline. Intercept requests made by the real SDKs and check routing and attribution. Run lint, typecheck, build, offline tests, the closed live gate and package verification. Provide a separately opted-in live suite for all ten venues. Do not contact production during development.
