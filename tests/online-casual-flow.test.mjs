import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { request } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import WebSocket from "ws";

const SECRET = "test-load-secret-2026";
const TURN_TIMEOUTS_MS = { gomoku: 30_000, baduk: 40_000, chess: 50_000, go: 40_000 };
const TEST_ADMIN_TOKEN = "isolated-admin-integration-token-2026";

async function supportApi(baseUrl, pathname, { method = "GET", session, admin = false, body, origin } = {}) {
  const response = await fetch(new URL(pathname, baseUrl), { method, headers: {
    ...(session ? { cookie: session.sessionCookie } : {}),
    ...(admin ? { "x-admin-token": TEST_ADMIN_TOKEN } : {}),
    ...(body !== undefined ? { "content-type": "application/json" } : {}),
    ...(origin ? { origin } : {}),
  }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...(await response.json()) };
}

test("admin support connects authenticated feedback, private/offline notices and cross-tab reads", async () => {
  await withOnlineServer(async (baseUrl) => {
    const targetSession = await createLoadTestSession(baseUrl, "support-target");
    const otherSession = await createLoadTestSession(baseUrl, "support-other");
    const target = await openClientSocket(baseUrl, targetSession);
    const other = await openClientSocket(baseUrl, otherSession);
    let secondTab;
    let restored;
    try {
      for (const client of [target, other]) await waitForMessage(client, (m) => m.type === "hello", "support hello");
      for (const pathname of ["/api/admin/users", "/api/admin/reports", "/api/admin/events", "/api/admin/feedback", "/api/admin/notices"]) {
        assert.equal((await supportApi(baseUrl, pathname)).status, 403);
      }
      assert.equal((await supportApi(baseUrl, `/api/admin/users/${targetSession.user.id}/force-nickname`, { method: "POST", admin: true, body: null })).status, 400);
      assert.equal((await supportApi(baseUrl, "/api/feedback", { method: "POST", body: {} })).status, 401);
      assert.equal((await supportApi(baseUrl, "/api/feedback", { method: "POST", session: targetSession, body: null })).status, 400);
      const input = { category: "bug", title: "Online report", body: '<script>alert("no")</script>', pagePath: "/?secret=hidden", requestId: randomUUID(), userId: otherSession.user.id };
      assert.equal((await supportApi(baseUrl, "/api/feedback", { method: "POST", session: targetSession, body: input, origin: "https://untrusted.invalid" })).status, 403);
      const submitted = await supportApi(baseUrl, "/api/feedback", { method: "POST", session: targetSession, body: input });
      assert.equal(submitted.status, 201);
      assert.equal((await supportApi(baseUrl, "/api/feedback", { method: "POST", session: targetSession, body: input })).id, submitted.id);
      const listed = await supportApi(baseUrl, "/api/admin/feedback?category=bug&status=open", { admin: true });
      assert.equal(listed.feedback.length, 1);
      assert.equal(listed.feedback[0].userId, targetSession.user.id);
      assert.equal(listed.feedback[0].pagePath, "/");
      assert.equal((await supportApi(baseUrl, `/api/admin/feedback/${submitted.id}/status`, { method: "POST", admin: true, body: { status: "closed" } })).status, 200);
      assert.equal((await supportApi(baseUrl, "/api/admin/feedback?status=open", { admin: true })).feedback.length, 0);
      const users = await supportApi(baseUrl, `/api/admin/users?q=${encodeURIComponent(targetSession.user.nickname)}`, { admin: true });
      assert.ok(users.users.some((item) => item.id === targetSession.user.id));
      assert.equal((await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { audience: "all", title: "No confirmation", body: "No" } })).status, 400);
      const privateInput = { targetUserId: targetSession.user.id, title: "Private reply", body: "Only target", requestId: randomUUID() };
      assert.equal((await supportApi(baseUrl, "/api/admin/notices", { method: "POST", session: otherSession, body: privateInput })).status, 403);
      const sent = await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: privateInput });
      assert.equal(sent.status, 201);
      assert.equal(sent.notice.delivery, "notification");
      await waitForMessage(target, (m) => m.type === "systemNotice" && m.notice?.id === sent.notice.id, "private live notice");
      assert.equal((await supportApi(baseUrl, "/api/notices", { session: otherSession })).notices.length, 0);
      assert.deepEqual((await supportApi(baseUrl, "/api/notices/read", { method: "POST", session: otherSession, body: { ids: [sent.notice.id] } })).receipts, []);
      assert.ok(!other.messages.some((m) => m.type === "systemNotice"));
      await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: privateInput });
      assert.equal((await supportApi(baseUrl, "/api/admin/notices", { admin: true })).notices.length, 1);
      secondTab = await openClientSocket(baseUrl, targetSession);
      const hello = await waitForMessage(secondTab, (m) => m.type === "hello", "second notice tab");
      assert.ok(hello.systemNotices.some((item) => item.id === sent.notice.id));
      await supportApi(baseUrl, "/api/notices/read", { method: "POST", session: targetSession, body: { ids: [sent.notice.id] } });
      await waitForMessage(secondTab, (m) => m.type === "noticesRead" && m.receipts.some((item) => item.id === sent.notice.id), "cross tab notice read");
      await new Promise((resolve) => { target.ws.once("close", resolve); target.ws.close(); });
      await new Promise((resolve) => { secondTab.ws.once("close", resolve); secondTab.ws.close(); });
      assert.equal((await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { ...privateInput, delivery: "email", requestId: randomUUID() } })).status, 400);
      assert.equal((await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { ...privateInput, delivery: "popup" } })).status, 409);
      const offline = await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { ...privateInput, delivery: "popup", title: "Offline reply", requestId: randomUUID() } });
      restored = await openClientSocket(baseUrl, targetSession);
      const resumed = await waitForMessage(restored, (m) => m.type === "hello", "offline notice delivery");
      assert.ok(resumed.systemNotices.some((item) => item.id === offline.notice.id && item.readAt === null && item.delivery === "popup"));
      assert.ok(resumed.systemNotices.find((item) => item.id === sent.notice.id).readAt);
      const global = await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { audience: "all", confirmAll: true, delivery: "popup", title: "All users", body: "Maintenance", requestId: randomUUID() } });
      await waitForMessage(other, (m) => m.type === "systemNotice" && m.notice.id === global.notice.id && m.notice.delivery === "popup", "global live popup notice");
      const events = await supportApi(baseUrl, "/api/admin/events", { admin: true });
      assert.ok(events.events.some((item) => item.type === "feedback.created"));
      assert.ok(events.events.some((item) => item.type === "admin.notice_sent"));
    } finally { target.ws.close(); other.ws.close(); secondTab?.ws.close(); restored?.ws.close(); }
  }, { ADMIN_TOKEN: TEST_ADMIN_TOKEN });
});

test("admin nickname moderation ends each game safely and forced deletion clears waiting state", async () => {
  await withOnlineServer(async (baseUrl) => {
    let index = 0;
    for (const category of Object.keys(TURN_TIMEOUTS_MS)) {
      for (const mode of ["casual", "ranked"]) {
        const targetSession = await createLoadTestSession(baseUrl, `moderate-${index}-target`);
        const target = await openClientSocket(baseUrl, targetSession);
        const opponent = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, `moderate-${index}-opponent`));
        let resetClient;
        try {
          await startTestMatch(target, opponent, category, mode);
          const reset = await supportApi(baseUrl, `/api/admin/users/${targetSession.user.id}/force-nickname`, { method: "POST", admin: true, body: { nickname: `Reset${index}` } });
          assert.equal(reset.status, 200);
          const ended = await waitForMessage(opponent, (m) => m.room?.result?.endReason === "moderation", "moderation result");
          assert.ok(ended.room.result.winner === "black" || ended.room.result.winner === "white");
          if (target.ws.readyState !== WebSocket.CLOSED) await new Promise((resolve) => target.ws.once("close", resolve));
          const me = await supportApi(baseUrl, "/api/me", { session: targetSession });
          assert.equal(me.user.nickname, `Reset${index}`);
          assert.equal(me.user.needsNicknameSetup, true);
          const rename = await supportApi(baseUrl, "/api/profile/nickname", { method: "POST", session: targetSession, body: { nickname: `Restored${index}` } });
          assert.equal(rename.status, 200);
          resetClient = await openClientSocket(baseUrl, targetSession);
          await waitForMessage(resetClient, (m) => m.type === "hello", "reset hello");
          resetClient.ws.send(JSON.stringify({ type: "queue", category, mode: "ranked" }));
          await waitForMessage(resetClient, (m) => m.type === "queue" && m.status === "waiting", "moderated account queues again");
          const deleted = await supportApi(baseUrl, `/api/admin/users/${targetSession.user.id}/force-delete`, { method: "POST", admin: true, body: {} });
          assert.equal(deleted.status, 200);
          const health = await supportApi(baseUrl, "/api/health");
          assert.equal(health.rooms, 0); assert.equal(health.casualRooms, 0); assert.equal(health.queues.totalRankedWaiting, 0);
          assert.equal((await supportApi(baseUrl, "/api/me", { session: targetSession })).authenticated, false);
          index += 1;
        } finally { target.ws.close(); opponent.ws.close(); resetClient?.ws.close(); }
      }
    }
  }, { ADMIN_TOKEN: TEST_ADMIN_TOKEN });
});

test("admin forced deletion settles active rooms and cleans support records across all games", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (const category of Object.keys(TURN_TIMEOUTS_MS)) {
      for (const mode of ["casual", "ranked"]) {
        const targetSession = await createLoadTestSession(baseUrl, `delete-${category}-${mode}`);
        const target = await openClientSocket(baseUrl, targetSession);
        const opponent = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, `survive-${category}-${mode}`));
        try {
          await startTestMatch(target, opponent, category, mode);
          await supportApi(baseUrl, "/api/feedback", { method: "POST", session: targetSession, body: { category: "bug", title: "Linked", body: "Account data" } });
          await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { targetUserId: targetSession.user.id, title: "Linked", body: "Account data" } });
          const deleted = await supportApi(baseUrl, `/api/admin/users/${targetSession.user.id}/force-delete`, { method: "POST", admin: true, body: {} });
          assert.equal(deleted.status, 200);
          await waitForMessage(opponent, (m) => m.room?.result?.endReason === "moderation", "deleted player forfeit");
          await waitForMessage(opponent, (m) => m.type === "userRemoved" && m.userId === targetSession.user.id, "deleted user notification");
          const health = await supportApi(baseUrl, "/api/health");
          assert.equal(health.rooms, 0); assert.equal(health.casualRooms, 0);
          assert.equal((await supportApi(baseUrl, "/api/admin/feedback", { admin: true })).feedback.length, 0);
          assert.equal((await supportApi(baseUrl, "/api/admin/notices", { admin: true })).notices.length, 0);
          assert.equal((await supportApi(baseUrl, "/api/me", { session: targetSession })).authenticated, false);
        } finally { target.ws.close(); opponent.ws.close(); }
      }
    }
  }, { ADMIN_TOKEN: TEST_ADMIN_TOKEN });
});

test("failed room entry preserves an existing spectator subscription", async () => {
  await withOnlineServer(async (baseUrl) => {
    const left = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "watch-left"));
    const right = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "watch-right"));
    const watcher = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "watch-viewer"));
    try {
      const { leftRoom } = await startTestMatch(left, right, "gomoku", "casual");
      await waitForMessage(watcher, (m) => m.type === "hello", "watcher hello");
      watcher.ws.send(JSON.stringify({ type: "spectateRoom", roomId: leftRoom.room.id }));
      await waitForMessage(watcher, (m) => m.room?.role === "spectator" && m.room?.spectatorCount === 1, "watcher joined");
      await expectSocketError(watcher, { type: "joinCasualRoom", roomId: "missing-room" });
      const black = leftRoom.room.yourColor === "black" ? left : right;
      black.ws.send(JSON.stringify({ type: "move", row: 7, col: 7 }));
      const watched = await waitForMessage(watcher, (m) => m.room?.moves?.length === 1, "spectator remains subscribed");
      assert.equal(watched.room.spectatorCount, 1);
      watcher.messages.length = 0;
      watcher.ws.send(JSON.stringify({ type: "leaveRoom" }));
      await waitForMessage(left, (m) => m.room?.moves?.length === 1 && m.room?.spectatorCount === 0, "watcher leaves");
    } finally { left.ws.close(); right.ws.close(); watcher.ws.close(); }
  });
});

test("casual room replacement, simultaneous entry and cleanup are isolated across all categories", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (const category of Object.keys(TURN_TIMEOUTS_MS)) {
      const host = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, `lifecycle-${category}-host`));
      const first = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, `lifecycle-${category}-first`));
      const second = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, `lifecycle-${category}-second`));
      try {
        for (const client of [host, first, second]) await waitForMessage(client, (m) => m.type === "hello", "lifecycle hello");
        host.ws.send(JSON.stringify({ type: "createCasualRoom", category }));
        const waiting = await waitForMessage(host, (m) => m.type === "casualRoom" && m.status === "waiting", "first waiting room");
        host.messages.length = 0;
        host.ws.send(JSON.stringify({ type: "createCasualRoom", category }));
        const replaced = await waitForMessage(host, (m) => m.type === "casualRoom" && m.status === "waiting", "replaced room");
        assert.notEqual(waiting.roomId, replaced.roomId);
        await expectSocketError(first, { type: "joinCasualRoom", roomId: waiting.roomId });
        first.messages.length = 0;
        second.messages.length = 0;
        first.ws.send(JSON.stringify({ type: "joinCasualRoom", roomId: replaced.roomId }));
        second.ws.send(JSON.stringify({ type: "joinCasualRoom", roomId: replaced.roomId }));
        const started = await waitForMessage(host, (m) => m.room?.category === category && !m.room.result, "one winning entry");
        await sleep(100);
        const joined = [first, second].filter((client) => client.messages.some((m) => m.room?.id === started.room.id));
        assert.equal(joined.length, 1, "a waiting room admits exactly one opponent");
        const loser = joined[0] === first ? second : first;
        assert.ok(loser.messages.some((m) => m.type === "error"));
        loser.messages.length = 0;
        loser.ws.send(JSON.stringify({ type: "createCasualRoom", category }));
        await waitForMessage(loser, (m) => m.type === "casualRoom" && m.status === "waiting", "loser can host separately");
        host.messages.length = 0;
        host.ws.send(JSON.stringify({ type: "resign" }));
        await waitForMessage(host, (m) => m.room?.result, "room ends once");
        loser.ws.send(JSON.stringify({ type: "cancelQueue" }));
        await waitForMessage(loser, (m) => m.type === "queue" && m.status === "idle", "cancel waiting room");
        const health = await fetch(new URL("/api/health", baseUrl)).then((r) => r.json());
        assert.equal(health.rooms, 0);
        assert.equal(health.casualRooms, 0);
      } finally { host.ws.close(); first.ws.close(); second.ws.close(); }
    }
  });
});

test("reconnect grace restores each game and expires abandoned rooms without duplicate results", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (const category of Object.keys(TURN_TIMEOUTS_MS)) {
      const leftSession = await createLoadTestSession(baseUrl, `grace-${category}-left`);
      const left = await openClientSocket(baseUrl, leftSession);
      const right = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, `grace-${category}-right`));
      let restored;
      try {
        const { leftRoom } = await startTestMatch(left, right, category, "ranked");
        await new Promise((resolve) => { left.ws.once("close", resolve); left.ws.close(); });
        restored = await openClientSocket(baseUrl, leftSession);
        const resumed = await waitForMessage(restored, (m) => m.room?.id === leftRoom.room.id, "room restored within grace");
        assert.equal(resumed.room.yourColor, leftRoom.room.yourColor);
        assert.equal(resumed.room.turnExpiresAt, leftRoom.room.turnExpiresAt);
        assert.equal(resumed.room.result, null);
        right.messages.length = 0;
        await new Promise((resolve) => { restored.ws.once("close", resolve); restored.ws.close(); });
        const ended = await waitForMessage(right, (m) => m.room?.result?.endReason === "disconnect", "disconnect forfeit", 3500);
        assert.equal(ended.room.result.winner, resumed.room.yourColor === "black" ? "white" : "black");
        await sleep(100);
        assert.equal(right.messages.filter((m) => m.room?.result).length, 1);
        const health = await fetch(new URL("/api/health", baseUrl)).then((r) => r.json());
        assert.equal(health.rooms, 0);
      } finally { left.ws.close(); right.ws.close(); restored?.ws.close(); }
    }
  }, { RECONNECT_GRACE_MS: "750" });
});

test("100 clients play and refresh 50 isolated casual/ranked rooms across every category", { timeout: 60_000 }, async (t) => {
  await withOnlineServer(async (baseUrl, { getLogs }) => {
    const all = [];
    const pairs = [];
    const startedAt = Date.now();
    try {
      for (let index = 0; index < 100; index += 1) {
        const session = await createLoadTestSession(baseUrl, `stress-${index}`);
        all.push(await openClientSocket(baseUrl, session, (message) => message.type !== "lobby"));
      }
      for (const client of all) await waitForMessage(client, (m) => m.type === "hello", "stress hello");
      for (let index = 0; index < 50; index += 1) {
        const category = Object.keys(TURN_TIMEOUTS_MS)[index % 4];
        const mode = Math.floor(index / 4) % 2 ? "ranked" : "casual";
        const left = all[index * 2];
        const right = all[index * 2 + 1];
        const { leftRoom } = await startTestMatch(left, right, category, mode);
        pairs.push({ category, mode, left, right, roomId: leftRoom.room.id,
          black: leftRoom.room.yourColor === "black" ? left : right,
          white: leftRoom.room.yourColor === "white" ? left : right });
      }
      assert.equal(new Set(pairs.map((pair) => pair.roomId)).size, 50);
      const chessMoves = [{ from: "e2", to: "e4" }, { from: "e7", to: "e5" }, { from: "g1", to: "f3" }, { from: "b8", to: "c6" }];
      const stoneMoves = { gomoku: [[7, 7], [7, 8], [8, 7], [8, 8]], baduk: [[0, 0], [8, 8], [1, 0], [7, 8]], go: [[3, 3], [15, 15], [3, 4], [15, 14]] };
      let maxMoveLatencyMs = 0;
      for (let ply = 0; ply < 4; ply += 1) {
        if (ply === 2) {
          const previousClients = [...all];
          await Promise.all(previousClients.map((client) => new Promise((resolve) => {
            client.ws.once("close", resolve);
            client.ws.close(1000, "simultaneous refresh");
          })));
          all.length = 0;
          for (const client of previousClients) {
            all.push(await openClientSocket(baseUrl, client.session, (message) => message.type !== "lobby"));
          }
          for (const [index, pair] of pairs.entries()) {
            pair.left = all[index * 2];
            pair.right = all[index * 2 + 1];
            for (const client of [pair.left, pair.right]) {
              const restored = await waitForMessage(client, (m) => m.room?.id === pair.roomId, "stress refresh restored");
              assert.equal(restored.room.result, null);
              assert.equal((restored.room.moves ?? restored.room.history).length, ply);
              if (restored.room.yourColor === "black") pair.black = client;
              else pair.white = client;
            }
          }
        }
        const sentAt = Date.now();
        for (const pair of pairs) {
          pair.left.messages.length = 0; pair.right.messages.length = 0;
          const actor = pair.category === "chess" ? ply % 2 ? pair.black : pair.white : ply % 2 ? pair.white : pair.black;
          const move = pair.category === "chess" ? chessMoves[ply] : { row: stoneMoves[pair.category][ply][0], col: stoneMoves[pair.category][ply][1] };
          actor.ws.send(JSON.stringify({ type: "move", ...move }));
        }
        for (const pair of pairs) {
          for (const client of [pair.left, pair.right]) {
            const update = await waitForMessage(client, (m) => m.room?.id === pair.roomId && (m.room.moves ?? m.room.history)?.length === ply + 1, "isolated stress move", 10000);
            assert.equal(update.room.result, null);
            assert.equal(update.room.category, pair.category);
            assert.equal(update.room.mode, pair.mode);
          }
        }
        maxMoveLatencyMs = Math.max(maxMoveLatencyMs, Date.now() - sentAt);
      }
      for (const [index, pair] of pairs.entries()) pair.left.ws.send(JSON.stringify({ type: "roomChat", body: `isolated-room-${index}` }));
      for (const [index, pair] of pairs.entries()) {
        const update = await waitForMessage(pair.right, (m) => m.room?.chat?.some((chat) => chat.body === `isolated-room-${index}`), "isolated chat");
        assert.equal(update.room.chat.length, 1);
        assert.equal(update.room.id, pair.roomId);
      }
      const active = await fetch(new URL("/api/health", baseUrl)).then((r) => r.json());
      assert.equal(active.rooms, 50);
      assert.equal(active.online, 100);
      for (const pair of pairs) { pair.left.messages.length = 0; pair.left.ws.send(JSON.stringify({ type: "resign" })); }
      for (const pair of pairs) await waitForMessage(pair.left, (m) => m.room?.id === pair.roomId && m.room.result, "stress room cleanup", 15000);
      const ended = await fetch(new URL("/api/health", baseUrl)).then((r) => r.json());
      assert.equal(ended.rooms, 0);
      assert.equal(ended.casualRooms, 0);
      assert.equal(ended.online, 100, "lobby bursts must not disconnect healthy players");
      assert.ok(all.every((client) => client.ws.readyState === WebSocket.OPEN));
      assert.equal(ended.operations.byLevel.error ?? 0, 0);
      t.diagnostic(JSON.stringify({ clients: 100, rooms: 50, reconnects: 100, moves: 200, chats: 50,
        maxMoveBatchMs: maxMoveLatencyMs, elapsedMs: Date.now() - startedAt, memoryMb: ended.memoryMb }));
    } catch (error) {
      const health = await fetch(new URL("/api/health", baseUrl)).then((r) => r.json()).catch(() => null);
      t.diagnostic(JSON.stringify({ health, closed: all.filter((client) => client.ws.readyState !== WebSocket.OPEN).length,
        closeReasons: [...new Set(all.map((client) => JSON.stringify(client.lifecycle)))],
        results: pairs.filter((pair) => pair.left.messages.some((m) => m.room?.result)).length,
        logs: getLogs().slice(-4000) }));
      throw error;
    } finally { for (const client of all) client.ws.close(); }
  }, { MAX_WS_CONNECTIONS_PER_IP: "150", GOMOKU_TURN_TIMEOUT_MS: "120000", BADUK_TURN_TIMEOUT_MS: "120000",
    GO_TURN_TIMEOUT_MS: "120000", CHESS_TURN_TIMEOUT_MS: "120000" });
});

test("friend requests, acceptance, deletion, blocking and direct messages agree across API and sockets", async () => {
  await withOnlineServer(async (baseUrl) => {
    const leftSession = await createLoadTestSession(baseUrl, "social-left");
    const rightSession = await createLoadTestSession(baseUrl, "social-right");
    const left = await openClientSocket(baseUrl, leftSession);
    const right = await openClientSocket(baseUrl, rightSession);
    async function action(session, pathname, method = "POST", body) {
      const response = await fetch(new URL(pathname, baseUrl), { method,
        headers: { cookie: session.sessionCookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, ...await response.json() };
    }
    try {
      for (const client of [left, right]) await waitForMessage(client, (m) => m.type === "hello", "social hello");
      assert.equal((await action(leftSession, "/api/friends", "POST", { friendUserId: leftSession.user.id })).status, 400);
      assert.equal((await action(leftSession, "/api/friends", "POST", { friendUserId: rightSession.user.id })).relationship.friendship, "sent");
      await waitForMessage(right, (m) => m.type === "friendship" && m.profile?.relationship?.friendship === "received", "incoming request");
      assert.equal((await action(rightSession, "/api/friends", "POST", { friendUserId: leftSession.user.id })).relationship.friendship, "friends");
      await waitForMessage(left, (m) => m.type === "friendship" && m.profile?.relationship?.friendship === "friends", "accepted request");
      assert.equal((await action(leftSession, "/api/friends", "GET")).friends.length, 1);
      assert.equal((await action(rightSession, "/api/friends", "GET")).friends.length, 1);
      assert.equal((await action(leftSession, "/api/messages", "POST", { receiverUserId: rightSession.user.id, body: "Private hello" })).status, 201);
      await waitForMessage(right, (m) => m.type === "directMessage" && m.message?.body === "Private hello", "private notification");
      left.messages.length = 0;
      assert.equal((await action(rightSession, `/api/friends/${leftSession.user.id}`, "DELETE")).relationship.friendship, "none");
      await waitForMessage(left, (m) => m.type === "friendship" && m.profile?.relationship?.friendship === "none", "remote removal");
      assert.equal((await action(leftSession, "/api/friends", "GET")).friends.length, 0);
      await action(leftSession, "/api/blocks", "POST", { blockedUserId: rightSession.user.id });
      assert.equal((await action(rightSession, "/api/friends", "POST", { friendUserId: leftSession.user.id })).status, 403);
      assert.equal((await action(rightSession, "/api/messages", "POST", { receiverUserId: leftSession.user.id, body: "Blocked message" })).status, 403);
      assert.equal((await action(leftSession, `/api/blocks/${rightSession.user.id}`, "DELETE")).status, 200);
      assert.equal((await action(rightSession, "/api/messages", "POST", { receiverUserId: leftSession.user.id, body: "Unblocked message" })).status, 201);
      await action(leftSession, "/api/friends", "POST", { friendUserId: rightSession.user.id });
      await action(rightSession, "/api/friends", "POST", { friendUserId: leftSession.user.id });
      left.messages.length = 0;
      assert.equal((await action(rightSession, "/api/account", "DELETE")).status, 200);
      await waitForMessage(left, (m) => m.type === "userRemoved" && m.userId === rightSession.user.id, "deleted friend notification");
      assert.equal((await action(leftSession, "/api/friends", "GET")).friends.length, 0);
      assert.equal((await action(leftSession, "/api/messages", "GET")).messages.length, 0);
    } finally { left.ws.close(); right.ws.close(); }
  });
});

test("online rooms accept the first legal move for every game category and match mode", async () => {
  await withOnlineServer(async (baseUrl) => {
    const results = [];
    for (const mode of ["casual", "ranked"]) {
      for (const category of ["gomoku", "baduk", "chess", "go"]) {
        results.push(await playFirstOnlineMove(baseUrl, category, mode));
      }
    }

    assert.deepEqual(
      results.map((result) => `${result.mode}:${result.category}`),
      ["casual:gomoku", "casual:baduk", "casual:chess", "casual:go", "ranked:gomoku", "ranked:baduk", "ranked:chess", "ranked:go"],
    );
    for (const mode of ["casual", "ranked"]) {
      assert.equal(results.find((result) => result.mode === mode && result.category === "gomoku").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "baduk").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "go").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "chess").history, 1);
    }
  });
});

test("server turn deadlines cause timeout losses in every game category and match mode", async () => {
  const timeouts = { gomoku: 750, baduk: 900, chess: 1050, go: 900 };
  await withOnlineServer(async (baseUrl) => {
    for (const mode of ["casual", "ranked"]) {
      for (const category of ["gomoku", "baduk", "chess", "go"]) {
        const leftSession = await createLoadTestSession(baseUrl, `timeout-${mode}-${category}-left`);
        const rightSession = await createLoadTestSession(baseUrl, `timeout-${mode}-${category}-right`);
        const left = await openClientSocket(baseUrl, leftSession);
        const right = await openClientSocket(baseUrl, rightSession);
        try {
          const { leftRoom, rightRoom } = await startTestMatch(left, right, category, mode);
          assertRoomClock(leftRoom.room, timeouts[category]);
          assert.equal(leftRoom.room.turnExpiresAt, rightRoom.room.turnExpiresAt);
          const ended = await waitForMessage(
            left,
            (message) => message.type === "room" && message.room?.result?.endReason === "timeout",
            `${mode} ${category} timeout`,
          );
          const opponentEnded = await waitForMessage(
            right,
            (message) => message.type === "room" && message.room?.result?.endReason === "timeout",
            `${mode} ${category} opponent timeout`,
          );
          assert.equal(ended.room.result.winner, leftRoom.room.turn === "black" ? "white" : "black");
          assert.equal(ended.room.turn, null);
          assert.ok(ended.room.serverTime >= Date.parse(leftRoom.room.turnExpiresAt));
          assert.deepEqual(ended.room.result, opponentEnded.room.result);
        } finally {
          left.ws.close(1000, "test complete");
          right.ws.close(1000, "test complete");
        }
      }
    }
  }, {
    GOMOKU_TURN_TIMEOUT_MS: String(timeouts.gomoku),
    BADUK_TURN_TIMEOUT_MS: String(timeouts.baduk),
    GO_TURN_TIMEOUT_MS: String(timeouts.go),
    CHESS_TURN_TIMEOUT_MS: String(timeouts.chess),
  });
});

test("Go score review is synchronized, revision-safe, resumable and persists only to its own ladder", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (const mode of ["casual", "ranked"]) {
      const leftSession = await createLoadTestSession(baseUrl, `go-review-${mode}-left`);
      const rightSession = await createLoadTestSession(baseUrl, `go-review-${mode}-right`);
      const left = await openClientSocket(baseUrl, leftSession);
      const right = await openClientSocket(baseUrl, rightSession);
      let black;
      let white;
      let spectator;
      let resumed;
      try {
        const { leftRoom } = await startTestMatch(left, right, "go", mode);
        assert.equal(leftRoom.room.board.length, 19);
        assert.equal(leftRoom.room.go.komi, 7.5);
        assert.equal(leftRoom.room.go.positionHistory, undefined, "private history should not inflate room snapshots");
        black = leftRoom.room.yourColor === "black" ? left : right;
        white = black === left ? right : left;
        black.ws.send(JSON.stringify({ type: "move", row: 0, col: 0 }));
        await waitForMessage(white, (m) => m.room?.moves?.length === 1, "Go first move");
        white.ws.send(JSON.stringify({ type: "move", row: 18, col: 18 }));
        await waitForMessage(black, (m) => m.room?.moves?.length === 2, "Go last intersection");
        black.ws.send(JSON.stringify({ type: "move", pass: true }));
        await waitForMessage(white, (m) => m.room?.moves?.length === 3, "Go first pass");
        white.ws.send(JSON.stringify({ type: "move", pass: true }));
        const review = await waitForMessage(black, (m) => m.room?.go?.phase === "scoring", "Go review");
        assert.equal(review.room.result, null);
        const revision = review.room.go.scoring.revision;
        await expectSocketError(black, { type: "move", row: 9, col: 9 });
        if (mode === "casual") {
          spectator = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "go-review-watcher"));
          await waitForMessage(spectator, (m) => m.type === "hello", "Go watcher hello");
          spectator.ws.send(JSON.stringify({ type: "spectateRoom", roomId: review.room.id }));
          const watched = await waitForMessage(spectator, (m) => m.room?.role === "spectator", "Go review watcher");
          assert.equal(watched.room.go.phase, "scoring");
          await expectSocketError(spectator, { type: "goScoring", action: "accept", revision });
        }
        black.ws.send(JSON.stringify({ type: "goScoring", action: "accept", revision }));
        const accepted = await waitForMessage(white, (m) => m.room?.go?.scoring?.accepted.black, "black score vote");
        white.ws.send(JSON.stringify({ type: "goScoring", action: "toggleDead", revision, row: 0, col: 0 }));
        const changed = await waitForMessage(black, (m) => m.room?.go?.scoring?.revision > revision, "new Go score revision");
        assert.equal(changed.room.turnExpiresAt, accepted.room.turnExpiresAt, "marking cannot extend confirmation time");
        assert.equal(changed.room.board[0][0], "black");
        assert.equal(changed.room.go.scoring.deadStones.length, 1);
        assert.deepEqual(changed.room.go.scoring.accepted, { black: false, white: false });
        await expectSocketError(black, { type: "goScoring", action: "accept", revision });
        white.ws.send(JSON.stringify({ type: "goScoring", action: "resume", revision: changed.room.go.scoring.revision }));
        const continued = await waitForMessage(black, (m) => m.room?.go?.phase === "playing" && m.room?.moves?.length === 4, "resume Go");
        assert.equal(continued.room.turn, "black");
        assert.equal(continued.room.go.passCount, 0);
        black.ws.send(JSON.stringify({ type: "move", row: 1, col: 0 }));
        await waitForMessage(white, (m) => m.room?.moves?.length === 5, "resumed stone");
        white.ws.send(JSON.stringify({ type: "move", pass: true }));
        await waitForMessage(black, (m) => m.room?.moves?.length === 6, "second review first pass");
        black.ws.send(JSON.stringify({ type: "move", pass: true }));
        const nextReview = await waitForMessage(white, (m) => m.room?.go?.phase === "scoring" && m.room?.moves?.length === 7, "second review");
        assert.ok(nextReview.room.go.scoring.revision > changed.room.go.scoring.revision);
        const whiteSession = white === left ? leftSession : rightSession;
        await new Promise((resolve) => { white.ws.once("close", resolve); white.ws.close(); });
        resumed = await openClientSocket(baseUrl, whiteSession);
        white = resumed;
        const restored = await waitForMessage(white, (m) => m.room?.id === nextReview.room.id, "reconnect during Go review");
        assert.equal(restored.room.go.phase, "scoring");
        assert.equal(restored.room.turnExpiresAt, nextReview.room.turnExpiresAt);
        const nextRevision = restored.room.go.scoring.revision;
        white.ws.send(JSON.stringify({ type: "goScoring", action: "toggleDead", revision: nextRevision, row: 0, col: 0 }));
        const finalReview = await waitForMessage(white, (m) => m.room?.go?.scoring?.revision > nextRevision, "mark connected group");
        assert.equal(finalReview.room.go.scoring.deadStones.length, 2);
        const finalRevision = finalReview.room.go.scoring.revision;
        white.ws.send(JSON.stringify({ type: "goScoring", action: "accept", revision: finalRevision }));
        const whiteVote = await waitForMessage(black, (m) => m.room?.go?.scoring?.accepted.white, "white score vote");
        black.messages.length = 0;
        await sleep(50);
        white.ws.send(JSON.stringify({ type: "goScoring", action: "accept", revision: finalRevision }));
        const duplicate = await waitForMessage(black, (m) => m.room?.go?.scoring?.accepted.white, "duplicate score vote");
        assert.equal(duplicate.room.turnExpiresAt, whiteVote.room.turnExpiresAt);
        black.ws.send(JSON.stringify({ type: "goScoring", action: "accept", revision: finalRevision }));
        const ended = await waitForMessage(white, (m) => m.room?.result?.endReason === "normal", "agreed Go result");
        assert.equal(ended.room.result.winner, "white");
        assert.equal(ended.room.result.badukScore.komi, 7.5);
        assert.equal(ended.room.turn, null);
        assert.ok(ended.room.coinReward.coins > 0);
        if (mode === "ranked") {
          assert.equal(ended.room.rankResult.category, "go");
          assert.equal(ended.room.rankResult.placement.games, 1);
          assert.equal(ended.room.rankResult.placement.totalMoves, 3, "passes should not boost placement move totals");
        }
        for (const other of ["gomoku", "chess", "baduk"]) assert.equal(ended.rankings[other].current.placement.games, 0);
      } finally {
        left.ws.close(); right.ws.close(); spectator?.ws.close(); resumed?.ws.close();
      }
    }
  });
});

test("empty Go scoring does not advance placement or award coins", async () => {
  await withOnlineServer(async (baseUrl) => {
    const left = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "go-empty-left"));
    const right = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "go-empty-right"));
    try {
      const { leftRoom } = await startTestMatch(left, right, "go", "ranked");
      const black = leftRoom.room.yourColor === "black" ? left : right;
      const white = black === left ? right : left;
      black.ws.send(JSON.stringify({ type: "move", pass: true }));
      await waitForMessage(white, (m) => m.room?.moves?.length === 1, "empty Go pass");
      white.ws.send(JSON.stringify({ type: "move", pass: true }));
      const review = await waitForMessage(black, (m) => m.room?.go?.phase === "scoring", "empty Go review");
      black.ws.send(JSON.stringify({ type: "goScoring", action: "accept", revision: review.room.go.scoring.revision }));
      white.ws.send(JSON.stringify({ type: "goScoring", action: "accept", revision: review.room.go.scoring.revision }));
      const ended = await waitForMessage(black, (m) => m.room?.result, "empty Go end");
      assert.equal(ended.room.coinReward.coins, 0);
      assert.equal(ended.room.rankResult, null);
      assert.equal(ended.rankings.go.current.placement.games, 0);
    } finally { left.ws.close(); right.ws.close(); }
  });
});

test("ranked wait widening matches existing queue members without a new arrival", async () => {
  const users = Object.fromEntries(["queue-left", "queue-right"].map((id) => [id, {
    id, nickname: id, status: "active", createdAt: new Date().toISOString(),
  }]));
  const records = Object.fromEntries(Object.keys(users).map((id, index) => [id, {
    id, name: id, lp: index === 0 ? 49 : 299,
    wins: 6, draws: 0, losses: 0, placementGames: 6, placementWins: 6, placementComplete: true,
  }]));
  await withOnlineServer(async (baseUrl) => {
    const left = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "queue-left"));
    const right = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "queue-right"));
    try {
      await waitForMessage(left, (message) => message.type === "hello", "left hello");
      await waitForMessage(right, (message) => message.type === "hello", "right hello");
      left.ws.send(JSON.stringify({ type: "queue", category: "gomoku", mode: "ranked" }));
      right.ws.send(JSON.stringify({ type: "queue", category: "gomoku", mode: "ranked" }));
      await waitForMessage(left, (message) => message.type === "queue" && message.status === "waiting", "left waiting");
      await waitForMessage(right, (message) => message.type === "queue" && message.status === "waiting", "right waiting");
      assert.equal(left.messages.some((message) => message.room?.id), false);
      const match = await waitForMessage(left, (message) => message.type === "room" && message.room?.id, "widened match", 34_000);
      const opponentMatch = await waitForMessage(right, (message) => message.room?.id === match.room.id, "opponent match");
      assert.equal(opponentMatch.room.id, match.room.id);
    } finally {
      left.ws.close();
      right.ws.close();
    }
  }, {}, { users, identities: { "loadtest:queue-left": "queue-left", "loadtest:queue-right": "queue-right" },
    players: { gomoku: records, chess: {}, baduk: {} } });
});

test("logging out revokes the existing WebSocket session", async () => {
  await withOnlineServer(async (baseUrl) => {
    const session = await createLoadTestSession(baseUrl, "logout-client");
    const client = await openClientSocket(baseUrl, session);
    try {
      await waitForMessage(client, (message) => message.type === "hello", "authenticated hello");
      const response = await fetch(new URL("/auth/logout", baseUrl), {
        method: "POST", headers: { cookie: session.sessionCookie }, redirect: "manual",
      });
      assert.equal(response.status, 302);
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({ type: "createCasualRoom", category: "gomoku" }));
      }
      await sleep(250);
      assert.notEqual(client.ws.readyState, WebSocket.OPEN);
      assert.equal(client.messages.some((message) => message.type === "casualRoom" && message.status === "waiting"), false);
      const me = await fetch(new URL("/api/me", baseUrl), { headers: { cookie: session.sessionCookie } }).then((res) => res.json());
      assert.equal(me.authenticated, false);
    } finally {
      client.ws.close();
    }
  });
});

test("concurrent cosmetic purchases charge once and keep one copy", async () => {
  await withOnlineServer(async (baseUrl) => {
    const session = await createLoadTestSession(baseUrl, "buyer");
    await Promise.all(Array.from({ length: 6 }, () => postShopAction(baseUrl, session.sessionCookie, "/api/shop/purchase", "board_ebony")));
    const response = await fetch(new URL("/api/shop", baseUrl), { headers: { cookie: session.sessionCookie } });
    const { shop } = await response.json();
    assert.equal(shop.wallet.coins, 5000 - 260);
    assert.equal(shop.inventory.board_ebony, 1);
  });
});

test("invalid moves preserve draw offers, spectators remain read-only, and played draws award coins", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (const mode of ["casual", "ranked"]) {
      for (const category of ["gomoku", "baduk", "chess", "go"]) {
        const leftSession = await createLoadTestSession(baseUrl, `lifecycle-${mode}-${category}-left`);
        const rightSession = await createLoadTestSession(baseUrl, `lifecycle-${mode}-${category}-right`);
        const left = await openClientSocket(baseUrl, leftSession);
        const right = await openClientSocket(baseUrl, rightSession);
        let spectator;
        try {
          const { leftRoom } = await startTestMatch(left, right, category, mode);
          const first = leftRoom.room.yourColor === leftRoom.room.turn ? left : right;
          const second = first === left ? right : left;
          second.ws.send(JSON.stringify({ type: "offerDraw" }));
          await waitForMessage(first, (message) => message.room?.drawOffer, "draw offer");
          await expectSocketError(first, category === "chess"
            ? { type: "move", from: "e2", to: "e5" }
            : { type: "move", row: null, col: 4 });
          first.messages.length = 0;
          first.ws.send(JSON.stringify({ type: "roomChat", body: "Check unchanged offer" }));
          const unchanged = await waitForMessage(first, (message) => message.room?.chat?.length === 1, "unchanged draw offer");
          assert.equal(unchanged.room.drawOffer.fromUserId, second === left ? leftSession.user.id : rightSession.user.id);

          if (mode === "casual") {
            const watcher = await createLoadTestSession(baseUrl, `watcher-${category}`);
            spectator = await openClientSocket(baseUrl, watcher);
            await waitForMessage(spectator, (message) => message.type === "hello", "spectator hello");
            spectator.messages.length = 0;
            spectator.ws.send(JSON.stringify({ type: "spectateRoom", roomId: leftRoom.room.id }));
            const watched = await waitForMessage(spectator, (message) => message.room?.role === "spectator", "spectator room");
            assert.equal(watched.room.yourColor, null);
            assert.equal(watched.room.spectatorCount, 1);
            spectator.messages.length = 0;
            spectator.ws.send(JSON.stringify({ type: "hello" }));
            await waitForMessage(spectator, (message) => message.type === "hello", "repeat spectator hello");
            await sleep(100);
            assert.equal(spectator.messages.some((message) => message.type === "room" && !message.room), false);
            await expectSocketError(spectator, { type: "move", row: 1, col: 1, from: "e2", to: "e4" });
          }

          first.ws.send(JSON.stringify(category === "chess" ? { type: "move", from: "e2", to: "e4" } : { type: "move", row: 4, col: 4 }));
          const firstMove = await waitForMessage(first, (message) => (message.room?.moves ?? message.room?.history)?.length === 1, "legal first move");
          assert.equal(firstMove.room.drawOffer, null);
          second.messages.length = 0;
          second.ws.send(JSON.stringify(category === "chess" ? { type: "move", from: "e7", to: "e5" } : { type: "move", row: 4, col: 5 }));
          await waitForMessage(second, (message) => (message.room?.moves ?? message.room?.history)?.length === 2, "legal reply");
          first.messages.length = 0;
          second.ws.send(JSON.stringify({ type: "offerDraw" }));
          await waitForMessage(first, (message) => message.room?.drawOffer, "new draw offer");
          await expectSocketError(first, { type: "respondDraw", accept: "false" });
          first.ws.send(JSON.stringify({ type: "respondDraw", accept: true }));
          const ended = await waitForMessage(first, (message) => message.room?.result?.endReason === "drawAgreement", "draw result");
          assert.equal(ended.room.coinReward.coins, mode === "ranked" ? 10 : 8);
          if (mode === "ranked") assert.equal(ended.room.rankResult.placement.games, 1);
        } finally {
          left.ws.close(); right.ws.close(); spectator?.ws.close();
        }
      }
    }
  });
});

test("zero-move draws do not mint currency, placement progress, or match records", async () => {
  await withOnlineServer(async (baseUrl) => {
    const leftSession = await createLoadTestSession(baseUrl, "empty-draw-left");
    const rightSession = await createLoadTestSession(baseUrl, "empty-draw-right");
    const left = await openClientSocket(baseUrl, leftSession);
    const right = await openClientSocket(baseUrl, rightSession);
    try {
      await startTestMatch(left, right, "gomoku", "ranked");
      left.ws.send(JSON.stringify({ type: "offerDraw" }));
      await waitForMessage(right, (message) => message.room?.drawOffer, "empty draw offer");
      right.ws.send(JSON.stringify({ type: "respondDraw", accept: true }));
      const ended = await waitForMessage(left, (message) => message.room?.result, "empty draw result");
      assert.equal(ended.room.coinReward.coins, 0);
      const me = await fetch(new URL("/api/me", baseUrl), { headers: { cookie: leftSession.sessionCookie } }).then((res) => res.json());
      assert.equal(me.rankings.gomoku.current.placement.games, 0);
      const profile = await fetch(new URL(`/api/profiles/${leftSession.user.id}`, baseUrl), { headers: { cookie: leftSession.sessionCookie } }).then((res) => res.json());
      assert.equal(profile.profile.records.ranked.wins + profile.profile.records.ranked.draws + profile.profile.records.ranked.losses, 0);
      const shop = await fetch(new URL("/api/shop", baseUrl), { headers: { cookie: leftSession.sessionCookie } }).then((res) => res.json());
      assert.equal(shop.shop.wallet.coins, 5000);
    } finally { left.ws.close(); right.ws.close(); }
  });
});

test("blocking another user cannot cancel their unrelated waiting room", async () => {
  await withOnlineServer(async (baseUrl) => {
    const owner = await createLoadTestSession(baseUrl, "room-owner");
    const blocker = await createLoadTestSession(baseUrl, "blocker");
    const client = await openClientSocket(baseUrl, owner);
    try {
      await waitForMessage(client, (message) => message.type === "hello", "host hello");
      client.ws.send(JSON.stringify({ type: "createCasualRoom", category: "gomoku" }));
      const waiting = await waitForMessage(client, (message) => message.type === "casualRoom" && message.status === "waiting", "host waiting");
      client.messages.length = 0;
      const response = await fetch(new URL("/api/blocks", baseUrl), { method: "POST",
        headers: { cookie: blocker.sessionCookie, "content-type": "application/json" }, body: JSON.stringify({ blockedUserId: owner.user.id }) });
      assert.equal(response.status, 201);
      const lobby = await waitForMessage(client, (message) => message.type === "lobby", "preserved waiting room");
      assert.ok(lobby.casualRooms.gomoku.some((room) => room.id === waiting.roomId));
    } finally { client.ws.close(); }
  });
});

test("protocol errors and oversized fragmented frames leave the server healthy", async () => {
  await withOnlineServer(async (baseUrl) => {
    const session = await createLoadTestSession(baseUrl, "protocol-client");
    const admitted = await openClientSocket(baseUrl, session);
    try {
      const rejected = new WebSocket(baseUrl.replace("http://", "ws://") + "/ws");
      rejected.on("error", () => {});
      await new Promise((resolve) => rejected.once("open", () => {
        rejected._socket.write(Buffer.from([0xa1, 0x80, 0, 0, 0, 0]));
        resolve();
      }));
      await sleep(100);
      rejected.terminate();
      admitted.ws.send("x".repeat(3000), { fin: false });
      admitted.ws.send("x".repeat(3000), { fin: true });
      await sleep(100);
      assert.notEqual(admitted.ws.readyState, WebSocket.OPEN);
      assert.equal((await fetch(new URL("/api/health", baseUrl))).status, 200);
    } finally { admitted.ws.close(); }
  }, { MAX_WS_CONNECTIONS_PER_IP: "1" });
});

test("a silent expired WebSocket cannot receive private direct messages", async () => {
  const id = "expiring-user";
  const token = "expiry-test-token-with-at-least-thirty-two-characters";
  const secret = "expiry-test-session-secret-with-at-least-32-characters";
  const hash = createHmac("sha256", secret).update(token).digest("hex");
  await withOnlineServer(async (baseUrl) => {
    const expired = await openClientSocket(baseUrl, { sessionCookie: `tt_session=${token}` });
    try {
      await waitForMessage(expired, (message) => message.type === "hello" && message.authenticated, "expiry hello");
      await sleep(2200);
      const sender = await createLoadTestSession(baseUrl, "expiry-message-sender");
      const response = await fetch(new URL("/api/messages", baseUrl), { method: "POST",
        headers: { cookie: sender.sessionCookie, "content-type": "application/json" },
        body: JSON.stringify({ receiverUserId: id, body: "Private after expiry" }) });
      assert.equal(response.status, 201);
      await sleep(100);
      assert.equal(expired.messages.some((message) => message.type === "directMessage"), false);
      assert.notEqual(expired.ws.readyState, WebSocket.OPEN);
    } finally { expired.ws.close(); }
  }, { SESSION_SECRET: secret }, { users: { [id]: { id, nickname: "Expiring", status: "active", createdAt: new Date().toISOString() } },
    sessions: { [hash]: { tokenHash: hash, userId: id, expiresAt: new Date(Date.now() + 2000).toISOString(), createdAt: new Date().toISOString() } } });
});

test("logout during streamed request bodies prevents later social writes", async () => {
  await withOnlineServer(async (baseUrl) => {
    const target = await createLoadTestSession(baseUrl, "slow-body-target");
    for (const [pathname, body] of [
      ["/api/messages", { receiverUserId: target.user.id, body: "Must not be sent" }],
      ["/api/friends", { friendUserId: target.user.id }],
      ["/api/blocks", { blockedUserId: target.user.id }],
    ]) {
      const sender = await createLoadTestSession(baseUrl, `slow-body-${pathname}`);
      let pendingRequest;
      const responsePromise = new Promise((resolve, reject) => {
        pendingRequest = request(new URL(pathname, baseUrl), { method: "POST",
          headers: { cookie: sender.sessionCookie, "content-type": "application/json" } }, (res) => {
          res.resume(); res.once("end", () => resolve(res.statusCode));
        });
        pendingRequest.on("error", reject);
        pendingRequest.setTimeout(5000, () => pendingRequest.destroy(new Error("Request timeout")));
      });
      const json = JSON.stringify(body);
      pendingRequest.write(json.slice(0, -1));
      await sleep(80);
      const logout = await fetch(new URL("/auth/logout", baseUrl), { method: "POST", headers: { cookie: sender.sessionCookie }, redirect: "manual" });
      assert.equal(logout.status, 302);
      pendingRequest.end("}");
      assert.equal(await responsePromise, 401, pathname);
    }
    const messages = await fetch(new URL("/api/messages", baseUrl), { headers: { cookie: target.sessionCookie } }).then((res) => res.json());
    assert.equal(messages.messages.length, 0);
  });
});

test("AI user agents are denied on HTTP and WebSocket while browsers, search and robots stay accessible", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (const ua of ["GPTBot/1.4", "ChatGPT-User/1.0", "Claude-User/1.0", "OAI-SearchBot/1.4"]) {
      const response = await fetch(new URL("/api/health", baseUrl), { headers: { "user-agent": ua } });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, "AI_AGENT_BLOCKED");
      assert.equal((await fetch(new URL("/robots.txt", baseUrl), { headers: { "user-agent": ua } })).status, 200);
      assert.equal((await rejectedUpgrade(baseUrl, { "user-agent": ua })).status, 403);
    }
    for (const ua of ["Mozilla/5.0 Chrome/140.0 Safari/537.36", "Googlebot/2.1", "bingbot/2.0"]) {
      assert.equal((await fetch(new URL("/api/health", baseUrl), { headers: { "user-agent": ua } })).status, 200);
    }
  });
  await withOnlineServer(async (baseUrl) => {
    assert.equal((await fetch(new URL("/api/health", baseUrl), { headers: { "user-agent": "ChatGPT-User/1.0" } })).status, 200);
  }, { AI_BOT_BLOCKING_ENABLED: "false" });
});

test("existing OAuth sessions play, refresh and keep moving with AI blocking enabled in every game and mode", async () => {
  const { seed, secret, pairs } = existingOAuthSessions();
  await withOnlineServer(async (baseUrl) => {
    for (const pair of pairs) {
      for (const session of [pair.left, pair.right]) {
        const me = await supportApi(baseUrl, "/api/me", { session });
        assert.equal(me.status, 200);
        assert.equal(me.user.onlineAccess, true);
        assert.deepEqual(me.user.authProviders, [pair.provider]);
      }
      for (const category of ["gomoku", "chess", "baduk", "go"]) {
        for (const mode of ["casual", "ranked"]) {
          const headers = { "user-agent": pair.userAgent, origin: baseUrl };
          const left = await openClientSocket(baseUrl, pair.left, undefined, headers);
          const right = await openClientSocket(baseUrl, pair.right, undefined, headers);
          let restored;
          try {
            const { leftRoom } = await startTestMatch(left, right, category, mode);
            const firstColor = category === "chess" ? "white" : "black";
            const first = leftRoom.room.yourColor === firstColor ? left : right;
            const other = first === left ? right : left;
            const moves = category === "chess"
              ? [{ from: "e2", to: "e4" }, { from: "e7", to: "e5" }, { from: "g1", to: "f3" }]
              : [{ row: 4, col: 4 }, { row: 4, col: 5 }, { row: 5, col: 4 }];
            first.ws.send(JSON.stringify({ type: "move", ...moves[0] }));
            const moved = await waitForMessage(other, (m) => m.room?.id === leftRoom.room.id
              && (m.room.moves ?? m.room.history).length === 1, "existing session first move");
            await new Promise((resolve) => { first.ws.once("close", resolve); first.ws.close(1000, "browser refresh"); });
            restored = await openClientSocket(baseUrl, first.session, undefined, headers);
            const resumed = await waitForMessage(restored, (m) => m.room?.id === leftRoom.room.id, "existing session resumes");
            assert.equal(resumed.room.yourColor, firstColor);
            assert.equal(resumed.room.turnExpiresAt, moved.room.turnExpiresAt);
            assert.equal(resumed.room.result, null);
            other.ws.send(JSON.stringify({ type: "move", ...moves[1] }));
            await waitForMessage(restored, (m) => m.room?.id === leftRoom.room.id
              && (m.room.moves ?? m.room.history).length === 2, "opponent moves after refresh");
            restored.ws.send(JSON.stringify({ type: "move", ...moves[2] }));
            const continued = await waitForMessage(other, (m) => m.room?.id === leftRoom.room.id
              && (m.room.moves ?? m.room.history).length === 3, "restored player moves again");
            assertRoomClock(continued.room, TURN_TIMEOUTS_MS[category]);
            restored.ws.send(JSON.stringify({ type: "resign" }));
            await waitForMessage(other, (m) => m.room?.id === leftRoom.room.id && m.room.result, "existing session game ends");
          } finally { left.ws.close(); right.ws.close(); restored?.ws.close(); }
        }
      }
    }
    const health = await fetch(new URL("/api/health", baseUrl)).then((response) => response.json());
    assert.equal(health.rooms, 0);
    assert.equal(health.operations.byLevel.error ?? 0, 0);
  }, { SESSION_SECRET: secret }, seed);
});

test("rejected AI upgrades do not consume authenticated players' refresh quotas on a shared IP", async () => {
  const { seed, secret, pairs } = existingOAuthSessions();
  await withOnlineServer(async (baseUrl) => {
    for (let index = 0; index < 3; index += 1) {
      assert.equal((await rejectedUpgrade(baseUrl, { "user-agent": "ChatGPT-User/1.0" })).status, 403);
    }
    assert.equal((await rejectedUpgrade(baseUrl, { cookie: "tt_session=not-a-session", "x-user-id": pairs[0].left.user.id })).status, 429);
    const left = await openClientSocket(baseUrl, pairs[0].left);
    const right = await openClientSocket(baseUrl, pairs[0].right);
    let restored;
    let secondTab;
    try {
      const { leftRoom } = await startTestMatch(left, right, "gomoku", "casual");
      await new Promise((resolve) => { left.ws.once("close", resolve); left.ws.close(1000, "shared network refresh"); });
      restored = await openClientSocket(baseUrl, left.session);
      const resumed = await waitForMessage(restored, (m) => m.room?.id === leftRoom.room.id, "refresh despite bot traffic");
      assert.equal(resumed.room.result, null);
      secondTab = await openClientSocket(baseUrl, left.session);
      await waitForMessage(secondTab, (m) => m.type === "hello" && m.authenticated, "normal additional tab");
      assert.equal((await rejectedUpgrade(baseUrl, { cookie: left.session.sessionCookie })).status, 429, "account retries must remain bounded");
      const actor = resumed.room.yourColor === "black" ? restored : right;
      actor.ws.send(JSON.stringify({ type: "move", row: 7, col: 7 }));
      await waitForMessage(right, (m) => m.room?.id === leftRoom.room.id && m.room.moves.length === 1, "shared network game continues");
      right.ws.send(JSON.stringify({ type: "resign" }));
      await waitForMessage(right, (m) => m.room?.id === leftRoom.room.id && m.room.result, "shared network game ends");
    } finally { left.ws.close(); right.ws.close(); restored?.ws.close(); secondTab?.ws.close(); }
  }, { SESSION_SECRET: secret, MAX_WS_UPGRADES_PER_WINDOW: "3" }, seed);
});

test("approved-only access blocks forged gameplay/community requests without blocking account support", async () => {
  const id = "approved-player";
  const token = "approved-test-session-token-with-at-least-thirty-two-characters";
  const secret = "approved-test-session-secret-with-at-least-thirty-two-characters";
  const hash = createHmac("sha256", secret).update(token).digest("hex");
  const seed = { users: { [id]: { id, nickname: "Approved", status: "active", createdAt: new Date().toISOString() } },
    sessions: { [hash]: { tokenHash: hash, userId: id, expiresAt: new Date(Date.now() + 60_000).toISOString() } } };
  await withOnlineServer(async (baseUrl) => {
    const approvedSession = { sessionCookie: `tt_session=${token}`, user: { id } };
    const pendingSession = await createLoadTestSession(baseUrl, "pending-player");
    assert.equal(pendingSession.user.onlineAccess, false);
    assert.equal((await supportApi(baseUrl, "/api/me", { session: approvedSession })).user.onlineAccess, true);
    assert.equal((await supportApi(baseUrl, "/api/me", { session: pendingSession })).authenticated, true);
    const approved = await openClientSocket(baseUrl, approvedSession);
    const pending = await openClientSocket(baseUrl, pendingSession);
    try {
      await waitForMessage(approved, (m) => m.type === "hello", "approved hello");
      const pendingHello = await waitForMessage(pending, (m) => m.type === "hello", "pending hello");
      assert.equal(pendingHello.user.onlineAccess, false);
      assert.deepEqual(pendingHello.lobbyChat, []);
      for (const category of ["gomoku", "chess", "baduk", "go"]) {
        for (const action of [{ type: "queue", mode: "ranked", category }, { type: "createCasualRoom", category }]) {
          const error = await expectSocketError(pending, { ...action, userId: id, onlineAccess: true });
          assert.equal(error.code, "ONLINE_ACCESS_PENDING");
          assert.equal(error.queueState.status, "idle");
        }
      }
      for (const pathname of ["/api/shop/purchase", "/api/messages", "/api/friends", "/api/reports", "/api/blocks"]) {
        const denied = await supportApi(baseUrl, pathname, { method: "POST", session: pendingSession, body: { userId: id, onlineAccess: true, role: "admin" } });
        assert.equal(denied.status, 403, pathname);
        assert.equal(denied.code, "ONLINE_ACCESS_PENDING");
      }
      assert.equal((await supportApi(baseUrl, "/api/messages", { session: pendingSession })).status, 403);
      assert.equal((await supportApi(baseUrl, "/api/admin/users", { session: approvedSession })).status, 403, "approval must not grant admin rights");
      assert.equal((await supportApi(baseUrl, "/api/feedback", { method: "POST", session: pendingSession, body: { category: "feedback", title: "Access request", body: "Please review my access." } })).status, 201);
      assert.equal((await supportApi(baseUrl, "/api/profile/nickname", { method: "POST", session: pendingSession, body: { nickname: "PendingRenamed" } })).status, 200);
      const notice = await supportApi(baseUrl, "/api/admin/notices", { method: "POST", admin: true, body: { targetUserId: pendingSession.user.id, title: "Review", body: "Application received." } });
      assert.equal(notice.status, 201);
      pending.messages.length = 0;
      assert.equal((await supportApi(baseUrl, "/api/notices", { session: pendingSession })).notices[0].id, notice.notice.id);
      assert.equal((await supportApi(baseUrl, "/api/notices/read", { method: "POST", session: pendingSession, body: { ids: [notice.notice.id] } })).status, 200);
      approved.ws.send(JSON.stringify({ type: "createCasualRoom", category: "gomoku" }));
      const waiting = await waitForMessage(approved, (m) => m.type === "casualRoom" && m.status === "waiting", "approved room");
      for (const type of ["joinCasualRoom", "spectateRoom", "lobbyChat", "roomChat", "move"]) {
        const error = await expectSocketError(pending, { type, roomId: waiting.roomId, userId: id, body: "forged", row: 4, col: 4 });
        assert.equal(error.code, "ONLINE_ACCESS_PENDING");
      }
      assert.equal((await supportApi(baseUrl, "/api/messages", { method: "POST", session: approvedSession, body: { receiverUserId: pendingSession.user.id, body: "Community not enabled" } })).status, 403);
      assert.equal((await supportApi(baseUrl, "/api/friends", { method: "POST", session: approvedSession, body: { friendUserId: pendingSession.user.id } })).status, 403);
      const health = await fetch(new URL("/api/health", baseUrl)).then((r) => r.json());
      assert.equal(health.casualRooms, 1);
      assert.equal(health.rooms, 0);
      assert.equal((await supportApi(baseUrl, "/api/account", { method: "DELETE", session: pendingSession })).status, 200);
    } finally { approved.ws.close(); pending.ws.close(); }
  }, { ONLINE_ACCESS_MODE: "approved", ONLINE_ALLOWED_USER_IDS: id, SESSION_SECRET: secret, ADMIN_TOKEN: TEST_ADMIN_TOKEN }, seed);
});

test("approved players can match and play every game in both online modes", async () => {
  const secret = "approved-play-session-secret-with-at-least-thirty-two-characters";
  const seed = { users: {}, sessions: {} };
  const sessions = ["approved-left", "approved-right"].map((id) => {
    const token = `approved-play-token-for-${id}-with-thirty-two-characters`;
    const hash = createHmac("sha256", secret).update(token).digest("hex");
    seed.users[id] = { id, nickname: id, status: "active", createdAt: new Date().toISOString() };
    seed.sessions[hash] = { tokenHash: hash, userId: id, expiresAt: new Date(Date.now() + 60_000).toISOString() };
    return { sessionCookie: `tt_session=${token}` };
  });
  await withOnlineServer(async (baseUrl) => {
    for (const category of ["gomoku", "chess", "baduk", "go"]) {
      for (const mode of ["casual", "ranked"]) {
        const left = await openClientSocket(baseUrl, sessions[0]);
        const right = await openClientSocket(baseUrl, sessions[1]);
        try {
          const { leftRoom } = await startTestMatch(left, right, category, mode);
          assertRoomClock(leftRoom.room, TURN_TIMEOUTS_MS[category]);
          const firstColor = category === "chess" ? "white" : "black";
          const first = leftRoom.room.yourColor === firstColor ? left : right;
          first.ws.send(JSON.stringify(category === "chess" ? { type: "move", from: "e2", to: "e4" } : { type: "move", row: 4, col: 4 }));
          await waitForMessage(first, (m) => m.type === "room" && m.room?.id === leftRoom.room.id
            && (category === "chess" ? m.room.history?.length === 1 : m.room.moves?.length === 1), `${category} approved move`);
          left.ws.send(JSON.stringify({ type: "roomChat", body: "Approved online game" }));
          await waitForMessage(right, (m) => m.type === "room" && m.room?.chat?.length === 1, `${category} approved chat`);
          left.ws.send(JSON.stringify({ type: "resign" }));
          await waitForMessage(right, (m) => m.type === "room" && m.room?.id === leftRoom.room.id && m.room.result, `${category} approved finish`);
        } finally { left.ws.close(); right.ws.close(); }
      }
    }
    assert.equal((await fetch(new URL("/api/health", baseUrl))).status, 200);
  }, { ONLINE_ACCESS_MODE: "approved", ONLINE_ALLOWED_USER_IDS: "approved-left,approved-right", SESSION_SECRET: secret }, seed);
});

test("malformed and excess pending socket messages do not compromise normal service", async () => {
  await withOnlineServer(async (baseUrl) => {
    const session = await createLoadTestSession(baseUrl, "pending-budget");
    const client = await openClientSocket(baseUrl, session);
    try {
      await waitForMessage(client, (m) => m.type === "hello", "budget hello");
      for (const message of [null, [], "text", { type: "x".repeat(65) }]) {
        const error = await expectSocketError(client, message);
        assert.equal(error.type, "error");
      }
      client.messages.length = 0;
      client.ws._socket.cork();
      for (let i = 0; i < 10; i += 1) client.ws.send(JSON.stringify({ type: "hello" }));
      client.ws._socket.uncork();
      await new Promise((resolve, reject) => {
        if (client.lifecycle.closeCode !== null) return resolve();
        const timer = setTimeout(() => reject(new Error("Pending-message limit did not close the socket")), 5000);
        client.ws.once("close", () => { clearTimeout(timer); resolve(); });
      });
      assert.equal(client.lifecycle.closeCode, 1013);
      assert.equal((await fetch(new URL("/api/health", baseUrl))).status, 200);
      const normal = await openClientSocket(baseUrl, await createLoadTestSession(baseUrl, "normal-after-burst"));
      try { await waitForMessage(normal, (m) => m.type === "hello" && m.authenticated, "normal after burst"); }
      finally { normal.ws.close(); }
    } finally { client.ws.close(); }
  }, { MAX_WS_PENDING_MESSAGES: "1" });
});

test("WebSocket upgrades have a bounded quota and return retry guidance", async () => {
  await withOnlineServer(async (baseUrl) => {
    for (let i = 0; i < 3; i += 1) assert.equal((await rejectedUpgrade(baseUrl, { origin: "https://untrusted.invalid" })).status, 403);
    const limited = await rejectedUpgrade(baseUrl, {});
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers["retry-after"]) > 0);
    assert.equal((await fetch(new URL("/api/health", baseUrl))).status, 200);
  }, { MAX_WS_UPGRADES_PER_WINDOW: "3" });
});

async function rejectedUpgrade(baseUrl, headers) {
  const ws = new WebSocket(baseUrl.replace("http://", "ws://") + "/ws", { headers });
  ws.on("error", () => {});
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Upgrade rejection timeout")), 5000);
      ws.once("open", () => { clearTimeout(timer); reject(new Error("Unexpected WebSocket admission")); });
      ws.once("unexpected-response", (_req, res) => { clearTimeout(timer); res.resume(); resolve({ status: res.statusCode, headers: res.headers }); });
    });
  } finally { ws.terminate(); }
}

async function withOnlineServer(run, overrides = {}, initialData = null) {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-online-"));
  if (initialData) {
    await writeFile(path.join(root, "rankings.json"), JSON.stringify(initialData));
  }
  const port = 18_000 + Math.floor(Math.random() * 10_000);
  const server = spawn(process.execPath, ["server/index.js"], {
    cwd: path.resolve("."),
    env: {
      ...process.env,
      DATA_DIR: root,
      DATABASE_URL: "",
      REQUIRE_DATABASE: "false",
      DEV_LOAD_TEST_SECRET: SECRET,
      STARTER_COINS: "5000",
      APP_BASE_URL: `http://127.0.0.1:${port}`,
      SESSION_SECRET: "isolated-test-session-secret-2026",
      KAKAO_CLIENT_ID: "", KAKAO_CLIENT_SECRET: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
      DISCORD_CLIENT_ID: "", DISCORD_CLIENT_SECRET: "",
      GOMOKU_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.gomoku),
      BADUK_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.baduk),
      GO_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.go),
      CHESS_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.chess),
      HOST: "127.0.0.1",
      NODE_ENV: "test",
      ONLINE_ACCESS_MODE: "open", ONLINE_ALLOWED_USER_IDS: "", AI_BOT_BLOCKING_ENABLED: "true",
      MAX_WS_PENDING_MESSAGES: "32", DATABASE_TLS_MODE: "legacy",
      MAX_WS_UPGRADES_PER_WINDOW: "120",
      PORT: String(port),
      ...overrides,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  server.stdout.on("data", (chunk) => {
    stdout += String(chunk);
  });
  server.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });

  try {
    const baseUrl = `http://127.0.0.1:${port}`;
    await waitForHealth(baseUrl, () => `${stdout}\n${stderr}`);

    await run(baseUrl, { getLogs: () => `${stdout}\n${stderr}` });
  } finally {
    server.kill("SIGTERM");
    await onceExit(server);
    await rm(root, { recursive: true, force: true });
  }
}

async function playFirstOnlineMove(baseUrl, category, mode) {
  const stamp = `${mode}-${category}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const left = await connectClient(baseUrl, `${stamp}-left`);
  const right = await connectClient(baseUrl, `${stamp}-right`);

  try {
    const { leftRoom, rightRoom } = await startTestMatch(left, right, category, mode);
    assertRoomCosmetics(leftRoom.room, rightRoom.room, left, right);
    assertRoomClock(leftRoom.room, TURN_TIMEOUTS_MS[category]);
    assertRoomClock(rightRoom.room, TURN_TIMEOUTS_MS[category]);
    assert.equal(leftRoom.room.turnExpiresAt, rightRoom.room.turnExpiresAt);

    if (category === "chess") {
      const white = leftRoom.room.yourColor === "white" ? left : right;
      white.ws.send(JSON.stringify({ type: "move", from: "e2", to: "e4" }));
      const moved = await waitForMessage(
        white,
        (message) => message.type === "room" && message.room?.history?.length === 1,
        "chess first move",
      );
      await verifyRoomClockUpdates(baseUrl, white, moved.room, category);
      return {
        mode,
        category,
        colorLeft: leftRoom.room.yourColor,
        colorRight: rightRoom.room.yourColor,
        history: moved.room.history.length,
      };
    }

    const black = leftRoom.room.yourColor === "black" ? left : right;
    black.ws.send(JSON.stringify({ type: "move", row: 4, col: 4 }));
    const moved = await waitForMessage(
      black,
      (message) => message.type === "room" && message.room?.moves?.length === 1,
      `${category} first move`,
    );
    await verifyRoomClockUpdates(baseUrl, black, moved.room, category);
    return {
      mode,
      category,
      colorLeft: leftRoom.room.yourColor,
      colorRight: rightRoom.room.yourColor,
      moves: moved.room.moves.length,
    };
  } finally {
    left.ws.close(1000, "test complete");
    right.ws.close(1000, "test complete");
  }
}

async function startTestMatch(left, right, category, mode) {
  await waitForMessage(left, (message) => message.type === "hello", `${category} left hello`);
  await waitForMessage(right, (message) => message.type === "hello", `${category} right hello`);
  if (mode === "ranked") {
    left.ws.send(JSON.stringify({ type: "queue", category, mode }));
    await waitForMessage(left, (message) => message.type === "queue" && message.status === "waiting", `${category} ranked queue`);
    right.ws.send(JSON.stringify({ type: "queue", category, mode }));
  } else {
    left.ws.send(JSON.stringify({ type: "createCasualRoom", category }));
    const waiting = await waitForMessage(
      left,
      (message) => message.type === "casualRoom" && message.status === "waiting",
      `${category} waiting room`,
    );
    right.ws.send(JSON.stringify({ type: "joinCasualRoom", roomId: waiting.roomId }));
  }
  const isNewRoom = (message) => message.type === "room" && message.room?.category === category
    && message.room?.mode === mode && !message.room.result;
  const leftRoom = await waitForMessage(left, isNewRoom, `${category} left room`);
  const rightRoom = await waitForMessage(right, isNewRoom, `${category} right room`);
  return { leftRoom, rightRoom };
}

function assertRoomClock(room, timeoutMs) {
  assert.ok(Number.isFinite(room.serverTime), "room must include the server's current time");
  const remainingMs = Date.parse(room.turnExpiresAt) - room.serverTime;
  assert.ok(remainingMs > 0 && remainingMs <= timeoutMs, `invalid turn time: ${remainingMs}`);
}

async function verifyRoomClockUpdates(baseUrl, client, room, category) {
  assertRoomClock(room, TURN_TIMEOUTS_MS[category]);
  await sleep(110);
  client.ws.send(JSON.stringify({ type: "roomChat", body: "clock regression check" }));
  const update = await waitForMessage(
    client,
    (message) => message.type === "room" && message.room?.chat?.length === 1,
    `${category} chat clock update`,
  );
  assert.equal(update.room.turnExpiresAt, room.turnExpiresAt, "chat must not restart the turn timer");
  assert.ok(update.room.serverTime > room.serverTime, "room updates must include fresh server time");

  await new Promise((resolve) => {
    client.ws.once("close", resolve);
    client.ws.close(1000, "test reconnect");
  });
  const resumed = await openClientSocket(baseUrl, client.session);
  try {
    const restored = await waitForMessage(
      resumed,
      (message) => message.type === "room" && message.room?.id === room.id,
      `${category} reconnect clock`,
    );
    assert.equal(restored.room.turnExpiresAt, room.turnExpiresAt, "reconnect must preserve the turn deadline");
    assert.ok(restored.room.serverTime >= update.room.serverTime);
    assertRoomClock(restored.room, TURN_TIMEOUTS_MS[category]);
  } finally {
    resumed.ws.close(1000, "reconnect complete");
  }
}

function assertRoomCosmetics(leftRoom, rightRoom, left, right) {
  assert.deepEqual(leftRoom.players, rightRoom.players, "both players must receive the same cosmetic snapshot");
  assert.equal(leftRoom.boardSkin, rightRoom.boardSkin, "both players must receive the same board skin");
  assert.ok(leftRoom.boardOwnerColor === "black" || leftRoom.boardOwnerColor === "white");
  assert.equal(leftRoom.boardOwnerColor, rightRoom.boardOwnerColor);
  for (const color of ["black", "white"]) {
    const cosmetics = leftRoom.players[color]?.cosmetics;
    assert.equal(typeof cosmetics?.boardSkin, "string");
    assert.equal(typeof cosmetics?.stoneSkin, "string");
    assert.equal(typeof cosmetics?.pieceSkin, "string");
    assert.equal(typeof cosmetics?.profileFrame, "string");
  }
  const leftPlayer = Object.values(leftRoom.players).find((player) => player?.id === left.user.id);
  const rightPlayer = Object.values(leftRoom.players).find((player) => player?.id === right.user.id);
  assert.deepEqual(leftPlayer?.cosmetics, left.expectedCosmetics);
  assert.deepEqual(rightPlayer?.cosmetics, right.expectedCosmetics);
  assert.notEqual(leftPlayer?.cosmetics.stoneSkin, rightPlayer?.cosmetics.stoneSkin);
  assert.notEqual(leftPlayer?.cosmetics.pieceSkin, rightPlayer?.cosmetics.pieceSkin);
  assert.notEqual(leftPlayer?.cosmetics.profileFrame, rightPlayer?.cosmetics.profileFrame);
  assert.equal(leftRoom.boardSkin, leftRoom.players[leftRoom.boardOwnerColor].cosmetics.boardSkin);
}

async function connectClient(baseUrl, label) {
  const session = await createLoadTestSession(baseUrl, label);
  const expectedCosmetics = label.endsWith("-left")
    ? {
        boardSkin: "board_ebony",
        stoneSkin: "stone_obsidian",
        pieceSkin: "piece_marble",
        profileFrame: "frame_laurel",
        emotePack: "emote_courtesy",
      }
    : {
        boardSkin: "board_marble",
        stoneSkin: "stone_jade",
        pieceSkin: "piece_gilded",
        profileFrame: "frame_midnight",
        emotePack: "emote_courtesy",
      };
  await equipTestCosmetics(baseUrl, session.sessionCookie, expectedCosmetics);
  const client = await openClientSocket(baseUrl, session);
  return { ...client, user: session.user, expectedCosmetics, session };
}

async function openClientSocket(baseUrl, session, retain = () => true, headers = {}) {
  const ws = new WebSocket(baseUrl.replace("http://", "ws://") + "/ws", {
    headers: { ...headers, cookie: session.sessionCookie },
  });
  const messages = [];
  const lifecycle = { closeCode: null, closeReason: null };
  ws.on("close", (code, reason) => { lifecycle.closeCode = code; lifecycle.closeReason = String(reason); });
  ws.on("message", (buffer) => {
    const message = JSON.parse(String(buffer));
    if (retain(message)) messages.push(message);
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("WebSocket open timeout")), 5_000);
    ws.on("open", () => {
      clearTimeout(timer);
      ws.send(JSON.stringify({ type: "hello" }));
      resolve();
    });
    ws.on("error", reject);
  });
  return { ws, messages, lifecycle, session };
}

function existingOAuthSessions() {
  const secret = "isolated-existing-oauth-session-secret-2026";
  const seed = { users: {}, identities: {}, sessions: {} };
  const userAgents = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36",
  ];
  const pairs = ["kakao", "google", "discord"].map((provider, index) => {
    const sessions = ["left", "right"].map((side) => {
      const id = `${provider}-${side}`;
      const token = `existing-${id}-synthetic-session-token-with-thirty-two-characters`;
      const hash = createHmac("sha256", secret).update(token).digest("hex");
      seed.users[id] = { id, nickname: id, status: "active", createdAt: "2026-01-01T00:00:00.000Z" };
      seed.identities[`${provider}:${id}`] = id;
      seed.sessions[hash] = { tokenHash: hash, userId: id, expiresAt: new Date(Date.now() + 120_000).toISOString() };
      return { sessionCookie: `tt_session=${token}`, user: { id } };
    });
    return { provider, userAgent: userAgents[index], left: sessions[0], right: sessions[1] };
  });
  return { seed, secret, pairs };
}

async function expectSocketError(client, message) {
  client.messages.length = 0;
  client.ws.send(JSON.stringify(message));
  const started = Date.now();
  while (Date.now() - started < 5_000) {
    const error = client.messages.find((item) => item.type === "error");
    if (error) {
      client.messages.splice(client.messages.indexOf(error), 1);
      return error;
    }
    await sleep(25);
  }
  assert.fail(`Expected protocol error for ${message?.type ?? "invalid message"}`);
}

async function equipTestCosmetics(baseUrl, sessionCookie, cosmetics) {
  for (const itemId of Object.values(cosmetics).filter((itemId) => itemId !== "emote_courtesy")) {
    await postShopAction(baseUrl, sessionCookie, "/api/shop/purchase", itemId);
    await postShopAction(baseUrl, sessionCookie, "/api/shop/equip", itemId);
  }
}

async function postShopAction(baseUrl, sessionCookie, pathname, itemId) {
  const response = await fetch(new URL(pathname, baseUrl), {
    method: "POST",
    headers: {
      cookie: sessionCookie,
      "content-type": "application/json",
    },
    body: JSON.stringify({ itemId }),
  });
  const payload = await response.json().catch(() => ({}));
  assert.equal(response.status, 200, `${pathname} ${itemId}: ${JSON.stringify(payload)}`);
}

async function createLoadTestSession(baseUrl, label) {
  const nickname = `T${Math.random().toString(36).slice(2, 10)}`;
  const response = await fetch(new URL("/api/dev/load-test/session", baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-load-test-secret": SECRET,
    },
    body: JSON.stringify({
      clientId: label,
      nickname,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  assert.equal(response.status, 201, JSON.stringify(payload));
  return payload;
}

async function waitForMessage(client, predicate, label, timeoutMs = 5_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const error = client.messages.find((message) => message.type === "error");
    assert.equal(error, undefined, `${label}: ${error?.message}`);
    const found = client.messages.find(predicate);
    if (found) {
      return found;
    }
    await sleep(25);
  }
  assert.fail(`Timed out waiting for ${label}`);
}

async function waitForHealth(baseUrl, getLogs) {
  const started = Date.now();
  while (Date.now() - started < 10_000) {
    try {
      const response = await fetch(new URL("/api/health", baseUrl));
      if (response.ok) {
        return;
      }
    } catch {
      await sleep(100);
    }
  }
  assert.fail(`Server did not become healthy.\n${getLogs()}`);
}

function onceExit(child) {
  return new Promise((resolve) => {
    child.once("exit", resolve);
    setTimeout(resolve, 1_000).unref();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
