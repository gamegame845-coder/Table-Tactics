import WebSocket from "ws";

const DEFAULT_BASE_URL = "http://127.0.0.1:8787";
const args = parseArgs(process.argv.slice(2));

const baseUrl = normalizeBaseUrl(args.url ?? process.env.LOAD_TEST_URL ?? DEFAULT_BASE_URL);
const clientsTarget = readPositiveInteger(args.clients ?? process.env.LOAD_TEST_CLIENTS, 100);
const rankedTarget = Math.min(
  clientsTarget,
  readNonNegativeInteger(args.ranked ?? process.env.LOAD_TEST_RANKED_CLIENTS, 0),
);
const chattersTarget = Math.min(
  clientsTarget,
  readNonNegativeInteger(args.chatters ?? process.env.LOAD_TEST_CHATTERS, 0),
);
const durationMs = readPositiveInteger(args.durationMs ?? process.env.LOAD_TEST_DURATION_MS, 30_000);
const connectConcurrency = readPositiveInteger(args.concurrency ?? process.env.LOAD_TEST_CONCURRENCY, 20);
const category = readCategory(args.category ?? process.env.LOAD_TEST_CATEGORY ?? "gomoku");
const secret = args.secret ?? process.env.LOAD_TEST_SECRET ?? process.env.DEV_LOAD_TEST_SECRET ?? "";

if (secret.length < 16) {
  fail(
    "LOAD_TEST_SECRET or DEV_LOAD_TEST_SECRET must be at least 16 characters. " +
      "Start the local server with the same DEV_LOAD_TEST_SECRET value.",
  );
}

const metrics = {
  startedAt: Date.now(),
  sessions: 0,
  connected: 0,
  hello: 0,
  lobby: 0,
  room: 0,
  queueWaiting: 0,
  queueRoom: 0,
  lobbyChat: 0,
  errors: 0,
  closes: 0,
  maxMessageBytes: 0,
};
const sockets = [];
const clients = [];
let stopping = false;

console.log(
  `Table Tactics load test: ${clientsTarget} clients, ${rankedTarget} ranked, ` +
    `${chattersTarget} chatters, ${durationMs}ms, ${baseUrl}`,
);

await createClients();
await connectClients();
startRankedQueue();
const chatTimer = startLobbyChat();

await sleep(durationMs);
stopping = true;
if (chatTimer) {
  clearInterval(chatTimer);
}
for (const socket of sockets) {
  socket.close(1000, "load test complete");
}
await sleep(500);

const elapsedMs = Date.now() - metrics.startedAt;
const summary = {
  ...metrics,
  elapsedMs,
  activeSockets: sockets.filter((socket) => socket.readyState === WebSocket.OPEN).length,
  rankedTarget,
  chattersTarget,
  category,
};
console.log(JSON.stringify(summary, null, 2));

if (metrics.connected < clientsTarget) {
  console.warn(
    `Only ${metrics.connected}/${clientsTarget} sockets connected. ` +
      "For 100 local clients, start the server with MAX_WS_CONNECTIONS_PER_IP=150.",
  );
  process.exitCode = 1;
}

async function createClients() {
  await runPool(
    Array.from({ length: clientsTarget }, (_, index) => index),
    connectConcurrency,
    async (index) => {
      const session = await createLoadTestSession(index);
      metrics.sessions += 1;
      clients[index] = {
        index,
        cookie: session.sessionCookie,
        user: session.user,
        lastRoom: null,
      };
    },
  );
}

async function connectClients() {
  await runPool(clients, connectConcurrency, async (client) => {
    await connectClient(client);
  });
}

async function createLoadTestSession(index) {
  const response = await fetch(new URL("/api/dev/load-test/session", baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-load-test-secret": secret,
    },
    body: JSON.stringify({
      clientId: `lt-${index}`,
      nickname: `LoadTest-${String(index + 1).padStart(3, "0")}`,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.sessionCookie) {
    throw new Error(`Failed to create session ${index}: ${response.status} ${JSON.stringify(payload)}`);
  }
  return payload;
}

async function connectClient(client) {
  const ws = new WebSocket(getWsUrl(baseUrl), {
    headers: {
      cookie: client.cookie,
    },
  });
  client.ws = ws;
  sockets.push(ws);

  await new Promise((resolve) => {
    const timeout = setTimeout(resolve, 8_000);
    ws.on("open", () => {
      metrics.connected += 1;
      ws.send(JSON.stringify({ type: "hello" }));
      clearTimeout(timeout);
      resolve();
    });
    ws.on("error", () => {
      metrics.errors += 1;
      clearTimeout(timeout);
      resolve();
    });
    ws.on("close", () => {
      if (!stopping) {
        metrics.closes += 1;
      }
    });
    ws.on("message", (buffer) => {
      metrics.maxMessageBytes = Math.max(metrics.maxMessageBytes, buffer.length);
      handleServerMessage(client, ws, buffer);
    });
  });
}

function handleServerMessage(client, ws, buffer) {
  let message;
  try {
    message = JSON.parse(String(buffer));
  } catch {
    metrics.errors += 1;
    return;
  }

  if (message.type === "hello") {
    metrics.hello += 1;
    return;
  }
  if (message.type === "lobby") {
    metrics.lobby += 1;
    return;
  }
  if (message.type === "lobbyChat") {
    metrics.lobbyChat += 1;
    return;
  }
  if (message.type === "queue") {
    if (message.status === "waiting") {
      metrics.queueWaiting += 1;
    }
    if (message.status === "room") {
      metrics.queueRoom += 1;
    }
    return;
  }
  if (message.type === "room") {
    metrics.room += 1;
    client.lastRoom = message.room ?? null;
    return;
  }
  if (message.type === "error") {
    metrics.errors += 1;
  }
}

function startRankedQueue() {
  for (const client of clients.slice(0, rankedTarget)) {
    if (client.ws?.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ type: "queue", category, mode: "ranked" }));
    }
  }
}

function startLobbyChat() {
  if (chattersTarget <= 0) {
    return null;
  }
  let messageIndex = 0;
  return setInterval(() => {
    for (const client of clients.slice(0, chattersTarget)) {
      if (client.ws?.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify({ type: "lobbyChat", body: `load-test ${client.index}-${messageIndex}` }));
      }
    }
    messageIndex += 1;
  }, 3_000);
}

async function runPool(items, concurrency, worker) {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const item = items[nextIndex];
      nextIndex += 1;
      await worker(item);
    }
  });
  await Promise.all(workers);
}

function getWsUrl(url) {
  const parsed = new URL(url);
  parsed.protocol = parsed.protocol === "https:" ? "wss:" : "ws:";
  parsed.pathname = "/ws";
  parsed.search = "";
  return parsed.toString();
}

function normalizeBaseUrl(value) {
  const parsed = new URL(value);
  parsed.pathname = "";
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

function parseArgs(rawArgs) {
  const parsed = {};
  for (const rawArg of rawArgs) {
    const match = rawArg.match(/^--([^=]+)=(.*)$/);
    if (match) {
      parsed[toCamelCase(match[1])] = match[2];
    }
  }
  return parsed;
}

function toCamelCase(value) {
  return value.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}

function readPositiveInteger(value, fallback) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function readNonNegativeInteger(value, fallback) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
}

function readCategory(value) {
  return ["gomoku", "chess", "baduk", "go"].includes(value) ? value : "gomoku";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
