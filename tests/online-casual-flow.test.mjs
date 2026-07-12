import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import WebSocket from "ws";

const SECRET = "test-load-secret-2026";

test("online rooms accept the first legal move for every game category and match mode", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-online-"));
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
      HOST: "127.0.0.1",
      NODE_ENV: "test",
      PORT: String(port),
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

    const results = [];
    for (const mode of ["casual", "ranked"]) {
      for (const category of ["gomoku", "baduk", "chess"]) {
        results.push(await playFirstOnlineMove(baseUrl, category, mode));
      }
    }

    assert.deepEqual(
      results.map((result) => `${result.mode}:${result.category}`),
      [
        "casual:gomoku",
        "casual:baduk",
        "casual:chess",
        "ranked:gomoku",
        "ranked:baduk",
        "ranked:chess",
      ],
    );
    for (const mode of ["casual", "ranked"]) {
      assert.equal(results.find((result) => result.mode === mode && result.category === "gomoku").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "baduk").moves, 1);
      assert.equal(results.find((result) => result.mode === mode && result.category === "chess").history, 1);
    }
  } finally {
    server.kill("SIGTERM");
    await onceExit(server);
    await rm(root, { recursive: true, force: true });
  }
});

async function playFirstOnlineMove(baseUrl, category, mode) {
  const stamp = `${mode}-${category}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const left = await connectClient(baseUrl, `${stamp}-left`);
  const right = await connectClient(baseUrl, `${stamp}-right`);

  try {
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

    const leftRoom = await waitForMessage(
      left,
      (message) =>
        message.type === "room" &&
        message.room?.category === category &&
        message.room?.mode === mode &&
        !message.room.result,
      `${category} left room`,
    );
    const rightRoom = await waitForMessage(
      right,
      (message) =>
        message.type === "room" &&
        message.room?.category === category &&
        message.room?.mode === mode &&
        !message.room.result,
      `${category} right room`,
    );
    assertRoomCosmetics(leftRoom.room, rightRoom.room, left, right);

    if (category === "chess") {
      const white = leftRoom.room.yourColor === "white" ? left : right;
      white.ws.send(JSON.stringify({ type: "move", from: "e2", to: "e4" }));
      const moved = await waitForMessage(
        white,
        (message) => message.type === "room" && message.room?.history?.length === 1,
        "chess first move",
      );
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
  const ws = new WebSocket(baseUrl.replace("http://", "ws://") + "/ws", {
    headers: { cookie: session.sessionCookie },
  });
  const messages = [];
  ws.on("message", (buffer) => {
    messages.push(JSON.parse(String(buffer)));
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`WebSocket open timeout: ${label}`)), 5_000);
    ws.on("open", () => {
      clearTimeout(timer);
      ws.send(JSON.stringify({ type: "hello" }));
      resolve();
    });
    ws.on("error", reject);
  });
  return { ws, messages, user: session.user, expectedCosmetics };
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

async function waitForMessage(client, predicate, label) {
  const started = Date.now();
  while (Date.now() - started < 5_000) {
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
