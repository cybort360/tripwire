# Tripwire

Prediction market signals. Trading rules on Solana.

[Live demo](https://tripwire-flame.vercel.app/)

Tripwire connects Jupiter prediction markets with Phoenix perpetual actions. Select a market, define a condition, choose an action, and arm a rule. A background worker monitors conditions independently of the browser.

## Features

- Current market discovery with source timestamps and server checks before saving or re-arming.
- Practice mode with a $1,000 virtual starting balance, simulated fills, and virtual positions.
- Alerts delivered to an in-app inbox.
- Solana wallet sign-in using signed, single-use messages.
- PostgreSQL persistence, atomic rule claims, and a single monitoring lease.
- Sustained odds conditions, rule expiry, personal exposure limits, and pause controls.
- Phoenix account and permission checks, transaction persistence, and reconciliation.

The public deployment supports Practice and Alerts. Live trading is disabled by default. Practice fills use virtual funds.

## Local development

Use Node.js 24.

```sh
npm ci
cp .env.example .env.local
```

Configure `.env.local` with a random `SESSION_SECRET` of at least 32 characters and a dedicated bot keypair in base58 format as `BOT_SECRET_KEY`. Keep real credentials outside version control. Leave `TRIPWIRE_LIVE_TRADING=false` for Practice and Alerts.

Without a PostgreSQL URL, development uses an on-disk PGlite database and applies migrations automatically.

```sh
npm run dev
```

Open `http://localhost:3000`. Run the background monitor in a separate terminal:

```sh
npm run worker
```

## Validation

```sh
npm test
npm run lint
npm run build
```

## Project structure

- `app/`: Next.js pages and API routes.
- `components/`: Market discovery, rule editor, account setup, and activity interface.
- `lib/`: Market adapters, authentication, rule evaluation, order planning, and persistence.
- `worker/`: Continuous monitoring process and container definition.
- `drizzle/`: Database schema migrations.
- `scripts/`: Migration and deployment verification commands.

## Deployment

The web app runs on Vercel. A separate daemon runs the monitor, and Neon PostgreSQL stores production records. Production requires PostgreSQL and configured runtime secrets.

Read [deployment instructions](docs/deployment.md) for environment settings, migrations, free-tier limits, and worker lifecycle details. See [verification results](docs/verification-2026-12-07.md) for recorded deployment checks.
