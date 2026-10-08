import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { request } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import WebSocket from "ws";

const SECRET = "test-load-secret-2026";
const TURN_TIMEOUTS_MS = { gomoku: 30_000, baduk: 40_000, chess: 50_000 };

test("online rooms accept the first legal move for every game category and match mode", async () => {
  await withOnlineServer(async (baseUrl) => {
    const results = [];
    for (const mode of ["casual", "ranked"]) {
      for (const category of ["gomoku", "baduk", "chess"]) {
        results.push(await playFirstOnlineMove(baseUrl, category, mode));
      }
    }

    assert.deepEqual(
      results.map((result) => `${result.mode}:${result.category}`),
      ["casual:gomoku", "casual:baduk", "casual:chess", "ranked:gomoku", "ranked:baduk", "ranked:chess"],
    );
    for (const mode of ["casual", "ranked"]) {
      assert.equal(results.find((result) => result.mode === mode && result.category === "gomoku").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "baduk").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "chess").history, 1);
    }
  });
});

test("server turn deadlines cause timeout losses in every game category and match mode", async () => {
  const timeouts = { gomoku: 750, baduk: 900, chess: 1050 };
  await withOnlineServer(async (baseUrl) => {
    for (const mode of ["casual", "ranked"]) {
      for (const category of ["gomoku", "baduk", "chess"]) {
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
    CHESS_TURN_TIMEOUT_MS: String(timeouts.chess),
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
      for (const category of ["gomoku", "baduk", "chess"]) {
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
      GOMOKU_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.gomoku),
      BADUK_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.baduk),
      CHESS_TURN_TIMEOUT_MS: String(TURN_TIMEOUTS_MS.chess),
      HOST: "127.0.0.1",
      NODE_ENV: "test",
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

    await run(baseUrl);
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

async function openClientSocket(baseUrl, session) {
  const ws = new WebSocket(baseUrl.replace("http://", "ws://") + "/ws", {
    headers: { cookie: session.sessionCookie },
  });
  const messages = [];
  ws.on("message", (buffer) => {
    messages.push(JSON.parse(String(buffer)));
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
  return { ws, messages };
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
  assert.fail(`Expected protocol error for ${message.type}`);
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
