import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { WebSocketServer, WebSocket } from "ws";
import { createStore } from "./store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
loadLocalEnv(path.join(rootDir, ".env"));
const distDir = path.join(rootDir, "dist");
const dataDir = path.join(__dirname, "data");
const rankingPath = path.join(dataDir, "rankings.json");
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "0.0.0.0";
const appBaseUrl = (process.env.APP_BASE_URL ?? `http://127.0.0.1:${port}`).replace(/\/$/, "");
const sessionSecret = process.env.SESSION_SECRET ?? "local-dev-session-secret";
const sessionCookieName = "tt_session";
const oauthStateCookieName = "tt_oauth_state";
const sessionMaxAgeSeconds = 30 * 24 * 60 * 60;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const turnTimeoutMs = Number(process.env.TURN_TIMEOUT_MS ?? 25_000);
const chessTurnTimeoutMs = Number(process.env.CHESS_TURN_TIMEOUT_MS ?? 45_000);
const reconnectGraceMs = Number(process.env.RECONNECT_GRACE_MS ?? 15_000);
const devLoadTestSecret = process.env.DEV_LOAD_TEST_SECRET ?? "";
const CHAT_HISTORY_LIMIT = 80;
const CHAT_BODY_LIMIT = 300;
const PROFILE_SEARCH_LIMIT = 12;
const MAX_WS_CONNECTIONS_PER_IP = Number(process.env.MAX_WS_CONNECTIONS_PER_IP ?? 24);
const MAX_WS_CONNECTIONS_PER_USER = Number(process.env.MAX_WS_CONNECTIONS_PER_USER ?? 4);
const MAX_WS_BUFFERED_AMOUNT = Number(process.env.MAX_WS_BUFFERED_AMOUNT ?? 2_000_000);
const RUNTIME_CLEANUP_INTERVAL_MS = Number(process.env.RUNTIME_CLEANUP_INTERVAL_MS ?? 60_000);
const HTTP_RATE_WINDOW_MS = Number(process.env.HTTP_RATE_WINDOW_MS ?? 60_000);
const HTTP_RATE_BUCKET_PRUNE_LIMIT = Number(process.env.HTTP_RATE_BUCKET_PRUNE_LIMIT ?? 5000);
const SHUTDOWN_GRACE_MS = Number(process.env.SHUTDOWN_GRACE_MS ?? 10_000);
const HTTP_REQUEST_TIMEOUT_MS = Number(process.env.HTTP_REQUEST_TIMEOUT_MS ?? 30_000);
const HTTP_HEADERS_TIMEOUT_MS = Number(process.env.HTTP_HEADERS_TIMEOUT_MS ?? 35_000);
const HTTP_KEEP_ALIVE_TIMEOUT_MS = Number(process.env.HTTP_KEEP_ALIVE_TIMEOUT_MS ?? 10_000);
const appOrigin = new URL(appBaseUrl).origin;
const allowedOrigins = new Set(
  [appOrigin, ...(process.env.ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean)],
);
const isProductionRuntime =
  process.env.NODE_ENV === "production" ||
  Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_NAME);

const oauthProviders = {
  kakao: {
    id: "kakao",
    label: "Kakao",
    enabled: readBooleanEnv("KAKAO_AUTH_ENABLED", true),
    clientId: process.env.KAKAO_CLIENT_ID ?? process.env.KAKAO_REST_API_KEY ?? "",
    clientSecret: process.env.KAKAO_CLIENT_SECRET ?? "",
    redirectUri: process.env.KAKAO_REDIRECT_URI ?? `${appBaseUrl}/auth/kakao/callback`,
    authorizeUrl: "https://kauth.kakao.com/oauth/authorize",
    tokenUrl: "https://kauth.kakao.com/oauth/token",
    userUrl: "https://kapi.kakao.com/v2/user/me",
    scope: "",
    requiresSecret: false,
  },
  discord: {
    id: "discord",
    label: "Discord",
    enabled: readBooleanEnv("DISCORD_AUTH_ENABLED", true),
    clientId: process.env.DISCORD_CLIENT_ID ?? "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET ?? "",
    redirectUri: process.env.DISCORD_REDIRECT_URI ?? `${appBaseUrl}/auth/discord/callback`,
    authorizeUrl: "https://discord.com/oauth2/authorize",
    tokenUrl: "https://discord.com/api/oauth2/token",
    userUrl: "https://discord.com/api/users/@me",
    scope: "identify",
    requiresSecret: true,
  },
  google: {
    id: "google",
    label: "Google",
    enabled: readBooleanEnv("GOOGLE_AUTH_ENABLED", false),
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    redirectUri: process.env.GOOGLE_REDIRECT_URI ?? `${appBaseUrl}/auth/google/callback`,
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    userUrl: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid profile",
    requiresSecret: true,
  },
};

const GAME_CATEGORIES = ["gomoku", "chess", "baduk"];
const BOARD_SIZE = 15;
const BADUK_BOARD_SIZE = 9;
const BADUK_KOMI = 5.5;
const GRANDMASTER_LIMIT = 8;
const CHALLENGER_LIMIT = 3;
const PRO_LIMIT = 1;
const POINT_LABEL = "LP";
const RANK_WIN_LP = 17;
const RANK_DRAW_LP = 6;
const RANK_LOSS_LP = -24;
const WIN_STREAK_BONUS_STEP = 3;
const WIN_STREAK_BONUS_CAP = 12;
const LOSS_STREAK_COMEBACK_THRESHOLD = 4;
const LOSS_STREAK_COMEBACK_BASE = 3;
const LOSS_STREAK_COMEBACK_STEP = 2;
const LOSS_STREAK_COMEBACK_CAP = 10;
const RANKED_BASE_TIER_GAP = 2;
const RANKED_STREAK_TIER_GAP = 3;
const RANKED_STREAK_WIDE_MATCH_THRESHOLD = 5;
const RANKED_MATCH_INITIAL_LP_GAP = 240;
const RANKED_MATCH_LP_GAP_STEP = 70;
const RANKED_MATCH_MAX_LP_GAP = 450;
const RANKED_MATCH_WIDEN_INTERVAL_MS = 30_000;
const RANKED_MATCH_LONG_WAIT_MS = 90_000;
const RANKED_MATCH_PLACEMENT_PENALTY = 45;
const PLACEMENT_MATCHES = 6;
const PLACEMENT_MAX_LP = 499;
const PLACEMENT_PREVIOUS_SEASON_FACTOR = 0.55;
const PLACEMENT_MATCH_BACKTRACK_GAP = 2;
const PLACEMENT_LOW_POOL_EXTRA_GAP = 2;
const PLACEMENT_OPPONENT_SCORE_MATCH_STEP = 36;
const PLACEMENT_STREAK_MATCH_THRESHOLD = 5;
const PLACEMENT_STREAK_MATCH_BONUS = 1;
const PLACEMENT_OPPONENT_TIER_BONUS_STEP = 12;
const PLACEMENT_OPPONENT_TIER_BONUS_PER_MATCH_CAP = 48;
const PLACEMENT_OPPONENT_SCORE_CAP = 120;
const PLACEMENT_HIGH_PREVIOUS_TIER_NAME = "Diamond";
const PLACEMENT_HIGH_PREVIOUS_TIER_GAP = 2;
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];
const ORTHOGONAL_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const TIERS = [
  { name: "Bronze", min: 0, accent: "#b87443" },
  { name: "Silver", min: 100, accent: "#b8c1c8" },
  { name: "Gold", min: 200, accent: "#e2b85d" },
  { name: "Platinum", min: 300, accent: "#78d5c3" },
  { name: "Emerald", min: 400, accent: "#2fc77a" },
  { name: "Diamond", min: 500, accent: "#67b7ff" },
  { name: "Master", min: 600, accent: "#c77dff" },
  { name: "Grandmaster", min: 700, accent: "#ff6b6b" },
  { name: "Challenger", min: 800, accent: "#f8f1b8" },
  { name: "Pro", min: 900, accent: "#9fdcff" },
];

const UNRANKED_TIER = { name: "Unranked", min: 0, accent: "#9b9286" };
const RANK_SYSTEM_TIERS = [UNRANKED_TIER, ...TIERS];

const SHOP_ITEMS = [
  {
    id: "board_royal",
    type: "cosmetic",
    slot: "boardSkin",
    category: "board",
    name: "Royal Walnut",
    description: "기본 원목 보드",
    price: { coins: 0, credits: 0 },
    defaultOwned: true,
  },
  {
    id: "board_ebony",
    type: "cosmetic",
    slot: "boardSkin",
    category: "board",
    name: "Ebony Court",
    description: "짙은 흑단 보드",
    price: { coins: 260, credits: 0 },
  },
  {
    id: "board_marble",
    type: "cosmetic",
    slot: "boardSkin",
    category: "board",
    name: "Ivory Marble",
    description: "차분한 대리석 보드",
    price: { coins: 320, credits: 0 },
  },
  {
    id: "board_archive",
    type: "cosmetic",
    slot: "boardSkin",
    category: "board",
    name: "Archive Oak",
    description: "오래된 서재의 참나무 보드",
    price: { coins: 380, credits: 0 },
  },
  {
    id: "stone_classic",
    type: "cosmetic",
    slot: "stoneSkin",
    category: "stone",
    name: "Classic Stones",
    description: "기본 오목/바둑 돌",
    price: { coins: 0, credits: 0 },
    defaultOwned: true,
  },
  {
    id: "stone_obsidian",
    type: "cosmetic",
    slot: "stoneSkin",
    category: "stone",
    name: "Obsidian & Pearl",
    description: "흑요석과 진주 질감",
    price: { coins: 240, credits: 0 },
  },
  {
    id: "stone_jade",
    type: "cosmetic",
    slot: "stoneSkin",
    category: "stone",
    name: "Jade Seal",
    description: "옥빛 포인트의 돌",
    price: { coins: 300, credits: 0 },
  },
  {
    id: "piece_classic",
    type: "cosmetic",
    slot: "pieceSkin",
    category: "piece",
    name: "Classic Pieces",
    description: "기본 체스 말",
    price: { coins: 0, credits: 0 },
    defaultOwned: true,
  },
  {
    id: "piece_marble",
    type: "cosmetic",
    slot: "pieceSkin",
    category: "piece",
    name: "Marble Pieces",
    description: "석재 질감 체스 말",
    price: { coins: 260, credits: 0 },
  },
  {
    id: "piece_gilded",
    type: "cosmetic",
    slot: "pieceSkin",
    category: "piece",
    name: "Gilded Pieces",
    description: "금장 포인트 체스 말",
    price: { coins: 360, credits: 0 },
  },
  {
    id: "frame_none",
    type: "cosmetic",
    slot: "profileFrame",
    category: "profile",
    name: "Clean Frame",
    description: "기본 프로필 프레임",
    price: { coins: 0, credits: 0 },
    defaultOwned: true,
  },
  {
    id: "frame_laurel",
    type: "cosmetic",
    slot: "profileFrame",
    category: "profile",
    name: "Laurel Frame",
    description: "월계 장식 프로필 프레임",
    price: { coins: 300, credits: 0 },
  },
  {
    id: "frame_midnight",
    type: "cosmetic",
    slot: "profileFrame",
    category: "profile",
    name: "Midnight Frame",
    description: "어두운 금속 프레임",
    price: { coins: 340, credits: 0 },
  },
  {
    id: "frame_royal",
    type: "cosmetic",
    slot: "profileFrame",
    category: "profile",
    name: "Royal Frame",
    description: "왕실 문장 느낌의 프레임",
    price: { coins: 440, credits: 0 },
  },
  {
    id: "emote_courtesy",
    type: "cosmetic",
    slot: "emotePack",
    category: "emote",
    name: "Courtesy Phrases",
    description: "기본 예의 문구",
    price: { coins: 0, credits: 0 },
    defaultOwned: true,
  },
  {
    id: "emote_focus",
    type: "cosmetic",
    slot: "emotePack",
    category: "emote",
    name: "Focus Phrases",
    description: "집중감 있는 대국 문구",
    price: { coins: 180, credits: 0 },
  },
  {
    id: "emote_victory",
    type: "cosmetic",
    slot: "emotePack",
    category: "emote",
    name: "Victory Phrases",
    description: "승부 후 인사 문구",
    price: { coins: 220, credits: 0 },
  },
  {
    id: "record_reset",
    type: "consumable",
    category: "utility",
    name: "전적 정리권",
    description: "표시 전적만 새로 시작합니다. LP, 티어, 순위, 대국 기록은 유지됩니다.",
    price: { coins: 420, credits: 0 },
  },
];
const SHOP_ITEM_BY_ID = new Map(SHOP_ITEMS.map((item) => [item.id, item]));
const DEFAULT_SHOP_ITEM_IDS = new Set(SHOP_ITEMS.filter((item) => item.defaultOwned).map((item) => item.id));
const EMOTE_PACKS = {
  emote_courtesy: ["좋은 대국 부탁드립니다.", "감사합니다.", "수고하셨습니다."],
  emote_focus: ["집중해서 가겠습니다.", "좋은 수네요.", "조금 생각하겠습니다."],
  emote_victory: ["멋진 승부였습니다.", "다음 판도 부탁드립니다.", "끝까지 감사합니다."],
};
const MATCH_COIN_REWARDS = {
  casual: { win: 12, draw: 8, loss: 5 },
  ranked: { win: 18, draw: 10, loss: 6 },
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

assertRuntimeConfig();
const store = await createStore({ dataDir, rankingPath });
const data = store.data;
const leaderboardCache = new Map();
const EMPTY_ONLINE_USER_IDS = new Set();
let leaderboardCacheVersion = 0;
let lobbyBroadcastScheduled = false;

function invalidateRankingCache(category = null) {
  leaderboardCacheVersion += 1;
  if (category) {
    leaderboardCache.delete(category);
    return;
  }
  leaderboardCache.clear();
}

function loadLocalEnv(filePath) {
  if (!existsSync(filePath)) {
    return;
  }

  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    process.env[key] ??= value.replace(/^["']|["']$/g, "");
  }
}

function readBooleanEnv(key, defaultValue) {
  const value = process.env[key];
  if (value == null || value === "") {
    return defaultValue;
  }
  return !["0", "false", "no", "off"].includes(value.trim().toLowerCase());
}

function assertRuntimeConfig() {
  if (!isProductionRuntime) {
    return;
  }
  if (!appBaseUrl.startsWith("https://")) {
    throw new Error("APP_BASE_URL must use https:// in production.");
  }
  if (
    !process.env.SESSION_SECRET ||
    sessionSecret === "local-dev-session-secret" ||
    sessionSecret.length < 32
  ) {
    throw new Error("SESSION_SECRET must be set to a strong value in production.");
  }
}

const clients = new Map();
const queues = new Map();
const rooms = new Map();
const casualRooms = new Map();
const httpRateBuckets = new Map();

const server = createServer(async (req, res) => {
  applySecurityHeaders(res);
  try {
    await handleHttpRequest(req, res);
  } catch (error) {
    sendJsonResponse(res, error.status ?? 500, {
      ok: false,
      message: error.message || "서버 오류가 발생했습니다.",
      nextNicknameChangeAt: error.nextNicknameChangeAt,
    });
  }
});
server.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;
server.headersTimeout = Math.min(HTTP_HEADERS_TIMEOUT_MS, HTTP_REQUEST_TIMEOUT_MS);
server.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;
server.on("clientError", (_error, socket) => {
  if (socket.writable) {
    socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
  }
});

async function handleHttpRequest(req, res) {
  const url = new URL(req.url ?? "/", appBaseUrl);
  enforceHttpRateLimit(req, url);
  assertTrustedOrigin(req);

  if (url.pathname === "/api/health") {
    const health = getOperationalHealth();
    sendJsonResponse(res, 200, {
      ok: true,
      online: health.online,
      socketConnections: health.socketConnections,
      rooms: health.rooms,
      casualRooms: health.casualRooms,
      queues: health.queues,
      rankedActivity: health.rankedActivity,
      uptimeSeconds: health.uptimeSeconds,
      memoryMb: health.memoryMb,
      storage: store.mode,
      databaseError: store.databaseError ? (isProductionRuntime ? true : store.databaseError) : null,
      authConfigured: getAuthProviderStatus().some((provider) => provider.configured),
      authProviders: getAuthProviderStatus(),
    });
    return;
  }

  if (url.pathname === "/api/dev/load-test/session" && req.method === "POST") {
    await createDevLoadTestSession(req, res);
    return;
  }

  const oauthRoute = matchOAuthRoute(url.pathname);
  if (oauthRoute?.action === "start") {
    await startOAuthLogin(oauthRoute.providerId, res);
    return;
  }

  if (oauthRoute?.action === "callback") {
    await finishOAuthLogin(oauthRoute.providerId, req, res, url);
    return;
  }

  if (url.pathname === "/auth/logout" && req.method === "POST") {
    await logout(req, res);
    return;
  }

  if (url.pathname === "/api/me") {
    const user = getRequestUser(req);
    const shop = user ? await getShopState(user.id) : null;
    sendJsonResponse(res, 200, {
      authenticated: Boolean(user),
      user: user ? serializeUser(user) : null,
      rankings: user ? getRankingsFor(user.id) : null,
      friendRequests: user ? getFriendRequestProfiles(user.id) : [],
      authProviders: getAuthProviderStatus(),
      shop,
    });
    return;
  }

  if (url.pathname === "/api/profiles/search" && req.method === "GET") {
    const user = requireRequestUser(req);
    const query = url.searchParams.get("q") ?? "";
    sendJsonResponse(res, 200, {
      ok: true,
      profiles: searchProfiles(query, user.id),
    });
    return;
  }

  if (url.pathname.startsWith("/api/profiles/") && req.method === "GET") {
    const user = requireRequestUser(req);
    const profileId = coerceUserId(safeDecodeURIComponent(url.pathname.replace("/api/profiles/", "")));
    const profile = getPublicProfile(profileId, user.id);
    sendJsonResponse(res, 200, { ok: true, profile });
    return;
  }

  if (url.pathname === "/api/profile/nickname" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const updated = await store.updateNickname(user.id, body.nickname);
    invalidateRankingCache();
    broadcastLobby();
    sendJsonResponse(res, 200, {
      ok: true,
      user: serializeUser(updated),
      rankings: getRankingsFor(updated.id),
    });
    return;
  }

  if (url.pathname === "/api/account" && req.method === "DELETE") {
    const user = requireRequestUser(req);
    if (isUserInActiveRoom(user.id)) {
      throw Object.assign(new Error("대국 중에는 탈퇴할 수 없습니다. 대국 종료 후 다시 시도하세요."), { status: 409 });
    }
    removeUserFromWaitingStates(user.id);
    await store.deleteUserAccount(user.id);
    invalidateRankingCache();
    clearCookie(res, sessionCookieName);
    closeUserSockets(user.id);
    broadcastLobby();
    sendJsonResponse(res, 200, { ok: true });
    return;
  }

  if (url.pathname === "/api/shop" && req.method === "GET") {
    const user = requireRequestUser(req);
    sendJsonResponse(res, 200, {
      ok: true,
      shop: await getShopState(user.id),
    });
    return;
  }

  if (url.pathname === "/api/shop/purchase" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const item = getShopItem(body.itemId);
    if (item.defaultOwned) {
      sendJsonResponse(res, 200, {
        ok: true,
        shop: await getShopState(user.id),
        message: "이미 기본 보유 중입니다.",
      });
      return;
    }
    const current = store.getEconomyState(user.id);
    if (item.type === "cosmetic" && (current.inventory[item.id] > 0 || DEFAULT_SHOP_ITEM_IDS.has(item.id))) {
      sendJsonResponse(res, 200, {
        ok: true,
        shop: await getShopState(user.id),
        message: "이미 보유 중입니다.",
      });
      return;
    }
    await store.purchaseInventoryItem(user.id, {
      itemId: item.id,
      coins: item.price.coins,
      credits: item.price.credits,
      quantity: 1,
    });
    broadcastLobby();
    sendJsonResponse(res, 200, {
      ok: true,
      shop: await getShopState(user.id),
    });
    return;
  }

  if (url.pathname === "/api/shop/equip" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const item = getShopItem(body.itemId);
    if (item.type !== "cosmetic" || !item.slot) {
      throw Object.assign(new Error("장착할 수 없는 아이템입니다."), { status: 400 });
    }
    const economy = store.getEconomyState(user.id);
    if (!DEFAULT_SHOP_ITEM_IDS.has(item.id) && !(economy.inventory[item.id] > 0)) {
      throw Object.assign(new Error("보유하지 않은 아이템입니다."), { status: 403 });
    }
    await store.equipCosmetic(user.id, item.slot, item.id);
    broadcastLobby();
    sendJsonResponse(res, 200, {
      ok: true,
      shop: await getShopState(user.id),
    });
    return;
  }

  if (url.pathname === "/api/shop/use" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const item = getShopItem(body.itemId);
    if (item.type !== "consumable" || item.id !== "record_reset") {
      throw Object.assign(new Error("사용할 수 없는 아이템입니다."), { status: 400 });
    }
    await store.consumeInventoryItem(user.id, item.id);
    await store.resetDisplayedRecords(user.id);
    invalidateRankingCache();
    broadcastLobby();
    sendJsonResponse(res, 200, {
      ok: true,
      shop: await getShopState(user.id),
      profile: getPublicProfile(user.id, user.id),
    });
    return;
  }

  if (url.pathname === "/api/reports" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const reportedUserId = coerceUserId(body.reportedUserId);
    if (!reportedUserId || !data.users[reportedUserId]) {
      throw Object.assign(new Error("신고할 사용자를 찾을 수 없습니다."), { status: 404 });
    }
    const report = await store.createReport({
      reporterUserId: user.id,
      reportedUserId,
      matchId: typeof body.matchId === "string" ? body.matchId : null,
      reason: body.reason,
      detail: body.detail,
    });
    sendJsonResponse(res, 201, { ok: true, report });
    return;
  }

  if (url.pathname === "/api/blocks" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const blockedUserId = coerceUserId(body.blockedUserId);
    if (!blockedUserId || !data.users[blockedUserId]) {
      throw Object.assign(new Error("차단할 사용자를 찾을 수 없습니다."), { status: 404 });
    }
    const block = await store.createBlock(user.id, blockedUserId);
    removeBlockedQueuePairs(user.id, block.blockedUserId);
    sendJsonResponse(res, 201, { ok: true, block });
    return;
  }

  if (url.pathname.startsWith("/api/blocks/") && req.method === "DELETE") {
    const user = requireRequestUser(req);
    const blockedUserId = coerceUserId(safeDecodeURIComponent(url.pathname.replace("/api/blocks/", "")));
    if (!blockedUserId || !data.users[blockedUserId]) {
      throw Object.assign(new Error("차단 해제할 사용자를 찾을 수 없습니다."), { status: 404 });
    }
    await store.deleteBlock(user.id, blockedUserId);
    broadcastLobby();
    sendJsonResponse(res, 200, { ok: true });
    return;
  }

  if (url.pathname === "/api/friends" && req.method === "GET") {
    const user = requireRequestUser(req);
    sendJsonResponse(res, 200, {
      ok: true,
      friends: getFriendProfiles(user.id),
    });
    return;
  }

  if (url.pathname === "/api/friends" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const friendUserId = coerceUserId(body.friendUserId ?? body.userId);
    if (!friendUserId || !data.users[friendUserId]) {
      throw Object.assign(new Error("친구 요청을 보낼 사용자를 찾을 수 없습니다."), { status: 404 });
    }
    const friendship = await store.requestFriend(user.id, friendUserId);
    notifyFriendshipChanged(friendship);
    sendJsonResponse(res, friendship.status === "accepted" ? 200 : 201, {
      ok: true,
      friendship,
      relationship: buildRelationship(user.id, friendUserId),
    });
    return;
  }

  if (url.pathname.startsWith("/api/friends/") && req.method === "DELETE") {
    const user = requireRequestUser(req);
    const friendUserId = coerceUserId(safeDecodeURIComponent(url.pathname.replace("/api/friends/", "")));
    if (!friendUserId || !data.users[friendUserId]) {
      throw Object.assign(new Error("삭제할 친구를 찾을 수 없습니다."), { status: 404 });
    }
    await store.deleteFriendship(user.id, friendUserId);
    notifyFriendshipRemoved(user.id, friendUserId);
    sendJsonResponse(res, 200, {
      ok: true,
      relationship: buildRelationship(user.id, friendUserId),
    });
    return;
  }

  if (url.pathname === "/api/friends/requests" && req.method === "GET") {
    const user = requireRequestUser(req);
    sendJsonResponse(res, 200, {
      ok: true,
      requests: getFriendRequestProfiles(user.id),
    });
    return;
  }

  if (url.pathname === "/api/messages" && req.method === "GET") {
    const user = requireRequestUser(req);
    sendJsonResponse(res, 200, {
      ok: true,
      messages: store.getDirectMessagesForUser(user.id).map(serializeDirectMessage),
    });
    return;
  }

  if (url.pathname === "/api/messages" && req.method === "POST") {
    const user = requireRequestUser(req);
    const body = await readJsonBody(req);
    const receiverUserId = coerceUserId(body.receiverUserId ?? body.userId);
    if (!receiverUserId || !data.users[receiverUserId]) {
      throw Object.assign(new Error("쪽지를 보낼 사용자를 찾을 수 없습니다."), { status: 404 });
    }
    const message = await store.createDirectMessage({
      senderUserId: user.id,
      receiverUserId,
      body: body.body,
    });
    notifyDirectMessage(message);
    sendJsonResponse(res, 201, {
      ok: true,
      message: serializeDirectMessage(message),
    });
    return;
  }

  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    sendJsonResponse(res, 404, { ok: false, message: "Not found." });
    return;
  }

  await serveStatic(req, res, url);
}

async function serveStatic(_req, res, url) {
  const finalPath = resolveStaticPath(url);
  if (!finalPath) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found.");
    return;
  }

  try {
    const body = await readFile(finalPath);
    const ext = path.extname(finalPath);
    res.writeHead(200, {
      "content-type": mimeTypes[ext] ?? "application/octet-stream",
      "cache-control": getStaticCacheControl(finalPath, ext),
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Build output not found. Run npm run build first.");
  }
}

function getStaticCacheControl(filePath, ext) {
  const normalized = filePath.split(path.sep).join("/");
  if (ext === ".html") {
    return "no-store";
  }
  if (normalized.includes("/assets/")) {
    return "public, max-age=31536000, immutable";
  }
  if (ext === ".xml" || ext === ".txt") {
    return "public, max-age=300";
  }
  return "public, max-age=86400";
}

function resolveStaticPath(url) {
  let requestedPath;
  try {
    requestedPath = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }

  const relativePath = requestedPath === "/" ? "index.html" : requestedPath.replace(/^[/\\]+/, "");
  const candidate = path.resolve(distDir, relativePath);
  const root = path.resolve(distDir);
  const insideDist = candidate === root || candidate.startsWith(`${root}${path.sep}`);
  if (!insideDist) {
    return path.join(distDir, "index.html");
  }

  if (existsSync(candidate)) {
    return candidate;
  }

  return path.extname(candidate) ? null : path.join(distDir, "index.html");
}

function applySecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "img-src 'self' data: blob:",
      "font-src 'self' https://fonts.gstatic.com data:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "script-src 'self'",
      "connect-src 'self' ws: wss:",
      "form-action 'self' https://kauth.kakao.com https://discord.com https://accounts.google.com",
    ].join("; "),
  );
  if (appBaseUrl.startsWith("https://")) {
    res.setHeader("Strict-Transport-Security", "max-age=15552000");
  }
}

function assertTrustedOrigin(req) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method ?? "GET")) {
    return;
  }

  const requestOrigin = getTrustedRequestOrigin(req);
  if (requestOrigin && isAllowedOrigin(requestOrigin)) {
    return;
  }
  if (!requestOrigin && !isProductionRuntime) {
    return;
  }

  throw Object.assign(new Error("허용되지 않은 요청 출처입니다."), { status: 403 });
}

function getTrustedRequestOrigin(req) {
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.trim()) {
    return origin;
  }
  const referer = req.headers.referer;
  if (typeof referer !== "string" || !referer.trim()) {
    return null;
  }
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin) {
  if (!origin) {
    return !isProductionRuntime;
  }

  try {
    const parsed = new URL(origin);
    const normalized = parsed.origin;
    if (allowedOrigins.has(normalized)) {
      return true;
    }

    return !isProductionRuntime && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized);
  } catch {
    return false;
  }
}

function enforceHttpRateLimit(req, url) {
  const limit =
    url.pathname === "/api/dev/load-test/session" && isDevLoadTestAuthEnabled()
      ? 2_000
      : url.pathname.startsWith("/auth/")
        ? 30
        : req.method === "GET"
          ? 240
          : 80;
  const now = Date.now();
  const key = `${getClientIp(req)}:${url.pathname}`;
  const bucket = (httpRateBuckets.get(key) ?? []).filter((timestamp) => now - timestamp < HTTP_RATE_WINDOW_MS);
  bucket.push(now);

  if (bucket.length > limit) {
    httpRateBuckets.set(key, bucket);
    throw Object.assign(new Error("요청이 너무 많습니다. 잠시 후 다시 시도하세요."), { status: 429 });
  }

  httpRateBuckets.set(key, bucket);
  if (httpRateBuckets.size > HTTP_RATE_BUCKET_PRUNE_LIMIT) {
    cleanupHttpRateBuckets(now);
  }
}

function cleanupHttpRateBuckets(now = Date.now()) {
  for (const [bucketKey, timestamps] of httpRateBuckets.entries()) {
    const active = timestamps.filter((timestamp) => now - timestamp < HTTP_RATE_WINDOW_MS);
    if (active.length) {
      httpRateBuckets.set(bucketKey, active);
    } else {
      httpRateBuckets.delete(bucketKey);
    }
  }
}

function getClientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  return forwarded || req.socket.remoteAddress || "unknown";
}

function countOpenConnections({ ip = null, userId = null }) {
  let count = 0;
  for (const client of clients.values()) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    if (ip && client.ip === ip) {
      count += 1;
      continue;
    }
    if (userId && client.id === userId) {
      count += 1;
    }
  }
  return count;
}

const wss = new WebSocketServer({
  server,
  path: "/ws",
  verifyClient: ({ origin }, done) => {
    done(isAllowedOrigin(origin), 403, "Forbidden");
  },
});

wss.on("connection", (ws, req) => {
  const user = getRequestUser(req);
  const ip = getClientIp(req);
  if (countOpenConnections({ ip }) >= MAX_WS_CONNECTIONS_PER_IP) {
    ws.close(1013, "Too many connections");
    return;
  }
  if (user && countOpenConnections({ userId: user.id }) >= MAX_WS_CONNECTIONS_PER_USER) {
    ws.close(1013, "Too many sessions");
    return;
  }
  const client = {
    ws,
    user,
    id: user?.id ?? "",
    name: user?.nickname ?? "Guest",
    ip,
    roomId: null,
    spectatingRoomId: null,
    queueKey: null,
    queueJoinedAt: null,
    waitingRoomId: null,
    messageTimes: [],
    chatTimes: [],
    isAlive: true,
  };
  clients.set(ws, client);

  ws.on("pong", () => {
    client.isAlive = true;
  });

  ws.on("message", (buffer) => {
    if (!allowMessage(client)) {
      send(ws, { type: "error", message: "요청이 너무 빠릅니다. 잠시 후 다시 시도하세요." });
      return;
    }

    let message;
    try {
      const raw = String(buffer);
      if (raw.length > 4096) {
        throw new Error("message too large");
      }
      message = JSON.parse(raw);
    } catch {
      send(ws, { type: "error", message: "잘못된 메시지 형식입니다." });
      return;
    }

    handleMessage(client, message).catch(() => {
      send(ws, { type: "error", message: "서버 처리 중 오류가 발생했습니다." });
    });
  });

  ws.on("close", () => {
    leaveQueue(client);
    leaveCasualRoom(client);
    leaveSpectatorRoom(client);
    if (!shuttingDown) {
      resolveDisconnect(client).catch(() => {});
    }
    clients.delete(ws);
    broadcastLobby();
  });
});

const heartbeatInterval = setInterval(() => {
  for (const client of clients.values()) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    if (!client.isAlive) {
      client.ws.terminate();
      continue;
    }
    client.isAlive = false;
    client.ws.ping();
  }
}, 30_000);
heartbeatInterval.unref?.();

const runtimeCleanupInterval = setInterval(() => {
  const lobbyChanged = cleanupRuntimeState();
  cleanupHttpRateBuckets();
  if (lobbyChanged) {
    broadcastLobby();
  }
}, RUNTIME_CLEANUP_INTERVAL_MS);
runtimeCleanupInterval.unref?.();

server.listen(port, host, () => {
  console.log(`Table Tactics online server running at http://127.0.0.1:${port}`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down Table Tactics.`);
  const shutdownDeadline = setTimeout(() => {
    console.error(`Shutdown exceeded ${SHUTDOWN_GRACE_MS}ms; forcing process exit.`);
    process.exit(1);
  }, SHUTDOWN_GRACE_MS);
  shutdownDeadline.unref?.();

  clearInterval(heartbeatInterval);
  clearInterval(runtimeCleanupInterval);
  for (const client of clients.values()) {
    client.ws.close(1012, "Server restarting");
  }

  await withTimeout(closeWebSocketServer(), Math.max(1_000, Math.floor(SHUTDOWN_GRACE_MS / 2)));
  for (const client of clients.values()) {
    if (client.ws.readyState !== WebSocket.CLOSED) {
      client.ws.terminate();
    }
  }
  await withTimeout(closeHttpServer(), Math.max(1_000, Math.floor(SHUTDOWN_GRACE_MS / 2)));
  await store.close?.();
  clearTimeout(shutdownDeadline);
}

process.on("SIGTERM", () => {
  shutdown("SIGTERM").finally(() => process.exit(0));
});

process.on("SIGINT", () => {
  shutdown("SIGINT").finally(() => process.exit(0));
});

function closeWebSocketServer() {
  return new Promise((resolve) => {
    wss.close(() => resolve());
  });
}

function closeHttpServer() {
  return new Promise((resolve) => {
    server.close((error) => {
      if (error && error.code !== "ERR_SERVER_NOT_RUNNING") {
        console.error(`HTTP server close failed: ${error.message}`);
      }
      resolve();
    });
  });
}

function withTimeout(promise, timeoutMs) {
  let timeout = null;
  const timeoutPromise = new Promise((resolve) => {
    timeout = setTimeout(resolve, timeoutMs);
    timeout.unref?.();
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeout) {
      clearTimeout(timeout);
    }
  });
}

function matchOAuthRoute(pathname) {
  const match = pathname.match(/^\/auth\/(kakao|discord|google)\/(start|callback)$/);
  return match ? { providerId: match[1], action: match[2] } : null;
}

function getOAuthProvider(providerId) {
  return oauthProviders[providerId] ?? null;
}

function isOAuthProviderConfigured(provider) {
  return Boolean(provider?.enabled !== false && provider?.clientId && (!provider.requiresSecret || provider.clientSecret));
}

function getAuthProviderStatus() {
  return Object.values(oauthProviders).map((provider) => ({
    id: provider.id,
    label: provider.label,
    configured: isOAuthProviderConfigured(provider),
  }));
}

async function startOAuthLogin(providerId, res) {
  const provider = getOAuthProvider(providerId);
  if (!provider) {
    sendHtmlResponse(res, 404, "Unknown login provider.");
    return;
  }
  if (!isOAuthProviderConfigured(provider)) {
    sendHtmlResponse(
      res,
      501,
      `${provider.label} login is not configured. Set ${provider.id.toUpperCase()}_CLIENT_ID, ${provider.id.toUpperCase()}_CLIENT_SECRET, ${provider.id.toUpperCase()}_REDIRECT_URI, and APP_BASE_URL.`,
    );
    return;
  }

  const state = randomBytes(24).toString("base64url");
  const authorizeUrl = new URL(provider.authorizeUrl);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("client_id", provider.clientId);
  authorizeUrl.searchParams.set("redirect_uri", provider.redirectUri);
  authorizeUrl.searchParams.set("state", state);
  if (provider.scope) {
    authorizeUrl.searchParams.set("scope", provider.scope);
  }
  setCookie(res, oauthStateCookieName, `${provider.id}:${state}`, { maxAge: 600, httpOnly: true });
  redirect(res, authorizeUrl.toString());
}

async function finishOAuthLogin(providerId, req, res, url) {
  const provider = getOAuthProvider(providerId);
  if (!provider) {
    sendHtmlResponse(res, 404, "Unknown login provider.");
    return;
  }
  if (!isOAuthProviderConfigured(provider)) {
    sendHtmlResponse(res, 501, `${provider.label} login is not configured.`);
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const expectedState = cookies[oauthStateCookieName];
  const actualState = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  clearCookie(res, oauthStateCookieName);
  if (error) {
    sendHtmlResponse(res, 400, `${provider.label} login failed: ${error}`);
    return;
  }
  if (!code || !expectedState || expectedState !== `${provider.id}:${actualState}`) {
    sendHtmlResponse(res, 400, `${provider.label} login state validation failed.`);
    return;
  }

  const token = await requestOAuthToken(provider, code);
  const providerUser = await requestOAuthUser(provider, token.access_token);
  const profile = mapOAuthUser(provider, providerUser);
  const user = await store.upsertOAuthUser({
    provider: provider.id,
    providerUserId: profile.providerUserId,
    nickname: profile.nickname,
  });
  invalidateRankingCache();
  await issueSession(res, user.id);
  redirect(res, "/");
}

async function logout(req, res) {
  const token = parseCookies(req.headers.cookie)[sessionCookieName];
  if (token) {
    await store.deleteSession(hashToken(token));
  }
  clearCookie(res, sessionCookieName);
  redirect(res, "/");
}

async function requestOAuthToken(provider, code) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: provider.clientId,
    redirect_uri: provider.redirectUri,
    code,
  });
  if (provider.clientSecret) {
    body.set("client_secret", provider.clientSecret);
  }

  const response = await fetchWithTimeout(provider.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body,
  });
  if (!response.ok) {
    throw Object.assign(new Error(`${provider.label} token exchange failed.`), { status: 502 });
  }
  return response.json();
}

async function requestOAuthUser(provider, accessToken) {
  const response = await fetchWithTimeout(provider.userUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw Object.assign(new Error(`${provider.label} user profile request failed.`), { status: 502 });
  }
  return response.json();
}

function mapOAuthUser(provider, providerUser) {
  if (provider.id === "kakao") {
    const providerUserId = String(providerUser.id);
    return {
      providerUserId,
      nickname:
        providerUser.kakao_account?.profile?.nickname ??
        providerUser.properties?.nickname ??
        `Kakao-${providerUserId.slice(-4)}`,
    };
  }
  if (provider.id === "discord") {
    const providerUserId = String(providerUser.id);
    return {
      providerUserId,
      nickname:
        providerUser.global_name ??
        providerUser.username ??
        `Discord-${providerUserId.slice(-4)}`,
    };
  }
  if (provider.id === "google") {
    const providerUserId = String(providerUser.sub);
    return {
      providerUserId,
      nickname:
        providerUser.name ??
        providerUser.given_name ??
        `Google-${providerUserId.slice(-4)}`,
    };
  }
  throw Object.assign(new Error("Unsupported login provider."), { status: 400 });
}

async function fetchWithTimeout(url, options, timeoutMs = 10_000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function issueSession(res, userId) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionMaxAgeSeconds * 1000).toISOString();
  await store.createSession(hashToken(token), userId, expiresAt);
  setCookie(res, sessionCookieName, token, {
    maxAge: sessionMaxAgeSeconds,
    httpOnly: true,
  });
  return token;
}

async function createDevLoadTestSession(req, res) {
  if (!isDevLoadTestAuthEnabled()) {
    sendJsonResponse(res, 404, { ok: false, message: "Not found." });
    return;
  }

  const providedSecret = String(req.headers["x-load-test-secret"] ?? "");
  if (providedSecret !== devLoadTestSecret) {
    throw Object.assign(new Error("Invalid load-test secret."), { status: 403 });
  }

  const body = await readJsonBody(req);
  const clientId = sanitizeLoadTestId(body.clientId ?? body.index ?? randomUUID());
  const nickname = sanitizeLoadTestNickname(body.nickname, clientId);
  const user = await store.upsertOAuthUser({
    provider: "loadtest",
    providerUserId: clientId,
    nickname,
  });
  const token = await issueSession(res, user.id);
  sendJsonResponse(res, 201, {
    ok: true,
    user: serializeUser(user),
    sessionCookie: `${sessionCookieName}=${encodeURIComponent(token)}`,
  });
}

function isDevLoadTestAuthEnabled() {
  return !isProductionRuntime && devLoadTestSecret.length >= 16;
}

function sanitizeLoadTestId(value) {
  const clean = String(value ?? "")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 48);
  return clean || randomUUID();
}

function sanitizeLoadTestNickname(value, fallbackId) {
  const clean = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 20);
  if (clean.length >= 2) {
    return clean;
  }
  return `LoadTest-${String(fallbackId).slice(-8)}`.slice(0, 20);
}

function getRequestUser(req) {
  const token = parseCookies(req.headers.cookie)[sessionCookieName];
  return token && SESSION_TOKEN_PATTERN.test(token) ? store.getUserBySessionHash(hashToken(token)) : null;
}

function requireRequestUser(req) {
  const user = getRequestUser(req);
  if (!user) {
    throw Object.assign(new Error("로그인 후 이용할 수 있습니다."), { status: 401 });
  }
  return user;
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header ?? "").split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (!rawKey) {
      continue;
    }
    try {
      cookies[rawKey] = decodeURIComponent(rawValue.join("="));
    } catch {
      continue;
    }
  }
  return cookies;
}

function setCookie(res, name, value, { maxAge, httpOnly }) {
  const pieces = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "SameSite=Lax",
  ];
  if (httpOnly) {
    pieces.push("HttpOnly");
  }
  if (maxAge) {
    pieces.push(`Max-Age=${maxAge}`);
  }
  if (appBaseUrl.startsWith("https://")) {
    pieces.push("Secure");
  }
  appendSetCookie(res, pieces.join("; "));
}

function clearCookie(res, name) {
  const pieces = [`${name}=`, "Path=/", "Max-Age=0", "SameSite=Lax", "HttpOnly"];
  if (appBaseUrl.startsWith("https://")) {
    pieces.push("Secure");
  }
  appendSetCookie(res, pieces.join("; "));
}

function appendSetCookie(res, value) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", value);
    return;
  }
  res.setHeader("Set-Cookie", Array.isArray(existing) ? [...existing, value] : [existing, value]);
}

function hashToken(token) {
  return createHmac("sha256", sessionSecret).update(token).digest("hex");
}

function sendJsonResponse(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendHtmlResponse(res, status, message) {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta charset="utf-8"><title>Table Tactics</title><body>${escapeHtml(message)}</body>`);
}

function redirect(res, location) {
  res.writeHead(302, { location });
  res.end();
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_768) {
      throw Object.assign(new Error("요청 본문이 너무 큽니다."), { status: 413 });
    }
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("잘못된 JSON 요청입니다."), { status: 400 });
  }
}

function serializeUser(user) {
  const last = user.nicknameChangedAt ? new Date(user.nicknameChangedAt).getTime() : 0;
  const nextNicknameChangeAt = last ? new Date(last + 30 * 24 * 60 * 60 * 1000).toISOString() : null;
  const needsNicknameSetup = Boolean(user.needsNicknameSetup);
  return {
    id: user.id,
    nickname: user.nickname,
    status: user.status,
    nicknameChangedAt: user.nicknameChangedAt,
    needsNicknameSetup,
    nextNicknameChangeAt,
    canChangeNickname: needsNicknameSetup || !nextNicknameChangeAt || Date.now() >= new Date(nextNicknameChangeAt).getTime(),
  };
}

function searchProfiles(query, viewerId) {
  const normalized = String(query ?? "").trim().toLowerCase();
  if (normalized.length < 2) {
    return [];
  }

  return Object.values(data.users)
    .filter((user) => user?.status === "active")
    .filter((user) => user.nickname.toLowerCase().includes(normalized))
    .sort((a, b) => {
      const aExact = a.nickname.toLowerCase() === normalized ? 0 : 1;
      const bExact = b.nickname.toLowerCase() === normalized ? 0 : 1;
      if (aExact !== bExact) {
        return aExact - bExact;
      }
      return a.nickname.localeCompare(b.nickname);
    })
    .slice(0, PROFILE_SEARCH_LIMIT)
    .map((user) => buildPublicProfile(user, { compact: true, viewerId }));
}

function getPublicProfile(profileId, viewerId) {
  if (!profileId) {
    throw Object.assign(new Error("프로필을 찾을 수 없습니다."), { status: 404 });
  }

  const user = data.users[profileId];
  if (!user || user.status !== "active") {
    throw Object.assign(new Error("프로필을 찾을 수 없습니다."), { status: 404 });
  }

  const blockedByViewer = store.hasBlocked(viewerId, profileId);
  const blockedViewer = store.hasBlocked(profileId, viewerId);
  if (false && !blockedByViewer && blockedViewer) {
    throw Object.assign(new Error("차단 관계가 있는 유저의 프로필은 볼 수 없습니다."), { status: 403 });
  }

  return buildPublicProfile(user, { compact: false, viewerId });
}

function getFriendRequestProfiles(viewerId) {
  return store
    .getPendingFriendRequestsForUser(viewerId)
    .map((friendship) => data.users[friendship.requesterUserId])
    .filter((user) => user?.status === "active")
    .map((user) => buildPublicProfile(user, { compact: true, viewerId }));
}

function getFriendProfiles(viewerId) {
  return Object.values(data.friends ?? {})
    .filter(
      (friendship) =>
        friendship?.status === "accepted" &&
        (friendship.requesterUserId === viewerId || friendship.addresseeUserId === viewerId),
    )
    .map((friendship) => {
      const friendId = friendship.requesterUserId === viewerId ? friendship.addresseeUserId : friendship.requesterUserId;
      return data.users[friendId];
    })
    .filter((user) => user?.status === "active")
    .sort((a, b) => a.nickname.localeCompare(b.nickname, "ko-KR"))
    .map((user) => buildPublicProfile(user, { compact: true, viewerId }));
}

async function getShopState(userId) {
  await store.ensureEconomy(userId);
  const economy = store.getEconomyState(userId);
  const inventory = { ...economy.inventory };
  for (const itemId of DEFAULT_SHOP_ITEM_IDS) {
    inventory[itemId] = Math.max(1, inventory[itemId] ?? 0);
  }
  return {
    items: SHOP_ITEMS.filter((item) => item.category !== "emote"),
    wallet: economy.wallet,
    inventory,
    equipped: economy.equipped,
    recordResetAt: economy.recordResetAt,
    emotes: [],
  };
}

function getShopItem(itemId) {
  const item = SHOP_ITEM_BY_ID.get(String(itemId ?? ""));
  if (!item) {
    throw Object.assign(new Error("존재하지 않는 상점 아이템입니다."), { status: 404 });
  }
  if (item.category === "emote") {
    throw Object.assign(new Error("현재 판매하지 않는 아이템입니다."), { status: 404 });
  }
  return item;
}

function getEquippedEmotes(equipped) {
  return EMOTE_PACKS[equipped?.emotePack] ?? EMOTE_PACKS.emote_courtesy;
}

function buildPublicProfile(user, { compact, viewerId = null }) {
  const ranks = Object.fromEntries(GAME_CATEGORIES.map((category) => [category, getPublicRank(category, user.id)]));
  const records = getProfileRecords(user.id, ranks);
  const economy = store.getEconomyState(user.id);
  const totals = {
    lp: Object.values(ranks).reduce((sum, rank) => sum + rank.lp, 0),
    wins: records.total.wins,
    draws: records.total.draws,
    losses: records.total.losses,
    winStreak: records.total.winStreak,
  };

  return {
    id: user.id,
    nickname: user.nickname,
    joinedAt: user.createdAt,
    ranks,
    records,
    totals,
    primaryTier: getPrimaryTier(ranks),
    cosmetics: economy.equipped,
    recordResetAt: economy.recordResetAt,
    relationship: viewerId ? buildRelationship(viewerId, user.id) : null,
    compact,
  };
}

function getPrimaryTier(ranks) {
  const entries = Object.values(ranks);
  const rankedEntries = entries.filter((entry) => entry.tier.name !== UNRANKED_TIER.name);
  return (rankedEntries.length ? rankedEntries : entries).reduce((best, entry) => (entry.lp > best.lp ? entry : best)).tier;
}

function getProfileRecords(userId, ranks) {
  const recordResetAt = store.getRecordResetAt(userId);
  const casualCategories = getMatchRecordCategories(userId, "casual", recordResetAt);
  const rankedMatchCategories = getMatchRecordCategories(userId, "ranked", recordResetAt);
  const hasRankedMatchRecords =
    Boolean(recordResetAt) ||
    Object.values(rankedMatchCategories).some((record) => record.wins + record.draws + record.losses > 0);
  const rankedCategories = hasRankedMatchRecords
    ? rankedMatchCategories
    : Object.fromEntries(GAME_CATEGORIES.map((category) => [category, getRecordStatsFromRank(ranks[category])]));
  const totalCategories = Object.fromEntries(
    GAME_CATEGORIES.map((category) => [
      category,
      mergeRecordStats(casualCategories[category], rankedCategories[category]),
    ]),
  );

  return {
    total: makeRecordSummary(totalCategories),
    casual: makeRecordSummary(casualCategories),
    ranked: makeRecordSummary(rankedCategories),
  };
}

function getMatchRecordCategories(userId, mode, recordResetAt = null) {
  const categories = Object.fromEntries(GAME_CATEGORIES.map((category) => [category, makeEmptyRecordStats()]));
  const resetTime = recordResetAt ? new Date(recordResetAt).getTime() : 0;
  const matches = Object.values(data.matches)
    .filter((match) => match?.mode === mode && isCategory(match.category))
    .filter((match) => {
      if (!resetTime) {
        return true;
      }
      const finishedTime = new Date(match.finishedAt ?? match.createdAt ?? 0).getTime();
      return Number.isFinite(finishedTime) && finishedTime >= resetTime;
    })
    .sort((a, b) => new Date(a.finishedAt ?? a.createdAt ?? 0).getTime() - new Date(b.finishedAt ?? b.createdAt ?? 0).getTime());

  for (const match of matches) {
    const color = match.blackUserId === userId ? "black" : match.whiteUserId === userId ? "white" : null;
    if (!color) {
      continue;
    }
    applyMatchToRecord(categories[match.category], color, match.winner);
  }

  return categories;
}

function applyMatchToRecord(record, color, winner) {
  if (winner === "draw") {
    record.draws += 1;
    record.winStreak = 0;
    return;
  }
  if (winner === color) {
    record.wins += 1;
    record.winStreak += 1;
    return;
  }
  record.losses += 1;
  record.winStreak = 0;
}

function getRecordStatsFromRank(rank) {
  return {
    wins: rank.wins,
    draws: rank.draws,
    losses: rank.losses,
    winStreak: rank.winStreak ?? 0,
  };
}

function makeRecordSummary(categories) {
  const merged = mergeRecordStats(...Object.values(categories));
  return {
    ...merged,
    categories,
  };
}

function mergeRecordStats(...records) {
  return records.reduce(
    (sum, record) => ({
      wins: sum.wins + record.wins,
      draws: sum.draws + record.draws,
      losses: sum.losses + record.losses,
      winStreak: Math.max(sum.winStreak, record.winStreak ?? 0),
    }),
    makeEmptyRecordStats(),
  );
}

function makeEmptyRecordStats() {
  return { wins: 0, draws: 0, losses: 0, winStreak: 0 };
}

function buildRelationship(viewerId, targetUserId) {
  return {
    isSelf: viewerId === targetUserId,
    isBlockedByViewer: store.hasBlocked(viewerId, targetUserId),
    isBlockedByTarget: store.hasBlocked(targetUserId, viewerId),
    friendship: store.getFriendshipStatus(viewerId, targetUserId),
  };
}

function getPublicRank(category, userId) {
  const entry = getLeaderboardEntryBase(category, userId);
  return {
    category,
    rank: entry.rank,
    tier: entry.tier,
    lp: entry.lp,
    wins: entry.wins,
    draws: entry.draws,
    losses: entry.losses,
    winStreak: entry.winStreak ?? 0,
    placement: entry.placement,
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[char]);
}

async function handleMessage(client, message) {
  if (!message || typeof message.type !== "string") {
    send(client.ws, { type: "error", message: "메시지 타입이 없습니다." });
    return;
  }

  if (message.type === "hello") {
    client.user = client.user ?? null;
    client.id = client.user?.id ?? "";
    client.name = client.user?.nickname ?? "Guest";
    if (client.user) {
      const hadRankRecords = GAME_CATEGORIES.every((category) => data.players[category]?.[client.id]);
      await store.ensureAllRankRecords(client.id, client.name);
      await store.ensureEconomy(client.id);
      if (!hadRankRecords) {
        invalidateRankingCache();
      }
    }
    send(client.ws, {
      type: "hello",
      authenticated: Boolean(client.user),
      loginRequired: !client.user,
      playerId: client.id || null,
      name: client.name,
      user: client.user ? serializeUser(client.user) : null,
      rankings: client.user ? getRankingsFor(client.id) : null,
      friendRequests: client.user ? getFriendRequestProfiles(client.id) : [],
      authProviders: getAuthProviderStatus(),
      shop: client.user ? await getShopState(client.id) : null,
      lobbyChat: client.user ? getLobbyChatSnapshot(client.id) : [],
      casualRooms: getCasualRoomSnapshot(),
      rankedActivity: getRankedActivitySnapshot(),
      onlineCount: getOnlineUserCount(),
    });
    if (client.user) {
      const resumed = resumeDisconnectedRoom(client);
      if (!resumed) {
        send(client.ws, { type: "room", room: null });
      }
    }
    broadcastLobby();
    return;
  }

  if (!client.user) {
    send(client.ws, { type: "error", message: "로그인 후 이용할 수 있습니다." });
    return;
  }

  if (client.user.needsNicknameSetup) {
    send(client.ws, { type: "error", message: "닉네임 설정 후 이용할 수 있습니다." });
    send(client.ws, { type: "hello", user: serializeUser(client.user) });
    return;
  }

  if (message.type === "queue") {
    const category = isCategory(message.category) ? message.category : null;
    const mode = isMode(message.mode) ? message.mode : null;
    if (!category || !mode) {
      send(client.ws, { type: "error", message: "지원하지 않는 매칭 옵션입니다." });
      return;
    }
    joinQueue(client, category, mode);
    return;
  }

  if (message.type === "createCasualRoom") {
    const category = isCategory(message.category) ? message.category : null;
    if (!category) {
      send(client.ws, { type: "error", message: "지원하지 않는 일반전 방입니다." });
      return;
    }
    createCasualRoom(client, category);
    return;
  }

  if (message.type === "joinCasualRoom") {
    const roomId = typeof message.roomId === "string" ? message.roomId : "";
    joinCasualRoom(client, roomId);
    return;
  }

  if (message.type === "spectateRoom") {
    const roomId = typeof message.roomId === "string" ? message.roomId : "";
    joinSpectatorRoom(client, roomId);
    return;
  }

  if (message.type === "leaveRoom") {
    leaveSpectatorRoom(client);
    return;
  }

  if (message.type === "cancelQueue") {
    leaveQueue(client);
    leaveCasualRoom(client);
    leaveSpectatorRoom(client);
    send(client.ws, { type: "queue", status: "idle" });
    broadcastLobby();
    return;
  }

  if (message.type === "lobbyChat") {
    await handleLobbyChat(client, message);
    return;
  }

  if (message.type === "roomChat") {
    handleRoomChat(client, message);
    return;
  }

  if (message.type === "move") {
    await handleMove(client, message);
    return;
  }

  if (message.type === "resign") {
    await handleResign(client);
    return;
  }

  if (message.type === "offerDraw") {
    handleDrawOffer(client);
    return;
  }

  if (message.type === "respondDraw") {
    await handleDrawOfferResponse(client, message);
    return;
  }

  if (message.type === "cancelDrawOffer") {
    handleCancelDrawOffer(client);
    return;
  }

  send(client.ws, { type: "error", message: "지원하지 않는 요청입니다." });
}

async function handleLobbyChat(client, message) {
  if (!allowChat(client)) {
    send(client.ws, { type: "error", message: "채팅이 너무 빠릅니다. 잠시 후 다시 입력하세요." });
    return;
  }

  const body = sanitizeChatBody(message.body);
  if (!body) {
    send(client.ws, { type: "error", message: "채팅 내용을 입력하세요." });
    return;
  }

  const chatMessage = await store.createLobbyChatMessage({
    userId: client.id,
    nickname: client.name,
    body,
  });
  broadcastLobbyChat(chatMessage);
}

function handleRoomChat(client, message) {
  if (!allowChat(client)) {
    send(client.ws, { type: "error", message: "채팅이 너무 빠릅니다. 잠시 후 다시 입력하세요." });
    return;
  }

  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    send(client.ws, { type: "error", message: "진행 중인 대국에서만 채팅할 수 있습니다." });
    return;
  }

  const color = room.colorsById[client.id];
  if (!color) {
    send(client.ws, { type: "error", message: "대국 참가자만 채팅할 수 있습니다." });
    return;
  }

  const opponentColor = color === "black" ? "white" : "black";
  const opponent = room.players[opponentColor];
  if (opponent && store.hasBlockBetween(client.id, opponent.id)) {
    send(client.ws, { type: "error", message: "차단 관계에서는 대국 채팅을 사용할 수 없습니다." });
    return;
  }

  const body = sanitizeChatBody(message.body);
  if (!body) {
    send(client.ws, { type: "error", message: "채팅 내용을 입력하세요." });
    return;
  }

  room.chat.push({
    id: `room-chat-${randomUUID()}`,
    userId: client.id,
    nickname: client.name,
    body,
    createdAt: new Date().toISOString(),
  });
  room.chat = room.chat.slice(-CHAT_HISTORY_LIMIT);
  sendRoom(room);
}

function joinQueue(client, category, mode) {
  if (mode !== "ranked") {
    send(client.ws, { type: "error", message: "일반전은 방 목록에서 열린 방을 선택하거나 방을 만들어 진행하세요." });
    return;
  }
  if (client.roomId) {
    send(client.ws, { type: "error", message: "이미 온라인 대국 중입니다." });
    return;
  }
  if (!prepareSingleActiveClient(client)) {
    return;
  }

  leaveQueue(client);
  const removedCasualRoom = leaveCasualRoom(client);
  leaveSpectatorRoom(client);
  const key = `${category}:${mode}`;
  const queue = queues.get(key) ?? [];
  const opponentIndex = findRankedOpponentIndex(client, queue, category, key);

  if (opponentIndex >= 0) {
    const [opponent] = queue.splice(opponentIndex, 1);
    queues.set(key, queue);
    opponent.queueKey = null;
    opponent.queueJoinedAt = null;
    client.queueKey = null;
    client.queueJoinedAt = null;
    createRoom(category, mode, opponent, client);
    if (removedCasualRoom && mode !== "casual") {
      broadcastLobby();
    }
    return;
  }

  queue.push(client);
  queues.set(key, queue);
  client.queueKey = key;
  client.queueJoinedAt = Date.now();
  send(client.ws, { type: "queue", status: "waiting", category, mode });
  broadcastLobby();
}

function leaveQueue(client) {
  if (!client.queueKey) {
    client.queueJoinedAt = null;
    return;
  }

  const queue = queues.get(client.queueKey) ?? [];
  queues.set(
    client.queueKey,
    queue.filter((candidate) => candidate !== client),
  );
  client.queueKey = null;
  client.queueJoinedAt = null;
}

function cleanupRuntimeState() {
  let changed = false;

  for (const [key, queue] of queues.entries()) {
    const activeQueue = queue.filter((client) => isQueuedClientActive(client, key));
    if (activeQueue.length !== queue.length) {
      changed = true;
    }
    if (activeQueue.length) {
      queues.set(key, activeQueue);
    } else {
      queues.delete(key);
    }
  }

  for (const room of casualRooms.values()) {
    const host = findWaitingCasualRoomHost(room.hostId, room.id);
    if (!host || host.ws.readyState !== WebSocket.OPEN || host.roomId) {
      casualRooms.delete(room.id);
      changed = true;
    }
  }

  for (const room of rooms.values()) {
    let removedSpectator = false;
    for (const [spectatorId, spectator] of room.spectators?.entries() ?? []) {
      if (spectator.ws.readyState !== WebSocket.OPEN || spectator.spectatingRoomId !== room.id) {
        room.spectators.delete(spectatorId);
        removedSpectator = true;
      }
    }
    if (removedSpectator) {
      sendRoom(room);
      changed = true;
    }
    if (room.finished) {
      clearTurnTimeout(room);
      room.spectators?.clear();
      rooms.delete(room.id);
      changed = true;
    }
  }

  return changed;
}

function isQueuedClientActive(client, queueKey) {
  return (
    client.user &&
    client.queueKey === queueKey &&
    !client.roomId &&
    !client.waitingRoomId &&
    !client.spectatingRoomId &&
    client.ws.readyState === WebSocket.OPEN
  );
}

function removeBlockedQueuePairs(blockerUserId, blockedUserId) {
  for (const [key, queue] of queues.entries()) {
    queues.set(
      key,
      queue.filter((client) => client.id !== blockerUserId && client.id !== blockedUserId),
    );
  }
  for (const client of clients.values()) {
    if (client.id === blockerUserId || client.id === blockedUserId) {
      client.queueKey = null;
      client.queueJoinedAt = null;
      leaveCasualRoom(client);
      send(client.ws, { type: "queue", status: "idle" });
      send(client.ws, { type: "casualRoom", status: "idle" });
    }
  }
  broadcastLobby();
}

function isUserInActiveRoom(userId) {
  for (const room of rooms.values()) {
    if (!room.finished && room.colorsById[userId]) {
      return true;
    }
  }
  return false;
}

function removeUserFromWaitingStates(userId) {
  for (const [key, queue] of queues.entries()) {
    queues.set(
      key,
      queue.filter((client) => client.id !== userId),
    );
  }
  for (const client of clients.values()) {
    if (client.id === userId) {
      client.queueKey = null;
      client.queueJoinedAt = null;
      leaveCasualRoom(client);
      leaveSpectatorRoom(client);
      send(client.ws, { type: "queue", status: "idle" });
      send(client.ws, { type: "casualRoom", status: "idle" });
    }
  }
}

function closeUserSockets(userId) {
  for (const client of clients.values()) {
    if (client.id === userId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.close(1008, "Account deleted");
    }
  }
}

function prepareSingleActiveClient(client) {
  if (resumeDisconnectedRoom(client, { allowOpenTakeover: true })) {
    return false;
  }

  let changed = false;
  for (const other of clients.values()) {
    if (other === client || other.id !== client.id || other.ws.readyState !== WebSocket.OPEN) {
      continue;
    }

    if (other.roomId) {
      send(client.ws, { type: "error", message: "같은 계정이 이미 다른 탭에서 대국 중입니다." });
      return false;
    }

    if (other.queueKey) {
      leaveQueue(other);
      send(other.ws, { type: "queue", status: "idle" });
      changed = true;
    }
    if (other.waitingRoomId) {
      leaveCasualRoom(other);
      send(other.ws, { type: "casualRoom", status: "idle" });
      changed = true;
    }
    if (other.spectatingRoomId) {
      leaveSpectatorRoom(other);
      send(other.ws, { type: "room", room: null });
      changed = true;
    }
  }

  if (changed) {
    broadcastLobby();
  }
  return true;
}

function createCasualRoom(client, category) {
  if (client.roomId) {
    send(client.ws, { type: "error", message: "이미 온라인 대국 중입니다." });
    return;
  }
  if (!prepareSingleActiveClient(client)) {
    return;
  }

  leaveQueue(client);
  leaveSpectatorRoom(client);
  leaveCasualRoom(client);
  const id = `casual-${randomUUID()}`;
  casualRooms.set(id, {
    id,
    category,
    hostId: client.id,
    hostName: client.name,
    createdAt: Date.now(),
  });
  client.waitingRoomId = id;
  send(client.ws, { type: "casualRoom", status: "waiting", roomId: id, category });
  broadcastLobby();
}

function joinCasualRoom(client, roomId) {
  if (client.roomId) {
    send(client.ws, { type: "error", message: "이미 온라인 대국 중입니다." });
    return;
  }
  if (!prepareSingleActiveClient(client)) {
    return;
  }

  leaveSpectatorRoom(client);
  const waitingRoom = casualRooms.get(roomId);
  if (!waitingRoom) {
    send(client.ws, { type: "error", message: "이미 사라진 방입니다." });
    broadcastLobby();
    return;
  }

  if (waitingRoom.hostId === client.id) {
    send(client.ws, { type: "error", message: "자신이 만든 방에는 입장할 수 없습니다." });
    return;
  }

  if (store.hasBlockBetween(client.id, waitingRoom.hostId)) {
    send(client.ws, { type: "error", message: "차단 관계가 있는 유저의 방에는 입장할 수 없습니다." });
    return;
  }

  const host = findWaitingCasualRoomHost(waitingRoom.hostId, roomId);
  if (!host || host.ws.readyState !== WebSocket.OPEN || host.roomId) {
    casualRooms.delete(roomId);
    send(client.ws, { type: "error", message: "방장이 더 이상 대기 중이 아닙니다." });
    broadcastLobby();
    return;
  }

  leaveQueue(client);
  leaveCasualRoom(client);
  casualRooms.delete(roomId);
  host.waitingRoomId = null;
  createRoom(waitingRoom.category, "casual", host, client);
}

function leaveCasualRoom(client) {
  if (!client.waitingRoomId) {
    return false;
  }

  casualRooms.delete(client.waitingRoomId);
  client.waitingRoomId = null;
  return true;
}

function joinSpectatorRoom(client, roomId) {
  if (client.roomId) {
    send(client.ws, { type: "error", message: "대국 중에는 관전할 수 없습니다." });
    return;
  }
  if (!prepareSingleActiveClient(client)) {
    return;
  }

  const room = rooms.get(roomId);
  if (!room || room.finished || room.mode !== "casual") {
    send(client.ws, { type: "error", message: "관전할 수 있는 일반전 방이 없습니다." });
    broadcastLobby();
    return;
  }
  if (room.colorsById[client.id]) {
    send(client.ws, { type: "error", message: "참가 중인 대국은 관전으로 입장할 수 없습니다." });
    return;
  }
  if (Object.values(room.players).some((player) => player && store.hasBlockBetween(client.id, player.id))) {
    send(client.ws, { type: "error", message: "차단 관계가 있는 대국은 관전할 수 없습니다." });
    return;
  }

  leaveQueue(client);
  leaveCasualRoom(client);
  leaveSpectatorRoom(client);

  room.spectators ??= new Map();
  const previousSpectator = room.spectators.get(client.id);
  if (previousSpectator && previousSpectator !== client) {
    previousSpectator.spectatingRoomId = null;
    send(previousSpectator.ws, { type: "room", room: null });
  }
  room.spectators.set(client.id, client);
  client.spectatingRoomId = room.id;
  sendRoom(room);
  broadcastLobby();
}

function leaveSpectatorRoom(client) {
  if (!client.spectatingRoomId) {
    return false;
  }

  const room = rooms.get(client.spectatingRoomId);
  const removed = Boolean(room?.spectators?.delete(client.id));
  client.spectatingRoomId = null;
  if (removed && room && !room.finished) {
    sendRoom(room);
    broadcastLobby();
  }
  return removed;
}

function createRoom(category, mode, a, b) {
  const id = `room-${randomUUID()}`;
  const firstColor = category === "chess" ? "white" : "black";
  const secondColor = firstColor === "white" ? "black" : "white";
  const swap = randomInt(2) === 1;
  const first = swap ? b : a;
  const second = swap ? a : b;

  const room = {
    id,
    category,
    mode,
    players: {
      [firstColor]: first,
      [secondColor]: second,
    },
    colorsById: {
      [first.id]: firstColor,
      [second.id]: secondColor,
    },
    turn: firstColor,
    board: createEmptyBoard(category === "baduk" ? BADUK_BOARD_SIZE : BOARD_SIZE),
    moves: [],
    chess: category === "chess" ? new Chess() : null,
    baduk: category === "baduk" ? createBadukState() : null,
    chat: [],
    drawOffer: null,
    result: null,
    finished: false,
    createdAt: new Date().toISOString(),
    turnTimer: null,
    turnExpiresAt: null,
    reconnectTimers: {},
    disconnectedAt: {},
    spectators: new Map(),
  };

  rooms.set(id, room);
  first.roomId = id;
  second.roomId = id;
  first.queueKey = null;
  second.queueKey = null;
  first.queueJoinedAt = null;
  second.queueJoinedAt = null;
  scheduleTurnTimeout(room);
  sendRoom(room);
  if (mode === "casual" || mode === "ranked") {
    broadcastLobby();
  }
}

function scheduleTurnTimeout(room) {
  clearTurnTimeout(room);
  const timeoutMs = getTurnTimeoutMs(room.category);
  if (room.finished || !room.turn || timeoutMs <= 0) {
    room.turnExpiresAt = null;
    return;
  }

  room.turnExpiresAt = new Date(Date.now() + timeoutMs).toISOString();
  room.turnTimer = setTimeout(() => {
    const loser = room.turn;
    if (!loser || room.finished) {
      return;
    }
    const winner = loser === "black" ? "white" : "black";
    finishRoom(room, {
      winner,
      title: `${formatPlayer(winner)} 시간승`,
      detail: `${formatPlayer(loser)}의 제한 시간이 초과되었습니다.`,
      endReason: "timeout",
    }).catch(() => {});
  }, timeoutMs);
}

function clearTurnTimeout(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
}

function getTurnTimeoutMs(category) {
  return category === "chess" ? chessTurnTimeoutMs : turnTimeoutMs;
}

async function handleMove(client, message) {
  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    send(client.ws, { type: "error", message: "진행 중인 온라인 대국이 없습니다." });
    return;
  }

  const color = room.colorsById[client.id];
  if (room.turn !== color) {
    send(client.ws, { type: "error", message: "상대 차례입니다." });
    return;
  }
  if (room.drawOffer && room.drawOffer.fromUserId !== client.id) {
    room.drawOffer = null;
  }

  if (room.category === "gomoku") {
    const row = Number(message.row);
    const col = Number(message.col);
    if (!Number.isInteger(row) || !Number.isInteger(col) || !isInside(row, col) || room.board[row][col]) {
      send(client.ws, { type: "error", message: "둘 수 없는 자리입니다." });
      return;
    }

    const forbiddenReason = color === "black" ? getForbiddenReason(room.board, row, col) : null;
    if (forbiddenReason) {
      send(client.ws, { type: "error", message: forbiddenReason });
      return;
    }

    room.board[row][col] = color;
    room.moves.push({ row, col, color, number: room.moves.length + 1 });
    const result = evaluateGomokuResult(room.board, row, col, color);
    if (result) {
      await finishRoom(room, { ...result, endReason: "normal" });
      return;
    }
    room.turn = color === "black" ? "white" : "black";
    scheduleTurnTimeout(room);
    sendRoom(room);
    return;
  }

  if (room.category === "baduk") {
    if (message.pass === true) {
      room.moves.push({ color, number: room.moves.length + 1, pass: true });
      room.baduk.passCount = (room.baduk.passCount ?? 0) + 1;
      if (room.baduk.passCount >= 2) {
        await finishRoom(room, { ...evaluateBadukResult(room.board), endReason: "normal" });
        return;
      }
      room.turn = color === "black" ? "white" : "black";
      scheduleTurnTimeout(room);
      sendRoom(room);
      return;
    }

    const row = Number(message.row);
    const col = Number(message.col);
    const moveResult = applyBadukMove(room, color, row, col);
    if (!moveResult.ok) {
      send(client.ws, { type: "error", message: moveResult.message });
      return;
    }

    room.moves.push({
      row,
      col,
      color,
      number: room.moves.length + 1,
      captures: moveResult.captures,
    });
    room.baduk.passCount = 0;
    room.turn = color === "black" ? "white" : "black";
    scheduleTurnTimeout(room);
    sendRoom(room);
    return;
  }

  const from = typeof message.from === "string" ? message.from : "";
  const to = typeof message.to === "string" ? message.to : "";
  const promotion = typeof message.promotion === "string" ? message.promotion : undefined;
  if (!isChessSquare(from) || !isChessSquare(to)) {
    send(client.ws, { type: "error", message: "체스 좌표가 올바르지 않습니다." });
    return;
  }
  const piece = room.chess.get(from);
  const chessTurn = room.chess.turn() === "w" ? "white" : "black";

  if (!piece || chessTurn !== color || piece.color !== (color === "white" ? "w" : "b")) {
    send(client.ws, { type: "error", message: "움직일 수 없는 기물입니다." });
    return;
  }

  try {
    room.chess.move({ from, to, promotion });
  } catch {
    send(client.ws, { type: "error", message: "체스 규칙상 불가능한 수입니다." });
    return;
  }

  const result = evaluateChessResult(room.chess);
  if (result) {
    await finishRoom(room, { ...result, endReason: "normal" });
    return;
  }

  room.turn = room.chess.turn() === "w" ? "white" : "black";
  scheduleTurnTimeout(room);
  sendRoom(room);
}

async function handleResign(client) {
  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    return;
  }

  const color = room.colorsById[client.id];
  if (!color) {
    send(client.ws, { type: "error", message: "대국 참가자만 기권할 수 있습니다." });
    return;
  }
  const winner = color === "black" ? "white" : "black";
  await finishRoom(room, {
    winner,
    title: `${formatPlayer(winner)} 기권승`,
    detail: `${formatPlayer(color)}이 기권했습니다.`,
    endReason: "resign",
  });
}

function handleDrawOffer(client) {
  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    send(client.ws, { type: "error", message: "진행 중인 대국에서만 무승부를 제의할 수 있습니다." });
    return;
  }

  const color = room.colorsById[client.id];
  if (!color) {
    send(client.ws, { type: "error", message: "대국 참가자만 무승부를 제의할 수 있습니다." });
    return;
  }
  if (room.drawOffer?.fromUserId === client.id) {
    send(client.ws, { type: "error", message: "이미 무승부를 제의했습니다." });
    return;
  }
  if (room.drawOffer && room.drawOffer.fromUserId !== client.id) {
    send(client.ws, { type: "error", message: "상대의 무승부 제의에 먼저 응답하세요." });
    return;
  }

  room.drawOffer = {
    fromColor: color,
    fromUserId: client.id,
    fromName: client.name,
    createdAt: new Date().toISOString(),
  };
  sendRoom(room);
}

async function handleDrawOfferResponse(client, message) {
  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    return;
  }

  const color = room.colorsById[client.id];
  if (!color || !room.drawOffer || room.drawOffer.fromUserId === client.id) {
    send(client.ws, { type: "error", message: "응답할 무승부 제의가 없습니다." });
    return;
  }

  const accept = Boolean(message.accept);
  if (!accept) {
    room.drawOffer = null;
    sendRoom(room);
    return;
  }

  room.drawOffer = null;
  await finishRoom(room, {
    winner: "draw",
    title: "합의 무승부",
    detail: "양측이 무승부에 합의했습니다.",
    endReason: "drawAgreement",
  });
}

function handleCancelDrawOffer(client) {
  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    return;
  }
  if (!room.drawOffer || room.drawOffer.fromUserId !== client.id) {
    send(client.ws, { type: "error", message: "취소할 무승부 제의가 없습니다." });
    return;
  }

  room.drawOffer = null;
  sendRoom(room);
}

async function resolveDisconnect(client) {
  const room = rooms.get(client.roomId);
  if (!room || room.finished) {
    return;
  }

  const color = room.colorsById[client.id];
  if (!color || room.players[color] !== client) {
    return;
  }
  if (room.reconnectTimers[color]) {
    return;
  }

  room.disconnectedAt[color] = new Date().toISOString();
  room.reconnectTimers[color] = setTimeout(() => {
    room.reconnectTimers[color] = null;
    finalizeDisconnectLoss(room, color, client).catch(() => {});
  }, reconnectGraceMs);
  room.reconnectTimers[color].unref?.();

  const waitingClient = findOpenClientForReconnect(client.id, client);
  if (waitingClient) {
    resumeDisconnectedRoom(waitingClient);
  }
}

async function finalizeDisconnectLoss(room, color, disconnectedClient) {
  if (!room || room.finished || !rooms.has(room.id)) {
    return;
  }
  if (room.players[color] !== disconnectedClient) {
    return;
  }
  if (disconnectedClient.ws.readyState === WebSocket.OPEN) {
    return;
  }

  const winner = color === "black" ? "white" : "black";
  await finishRoom(room, {
    winner,
    title: `${formatPlayer(winner)} 연결승`,
    detail: `${formatPlayer(color)}의 연결이 끊어졌습니다.`,
    endReason: "disconnect",
  });
}

function findOpenClientForReconnect(userId, exceptClient = null) {
  for (const client of clients.values()) {
    if (
      client !== exceptClient &&
      client.id === userId &&
      !client.roomId &&
      client.ws.readyState === WebSocket.OPEN
    ) {
      return client;
    }
  }
  return null;
}

function resumeDisconnectedRoom(client, options = {}) {
  const allowOpenTakeover = options.allowOpenTakeover === true;
  if (!client.user || !client.id) {
    return false;
  }

  for (const room of rooms.values()) {
    if (room.finished) {
      continue;
    }
    const color = room.colorsById[client.id];
    if (!color) {
      continue;
    }

    const previousClient = room.players[color];
    const hasPendingReconnect = Boolean(room.reconnectTimers[color]);
    const previousIsOpen = previousClient?.ws.readyState === WebSocket.OPEN;
    if (previousClient === client) {
      return true;
    }
    if (previousIsOpen && !hasPendingReconnect && !allowOpenTakeover) {
      return false;
    }

    clearReconnectTimer(room, color);
    room.disconnectedAt[color] = null;
    if (previousClient) {
      previousClient.roomId = null;
      previousClient.queueKey = null;
      previousClient.queueJoinedAt = null;
      previousClient.waitingRoomId = null;
      previousClient.spectatingRoomId = null;
      if (previousIsOpen && previousClient !== client) {
        send(previousClient.ws, { type: "room", room: null });
        previousClient.ws.close(4000, "Session resumed elsewhere");
      }
    }
    leaveQueue(client);
    leaveCasualRoom(client);
    room.players[color] = client;
    client.roomId = room.id;
    client.queueKey = null;
    client.queueJoinedAt = null;
    client.waitingRoomId = null;
    sendRoom(room);
    broadcastLobby();
    return true;
  }

  return false;
}

function clearReconnectTimer(room, color) {
  if (room.reconnectTimers?.[color]) {
    clearTimeout(room.reconnectTimers[color]);
    room.reconnectTimers[color] = null;
  }
}

function clearReconnectTimers(room) {
  for (const color of ["black", "white"]) {
    clearReconnectTimer(room, color);
  }
}

async function finishRoom(room, result) {
  if (room.finished) {
    return;
  }
  clearTurnTimeout(room);
  clearReconnectTimers(room);
  room.result = result;
  room.finished = true;
  room.turn = null;
  const persistenceErrors = [];

  if (room.mode === "ranked") {
    try {
      const rankedResult = await applyRankedResult(room, result);
      room.rankPromotions = rankedResult.promotions;
      room.rankResults = rankedResult.rankResults;
    } catch (error) {
      persistenceErrors.push(error);
    }
  }

  try {
    await recordFinishedMatch(room, result);
  } catch (error) {
    persistenceErrors.push(error);
  }

  try {
    room.coinRewards = await awardMatchCoins(room, result);
  } catch (error) {
    persistenceErrors.push(error);
  }

  if (persistenceErrors.length) {
    console.error(
      `Failed to persist finished room ${room.id}: ${persistenceErrors
        .map((error) => error?.message ?? String(error))
        .join("; ")}`,
    );
  }

  sendRoom(room);
  for (const client of Object.values(room.players)) {
    client.roomId = null;
  }
  for (const spectator of getRoomSpectators(room)) {
    spectator.spectatingRoomId = null;
  }
  room.spectators?.clear();
  rooms.delete(room.id);
  broadcastLobby();
}

function sendRoom(room) {
  const onlineUserIds = getOnlineUserIds();
  const rankingContext = createRankingSnapshotContext(onlineUserIds);
  const rankingsByUserId = new Map();
  for (const [color, client] of Object.entries(room.players)) {
    if (!rankingsByUserId.has(client.id)) {
      rankingsByUserId.set(client.id, getRankingsFor(client.id, onlineUserIds, rankingContext));
    }
    send(client.ws, {
      type: "room",
      room: serializeRoom(room, color),
      rankings: rankingsByUserId.get(client.id),
    });
  }
  for (const spectator of getRoomSpectators(room)) {
    if (!rankingsByUserId.has(spectator.id)) {
      rankingsByUserId.set(spectator.id, getRankingsFor(spectator.id, onlineUserIds, rankingContext));
    }
    send(spectator.ws, {
      type: "room",
      room: serializeRoom(room, null, "spectator"),
      rankings: rankingsByUserId.get(spectator.id),
    });
  }
}

function serializeRoom(room, yourColor, role = "player") {
  const playerClient = yourColor ? room.players[yourColor] : null;
  return {
    id: room.id,
    category: room.category,
    mode: room.mode,
    role,
    createdAt: room.createdAt,
    yourColor,
    turn: room.turn,
    turnExpiresAt: room.turnExpiresAt,
    players: {
      black: serializePlayer(room.players.black),
      white: serializePlayer(room.players.white),
    },
    board: room.category === "gomoku" || room.category === "baduk" ? room.board : undefined,
    moves: room.category === "gomoku" || room.category === "baduk" ? room.moves : undefined,
    baduk: room.category === "baduk" ? serializeBadukState(room) : undefined,
    fen: room.category === "chess" ? room.chess.fen() : undefined,
    history: room.category === "chess" ? room.chess.history({ verbose: true }) : undefined,
    chat: room.chat,
    drawOffer: serializeDrawOffer(room),
    spectators: serializeSpectators(room),
    spectatorCount: getRoomSpectators(room).length,
    result: room.result,
    promotion: playerClient ? room.rankPromotions?.[playerClient.id] ?? null : null,
    rankResult: playerClient ? room.rankResults?.[playerClient.id] ?? null : null,
    coinReward: playerClient ? room.coinRewards?.[playerClient.id] ?? null : null,
  };
}

function serializePlayer(client) {
  return client ? { id: client.id, name: client.name } : null;
}

function getRoomSpectators(room) {
  return [...(room.spectators?.values() ?? [])].filter((client) => client.ws.readyState === WebSocket.OPEN);
}

function serializeSpectators(room) {
  return getRoomSpectators(room).map((client) => serializeCasualRoomParticipant(client, room.category));
}

function serializeBadukState(room) {
  return {
    captures: room.baduk?.captures ?? { black: 0, white: 0 },
    komi: BADUK_KOMI,
    passCount: room.baduk?.passCount ?? 0,
  };
}

function serializeDrawOffer(room) {
  if (!room.drawOffer) {
    return null;
  }
  return {
    fromColor: room.drawOffer.fromColor,
    fromUserId: room.drawOffer.fromUserId,
    fromName: room.drawOffer.fromName,
    createdAt: room.drawOffer.createdAt,
  };
}

async function applyRankedResult(room, result) {
  const participants = [];
  const moveCount = getRankedMoveCount(room);
  for (const [color, client] of Object.entries(room.players)) {
    const record = await store.ensureRankRecord(client.id, room.category, client.name);
    participants.push({ color, client, record });
  }
  invalidateRankingCache(room.category);

  const beforeEntries = new Map(
    participants.map(({ client }) => [
      client.id,
      getLeaderboardEntryBase(room.category, client.id),
    ]),
  );

  for (const { color, client, record } of participants) {
    const outcome = result.winner === "draw" ? "draw" : result.winner === color ? "win" : "loss";
    const playerEntry = beforeEntries.get(client.id) ?? makeUnrankedCurrent(room.category, client.id, EMPTY_ONLINE_USER_IDS);
    const opponent = participants.find((participant) => participant.client.id !== client.id);
    const opponentEntry = opponent
      ? beforeEntries.get(opponent.client.id) ?? makeUnrankedCurrent(room.category, opponent.client.id, EMPTY_ONLINE_USER_IDS)
      : null;
    await store.saveRankRecord(
      room.category,
      getNextRankRecord(record, {
        outcome,
        moveCount,
        endReason: result.endReason ?? "normal",
        opponentScore: getPlacementOpponentScore({ outcome, record, playerEntry, opponentEntry }),
      }),
    );
  }
  invalidateRankingCache(room.category);

  const promotions = {};
  const rankResults = {};
  for (const { client } of participants) {
    const beforeEntry = beforeEntries.get(client.id) ?? makeUnrankedCurrent(room.category, client.id, EMPTY_ONLINE_USER_IDS);
    const afterEntry = getLeaderboardEntryBase(room.category, client.id);
    const outcome = result.winner === "draw" ? "draw" : result.winner === room.colorsById[client.id] ? "win" : "loss";
    const placementCompleted = !beforeEntry.placement?.complete && Boolean(afterEntry.placement?.complete);
    rankResults[client.id] = {
      category: room.category,
      outcome,
      lpDelta: afterEntry.lp - beforeEntry.lp,
      previousLp: beforeEntry.lp,
      lp: afterEntry.lp,
      rank: afterEntry.rank,
      tier: afterEntry.tier,
      placement: afterEntry.placement,
      placementCompleted,
    };
    const beforeTierIndex = getTierIndex(beforeEntry.tier.name);
    const afterTierIndex = getTierIndex(afterEntry.tier.name);
    if (!placementCompleted && afterTierIndex !== beforeTierIndex) {
      promotions[client.id] = {
        category: room.category,
        fromTier: beforeEntry.tier,
        toTier: afterEntry.tier,
        direction: afterTierIndex > beforeTierIndex ? "promotion" : "demotion",
        previousLp: beforeEntry.lp,
        lp: afterEntry.lp,
        rank: afterEntry.rank,
      };
    }
  }
  return { promotions, rankResults };
}

function getNextRankRecord(record, { outcome, moveCount, endReason, opponentScore = 0 }) {
  const previousLossStreak = record.lossStreak ?? 0;
  const nextWinStreak = outcome === "win" ? (record.winStreak ?? 0) + 1 : 0;
  const nextLossStreak = outcome === "loss" ? previousLossStreak + 1 : 0;
  const baseRecord = {
    ...record,
    wins: record.wins + (outcome === "win" ? 1 : 0),
    draws: record.draws + (outcome === "draw" ? 1 : 0),
    losses: record.losses + (outcome === "loss" ? 1 : 0),
    winStreak: nextWinStreak,
    lossStreak: nextLossStreak,
    updatedAt: new Date().toISOString(),
  };

  if (!isPlacementComplete(record)) {
    const placementBaseLp = getPlacementBaseLpFromRecord(record);
    const placementRecord = {
      ...baseRecord,
      lp: placementBaseLp,
      placementGames: Math.min(PLACEMENT_MATCHES, (record.placementGames ?? 0) + 1),
      placementWins: (record.placementWins ?? 0) + (outcome === "win" ? 1 : 0),
      placementDraws: (record.placementDraws ?? 0) + (outcome === "draw" ? 1 : 0),
      placementLosses: (record.placementLosses ?? 0) + (outcome === "loss" ? 1 : 0),
      placementMoveScore:
        (record.placementMoveScore ?? 0) + getPlacementMoveScore({ outcome, moveCount, endReason }),
      placementOpponentScore: Math.min(
        PLACEMENT_OPPONENT_SCORE_CAP,
        (record.placementOpponentScore ?? 0) + Math.max(0, opponentScore),
      ),
      placementTotalMoves: (record.placementTotalMoves ?? 0) + Math.max(0, moveCount),
      placementComplete: false,
      placementBaseLp,
      placementPreviousLp: Math.max(0, record.placementPreviousLp ?? 0),
    };

    if (placementRecord.placementGames >= PLACEMENT_MATCHES) {
      placementRecord.placementComplete = true;
      placementRecord.lp = calculatePlacementLp(placementRecord);
    }

    return placementRecord;
  }

  const streakBonus =
    outcome === "win" && nextWinStreak >= 2
      ? Math.min(WIN_STREAK_BONUS_CAP, (nextWinStreak - 1) * WIN_STREAK_BONUS_STEP)
      : 0;
  const comebackBonus =
    outcome === "win" && previousLossStreak >= LOSS_STREAK_COMEBACK_THRESHOLD
      ? Math.min(
          LOSS_STREAK_COMEBACK_CAP,
          LOSS_STREAK_COMEBACK_BASE +
            (previousLossStreak - LOSS_STREAK_COMEBACK_THRESHOLD) * LOSS_STREAK_COMEBACK_STEP,
        )
      : 0;
  const delta =
    outcome === "win"
      ? RANK_WIN_LP + streakBonus + comebackBonus
      : outcome === "draw"
        ? RANK_DRAW_LP
        : RANK_LOSS_LP;

  return {
    ...baseRecord,
    lp: Math.max(0, record.lp + delta),
    placementComplete: true,
  };
}

function isPlacementComplete(record) {
  return Boolean(record.placementComplete);
}

function getPlacementBaseLp(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return 0;
  }
  return Math.min(PLACEMENT_MAX_LP, Math.max(0, Math.floor(number)));
}

function getPlacementBaseLpFromRecord(record) {
  if (record.placementBaseLp != null) {
    return getPlacementBaseLp(record.placementBaseLp);
  }
  if (record.placementPreviousLp != null) {
    return getPlacementBaseLp(Math.round(record.placementPreviousLp * PLACEMENT_PREVIOUS_SEASON_FACTOR));
  }
  return getPlacementBaseLp(record.lp ?? 0);
}

function calculatePlacementLp(record) {
  const games = Math.max(1, record.placementGames ?? PLACEMENT_MATCHES);
  const wins = Math.max(0, record.placementWins ?? 0);
  const draws = Math.max(0, record.placementDraws ?? 0);
  const losses = Math.max(0, record.placementLosses ?? 0);
  const winRate = wins / games;
  const outcomeScore = wins * 55 + draws * 22 - losses * 18;
  const rawLp =
    (record.placementBaseLp ?? 0) +
    outcomeScore +
    (record.placementMoveScore ?? 0) +
    Math.min(PLACEMENT_OPPONENT_SCORE_CAP, record.placementOpponentScore ?? 0) +
    getPlacementWinRateBonus(winRate);
  return Math.min(PLACEMENT_MAX_LP, Math.max(0, Math.round(rawLp)));
}

function getPlacementWinRateBonus(winRate) {
  if (winRate >= 1) {
    return 65;
  }
  if (winRate >= 5 / 6) {
    return 60;
  }
  if (winRate >= 4 / 6) {
    return 30;
  }
  if (winRate >= 0.5) {
    return 10;
  }
  return 0;
}

function getPlacementMoveScore({ outcome, moveCount, endReason }) {
  const moves = Math.max(0, moveCount);
  if (outcome === "draw") {
    if (moves <= 40) {
      return 4;
    }
    if (moves <= 80) {
      return 3;
    }
    return 2;
  }
  if (outcome === "loss") {
    if (moves <= 16) {
      return -8;
    }
    if (moves <= 24) {
      return -5;
    }
    if (moves <= 36) {
      return -2;
    }
    return 0;
  }

  if (endReason !== "normal" && moves < 20) {
    return 0;
  }
  if (moves <= 18) {
    return 20;
  }
  if (moves <= 28) {
    return 16;
  }
  if (moves <= 42) {
    return 11;
  }
  if (moves <= 60) {
    return 7;
  }
  if (moves <= 85) {
    return 4;
  }
  return 2;
}

function getPlacementOpponentScore({ outcome, record, playerEntry, opponentEntry }) {
  if (!opponentEntry) {
    return 0;
  }

  const baseTierIndex = getTierIndex(getTier(getPlacementBaseLpFromRecord(record)).name);
  const opponentTierIndex = getPlacementOpponentTierIndex(opponentEntry);
  const tierGap = opponentTierIndex - baseTierIndex;
  if (tierGap <= 0) {
    return 0;
  }

  const playerRankBonus =
    playerEntry?.rank && opponentEntry.rank && opponentEntry.rank < playerEntry.rank
      ? Math.min(12, Math.ceil((playerEntry.rank - opponentEntry.rank) / 25))
      : 0;
  const outcomeMultiplier = outcome === "win" ? 1 : outcome === "draw" ? 0.55 : 0.25;

  return Math.min(
    PLACEMENT_OPPONENT_TIER_BONUS_PER_MATCH_CAP,
    Math.round((tierGap * PLACEMENT_OPPONENT_TIER_BONUS_STEP + playerRankBonus) * outcomeMultiplier),
  );
}

function getPlacementOpponentTierIndex(entry) {
  if (!entry) {
    return 0;
  }
  if (entry.placement?.complete) {
    return getTierIndex(entry.tier.name);
  }
  return getMatchTierIndex(entry);
}

function getRankedMoveCount(room) {
  if (room.category === "gomoku" || room.category === "baduk") {
    return room.moves.length;
  }
  return room.chess.history().length;
}

async function recordFinishedMatch(room, result) {
  await store.recordMatch({
    id: room.id,
    category: room.category,
    mode: room.mode,
    blackUserId: room.players.black?.id ?? null,
    whiteUserId: room.players.white?.id ?? null,
    winner: result.winner,
    endReason: result.endReason ?? "normal",
    createdAt: room.createdAt,
    finishedAt: new Date().toISOString(),
  });
}

async function awardMatchCoins(room, result) {
  const rewardTable = MATCH_COIN_REWARDS[room.mode] ?? MATCH_COIN_REWARDS.casual;
  const rewards = {};
  for (const color of ["black", "white"]) {
    const player = room.players[color];
    if (!player?.id) {
      continue;
    }
    const outcome = result.winner === "draw" ? "draw" : result.winner === color ? "win" : "loss";
    const coins = rewardTable[outcome] ?? 0;
    if (coins > 0) {
      await store.grantCurrency(player.id, {
        coins,
        reason: `match_${room.mode}_${outcome}`,
      });
      await sendShopUpdate(player.id);
      rewards[player.id] = { coins, credits: 0, outcome };
    }
  }
  return rewards;
}

async function sendShopUpdate(userId) {
  const shop = await getShopState(userId);
  for (const client of clients.values()) {
    if (client.id === userId && client.ws.readyState === WebSocket.OPEN) {
      send(client.ws, { type: "shop", shop });
    }
  }
}

function broadcastLobby() {
  if (lobbyBroadcastScheduled) {
    return;
  }
  lobbyBroadcastScheduled = true;
  setImmediate(() => {
    lobbyBroadcastScheduled = false;
    flushLobbyBroadcast();
  });
}

function flushLobbyBroadcast() {
  const onlineUserIds = getOnlineUserIds();
  const rankingContext = createRankingSnapshotContext(onlineUserIds);
  const casualRooms = getCasualRoomSnapshot(onlineUserIds);
  const rankedActivity = getRankedActivitySnapshot();
  const onlineCount = onlineUserIds.size;
  const rankingsByUserId = new Map();
  const lobbyChatByUserId = new Map();

  for (const client of clients.values()) {
    if (client.id && client.ws.readyState === WebSocket.OPEN) {
      if (!rankingsByUserId.has(client.id)) {
        rankingsByUserId.set(client.id, getRankingsFor(client.id, onlineUserIds, rankingContext));
      }
      if (!lobbyChatByUserId.has(client.id)) {
        lobbyChatByUserId.set(client.id, getLobbyChatSnapshot(client.id));
      }
      send(client.ws, {
        type: "lobby",
        rankings: rankingsByUserId.get(client.id),
        lobbyChat: lobbyChatByUserId.get(client.id),
        casualRooms,
        rankedActivity,
        onlineCount,
      });
    }
  }
}

function broadcastLobbyChat(chatMessage) {
  for (const client of clients.values()) {
    if (!client.id || client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    if (client.id !== chatMessage.userId && store.hasBlockBetween(client.id, chatMessage.userId)) {
      continue;
    }
    send(client.ws, {
      type: "lobbyChat",
      message: chatMessage,
    });
  }
}

function notifyFriendshipChanged(friendship) {
  for (const client of clients.values()) {
    if (!client.id || client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    const isRequester = client.id === friendship.requesterUserId;
    const isAddressee = client.id === friendship.addresseeUserId;
    if (!isRequester && !isAddressee) {
      continue;
    }
    const otherUserId = isRequester ? friendship.addresseeUserId : friendship.requesterUserId;
    const otherUser = data.users[otherUserId];
    if (!otherUser) {
      continue;
    }
    send(client.ws, {
      type: "friendship",
      profile: buildPublicProfile(otherUser, { compact: true, viewerId: client.id }),
      message: getFriendshipNotice(client.id, friendship),
    });
  }
}

function notifyFriendshipRemoved(userId, friendUserId) {
  for (const client of clients.values()) {
    if (client.id !== userId && client.id !== friendUserId) {
      continue;
    }
    const otherUserId = client.id === userId ? friendUserId : userId;
    const otherUser = data.users[otherUserId];
    if (!client.user || !otherUser || client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    send(client.ws, {
      type: "friendship",
      profile: buildPublicProfile(otherUser, { compact: true, viewerId: client.id }),
      message: "친구가 삭제되었습니다.",
    });
  }
}

function getFriendshipNotice(viewerId, friendship) {
  if (friendship.status === "accepted") {
    return "친구가 되었습니다.";
  }
  return viewerId === friendship.requesterUserId
    ? "친구 요청을 보냈습니다."
    : "새 친구 요청이 도착했습니다.";
}

function notifyDirectMessage(message) {
  for (const client of clients.values()) {
    if (client.id !== message.receiverUserId || client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }
    send(client.ws, {
      type: "directMessage",
      message: serializeDirectMessage(message),
    });
  }
}

function serializeDirectMessage(message) {
  return {
    id: message.id,
    senderUserId: message.senderUserId,
    receiverUserId: message.receiverUserId,
    senderNickname: message.senderNickname,
    receiverNickname: message.receiverNickname,
    body: message.body,
    createdAt: message.createdAt,
  };
}

function getLobbyChatSnapshot(viewerId) {
  return (data.lobbyChat ?? []).filter(
    (message) => message.userId === viewerId || !store.hasBlockBetween(viewerId, message.userId),
  );
}

function getOnlineUserCount() {
  return getOnlineUserIds().size;
}

function getOperationalHealth() {
  const memory = process.memoryUsage();
  return {
    online: getOnlineUserCount(),
    socketConnections: clients.size,
    rooms: rooms.size,
    casualRooms: casualRooms.size,
    queues: getQueueDepthSnapshot(),
    rankedActivity: getRankedActivitySnapshot(),
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: {
      rss: Math.round(memory.rss / 1024 / 1024),
      heapUsed: Math.round(memory.heapUsed / 1024 / 1024),
      heapTotal: Math.round(memory.heapTotal / 1024 / 1024),
    },
  };
}

function getQueueDepthSnapshot() {
  return Object.fromEntries(
    GAME_CATEGORIES.map((category) => {
      const key = `${category}:ranked`;
      const queue = queues.get(key) ?? [];
      const waiting = queue.filter((client) => isQueuedClientActive(client, key)).length;
      return [category, { rankedWaiting: waiting }];
    }),
  );
}

function getOnlineUserIds() {
  const userIds = new Set();
  for (const client of clients.values()) {
    if (client.user && client.ws.readyState === WebSocket.OPEN) {
      userIds.add(client.id);
    }
  }
  return userIds;
}

function send(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) {
    return false;
  }

  const body = JSON.stringify(payload);
  if (ws.bufferedAmount + Buffer.byteLength(body) > MAX_WS_BUFFERED_AMOUNT) {
    ws.close(1013, "Connection too slow");
    return false;
  }

  ws.send(body, (error) => {
    if (error && ws.readyState === WebSocket.OPEN) {
      ws.close(1011, "Send failed");
    }
  });
  return true;
}

function allowMessage(client) {
  const now = Date.now();
  client.messageTimes = client.messageTimes.filter((time) => now - time < 10_000);
  client.messageTimes.push(now);
  return client.messageTimes.length <= 45;
}

function allowChat(client) {
  const now = Date.now();
  client.chatTimes = client.chatTimes.filter((time) => now - time < 10_000);
  client.chatTimes.push(now);
  return client.chatTimes.length <= 8;
}

function sanitizeChatBody(value) {
  const raw = typeof value === "string" ? value : "";
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_BODY_LIMIT);
}

function getRankingsFor(playerId, onlineUserIds = getOnlineUserIds(), rankingContext = null) {
  if (rankingContext) {
    return rankingContext.getForPlayer(playerId);
  }
  return Object.fromEntries(
    GAME_CATEGORIES.map((category) => [category, getRankingSnapshot(category, playerId, onlineUserIds)]),
  );
}

function createRankingSnapshotContext(onlineUserIds = getOnlineUserIds()) {
  const sharedByCategory = new Map(
    GAME_CATEGORIES.map((category) => [category, getSharedRankingSnapshot(category, onlineUserIds)]),
  );
  const rankingsByPlayerId = new Map();
  return {
    getForPlayer(playerId) {
      if (!rankingsByPlayerId.has(playerId)) {
        rankingsByPlayerId.set(
          playerId,
          Object.fromEntries(
            GAME_CATEGORIES.map((category) => [
              category,
              getRankingSnapshot(category, playerId, onlineUserIds, sharedByCategory.get(category)),
            ]),
          ),
        );
      }
      return rankingsByPlayerId.get(playerId);
    },
  };
}

function getRankingSnapshot(category, playerId, onlineUserIds = getOnlineUserIds(), sharedSnapshot = null) {
  const base = sharedSnapshot ?? getSharedRankingSnapshot(category, onlineUserIds);
  const current = getLeaderboardEntry(category, playerId, onlineUserIds);
  return {
    ...base,
    current,
  };
}

function getSharedRankingSnapshot(category, onlineUserIds = getOnlineUserIds()) {
  const leaderboardData = getLeaderboardData(category);
  return {
    season: store.getRankSeason(),
    leaderboard: leaderboardData.top100.map((entry) => withOnlineStatus(entry, onlineUserIds)),
    cutlines: leaderboardData.cutlines,
    distribution: leaderboardData.distribution,
    pointLabel: POINT_LABEL,
  };
}

function getCasualRoomSnapshot(onlineUserIds = getOnlineUserIds()) {
  const snapshot = Object.fromEntries(GAME_CATEGORIES.map((category) => [category, []]));
  const now = Date.now();
  for (const room of casualRooms.values()) {
    const host = findWaitingCasualRoomHost(room.hostId, room.id);
    if (!host || host.ws.readyState !== WebSocket.OPEN || host.roomId) {
      casualRooms.delete(room.id);
      continue;
    }
    const participants = [serializeCasualRoomParticipant(host, room.category, onlineUserIds)];
    snapshot[room.category].push({
      id: room.id,
      category: room.category,
      status: "waiting",
      hostId: room.hostId,
      hostName: room.hostName,
      ageSeconds: Math.max(0, Math.floor((now - room.createdAt) / 1000)),
      playerCount: participants.length,
      capacity: 2,
      participants,
      spectatorCount: 0,
      spectators: [],
    });
  }
  for (const room of rooms.values()) {
    if (room.mode !== "casual" || room.finished) {
      continue;
    }
    const participants = Object.values(room.players)
      .filter((client) => client?.ws.readyState === WebSocket.OPEN)
      .map((client) => serializeCasualRoomParticipant(client, room.category, onlineUserIds));
    const primaryPlayer = room.players.black ?? room.players.white;
    const primaryParticipant = participants[0];
    const spectators = getRoomSpectators(room).map((client) =>
      serializeCasualRoomParticipant(client, room.category, onlineUserIds),
    );
    snapshot[room.category].push({
      id: room.id,
      category: room.category,
      status: "playing",
      hostId: primaryPlayer?.id ?? primaryParticipant?.id ?? room.id,
      hostName: primaryPlayer?.name ?? primaryParticipant?.name ?? "Player",
      ageSeconds: getRoomAgeSeconds(room.createdAt, now),
      playerCount: participants.length,
      capacity: 2,
      participants,
      spectatorCount: spectators.length,
      spectators,
    });
  }
  for (const category of Object.keys(snapshot)) {
    snapshot[category].sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === "waiting" ? -1 : 1;
      }
      return b.ageSeconds - a.ageSeconds;
    });
  }
  return snapshot;
}

function getRankedActivitySnapshot() {
  const snapshot = Object.fromEntries(
    GAME_CATEGORIES.map((category) => [category, { rooms: 0, players: 0, waiting: 0 }]),
  );
  for (const room of rooms.values()) {
    if (room.mode !== "ranked" || room.finished) {
      continue;
    }
    const category = room.category;
    snapshot[category].rooms += 1;
    snapshot[category].players += Object.values(room.players).filter(Boolean).length;
  }
  for (const category of GAME_CATEGORIES) {
    const queue = queues.get(`${category}:ranked`) ?? [];
    snapshot[category].waiting = queue.filter(
      (client) => client.ws.readyState === WebSocket.OPEN && !client.roomId && client.queueKey === `${category}:ranked`,
    ).length;
  }
  return snapshot;
}

function serializeCasualRoomParticipant(client, category, onlineUserIds = getOnlineUserIds()) {
  const entry = getLeaderboardEntry(category, client.id, onlineUserIds);
  return {
    id: client.id,
    name: client.name,
    tier: entry.tier.name,
    rank: entry.rank,
    lp: entry.lp,
  };
}

function getRoomAgeSeconds(createdAt, now = Date.now()) {
  const createdTime = typeof createdAt === "number" ? createdAt : Date.parse(createdAt);
  if (!Number.isFinite(createdTime)) {
    return 0;
  }
  return Math.max(0, Math.floor((now - createdTime) / 1000));
}

function findWaitingCasualRoomHost(playerId, roomId) {
  for (const client of clients.values()) {
    if (
      client.id === playerId &&
      client.waitingRoomId === roomId &&
      client.ws.readyState === WebSocket.OPEN &&
      !client.roomId
    ) {
      return client;
    }
  }
  return null;
}

function findRankedOpponentIndex(client, queue, category, queueKey) {
  let bestMatch = null;

  for (let index = 0; index < queue.length; index += 1) {
    const candidate = queue[index];
    if (!isRankedCandidateReachable(client, candidate, queueKey)) {
      continue;
    }

    const evaluation = evaluateRankedMatch(client, candidate, category);
    if (!evaluation.allowed) {
      continue;
    }

    if (
      !bestMatch ||
      evaluation.score < bestMatch.evaluation.score ||
      (evaluation.score === bestMatch.evaluation.score &&
        getQueueJoinedAt(candidate) < getQueueJoinedAt(bestMatch.candidate))
    ) {
      bestMatch = { index, candidate, evaluation };
    }
  }

  return bestMatch?.index ?? -1;
}

function isRankedCandidateReachable(client, candidate, queueKey) {
  return (
    candidate &&
    candidate !== client &&
    candidate.id !== client.id &&
    candidate.user &&
    candidate.queueKey === queueKey &&
    !candidate.roomId &&
    !candidate.waitingRoomId &&
    !candidate.spectatingRoomId &&
    candidate.ws.readyState === WebSocket.OPEN &&
    !store.hasBlockBetween(client.id, candidate.id)
  );
}

function evaluateRankedMatch(a, b, category) {
  const aEntry = getLeaderboardEntryBase(category, a.id);
  const bEntry = getLeaderboardEntryBase(category, b.id);
  const aPlacement = isPlacementEntry(aEntry);
  const bPlacement = isPlacementEntry(bEntry);
  const waitMs = getRankedMatchWaitMs(a, b);
  const aProfile = getMatchmakingProfile(aEntry, waitMs);
  const bProfile = getMatchmakingProfile(bEntry, waitMs);
  const tierGap = Math.abs(aProfile.tierIndex - bProfile.tierIndex);
  const ratingDiff = Math.abs(aProfile.rating - bProfile.rating);

  let allowed = false;
  if (aPlacement || bPlacement) {
    allowed = canPlacementRankedMatch(aEntry, bEntry, { aPlacement, bPlacement }, waitMs);
  } else {
    allowed =
      tierGap <= getAllowedRankedTierGap(aEntry, bEntry, aProfile, bProfile, waitMs) &&
      ratingDiff <= getAllowedRankedLpGap(waitMs);
  }

  const placementPenalty = aPlacement === bPlacement ? 0 : RANKED_MATCH_PLACEMENT_PENALTY;
  const waitCredit = Math.min(90, waitMs / 1000);
  return {
    allowed,
    score: ratingDiff + tierGap * 110 + placementPenalty - waitCredit,
    tierGap,
    ratingDiff,
    waitMs,
  };
}

function getAllowedRankedTierGap(aEntry, bEntry, aProfile, bProfile, waitMs) {
  const lowerEntry =
    aProfile.tierIndex < bProfile.tierIndex
      ? aEntry
      : bProfile.tierIndex < aProfile.tierIndex
        ? bEntry
        : aProfile.rating <= bProfile.rating
          ? aEntry
          : bEntry;
  const streakGap =
    (lowerEntry.winStreak ?? 0) >= RANKED_STREAK_WIDE_MATCH_THRESHOLD
      ? RANKED_STREAK_TIER_GAP
      : RANKED_BASE_TIER_GAP;
  const waitGap = waitMs >= RANKED_MATCH_LONG_WAIT_MS ? RANKED_STREAK_TIER_GAP : RANKED_BASE_TIER_GAP;
  return Math.max(streakGap, waitGap);
}

function getAllowedRankedLpGap(waitMs) {
  const widenSteps = getRankedMatchWidenSteps(waitMs);
  return Math.min(
    RANKED_MATCH_MAX_LP_GAP,
    RANKED_MATCH_INITIAL_LP_GAP + widenSteps * RANKED_MATCH_LP_GAP_STEP,
  );
}

function getRankedMatchWidenSteps(waitMs) {
  return Math.max(0, Math.floor(Math.max(0, waitMs) / RANKED_MATCH_WIDEN_INTERVAL_MS));
}

function getRankedMatchWaitMs(a, b) {
  return Math.max(getRankedQueueWaitMs(a), getRankedQueueWaitMs(b));
}

function getRankedQueueWaitMs(client, now = Date.now()) {
  const joinedAt = getQueueJoinedAt(client);
  return joinedAt > 0 ? Math.max(0, now - joinedAt) : 0;
}

function getQueueJoinedAt(client) {
  return Number.isFinite(client?.queueJoinedAt) ? client.queueJoinedAt : 0;
}

function getMatchmakingProfile(entry, waitMs = 0) {
  if (isPlacementEntry(entry)) {
    const range = getPlacementMatchRange(entry, waitMs);
    return {
      placement: true,
      tierIndex: getPlacementProvisionalTierIndex(entry),
      rating: getPlacementMatchRating(entry),
      minTierIndex: range.min,
      maxTierIndex: range.max,
    };
  }

  return {
    placement: false,
    tierIndex: getMatchTierIndex(entry),
    rating: Math.max(0, entry?.lp ?? 0),
  };
}

function getPlacementMatchRating(entry) {
  const placement = entry?.placement ?? getPlacementSummary(entry ?? {});
  const games = Math.max(0, placement.games ?? 0);
  const wins = Math.max(0, placement.wins ?? 0);
  const draws = Math.max(0, placement.draws ?? 0);
  const losses = Math.max(0, placement.losses ?? 0);
  const winRateBonus = games > 0 ? Math.round(getPlacementWinRateBonus(wins / games) * 0.6) : 0;
  const raw =
    getPlacementBaseLpForEntry(entry) +
    wins * 70 +
    draws * 30 -
    losses * 26 +
    Math.max(-30, placement.moveScore ?? 0) +
    Math.min(PLACEMENT_OPPONENT_SCORE_CAP, Math.max(0, placement.opponentScore ?? 0)) +
    winRateBonus;
  return Math.min(PLACEMENT_MAX_LP, Math.max(0, Math.round(raw)));
}

function getPlacementBaseLpForEntry(entry) {
  if (entry?.placement?.baseLp != null) {
    return getPlacementBaseLp(entry.placement.baseLp);
  }
  return getPlacementBaseLpFromRecord(entry ?? {});
}

function canRankedMatch(a, b, category) {
  return evaluateRankedMatch(a, b, category).allowed;
}

function canPlacementRankedMatch(aEntry, bEntry, { aPlacement, bPlacement }, waitMs = 0) {
  if (aPlacement && bPlacement) {
    const aRange = getPlacementMatchRange(aEntry, waitMs);
    const bRange = getPlacementMatchRange(bEntry, waitMs);
    return rangesOverlap(aRange, bRange);
  }

  const placementEntry = aPlacement ? aEntry : bEntry;
  const placedEntry = aPlacement ? bEntry : aEntry;
  const placedTierIndex = getMatchTierIndex(placedEntry);
  const placementRange = getPlacementMatchRange(placementEntry, waitMs);
  return placedTierIndex >= placementRange.min && placedTierIndex <= placementRange.max;
}

function rangesOverlap(a, b) {
  return a.min <= b.max && b.min <= a.max;
}

function isPlacementEntry(entry) {
  return Boolean(entry?.placement && !entry.placement.complete);
}

function getPlacementMatchRange(entry, waitMs = 0) {
  const previousTierRange = getHighPreviousPlacementMatchRange(entry);
  if (previousTierRange) {
    return previousTierRange;
  }

  const bronzeIndex = getTierIndex("Bronze");
  const emeraldIndex = getTierIndex("Emerald");
  const provisionalIndex = getPlacementProvisionalTierIndex(entry);
  const widenSteps = getRankedMatchWidenSteps(waitMs);
  const backfillExtra = Math.min(1, widenSteps);
  const forwardExtra = Math.min(PLACEMENT_LOW_POOL_EXTRA_GAP, widenSteps);
  return {
    min: Math.max(bronzeIndex, provisionalIndex - PLACEMENT_MATCH_BACKTRACK_GAP - backfillExtra),
    max: Math.min(emeraldIndex, provisionalIndex + forwardExtra),
  };
}

function getHighPreviousPlacementMatchRange(entry) {
  const previousTierIndex = getPlacementPreviousTierIndex(entry);
  const diamondIndex = getTierIndex(PLACEMENT_HIGH_PREVIOUS_TIER_NAME);
  if (previousTierIndex < diamondIndex) {
    return null;
  }

  return {
    min: Math.max(getTierIndex("Bronze"), previousTierIndex - PLACEMENT_HIGH_PREVIOUS_TIER_GAP),
    max: Math.min(getTierIndex("Pro"), previousTierIndex + PLACEMENT_HIGH_PREVIOUS_TIER_GAP),
  };
}

function getPlacementPreviousTierIndex(entry) {
  const previousLp = Math.max(0, entry?.placement?.previousLp ?? entry?.placementPreviousLp ?? 0);
  if (previousLp <= 0) {
    return getTierIndex(UNRANKED_TIER.name);
  }
  return getTierIndex(getTierByRawLp(previousLp).name);
}

function getPlacementProvisionalTierIndex(entry) {
  const bronzeIndex = getTierIndex("Bronze");
  const emeraldIndex = getTierIndex("Emerald");
  const placement = entry?.placement ?? getPlacementSummary(entry ?? {});
  const wins = Math.max(0, placement.wins ?? 0);
  const draws = Math.max(0, placement.draws ?? 0);
  const losses = Math.max(0, placement.losses ?? 0);
  const baseLpBoost = Math.floor(Math.max(0, placement.baseLp ?? 0) / 100);
  const opponentBoost = Math.floor(
    Math.max(0, placement.opponentScore ?? 0) / PLACEMENT_OPPONENT_SCORE_MATCH_STEP,
  );
  const moveBoost = Math.floor(Math.max(0, placement.moveScore ?? 0) / 24);
  const lossPenalty = Math.floor(losses / 2);
  const streakBoost =
    (entry?.winStreak ?? 0) >= PLACEMENT_STREAK_MATCH_THRESHOLD ? PLACEMENT_STREAK_MATCH_BONUS : 0;
  const performanceBoost =
    wins + Math.floor(draws / 2) + baseLpBoost + opponentBoost + moveBoost + streakBoost - lossPenalty;
  return Math.min(emeraldIndex, Math.max(bronzeIndex, bronzeIndex + performanceBoost));
}

function getTierByRawLp(lp) {
  return TIERS.reduce((current, tier) => (lp >= tier.min ? tier : current), TIERS[0]);
}

function getTierIndex(name) {
  return Math.max(0, RANK_SYSTEM_TIERS.findIndex((tier) => tier.name === name));
}

function getDisplayTier(entry, rank = Number.POSITIVE_INFINITY) {
  if (entry?.placement && !entry.placement.complete) {
    return UNRANKED_TIER;
  }
  return getTier(entry?.lp ?? 0, rank);
}

function getMatchTierIndex(entry) {
  if (isPlacementEntry(entry)) {
    return getTierIndex(UNRANKED_TIER.name);
  }
  return getTierIndex(getTier(entry?.lp ?? 0, entry?.rank ?? Number.POSITIVE_INFINITY).name);
}

function getLeaderboardData(category) {
  const seasonId = store.getRankSeason().id;
  const cached = leaderboardCache.get(category);
  if (cached && cached.version === leaderboardCacheVersion && cached.seasonId === seasonId) {
    return cached;
  }

  const humans = Object.values(data.players[category] ?? {});
  const rows = humans
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      lp: entry.lp,
      wins: entry.wins,
      draws: entry.draws,
      losses: entry.losses,
      winStreak: entry.winStreak ?? 0,
      lossStreak: entry.lossStreak ?? 0,
      placement: getPlacementSummary(entry),
    }))
    .sort((a, b) => {
      const aUnranked = !a.placement.complete;
      const bUnranked = !b.placement.complete;
      if (aUnranked !== bUnranked) {
        return aUnranked ? 1 : -1;
      }
      if (b.lp !== a.lp) {
        return b.lp - a.lp;
      }
      if (b.wins !== a.wins) {
        return b.wins - a.wins;
      }
      return a.losses - b.losses;
    });

  const rankedRows = rows.map((entry, index) => ({
    ...entry,
    rank: index + 1,
    tier: getDisplayTier(entry, index + 1),
  }));
  const leaderboardData = {
    version: leaderboardCacheVersion,
    seasonId,
    rows: rankedRows,
    top100: rankedRows.slice(0, 100),
    byId: new Map(rankedRows.map((entry) => [entry.id, entry])),
    cutlines: getCutlines(rankedRows),
    distribution: getDistribution(rankedRows),
  };
  leaderboardCache.set(category, leaderboardData);
  return leaderboardData;
}

function getLeaderboardEntryBase(category, playerId) {
  const leaderboardData = getLeaderboardData(category);
  return leaderboardData.byId.get(playerId) ?? makeUnrankedCurrent(category, playerId, EMPTY_ONLINE_USER_IDS);
}

function getLeaderboardEntry(category, playerId, onlineUserIds = getOnlineUserIds()) {
  const entry = getLeaderboardEntryBase(category, playerId);
  return withOnlineStatus(entry, onlineUserIds);
}

function getFullLeaderboard(category) {
  const onlineUserIds = getOnlineUserIds();
  return getLeaderboardData(category).rows.map((entry) => withOnlineStatus(entry, onlineUserIds));
}

function withOnlineStatus(entry, onlineUserIds = getOnlineUserIds()) {
  return {
    ...entry,
    online: onlineUserIds.has(entry.id),
  };
}

function makeUnrankedCurrent(category, playerId, onlineUserIds = getOnlineUserIds()) {
  const user = data.users[playerId];
  const record = data.players[category]?.[playerId] ?? {
    id: playerId,
    name: user?.nickname ?? "You",
    lp: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    winStreak: 0,
    lossStreak: 0,
  };
  const placement = getPlacementSummary(record);
  const rank = getLeaderboardData(category).rows.length + 1;
  return {
    ...record,
    rank,
    tier: getDisplayTier({ ...record, placement }, rank),
    placement,
    online: onlineUserIds.has(playerId),
  };
}

function getPlacementSummary(record) {
  const games = Math.min(PLACEMENT_MATCHES, Math.max(0, record.placementGames ?? 0));
  const complete = Boolean(record.placementComplete);
  return {
    games,
    required: PLACEMENT_MATCHES,
    remaining: complete ? 0 : Math.max(0, PLACEMENT_MATCHES - games),
    complete,
    wins: Math.max(0, record.placementWins ?? 0),
    draws: Math.max(0, record.placementDraws ?? 0),
    losses: Math.max(0, record.placementLosses ?? 0),
    moveScore: record.placementMoveScore ?? 0,
    opponentScore: Math.min(PLACEMENT_OPPONENT_SCORE_CAP, Math.max(0, record.placementOpponentScore ?? 0)),
    totalMoves: record.placementTotalMoves ?? 0,
    baseLp: record.placementBaseLp ?? 0,
    previousLp: record.placementPreviousLp ?? 0,
    maxLp: PLACEMENT_MAX_LP,
  };
}

function getCutlines(leaderboard) {
  const byName = new Map(TIERS.map((tier) => [tier.name, tier.min]));
  const placedLeaderboard = leaderboard.filter((entry) => entry.tier.name !== UNRANKED_TIER.name);
  const gmEntry = placedLeaderboard[GRANDMASTER_LIMIT - 1];
  const challengerEntry = placedLeaderboard[CHALLENGER_LIMIT - 1];
  const proEntry = placedLeaderboard[PRO_LIMIT - 1];
  byName.set("Grandmaster", Math.max(700, gmEntry?.lp ?? 700));
  byName.set("Challenger", Math.max(800, challengerEntry?.lp ?? 800));
  byName.set("Pro", Math.max(900, proEntry?.lp ?? 900));
  return TIERS.map((tier) => ({
    name: tier.name,
    lp: byName.get(tier.name) ?? tier.min,
    accent: tier.accent,
  }));
}

function getDistribution(leaderboard) {
  const counts = new Map(RANK_SYSTEM_TIERS.map((tier) => [tier.name, 0]));
  for (const entry of leaderboard) {
    counts.set(entry.tier.name, (counts.get(entry.tier.name) ?? 0) + 1);
  }
  return RANK_SYSTEM_TIERS.map((tier) => ({
    name: tier.name,
    count: counts.get(tier.name) ?? 0,
    accent: tier.accent,
  }));
}

function getTier(lp, rank = Number.POSITIVE_INFINITY) {
  if (lp >= 900 && rank <= PRO_LIMIT) {
    return getTierByName("Pro");
  }
  if (lp >= 800 && rank <= CHALLENGER_LIMIT) {
    return getTierByName("Challenger");
  }
  if (lp >= 700 && rank <= GRANDMASTER_LIMIT) {
    return getTierByName("Grandmaster");
  }
  if (lp >= 600) {
    return getTierByName("Master");
  }
  return TIERS.filter((tier) => tier.min < 600).reduce(
    (current, tier) => (lp >= tier.min ? tier : current),
    TIERS[0],
  );
}

function getTierByName(name) {
  return RANK_SYSTEM_TIERS.find((tier) => tier.name === name) ?? TIERS[0];
}

function coerceUserId(value) {
  const raw = typeof value === "string" ? value : "";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || null;
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

function isCategory(value) {
  return GAME_CATEGORIES.includes(value);
}

function isMode(value) {
  return value === "casual" || value === "ranked";
}

function isChessSquare(value) {
  return typeof value === "string" && /^[a-h][1-8]$/.test(value);
}

function createEmptyGomokuBoard() {
  return createEmptyBoard(BOARD_SIZE);
}

function createEmptyBoard(size) {
  return Array.from({ length: size }, () => Array(size).fill(null));
}

function createBadukState() {
  return {
    captures: { black: 0, white: 0 },
    passCount: 0,
    previousBoardKey: null,
  };
}

function cloneGomokuBoard(board) {
  return board.map((row) => [...row]);
}

function cloneBoard(board) {
  return board.map((row) => [...row]);
}

function isInside(row, col) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

function isInsideBoard(board, row, col) {
  return row >= 0 && row < board.length && col >= 0 && col < (board[row]?.length ?? 0);
}

function countDirection(board, row, col, dr, dc, color) {
  let count = 0;
  let nextRow = row + dr;
  let nextCol = col + dc;
  while (isInside(nextRow, nextCol) && board[nextRow][nextCol] === color) {
    count += 1;
    nextRow += dr;
    nextCol += dc;
  }
  return count;
}

function lineLength(board, row, col, dr, dc, color) {
  return (
    1 +
    countDirection(board, row, col, dr, dc, color) +
    countDirection(board, row, col, -dr, -dc, color)
  );
}

function hasExactFive(board, row, col, color) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) === 5);
}

function hasOverline(board, row, col, color) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) > 5);
}

function hasFiveOrMore(board, row, col, color) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) >= 5);
}

function evaluateGomokuResult(board, row, col, color) {
  const won = color === "black" ? hasExactFive(board, row, col, color) : hasFiveOrMore(board, row, col, color);
  if (won) {
    return {
      winner: color,
      title: `${formatPlayer(color)} 승리`,
      detail: color === "black" ? "정확한 5목을 완성했습니다." : "5목 이상을 완성했습니다.",
    };
  }

  if (board.every((boardRow) => boardRow.every(Boolean))) {
    return {
      winner: "draw",
      title: "무승부",
      detail: "보드가 모두 채워졌습니다.",
    };
  }

  return null;
}

function applyBadukMove(room, color, row, col) {
  if (!Number.isInteger(row) || !Number.isInteger(col) || !isInsideBoard(room.board, row, col)) {
    return { ok: false, message: "둘 수 없는 자리입니다." };
  }
  if (room.board[row][col]) {
    return { ok: false, message: "이미 돌이 놓인 자리입니다." };
  }

  const opponent = getOppositeColor(color);
  const beforeKey = getBoardKey(room.board);
  const nextBoard = cloneBoard(room.board);
  nextBoard[row][col] = color;
  let captures = 0;
  const checkedOpponentGroups = new Set();

  for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (!isInsideBoard(nextBoard, nextRow, nextCol) || nextBoard[nextRow][nextCol] !== opponent) {
      continue;
    }
    const group = getBadukGroup(nextBoard, nextRow, nextCol);
    const groupKey = group.stones.map((stone) => `${stone.row}:${stone.col}`).sort().join("|");
    if (checkedOpponentGroups.has(groupKey)) {
      continue;
    }
    checkedOpponentGroups.add(groupKey);
    if (group.liberties.size === 0) {
      captures += group.stones.length;
      for (const stone of group.stones) {
        nextBoard[stone.row][stone.col] = null;
      }
    }
  }

  const ownGroup = getBadukGroup(nextBoard, row, col);
  if (ownGroup.liberties.size === 0) {
    return { ok: false, message: "자살수는 둘 수 없습니다." };
  }

  const nextKey = getBoardKey(nextBoard);
  if (room.baduk?.previousBoardKey && nextKey === room.baduk.previousBoardKey) {
    return { ok: false, message: "패 규칙상 바로 되돌릴 수 없습니다." };
  }

  room.board = nextBoard;
  room.baduk.previousBoardKey = beforeKey;
  room.baduk.captures[color] = (room.baduk.captures[color] ?? 0) + captures;
  return { ok: true, captures };
}

function getBadukGroup(board, startRow, startCol) {
  const color = board[startRow]?.[startCol] ?? null;
  const stones = [];
  const liberties = new Set();
  const visited = new Set();
  const stack = [{ row: startRow, col: startCol }];

  while (stack.length) {
    const point = stack.pop();
    const key = `${point.row}:${point.col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);
    stones.push(point);

    for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
      const row = point.row + dr;
      const col = point.col + dc;
      if (!isInsideBoard(board, row, col)) {
        continue;
      }
      if (board[row][col] === null) {
        liberties.add(`${row}:${col}`);
      } else if (board[row][col] === color) {
        stack.push({ row, col });
      }
    }
  }

  return { stones, liberties };
}

function evaluateBadukResult(board) {
  const score = calculateBadukScore(board);
  if (score.black > score.white) {
    return {
      winner: "black",
      title: "흑 승",
      detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
      badukScore: score,
    };
  }

  return {
    winner: "white",
    title: "백 승",
    detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
    badukScore: score,
  };
}

function calculateBadukScore(board) {
  let black = 0;
  let white = BADUK_KOMI;
  const visited = new Set();

  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      const stone = board[row][col];
      if (stone === "black") {
        black += 1;
        continue;
      }
      if (stone === "white") {
        white += 1;
        continue;
      }

      const key = `${row}:${col}`;
      if (visited.has(key)) {
        continue;
      }
      const territory = collectBadukTerritory(board, row, col, visited);
      if (territory.borderColors.size === 1) {
        const owner = [...territory.borderColors][0];
        if (owner === "black") {
          black += territory.points;
        } else if (owner === "white") {
          white += territory.points;
        }
      }
    }
  }

  return { black, white, komi: BADUK_KOMI };
}

function collectBadukTerritory(board, startRow, startCol, visited) {
  const stack = [{ row: startRow, col: startCol }];
  const borderColors = new Set();
  let points = 0;

  while (stack.length) {
    const point = stack.pop();
    const key = `${point.row}:${point.col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);
    points += 1;

    for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
      const row = point.row + dr;
      const col = point.col + dc;
      if (!isInsideBoard(board, row, col)) {
        continue;
      }
      const value = board[row][col];
      if (value === null) {
        stack.push({ row, col });
      } else {
        borderColors.add(value);
      }
    }
  }

  return { points, borderColors };
}

function getBoardKey(board) {
  return board.map((row) => row.map((cell) => (cell ? cell[0] : ".")).join("")).join("/");
}

function getOppositeColor(color) {
  return color === "black" ? "white" : "black";
}

function getForbiddenReason(board, row, col) {
  if (board[row][col]) {
    return null;
  }

  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = "black";

  if (hasExactFive(nextBoard, row, col, "black")) {
    return null;
  }

  if (hasOverline(nextBoard, row, col, "black")) {
    return "흑 장목 금수: 6목 이상은 둘 수 없습니다.";
  }

  if (countFourThreats(nextBoard, row, col) >= 2) {
    return "흑 4-4 금수: 두 개 이상의 4를 동시에 만들 수 없습니다.";
  }

  if (countOpenThrees(nextBoard, row, col) >= 2) {
    return "흑 3-3 금수: 두 개 이상의 열린 3을 동시에 만들 수 없습니다.";
  }

  return null;
}

function countFourThreats(board, row, col) {
  return DIRECTIONS.filter(([dr, dc]) => hasFourThreatInDirection(board, row, col, dr, dc)).length;
}

function hasFourThreatInDirection(board, row, col, dr, dc) {
  for (let offset = -4; offset <= 4; offset += 1) {
    const testRow = row + dr * offset;
    const testCol = col + dc * offset;
    if (!isInside(testRow, testCol) || board[testRow][testCol]) {
      continue;
    }

    const testBoard = cloneGomokuBoard(board);
    testBoard[testRow][testCol] = "black";
    if (
      lineLength(testBoard, testRow, testCol, dr, dc, "black") === 5 &&
      isInSameRun(testBoard, row, col, testRow, testCol, dr, dc)
    ) {
      return true;
    }
  }
  return false;
}

function countOpenThrees(board, row, col) {
  return DIRECTIONS.filter(([dr, dc]) => hasOpenThreeInDirection(board, row, col, dr, dc)).length;
}

function hasOpenThreeInDirection(board, row, col, dr, dc) {
  for (let offset = -4; offset <= 4; offset += 1) {
    const testRow = row + dr * offset;
    const testCol = col + dc * offset;
    if (!isInside(testRow, testCol) || board[testRow][testCol]) {
      continue;
    }

    const testBoard = cloneGomokuBoard(board);
    testBoard[testRow][testCol] = "black";
    if (createsStraightOpenFour(testBoard, row, col, testRow, testCol, dr, dc)) {
      return true;
    }
  }
  return false;
}

function createsStraightOpenFour(board, originRow, originCol, testRow, testCol, dr, dc) {
  const startBack = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const runStartRow = testRow - dr * startBack;
  const runStartCol = testCol - dc * startBack;
  const runLength = lineLength(board, testRow, testCol, dr, dc, "black");

  if (runLength !== 4) {
    return false;
  }

  const runEndRow = runStartRow + dr * (runLength - 1);
  const runEndCol = runStartCol + dc * (runLength - 1);
  const beforeRow = runStartRow - dr;
  const beforeCol = runStartCol - dc;
  const afterRow = runEndRow + dr;
  const afterCol = runEndCol + dc;
  const beforeOpen = isInside(beforeRow, beforeCol) && board[beforeRow][beforeCol] === null;
  const afterOpen = isInside(afterRow, afterCol) && board[afterRow][afterCol] === null;

  return (
    beforeOpen &&
    afterOpen &&
    isPointOnSegment(originRow, originCol, runStartRow, runStartCol, runEndRow, runEndCol, dr, dc)
  );
}

function isInSameRun(board, originRow, originCol, testRow, testCol, dr, dc) {
  const back = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const startRow = testRow - dr * back;
  const startCol = testCol - dc * back;
  const length = lineLength(board, testRow, testCol, dr, dc, "black");
  const endRow = startRow + dr * (length - 1);
  const endCol = startCol + dc * (length - 1);
  return isPointOnSegment(originRow, originCol, startRow, startCol, endRow, endCol, dr, dc);
}

function isPointOnSegment(row, col, startRow, startCol, endRow, endCol, dr, dc) {
  for (let cursorRow = startRow, cursorCol = startCol; ; cursorRow += dr, cursorCol += dc) {
    if (cursorRow === row && cursorCol === col) {
      return true;
    }
    if (cursorRow === endRow && cursorCol === endCol) {
      return false;
    }
  }
}

function evaluateChessResult(game) {
  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "black" : "white";
    return {
      winner,
      title: `${formatPlayer(winner)} 체크메이트`,
      detail: "킹이 합법적으로 벗어날 수 없습니다.",
    };
  }

  if (game.isStalemate()) {
    return { winner: "draw", title: "스테일메이트", detail: "둘 수 있는 합법수가 없습니다." };
  }

  if (game.isThreefoldRepetition()) {
    return { winner: "draw", title: "3회 반복 무승부", detail: "동일 포지션이 세 번 반복되었습니다." };
  }

  if (game.isInsufficientMaterial()) {
    return { winner: "draw", title: "기물 부족 무승부", detail: "체크메이트를 만들 수 없습니다." };
  }

  if (game.isDrawByFiftyMoves()) {
    return { winner: "draw", title: "50수 규칙 무승부", detail: "폰 이동이나 포획 없이 50수가 진행되었습니다." };
  }

  if (game.isDraw()) {
    return { winner: "draw", title: "무승부", detail: "체스 규정상 무승부 포지션입니다." };
  }

  return null;
}

function formatPlayer(color) {
  return color === "black" ? "흑" : "백";
}
