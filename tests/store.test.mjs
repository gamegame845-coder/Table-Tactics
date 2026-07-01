import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
    await run(store);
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

    const rotated = await store.rotateRankSeasonIfNeeded();

    assert.equal(rotated, true);
    assert.ok(store.data.rankSeasonArchive[oldSeason]);
    assert.equal(store.getRankSeasonPlayers(oldSeason).gomoku[first.id].lp, 420);
    assert.ok(store.data.players.gomoku[first.id]);
    assert.ok(store.data.players.gomoku[second.id]);
    assert.notEqual(store.data.players.gomoku[first.id].seasonId, oldSeason);
    assert.equal(store.data.players.gomoku[first.id].placementComplete, false);
    assert.ok(store.getRankSeasons().some((season) => season.id === oldSeason));
  });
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
