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
- Admin APIs require the `x-admin-token` header.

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

The current server is safe for a single Railway service instance. WebSocket clients, live rooms,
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
