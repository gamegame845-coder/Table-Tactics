# Table Tactics Operations

## Required Railway Variables

- `APP_BASE_URL=https://tabletactics.kr`
- `ALLOWED_ORIGINS=https://tabletactics.kr`
- `DATABASE_URL=${{Postgres.DATABASE_URL}}`
- `REQUIRE_DATABASE=true`
- `SESSION_SECRET`: 32+ character random value
- `ADMIN_TOKEN`: 32+ character random value
- OAuth provider variables for Kakao, Discord, and Google as enabled

## Admin Console

- URL: `https://tabletactics.kr/admin`
- The page stores `ADMIN_TOKEN` only in the current browser session.
- It shows live health, recent operational events, and submitted reports.
- The Korean console has separate operations, user management, reports, feedback,
  and administrator-notice tabs. Users can be selected by nickname or user ID.
- Feedback can be marked completed or reopened, and its author can receive a
  private administrator notice. Whole-community notices require confirmation.
- Admin APIs require the `x-admin-token` header.

See [Administrator Messages and Feedback](admin-support.md) for delivery,
storage and verification details.

## Health Check

- URL: `/api/health`
- Useful fields:
  - `online`: unique online users
  - `socketHealth`: open, anonymous, authenticated, slow sockets
  - `roomHealth`: active rooms, spectators, reconnecting players
  - `queues.totalRankedWaiting`: total ranked queue depth
  - `operations`: retained operational event summary
  - `runtime.websocketState`: currently `in-memory`
  - `runtime.horizontalScaleReady`: currently `false`

## Scaling Notes

The current server must operate as a single Railway service instance. WebSocket clients, live rooms,
casual room listings, spectators, and ranked queues are stored in process memory.

Before running more than one application replica, move these runtime states into shared
infrastructure:

- Ranked queues
- Casual room listings
- Live room ownership
- Spectator membership
- Reconnect timers or reconnect lease metadata
- Lobby broadcasts across replicas

A Redis-backed adapter is the recommended next step. Keep Postgres for durable account, rank,
match, report, shop, and social data.

## Verification Commands

```bash
npm test
npm run build
node --check server/index.js
node --check server/store.js
```

For local load tests, use a disposable local data directory or JSON fallback so production data is
not affected.

## Database TLS And Ingress

`PGSSL_REJECT_UNAUTHORIZED=true` enables database peer certificate validation. If the certificate
uses a private CA, provide that trusted PEM certificate through `PGSSL_CA`; escaped `\n` newlines
are supported. Supplying a CA also enables validation. Verify these settings against the actual
Railway database endpoint before enabling them. `DATABASE_TLS_MODE=verify-full` also enables
validation; when selected, URI SSL options are removed so they cannot override validation or the
trusted CA. The legacy compatibility default (`DATABASE_TLS_MODE=legacy`) is retained
and does not verify the peer certificate unless explicitly configured.

See [Security And Access Settings](security.md) for approved-account admission, known AI agent
restrictions, WebSocket upgrade/pending-work budgets and remaining deployment checks.

`TRUST_PROXY` defaults to enabled in recognized Railway environments, and otherwise disabled.
Enable it only behind a trusted proxy that controls the forwarded header and prevents direct
client access. `TRUST_PROXY_HOPS` selects the trusted address from the right of the forwarded chain
and defaults to one. Set it to the actual ingress topology, not an arbitrary larger value.

Production should not enable `DEV_LOAD_TEST_SECRET`. The synthetic-session endpoint is disabled
in production, but also omit this secret from the deployment to avoid accidental test exposure.

## Match Reward Eligibility

- Draws before both players have made a non-pass move do not create match records, placement
  progress, LP, or coins. Actual wins and losses retain their existing rank formulas.
- Played draws retain their statistics and placement evaluation, but completed placements do not
  gain LP from draws alone.
- Coins require a real move from both players. After three completed matches involving the same
  pair within ten minutes, additional matches in that interval award zero coins. This applies
  across game categories and modes; it does not suppress legitimate win/loss rank results.
- The two players' rank updates commit together. Shop purchases and record-reset consumption
  commit their wallet, inventory and audit updates together.
- Match history, rank updates and coin rewards are still separate durable operations. Inspect
  `room.persist_error` events; this is not a guarantee of whole-match crash recovery or exactly-once
  settlement across a server process failure.

## Latest Local Audit

See [Audit Summary](audit-summary.md) for tested scenarios, changes and remaining production checks.
