import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATABASE_URL = "";
process.env.REQUIRE_DATABASE = "false";
process.env.NODE_ENV = "test";

const { createStore } = await import("../server/store.js");

async function withStore(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-store-"));
  const store = await createStore({
    dataDir: root,
    rankingPath: path.join(root, "rankings.json"),
  });

  try {
    await run(store, root);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
}

test("creates unique nicknames and marks duplicate OAuth nicknames for setup", async () => {
  await withStore(async (store) => {
    const first = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "first",
      nickname: "Player",
    });
    const second = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "second",
      nickname: "Player",
    });

    assert.equal(first.nickname, "Player");
    assert.notEqual(second.nickname, first.nickname);
    assert.equal(second.needsNicknameSetup, true);
    assert.ok(store.data.players.gomoku[first.id]);
    assert.ok(store.data.players.chess[first.id]);
    assert.ok(store.data.players.baduk[first.id]);
    assert.ok(store.data.players.go[first.id]);
  });
});

test("rejects duplicate nickname changes", async () => {
  await withStore(async (store) => {
    const first = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "first",
      nickname: "Alpha",
    });
    const second = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "second",
      nickname: "Beta",
    });

    await assert.rejects(
      () => store.updateNickname(second.id, first.nickname),
      (error) => error?.status === 409,
    );

    const updated = await store.updateNickname(second.id, "Gamma");
    assert.equal(updated.nickname, "Gamma");
    assert.equal(updated.needsNicknameSetup, false);
  });
});

test("social writes cannot resurrect relationships for a deleted account", async () => {
  await withStore(async (store) => {
    const left = await store.upsertOAuthUser({ provider: "test", providerUserId: "deleted-left", nickname: "Left" });
    const right = await store.upsertOAuthUser({ provider: "test", providerUserId: "deleted-right", nickname: "Right" });
    const deletion = store.deleteUserAccount(left.id);
    const writes = await Promise.allSettled([
      store.requestFriend(right.id, left.id),
      store.createBlock(right.id, left.id),
      store.createDirectMessage({ senderUserId: right.id, receiverUserId: left.id, body: "No resurrection" }),
    ]);
    await deletion;
    assert.ok(writes.every((result) => result.status === "rejected" && result.reason.status === 404));
    assert.deepEqual(store.data.friends, {});
    assert.deepEqual(store.data.blocks, {});
    assert.deepEqual(store.data.directMessages, []);
  });
});

test("concurrent OAuth callbacks preserve one identity and unique nicknames", async () => {
  await withStore(async (store) => {
    const sameIdentity = await Promise.all(Array.from({ length: 6 }, () => store.upsertOAuthUser({
      provider: "test", providerUserId: "same", nickname: "SameName",
    })));
    assert.equal(new Set(sameIdentity.map((user) => user.id)).size, 1);

    const differentIdentities = await Promise.all(Array.from({ length: 6 }, (_, index) => store.upsertOAuthUser({
      provider: "test", providerUserId: `different-${index}`, nickname: "SharedName",
    })));
    assert.equal(new Set(differentIdentities.map((user) => user.nickname.toLowerCase())).size, 6);
    assert.equal(differentIdentities.filter((user) => !user.needsNicknameSetup).length, 1);
  });
});

test("concurrent nickname updates cannot claim the same nickname", async () => {
  await withStore(async (store) => {
    const first = await store.upsertOAuthUser({ provider: "test", providerUserId: "a", nickname: "First" });
    const second = await store.upsertOAuthUser({ provider: "test", providerUserId: "b", nickname: "Second" });
    const updates = await Promise.allSettled([
      store.updateNickname(first.id, "ReservedName"),
      store.updateNickname(second.id, "reservedname"),
    ]);
    assert.equal(updates.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(updates.find((result) => result.status === "rejected")?.reason.status, 409);
  });
});

test("concurrent JSON writes leave a complete readable snapshot", async () => {
  await withStore(async (store, root) => {
    const user = await store.upsertOAuthUser({ provider: "test", providerUserId: "writer", nickname: "Writer" });
    await Promise.all(Array.from({ length: 20 }, (_, index) => store.createLobbyChatMessage({
      userId: user.id, nickname: user.nickname, body: `Message ${index} ${"x".repeat(index * 5)}`,
    })));
    const persisted = JSON.parse(await readFile(path.join(root, "rankings.json"), "utf8"));
    assert.equal(persisted.lobbyChat.length, 20);
    assert.equal(persisted.users[user.id].nickname, user.nickname);
  });
});

test("a failed purchase restores currency, inventory and transaction history", async () => {
  await withStore(async (store, root) => {
    const user = await store.upsertOAuthUser({ provider: "test", providerUserId: "buyer", nickname: "Buyer" });
    const before = store.getEconomyState(user.id);
    const transactionsBefore = Object.keys(store.data.economyTransactions);
    const rankingPath = path.join(root, "rankings.json");
    await rm(rankingPath);
    await mkdir(rankingPath);
    await assert.rejects(() => store.purchaseInventoryItem(user.id, { itemId: "board_ebony", coins: 260 }));
    assert.deepEqual(store.getEconomyState(user.id), before);
    assert.deepEqual(Object.keys(store.data.economyTransactions), transactionsBefore);
  });
});

test("a record reset consumes its item atomically without changing rank records", async () => {
  await withStore(async (store) => {
    const user = await store.upsertOAuthUser({ provider: "test", providerUserId: "reset", nickname: "Resetter" });
    const rankBefore = structuredClone(store.data.players);
    await store.purchaseInventoryItem(user.id, { itemId: "record_reset", coins: 420 });
    await store.consumeInventoryItem(user.id, "record_reset", { resetRecords: true });
    assert.equal(store.getEconomyState(user.id).inventory.record_reset, undefined);
    assert.ok(store.getRecordResetAt(user.id));
    assert.deepEqual(store.data.players, rankBefore);
    await assert.rejects(() => store.consumeInventoryItem(user.id, "record_reset", { resetRecords: true }),
      (error) => error.status === 409);
  });
});

test("failed nickname and account deletion writes restore the JSON account", async () => {
  await withStore(async (store, root) => {
    const user = await store.upsertOAuthUser({ provider: "test", providerUserId: "rollback", nickname: "Original" });
    const peer = await store.upsertOAuthUser({ provider: "test", providerUserId: "rollback-peer", nickname: "Peer" });
    await store.createSession("rollback-session", user.id, new Date(Date.now() + 60000).toISOString());
    await store.requestFriend(user.id, peer.id);
    await store.createDirectMessage({ senderUserId: user.id, receiverUserId: peer.id, body: "Keep me" });
    const before = structuredClone(store.data);
    const rankingPath = path.join(root, "rankings.json");
    await rm(rankingPath);
    await mkdir(rankingPath);
    await assert.rejects(() => store.updateNickname(user.id, "Uncommitted"));
    assert.deepEqual(store.data, before);
    await assert.rejects(() => store.deleteUserAccount(user.id));
    assert.deepEqual(store.data, before);
    assert.equal(store.getUserBySessionHash("rollback-session").id, user.id);
  });
});

test("ranked opponents commit together and failed JSON writes restore both records", async () => {
  await withStore(async (store, root) => {
    const left = await store.upsertOAuthUser({ provider: "test", providerUserId: "rank-left", nickname: "Left" });
    const right = await store.upsertOAuthUser({ provider: "test", providerUserId: "rank-right", nickname: "Right" });
    const previous = structuredClone(store.data.players.gomoku);
    const updates = [{ ...previous[left.id], wins: 1 }, { ...previous[right.id], losses: 1 }];
    const rankingPath = path.join(root, "rankings.json");
    await rm(rankingPath);
    await mkdir(rankingPath);
    await assert.rejects(() => store.saveRankRecords("gomoku", updates));
    assert.deepEqual(store.data.players.gomoku, previous);
    await rm(rankingPath, { recursive: true });
    await store.saveRankRecords("gomoku", updates);
    const persisted = JSON.parse(await readFile(rankingPath, "utf8"));
    assert.equal(persisted.players.gomoku[left.id].wins, 1);
    assert.equal(persisted.players.gomoku[right.id].losses, 1);
  });
});

test("failed report, lobby chat and match writes do not publish uncommitted data", async () => {
  await withStore(async (store, root) => {
    const left = await store.upsertOAuthUser({ provider: "test", providerUserId: "atomic-left", nickname: "AtomicLeft" });
    const right = await store.upsertOAuthUser({ provider: "test", providerUserId: "atomic-right", nickname: "AtomicRight" });
    const before = structuredClone(store.data);
    const rankingPath = path.join(root, "rankings.json");
    await rm(rankingPath);
    await mkdir(rankingPath);
    await assert.rejects(() => store.createReport({ reporterUserId: left.id, reportedUserId: right.id, reason: "abuse" }));
    assert.deepEqual(store.data.reports, before.reports);
    await assert.rejects(() => store.createLobbyChatMessage({ userId: left.id, nickname: left.nickname, body: "Not committed" }));
    assert.deepEqual(store.data.lobbyChat, before.lobbyChat);
    await assert.rejects(() => store.recordMatch({ id: "uncommitted-match", category: "go", mode: "casual",
      blackUserId: left.id, whiteUserId: right.id, winner: "black", endReason: "resign",
      createdAt: new Date().toISOString(), finishedAt: new Date().toISOString() }));
    assert.deepEqual(store.data.matches, before.matches);
  });
});

test("failed season rotation preserves the previous ladder and can be retried", async () => {
  await withStore(async (store, root) => {
    const user = await store.upsertOAuthUser({ provider: "test", providerUserId: "season-rollback", nickname: "SeasonRollback" });
    store.data.rankSeason = "2000-01";
    for (const records of Object.values(store.data.players)) {
      Object.assign(records[user.id], { seasonId: "2000-01", lp: 620, wins: 6, placementGames: 6, placementComplete: true });
    }
    const before = structuredClone(store.data);
    const rankingPath = path.join(root, "rankings.json");
    await rm(rankingPath);
    await mkdir(rankingPath);
    await assert.rejects(() => store.rotateRankSeasonIfNeeded());
    assert.equal(store.data.rankSeason, before.rankSeason);
    assert.deepEqual(store.data.players, before.players);
    assert.deepEqual(store.data.rankSeasonArchive, before.rankSeasonArchive);
    await rm(rankingPath, { recursive: true });
    assert.equal(await store.rotateRankSeasonIfNeeded(), true);
    const persisted = JSON.parse(await readFile(rankingPath, "utf8"));
    assert.equal(persisted.rankSeasonArchive["2000-01"].players.go[user.id].lp, 620);
    assert.equal(persisted.players.go[user.id].placementPreviousLp, 620);
  });
});

test("rank result updates queued across season rotation use the new season atomically", async () => {
  await withStore(async (store) => {
    const left = await store.upsertOAuthUser({ provider: "test", providerUserId: "boundary-left", nickname: "BoundaryLeft" });
    const right = await store.upsertOAuthUser({ provider: "test", providerUserId: "boundary-right", nickname: "BoundaryRight" });
    store.data.rankSeason = "2000-01";
    for (const record of Object.values(store.data.players.go)) {
      Object.assign(record, { seasonId: "2000-01", lp: 620, wins: 6, placementGames: 6, placementComplete: true });
    }
    const participants = [left, right].map((user) => ({ id: user.id, name: user.nickname }));
    const rotation = store.rotateRankSeasonIfNeeded();
    const update = store.updateRankRecords("go", participants, (records) => {
      assert.ok(records.every((record) => record.seasonId !== "2000-01" && record.wins === 0 && !record.placementComplete));
      return records.map((record, index) => ({ ...record, wins: index === 0 ? 1 : 0, losses: index === 1 ? 1 : 0 }));
    });
    await Promise.all([rotation, update]);
    assert.equal(store.getRankSeasonPlayers("2000-01").go[left.id].wins, 6);
    assert.equal(store.data.players.go[left.id].wins, 1);
    assert.equal(store.data.players.go[right.id].losses, 1);
    assert.equal(store.data.players.go[left.id].placementPreviousLp, 620);
    await Promise.all(Array.from({ length: 3 }, () => store.updateRankRecords("go", participants,
      (records) => records.map((record) => ({ ...record, wins: record.wins + 1 })))));
    assert.equal(store.data.players.go[left.id].wins, 4);
    assert.equal(store.data.players.go[right.id].wins, 3);
  });
});

test("reports and public chat cannot be written after account deletion", async () => {
  await withStore(async (store) => {
    const left = await store.upsertOAuthUser({ provider: "test", providerUserId: "removed-author", nickname: "RemovedAuthor" });
    const right = await store.upsertOAuthUser({ provider: "test", providerUserId: "remaining-author", nickname: "RemainingAuthor" });
    const deletion = store.deleteUserAccount(left.id);
    const results = await Promise.allSettled([
      store.createReport({ reporterUserId: left.id, reportedUserId: right.id, reason: "abuse" }),
      store.createLobbyChatMessage({ userId: left.id, nickname: left.nickname, body: "Stale session" }),
    ]);
    await deletion;
    assert.ok(results.every((result) => result.status === "rejected" && result.reason.status === 404));
    assert.deepEqual(store.data.reports, {});
    assert.deepEqual(store.data.lobbyChat, []);
  });
});

test("corrupt persisted JSON fails closed without replacing account data", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-corrupt-store-"));
  const rankingPath = path.join(root, "rankings.json");
  const content = '{"users":{"existing-user":';
  let store;
  try {
    await writeFile(rankingPath, content);
    await assert.rejects(async () => { store = await createStore({ dataDir: root, rankingPath }); });
    assert.equal(await readFile(rankingPath, "utf8"), content);
  } finally {
    await store?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("store limits use environment values loaded after module import", async () => {
  const keys = ["STARTER_COINS", "DIRECT_MESSAGE_CACHE_LIMIT", "LOBBY_CHAT_RETENTION_LIMIT"];
  const previous = keys.map((key) => process.env[key]);
  process.env.STARTER_COINS = "1234";
  process.env.DIRECT_MESSAGE_CACHE_LIMIT = "2";
  process.env.LOBBY_CHAT_RETENTION_LIMIT = "2";
  try {
    await withStore(async (store) => {
      const left = await store.upsertOAuthUser({ provider: "test", providerUserId: "limits-left", nickname: "Left" });
      const right = await store.upsertOAuthUser({ provider: "test", providerUserId: "limits-right", nickname: "Right" });
      assert.equal(store.getEconomyState(left.id).wallet.coins, 1234);
      for (let index = 0; index < 5; index += 1) {
        await store.createDirectMessage({ senderUserId: left.id, receiverUserId: right.id, body: `DM ${index}` });
        await store.createLobbyChatMessage({ userId: left.id, nickname: left.nickname, body: `Lobby ${index}` });
      }
      assert.deepEqual(store.data.directMessages.map((message) => message.body), ["DM 3", "DM 4"]);
      assert.deepEqual(store.data.lobbyChat.map((message) => message.body), ["Lobby 3", "Lobby 4"]);
    });
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index];
    });
  }
});

test("admin nickname reset scrubs public nickname surfaces and requires setup", async () => {
  await withStore(async (store) => {
    const first = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "first",
      nickname: "BadName",
    });
    const second = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "second",
      nickname: "Second",
    });

    await store.createLobbyChatMessage({
      userId: first.id,
      nickname: first.nickname,
      body: "hello",
    });
    await store.createDirectMessage({
      senderUserId: first.id,
      receiverUserId: second.id,
      body: "hello",
    });

    await assert.rejects(
      () => store.forceNicknameReset(first.id, second.nickname),
      (error) => error?.status === 409,
    );

    const updated = await store.forceNicknameReset(first.id, "CleanName");
    assert.equal(updated.nickname, "CleanName");
    assert.equal(updated.needsNicknameSetup, true);
    assert.equal(updated.nicknameChangedAt, null);
    assert.equal(store.data.players.gomoku[first.id].name, "CleanName");
    assert.equal(store.data.lobbyChat[0].nickname, "CleanName");
    assert.equal(store.data.directMessages[0].senderNickname, "CleanName");
  });
});

test("rank season rotation archives old ladder and keeps active users listed", async () => {
  await withStore(async (store) => {
    const first = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "first",
      nickname: "Seasonal",
    });
    const second = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "second",
      nickname: "Listed",
    });
    const oldSeason = "2000-01";
    store.data.rankSeasonBase = oldSeason;
    store.data.rankSeason = oldSeason;
    store.data.players.gomoku[first.id].seasonId = oldSeason;
    store.data.players.gomoku[first.id].lp = 420;
    store.data.players.gomoku[first.id].wins = 7;
    store.data.players.gomoku[first.id].placementGames = 6;
    store.data.players.gomoku[first.id].placementComplete = true;
    store.data.players.go[first.id].seasonId = oldSeason;
    store.data.players.go[first.id].lp = 620;
    store.data.players.go[first.id].placementGames = 6;
    store.data.players.go[first.id].placementComplete = true;

    const rotated = await store.rotateRankSeasonIfNeeded();

    assert.equal(rotated, true);
    assert.ok(store.data.rankSeasonArchive[oldSeason]);
    assert.equal(store.getRankSeasonPlayers(oldSeason).gomoku[first.id].lp, 420);
    assert.ok(store.data.players.gomoku[first.id]);
    assert.ok(store.data.players.gomoku[second.id]);
    assert.notEqual(store.data.players.gomoku[first.id].seasonId, oldSeason);
    assert.equal(store.data.players.gomoku[first.id].placementComplete, false);
    assert.equal(store.getRankSeasonPlayers(oldSeason).go[first.id].lp, 620);
    assert.equal(store.data.players.go[first.id].placementComplete, false);
    assert.equal(store.data.players.go[first.id].placementPreviousLp, 620);
    assert.ok(store.data.players.go[second.id]);
    assert.ok(store.getRankSeasons().some((season) => season.id === oldSeason));
  });
});

test("adding standard Go preserves Mini Baduk records and reloads its own persisted records", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-go-store-"));
  const rankingPath = path.join(root, "rankings.json");
  const userId = "old-mini-player";
  await writeFile(rankingPath, JSON.stringify({
    users: { [userId]: { id: userId, nickname: "MiniPlayer", status: "active", createdAt: new Date().toISOString() } },
    players: { gomoku: {}, chess: {}, baduk: {
      [userId]: { id: userId, name: "MiniPlayer", lp: 420, wins: 7, losses: 2, draws: 1,
        placementGames: 6, placementWins: 4, placementLosses: 2, placementComplete: true },
    } },
  }));
  let store;
  try {
    store = await createStore({ dataDir: root, rankingPath });
    assert.equal(store.data.players.baduk[userId].lp, 420);
    assert.equal(store.data.players.baduk[userId].wins, 7);
    assert.equal(store.data.players.go[userId].lp, 0);
    assert.equal(store.data.players.go[userId].placementGames, 0);
    assert.equal(store.data.players.go[userId].placementComplete, false);
    await store.saveRankRecord("go", { ...store.data.players.go[userId], wins: 1, placementGames: 1, placementWins: 1 });
    await store.close();
    store = await createStore({ dataDir: root, rankingPath });
    assert.equal(store.data.players.go[userId].wins, 1);
    assert.equal(store.data.players.baduk[userId].wins, 7);
    assert.equal(store.data.players.baduk[userId].lp, 420);
  } finally {
    await store?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("legacy archived ladder records keep their completed season tier state", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-store-"));
  const rankingPath = path.join(root, "rankings.json");
  const seasonId = "2000-01";
  const userId = "legacy-player";
  await writeFile(
    rankingPath,
    JSON.stringify({
      rankSeason: "2000-02",
      rankSeasonBase: seasonId,
      rankSeasonArchive: {
        [seasonId]: {
          seasonId,
          label: "Season 1",
          archivedAt: new Date().toISOString(),
          players: {
            gomoku: {
              [userId]: {
                id: userId,
                name: "Legacy",
                lp: 420,
                wins: 7,
                draws: 0,
                losses: 1,
                winStreak: 3,
                lossStreak: 0,
                placementGames: 0,
                placementWins: 0,
                placementDraws: 0,
                placementLosses: 0,
                placementComplete: false,
                placementPreviousLp: 0,
              },
            },
            chess: {},
            baduk: {},
          },
        },
      },
      users: {
        [userId]: {
          id: userId,
          nickname: "Legacy",
          status: "active",
          createdAt: new Date().toISOString(),
        },
      },
      players: { gomoku: {}, chess: {}, baduk: {} },
    }),
  );

  const store = await createStore({ dataDir: root, rankingPath });
  try {
    const archived = store.getRankSeasonPlayers(seasonId).gomoku[userId];
    assert.equal(archived.lp, 420);
    assert.equal(archived.placementComplete, true);
    assert.equal(archived.placementGames, 6);
    assert.equal(archived.placementPreviousLp, 420);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("summarizes reports with nicknames and match context", async () => {
  await withStore(async (store) => {
    const reporter = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "reporter",
      nickname: "Reporter",
    });
    const reported = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "reported",
      nickname: "Reported",
    });
    const match = await store.recordMatch({
      id: "match-1",
      category: "gomoku",
      mode: "ranked",
      blackUserId: reporter.id,
      whiteUserId: reported.id,
      winner: "black",
      endReason: "normal",
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    });

    const report = await store.createReport({
      reporterUserId: reporter.id,
      reportedUserId: reported.id,
      matchId: match.id,
      reason: "cheating",
      detail: "Suspicious play pattern",
    });

    assert.equal(store.getReportSummary().total, 1);
    assert.equal(store.getReportSummary().byStatus.open, 1);

    const [entry] = store.getReports({ status: "open" });
    assert.equal(entry.id, report.id);
    assert.equal(entry.reporterNickname, "Reporter");
    assert.equal(entry.reportedNickname, "Reported");
    assert.equal(entry.match.id, match.id);
  });
});

test("account deletion removes relationships, reports, messages, and economy state", async () => {
  await withStore(async (store) => {
    const first = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "first",
      nickname: "First",
    });
    const second = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "second",
      nickname: "Second",
    });
    const third = await store.upsertOAuthUser({
      provider: "test",
      providerUserId: "third",
      nickname: "Third",
    });

    await store.requestFriend(first.id, second.id);
    await store.createDirectMessage({
      senderUserId: first.id,
      receiverUserId: second.id,
      body: "hello",
    });
    await store.createReport({
      reporterUserId: second.id,
      reportedUserId: first.id,
      matchId: null,
      reason: "abuse",
      detail: "bad chat",
    });
    await store.createBlock(first.id, third.id);

    await store.deleteUserAccount(first.id);

    assert.equal(store.data.users[first.id].status, "deleted");
    assert.match(store.data.users[first.id].nickname, /^Deleted-/);
    assert.equal(store.getReportSummary().total, 0);
    assert.equal(store.data.directMessages.length, 0);
    assert.equal(Object.keys(store.data.blocks).length, 0);
    assert.equal(Object.keys(store.data.friends).length, 0);
    assert.equal(store.data.wallets[first.id], undefined);
  });
});
