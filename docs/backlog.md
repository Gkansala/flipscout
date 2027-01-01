# FlipScout backlog

Parked lower polish after v31. These items do not block data
truth, safety, economics, or core thrift and closet flow completion. Pick them
up only with a failing Playwright test first when behavior changes.

## Parked polish

- Grid DOM windowing for extremely large inventories. Row view now windows at
  30 cards with Show more; grid tiles are minimal but still render every tile.
- Advanced SKU label stock layouts beyond the batch sheet. Current print view
  shows one label or a three column batch sheet without app chrome.
- Shelf pin stage polish beyond sticky stage, nearest scroll, and clustered
  pin spreading. Zoom and card sync can be refined after field use.
- Deeper rerender focus preservation beyond sort, uncosted filter, channel
  filter, Haul selection, shelf skip toggle, and Show more. Audit remaining
  rerender paths before adding more focus restore code.
- Full label audit beyond dynamic Prep fields, channel management, Ask Muse,
  agent job controls, and repeated inventory actions.
- Keyboard behavior beyond existing avoidance, sticky Prep actions, and the
  Grab tap grace period. Real iPhone keyboard height still needs device
  confirmation.
- Visual refinements that do not change information hierarchy, tap targets,
  overflow, or the black and white Apple style direction.
- Agent worker scheduling ergonomics beyond claim, update, complete, fail,
  and needs approval commands. A hosted scheduler is outside the static PWA.
- Marketplace draft automation details that depend on each marketplace UI.
  The job payload, status model, approval gate, and result links are in place.
  Channel specific browser steps belong in the Muse worker run, not in
  FlipScout.

## Device only checks

- Real iPhone camera, camera roll, barcode scan, QR scan decode, clipboard
  permission, keyboard height, safe area, signed in Supabase sync, real Gemini
  latency, and service worker update behavior.
- Supabase agent inbox claim and update against the live project after
  `supabase/agent_jobs.sql` is run once.
- Marketplace draft creation in Grayson logged in browser for each selected
  channel, including photo upload limits and approval stop points.


## v31 external blockers

- Run updated `supabase/agent_jobs.sql` once so new job types leave local outbox.
- Schedule Muse worker claims or run `tools/agent_worker.py` manually.
- eBay OAuth, business policies, inventory location, category specifics.
- Whatnot approved seller token or OAuth server side.
- Depop and StockX partner approval.
- Marketplace logins for assisted browser channels.
- Backend push, shipping label, background removal, and hosted AI keys.
- App Store native shell, privacy and support URLs, screenshots, review.
- Extension store icons, privacy justification, and marketplace terms review.

## Parked for a later version

- Dropshipping supplier integration, Grayson idea Dec 31, 2026. Not v48.
  Later design: supplier catalog import, product cost, shipping, and lead
  time, margin guardrails, stock sync, order forwarding, returns handling,
  and per marketplace policy checks before posting. Only post to marketplaces
  that allow dropshipping for that product and seller account. No fake
  inventory claims: stock, lead time, and shipping promises must come from
  verified supplier data and refresh on a schedule.
- Backend push sender with VAPID keys, subscription storage, and a real
  iPhone delivery test. v48 ships the service worker handlers, permission UI,
  badge, toast, and alerts list only.
