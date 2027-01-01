# FlipScout competitor parity matrix

Checked Dec 30, 2026. Clean room feature parity only. No proprietary code,
copy, assets, or private APIs were copied. Competitor claims below summarize
public product pages and comparison coverage for Crosslist, Vendoo, List
Perfectly, and Nifty. Marketplace routes summarize public developer docs where
available and honest assisted browser routes where no public listing API was
found.

## How to read this

- Parity means the user job is covered in FlipScout now, even if execution is
  a queued Muse worker job rather than a vendor cloud bot.
- Assisted means Grayson logged in browser or Muse connector. FlipScout does
  not claim direct auto posting for assisted channels.
- Official API means a public or approved partner route exists, but account
  approval, OAuth, policies, or backend secrets still block live use.
- External blockers only: official API approval, marketplace login, Supabase
  SQL, backend keys, App Store requirements.

| Feature | Competitor | FlipScout before | FlipScout after | Blocker |
|---|---|---|---|---|
| Thrift decision, max pay local vs shipped | Crosslist, Vendoo, List Perfectly, Nifty, eBay, Poshmark, Mercari | Strong core | Kept front and center, readiness added below decision | None |
| Shelf scan and haul batch | Thrift scanner apps | Strong core | Kept, no clutter added | None |
| Cross post everywhere | Crosslist, Vendoo, List Perfectly, Nifty | One job, all channels queued blindly | Channel readiness, blocked channels skipped, ready channels queued, route and approval stop per channel | Marketplace login, API approval |
| Channel required fields | Crosslist, Vendoo, List Perfectly, Nifty | Partial prep questions | Brand, size, category, condition, photo, price, pickup, exact model checks before queue | Marketplace category changes |
| Photo limits and category mapping | Crosslist, Vendoo, List Perfectly, Nifty | Generic packet | Per channel photo limit, photo count, mapped category, title limit, warnings | Marketplace rule changes |
| Duplicate prevention | Crosslist, Vendoo, List Perfectly, Nifty | Weak | Already live skipped, idempotency key, duplicate active job guard, duplicate listings flagged by title and size with dedupe delist keeping the newer copy | Worker must check live account before draft |
| Retry failed channel only | Vendoo, Nifty, Crosslist | Whole job retry risk | Retry failed channels button, retryOf, posted channels excluded | Worker login |
| Delist sold everywhere | Crosslist, Vendoo, List Perfectly, Nifty | Manual checklist and tasks | Mark Sold guards local respawn and queues mark_sold_everywhere for every live channel including sold channel; Remove asks Delete off all platforms with exact platforms and URLs, Delete everywhere queues approved permanent delete job, App only local, tombstone prevents respawn, readback required | Marketplace login, sale detection |
| Sale detection | Nifty, Vendoo, Crosslist, List Perfectly | Facebook and Poshmark private sync inbox | Inventory sync job, freshness labels, sold delist job | Official webhooks or logged in worker polling |
| Relist stale | Crosslist, Vendoo, List Perfectly, Nifty | Copy plan and reset clock | Stale panel queues relist_stale, bulk relist, approval stop | Marketplace login, anti bot rules |
| Price sync | Crosslist, Vendoo, List Perfectly, Nifty | Local price only | Stale drops, bulk edit, and single drop queue price_sync with old and new prices | Marketplace login |
| Bulk import | Crosslist, Vendoo, List Perfectly, Nifty | Paste, CSV, JSON, screenshot, Muse import | Kept plus More hub bulk import entry | Marketplace login for live fetch |
| Bulk export | Crosslist, Vendoo, List Perfectly | Partial backup | Inventory CSV, accounting CSV, my data JSON | None |
| Bulk actions | Crosslist, Vendoo, List Perfectly, Nifty | Limited | Listings select, bulk price sync, bulk relist, bulk edit percent | Worker login |
| Bulk edit | List Perfectly, Vendoo, Crosslist | Item by item | Percent price edit selected only plus price sync job | Worker login |
| Templates | Crosslist, Vendoo, List Perfectly, Nifty | Templates tab | Kept, seeded channel templates | None |
| Inventory sync status | Crosslist, Vendoo, List Perfectly, Nifty | Connected count and last synced | Route label, Fresh sync or Stale sync, queue inventory sync linked only | Supabase SQL, worker schedule |
| Linked accounts | Crosslist, Vendoo, List Perfectly, Nifty | Facebook and Poshmark auto, others Muse | Honest route labels, no passwords stored, connect guidance | OAuth approval, marketplace login |
| Analytics | Crosslist, Vendoo, List Perfectly, Nifty | Profit totals | More hub analytics, sell through, channel performance, stale count | Real marketplace views and watchers need APIs |
| Stale automation | Nifty, Vendoo, Crosslist | Suggestions | AI refresh stagnant listings: one button, preview batch, AI choose or slight drop or repost, very old listings repost plus drop, age shown, floor and cooldown guardrails, approve queues price sync and relist jobs with status results | Worker schedule |
| UX simplicity | Crosslist, Vendoo, List Perfectly, Nifty | Dense inventory screens | Core 40 percent front every tab, detail drawer one tap, one compact toolbar, select mode bulk, flush opaque bottom tab bar | None |
| Buyer messages | eBay, Poshmark, Mercari, Nifty offers | Buyer assistant | Kept plus More guidance, scam screen, floor guardrail | Marketplace messaging APIs |
| Offer automation | Nifty, Vendoo | Manual counter draft | Floor based draft only, no auto send | Marketplace rules and login |
| Shipping labels | eBay, Poshmark, Mercari, Crosslist | Shipping estimate | Guidance to buy in sold channel, weigh packed, keep receipt, no buyer label | Carrier and marketplace label APIs |
| Accounting exports | Crosslist, Vendoo, List Perfectly | Profit view | Accounting CSV with sold price, cost, fees, shipping, fix up, net | None |
| Photo tools | Vendoo, List Perfectly, Crosslist | Photo upload and limits | Guidance, square crop advice, per channel limits | Background removal backend or model |
| Search and filters | Crosslist, Vendoo, List Perfectly, Nifty | Channel filter and sort | Search title brand model category SKU, saved views | None |
| Saved views | Crosslist, Vendoo, List Perfectly | None | Save and restore search, filter, sort | None |
| Notification settings | Crosslist, Vendoo, Nifty | Toasts only | Stale, sold, failed job, stale sync settings | Push backend |
| Onboarding | Crosslist, Vendoo, List Perfectly, Nifty | Implicit | More hub onboarding checklist | None |
| Account deletion and export | App Store expectation | Settings partial | Export my data and delete device data in Privacy | Supabase account deletion backend |
| Privacy policy | App Store expectation | Scattered copy | Privacy section in More, docs here | Public hosted policy URL for store |
| Support page | Crosslist, Vendoo, List Perfectly, Nifty | None | Support section in More with job failure path | Public support URL for store |
| Error monitoring | SaaS competitors | None | Local error log with secret redaction | Backend error service optional |
| Accessibility | App Store expectation | Good base | Labels, focus, live regions kept and documented | Native shell audit |
| Browser extension | Crosslist, Vendoo, List Perfectly, Nifty | None | Clean room assisted extension scaffold in extension | Store review, marketplace terms |
| Backend worker | Nifty, Crosslist, Vendoo | Agent job inbox and worker script | New job types, playbooks, API stubs, parity audit | Supabase SQL, worker schedule, backend keys |
| Official APIs | Crosslist, eBay, Whatnot | Packet only | eBay and Whatnot route labels, API stubs with env OAuth placeholders | API approval and OAuth |
| Partner APIs | Depop, StockX | Packet only | Partner route labels and stubs | Partner approval |
| Assisted browser routes | Vendoo, List Perfectly, Nifty | Muse packet | Per channel worker instruction and approval stop | Logged in browser |

## Marketplace route truth

| Channel | Route | Approval stop | Blocker |
|---|---|---|---|
| Facebook Marketplace | Assisted browser draft or Muse connector | Before publish, hide from friends set before posting when requested | No public personal listing API found, login |
| eBay | Official API route | Before publish offer | OAuth, business policies, inventory location, category specifics |
| Poshmark | Assisted browser draft | Before publish | No official public listing API found, login |
| Mercari | Assisted browser draft | Before publish | No official public listing API found, login |
| OfferUp | Assisted browser draft | Before publish | No public listing API found, login |
| Depop | Partner API when approved, otherwise assisted | Before publish | Partner approval and API key |
| Craigslist | Assisted browser draft | Before publish | No public listing API found, login and local rules |
| Whatnot | Official API route | Before merchandising or show placement | Approved seller, token or OAuth server side |
| Grailed | Assisted browser draft | Before publish | No official public listing API found, login |
| StockX | Partner API when approved | Before ask placement | Partner approval, exact product size condition |
| GOAT | Assisted browser draft | Before publish | Exact product size condition, login |
| Local / Other | Manual | Before publish | None |

## Sources checked Dec 30, 2026

- https://developer.ebay.com/api-docs/sell/static/inventory/inventory-item-to-offer.html
- https://developer.ebay.com/develop/api/sell/inventory_api/offer/createOffer
- https://developer.ebay.com/develop/api/sell/inventory_api/offer/publishoffer
- https://developers.whatnot.com/getting-started/introduction
- https://developers.whatnot.com/whatnot-seller-api
- https://developers.whatnot.com/api-reference/tag/products/post/products
- https://partnerapi.depop.com/api-docs
- https://partnerapi.depop.com/api-docs/getting-started/your-first-listing
- https://www.analyticsinsight.net/ecommerce/vendoo-vs-list-perfectly-vs-crosslist-vs-nifty
- https://www.fliprofit.com/tools/best-crosslisting-apps
- https://thepocketprice.com/blog/best-crosslisting-apps-for-resellers
- https://www.tracknlist.com/blog/best-crosslisting-apps-2026/

## Parity audit loop

Run `python3 tools/parity_audit.py --loops 10`. The audit checks the same
feature list ten times against app, docs, extension, worker, and API stubs so
regressions surface before push. A pass means feasible parity is present.
External blockers remain listed above and are not hidden as done.

## Final gate sector verdict

| Sector | Verdict | Exact setup step if blocked |
|---|---|---|
| Thrift decision | FlipScout better: photo decision, local vs shipped max pay, shelf scan, haul, velocity, channel fit | None |
| Cross post preparation | Parity or better: readiness blockers before queue, route truth, photo limits, category mapping, duplicate guard | None for preparation |
| Cross post execution | External blocker | Run updated `supabase/agent_jobs.sql` in Supabase SQL Editor, connect Muse pairing code in FlipScout, schedule Muse worker to claim jobs, log into assisted marketplaces in that browser |
| eBay execution | External blocker | Create eBay developer app, complete OAuth seller consent, opt into business policies, create payment, fulfillment, return policies and inventory location, store refresh token only on backend worker env |
| Whatnot execution | External blocker | Get approved live seller access, create personal access token or OAuth app, store token only on backend worker env, approve merchandising step in FlipScout |
| Depop execution | External blocker | Apply for Depop partner Selling API, receive API key and seller id, store only on backend worker env |
| StockX execution | External blocker | Apply for StockX partner API, map exact catalog product and size, store key and token only on backend worker env |
| Facebook, Poshmark, Mercari, OfferUp, Craigslist, Grailed, GOAT execution | External blocker | Log into each marketplace in Muse browser, keep session active, worker creates draft and stops before publish for approval |
| Sale detection and auto delist | External blocker for fully automatic detection, parity for queued delist | Schedule worker inventory sync polling or connect official webhooks where available, then Mark Sold or sync detection queues delist everywhere |
| Relist and price sync | Parity or better for queued jobs with AI refresh preview and guardrails, external blocker for unattended execution | Same Supabase SQL, worker schedule, and marketplace login steps above |
| Duplicate listing cleanup | Crosslist, Vendoo, List Perfectly, Nifty | Parity or better in app: duplicate flag on card, dedupe delist in AI refresh preview | Worker login to execute delist |
| Bulk import, export, edit, actions | Parity or better in app | Live account import still needs marketplace login or Muse fetch |
| Templates, search, saved views | Parity | None |
| Analytics | Parity for inventory, sell through, channel performance. Competitors better for marketplace views, watchers, likes | Connect official marketplace analytics APIs where available and store credentials backend only |
| Buyer messages and offers | FlipScout safer: floor guardrail and scam screen, no auto send. Competitors better for in inbox automation | Connect marketplace messaging APIs where allowed, keep human approval before send |
| Shipping labels | Competitors and marketplaces better | Connect carrier or marketplace label API backend, add payment method, address verification, label purchase approval |
| Photo tools | Competitors better for background removal | Add backend image model or API key, upload consent, cost limits, before and after preview |
| Notifications | Settings parity, push external blocker | Add web push or native push backend, VAPID or APNs keys, user permission flow |
| Privacy, support, account deletion | In app parity, store blocker | Publish public privacy policy and support URLs, add Supabase account deletion function, test deletion end to end |
| Error monitoring | Local parity, SaaS competitors better for remote alerts | Add backend error service DSN server side, consent copy, secret redaction test |
| Accessibility | Parity base, native audit blocker | Test VoiceOver and TalkBack on device, fix focus order, publish accessibility statement |
| Browser extension | Scaffold parity, store blocker | Add icons, privacy policy URL, support URL, host permission justification, submit Chrome Web Store and Edge Add ons review |
| App Store | External blocker | Apple Developer account, Capacitor shell, icons, splash, screenshots, privacy labels, support and privacy URLs, account deletion, Sign in with Apple if social login, backend AI key proxy and abuse limits |

Final gate rule: if a sector is not parity or better, it must appear above as
an external blocker with exact setup step. No hidden fake done claims.
