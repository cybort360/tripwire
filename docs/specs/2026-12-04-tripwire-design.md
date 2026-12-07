# Tripwire — design

*Working name. Solana Perps & Prediction Markets hackathon. Submissions close Tue Dec 8, 4:00pm ET.*

## Intent

Big perp moves come from events: CPI prints, Fed decisions, earnings. Prediction markets already price those events and record the outcome the moment it resolves, but nothing connects that signal to a trader's perp account. Traders have to be awake and react by hand.

Tripwire lets a trader write **if-this-then-that rules** that link a prediction market to a Phoenix perp trade. A bot watches the markets and places the trade when the rule fires. The bot can trade for the user but **cannot withdraw** their money (Phoenix enforces this).

Pitch: **"Your perps, driven by what prediction markets know."**

Why this wins the judging question ("a real product people would use?"):
- Uses both hackathon themes in one loop: prediction markets decide, perps execute.
- Built on hackathon partners Phoenix (perps) and Solflare (wallet).
- No other entry found in ~100 hackathon repos does outcome/odds-triggered perp orders. Closest is Gapguard (calendar-based, reduce-only). Positioning against it: we react to **odds and outcomes**, and can **open** as well as close.

## Goals

1. A trader connects Solflare, delegates trading on their Phoenix account to the Tripwire bot in one signature, and can revoke in one tap.
2. A trader creates a rule: pick a Jupiter prediction market, a trigger, and a Phoenix action.
3. A worker evaluates all armed rules every ~15s and places the Phoenix order when one fires.
4. Every fire is logged with the market state that triggered it and a Solscan link.
5. **Live demo loop:** a rule on a Jupiter Forecast 5/15-minute BTC up/down round fires on screen and a real Phoenix order appears, within minutes.
6. Showcase rules armed on real macro markets (Core CPI Nov 2026, resolves Dec 10; Fed; earnings).

## Non-goals

- Writing an on-chain program. Everything is off-chain TypeScript plus existing Phoenix/Jupiter APIs.
- Trading prediction markets (we only *read* Jupiter; this also avoids Jupiter's US/KR/AU buy restriction).
- Supporting other perp venues (Jupiter Perps etc.).
- Mobile app. Responsive web is enough.
- In-app Phoenix onboarding for brand-new users (link to phoenix.trade instead; stretch only).

## Anti-goals (fails even if it "works")

- The bot holding or being able to move user funds.
- A rule firing twice, or firing on stale/missing data.
- A demo that depends on an event that resolves after judging starts with nothing visibly happening.
- A "terminal" full of numbers. One clear screen: your rules, what they're waiting for, what fired.

## Constraints and facts (verified Dec 4)

- **Phoenix** (`@ellipsis-labs/rise`, API `perp-api.phoenix.trade`): mainnet only, no devnet. Testing costs small real money.
  - `DelegateTrader` sets a `position_authority` on a trader account; signed by the user's authority wallet. A position authority can place/cancel orders and manage stops; it **cannot withdraw** or deposit.
  - Market orders with a delegate: `client.ixs.placeMarketOrder({ authority: userWallet, positionAuthority: botKey, symbol, orderPacket })`, signed by the bot.
  - 52 equity perps (NVDA, TSLA, SPY, QQQ…) plus crypto, commodities, pre-IPO. Equity oracles 24/5.
  - Isolated accounts (`subaccount_index > 0`) have their own collateral and liquidation boundary, max 1 position each, and their own `position_authority`.
  - Mark AI ships this delegation pattern on mainnet today (min 20 USDC deposit), so it works.
- **Jupiter Prediction API** (`api.jup.ag/prediction/v1`, beta): keyless reads at 0.5 req/s; free API key for more. Markets expose YES/NO prices (micro-USD = probability) and `result` (`null` | `yes` | `no`). Jupiter Forecast runs 5- and 15-minute BTC up/down rounds.
- 4 days, small team, TypeScript.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Bot key as Phoenix `position_authority`; off-chain worker evaluates rules and signs orders | Fast to build; proven by Mark AI; trust is "bot can trade, can't withdraw," capped by size limits |
| B | User pre-signs orders in advance; bot only broadcasts (durable nonces) | Stronger trust story, but a pre-signed order can't size or price itself at fire time, and nonce handling eats days |
| C | On-chain program that reads an oracle and executes | Strongest trust, but needs Rust, an audit-free program holding funds, and Jupiter outcomes aren't an on-chain oracle we can read cleanly. Not feasible in 4 days |

## Design

### The rule

```
IF   <Jupiter market>  <trigger>
THEN <action>  <Phoenix symbol>  <size in USDC notional>
```

Triggers (MVP):
- `resolves_yes` / `resolves_no`: market `result` becomes yes/no.
- `odds_above X` / `odds_below X`: YES price crosses X%.

Actions (MVP):
- `open_long`, `open_short` (market order, size in USDC notional, leverage capped).
- `close` (close the whole position in that symbol).
- `reduce N%`.

Each rule fires **once**, then moves to `fired` (or `failed` with the error). States: `armed → firing → fired | failed`, plus `paused` and `expired` (market closed without the trigger).

### Safety rails (enforced by the worker, not the UI)

- Per-rule max notional and a per-user max total notional (default $50 for the demo).
- Max leverage cap (default 3x).
- Idempotency: a rule moves `armed → firing` in one atomic DB update before any order is sent. A crash leaves it in `firing`, which is surfaced and never auto-retried blindly.
- Stale-data guard: skip a tick if the Jupiter read fails or is older than the poll window; never fire on missing data.
- Revoke = user signs `DelegateTrader` back to their own wallet; worker also stops acting for any user whose on-chain position authority is no longer the bot.

### Components

1. **Web app** (Next.js, deployed on Vercel)
   - Connect Solflare (Solana wallet adapter).
   - Onboarding check: does this wallet have a Phoenix trader account? If not, link to phoenix.trade.
   - Delegate / revoke buttons: build `DelegateTrader` instruction, user signs.
   - Market picker: search Jupiter events, show live odds.
   - Rule builder (the one-line sentence above, as dropdowns).
   - Rules list with live status ("waiting: CPI hot at 34%, fires at 60%") and a fire log with Solscan links.
2. **Worker** (long-running Node process)
   - Every ~15s: load armed rules, batch-fetch the distinct Jupiter markets, evaluate triggers, fire.
   - Fire = build Phoenix market order with the bot as position authority, sign, send, confirm, record signature.
3. **Database** (hosted Postgres): `users` (wallet, delegated flag, limits), `rules`, `fires` (rule id, market snapshot, tx signature, status, error).
4. **Bot key**: one Solana keypair, held as a server secret, used as `position_authority` for every user. Holds only SOL for fees.

### Demo script (2–3 min video + live URL)

1. Connect Solflare; one signature delegates trading to Tripwire.
2. Show showcase rules armed on real markets: "If Nov Core CPI MoM comes in hot → cut my SPY long 50%."
3. Create a rule on the current 5-minute BTC up/down round: "If UP resolves YES → open $10 SOL long."
4. Round settles; rule flips to fired; Phoenix order appears with Solscan link.
5. Revoke in one tap.

## Open questions the builder must settle on Day 1 (spike first)

1. **Does delegating the cross account stop the user trading in the Phoenix app?** If yes, delegate an **isolated sub-account** instead (create, fund, delegate only that one), which also turns the size cap into an on-chain cap. Max 1 position per isolated account limits this to one symbol per sub-account; acceptable for MVP.
2. **Exact Jupiter Forecast endpoints** for the 5/15-minute rounds and how fast `result` updates after settlement.
3. **Worker hosting:** Vercel Daemon (beta, production-only) vs. a small always-on host. Must stay up through judging (Dec 15).

## Left to the builder

Visual design, component library, DB provider (via Vercel Marketplace), polling interval tuning, Telegram alerts (stretch), Flight builder fee registration (stretch: shows a business model), in-app Phoenix onboarding (stretch).

## Calls I made (check these)

- Name "Tripwire" is a placeholder.
- One shared bot key instead of a key per user (simpler; can't withdraw either way).
- Users must already have a Phoenix account for the MVP.
- Telegram alerts are a stretch, not MVP; the in-app fire log comes first.
- Demo uses real but tiny mainnet amounts ($10–$50).
