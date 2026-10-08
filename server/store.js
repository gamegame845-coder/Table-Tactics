import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createSupportStore, initSupportPostgres, loadSupportPostgres } from "./support-store.js";
import {
  CATEGORIES,
  DEFAULT_DATA,
  DEFAULT_EQUIPPED_COSMETICS,
  KOREA_TIME_OFFSET_MS,
  MAX_TIMEOUT_MS,
  NICKNAME_COOLDOWN_MS,
  PLACEMENT_MATCHES,
  PLACEMENT_MAX_LP,
  PLACEMENT_OPPONENT_SCORE_CAP,
  PLACEMENT_PREVIOUS_SEASON_FACTOR,
  RANK_PLACEMENT_SCHEMA_KEY,
  RANK_PLACEMENT_SCHEMA_VERSION,
} from "./store-defaults.js";

export async function createStore({ dataDir, rankingPath }) {
  const DIRECT_MESSAGE_CACHE_LIMIT = readPositiveIntegerEnv("DIRECT_MESSAGE_CACHE_LIMIT", 500);
  const LOBBY_CHAT_RETENTION_LIMIT = readPositiveIntegerEnv("LOBBY_CHAT_RETENTION_LIMIT", 80);
  const STARTER_COINS = readPositiveIntegerEnv("STARTER_COINS", 600);
  const databaseUrl = process.env.DATABASE_URL;
  const requireDatabase = shouldRequireDatabase();
  let pool = null;
  let databaseError = null;

  if (!databaseUrl && requireDatabase) {
    throw new Error("DATABASE_URL is required in production. Refusing to start with JSON storage.");
  }
  const data = databaseUrl ? structuredClone(DEFAULT_DATA) : await loadJsonData(dataDir, rankingPath);
  data.rankPlacementVersion ??= RANK_PLACEMENT_SCHEMA_VERSION;

  let rankSeasonTimer = null;
  let identityMutationTail = Promise.resolve();
  let jsonWriteTail = Promise.resolve();
  const economyMutationTails = new Map();

  function serializeIdentityMutation(action) {
    const pending = identityMutationTail.then(action);
    identityMutationTail = pending.catch(() => {});
    return pending;
  }

  function serializeEconomyMutation(userId, action) {
    const key = pool ? userId : "json";
    const pending = (economyMutationTails.get(key) ?? Promise.resolve()).then(action);
    const tail = pending.catch(() => {});
    economyMutationTails.set(key, tail);
    void tail.then(() => {
      if (economyMutationTails.get(key) === tail) {
        economyMutationTails.delete(key);
      }
    });
    return pending;
  }

  if (databaseUrl) {
    try {
      const { Pool } = await import("pg");
      pool = new Pool({
        connectionString: databaseUrl,
        ssl: process.env.PGSSLMODE === "disable" ? false : {
          rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED === "true" || Boolean(process.env.PGSSL_CA),
          ...(process.env.PGSSL_CA ? { ca: process.env.PGSSL_CA.replace(/\\n/g, "\n") } : {}),
        },
      });
      await initPostgres(pool);
      await ensurePostgresRankSeason(pool, data, getCurrentRankSeasonId());
      await loadPostgresData(pool, data);
    } catch (error) {
      databaseError = error instanceof Error ? error.message : "Unknown database connection error";
      await pool?.end().catch(() => {});
      pool = null;
      if (requireDatabase) {
        throw new Error(`Postgres unavailable in production: ${databaseError}`);
      }
      Object.assign(data, await loadJsonData(dataDir, rankingPath));
      data.rankPlacementVersion ??= RANK_PLACEMENT_SCHEMA_VERSION;
      console.warn(`Postgres unavailable, falling back to JSON storage: ${databaseError}`);
    }
  }

  await rotateRankSeasonIfNeeded();
  await ensureActiveUserRankRecords();
  scheduleRankSeasonRotation();
  const support = createSupportStore({ data, pool, persistJson, requireActiveUsers });

  async function persistJson() {
    if (pool) {
      return;
    }
    const pending = jsonWriteTail.then(async () => {
      const temporaryPath = `${rankingPath}.${randomUUID()}.tmp`;
      try {
        await mkdir(dataDir, { recursive: true });
        await writeFile(temporaryPath, JSON.stringify(data, null, 2), "utf8");
        await rename(temporaryPath, rankingPath);
      } finally {
        await rm(temporaryPath, { force: true });
      }
    });
    jsonWriteTail = pending.catch(() => {});
    await pending;
  }

  async function upsertOAuthUser({ provider, providerUserId, nickname }) {
    const identityKey = `${provider}:${providerUserId}`;
    const existingUserId = data.identities[identityKey];
    if (existingUserId && data.users[existingUserId]) {
      await ensureAllRankRecords(existingUserId, data.users[existingUserId].nickname);
      await ensureEconomy(existingUserId);
      return data.users[existingUserId];
    }

    const now = new Date().toISOString();
    const cleanNickname = sanitizeNickname(nickname);
    const preferredNickname = cleanNickname || `Player-${randomUUID().slice(0, 4)}`;
    const needsNicknameSetup = !cleanNickname || (await isNicknameTaken(preferredNickname));
    const user = {
      id: `user-${randomUUID()}`,
      nickname: await makeUniqueNickname(preferredNickname),
      nicknameChangedAt: null,
      needsNicknameSetup,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const records = {};
    for (const category of CATEGORIES) {
      records[category] = await createInitialRankRecord(user.id, category, user.nickname);
    }

    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `insert into users (id, nickname, nickname_changed_at, needs_nickname_setup, status, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [user.id, user.nickname, user.nicknameChangedAt, user.needsNicknameSetup, user.status, user.createdAt, user.updatedAt],
        );
        await client.query(
          `insert into auth_identities (provider, provider_user_id, user_id) values ($1, $2, $3)`,
          [provider, providerUserId, user.id],
        );
        for (const category of CATEGORIES) {
          await saveRankRecord(category, records[category], client, { publish: false });
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }

    data.users[user.id] = user;
    data.identities[identityKey] = user.id;
    for (const category of CATEGORIES) data.players[category][user.id] = records[category];
    try {
      await ensureEconomy(user.id);
    } catch (error) {
      if (!pool) {
        delete data.users[user.id];
        delete data.identities[identityKey];
        for (const category of CATEGORIES) delete data.players[category][user.id];
      }
      throw error;
    }
    return user;
  }

  async function updateNickname(userId, nickname) {
    const user = data.users[userId];
    if (!user || user.status !== "active") {
      throw makeHttpError(404, "사용자를 찾을 수 없습니다.");
    }

    const clean = sanitizeNickname(nickname);
    if (clean.length < 2 || clean.length > 20) {
      throw makeHttpError(400, "닉네임은 2~20자로 입력하세요.");
    }
    if (nicknameKey(user.nickname) === nicknameKey(clean)) {
      return user;
    }
    await assertNicknameAvailable(clean, userId);

    const lastChanged = user.nicknameChangedAt ? new Date(user.nicknameChangedAt).getTime() : 0;
    const nowMs = Date.now();
    if (!user.needsNicknameSetup && lastChanged && nowMs - lastChanged < NICKNAME_COOLDOWN_MS) {
      const nextAt = new Date(lastChanged + NICKNAME_COOLDOWN_MS).toISOString();
      throw makeHttpError(429, "닉네임은 30일에 한 번만 변경할 수 있습니다.", { nextNicknameChangeAt: nextAt });
    }

    await ensureEconomy(user.id);
    const now = new Date().toISOString();
    return persistNicknameChange(user, {
      nickname: clean,
      nicknameChangedAt: now,
      needsNicknameSetup: false,
      updatedAt: now,
    });
  }

  async function forceNicknameReset(userId, replacementNickname = null) {
    const user = data.users[userId];
    if (!user || user.status !== "active") {
      throw makeHttpError(404, "사용자를 찾을 수 없습니다.");
    }

    const preferred = sanitizeNickname(replacementNickname) || `Moderated-${userId.slice(-8)}`;
    if (preferred.length < 2 || preferred.length > 20) {
      throw makeHttpError(400, "대체 닉네임은 2~20자로 입력하세요.");
    }
    const clean = replacementNickname ? preferred : await makeUniqueNickname(preferred);
    if (replacementNickname) {
      await assertNicknameAvailable(clean, userId);
    }

    const now = new Date().toISOString();
    return persistNicknameChange(user, {
      nickname: clean,
      nicknameChangedAt: null,
      needsNicknameSetup: true,
      updatedAt: now,
    }, { moderated: true });
  }

  async function persistNicknameChange(user, changes, { moderated = false } = {}) {
    await ensureAllRankRecords(user.id, user.nickname);
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `update users set nickname = $2, nickname_changed_at = $3,
           needs_nickname_setup = $4, updated_at = $5 where id = $1`,
          [user.id, changes.nickname, changes.nicknameChangedAt, changes.needsNicknameSetup, changes.updatedAt],
        );
        if (moderated) {
          await client.query(`update chat_messages set nickname = $2 where user_id = $1`, [user.id, changes.nickname]);
          await client.query(`update direct_messages set sender_nickname = $2 where sender_user_id = $1`, [user.id, changes.nickname]);
          await client.query(`update direct_messages set receiver_nickname = $2 where receiver_user_id = $1`, [user.id, changes.nickname]);
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }

    const edits = [];
    function assign(target, values) {
      const before = Object.fromEntries(Object.keys(values).map((key) => [key, target[key]]));
      edits.push({ target, before });
      Object.assign(target, values);
    }
    assign(user, changes);
    for (const category of CATEGORIES) {
      assign(data.players[category][user.id], { name: changes.nickname });
    }
    if (moderated) {
      for (const message of data.lobbyChat) {
        if (message.userId === user.id) assign(message, { nickname: changes.nickname });
      }
      for (const message of data.directMessages) {
        if (message.senderUserId === user.id) assign(message, { senderNickname: changes.nickname });
        if (message.receiverUserId === user.id) assign(message, { receiverNickname: changes.nickname });
      }
    }
    if (!pool) {
      try {
        await persistJson();
      } catch (error) {
        for (const { target, before } of edits.reverse()) Object.assign(target, before);
        throw error;
      }
    }
    return user;
  }

  async function assertNicknameAvailable(nickname, exceptUserId = null) {
    if (await isNicknameTaken(nickname, exceptUserId)) {
      throw makeHttpError(409, "이미 사용 중인 닉네임입니다.");
    }
  }

  async function makeUniqueNickname(preferredNickname) {
    const base = sanitizeNickname(preferredNickname) || "Player";
    if (!(await isNicknameTaken(base))) {
      return base;
    }

    for (let index = 2; index <= 99; index += 1) {
      const suffix = `-${index}`;
      const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
      if (!(await isNicknameTaken(candidate))) {
        return candidate;
      }
    }

    for (let index = 0; index < 20; index += 1) {
      const suffix = `-${randomUUID().slice(0, 6)}`;
      const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
      if (!(await isNicknameTaken(candidate))) {
        return candidate;
      }
    }

    return `Player-${randomUUID().slice(0, 8)}`;
  }

  async function isNicknameTaken(nickname, exceptUserId = null) {
    const key = nicknameKey(nickname);
    if (!key) {
      return false;
    }

    if (pool) {
      const params = exceptUserId ? [nickname, exceptUserId] : [nickname];
      const exceptClause = exceptUserId ? "and id <> $2" : "";
      const result = await pool.query(
        `select id from users
         where lower(nickname) = lower($1)
           and status = 'active'
           ${exceptClause}
         limit 1`,
        params,
      );
      if (result.rowCount > 0) {
        return true;
      }
    }

    return Object.values(data.users).some(
      (user) =>
        user?.status === "active" &&
        user.id !== exceptUserId &&
        nicknameKey(user.nickname) === key,
    );
  }

  async function createSession(tokenHash, userId, expiresAt) {
    const session = {
      tokenHash,
      userId,
      expiresAt,
      createdAt: new Date().toISOString(),
    };
    data.sessions[tokenHash] = session;
    if (pool) {
      await pool.query(
        `insert into sessions (token_hash, user_id, expires_at, created_at)
         values ($1, $2, $3, $4)
         on conflict (token_hash) do update set user_id = excluded.user_id, expires_at = excluded.expires_at`,
        [tokenHash, userId, expiresAt, session.createdAt],
      );
    } else {
      await persistJson();
    }
    return session;
  }

  async function deleteSession(tokenHash) {
    delete data.sessions[tokenHash];
    if (pool) {
      await pool.query(`delete from sessions where token_hash = $1`, [tokenHash]);
    } else {
      await persistJson();
    }
  }

  async function deleteUserAccount(userId) {
    const user = data.users[userId];
    if (!user || user.status !== "active") {
      throw makeHttpError(404, "사용자를 찾을 수 없습니다.");
    }

    const now = new Date().toISOString();
    const deletedNickname = `Deleted-${userId.slice(-8)}`;
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `update users
           set nickname = $2,
               nickname_changed_at = null,
               needs_nickname_setup = false,
               status = 'deleted',
               updated_at = $3
           where id = $1`,
          [userId, deletedNickname, now],
        );
        await client.query(`delete from auth_identities where user_id = $1`, [userId]);
        await client.query(`delete from sessions where user_id = $1`, [userId]);
        await client.query(`delete from rank_records where user_id = $1`, [userId]);
        await client.query(`delete from rank_record_snapshots where user_id = $1`, [userId]);
        await client.query(`delete from wallets where user_id = $1`, [userId]);
        await client.query(`delete from inventory_items where user_id = $1`, [userId]);
        await client.query(`delete from equipped_cosmetics where user_id = $1`, [userId]);
        await client.query(`delete from economy_transactions where user_id = $1`, [userId]);
        await client.query(`delete from record_resets where user_id = $1`, [userId]);
        await client.query(`delete from reports where reporter_user_id = $1 or reported_user_id = $1`, [userId]);
        await client.query(`delete from blocks where blocker_user_id = $1 or blocked_user_id = $1`, [userId]);
        await client.query(`delete from friendships where requester_user_id = $1 or addressee_user_id = $1`, [userId]);
        await client.query(`delete from direct_messages where sender_user_id = $1 or receiver_user_id = $1`, [userId]);
        await client.query(`delete from chat_messages where user_id = $1`, [userId]);
        await client.query(`delete from support_feedback where user_id = $1`, [userId]);
        await client.query(`delete from system_notice_reads where user_id = $1`, [userId]);
        await client.query(`delete from system_notices where target_user_id = $1`, [userId]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }

    const undo = [];
    const previousUser = { ...user };
    undo.push(() => Object.assign(user, previousUser));
    Object.assign(user, {
      nickname: deletedNickname, nicknameChangedAt: null, needsNicknameSetup: false,
      status: "deleted", updatedAt: now,
    });
    function removeEntries(map, predicate) {
      for (const [key, value] of Object.entries(map ?? {})) {
        if (!predicate(value, key)) continue;
        undo.push(() => { map[key] = value; });
        delete map[key];
      }
    }
    removeEntries(data.identities, (value) => value === userId);
    removeEntries(data.sessions, (value) => value.userId === userId);
    for (const category of CATEGORIES) removeEntries(data.players[category], (_, key) => key === userId);
    for (const season of Object.values(data.rankSeasonArchive)) {
      for (const category of CATEGORIES) removeEntries(season.players?.[category], (_, key) => key === userId);
    }
    for (const field of ["wallets", "inventory", "equippedCosmetics", "recordResets"]) {
      removeEntries(data[field], (_, key) => key === userId);
    }
    removeEntries(data.economyTransactions, (value) => value.userId === userId);
    removeEntries(data.blocks, (value) => value.blockerUserId === userId || value.blockedUserId === userId);
    removeEntries(data.friends, (value) => value.requesterUserId === userId || value.addresseeUserId === userId);
    removeEntries(data.reports, (value) => value.reporterUserId === userId || value.reportedUserId === userId);
    removeEntries(data.feedback, (value) => value.userId === userId);
    removeEntries(data.systemNotices, (value) => value.targetUserId === userId);
    removeEntries(data.noticeReads, (value) => value.userId === userId);
    for (const [field, predicate] of [
      ["directMessages", (message) => message.senderUserId === userId || message.receiverUserId === userId],
      ["lobbyChat", (message) => message.userId === userId],
    ]) {
      const removed = data[field].filter(predicate);
      undo.push(() => {
        data[field] = [...data[field], ...removed].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });
      data[field] = data[field].filter((message) => !predicate(message));
    }
    if (!pool) {
      try {
        await persistJson();
      } catch (error) {
        for (const restore of undo.reverse()) restore();
        throw error;
      }
    }

    return user;
  }

  function getUserBySessionHash(tokenHash) {
    const session = data.sessions[tokenHash];
    if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    const user = data.users[session.userId] ?? null;
    return user?.status === "active" ? user : null;
  }

  async function ensureAllRankRecords(userId, nickname) {
    for (const category of CATEGORIES) {
      await ensureRankRecord(userId, category, nickname);
    }
  }

  async function ensureActiveUserRankRecords() {
    let changed = false;
    for (const user of Object.values(data.users)) {
      if (user?.status !== "active") {
        continue;
      }
      for (const category of CATEGORIES) {
        data.players[category] ??= {};
        const before = data.players[category][user.id];
        const previousSeasonId = before?.seasonId ?? null;
        const previousName = before?.name ?? null;
        const record = await ensureRankRecord(user.id, category, user.nickname);
        const recordChanged = !before || previousSeasonId !== record.seasonId || previousName !== user.nickname;
        changed = changed || recordChanged;
        if (pool && recordChanged) {
          await saveRankRecord(category, record);
        }
      }
    }
    if (!pool && changed) {
      await persistJson();
    }
    return changed;
  }

  async function createInitialRankRecord(userId, category, nickname, options = {}) {
    const previousRecord = Object.hasOwn(options, "previousRecord")
      ? options.previousRecord
      : await getPreviousRankRecord(userId, category);
    const previousLp = clampPlacementNumber(previousRecord?.lp ?? 0, 0, Number.MAX_SAFE_INTEGER);
    const placementBaseLp = getPlacementBaseLp(previousLp);
    const now = new Date().toISOString();
    return {
      id: userId,
      name: nickname,
      lp: placementBaseLp,
      wins: 0,
      draws: 0,
      losses: 0,
      winStreak: 0,
      lossStreak: 0,
      seasonId: options.seasonId ?? data.rankSeason ?? getCurrentRankSeasonId(),
      placementGames: 0,
      placementWins: 0,
      placementDraws: 0,
      placementLosses: 0,
      placementMoveScore: 0,
      placementOpponentScore: 0,
      placementTotalMoves: 0,
      placementComplete: false,
      placementBaseLp,
      placementPreviousLp: previousLp,
      createdAt: now,
      updatedAt: now,
    };
  }

  async function getPreviousRankRecord(userId, category) {
    if (pool) {
      const result = await pool.query(
        `select lp, wins, draws, losses, win_streak, loss_streak
         from rank_record_snapshots
         where user_id = $1 and category = $2
         order by season_id desc
         limit 1`,
        [userId, category],
      );
      return result.rows[0] ?? null;
    }

    const archive = Object.values(data.rankSeasonArchive ?? {})
      .filter((season) => season?.players?.[category]?.[userId])
      .sort((a, b) => String(b.seasonId).localeCompare(String(a.seasonId)));
    return archive[0]?.players?.[category]?.[userId] ?? null;
  }

  async function ensureRankRecord(userId, category, nickname) {
    data.players[category] ??= {};
    if (!data.players[category][userId]) {
      data.players[category][userId] = await createInitialRankRecord(userId, category, nickname);
    }
    const record = data.players[category][userId];
    normalizeRankPlacementFields(record);
    record.lossStreak ??= 0;
    record.seasonId = data.rankSeason ?? getCurrentRankSeasonId();
    record.name = nickname;
    return record;
  }

  async function saveRankRecord(category, record, executor = pool, { publish = true } = {}) {
    data.players[category] ??= {};
    normalizeRankPlacementFields(record);
    if (pool) {
      await executor.query(
        `insert into rank_records (
           user_id, category, season_id, lp, wins, draws, losses, win_streak, loss_streak,
           placement_games, placement_wins, placement_draws, placement_losses, placement_move_score,
           placement_opponent_score, placement_total_moves, placement_complete, placement_base_lp, placement_previous_lp,
           created_at, updated_at
         )
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
         on conflict (user_id, category) do update set
           season_id = excluded.season_id,
           lp = excluded.lp,
           wins = excluded.wins,
           draws = excluded.draws,
           losses = excluded.losses,
           win_streak = excluded.win_streak,
           loss_streak = excluded.loss_streak,
           placement_games = excluded.placement_games,
           placement_wins = excluded.placement_wins,
           placement_draws = excluded.placement_draws,
           placement_losses = excluded.placement_losses,
           placement_move_score = excluded.placement_move_score,
           placement_opponent_score = excluded.placement_opponent_score,
           placement_total_moves = excluded.placement_total_moves,
           placement_complete = excluded.placement_complete,
           placement_base_lp = excluded.placement_base_lp,
           placement_previous_lp = excluded.placement_previous_lp,
           updated_at = excluded.updated_at`,
        [
          record.id,
          category,
          record.seasonId ?? data.rankSeason ?? getCurrentRankSeasonId(),
          record.lp,
          record.wins,
          record.draws,
          record.losses,
          record.winStreak ?? 0,
          record.lossStreak ?? 0,
          record.placementGames ?? 0,
          record.placementWins ?? 0,
          record.placementDraws ?? 0,
          record.placementLosses ?? 0,
          record.placementMoveScore ?? 0,
          record.placementOpponentScore ?? 0,
          record.placementTotalMoves ?? 0,
          Boolean(record.placementComplete),
          record.placementBaseLp ?? 0,
          record.placementPreviousLp ?? 0,
          record.createdAt ?? new Date().toISOString(),
          record.updatedAt ?? new Date().toISOString(),
        ],
      );
      if (publish) data.players[category][record.id] = record;
    } else {
      const previous = data.players[category][record.id];
      data.players[category][record.id] = record;
      try {
        await persistJson();
      } catch (error) {
        if (previous) data.players[category][record.id] = previous;
        else delete data.players[category][record.id];
        throw error;
      }
    }
  }

  async function updateRankRecords(category, participants, update) {
    requireActiveUsers(...participants.map((participant) => participant.id));
    const records = [];
    for (const participant of participants) {
      records.push(await ensureRankRecord(participant.id, category, participant.name));
    }
    const nextRecords = update(records);
    await saveRankRecords(category, nextRecords);
    return nextRecords;
  }

  async function saveRankRecords(category, records) {
    requireActiveUsers(...records.map((record) => record.id));
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        for (const record of records) {
          await saveRankRecord(category, record, client, { publish: false });
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      for (const record of records) data.players[category][record.id] = record;
      return;
    }
    const previous = records.map((record) => data.players[category][record.id]);
    for (const record of records) {
      normalizeRankPlacementFields(record);
      data.players[category][record.id] = record;
    }
    try {
      await persistJson();
    } catch (error) {
      records.forEach((record, index) => {
        if (previous[index]) data.players[category][record.id] = previous[index];
        else delete data.players[category][record.id];
      });
      throw error;
    }
  }

  async function ensureEconomy(userId) {
    if (data.users[userId]?.status !== "active") {
      throw makeHttpError(404, "사용자를 찾을 수 없습니다.");
    }
    const before = captureEconomyState(userId);
    const now = new Date().toISOString();
    let changed = false;
    let transaction = null;
    if (!data.wallets[userId]) {
      data.wallets[userId] = {
        userId,
        coins: STARTER_COINS,
        credits: 0,
        createdAt: now,
        updatedAt: now,
      };
      transaction = addEconomyTransaction(userId, {
        type: "starter",
        itemId: null,
        coinsDelta: STARTER_COINS,
        creditsDelta: 0,
        createdAt: now,
      });
      changed = true;
    }
    if (!data.inventory[userId]) {
      data.inventory[userId] = {};
      changed = true;
    }
    const normalizedEquipped = normalizeEquippedCosmetics(data.equippedCosmetics[userId]);
    if (JSON.stringify(data.equippedCosmetics[userId] ?? {}) !== JSON.stringify(normalizedEquipped)) {
      data.equippedCosmetics[userId] = normalizedEquipped;
      changed = true;
    }
    if (!data.recordResets[userId]) {
      data.recordResets[userId] = { userId, resetAt: null, updatedAt: now };
      changed = true;
    }
    if (changed) {
      await persistEconomyChange(userId, before, { wallet: true, equipped: true, reset: true, transaction });
    }
    return getEconomyState(userId);
  }

  function getEconomyState(userId) {
    const wallet = data.wallets[userId] ?? {
      userId,
      coins: 0,
      credits: 0,
      createdAt: null,
      updatedAt: null,
    };
    return {
      wallet: {
        coins: Math.max(0, Number(wallet.coins) || 0),
        credits: Math.max(0, Number(wallet.credits) || 0),
      },
      inventory: Object.fromEntries(
        Object.entries(data.inventory[userId] ?? {}).map(([itemId, entry]) => [
          itemId,
          Math.max(0, Number(entry?.quantity ?? entry) || 0),
        ]),
      ),
      equipped: normalizeEquippedCosmetics(data.equippedCosmetics[userId]),
      recordResetAt: data.recordResets[userId]?.resetAt ?? null,
    };
  }

  async function purchaseInventoryItem(userId, { itemId, coins = 0, credits = 0, quantity = 1, unique = false }) {
    await ensureEconomy(userId);
    if (unique && data.inventory[userId][itemId]?.quantity > 0) {
      return getEconomyState(userId);
    }
    const before = captureEconomyState(userId);
    const wallet = data.wallets[userId];
    const safeCoins = Math.max(0, Math.floor(Number(coins) || 0));
    const safeCredits = Math.max(0, Math.floor(Number(credits) || 0));
    const safeQuantity = Math.max(1, Math.floor(Number(quantity) || 1));
    if (wallet.coins < safeCoins || wallet.credits < safeCredits) {
      throw makeHttpError(402, "재화가 부족합니다.");
    }
    const now = new Date().toISOString();
    wallet.coins -= safeCoins;
    wallet.credits -= safeCredits;
    wallet.updatedAt = now;
    data.inventory[userId][itemId] = {
      itemId,
      quantity: Math.max(0, Number(data.inventory[userId][itemId]?.quantity ?? 0)) + safeQuantity,
      updatedAt: now,
    };
    const transaction = addEconomyTransaction(userId, {
      type: "purchase",
      itemId,
      coinsDelta: safeCoins ? -safeCoins : 0,
      creditsDelta: safeCredits ? -safeCredits : 0,
      createdAt: now,
    });
    await persistEconomyChange(userId, before, { wallet: true, itemId, transaction });
    return getEconomyState(userId);
  }

  async function grantCurrency(userId, { coins = 0, credits = 0, reason = "grant" }) {
    await ensureEconomy(userId);
    const before = captureEconomyState(userId);
    const safeCoins = Math.floor(Number(coins) || 0);
    const safeCredits = Math.floor(Number(credits) || 0);
    if (!safeCoins && !safeCredits) {
      return getEconomyState(userId);
    }
    const now = new Date().toISOString();
    const wallet = data.wallets[userId];
    wallet.coins = Math.max(0, wallet.coins + safeCoins);
    wallet.credits = Math.max(0, wallet.credits + safeCredits);
    wallet.updatedAt = now;
    const transaction = addEconomyTransaction(userId, {
      type: reason,
      itemId: null,
      coinsDelta: safeCoins,
      creditsDelta: safeCredits,
      createdAt: now,
    });
    await persistEconomyChange(userId, before, { wallet: true, transaction });
    return getEconomyState(userId);
  }

  async function equipCosmetic(userId, slot, itemId) {
    await ensureEconomy(userId);
    const before = captureEconomyState(userId);
    data.equippedCosmetics[userId] = {
      ...normalizeEquippedCosmetics(data.equippedCosmetics[userId]),
      [slot]: itemId,
      updatedAt: new Date().toISOString(),
    };
    await persistEconomyChange(userId, before, { equipped: true });
    return getEconomyState(userId);
  }

  async function consumeInventoryItem(userId, itemId, { resetRecords = false } = {}) {
    await ensureEconomy(userId);
    const before = captureEconomyState(userId);
    const entry = data.inventory[userId][itemId];
    const quantity = Math.max(0, Number(entry?.quantity ?? 0));
    if (quantity <= 0) {
      throw makeHttpError(409, "보유하지 않은 아이템입니다.");
    }
    const now = new Date().toISOString();
    if (quantity <= 1) {
      delete data.inventory[userId][itemId];
    } else {
      data.inventory[userId][itemId] = { itemId, quantity: quantity - 1, updatedAt: now };
    }
    const transaction = addEconomyTransaction(userId, {
      type: "consume",
      itemId,
      coinsDelta: 0,
      creditsDelta: 0,
      createdAt: now,
    });
    if (resetRecords) {
      data.recordResets[userId] = { userId, resetAt: now, updatedAt: now };
    }
    await persistEconomyChange(userId, before, { itemId, reset: resetRecords, transaction });
    return getEconomyState(userId);
  }

  async function resetDisplayedRecords(userId) {
    await ensureEconomy(userId);
    const before = captureEconomyState(userId);
    const now = new Date().toISOString();
    data.recordResets[userId] = { userId, resetAt: now, updatedAt: now };
    await persistEconomyChange(userId, before, { reset: true });
    return getEconomyState(userId);
  }

  function getRecordResetAt(userId) {
    return data.recordResets[userId]?.resetAt ?? null;
  }

  function captureEconomyState(userId) {
    return structuredClone(Object.fromEntries(
      ["wallets", "inventory", "equippedCosmetics", "recordResets"].map((key) => [key, data[key][userId]]),
    ));
  }

  async function persistEconomyChange(userId, before, { wallet, itemId, equipped, reset, transaction }) {
    let client = null;
    try {
      if (pool) {
        client = await pool.connect();
        await client.query("begin");
        if (wallet) await saveWallet(userId, client);
        if (itemId) {
          if (data.inventory[userId][itemId]) {
            await saveInventoryItem(userId, itemId, client);
          } else {
            await client.query(`delete from inventory_items where user_id = $1 and item_id = $2`, [userId, itemId]);
          }
        }
        if (equipped) await saveEquippedCosmetics(userId, client);
        if (reset) await saveRecordReset(userId, client);
        if (transaction) {
          await client.query(
            `insert into economy_transactions (id, user_id, type, item_id, coins_delta, credits_delta, created_at)
             values ($1, $2, $3, $4, $5, $6, $7)`,
            [transaction.id, userId, transaction.type, transaction.itemId, transaction.coinsDelta,
              transaction.creditsDelta, transaction.createdAt],
          );
        }
        await client.query("commit");
      } else {
        await persistJson();
      }
    } catch (error) {
      await client?.query("rollback").catch(() => {});
      for (const [key, value] of Object.entries(before)) {
        if (value === undefined) delete data[key][userId];
        else data[key][userId] = value;
      }
      if (transaction) delete data.economyTransactions[transaction.id];
      throw error;
    } finally {
      client?.release();
    }
  }

  function addEconomyTransaction(userId, { type, itemId = null, coinsDelta = 0, creditsDelta = 0, createdAt }) {
    const id = `txn-${randomUUID()}`;
    const transaction = { id, userId, type, itemId, coinsDelta, creditsDelta, createdAt };
    data.economyTransactions[id] = transaction;
    return transaction;
  }

  async function saveWallet(userId, executor = pool) {
    if (!pool || !data.wallets[userId]) {
      return;
    }
    const wallet = data.wallets[userId];
    await executor.query(
      `insert into wallets (user_id, coins, credits, created_at, updated_at)
       values ($1, $2, $3, coalesce($4::timestamptz, now()), $5)
       on conflict (user_id) do update set coins = excluded.coins, credits = excluded.credits, updated_at = excluded.updated_at`,
      [userId, wallet.coins, wallet.credits, wallet.createdAt, wallet.updatedAt ?? new Date().toISOString()],
    );
  }

  async function saveInventoryItem(userId, itemId, executor = pool) {
    if (!pool || !data.inventory[userId]?.[itemId]) {
      return;
    }
    const entry = data.inventory[userId][itemId];
    await executor.query(
      `insert into inventory_items (user_id, item_id, quantity, updated_at)
       values ($1, $2, $3, $4)
       on conflict (user_id, item_id) do update set quantity = excluded.quantity, updated_at = excluded.updated_at`,
      [userId, itemId, entry.quantity, entry.updatedAt ?? new Date().toISOString()],
    );
  }

  async function saveEquippedCosmetics(userId, executor = pool) {
    if (!pool) {
      return;
    }
    const equipped = normalizeEquippedCosmetics(data.equippedCosmetics[userId]);
    await executor.query(
      `insert into equipped_cosmetics (user_id, board_skin, stone_skin, piece_skin, profile_frame, emote_pack, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (user_id) do update set
         board_skin = excluded.board_skin,
         stone_skin = excluded.stone_skin,
         piece_skin = excluded.piece_skin,
         profile_frame = excluded.profile_frame,
         emote_pack = excluded.emote_pack,
         updated_at = excluded.updated_at`,
      [
        userId,
        equipped.boardSkin,
        equipped.stoneSkin,
        equipped.pieceSkin,
        equipped.profileFrame,
        equipped.emotePack,
        equipped.updatedAt ?? new Date().toISOString(),
      ],
    );
  }

  async function saveRecordReset(userId, executor = pool) {
    if (!pool) {
      return;
    }
    const reset = data.recordResets[userId] ?? { resetAt: null, updatedAt: new Date().toISOString() };
    await executor.query(
      `insert into record_resets (user_id, reset_at, updated_at)
       values ($1, $2, $3)
       on conflict (user_id) do update set reset_at = excluded.reset_at, updated_at = excluded.updated_at`,
      [userId, reset.resetAt, reset.updatedAt ?? new Date().toISOString()],
    );
  }

  async function recordMatch(match) {
    requireActiveUsers(match.blackUserId, match.whiteUserId);
    if (data.matches[match.id]) return data.matches[match.id];
    if (pool) {
      await pool.query(
        `insert into matches
           (id, category, mode, black_user_id, white_user_id, winner, end_reason, created_at, finished_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (id) do nothing`,
        [
          match.id,
          match.category,
          match.mode,
          match.blackUserId,
          match.whiteUserId,
          match.winner,
          match.endReason,
          match.createdAt,
          match.finishedAt,
        ],
      );
    }
    data.matches[match.id] = match;
    if (!pool) {
      try { await persistJson(); }
      catch (error) { delete data.matches[match.id]; throw error; }
    }
    return match;
  }

  async function createReport({ reporterUserId, reportedUserId, matchId, reason, detail }) {
    requireActiveUsers(reporterUserId, reportedUserId);
    if (reporterUserId === reportedUserId) {
      throw makeHttpError(400, "자기 자신은 신고할 수 없습니다.");
    }
    const now = new Date().toISOString();
    const report = {
      id: `report-${randomUUID()}`,
      reporterUserId,
      reportedUserId,
      matchId: matchId || null,
      reason: String(reason || "cheating").slice(0, 40),
      detail: String(detail || "").slice(0, 1000),
      status: "open",
      createdAt: now,
    };
    if (pool) {
      await pool.query(
        `insert into reports
           (id, reporter_user_id, reported_user_id, match_id, reason, detail, status, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          report.id,
          report.reporterUserId,
          report.reportedUserId,
          report.matchId,
          report.reason,
          report.detail,
          report.status,
          report.createdAt,
        ],
      );
    }
    data.reports[report.id] = report;
    if (!pool) {
      try { await persistJson(); }
      catch (error) { delete data.reports[report.id]; throw error; }
    }
    return report;
  }

  function getReports({ limit = 100, status = null } = {}) {
    const safeLimit = Math.min(300, Math.max(1, Math.floor(Number(limit) || 100)));
    const normalizedStatus = typeof status === "string" && status.trim() ? status.trim().toLowerCase() : null;
    return Object.values(data.reports ?? {})
      .filter((report) => !normalizedStatus || String(report.status ?? "").toLowerCase() === normalizedStatus)
      .sort((left, right) => Date.parse(right.createdAt ?? "") - Date.parse(left.createdAt ?? ""))
      .slice(0, safeLimit)
      .map((report) => ({
        ...report,
        reporterNickname: data.users[report.reporterUserId]?.nickname ?? "Unknown",
        reportedNickname: data.users[report.reportedUserId]?.nickname ?? "Unknown",
        match: report.matchId ? data.matches[report.matchId] ?? null : null,
      }));
  }

  function getReportSummary() {
    const summary = { total: 0, byStatus: {} };
    for (const report of Object.values(data.reports ?? {})) {
      const status = String(report.status || "open");
      summary.total += 1;
      summary.byStatus[status] = (summary.byStatus[status] ?? 0) + 1;
    }
    return summary;
  }

  async function createBlock(blockerUserId, blockedUserId) {
    requireActiveUsers(blockerUserId, blockedUserId);
    if (blockerUserId === blockedUserId) {
      throw makeHttpError(400, "자기 자신은 차단할 수 없습니다.");
    }
    const key = `${blockerUserId}:${blockedUserId}`;
    const block = {
      blockerUserId,
      blockedUserId,
      createdAt: data.blocks[key]?.createdAt ?? new Date().toISOString(),
    };
    const friendshipId = makeFriendshipId(blockerUserId, blockedUserId);
    const previousBlock = data.blocks[key];
    const previousFriendship = data.friends[friendshipId];
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `insert into blocks (blocker_user_id, blocked_user_id, created_at)
           values ($1, $2, $3) on conflict (blocker_user_id, blocked_user_id) do nothing`,
          [blockerUserId, blockedUserId, block.createdAt],
        );
        await client.query(`delete from friendships where id = $1`, [friendshipId]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    data.blocks[key] = block;
    delete data.friends[friendshipId];
    if (!pool) {
      try {
        await persistJson();
      } catch (error) {
        if (previousBlock) data.blocks[key] = previousBlock; else delete data.blocks[key];
        if (previousFriendship) data.friends[friendshipId] = previousFriendship;
        throw error;
      }
    }
    return block;
  }

  async function deleteBlock(blockerUserId, blockedUserId) {
    requireActiveUsers(blockerUserId);
    const key = `${blockerUserId}:${blockedUserId}`;
    const block = data.blocks[key] ?? null;
    if (pool) {
      await pool.query(
        `delete from blocks where blocker_user_id = $1 and blocked_user_id = $2`,
        [blockerUserId, blockedUserId],
      );
    }
    delete data.blocks[key];
    if (!pool) {
      try { await persistJson(); } catch (error) {
        if (block) data.blocks[key] = block;
        throw error;
      }
    }
    return block;
  }

  async function requestFriend(requesterUserId, addresseeUserId) {
    requireActiveUsers(requesterUserId, addresseeUserId);
    if (requesterUserId === addresseeUserId) {
      throw makeHttpError(400, "자기 자신에게 친구 요청을 보낼 수 없습니다.");
    }
    if (hasBlockBetween(requesterUserId, addresseeUserId)) {
      throw makeHttpError(403, "차단 관계가 있는 사용자에게 친구 요청을 보낼 수 없습니다.");
    }

    const id = makeFriendshipId(requesterUserId, addresseeUserId);
    const existing = data.friends[id] ?? null;
    const now = new Date().toISOString();
    let friendship = existing;

    if (friendship?.status === "accepted") {
      return friendship;
    }

    if (friendship) {
      if (friendship.requesterUserId === requesterUserId) {
        return friendship;
      }
      friendship = {
        ...friendship,
        status: "accepted",
        updatedAt: now,
      };
    } else {
      friendship = {
        id,
        requesterUserId,
        addresseeUserId,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      };
    }

    if (pool) {
      await pool.query(
        `insert into friendships
           (id, requester_user_id, addressee_user_id, status, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (id) do update set
           requester_user_id = excluded.requester_user_id,
           addressee_user_id = excluded.addressee_user_id,
           status = excluded.status,
           updated_at = excluded.updated_at`,
        [
          friendship.id,
          friendship.requesterUserId,
          friendship.addresseeUserId,
          friendship.status,
          friendship.createdAt,
          friendship.updatedAt,
        ],
      );
    }
    data.friends[id] = friendship;
    if (!pool) {
      try { await persistJson(); } catch (error) {
        if (existing) data.friends[id] = existing; else delete data.friends[id];
        throw error;
      }
    }
    return friendship;
  }

  async function deleteFriendship(userId, friendUserId) {
    requireActiveUsers(userId);
    const id = makeFriendshipId(userId, friendUserId);
    const friendship = data.friends[id] ?? null;
    if (!friendship) {
      return null;
    }

    if (pool) {
      await pool.query(`delete from friendships where id = $1`, [id]);
    }
    delete data.friends[id];
    if (!pool) {
      try { await persistJson(); } catch (error) {
        data.friends[id] = friendship;
        throw error;
      }
    }
    return friendship;
  }

  function getFriendshipStatus(viewerUserId, targetUserId) {
    if (!viewerUserId || !targetUserId) {
      return "none";
    }
    if (viewerUserId === targetUserId) {
      return "self";
    }
    const friendship = data.friends[makeFriendshipId(viewerUserId, targetUserId)];
    if (!friendship) {
      return "none";
    }
    if (friendship.status === "accepted") {
      return "friends";
    }
    return friendship.requesterUserId === viewerUserId ? "sent" : "received";
  }

  function getPendingFriendRequestsForUser(userId) {
    return Object.values(data.friends ?? {})
      .filter((friendship) => friendship?.status === "pending" && friendship.addresseeUserId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  async function createDirectMessage({ senderUserId, receiverUserId, body }) {
    requireActiveUsers(senderUserId, receiverUserId);
    if (senderUserId === receiverUserId) {
      throw makeHttpError(400, "자기 자신에게 쪽지를 보낼 수 없습니다.");
    }
    if (hasBlockBetween(senderUserId, receiverUserId)) {
      throw makeHttpError(403, "차단 관계가 있는 사용자에게 쪽지를 보낼 수 없습니다.");
    }

    const cleanBody = sanitizeDirectMessageBody(body);
    if (!cleanBody) {
      throw makeHttpError(400, "쪽지 내용을 입력하세요.");
    }

    const sender = data.users[senderUserId];
    const receiver = data.users[receiverUserId];
    if (sender?.status !== "active" || receiver?.status !== "active") {
      throw makeHttpError(404, "쪽지를 보낼 사용자를 찾을 수 없습니다.");
    }
    const message = {
      id: `dm-${randomUUID()}`,
      senderUserId,
      receiverUserId,
      senderNickname: sender?.nickname ?? "Player",
      receiverNickname: receiver?.nickname ?? "Player",
      body: cleanBody,
      createdAt: new Date().toISOString(),
    };
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `insert into direct_messages
           (id, sender_user_id, receiver_user_id, sender_nickname, receiver_nickname, body, created_at)
         values ($1, $2, $3, $4, $5, $6, $7)`,
          [message.id, message.senderUserId, message.receiverUserId, message.senderNickname,
            message.receiverNickname, message.body, message.createdAt],
        );
        await prunePostgresDirectMessages(client, DIRECT_MESSAGE_CACHE_LIMIT);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    data.directMessages.push(message);
    const previousMessages = data.directMessages.slice(0, -1);
    data.directMessages = data.directMessages.slice(-DIRECT_MESSAGE_CACHE_LIMIT);
    if (!pool) {
      try {
        await persistJson();
      } catch (error) {
        data.directMessages = previousMessages;
        throw error;
      }
    }

    return message;
  }

  async function rotateRankSeasonIfNeeded() {
    const currentSeason = getCurrentRankSeasonId();
    data.rankSeasonBase ??= data.rankSeason ?? currentSeason;
    if (!data.rankSeason) {
      data.rankSeason = currentSeason;
      stampRankRecordsWithSeason(data.players, currentSeason);
      await ensureActiveUserRankRecords();
      if (!pool) {
        await persistJson();
      }
      return false;
    }

    if (data.rankSeason === currentSeason) {
      stampRankRecordsWithSeason(data.players, currentSeason);
      await ensureActiveUserRankRecords();
      return false;
    }

    const previousSeason = data.rankSeason;
    const archivedAt = new Date().toISOString();
    const previousPlayers = data.players;
    const previousArchive = data.rankSeasonArchive;
    const nextState = { ...data, rankSeasonArchive: { ...previousArchive } };
    archiveJsonRankSeason(nextState, previousSeason, archivedAt);
    const nextPlayers = createEmptyPlayers();
    for (const user of Object.values(data.users)) {
      if (user?.status !== "active") continue;
      for (const category of CATEGORIES) {
        nextPlayers[category][user.id] = await createInitialRankRecord(user.id, category, user.nickname, {
          previousRecord: previousPlayers[category]?.[user.id] ?? null,
          seasonId: currentSeason,
        });
      }
    }
    if (pool) {
      await archivePostgresRankSeason(pool, previousSeason, currentSeason, archivedAt, async (client) => {
        for (const category of CATEGORIES) {
          for (const record of Object.values(nextPlayers[category])) {
            await saveRankRecord(category, record, client, { publish: false });
          }
        }
      });
    }
    data.players = nextPlayers;
    data.rankSeason = currentSeason;
    data.rankSeasonArchive = nextState.rankSeasonArchive;
    if (!pool) {
      try {
        await persistJson();
      } catch (error) {
        data.players = previousPlayers;
        data.rankSeason = previousSeason;
        data.rankSeasonArchive = previousArchive;
        throw error;
      }
    }

    return true;
  }

  function getRankSeason() {
    const id = data.rankSeason ?? getCurrentRankSeasonId();
    const baseId = data.rankSeasonBase ?? id;
    return makeRankSeasonMeta(id, baseId, {
      nextResetAt: getNextRankSeasonStart().toISOString(),
      current: true,
    });
  }

  function getRankSeasons() {
    const current = getRankSeason();
    const archived = Object.values(data.rankSeasonArchive ?? {})
      .filter((season) => season?.seasonId && season.seasonId !== current.id)
      .map((season) => makeArchivedRankSeason(season, data.rankSeasonBase ?? current.id))
      .sort((a, b) => String(b.id).localeCompare(String(a.id)));
    return [current, ...archived];
  }

  function getRankSeasonPlayers(seasonId) {
    const currentSeason = getRankSeason();
    if (!seasonId || seasonId === currentSeason.id) {
      return data.players;
    }
    return data.rankSeasonArchive?.[seasonId]?.players ?? createEmptyPlayers();
  }

  function scheduleRankSeasonRotation(retry = false) {
    clearTimeout(rankSeasonTimer);
    const delay = retry ? 30_000 : Math.max(1_000, getNextRankSeasonStart().getTime() - Date.now() + 1_000);
    rankSeasonTimer = setTimeout(() => {
      let failed = false;
      serializeIdentityMutation(rotateRankSeasonIfNeeded)
        .catch((error) => {
          failed = true;
          const message = error instanceof Error ? error.message : "unknown error";
          console.warn(`Rank season rotation failed: ${message}`);
        })
        .finally(() => scheduleRankSeasonRotation(failed));
    }, Math.min(delay, MAX_TIMEOUT_MS));
  }

  function getDirectMessagesForUser(userId, limit = 60) {
    return (data.directMessages ?? [])
      .filter((message) => message.senderUserId === userId || message.receiverUserId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit)
      .reverse();
  }

  async function createLobbyChatMessage({ userId, nickname, body }) {
    requireActiveUsers(userId);
    const message = {
      id: `chat-${randomUUID()}`,
      scope: "lobby",
      roomId: null,
      userId,
      nickname,
      body,
      createdAt: new Date().toISOString(),
    };
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(
          `insert into chat_messages (id, scope, room_id, user_id, nickname, body, created_at)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [message.id, message.scope, message.roomId, message.userId, message.nickname, message.body, message.createdAt],
        );
        await client.query(`
          delete from chat_messages
          where scope = 'lobby'
            and id not in (
              select id from chat_messages
              where scope = 'lobby'
              order by created_at desc
              limit $1
            )
        `, [LOBBY_CHAT_RETENTION_LIMIT]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
    const previousMessages = data.lobbyChat;
    data.lobbyChat = [...previousMessages, message].slice(-LOBBY_CHAT_RETENTION_LIMIT);
    if (!pool) {
      try { await persistJson(); }
      catch (error) { data.lobbyChat = previousMessages; throw error; }
    }

    return message;
  }

  function hasBlockBetween(a, b) {
    return Boolean(data.blocks[`${a}:${b}`] || data.blocks[`${b}:${a}`]);
  }

  function hasBlocked(blockerUserId, blockedUserId) {
    return Boolean(data.blocks[`${blockerUserId}:${blockedUserId}`]);
  }

  function requireActiveUsers(...userIds) {
    if (userIds.some((id) => data.users[id]?.status !== "active")) {
      throw makeHttpError(404, "사용자를 찾을 수 없습니다.");
    }
  }

  return {
    data,
    mode: pool ? "postgres" : "json",
    databaseError,
    upsertOAuthUser: (...args) => serializeIdentityMutation(() => upsertOAuthUser(...args)),
    updateNickname: (...args) => serializeIdentityMutation(() => updateNickname(...args)),
    forceNicknameReset: (...args) => serializeIdentityMutation(() => forceNicknameReset(...args)),
    deleteUserAccount: (...args) => serializeIdentityMutation(() => serializeEconomyMutation(args[0], () => deleteUserAccount(...args))),
    createSession,
    deleteSession,
    getUserBySessionHash,
    ensureAllRankRecords: (...args) => serializeIdentityMutation(() => ensureAllRankRecords(...args)),
    ensureRankRecord: (...args) => serializeIdentityMutation(() => ensureRankRecord(...args)),
    saveRankRecord: (...args) => serializeIdentityMutation(() => saveRankRecord(...args)),
    saveRankRecords: (...args) => serializeIdentityMutation(() => saveRankRecords(...args)),
    updateRankRecords: (...args) => serializeIdentityMutation(() => updateRankRecords(...args)),
    ensureEconomy: (userId) => serializeEconomyMutation(userId, () => ensureEconomy(userId)),
    getEconomyState,
    purchaseInventoryItem: (userId, ...args) => serializeEconomyMutation(userId, () => purchaseInventoryItem(userId, ...args)),
    grantCurrency: (userId, ...args) => serializeEconomyMutation(userId, () => grantCurrency(userId, ...args)),
    equipCosmetic: (userId, ...args) => serializeEconomyMutation(userId, () => equipCosmetic(userId, ...args)),
    consumeInventoryItem: (userId, ...args) => serializeEconomyMutation(userId, () => consumeInventoryItem(userId, ...args)),
    resetDisplayedRecords: (userId) => serializeEconomyMutation(userId, () => resetDisplayedRecords(userId)),
    getRecordResetAt,
    recordMatch: (...args) => serializeIdentityMutation(() => recordMatch(...args)),
    rotateRankSeasonIfNeeded: () => serializeIdentityMutation(rotateRankSeasonIfNeeded),
    getRankSeason,
    getRankSeasons,
    getRankSeasonPlayers,
    createReport: (...args) => serializeIdentityMutation(() => createReport(...args)),
    getReports,
    getReportSummary,
    createFeedback: (...args) => serializeIdentityMutation(() => support.createFeedback(...args)),
    getFeedback: support.getFeedback,
    updateFeedbackStatus: (...args) => serializeIdentityMutation(() => support.updateFeedbackStatus(...args)),
    createSystemNotice: (...args) => serializeIdentityMutation(() => support.createSystemNotice(...args)),
    getSystemNotices: support.getSystemNotices,
    getSystemNoticeForUser: support.getSystemNoticeForUser,
    getAdminSystemNotices: support.getAdminSystemNotices,
    markSystemNoticesRead: (...args) => serializeIdentityMutation(() => support.markSystemNoticesRead(...args)),
    createBlock: (...args) => serializeIdentityMutation(() => createBlock(...args)),
    deleteBlock: (...args) => serializeIdentityMutation(() => deleteBlock(...args)),
    requestFriend: (...args) => serializeIdentityMutation(() => requestFriend(...args)),
    deleteFriendship: (...args) => serializeIdentityMutation(() => deleteFriendship(...args)),
    getFriendshipStatus,
    getPendingFriendRequestsForUser,
    createDirectMessage: (...args) => serializeIdentityMutation(() => createDirectMessage(...args)),
    getDirectMessagesForUser,
    createLobbyChatMessage: (...args) => serializeIdentityMutation(() => createLobbyChatMessage(...args)),
    hasBlockBetween,
    hasBlocked,
    persist: persistJson,
    close: async () => {
      clearTimeout(rankSeasonTimer);
      await identityMutationTail;
      await Promise.all(economyMutationTails.values());
      await jsonWriteTail;
      await pool?.end();
    },
  };
}

function getCurrentRankSeasonId(date = new Date()) {
  const koreaDate = new Date(date.getTime() + KOREA_TIME_OFFSET_MS);
  const year = koreaDate.getUTCFullYear();
  const month = String(koreaDate.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getNextRankSeasonStart(date = new Date()) {
  const koreaDate = new Date(date.getTime() + KOREA_TIME_OFFSET_MS);
  const year = koreaDate.getUTCFullYear();
  const month = koreaDate.getUTCMonth();
  return new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - KOREA_TIME_OFFSET_MS);
}

function parseRankSeasonId(seasonId) {
  const match = String(seasonId).match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  return { year, month };
}

function getRankSeasonNumber(baseSeasonId, seasonId) {
  const base = parseRankSeasonId(baseSeasonId);
  const season = parseRankSeasonId(seasonId);
  if (!base || !season) {
    return 1;
  }
  return Math.max(1, (season.year - base.year) * 12 + season.month - base.month + 1);
}

function formatRankSeasonLabel(seasonId, baseSeasonId = seasonId) {
  return `Season ${getRankSeasonNumber(baseSeasonId, seasonId)}`;
}

function makeRankSeasonMeta(seasonId, baseSeasonId = seasonId, extras = {}) {
  return {
    id: seasonId,
    seasonNumber: getRankSeasonNumber(baseSeasonId, seasonId),
    label: formatRankSeasonLabel(seasonId, baseSeasonId),
    startsAt: getRankSeasonStart(seasonId)?.toISOString?.() ?? null,
    endsAt: getNextRankSeasonStart(getRankSeasonStart(seasonId) ?? new Date()).toISOString(),
    nextResetAt: getNextRankSeasonStart().toISOString(),
    current: seasonId === getCurrentRankSeasonId(),
    ...extras,
  };
}

function makeArchivedRankSeason(season, baseSeasonId) {
  const meta = makeRankSeasonMeta(season.seasonId, baseSeasonId);
  return makeRankSeasonMeta(season.seasonId, baseSeasonId, {
    label: season.label ?? formatRankSeasonLabel(season.seasonId, baseSeasonId),
    archivedAt: season.archivedAt ?? null,
    nextResetAt: meta.endsAt,
    current: false,
  });
}

function getRankSeasonStart(seasonId) {
  const parsed = parseRankSeasonId(seasonId);
  if (!parsed) {
    return null;
  }
  return new Date(Date.UTC(parsed.year, parsed.month - 1, 1, 0, 0, 0, 0) - KOREA_TIME_OFFSET_MS);
}

function getPlacementBaseLp(previousLp) {
  return clampPlacementNumber(
    Math.round(clampPlacementNumber(previousLp, 0, Number.MAX_SAFE_INTEGER) * PLACEMENT_PREVIOUS_SEASON_FACTOR),
    0,
    PLACEMENT_MAX_LP,
  );
}

function normalizeRankPlacementFields(record) {
  const hadPlacementState =
    record.placementGames != null ||
    record.placementWins != null ||
    record.placementDraws != null ||
    record.placementLosses != null ||
    record.placementMoveScore != null ||
    record.placementOpponentScore != null ||
    record.placementTotalMoves != null ||
    record.placementComplete != null ||
    record.placementBaseLp != null ||
    record.placementPreviousLp != null;
  const played = clampPlacementNumber((record.wins ?? 0) + (record.draws ?? 0) + (record.losses ?? 0), 0, Number.MAX_SAFE_INTEGER);
  const looksLikeLegacyCompletedPlacement =
    hadPlacementState &&
    played >= PLACEMENT_MATCHES &&
    record.placementComplete === false &&
    clampPlacementNumber(record.placementGames ?? 0, 0, PLACEMENT_MATCHES) === 0 &&
    clampPlacementNumber(record.placementWins ?? 0, 0, PLACEMENT_MATCHES) === 0 &&
    clampPlacementNumber(record.placementDraws ?? 0, 0, PLACEMENT_MATCHES) === 0 &&
    clampPlacementNumber(record.placementLosses ?? 0, 0, PLACEMENT_MATCHES) === 0;

  if (!hadPlacementState || looksLikeLegacyCompletedPlacement) {
    record.placementComplete = played >= PLACEMENT_MATCHES;
    if (record.placementComplete) {
      record.placementGames = PLACEMENT_MATCHES;
      record.placementWins = Math.min(record.wins ?? 0, PLACEMENT_MATCHES);
      record.placementDraws = Math.min(record.draws ?? 0, Math.max(0, PLACEMENT_MATCHES - record.placementWins));
      record.placementLosses = Math.min(
        record.losses ?? 0,
        Math.max(0, PLACEMENT_MATCHES - record.placementWins - record.placementDraws),
      );
      record.placementPreviousLp = Math.max(record.placementPreviousLp ?? 0, record.lp ?? 0);
    }
  }

  record.placementGames = clampPlacementNumber(
    record.placementGames ?? Math.min(PLACEMENT_MATCHES, played),
    0,
    PLACEMENT_MATCHES,
  );
  if (played < PLACEMENT_MATCHES) {
    record.placementGames = Math.min(record.placementGames, played);
    record.placementComplete = false;
  }
  record.placementWins = clampPlacementNumber(record.placementWins ?? Math.min(record.wins ?? 0, record.placementGames), 0, record.placementGames);
  record.placementDraws = clampPlacementNumber(record.placementDraws ?? 0, 0, Math.max(0, record.placementGames - record.placementWins));
  record.placementLosses = clampPlacementNumber(
    record.placementLosses ?? 0,
    0,
    Math.max(0, record.placementGames - record.placementWins - record.placementDraws),
  );
  record.placementMoveScore = clampPlacementNumber(record.placementMoveScore ?? 0, -PLACEMENT_MATCHES * 6, PLACEMENT_MATCHES * 18);
  record.placementOpponentScore = clampPlacementNumber(record.placementOpponentScore ?? 0, 0, PLACEMENT_OPPONENT_SCORE_CAP);
  record.placementTotalMoves = clampPlacementNumber(record.placementTotalMoves ?? 0, 0, Number.MAX_SAFE_INTEGER);
  record.placementComplete = Boolean(record.placementComplete) && record.placementGames >= PLACEMENT_MATCHES;
  record.placementBaseLp = clampPlacementNumber(record.placementBaseLp ?? 0, 0, PLACEMENT_MAX_LP);
  record.placementPreviousLp = clampPlacementNumber(record.placementPreviousLp ?? 0, 0, Number.MAX_SAFE_INTEGER);
}

function migrateLegacyRankPlacementRecords(players) {
  for (const category of CATEGORIES) {
    for (const record of Object.values(players[category] ?? {})) {
      if (!record) {
        continue;
      }
      const played = clampPlacementNumber((record.wins ?? 0) + (record.draws ?? 0) + (record.losses ?? 0), 0, Number.MAX_SAFE_INTEGER);
      if (record.placementComplete == null) {
        record.placementComplete = played >= PLACEMENT_MATCHES;
      }
      normalizeRankPlacementFields(record);
    }
  }
}

function migrateArchivedRankPlacementRecords(archive) {
  for (const season of Object.values(archive ?? {})) {
    if (season?.players) {
      migrateLegacyRankPlacementRecords(season.players);
    }
  }
}

function clampPlacementNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.floor(number)));
}

function stampRankRecordsWithSeason(players, seasonId) {
  for (const category of CATEGORIES) {
    for (const record of Object.values(players[category] ?? {})) {
      if (record) {
        record.seasonId = seasonId;
      }
    }
  }
}

function createEmptyPlayers() {
  return Object.fromEntries(CATEGORIES.map((category) => [category, {}]));
}

function archiveJsonRankSeason(data, previousSeason, archivedAt) {
  if (!previousSeason) {
    return;
  }
  const hasRecords = CATEGORIES.some((category) => Object.keys(data.players[category] ?? {}).length > 0);
  if (!hasRecords) {
    return;
  }
  data.rankSeasonArchive ??= {};
  data.rankSeasonArchive[previousSeason] = {
    seasonId: previousSeason,
    label: formatRankSeasonLabel(previousSeason, data.rankSeasonBase ?? previousSeason),
    archivedAt,
    players: JSON.parse(JSON.stringify(data.players)),
  };
}

function shouldRequireDatabase() {
  if (process.env.REQUIRE_DATABASE != null) {
    return !["0", "false", "no", "off"].includes(process.env.REQUIRE_DATABASE.toLowerCase());
  }
  return (
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_NAME)
  );
}

function readPositiveIntegerEnv(key, fallback) {
  const value = Number(process.env[key]);
  if (!Number.isFinite(value) || value < 1) {
    return fallback;
  }
  return Math.floor(value);
}

function normalizeEquippedCosmetics(value = {}) {
  return {
    ...DEFAULT_EQUIPPED_COSMETICS,
    ...(value ?? {}),
    updatedAt: value?.updatedAt ?? new Date().toISOString(),
  };
}

function makeHttpError(status, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  Object.assign(error, extra);
  return error;
}

async function loadJsonData(dataDir, rankingPath) {
  const DIRECT_MESSAGE_CACHE_LIMIT = readPositiveIntegerEnv("DIRECT_MESSAGE_CACHE_LIMIT", 500);
  const LOBBY_CHAT_RETENTION_LIMIT = readPositiveIntegerEnv("LOBBY_CHAT_RETENTION_LIMIT", 80);
  await mkdir(dataDir, { recursive: true });
  const data = structuredClone(DEFAULT_DATA);
  if (!existsSync(rankingPath)) {
    return data;
  }

  try {
    const parsed = JSON.parse(await readFile(rankingPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid account data root");
    }
    data.rankSeason = parsed.rankSeason ?? null;
    data.rankSeasonBase = parsed.rankSeasonBase ?? data.rankSeason ?? null;
    data.rankSeasonArchive = parsed.rankSeasonArchive ?? {};
    data.rankPlacementVersion = parsed.rankPlacementVersion ?? null;
    data.users = parsed.users ?? {};
    for (const user of Object.values(data.users)) {
      if (user) {
        user.needsNicknameSetup = Boolean(user.needsNicknameSetup);
      }
    }
    data.identities = parsed.identities ?? {};
    data.sessions = parsed.sessions ?? {};
    data.players = Object.fromEntries(CATEGORIES.map((category) => [category, parsed.players?.[category] ?? {}]));
    data.matches = parsed.matches ?? {};
    data.reports = parsed.reports ?? {};
    data.feedback = parsed.feedback ?? {};
    data.systemNotices = parsed.systemNotices ?? {};
    data.noticeReads = parsed.noticeReads ?? {};
    data.blocks = parsed.blocks ?? {};
    data.friends = parsed.friends ?? {};
    data.wallets = parsed.wallets ?? {};
    data.inventory = parsed.inventory ?? {};
    data.equippedCosmetics = parsed.equippedCosmetics ?? {};
    data.economyTransactions = parsed.economyTransactions ?? {};
    data.recordResets = parsed.recordResets ?? {};
    for (const userId of Object.keys(data.users ?? {})) {
      data.inventory[userId] ??= {};
      data.equippedCosmetics[userId] = normalizeEquippedCosmetics(data.equippedCosmetics[userId]);
      data.recordResets[userId] ??= { userId, resetAt: null, updatedAt: new Date().toISOString() };
    }
    data.directMessages = Array.isArray(parsed.directMessages)
      ? parsed.directMessages.slice(-DIRECT_MESSAGE_CACHE_LIMIT)
      : [];
    data.lobbyChat = Array.isArray(parsed.lobbyChat) ? parsed.lobbyChat.slice(-LOBBY_CHAT_RETENTION_LIMIT) : [];
    migrateLegacyRankPlacementRecords(data.players);
    migrateArchivedRankPlacementRecords(data.rankSeasonArchive);
    if (data.rankPlacementVersion !== RANK_PLACEMENT_SCHEMA_VERSION) {
      data.rankPlacementVersion = RANK_PLACEMENT_SCHEMA_VERSION;
    }
  } catch (error) {
    throw new Error("Stored account data could not be loaded; refusing to overwrite it.", { cause: error });
  }
  return data;
}

async function initPostgres(pool) {
  await pool.query(`
    create table if not exists app_state (
      key text primary key,
      value text not null,
      updated_at timestamptz not null default now()
    );

    create table if not exists users (
      id text primary key,
      nickname text not null,
      nickname_changed_at timestamptz,
      needs_nickname_setup boolean not null default false,
      status text not null default 'active',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists auth_identities (
      provider text not null,
      provider_user_id text not null,
      user_id text not null references users(id) on delete cascade,
      primary key (provider, provider_user_id)
    );

    create table if not exists rank_records (
      user_id text not null references users(id) on delete cascade,
      category text not null,
      season_id text,
      lp integer not null default 0,
      wins integer not null default 0,
      draws integer not null default 0,
      losses integer not null default 0,
      win_streak integer not null default 0,
      loss_streak integer not null default 0,
      placement_games integer not null default 0,
      placement_wins integer not null default 0,
      placement_draws integer not null default 0,
      placement_losses integer not null default 0,
      placement_move_score integer not null default 0,
      placement_opponent_score integer not null default 0,
      placement_total_moves integer not null default 0,
      placement_complete boolean not null default false,
      placement_base_lp integer not null default 0,
      placement_previous_lp integer not null default 0,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      primary key (user_id, category)
    );

    create table if not exists rank_record_snapshots (
      season_id text not null,
      user_id text not null references users(id) on delete cascade,
      category text not null,
      lp integer not null default 0,
      wins integer not null default 0,
      draws integer not null default 0,
      losses integer not null default 0,
      win_streak integer not null default 0,
      loss_streak integer not null default 0,
      placement_games integer not null default 0,
      placement_wins integer not null default 0,
      placement_draws integer not null default 0,
      placement_losses integer not null default 0,
      placement_move_score integer not null default 0,
      placement_opponent_score integer not null default 0,
      placement_total_moves integer not null default 0,
      placement_complete boolean not null default false,
      placement_base_lp integer not null default 0,
      placement_previous_lp integer not null default 0,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      archived_at timestamptz not null default now(),
      primary key (season_id, user_id, category)
    );

    create table if not exists sessions (
      token_hash text primary key,
      user_id text not null references users(id) on delete cascade,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    );

    create table if not exists matches (
      id text primary key,
      category text not null,
      mode text not null,
      black_user_id text references users(id),
      white_user_id text references users(id),
      winner text not null,
      end_reason text not null,
      created_at timestamptz not null,
      finished_at timestamptz not null
    );

    create table if not exists reports (
      id text primary key,
      reporter_user_id text not null references users(id),
      reported_user_id text not null references users(id),
      match_id text,
      reason text not null,
      detail text not null default '',
      status text not null default 'open',
      created_at timestamptz not null default now()
    );

    create table if not exists blocks (
      blocker_user_id text not null references users(id) on delete cascade,
      blocked_user_id text not null references users(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (blocker_user_id, blocked_user_id)
    );

    create table if not exists friendships (
      id text primary key,
      requester_user_id text not null references users(id) on delete cascade,
      addressee_user_id text not null references users(id) on delete cascade,
      status text not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists wallets (
      user_id text primary key references users(id) on delete cascade,
      coins integer not null default 0,
      credits integer not null default 0,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists inventory_items (
      user_id text not null references users(id) on delete cascade,
      item_id text not null,
      quantity integer not null default 0,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      primary key (user_id, item_id)
    );

    create table if not exists equipped_cosmetics (
      user_id text primary key references users(id) on delete cascade,
      board_skin text not null default 'board_royal',
      stone_skin text not null default 'stone_classic',
      piece_skin text not null default 'piece_classic',
      profile_frame text not null default 'frame_none',
      emote_pack text not null default 'emote_courtesy',
      updated_at timestamptz not null default now()
    );

    create table if not exists economy_transactions (
      id text primary key,
      user_id text not null references users(id) on delete cascade,
      type text not null,
      item_id text,
      coins_delta integer not null default 0,
      credits_delta integer not null default 0,
      created_at timestamptz not null default now()
    );

    create table if not exists record_resets (
      user_id text primary key references users(id) on delete cascade,
      reset_at timestamptz,
      updated_at timestamptz not null default now()
    );

    create table if not exists direct_messages (
      id text primary key,
      sender_user_id text not null references users(id) on delete cascade,
      receiver_user_id text not null references users(id) on delete cascade,
      sender_nickname text not null,
      receiver_nickname text not null,
      body text not null,
      created_at timestamptz not null default now()
    );

    create table if not exists chat_messages (
      id text primary key,
      scope text not null,
      room_id text,
      user_id text not null references users(id) on delete cascade,
      nickname text not null,
      body text not null,
      created_at timestamptz not null default now()
    );
  `);
  await pool.query(`alter table users add column if not exists needs_nickname_setup boolean not null default false`);
  await initSupportPostgres(pool);
  await pool.query(`alter table rank_records add column if not exists win_streak integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists loss_streak integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists season_id text`);
  await pool.query(`alter table rank_records add column if not exists placement_games integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_wins integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_draws integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_losses integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_move_score integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_opponent_score integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_total_moves integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_complete boolean not null default false`);
  await pool.query(`alter table rank_records add column if not exists placement_base_lp integer not null default 0`);
  await pool.query(`alter table rank_records add column if not exists placement_previous_lp integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_games integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_wins integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_draws integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_losses integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_move_score integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_opponent_score integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_total_moves integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_complete boolean not null default false`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_base_lp integer not null default 0`);
  await pool.query(`alter table rank_record_snapshots add column if not exists placement_previous_lp integer not null default 0`);
  await migratePostgresRankPlacementRecords(pool);
  try {
    await pool.query(`
      create unique index if not exists users_nickname_active_unique
      on users (lower(nickname))
      where status = 'active'
    `);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.warn(`Nickname uniqueness index unavailable: ${message}`);
  }
  await pool.query(`
    create index if not exists sessions_expires_at_idx
      on sessions (expires_at);
    create index if not exists rank_records_category_lp_idx
      on rank_records (category, placement_complete, lp desc);
    create index if not exists matches_finished_at_idx
      on matches (finished_at desc);
    create index if not exists matches_black_user_finished_at_idx
      on matches (black_user_id, finished_at desc);
    create index if not exists matches_white_user_finished_at_idx
      on matches (white_user_id, finished_at desc);
    create index if not exists friendships_addressee_status_idx
      on friendships (addressee_user_id, status, updated_at desc);
    create index if not exists friendships_requester_status_idx
      on friendships (requester_user_id, status, updated_at desc);
    create index if not exists direct_messages_receiver_created_at_idx
      on direct_messages (receiver_user_id, created_at desc);
    create index if not exists direct_messages_sender_created_at_idx
      on direct_messages (sender_user_id, created_at desc);
    create index if not exists chat_messages_scope_created_at_idx
      on chat_messages (scope, created_at desc);
    create index if not exists inventory_items_user_idx
      on inventory_items (user_id);
    create index if not exists economy_transactions_user_created_at_idx
      on economy_transactions (user_id, created_at desc);
  `);
  await pool.query(`delete from sessions where expires_at <= now()`);
  await prunePostgresOperationalData(pool);
}

async function prunePostgresOperationalData(pool) {
  await pool.query(
    `
      delete from chat_messages
      where scope = 'lobby'
        and id not in (
          select id from chat_messages
          where scope = 'lobby'
          order by created_at desc
          limit $1
        )
    `,
    [readPositiveIntegerEnv("LOBBY_CHAT_RETENTION_LIMIT", 80)],
  );
  await prunePostgresDirectMessages(pool, readPositiveIntegerEnv("DIRECT_MESSAGE_CACHE_LIMIT", 500));
}

async function prunePostgresDirectMessages(executor, limit) {
  await executor.query(
    `delete from direct_messages where id not in (
       select id from direct_messages order by created_at desc, id desc limit $1
     )`, [limit],
  );
}

async function ensurePostgresRankSeason(pool, data, currentSeason) {
  const state = await pool.query(`select key, value from app_state where key in ('rank_season', 'rank_season_base')`);
  const stateValues = Object.fromEntries(state.rows.map((row) => [row.key, row.value]));
  const storedSeason = stateValues.rank_season ?? null;
  const baseSeason = stateValues.rank_season_base ?? storedSeason ?? currentSeason;

  await upsertPostgresAppState(pool, "rank_season_base", baseSeason);
  data.rankSeasonBase = baseSeason;

  if (!storedSeason) {
    await pool.query(`update rank_records set season_id = $1 where season_id is null`, [currentSeason]);
    await upsertPostgresAppState(pool, "rank_season", currentSeason);
    data.rankSeason = currentSeason;
    return;
  }

  if (storedSeason !== currentSeason) {
    await archivePostgresRankSeason(pool, storedSeason, currentSeason, new Date().toISOString());
    data.rankSeason = currentSeason;
    return;
  }

  await pool.query(`update rank_records set season_id = $1 where season_id is null`, [currentSeason]);
  data.rankSeason = currentSeason;
}

async function upsertPostgresAppState(pool, key, value) {
  await pool.query(
    `insert into app_state (key, value, updated_at)
     values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`,
    [key, value],
  );
}

async function migratePostgresRankPlacementRecords(pool) {
  const state = await pool.query(`select value from app_state where key = $1 limit 1`, [RANK_PLACEMENT_SCHEMA_KEY]);
  if (state.rows[0]?.value === RANK_PLACEMENT_SCHEMA_VERSION) {
    return;
  }

  await pool.query(
    `with placement_totals as (
       select
         user_id,
         category,
         least(greatest(wins + draws + losses, 0), $1) as games,
         least(wins, least(greatest(wins + draws + losses, 0), $1)) as wins
       from rank_records
       where wins + draws + losses < $1
     )
     update rank_records
     set placement_complete = false,
         placement_games = placement_totals.games,
         placement_wins = placement_totals.wins,
         placement_draws = least(rank_records.draws, greatest(0, placement_totals.games - placement_totals.wins)),
         placement_losses = least(
           rank_records.losses,
           greatest(0, placement_totals.games - placement_totals.wins - least(rank_records.draws, greatest(0, placement_totals.games - placement_totals.wins)))
         ),
         placement_previous_lp = greatest(placement_previous_lp, lp)
     from placement_totals
     where rank_records.user_id = placement_totals.user_id
       and rank_records.category = placement_totals.category`,
    [PLACEMENT_MATCHES],
  );

  await pool.query(
    `update rank_records
     set placement_complete = true,
         placement_games = $1,
         placement_wins = least(wins, $1),
         placement_draws = least(draws, greatest(0, $1 - least(wins, $1))),
         placement_losses = least(losses, greatest(0, $1 - least(wins, $1) - least(draws, greatest(0, $1 - least(wins, $1))))),
         placement_previous_lp = greatest(placement_previous_lp, lp)
     where wins + draws + losses >= $1`,
    [PLACEMENT_MATCHES],
  );
  await upsertPostgresAppState(pool, RANK_PLACEMENT_SCHEMA_KEY, RANK_PLACEMENT_SCHEMA_VERSION);
}

async function archivePostgresRankSeason(pool, previousSeason, currentSeason, archivedAt, initializeRecords) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into rank_record_snapshots
         (season_id, user_id, category, lp, wins, draws, losses, win_streak, loss_streak,
          placement_games, placement_wins, placement_draws, placement_losses, placement_move_score,
          placement_opponent_score, placement_total_moves, placement_complete, placement_base_lp,
          placement_previous_lp, created_at, updated_at, archived_at)
       select coalesce(season_id, $1), user_id, category, lp, wins, draws, losses, win_streak, loss_streak,
              placement_games, placement_wins, placement_draws, placement_losses, placement_move_score,
              placement_opponent_score, placement_total_moves, placement_complete, placement_base_lp,
              placement_previous_lp, created_at, updated_at, $2::timestamptz
       from rank_records
       on conflict (season_id, user_id, category) do update set
         lp = excluded.lp,
         wins = excluded.wins,
         draws = excluded.draws,
         losses = excluded.losses,
         win_streak = excluded.win_streak,
         loss_streak = excluded.loss_streak,
         placement_games = excluded.placement_games,
         placement_wins = excluded.placement_wins,
         placement_draws = excluded.placement_draws,
         placement_losses = excluded.placement_losses,
         placement_move_score = excluded.placement_move_score,
         placement_opponent_score = excluded.placement_opponent_score,
         placement_total_moves = excluded.placement_total_moves,
         placement_complete = excluded.placement_complete,
         placement_base_lp = excluded.placement_base_lp,
         placement_previous_lp = excluded.placement_previous_lp,
         updated_at = excluded.updated_at,
         archived_at = excluded.archived_at`,
      [previousSeason, archivedAt],
    );
    await client.query(`delete from rank_records`);
    await initializeRecords?.(client);
    await upsertPostgresAppState(client, "rank_season", currentSeason);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function loadPostgresData(pool, data) {
  await loadSupportPostgres(pool, data);
  data.users = {};
  data.identities = {};
  data.sessions = {};
  data.rankSeason = getCurrentRankSeasonId();
  data.rankSeasonBase = data.rankSeason;
  data.rankSeasonArchive = {};
  data.players = createEmptyPlayers();
  data.matches = {};
  data.reports = {};
  data.blocks = {};
  data.friends = {};
  data.wallets = {};
  data.inventory = {};
  data.equippedCosmetics = {};
  data.economyTransactions = {};
  data.recordResets = {};
  data.directMessages = [];
  data.lobbyChat = [];

  const users = await pool.query(`select * from users`);
  for (const row of users.rows) {
    data.users[row.id] = {
      id: row.id,
      nickname: row.nickname,
      nicknameChangedAt: row.nickname_changed_at?.toISOString?.() ?? row.nickname_changed_at ?? null,
      needsNicknameSetup: Boolean(row.needs_nickname_setup),
      status: row.status,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
  }

  const identities = await pool.query(`select * from auth_identities`);
  for (const row of identities.rows) {
    data.identities[`${row.provider}:${row.provider_user_id}`] = row.user_id;
  }

  const sessions = await pool.query(`select * from sessions where expires_at > now()`);
  for (const row of sessions.rows) {
    data.sessions[row.token_hash] = {
      tokenHash: row.token_hash,
      userId: row.user_id,
      expiresAt: row.expires_at?.toISOString?.() ?? row.expires_at,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    };
  }

  const rankState = await pool.query(`select key, value from app_state where key in ('rank_season', 'rank_season_base')`);
  const rankStateValues = Object.fromEntries(rankState.rows.map((row) => [row.key, row.value]));
  data.rankSeason = rankStateValues.rank_season ?? getCurrentRankSeasonId();
  data.rankSeasonBase = rankStateValues.rank_season_base ?? data.rankSeason;
  data.rankPlacementVersion = RANK_PLACEMENT_SCHEMA_VERSION;

  const ranks = await pool.query(`select * from rank_records`);
  for (const row of ranks.rows) {
    const user = data.users[row.user_id];
    data.players[row.category] ??= {};
    const record = {
      id: row.user_id,
      name: user?.nickname ?? "Player",
      lp: row.lp,
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      winStreak: row.win_streak ?? 0,
      lossStreak: row.loss_streak ?? 0,
      placementGames: row.placement_games ?? 0,
      placementWins: row.placement_wins ?? 0,
      placementDraws: row.placement_draws ?? 0,
      placementLosses: row.placement_losses ?? 0,
      placementMoveScore: row.placement_move_score ?? 0,
      placementOpponentScore: row.placement_opponent_score ?? 0,
      placementTotalMoves: row.placement_total_moves ?? 0,
      placementComplete: row.placement_complete ?? false,
      placementBaseLp: row.placement_base_lp ?? 0,
      placementPreviousLp: row.placement_previous_lp ?? 0,
      seasonId: row.season_id ?? data.rankSeason,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
    normalizeRankPlacementFields(record);
    data.players[row.category][row.user_id] = record;
  }

  const snapshots = await pool.query(`select * from rank_record_snapshots order by season_id desc, category asc`);
  for (const row of snapshots.rows) {
    const user = data.users[row.user_id];
    const seasonId = row.season_id;
    if (!seasonId) {
      continue;
    }
    data.rankSeasonArchive[seasonId] ??= {
      seasonId,
      label: formatRankSeasonLabel(seasonId, data.rankSeasonBase ?? seasonId),
      archivedAt: row.archived_at?.toISOString?.() ?? row.archived_at ?? null,
      players: createEmptyPlayers(),
    };
    const record = {
      id: row.user_id,
      name: user?.nickname ?? "Player",
      lp: row.lp,
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      winStreak: row.win_streak ?? 0,
      lossStreak: row.loss_streak ?? 0,
      placementGames: row.placement_games ?? 0,
      placementWins: row.placement_wins ?? 0,
      placementDraws: row.placement_draws ?? 0,
      placementLosses: row.placement_losses ?? 0,
      placementMoveScore: row.placement_move_score ?? 0,
      placementOpponentScore: row.placement_opponent_score ?? 0,
      placementTotalMoves: row.placement_total_moves ?? 0,
      placementComplete: row.placement_complete ?? false,
      placementBaseLp: row.placement_base_lp ?? 0,
      placementPreviousLp: row.placement_previous_lp ?? 0,
      seasonId,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
    normalizeRankPlacementFields(record);
    data.rankSeasonArchive[seasonId].players[row.category] ??= {};
    data.rankSeasonArchive[seasonId].players[row.category][row.user_id] = record;
  }

  const matches = await pool.query(`select * from matches`);
  for (const row of matches.rows) {
    data.matches[row.id] = {
      id: row.id,
      category: row.category,
      mode: row.mode,
      blackUserId: row.black_user_id,
      whiteUserId: row.white_user_id,
      winner: row.winner,
      endReason: row.end_reason,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
      finishedAt: row.finished_at?.toISOString?.() ?? row.finished_at,
    };
  }

  const reports = await pool.query(`select * from reports`);
  for (const row of reports.rows) {
    data.reports[row.id] = {
      id: row.id,
      reporterUserId: row.reporter_user_id,
      reportedUserId: row.reported_user_id,
      matchId: row.match_id,
      reason: row.reason,
      detail: row.detail,
      status: row.status,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    };
  }

  const blocks = await pool.query(`select * from blocks`);
  for (const row of blocks.rows) {
    data.blocks[`${row.blocker_user_id}:${row.blocked_user_id}`] = {
      blockerUserId: row.blocker_user_id,
      blockedUserId: row.blocked_user_id,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    };
  }

  const friendships = await pool.query(`select * from friendships`);
  for (const row of friendships.rows) {
    data.friends[row.id] = {
      id: row.id,
      requesterUserId: row.requester_user_id,
      addresseeUserId: row.addressee_user_id,
      status: row.status,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
  }

  const wallets = await pool.query(`select * from wallets`);
  for (const row of wallets.rows) {
    data.wallets[row.user_id] = {
      userId: row.user_id,
      coins: row.coins,
      credits: row.credits,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
  }

  const inventoryItems = await pool.query(`select * from inventory_items`);
  for (const row of inventoryItems.rows) {
    data.inventory[row.user_id] ??= {};
    data.inventory[row.user_id][row.item_id] = {
      itemId: row.item_id,
      quantity: row.quantity,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
  }

  const equippedCosmetics = await pool.query(`select * from equipped_cosmetics`);
  for (const row of equippedCosmetics.rows) {
    data.equippedCosmetics[row.user_id] = normalizeEquippedCosmetics({
      boardSkin: row.board_skin,
      stoneSkin: row.stone_skin,
      pieceSkin: row.piece_skin,
      profileFrame: row.profile_frame,
      emotePack: row.emote_pack,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    });
  }

  const economyTransactions = await pool.query(`
    select * from economy_transactions
    order by created_at desc
    limit 2000
  `);
  for (const row of economyTransactions.rows) {
    data.economyTransactions[row.id] = {
      id: row.id,
      userId: row.user_id,
      type: row.type,
      itemId: row.item_id,
      coinsDelta: row.coins_delta,
      creditsDelta: row.credits_delta,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    };
  }

  const recordResets = await pool.query(`select * from record_resets`);
  for (const row of recordResets.rows) {
    data.recordResets[row.user_id] = {
      userId: row.user_id,
      resetAt: row.reset_at?.toISOString?.() ?? row.reset_at ?? null,
      updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    };
  }

  for (const userId of Object.keys(data.users)) {
    data.inventory[userId] ??= {};
    data.equippedCosmetics[userId] = normalizeEquippedCosmetics(data.equippedCosmetics[userId]);
    data.recordResets[userId] ??= { userId, resetAt: null, updatedAt: new Date().toISOString() };
  }

  const directMessages = await pool.query(`
    select * from direct_messages
    order by created_at desc
    limit $1
  `, [readPositiveIntegerEnv("DIRECT_MESSAGE_CACHE_LIMIT", 500)]);
  data.directMessages = directMessages.rows
    .reverse()
    .map((row) => ({
      id: row.id,
      senderUserId: row.sender_user_id,
      receiverUserId: row.receiver_user_id,
      senderNickname: row.sender_nickname,
      receiverNickname: row.receiver_nickname,
      body: row.body,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    }));

  const lobbyChat = await pool.query(`
    select * from chat_messages
    where scope = 'lobby'
    order by created_at desc
    limit 80
  `);
  data.lobbyChat = lobbyChat.rows
    .reverse()
    .map((row) => ({
      id: row.id,
      scope: row.scope,
      roomId: row.room_id,
      userId: row.user_id,
      nickname: row.nickname,
      body: row.body,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    }));
}

function sanitizeNickname(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  return raw.replace(/[<>]/g, "").replace(/\s+/g, " ").slice(0, 20);
}

function sanitizeDirectMessageBody(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  return raw.replace(/[<>]/g, "").replace(/\s+/g, " ").slice(0, 1000);
}

function nicknameKey(value) {
  return sanitizeNickname(value).toLowerCase();
}

function makeFriendshipId(a, b) {
  return [a, b].sort().join(":");
}
