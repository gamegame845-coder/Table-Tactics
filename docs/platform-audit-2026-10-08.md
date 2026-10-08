# Platform Audit - 2026-10-08

## Scope

Reviewed matchmaking, casual room lifecycle, ranked results and placements,
reconnection, spectators, friends, blocking, messages, account deletion, AI,
storage, seasons, economy, protocol boundaries and dependencies. The scope
includes Gomoku, Chess, 9x9 Mini Baduk and the new, separate 19x19 Go category.

Tests used isolated local servers, synthetic sessions and temporary data. No
production accounts, matches, database records or Railway settings were changed.
The preceding standard-Go implementation remains part of this working tree.

## Reproduced Problems And Fixes

### Healthy clients disconnected during simultaneous results

The 100-client test initially lost all connections with WebSocket close code
1013 while 50 rooms finished. Repeated full lobby snapshots filled outgoing
buffers despite otherwise healthy clients. Lobby updates now coalesce within
100 ms, and congested clients defer replaceable lobby snapshots. Critical room,
chat and result messages retain immediate delivery and buffer protection.

The final full-suite run completed with all 100 connections intact, all 50 rooms
cleaned up and no server errors. Its maximum measured 50-room move-batch latency
was 66 ms; the scenario completed in 5,085 ms with 176 MB RSS and 49 MB heap used.
These are local scenario measurements, not production percentiles or guarantees.

### Failed room entry silently stopped an existing spectator feed

Joining a nonexistent room removed the current spectator subscription before
validating the target. The screen could still show the old game without updates.
Target validation now precedes leaving existing state or taking over another
connection. A regression verifies that the original game continues updating.

### Open social screens retained obsolete relationships

Removing a friend on the other account left an already-open friend dialog stale.
Friendship notifications and reconnects now advance a shared social revision;
friend lists, relationship actions, profile search and public profiles refresh
against it. Refreshing social data does not reset the selected profile season or
record scope. Obsolete removal confirmation targets are cleared.

Successful self-deletion and administrator deletion now notify other connected
clients. Their cached friend requests, direct messages and lobby chat from that
account are removed, and social screens refresh. Browser checks covered remote
removal, acceptance and deletion while the friend dialog remained open.

### Failed persistence published data that was not saved

Injected report, match and lobby-chat failures previously left cache entries that
were never committed. PostgreSQL writes now publish those entries after success;
chat insertion and retention cleanup share one transaction and connection. JSON
write failures restore the prior in-memory state. Match IDs are idempotent in
the store. These writes also reject deleted participants and are serialized with
account mutations, preventing deleted relationships or messages from returning.

### Failed or concurrent season rotation produced inconsistent ladders

A failed season save could advance the in-memory season despite storage retaining
the old ladder. Rotation now constructs the next state separately. PostgreSQL
archives, replacement records and season metadata commit together; JSON failures
restore the old season, players and archive. Scheduled failures retry after
30 seconds. Both opponents' ranked records are read, calculated and saved under
the same serialized season boundary. Concurrent result/rotation tests cover this.

### Corrupt JSON could be replaced with empty account data

Malformed stored JSON previously fell back to defaults and could be overwritten.
JSON loading now fails closed and preserves the damaged file. A healthy
PostgreSQL-backed startup does not read an unused JSON fallback; optional database
failure loads that fallback only when permitted. Corrupt-root and PostgreSQL
startup fixtures cover both paths.

### Development dependency advisories

Scoped transitive patch updates changed nanoid to 3.3.20, postcss to 8.5.29 and
source-map-js to 1.2.2. No framework major-version upgrades were made. The final
`npm audit --json` returned zero known vulnerabilities, including development
dependencies. Advisory references:
[nanoid](https://github.com/advisories/GHSA-2v37-7h3g-55p8),
[postcss](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp),
[source-map-js](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).

## Verification

- `npm test`: 90 passed, zero failed, skipped or cancelled; final duration 63.2 s.
- `npm run build`: TypeScript, Vite production assets and four SEO pages passed.
- `npm audit --json`: zero known vulnerabilities on the final lockfile.
- Four-category casual lifecycle: replacement, stale entry, simultaneous joiners,
  completion and cancellation cleanup.
- Four-category ranked reconnect: preserved turn deadlines, restoration during
  grace, disconnect forfeits and no duplicate results.
- 100 clients in 50 isolated casual/ranked rooms: 200 moves, 50 room chats,
  simultaneous endings, correct isolation and complete cleanup.
- Match policy tests: symmetric eligibility, tier/rating caps, widening, placement
  progression, prior-season ranges, streak rules and excluded candidates.
- Placement tests: all six-game win-count outcomes across all four categories,
  Unranked before completion and placement/opponent-score ceilings.
- Rule/AI tests: legal moves, input immutability, Renju forbidden positions,
  captures, ko/superko, Go score-review revisions and category-specific results.
- Real Chromium browser: four games x three AI difficulties x two viewports
  (1440 and 390 px), 24 passing combinations. Checked AI reply, board dimensions,
  overflow, move-marker geometry and practice result popups.
- Real browser social checks: two independent account contexts, live friend
  removal/acceptance/deletion refresh; all passed.
- Production-build mobile browser: English Go and Mini Baduk AI, CSP present,
  workers loaded, confirmed stone placement, result dialog and Go SEO route;
  no page or console errors in that smoke test.
- Fault injection: failed JSON writes and mocked PostgreSQL transaction failures,
  including season initialization failing partway through.
- Existing security/economy regressions passed: expired sessions, logout during
  streamed requests, fragmented oversized frames, bounded rate limits, concurrent
  purchases, record reset, zero-move reward prevention and read-only spectators.

Primary regression files are `tests/online-casual-flow.test.mjs`,
`tests/matchmaking.test.mjs`, `tests/store.test.mjs`,
`tests/fixtures/postgres-store.mjs` and `tests/local-game-logic.test.mjs`.
Re-run the suite with `npm test`; browser QA scripts/screenshots are local ignored
artifacts under `output/playwright/`.

## Remaining Operational Limits

- Live rooms and matchmaking queues remain owned by one server process. Running
  independent replicas without shared room ownership/routing is not supported.
  An application restart still cannot restore an in-progress room from storage.
- Local 100-client tests do not establish Railway capacity or sustained-load
  stability. Production sizing requires staging tests with the actual instance,
  database, network and monitoring, including a longer soak test.
- PostgreSQL transaction tests use an instrumented mock, not a live PostgreSQL
  instance. Real-database integration and outage/recovery exercises remain needed
  before claiming production database behavior is fully validated.
- Real OAuth-provider callbacks, mobile Safari, audible sound delivery on physical
  devices, intermittent mobile networks and adversarial cheating/collusion were
  not exhaustively tested here.
- The 19x19 Go AI is a lightweight tactical practice opponent, not a professional
  Go engine; these tests establish legality and integration, not playing strength.
- Zero known dependency advisories and passing tests are not a proof that every
  possible defect or security issue is absent.
