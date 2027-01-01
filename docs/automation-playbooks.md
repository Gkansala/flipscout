# FlipScout automation playbooks

Clean room playbooks for the Muse worker and the assisted browser extension.
Never store marketplace passwords, tokens, cookies, or payment details in
FlipScout, job payloads, extension storage, or results. Stop before publish
unless approval grantedAt is set in the job payload or in result.approval (in app Approve records it there). AI refresh Approve batch grants approval in the payload, so price_sync and relist_stale execute without a second approval stop. Delist sold items promptly.
Write per channel status and URL back after each channel. Retry failed
channels only.

Remove Delete everywhere: payload.action delete_everywhere means Grayson
confirmed "Delete off all platforms?" in FlipScout. That is approval for
permanent external delete on every platform in the job, not mark sold and
not app only. Facebook: delete exact listing_id from URL through connector,
verify my-listings or details absent. Poshmark: delete or deactivate exact
listing in logged in session, verify absent or inactive. Other channels:
official API when approved, otherwise assisted browser delete or deactivate
with readback. Never success from a click alone.

## Shared job flow

1. Claim job with `tools/agent_worker.py claim`.
2. Read payload type, readiness, platformListings, idempotencyKey, retryOf.
3. Skip blocked, already live, posted, or delisted channels as appropriate.
4. Check the live account for a duplicate title, SKU, photo, or URL before
   creating anything.
5. Use official API only when connected and approved server side. Otherwise
   assisted browser draft in Grayson logged in session.
6. Respect photo limit, category, shipping default, title limit, and
   approvalStop.
7. Update job after each channel with status and URL.
8. Mark needs_approval at the stop point, failed with a plain reason, or done
   only when every requested channel has a truthful status.

## Facebook Marketplace

- Route: Muse Facebook connector when available, otherwise assisted browser.
- Set hide from friends before posting when requested. Never publish first
  and toggle after.
- Offer shipping plus local pickup unless payload says local only.
- Category, condition, price, photos, pickup area required.
- Stop before publish. After approval, publish and return listing URL.
- Mark sold: connector has no mark sold edit. Browser mark sold when available, otherwise delete exact listing_id from URL through connector. Verify my-listings or details readback sold or absent, then return delisted status.

## eBay

- Route: official Sell Inventory API when OAuth and policies are connected.
- Flow: inventory item, offer, publish offer.
- Requires business policies, payment, fulfillment, returns, inventory
  location, category, item specifics, price, quantity.
- Stop before publish offer. Return offer or listing URL.
- Price sync: revise offer price. Relist: check ended listing rules first.
- Delist: end offer or set quantity zero through approved route.

## Poshmark

- Route: assisted browser draft, public closet sync.
- Brand, size, category, condition, photos, price required for apparel.
- Buyer shipping default. Bundle and offers copy allowed.
- Stop before publish. Do not automate sharing or relisting bots.
- Mark sold or delist: delete listing after sale in FlipScout or elsewhere, verify closet or listing readback inactive or absent.

## Mercari

- Route: assisted browser draft. Importer draft only when Mercari offers it.
- Category, condition, shipping weight, price, photos required.
- Stop before publish. Return draft or live URL.
- Delist: deactivate or delete after sale elsewhere.

## OfferUp

- Route: assisted browser draft, local first.
- Pickup area, category, condition, price, photos required.
- Stop before publish. Do not message buyers without approval.
- Delist: mark sold or remove.

## Depop

- Route: partner Selling API only after Depop approval. Otherwise assisted.
- Brand, size, category, condition, shipping, 8 photos max in packet.
- Stop before publish. Return listing URL.
- Delist: delete or mark sold through approved route.

## Craigslist

- Route: assisted browser draft, local.
- Title limit, pickup area, price, photos, category required.
- Stop before publish and before any email verification step that needs user.
- Delist: delete post after sale elsewhere.

## Whatnot

- Route: official Seller API for approved live sellers.
- Product creation is not sale placement. Variant, price, inventory, and
  merchandising are separate.
- Stop before merchandising or show placement.
- Delist: remove merchandising and inventory through approved route.

## Grailed

- Route: assisted browser draft.
- Brand, size, category, condition, measurements when available.
- Stop before publish. Do not use refresh or price drop bots.
- Mark sold or delist: delete listing after sale in FlipScout or elsewhere, verify closet or listing readback inactive or absent.

## StockX

- Route: partner API only after approval.
- Exact product, size, new condition required. No fuzzy matching.
- Stop before ask placement.
- Delist: cancel ask through approved route.

## GOAT

- Route: assisted browser draft.
- Exact product, size, new condition required.
- Stop before publish.
- Delist: remove listing after sale elsewhere.

## Local / Other

- Route: manual.
- Copy packet, post by hand, paste URL back into FlipScout.
- Delist manually and mark channel delisted.

## Extension tactic

The extension in `extension/` is a clean room assisted helper. It accepts a
FlipScout packet, shows a checklist on marketplace pages, and fills obvious
title, description, and price fields only after the user clicks Fill draft.
It does not submit forms, click publish, read cookies, store passwords, or
bypass login, captcha, rate limits, or marketplace rules.


## Unified inbox and sale alerts (v48)

Inbox is a bottom tab: Thrift, Queue, Listings, Inbox, Profit. More is the
top right action on each page. Inbox filters are All, Messages, Offers, and
Sales. Alerts are deduped in app events for message, offer, sale, and failed
action. Repeat syncs must not create repeat alerts.

Automatic checks: when the private sync setup is verified and the last check
is stale, FlipScout queues one routine `inbox_sync` on load, focus, and
visibility return. It never queues a second sync while one is queued or
working. Cadence targets are Facebook and Poshmark 5 to 10 minutes, eBay,
Mercari, and Grailed 10 to 15 minutes, and other connected channels 15 to 30
minutes once access exists. When the app is closed, the scheduled worker cron
must create or claim the recurring check with `tools/agent_worker.py submit`
using the pairing code from its own secure instructions. Never put the pairing
code in a job payload, result, log, or report.

Priority: claim and run `inbox_reply` and offer actions first, then sale delist
and other approved actions, then routine `inbox_sync` last.
`tools/agent_worker.py` sorts claimed jobs by this priority and validates
inbox results before completing them.

- `inbox_sync` is read only. Check connected channels for buyer messages,
  comments, bids, offers, and verified sales. Never reply, accept, decline,
  counter, message, buy, bid, or offer. Return `result.checkedAt`,
  `result.channelStatus` with status working, needs_sign_in, blocked, or
  not_connected, `result.threads[]`, and `result.sales[]` only for verified
  sold, paid, or completed orders. Removed, expired, paused, pending, and out
  of stock are never sales.
- Canonical IDs are required when the marketplace supplies them: thread id
  `channel:externalThreadId`, message id `channel:externalMessageId`, plus
  `externalId`, `offerId`, and `externalOrderId`. Seller readback messages
  echo `clientActionId` so FlipScout replaces the queued local copy instead of
  duplicating it.
- Offer status is actionable, accepted, declined, countered, expired,
  withdrawn, or superseded, with `expiresAt` when supplied. Only actionable
  offers show Accept, Decline, and Counter. Counter respects the item floor.
- Capability truth: Facebook and Poshmark are checked first. eBay official
  messages and offers need OAuth and API approval, otherwise assisted
  browser. Mercari, Craigslist, Whatnot, Grailed, and StockX are assisted
  checks unless approved API access exists. GOAT seller access is blocked at
  Alias login. OfferUp is not connected until phone verification finishes.
  Depop is not connected. A blocked or needs sign in channel keeps its old
  threads and says so plainly at the top of Inbox.
- `inbox_reply` carries Grayson approval for one exact action and a
  `clientActionId`. Verify channel, item, buyer, thread, and current offerId
  first. Send `replyText` exactly, or accept, decline, or counter only the
  current verified offer. If the offer changed or expired, stop failed,
  report plainly, and return the refreshed thread. Report done only after
  marketplace readback and return updated `result.thread`. Queued in
  FlipScout is not sent. A failed job marks the local message failed with
  Retry and creates one failed alert.
- Sale detection unifies private sync, `inventory_sync`, and inbox or order
  events. A verified sale creates one sale alert, moves the item to Profit
  once preserving boughtFor and fixUpCost, shows ship or pickup next step,
  and queues `delist_everywhere` for other live channels with approval source
  `sale_detection`. Verify delist readback per channel.
- Push: the service worker handles push and notification click, and Inbox has
  Enable notifications. Lock screen push is not live until a backend sender
  with VAPID keys is configured and Grayson tests it on his phone. Until
  then FlipScout says so plainly and relies on the Inbox badge, toast, and
  alerts list. Optional subscription storage SQL is in
  `supabase/push_subscriptions.sql`. Do not claim lock screen alerts are on
  without a real delivered notification.
