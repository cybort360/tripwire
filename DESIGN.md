# Tripwire market interface

## Approved direction
The user requested a Polymarket or Kalshi style after reviewing the earlier form-heavy workspace. Both reference sites were inspected on December 6. Use their familiar market browsing grammar: full-width navigation, prominent search, compact probability cards, explicit outcome choices, and a separate order ticket.

## Layout
- Header: Tripwire wordmark, working market search, wallet connection.
- Navigation: Markets, My rules, Activity. Connected account context appears below navigation.
- Main desktop area: browsable prediction markets on the left and a compact rule ticket on the right.
- Market controls: categories mapped to Jupiter search queries, YES/NO resolution shortcuts, and a general Create rule action for odds conditions.
- My rules and Activity reuse the existing monitoring and execution components.
- Mobile: selecting a market opens a full-height native dialog for the rule editor. The same editor stays mounted, preserving drafts when closed. A New rule control also opens the sheet. Its heading and submit area stay visible while fields scroll. Menus portal into the dialog so native modal focus and layering remain intact.

## Visual system
White canvas, dark navy text, cool gray surfaces and dividers, blue primary actions. Green identifies YES and long actions. Red identifies NO, short actions, and errors. Labels accompany colors. Probabilities lead the market cards. Body text remains readable without terminal-style typography.

## Product truth
No fabricated volumes, price histories, market images, worker health, transactions, or account values. Market cards display real Jupiter probabilities and titles. Outcome controls choose an automation condition. They do not purchase prediction-market shares. Preserve wallet signing, delegation, API validation, and order execution behavior. Requested notional has no fabricated quantity estimate.

## States
Visible focus, touch targets, pending actions, search loading and errors, no-result states, disabled arming, private account empty states, and uncertain execution recovery links. Preserve drafts after failed submission.

## Logo and icons
The Tripwire logo is a custom split T with a diagonal break and an outlined Archivo wordmark. Exported SVGs display without an installed font. The symbol is shared by the favicon and Apple icon. Interface icons use Hugeicons Stroke Rounded through the shared Icon component, including market category symbols. Brand exports live in public/brand. The font license accompanies the outlined wordmark.

## Wallet connection and Phoenix setup
Use a wallet chooser instead of selecting the first detected wallet. Detect Solana wallets through Wallet Standard and validate account-level message signing, mainnet access, and version-0 transaction support. Offer a sign-transaction broadcast fallback when a combined sign-and-send method is unavailable. Show installation links separately from detected wallets. Reset the application session after wallet or account changes.

The rule ticket includes Wallet, Phoenix, and Permission setup steps. A missing account directs the user to Phoenix with the matching wallet address, then offers an explicit recheck. Refresh account status when the user returns. RPC and service failures display retry states and must never imply the account does not exist. Permission transactions remain pending until an on-chain authority read confirms the intended state. Keep submitted transaction links visible through temporary account-read errors.

## Dropdowns and chevrons
All visible chevrons and selection indicators use the shared Hugeicons wrapper. Trigger, trade-action, and wallet-account menus use a shared Base UI Select component with white surfaces, cool borders, blue focus and selection, and descriptive option rows. Phoenix symbols use a themed autocomplete so custom symbols survive blur and Escape. Browser-default select menus, datalist suggestions, disclosure markers, and number spinners are removed from the interface. Menus preserve keyboard selection, dismissal, disabled states, touch targets, and viewport collision handling.

## Visual hierarchy refinement, 7 December 2026
- Header, navigation and category spacing stay compact. Monitoring lives in a labelled status disclosure in navigation. Detailed check timestamps and live execution state remain available inside it.
- Market cards show event and outcome separately, preserving the full accessible market name. A thin bar derives only from the real YES probability. Category labels appear once. No invented charts or histories.
- Practice, Alerts and Live use visible keyboard-accessible mode tabs. The active mode appears again beside submission, with real funds identified for Live.
- The editor groups primary inputs under When and Then. Expiry and saved personal limits share one disclosure. Limit settings use an independent form, while the fixed submit button remains associated with the rule form for native validation.
- Primary form text is 14px, secondary information generally 12px, and mobile inputs 16px. Existing logo, white canvas, blue actions, semantic green/red and Hugeicons remain the visual system.
- Rules and activity use common desktop columns for market, action/mode and outcome. Mobile uses compact records with labelled mode and status. Pending and unconfirmed states retain recovery information.
