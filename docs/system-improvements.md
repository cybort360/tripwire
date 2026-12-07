# Tripwire modes and operations

## Rule modes

- Practice: signed-in users start with $1,000 virtual equity. The normal Jupiter trigger evaluator and 30-second odds hold feed simulated fills at current Phoenix mark prices. Positions and realized P&L persist per wallet. Fees, funding, liquidation, liquidity and partial fills are excluded. Practice never requests delegation or broadcasts a transaction.
- Alerts only: a matched condition creates one durable in-app alert. The header shows an unread count. Opening the inbox acknowledges alerts through the last fetched timestamp. No email, push delivery or trade is implied.
- Live trading: requires a funded Phoenix account using the connected wallet, delegation, and an enabled live worker. Transaction confirmation does not guarantee a complete order fill. Use Phoenix to inspect actual fills and positions.

Existing rules retain live mode. New editors default to practice. Modes are stored on each rule and are not changed by the editor's mode selector.

## Monitoring

Development starts one embedded monitor inside Next.js. PGlite must only be opened by this server, not a separate worker process. Monitoring checks run approximately 15 seconds after each completed pass. `/api/status` reports recorded attempts, successful passes, data failures and live execution availability. A page refresh is not a monitoring heartbeat.

For a persistent deployment, use PostgreSQL and run `npm run worker` as a long-running service. An embedded production monitor is optional through `TRIPWIRE_EMBEDDED_MONITOR=true` on a long-running Node host. Do not depend on background timers in short-lived serverless functions.

Live orders are disabled unless `TRIPWIRE_LIVE_TRADING=true` is set on the worker process. Required live configuration: BOT_SECRET_KEY, SOLANA_RPC_URL and the intended PHOENIX_SUBACCOUNT_INDEX. The bot needs its own transaction fee balance. Never expose its private key to clients.

Workers coordinate with a database lease, renewed every 20 seconds. Another worker waits for lease expiry before processing rules. Market failures preserve waiting rules and show degraded health.

Apply Drizzle migrations in `drizzle/` to hosted PostgreSQL before deploying. Development PGlite applies migrations at startup. Restart the local server after schema changes.

## Submission recovery

The bot signs an order, saves its signature and validity height, then broadcasts. A save failure prevents broadcast. Once recorded, uncertainty preserves the signature and blocks further live submissions for the wallet. Reconciliation checks that signature through Solana RPC, without preparing or sending another transaction. Confirmed, rejected and expired results update the original activity row. A stale claimed rule without a saved submission is marked unconfirmed for manual review.

No automatic retry creates a new order. An unconfirmed record without enough transaction metadata needs manual review. Restart recovery and RPC outage handling are covered by tests. Real funded submission is still unverified.

## Personal controls

Users save tighter exposure, leverage and opening/closing price limits. Server validation caps settings at the product defaults: $50 total exposure, 3x leverage, 1% opening price tolerance and 3% closing tolerance. Settings apply at execution, including practice mode. Existing positions remain unchanged.

Rules default to expiry after 24 hours. Users choose 1 hour, 24 hours, 7 days or no time limit. Expired rules cannot be re-armed. Pause all rules affects the owner's armed rules across modes. Submitted orders continue through reconciliation. Removing live delegation only pauses live rules.

## Verification scope

Unit and database integration tests cover virtual P&L, reduce-only behavior, mode isolation, personal limit validation, expiry, shared leases, saved signatures, and reconciliation. Browser and HTTP checks should verify authenticated practice and alert flows without real funds. Funded Phoenix signing, broadcast, fill and revocation remain separate verification steps.

## Source freshness

All Jupiter reads bypass framework and HTTP caches, time out after 10 seconds once started, and reject responses with HTTP Age or Date older than 60 seconds. Keyless requests share a process-wide 2.1-second start interval, and concurrent reads of the same endpoint share one in-flight request. This limits local bursts, not aggregate traffic across separate hosts.

Discovery accepts active events with open, unresolved markets, a valid future closing time and no future opening time. Featured data has a strict 20-second server cache. An expired cache waits for a source refresh. Failed refreshes do not serve the previous list, and a successful empty response clears it.

Browsing, search, the market picker and selected-market verification refresh every 20 seconds and on return to the tab. Browser choices disappear at their deadline or after 60 seconds without a successful source check. The UI labels the receipt time as Checked Jupiter. The API does not provide a reliable per-price update timestamp, so this is not a claim about when the provider last changed an odd.

The editor verifies every selected market, including result-only rounds, before enabling save. Creation and re-arming both require a fresh source snapshot and an open, unresolved market before its deadline. Existing resolution rules continue to read final results after trading closes. Odds rules never trigger after closing. Missing or stale checks reset the odds hold, and a signal aging out during order preparation prevents submission.

Local development owns signal handling so PGlite closes before the process exits. The development command allows a 60-second shutdown window. Forced termination still risks local durability, so hosted operation should use PostgreSQL as described above. Do not run a second process against the local PGlite directory.
