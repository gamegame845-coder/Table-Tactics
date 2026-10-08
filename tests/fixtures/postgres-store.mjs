import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mock } from "node:test";

const events = [];
let failPattern = null;
let failRankId = null;
let connectionId = 0;

async function query(scope, sql, values = []) {
  const text = sql.trim().replace(/\s+/g, " ");
  events.push({ scope, sql: text, values });
  if (scope === "pool" && /^(begin|commit|rollback)$/i.test(text)) {
    throw new Error("Transaction must use one checked-out connection");
  }
  if (failPattern?.test(text)) {
    failPattern = null;
    throw new Error("Simulated database write failure");
  }
  if (failRankId && /^insert into rank_records/i.test(text) && values[0] === failRankId) {
    failRankId = null;
    throw new Error("Simulated second rank write failure");
  }
  await new Promise((resolve) => setTimeout(resolve, 1));
  return { rows: [], rowCount: 0 };
}

class FakePool {
  query(sql, values) { return query("pool", sql, values); }
  async connect() {
    const scope = `connection-${++connectionId}`;
    return { query: (sql, values) => query(scope, sql, values), release: () => events.push({ scope, sql: "release" }) };
  }
  async end() {}
}

mock.module("pg", { namedExports: { Pool: FakePool }, defaultExport: { Pool: FakePool } });
process.env.DATABASE_URL = "postgresql://fake-test-db";
process.env.REQUIRE_DATABASE = "true";
process.env.NODE_ENV = "test";

const { createStore } = await import("../../server/store.js");
const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-pg-"));
const store = await createStore({ dataDir: root, rankingPath: path.join(root, "rankings.json") });
try {
  assert.equal(store.mode, "postgres");
  const user = await store.upsertOAuthUser({ provider: "test", providerUserId: "buyer", nickname: "Buyer" });
  const profileBefore = structuredClone(user);
  const playersBefore = structuredClone(store.data.players);
  failPattern = /^update users/i;
  await assert.rejects(() => store.updateNickname(user.id, "Changed"), /Simulated/);
  assert.deepEqual(store.data.users[user.id], profileBefore, "failed nickname writes must not change the cached profile");
  assert.deepEqual(store.data.players, playersBefore);

  failPattern = /^insert into auth_identities/i;
  const userIdsBefore = Object.keys(store.data.users);
  await assert.rejects(() => store.upsertOAuthUser({ provider: "test", providerUserId: "failed", nickname: "Failed" }), /Simulated/);
  assert.deepEqual(Object.keys(store.data.users), userIdsBefore, "failed signups must not publish ghost accounts");
  assert.equal(store.data.identities["test:failed"], undefined);

  const accountBefore = structuredClone(store.data);
  failPattern = /^delete from auth_identities/i;
  await assert.rejects(() => store.deleteUserAccount(user.id), /Simulated/);
  assert.deepEqual(store.data, accountBefore, "failed deletion must leave the account usable");
  const peer = await store.upsertOAuthUser({ provider: "test", providerUserId: "peer", nickname: "Peer" });
  const rankBeforeBatch = structuredClone(store.data.players.gomoku);
  const rankUpdates = [{ ...rankBeforeBatch[user.id], wins: 1 }, { ...rankBeforeBatch[peer.id], losses: 1 }];
  events.length = 0;
  failRankId = peer.id;
  await assert.rejects(() => store.saveRankRecords("gomoku", rankUpdates), /second rank write/);
  assert.deepEqual(store.data.players.gomoku, rankBeforeBatch);
  assertTransaction("rollback");
  events.length = 0;
  await store.saveRankRecords("gomoku", rankUpdates);
  assertTransaction("commit");
  assert.equal(store.data.players.gomoku[user.id].wins, 1);
  assert.equal(store.data.players.gomoku[peer.id].losses, 1);
  failPattern = /^insert into friendships/i;
  await assert.rejects(() => store.requestFriend(user.id, peer.id), /Simulated/);
  assert.deepEqual(store.data.friends, {});
  await store.requestFriend(user.id, peer.id);
  const friendshipsBefore = structuredClone(store.data.friends);
  events.length = 0;
  failPattern = /^delete from friendships/i;
  await assert.rejects(() => store.createBlock(user.id, peer.id), /Simulated/);
  assert.deepEqual(store.data.blocks, {});
  assert.deepEqual(store.data.friends, friendshipsBefore);
  assertTransaction("rollback");

  events.length = 0;
  failPattern = /^delete from direct_messages/i;
  await assert.rejects(() => store.createDirectMessage({ senderUserId: user.id, receiverUserId: peer.id, body: "Failed message" }), /Simulated/);
  assert.deepEqual(store.data.directMessages, []);
  assertTransaction("rollback");
  events.length = 0;
  await store.createDirectMessage({ senderUserId: user.id, receiverUserId: peer.id, body: "Committed message" });
  assertTransaction("commit");
  assert.deepEqual(events.find((event) => /^delete from direct_messages/i.test(event.sql)).values, [500]);
  const before = store.getEconomyState(user.id);
  const transactionIds = Object.keys(store.data.economyTransactions);

  events.length = 0;
  failPattern = /^insert into inventory_items/i;
  await assert.rejects(() => store.purchaseInventoryItem(user.id, { itemId: "board_ebony", coins: 260 }), /Simulated/);
  assert.deepEqual(store.getEconomyState(user.id), before);
  assert.deepEqual(Object.keys(store.data.economyTransactions), transactionIds);
  assertTransaction("rollback");

  events.length = 0;
  await store.purchaseInventoryItem(user.id, { itemId: "record_reset", coins: 420 });
  assertTransaction("commit");
  const beforeReset = store.getEconomyState(user.id);
  events.length = 0;
  failPattern = /^insert into record_resets/i;
  await assert.rejects(() => store.consumeInventoryItem(user.id, "record_reset", { resetRecords: true }), /Simulated/);
  assert.deepEqual(store.getEconomyState(user.id), beforeReset);
  assertTransaction("rollback");

  events.length = 0;
  await store.consumeInventoryItem(user.id, "record_reset", { resetRecords: true });
  assert.ok(store.getRecordResetAt(user.id));
  assert.equal(store.getEconomyState(user.id).inventory.record_reset, undefined);
  assertTransaction("commit");

  events.length = 0;
  const coins = store.getEconomyState(user.id).wallet.coins;
  await Promise.all(Array.from({ length: 5 }, () => store.grantCurrency(user.id, { coins: 10 })));
  assert.equal(store.getEconomyState(user.id).wallet.coins, coins + 50);
  let active = 0;
  for (const event of events) {
    if (event.sql === "begin") active += 1;
    if (event.sql === "commit") active -= 1;
    assert.ok(active >= 0 && active <= 1, "one user's economy transactions must not overlap");
  }
  assert.equal(active, 0);

  store.data.rankSeason = "2000-01";
  const rankBefore = structuredClone(store.data.players);
  const archiveBefore = structuredClone(store.data.rankSeasonArchive);
  events.length = 0;
  failPattern = /^delete from rank_records$/i;
  await assert.rejects(() => store.rotateRankSeasonIfNeeded(), /Simulated/);
  assert.equal(store.data.rankSeason, "2000-01");
  assert.deepEqual(store.data.players, rankBefore);
  assert.deepEqual(store.data.rankSeasonArchive, archiveBefore);
  assertTransaction("rollback");

  events.length = 0;
  await store.rotateRankSeasonIfNeeded();
  const archiveEnd = events.findIndex((event) => event.sql === "commit");
  assert.ok(archiveEnd > 0);
  const archivedEvents = events.slice(0, archiveEnd + 2);
  assert.ok(archivedEvents.every((event) => event.scope === archivedEvents[0].scope));
  console.log("postgres transaction fixture passed");
} finally {
  await store.close();
  await rm(root, { recursive: true, force: true });
}

function assertTransaction(outcome) {
  assert.equal(events[0].sql, "begin");
  assert.ok(events.every((event) => event.scope === events[0].scope));
  assert.equal(events.at(-2).sql, outcome);
  assert.equal(events.at(-1).sql, "release");
}
