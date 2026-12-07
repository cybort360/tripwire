# Tripwire

<!-- impeccable:product-schema 1 -->

## Platform
web

## Product Purpose
Link Jupiter prediction-market outcomes and odds to Phoenix perpetual orders through user-created rules.

## Users
Users exploring prediction-based rules through practice and alerts, plus traders with funded Phoenix accounts for live execution.

## Capabilities and Constraints
- Wallet connection, signed login, trading delegation, and revocation.
- Rules support YES/NO resolution and odds thresholds.
- Actions support long, short, close, and percentage reduction.
- Worker polling targets 15 seconds. Odds triggers use a 30-second hold.
- Default opening checks use $50 total notional and 3x leverage.
- Preserve signing boundaries, real execution states, and transaction records.
- Live Phoenix execution verification is pending in the spike notes.

## Design Scope
The user requested a Polymarket or Kalshi style after reviewing the December 6 light workspace. The production interface now uses market browsing, search, probability cards, separate portfolio views, and a right-side rule ticket.

## Evidence on Hand
Existing application source, design specification, implementation plan, and unit tests. Prototype market values and account rows must carry a sample-data label.

## Open Decisions
Real-wallet Phoenix execution verification remains pending in the source spike notes.

## Wallet and onboarding scope
The user requested more Solana wallet choices and simpler Phoenix setup. The interface now offers detected compatible wallets plus Phantom, Solflare, Backpack, and MetaMask installation links. Wallet choice, account switching, signature capability checks, and a three-step Phoenix setup panel are implemented. Mock-wallet checks cover all four named choices. Real extension signing, permission transactions, and funded Phoenix onboarding still require live verification.

## Rule modes and controls
Practice is the default editor mode, with $1,000 virtual starting equity, live Phoenix mark prices, persisted virtual positions and simulated fills. Fees, funding, liquidation, liquidity and partial fills are excluded. Alerts create durable in-app notifications with an unread count. Both modes require wallet sign-in, without Phoenix funding or delegation.

Rule previews show the full condition, 30-second odds hold, mode and action. Rules support expiry. Personal limits tighten the product exposure, leverage and price caps. Pause all affects the user's armed rules across modes.

Monitoring reports durable worker health. Development uses an embedded monitor. Production uses a persistent PostgreSQL worker or an explicitly configured embedded Node service. Live execution is disabled unless TRIPWIRE_LIVE_TRADING=true is set. Signed order identity is persisted before broadcast. Uncertain submissions block further live orders for the wallet and are reconciled without resubmission.

See docs/system-improvements.md for operation and verification scope.
