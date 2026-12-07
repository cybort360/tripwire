# Spike notes (Task 0)

## Jupiter (done Dec 4)
- Live Forecast rounds: `GET /prediction/v1/events?provider=bisonfi&filter=live&tag=5m&category=crypto&includeMarkets=true`
  - Each round = event `BISON-<pda>` with two markets `...-UP` and `...-DOWN`.
- One market: `GET /prediction/v1/markets/{marketId}` → object (not wrapped in `data`).
  Fields used: `marketId`, `status` (`open` | `closed` | …), `lifecycleStatus` (`open` → `resolving` → `settled`), `result` (`null` | `"yes"` | `"no"`), `closeTime` (unix s), `title`.
- **Forecast markets have `pricing: null`** → odds triggers can't be used on them; only resolves_yes/no.
- Polymarket-sourced markets (`POLY-*`) carry `pricing: { buyYesPriceUsd, sellYesPriceUsd, buyNoPriceUsd, sellNoPriceUsd }` in micro-USD.
- Timing measured: round closed 21:40:00Z; `status:closed, lifecycle:resolving` at +11s; `result:"no", lifecycle:settled` at **+21s**.
- Keyless limit 0.5 req/s held fine at 1 req / 10 s.

## Phoenix (pending — needs the user's wallet)
- [ ] Can the owner still trade the cross account while delegated?  → `DELEGATION_TARGET = cross | isolated`
- [ ] Mark price / position / collateral / lot step reads
- [ ] Reduce-only flag on market orders
