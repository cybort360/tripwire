# Verification, 7 December 2026

## Practice mode

- Authenticated a newly generated, unfunded test wallet through the real session endpoint.
- Read live SOL mark price and the initial $1,000 virtual equity.
- Created a practice odds rule on the currently open Jupiter market POLY-6971955.
- The embedded worker observed the 30-second hold, completed a simulated 0.15 SOL buy at a $62.78 mark, and persisted the virtual position.
- Activity state was `simulated`, with a null transaction signature.
- Tests cover long and short P&L, exposure limits, reduce-only behavior, atomic rollback, and mode isolation.

## Alerts

- Created an alert-only rule against the same live market.
- The worker created one durable alert without a transaction signature.
- The inbox returned one unread alert, then zero after acknowledgement.
- Tests verify no delegation check or order submission occurs for alerts.
- Delivery is in-app only, not external push or email.

## Browser workflow

- Temporary test page registered an unfunded Wallet Standard test wallet. The page was removed after verification.
- Signed in through the interface and observed $1,000 virtual equity.
- Saved a $20 personal cap and observed the account header and rule builder update.
- Created a practice rule with a one-hour expiry through the interface.
- Created an alert-only rule with Phoenix order fields hidden.
- Paused both rules through Pause all and observed both under the Paused filter.
- Checked desktop, intermediate and mobile viewport requests, keyboard mode selection, mode isolation and setup visibility. No horizontal overflow in the reported browser dimensions. No captured browser console errors or warnings.
- Disconnected the temporary wallet and restored the main preview in Practice mode.

## Monitoring

- `/api/status` returned `running`, recorded success timestamps, and `liveEnabled: false`.
- Database tests cover exclusive lease ownership and takeover after expiry.
- Missing market data marks health degraded while affected rules wait.

## Transaction recovery

- Tests verify signature persistence before broadcast and prevent broadcast after persistence failure.
- Network uncertainty preserves the saved signature and blocks subsequent live wallet orders.
- Reconciliation tests cover confirmed, rejected, expired, pending and RPC outage outcomes without resending.
- Real funded Phoenix submission, fill behavior and permission revocation were not exercised.

## Limits and expiry

- Server and database tests cover tighter personal limits, product caps, expiry without market data, expired-rule re-arm rejection, and expiry during preparation before broadcast.
- Final authenticated HTTP checks saved a $20 cap, rejected leverage above the product cap with HTTP 400, verified Pause all, and observed an actual short-lived alert rule expire without a trade. The restarted monitor reported running with live execution off. The final preview listener returned HTTP 200.
- Pause all remains scoped to the signed-in owner. Revoked delegation pauses live rules while practice continues.

## Release checks

The final full suite passed 191 tests across 20 files. The production build and TypeScript checks passed. ESLint reported zero errors and one pre-existing unused-variable warning in spike/jupiter.mjs. This file records local evidence, not a deployment or a funded end-to-end trade.

## Visual refinement verification

- Checked the compact navigation and monitoring disclosure, event/outcome title split, real probability bars and visible mode tabs.
- Verified the mobile editor opens after a market choice, closes and reopens with threshold, custom symbol and expiry preserved, and keeps its submit button within the viewport.
- Trigger and expiry menus remain inside the native modal and accept selections. Escape dismisses an open select without closing the editor. Keyboard arrows switch mode tabs.
- A temporary unfunded Wallet Standard test wallet signed in through the actual interface. Saving a $20 personal cap left the rule draft intact. Native form validation rejected a $100 amount. The fixed submit button saved a valid $10 practice rule and closed the sheet to My rules. The test rule was paused, and the temporary wallet disconnected.
- Confirmed independent forms, the submit button's rule-form association, desktop focus preservation on resizing, no horizontal overflow, and no captured console errors or warnings.
- Reviewed labelled sample records for simulated, alert and unconfirmed activity on desktop and mobile. Temporary sample and wallet pages were removed after verification.

## Current-market verification

- Read Jupiter's raw event and market responses on 7 December 2026. The November CPI market was still open and scheduled to close on 10 December 2026 at 13:30 UTC. Its month in the title was not evidence of expiry.
- Compared all four featured IDs with fresh individual-market snapshots. Each was open, unresolved and before its source deadline. The local endpoints returned Cache-Control: no-store.
- Requested the featured list again after its cache expiry and observed a newer checked-at timestamp from a new source refresh.
- Browser checks showed Checked Jupiter, actual closing dates and selected-market verification completing before the editor became ready.
- Added coverage for stale cache failures, empty refreshes, market deadlines, inactive events, resolved markets, future openings, missing deadlines, HTTP response age, invalid prices, source read coalescing, creation/re-arm checks and signals aging during preparation.

## Local database restart repair

The restart exposed a corrupt PGlite checkpoint. Preserved the original data directory in .pglite-damaged-20261207 and a private temporary backup. Reconstructed the checkpoint on a separate copy using a fresh database from the exact installed PostgreSQL 19 engine as the layout reference. The recovered copy opened with five users, six rules and two activity records, including all known local test rules. No live-trading rules were present. Kept the original damaged directory intact.

## Public Vercel deployment

- Public URL: https://tripwire-flame.vercel.app/ . Production deployment: dpl_E13xXVDxMZPgb9bD6k7kkSgj9LW3.
- Verified Vercel Hobby and the new tripwire-db resource's Free plan in the dashboard. No domain purchase or hosting upgrade. The daemon is one 1 GiB instance in iad1. Monthly free quotas still limit continuous service.
- Applied all eight Drizzle migrations to hosted PostgreSQL. Production build also reran migrations successfully without changing the schema.
- Fresh production-only session secret and unfunded bot identity. Live execution and embedded web monitoring disabled.
- Hosted worker started and stopped cleanly twice, released its lease, and permitted immediate replacement.
- Public signed login used a generated unfunded test wallet. Verified HttpOnly/Secure session cookie, subsequent authenticated session, initial $1,000 virtual balance, and live Phoenix mark price.
- Read current market POLY-6971954 from Jupiter with no-store response headers, open status, null result, future closing time, and a fresh snapshot.
- Created one practice rule and one alert rule over the public API. The deployed daemon satisfied the 30-second odds hold and produced a simulated SOL fill, a saved virtual position, and an unread in-app alert. Both saved rules and activity records were read back. Test wallet session signed out afterward.
- Public browser loaded current market cards, source check time, closing dates, monitoring status, and the Alerts mode. Real browser-extension wallet signing and funded Phoenix trading remain outside this proof.
- Full suite: 207 tests in 21 files. Production build and TypeScript passed. Lint: zero errors and the existing spike unused-variable warning.
- Actual Vercel worker restart recorded `[monitor] Worker stopped cleanly.` at 11:29:57 UTC. Subsequent public status checks returned running with fresh success timestamps and live execution disabled. Two rules and two activity records persisted. Added system CA certificates to the slim worker image after inspecting its startup logs.
- Final certificate-corrected release: dpl_6jhc8aus5wa3xVoe938NWboPbgEw, READY on the same public URL. Public status returned running with success at 11:34:48 UTC. Featured markets returned four current records checked at 11:35:04 UTC. No daemon startup warnings appeared in the final release's log query.

Added explicit local database closure on SIGINT/SIGTERM, stopped monitoring before closure, and allowed the Next development process time to finish. A controlled shutdown logged Local database closed cleanly. Reopening the resulting directory succeeded with the same five users, six rules and two activity records. This recovery does not establish the state of transactions absent from the last durable checkpoint. The original files remain available for further inspection.
