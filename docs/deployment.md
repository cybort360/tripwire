# Free Vercel deployment

Use a Vercel Hobby project, the Neon Free database plan, the included vercel.app address, public Solana RPC, and keyless Jupiter requests. No paid plan, domain purchase, or funded wallet is required for Practice and Alerts. Live trading stays disabled.

## Web and worker

The Next.js app serves HTTP traffic. The `monitor` daemon runs the existing database-backed polling loop independently of visitors. `vercel.json` sets one instance in iad1 with 1 GiB RAM. The worker Dockerfile copies application code explicitly and excludes local secrets and databases.

Daemon deployments currently run only in production. Preview deployments have no background monitor. Keep `TRIPWIRE_EMBEDDED_MONITOR=false` on Vercel.

## Free quota

Vercel Hobby includes 420 daemon GB-hours and 5 active CPU-hours per month, shared across the team. A single 1 GiB instance uses the memory allowance in 420 hours, about 17.5 days, if the full allowance is available. CPU usage or other workers could exhaust the quota earlier. Vercel stops workers at the quota instead of billing Hobby overages. The website and monitor are subject to their own free-tier quotas. This setup does not provide unlimited continuous monitoring.

Never upgrade hosting or storage, enable paid overages, or buy a domain without new user authorization. Leave the database on Free. Reaching a database quota is a service limitation, not approval to upgrade.

## Database and migrations

Production requires PostgreSQL. Local PGlite is rejected in production to prevent ephemeral data loss. Configure `DATABASE_URL` for pooled application traffic and `DATABASE_URL_UNPOOLED` for migrations.

`npm run db:migrate` runs Drizzle migrations with a database advisory lock. Vercel production builds run migrations before building. Preview builds never run migrations. Use additive migrations compatible with the previous deployed worker during rollouts.

## Runtime settings

Production settings: `SESSION_SECRET`, `BOT_SECRET_KEY`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SOLANA_RPC_URL`, `NEXT_PUBLIC_SOLANA_RPC_URL`, `PHOENIX_SUBACCOUNT_INDEX=0`, `TRIPWIRE_LIVE_TRADING=false`, `TRIPWIRE_EMBEDDED_MONITOR=false`. The deployment bot is a new unfunded key. Secret values live in Vercel, never source code.

No Jupiter API key is required for the initial low-traffic deployment. Keyless requests are throttled within each process. Separate web instances and the worker share upstream rate limits, so source errors must remain visible and prevent stale execution.

## Restart verification

On SIGTERM the worker stops new passes, waits for its current pass, releases its owned lease, and closes PostgreSQL connections. A 50-second process deadline fits within the configured 60-second Vercel grace period. Abrupt exits retain the database lease for up to 90 seconds. Transaction reconciliation and per-rule claiming protect interrupted work.

Before submission verify the public page, current markets, signed wallet login, persisted practice rules, simulated fills, in-app alerts, and worker status after replacement. A build or active daemon alone does not verify those flows. Do not describe simulated orders as funded Phoenix execution.

References: https://vercel.com/docs/daemons/limits and https://vercel.com/docs/storage.
