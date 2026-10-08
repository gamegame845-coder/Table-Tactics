# Table Tactics Audit Summary

Date: 2026-10-07 (Asia/Seoul).

## Scope

Reviewed multiplayer dispatch, authentication and account lifecycle, matching and reconnection,
turn deadlines, Renju/mini Go/chess rules, rank/season persistence, shop economy, social writes,
resource limits and related frontend state. Existing layout, tier thresholds, placement scoring,
random side allocation and game-specific turn limits were preserved.

This is a source review and isolated local verification, not a claim that every possible bug has
been eliminated. No production accounts, credentials or Railway variables were modified. No
commit or push was made.

## Corrected Defects

- Concurrent callbacks for one OAuth identity could create multiple accounts; concurrent nickname
  updates could claim one name. Identity mutations now serialize and only publish committed data.
- Nickname changes, account removal, purchases and record-reset use could leave cache and storage
  inconsistent after failures. Transaction and JSON rollback paths now protect those changes.
- PostgreSQL transactions could span pool connections. Identity, season archive, economy, social
  operations and both players' rank updates now use one checked-out connection where required.
- JSON saves could overlap or leave incomplete output. Saves now serialize and atomically replace
  the snapshot file.
- Logout and passive session expiration could leave sockets authorized; streamed HTTP bodies
  could finish social writes after logout. Both incoming/outgoing authorization and post-body
  checks now enforce current sessions. Deleted accounts cannot regain social records.
- Blocking another player could cancel that player's unrelated waiting room. Blocking now changes
  only the caller's waiting state; blocked-pair matching checks are retained.
- Waiting ranked players were not reconsidered until a new arrival. Periodic matching now applies
  the existing wait-widening criteria to the players already in the queue.
- Illegal moves could clear draw offers, malformed coordinates could become valid numbers, and a
  delayed timer could accept a late action. Server-side validation now protects those boundaries.
- Device clock drift could display an expired countdown. Online clock calculations use the server
  clock anchored to monotonic elapsed time. Old socket callbacks cannot overwrite new connections.
- Renju double-four and false-double-three handling had edge cases. Local AI and online rules now
  agree on the corrected positions. Go passes release simple-ko restrictions, and the local last
  move marker follows the actual latest stone after captures/reoccupation.
- Oversized/invalid socket frames and unbounded rate-limit bookkeeping could exhaust resources
  or crash the process. Transport limits, immediate error listeners, finite route scopes and bounded
  limiter state now enforce the request budget. Guest hello no longer triggers global presence work.
- The PostgreSQL DM limit was cache-only. Persistent pruning now enforces the configured global
  retention limit on insert and startup.

## Intentional Reward Changes

To close the immediate-draw progression loophole, draws before both players make a non-pass move
do not affect records, placement, LP or coins. Ranked draws after completed placement award zero LP.
Coins require actual play from both players; the same pair cannot keep earning coins after three
completed matches in ten minutes. Legitimate win/loss scoring and placement formulas are unchanged.

## Verification

- All 65 automated tests passed, with zero failures or skipped tests. Coverage includes all three
  games in both casual/ranked modes, legal first moves, timeouts, rejoin, cosmetics, spectators,
  draw offers, revoked/expired sessions, request-body races, concurrent purchases and failed writes.
- TypeScript/production build succeeded. Backend syntax and whitespace checks succeeded.
- Short isolated load test: 100 authenticated sockets, 100 ranked entrants forming 50 matches,
  20 chat senders, ten-second observation; zero socket errors or unexpected closes. JSON storage,
  one local process, synthetic accounts; not a production capacity or sustained-load guarantee.
- Real Chromium desktop and 390px mobile checks passed for Gomoku, mini Go and chess: create/join,
  moves by both players, refresh/rejoin and result flow. Gomoku chat delivery also passed.
- Mobile stone centers and markers were checked after the placement animation; no horizontal page
  overflow was found. Chess put each player's own side at the bottom. Server-anchored Gomoku clocks
  stayed valid with device time offsets; Go and chess showed their 40/50-second limits.
- PostgreSQL tests used a fault-injecting driver fixture to verify connection binding, rollback,
  batch ranks and retention SQL. They did not contact a real production PostgreSQL database.

## Remaining Operational Checks

- Confirm the correct PostgreSQL CA, enable certificate validation and verify the actual proxy-hop
  topology. See [Operations](operations.md). The insecure legacy TLS compatibility default remains
  until deployment configuration is verified.
- Keep one app replica: live rooms, queues and reconnect state remain process-local. A server
  restart interrupts live matches; horizontal scaling needs shared ownership and state first.
- Match-wide crash recovery/settlement is not a single durable transaction. Monitor persistence
  errors and verify backups/recovery on a disposable real database before broader deployment.
- Actual third-party OAuth redirects, production TLS/proxy settings, long-lived workloads and a
  complete dependency advisory review were not exercised. Frontend security coverage was focused
  on relevant boundaries, not every presentation/CSS line.

The local Codex Security report retained 11 confirmed observations: ten remediated in this working
tree and one requiring verified production TLS configuration. Its token-usage measurement was not
provided by the workbench.
