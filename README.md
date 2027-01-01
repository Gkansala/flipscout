# FlipScout

Reseller scanner and profit ledger. Single-file PWA in `index.html`, service worker in `sw.js`.

## Run locally

Serve the folder over HTTP so the service worker and camera APIs behave correctly:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`.

## Testing and test driven development

FlipScout uses Playwright as its permanent regression harness because the app is a static JavaScript PWA. Tests run the real app in Chromium against a local server, seed deterministic guest or cloud state, mock Gemini and Supabase at the network or client boundary, and assert persisted state as well as visible behavior. The suite is the baseline for current working behavior: scan, shelf, haul, closet, queue, prep, listings, sold, profit, templates, settings, auth, guest mode, import, export, backup, sync, outbox, storage, secrets, XSS, uncosted accounting, routing, sorting, grid, drawer, modal, QR, barcode mocks, offline behavior, service worker, mobile, desktop, accessibility, and keyboard behavior.

Install once:

```bash
npm ci
npm run test:install
```

Run the fast smoke sweep while iterating:

```bash
npm run test:smoke
```

Run the full mobile and desktop sweep before pushing:

```bash
npm run test:full
```

Other useful commands:

```bash
npm test
npm run test:mobile
npm run test:desktop
npm run test:headed
npm run test:ui
npm run test:ci
```

`test:smoke` runs the tagged critical path on mobile Chromium. `test:full` and `test:ci` run every suite on mobile Chromium and desktop Chromium. GitHub Actions runs the full sweep on push and pull request.

### Red, green, refactor workflow

1. Red: write or update the smallest Playwright test that describes the required behavior. Run it and confirm it fails for the expected reason before changing app code.
2. Green: make the smallest app change that satisfies the test. Do not weaken assertions to hide a real regression.
3. Refactor: clean up only after the targeted test passes, then run smoke.
4. Baseline: for bug fixes, add a regression test that would have caught the bug. For behavior changes, update the baseline test in the same commit and explain the intentional change in the commit body.
5. Verify: run `npm run test:full` before pushing app, test harness, workflow, or documentation changes that affect development process.
6. Visual check: when layout changes, inspect mobile screenshots before pushing. Playwright failure screenshots and traces are written to `test-results/` and are gitignored.
7. Version check: if app code changes, bump the visible app version and service worker cache version together. Test only, documentation only, and workflow only changes do not need an app version bump.

### Requirements checklist for future changes

- [ ] Requirement or bug is stated in user visible terms.
- [ ] Failing test was added or updated first, or the change is explicitly test only baseline coverage.
- [ ] Test covers persisted state when data changes, not only toast text.
- [ ] Secrets, raw API photos, sync codes, and marketplace passwords are not exported, logged, or synced.
- [ ] Uncosted items stay out of net profit, margin, ROI, and chart math while still counting in gross sales volume.
- [ ] Mobile tap targets, keyboard avoidance, modal focus, Escape behavior, and one bottom tab bar still work.
- [ ] Offline save, outbox retry, service worker cache version, and reload persistence still work when touched.
- [ ] Import, export, backup, private sync, cloud sync, and dedupe behavior still work when touched.
- [ ] XSS strings render as text and spreadsheet exports neutralize formula cells when touched.
- [ ] `npm run test:smoke` passes during iteration.
- [ ] `npm run test:full` passes before push.
- [ ] Commit message explains why, what changed, tests run, and risk or rollback notes.

### Strong commit message template

Use a specific subject, then a body that future developers can audit without guessing:

```text
Fix mobile Grab tap after tag keyboard closes

Why:
The first tap on Grab could miss because keyboard avoidance moved the
fixed action bar during touchend, so a thrift decision did not save.

What changed:
Keep keyboard avoidance active briefly after blur so Pass and Grab stay
still during the tap that closes the keyboard. Bump FlipScout to v29.

Tests:
Added Playwright regression coverage for mobile Grab after tag entry.
Ran npm run test:smoke and npm run test:full.

Risk:
Low. The grace period only affects fixed scan actions after a typing
field loses focus. Revert this commit to restore v28 behavior.
```

Keep commits logically separate when practical: app fix, test harness, documentation, and workflow should not be blended into one opaque commit.

## What it does

- Guest, local profile, and optional synced account modes
- Visible app version in the footer and Settings, matching the service worker cache version
- Item, Shelf, and Closet scan modes
- Thrift scan from camera or camera roll, with Local max pay and Shipped max pay before tag entry, velocity and channel-fit badges, and Grab local / Grab to ship / Negotiate / Pass verdicts
- Shelf Scan: photograph a whole shelf, get an annotated photo with numbered green win, yellow closer look, and gray skip pins, ranked cards, tap to zoom focus, tag price decisions, Grab to Queue, Pass, wrong item fix, closer photo rescan, and saved shelf scans
- One-field identification fix ("Wrong item? Fix it") that parses brand/model, shows size only when relevant, and always reprices via saved/known prices or AI
- Post-scan declutter: compact Add photo / Upload / Barcode row, fixed Pass and Grab actions with undo, and tag input scroll padding above the tab bar
- Complete cost model: channel fees, shipping, packaging, purchase tax, return reserve, storage, labor, target profit, and target ROI
- Sourced sold comps entered or imported by the user, with median, typical range, confidence, source, date, condition, shipping, and optional link
- Photo cleanup: brightness, contrast, color, square crop, clean backdrop padding, cover download
- Listing copy per channel with condition notes, known flaws, and keywords
- Import existing listings from Facebook Marketplace, eBay, Poshmark, Mercari, OfferUp, Depop, Craigslist, Whatnot, Grailed, StockX, GOAT, and local or other selling places through Muse JSON, pasted links or text, CSV, JSON, screenshot extraction with an AI key, or manual entry, with dedupe by listing URL or title
- Bought-for price from back in the day plus optional fix-up cost, editable in Queue, Listings, Mark Sold, and Profit
- Grouped cross-post status tracking for local, general resale, and fashion or sneaker channels, plus delist tasks after a sale
- Inventory aging actions at 14, 30, and 60 days
- Barcode scanning with `BarcodeDetector` when the browser supports it, manual code/tag fallback, cached comps by barcode or item name
- Offline scan queue and network-first service worker with cached app shell
- Offer assistant with floor guardrail and scam-pattern warnings
- Simple profit ledger: spent, revenue, net profit, ROI, days to sell, chart, completed sales, optional fix-up cost and cleaning time, and CSV export
- Data export, inventory clear, and profile deletion controls
- Backend Muse agent jobs: Post to all recommended marketplaces from Listing Prep submits a background job to the Supabase agent inbox, with per marketplace price, copy, queued, posting, posted, failed, and needs approval status plus result links in Queue. Ask Muse stays collapsed in Queue for research comps, price checks, and listing help. Copy fallback remains secondary.

## Honest limits

- FlipScout does not fetch live sold listings. Comps are user-entered, imported, cached, or clearly labeled AI estimates.
- FlipScout itself does not log into or directly post to external marketplaces. The Post to all recommended marketplaces button creates a backend Muse job. A trusted Muse worker claims it, prepares drafts in Grayson logged in browser, writes status and links back, and stops at needs approval before publishing unless Grayson approves in FlipScout.
- As a static web app, FlipScout cannot securely log into selling accounts by itself. Import and posting use Muse fetching or acting through connected accounts, pasted data, files, screenshots, or manual entry rather than direct account sync. Marketplace passwords are never stored in FlipScout or job payloads.
- Shelf Scan locations depend on AI returning usable bounding boxes. Without coordinates, FlipScout shows the ranked list and says locations were not returned.
- Photo cleanup does not perform true background removal.
- Barcode and tag recognition depend on browser support. Manual entry always remains available.
- Fee and shipping figures are estimates, not financial or tax advice.
- Background execution needs the one time Supabase agent inbox setup and a Muse scheduled worker run that claims jobs with `tools/agent_worker.py`. Without that setup, jobs stay honestly labeled in the local outbox. Copy fallback and best effort Muse app handoff remain secondary paths.

## Development history

Commits are intentionally incremental and revertible:

1. Auth, guest mode, navigation, and accessibility
2. Aisle verdict and complete profit math
3. Sourced sold comps with confidence ranges
4. Photo cleanup and richer listing copy
5. Cross-post status and inventory aging actions
6. Barcode capture and offline scan queue
7. Offer assistant, tax ledger, and data controls
8. Loading, haptics, accessibility, and documentation polish
9. Muse handoff without clunky manual copy-paste
10. Listing prep simplification and tag-price verdict
11. Fast repeat scanning, remove with undo, centered header, GitHub Pages hosting
12. Camera roll upload, local and shipped max pay, velocity badges
13. Modern Apple-style interface polish
14. Simple profit tracking with optional fix-up costs
15. Monochrome Apple redesign with visual QA
16. Inline identification correction and post-scan declutter
17. Visible version and Muse app first handoff
18. Annotated Shelf Scan mode
19. All channel listing import and bought-for costs
20. Mobile profit table polish after visual QA
21. Test10 fixes: shelf pin alignment, single status, declutter, profit cards

Use `git log --oneline` to inspect the sequence and `git revert <sha>` to roll back one feature without discarding later work.

## Hosting

FlipScout is a static PWA and is deployed with GitHub Pages from the `main` branch root. Pushes to `main` publish automatically without Netlify deploy credits or a hosting badge. The app has no server functions; Supabase and Gemini calls run client side with user supplied configuration.

## Account confirmation email setup

Sign up and resend confirmation pass `emailRedirectTo` for the current app URL, and on GitHub Pages that is `https://gkansala.github.io/flipscout/`. Supabase only honors redirect URLs allowlisted in the dashboard, so in the Supabase project go to Authentication, then URL Configuration, and set:

- Site URL: `https://gkansala.github.io/flipscout/`
- Redirect URLs: add `https://gkansala.github.io/flipscout/` and, for local development, `http://localhost:8000/`

Without that allowlist entry, confirmation and password reset links fall back to the dashboard Site URL, which may point at an old Netlify deploy or localhost, and sign in then fails with email not confirmed. The app handles the return link tokens and errors, shows resend confirmation with a cooldown, and prefills Sign In after sign up.

If confirmation emails do not arrive, the built in Supabase email service is rate limited and often lands in spam. For a personal app, the low friction option is Authentication, then Providers, then Email, turn off Confirm email, and Save. New sign ups then get a session immediately and the app signs them straight in. Existing unconfirmed users still cannot sign in until confirmed, so confirm them once under Authentication, then Users, select the user, and use the confirm action, or delete that unconfirmed user and sign up again after turning Confirm email off. For a public launch, keep Confirm email on and configure custom SMTP under Authentication, then Emails, then SMTP Settings.

## Linked selling accounts and private import links

Listings shows Linked selling accounts for Facebook Marketplace, eBay, Poshmark, Mercari, OfferUp, Depop, Craigslist, Whatnot, Grailed, StockX, GOAT, and Local / Other. FlipScout is static and never asks for or stores marketplace passwords. Linking means Muse fetches listings through its connected accounts and returns import data. Sync with Muse shows numbered steps: 1 copy the channel request and open Muse, 2 Muse fetches listings and returns a private import link or JSON, 3 tap the link or paste the full link or JSON into the green Step 3 box in the Linked accounts or Import modal. Pasting a link or JSON imports automatically and dedupes.

Muse can return a private one tap link in the form `https://gkansala.github.io/flipscout/#import=g.<gzip-base64url>`. The app removes the payload from the address bar immediately, asks for confirmation, dedupes by listing URL, sends active or paused listings to Listings and sold listings to Profit, marks the channel linked via Muse with last synced date, then prompts bought for prices one by one with skip. Treat import links as private because they contain listing data.

## Automated sync and agent inbox

Listings Tools shows an Automated sync and agent inbox card with a private Connect Muse pairing code. Give Muse that code once. The same code hash protects listing imports and backend agent jobs. The code itself is never stored in Supabase, job payloads, or result payloads.

Listing imports: Muse posts listing payloads with `tools/post_sync_import.py --code <code> --channel <channel> --file <listings.json>`, using only the publishable Supabase key and the SHA-256 hash of the code. FlipScout polls every 30 seconds while visible, auto imports pending payloads, dedupes by listing URL, acknowledges imported rows, and prompts bought-for prices. Manual Sync with Muse and Step 3 paste import remain as fallback.

Agent jobs: Listing Prep has the primary Post to all recommended marketplaces button. It submits a `post_everywhere` job with sensible recommended channels only, per marketplace price and copy, item facts, capped photos, and approval required before publish. Queue shows job status and per marketplace queued, posting, posted, failed, or needs approval state with result links. Ask Muse is collapsed in Queue for `research_comps`, `price_check`, `listing_help`, and secondary `post_everywhere` jobs. If Supabase is unavailable or setup is missing, the job stays in the local outbox and FlipScout says so instead of claiming it posted.

Worker flow for a Muse scheduled run:

```bash
FLIPSCOUT_SYNC_CODE=FS-XXXX-XXXX-XXXX-XXXX python3 tools/agent_worker.py claim --limit 3
FLIPSCOUT_SYNC_CODE=FS-XXXX-XXXX-XXXX-XXXX python3 tools/agent_worker.py needs-approval --job-id <uuid> --result-file result.json
FLIPSCOUT_SYNC_CODE=FS-XXXX-XXXX-XXXX-XXXX python3 tools/agent_worker.py complete --job-id <uuid> --result-file result.json
```

The worker claims queued jobs atomically, marks them working, writes per marketplace status and URLs back after each channel, stops at needs approval before publishing, then publishes only after Grayson approves in FlipScout and the job returns to queued with approval granted. Result JSON should include `summary` and `platforms`, where each platform has `status`, `price`, optional `url`, and optional `error` or `message`.

One time setup: run `supabase/sync_inbox.sql` and `supabase/agent_jobs.sql` in the Supabase SQL Editor. The app setup SQL includes both. Table access is revoked from anon and authenticated roles; submit, get, claim, update, post, and ack happen only through security definer functions requiring the pairing code hash.


## Private Facebook and Poshmark sync

Listing snapshots are private. Muse posts them to the Supabase sync inbox with the pairing code hash, and FlipScout polls that inbox on load, after sign in, and when Listings opens. It dedupes by listing URL, updates existing price and status, applies removals, sends sold listings to Profit, records last synced time, and prompts bought-for prices for newly imported listings. No listing snapshot or photo is stored in the public repo or site.


## v22

Raw photos are analyzed before storage compression, with category prompt presets for bags and accessories, apparel, footwear, electronics, sporting, outdoor, home, furniture, tools, and collectibles. AI calls run through a throttled one at a time queue. Thrift Haul batch capture analyzes many items, then grab or pass each with SKU assignment. Listing Prep has section approve and regenerate controls plus saved per marketplace pricing and shipping defaults. Queue and Listings items get short SKU QR tags that scan back to the record. An IndexedDB outbox records saves and flushes on online, focus, visibility resume, and pageshow. Stale listings get bulk suggested drops and a relist plan, buyer messages get intent based short warm drafts with scam warnings, and sold comps show a confidence score with conservative percentile. No live sold data is invented.

## v23

Raw API photos for haul and shelf scans live in memory and IndexedDB, never localStorage or cloud state. The sync outbox clears only after Supabase upsert succeeds and keeps rows for retry on failure. Signed out status reads Local only. Hosting badge cleanup code is removed and bottom padding is trimmed. AI queue retries 429 and 5xx responses with exponential backoff and jitter. Sold comps explain confidence. SKU QR tags render locally as SVG and work offline. Listing Prep section regenerate uses AI when a key is saved, with labeled local fallback.

## v24

Haul and shelf closer analysis use each item category prompt preset instead of the main Thrift tab category. Outbox flush clears only rows up to the flushed batch max ID, so edits made during upload stay queued and flush next.

## v25

Bottom thumb dock adds Camera / Scan, Haul Batch, and Templates with safe area padding and keyboard avoidance. Templates are reusable listing presets with create, edit, duplicate, delete, and apply to Queue or Listings items. Haul Batch can copy selected items as TSV with clipboard fallback. Item financials drawer edits cost and target price with live profit, fees plus shipping, and margin. AI routing recommends Poshmark, Mercari, eBay, or Depop with confidence and manual override. Uncosted sold items count in gross sales volume but are excluded from net profit, net margin, chart, and ROI. Inventory layout toggles row or grid and persists. Active and Sold support recent, oldest, price, profit sorting plus an Uncosted Sales filter; profit sort puts uncosted items last.


## v26

Single bottom tab bar only: Thrift (with Item, Shelf, Haul, and Closet modes), Queue, Listings, Profit, and Templates. Body padding returns to 84px plus safe area, with toast and scan actions repositioned above the one bar. Grid view is minimal Marketplace style tiles with square photo, truncated title, price, and a tiny Uncosted pill when needed; tapping a tile opens the financials drawer with item actions. Mobile grid uses three tight columns, two on very narrow screens, four on desktop. Active filter reads Uncosted, Sold reads Uncosted Sales. Financials drawer closes with Escape and restores focus. Closet items explicitly save $0 cost with costKnown true, while legacy $0 items without that flag stay Uncosted until confirmed.


## v27

Refinement only, no new features. Simulated thrift and closet journeys on mobile and fixed the friction found: private sync no longer opens a blocking bought-for modal, AI busy retries no longer multiply, Pass and Grab stay reachable above the keyboard, toast taps pass through, empty Haul and Listings hide dead controls, Templates apply list comes before the collapsed create form, prep copy omits empty measurements and invented flaw claims, backup export strips the AI key, and small tap targets were enlarged.

## v28

Adversarial refinement: cloud and backup secret stripping, local newer state preservation during sign in, account scoped outbox, deleted listing tombstones, disconnect respected by private sync, safer imports and spreadsheet exports, unsupported photo handling, modal focus and Escape, barcode cleanup, mark sold validation.

## v29

Playwright is now the permanent regression harness, with fast smoke tests and a full mobile plus desktop sweep in CI. The baseline covers scan, shelf, haul, closet, queue, prep, listings, sold, profit, templates, settings, auth, guest mode, import, export, backup, sync, outbox, storage, secrets, XSS, uncosted accounting, routing, sorting, grid, drawer, modal, QR, barcode mocks, offline behavior, service worker, mobile, desktop, accessibility, keyboard behavior, AI usage savings, and backend agent jobs.

Data truth, safety, and economics fixes: malformed inventory is normalized instead of bricking startup, duplicate IDs and bogus platforms or channel statuses are repaired, invalid or blank cost stays uncosted, sold average days excludes untrustworthy dates, stale drops respect cooldown, floor, cost, and live status, buyer scam language hard stops accept replies, offer parsing ignores shipping amounts, floor guardrail recalculates above break even and wins over ask price, routing uses word boundaries, bulky furniture stays local, bulky laptops still ship, empty items get no recommendation, and channel defaults copy agrees with per platform prices.

UX simplification: core actions stay visible and depth moves into drawers, popups, and collapsed sections. Listings items come first with Tools collapsed. Prep is Photos, Details, Price with progress and sticky actions. Templates moved out of the bottom bar into More and Queue. Queue rows no longer repeat cost editor information. Routing confidence reads High, Medium, or Low. Scan decision keeps photo, name, max pay, Grab, and Pass visible with details collapsed. Channel management is behind one button instead of many row selects. SKU print shows only the label. Drawer and modal focus, rerender focus, labels, iOS zoom sizing, shelf stage visibility, haul selection, template target selection, and the mobile Grab tap after tag keyboard closes are covered by tests.

AI usage savings: images are resized, center cropped when extreme, and capped before AI. Storage thumbnails are smaller. Prompts are shorter structured JSON. Identical photo hash, barcode, and shelf results are cached. Duplicate analyze taps do not duplicate calls. Cheap model runs first and escalates only on low confidence when the configured model allows it. Custom models are respected. Routing, fees, shipping, floor, and marketplace recommendations stay local with no AI call. Raw `apiPhoto` is deleted after analysis. Bring your own Gemini key remains the model. No backend key switch was added.

Backend agent jobs: recommended marketplaces are sensible multi select channels only. Post to all recommended marketplaces is the primary background job path, not copy paste. It submits to the Supabase agent inbox or stays in the local outbox with honest status. Queue renders job status, per marketplace status, result summary, errors, and listing links. Needs approval jobs can be approved in FlipScout and returned to the worker queue. Ask Muse is secondary and collapsed. `supabase/agent_jobs.sql` adds the job table and submit, get, claim, and update functions. `tools/agent_worker.py` lets a Muse scheduled run claim jobs and write results back without printing or storing the pairing code.

Lower polish items that do not affect data truth, safety, economics, or core flow completion are parked in `docs/backlog.md`.


## v30

Obvious user facing friction only, no invented features. Zoom is allowed again, photo and file inputs are keyboard reachable with a visible label focus ring, and the first scan path says photo, max pay, Grab or Pass, with manual entry still available without an AI key. Repeated Queue, Listings, and Sold actions name their item for screen readers. Channel filter, Haul selection, shelf skip toggle, and Show more rerenders restore focus.

Large row inventories render the first 30 cards in Queue, Listings, and Sold, then load 30 more per tap with a visible count. Grid tiles stay minimal. Clustered shelf pins spread their displayed centers apart while bounding boxes and exact anchors stay unchanged. Queue and Listings Tools can print a batch sheet of offline SKU QR labels, while single label print still shows only that label.

Marketplace fee estimates were checked against current US sources on Dec 30, 2026: eBay most categories at 13.6 percent plus the per order fee, Depop US payment processing without a US selling fee, Grailed commission tiers plus Stripe processing, and Facebook Marketplace shipped checkout at 10 percent with an 80 cent minimum while local pickup stays zero. Tax and optional promotion or boosting fees are excluded because FlipScout does not receive them.

## v31

Competitor parity push against Crosslist, Vendoo, List Perfectly, Nifty, eBay,
Poshmark, Mercari, and thrift scanner apps. Full matrix:
`docs/competitor-parity.md`. Worker tactics: `docs/automation-playbooks.md`.

Prep now shows channel readiness before Post everywhere. Blocked and already
live channels are skipped. Ready channels queue with route, mapped category,
photo limit and count, shipping default, approval stop, worker instruction,
readiness blockers, and idempotency key. Duplicate active jobs are refused.
Agent jobs can retry failed channels only. Mark Sold queues delist everywhere
for unchecked channels. Stale drops and bulk edit queue price sync. Stale and
bulk relist queue relist jobs. Listings gained search, saved views, bulk
selection, bulk price sync, bulk relist, and percent bulk edit. Linked
accounts show official, partner, assisted, or manual route plus Fresh sync or
Stale sync, and can queue inventory sync for linked channels only.

More hub depth stays collapsed: analytics, sell through, channel performance,
saved views, notification settings, onboarding checklist, buyer message,
shipping label, and photo tool guidance, privacy, support, accessibility,
local error log with secret redaction, bulk import, inventory CSV, accounting
CSV, my data export, and device data deletion.

Clean room tactics scaffold: `extension/` assisted browser helper,
`tools/marketplace_api.py` env only OAuth and partner API stubs with dry run,
`tools/parity_audit.py --loops 10`, and expanded `tools/agent_worker.py`
channel rules. No proprietary code or assets. No marketplace passwords stored.
No fake auto posting claims.

External blockers only: run updated `supabase/agent_jobs.sql` once, schedule or
run the Muse worker, marketplace logins for assisted channels, eBay OAuth and
business policies, Whatnot approved seller access, Depop and StockX partner
approval, backend keys for push, labels, background removal, and hosted AI,
plus App Store and extension store review assets.
