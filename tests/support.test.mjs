import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";

process.env.DATABASE_URL = "";
process.env.REQUIRE_DATABASE = "false";
process.env.NODE_ENV = "test";
const { createStore } = await import("../server/store.js");
const { loadSupportPostgres } = await import("../server/support-store.js");

async function withStore(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), "table-tactics-support-"));
  const options = { dataDir: root, rankingPath: path.join(root, "rankings.json") };
  let store = await createStore(options);
  try {
    await run(store, root, async () => { await store.close(); store = await createStore(options); return store; });
  } finally { await store.close(); await rm(root, { recursive: true, force: true }); }
}
const user = (store, name) => store.upsertOAuthUser({ provider: "test", providerUserId: name, nickname: name });
const feedback = (userId, extra = {}) => ({ userId, category: "bug", title: "Test report", body: "Steps to reproduce", ...extra });
const notice = (targetUserId, extra = {}) => ({ targetUserId, title: "Test notice", body: "Team reply", ...extra });

test("feedback validates input, strips URL secrets and is idempotent per submission", async () => {
  await withStore(async (store) => {
    const first = await user(store, "First");
    const second = await user(store, "Second");
    for (const extra of [{ category: "spam" }, { title: " " }, { title: "a".repeat(81) }, { body: null }, { body: "a".repeat(3001) }, { requestId: "__proto__" }]) {
      await assert.rejects(() => store.createFeedback(feedback(first.id, extra)), { status: 400 });
    }
    const input = feedback(first.id, { requestId: randomUUID(), pagePath: "/profile/one?token=secret#secret" });
    const results = await Promise.all(Array.from({ length: 5 }, () => store.createFeedback(input)));
    assert.equal(new Set(results.map((item) => item.id)).size, 1);
    assert.equal(results[0].pagePath, "/profile/one");
    assert.equal(store.getFeedback().length, 1);
    await assert.rejects(() => store.createFeedback({ ...input, userId: second.id }), { status: 409 });
    await assert.rejects(() => store.createFeedback({ ...input, body: "changed" }), { status: 409 });
    await assert.rejects(() => store.updateFeedbackStatus("__proto__", "closed"), { status: 404 });
  });
});

test("concurrent feedback submissions enforce the per-account quota without rejecting retries", async () => {
  await withStore(async (store) => {
    const first = await user(store, "Quota");
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, index) => store.createFeedback(feedback(first.id, { title: `Report ${index}`, requestId: randomUUID() }))));
    assert.equal(results.filter((item) => item.status === "fulfilled").length, 5);
    assert.ok(results.filter((item) => item.status === "rejected").every((item) => item.reason.status === 429));
    const stored = store.getFeedback()[0];
    assert.equal((await store.createFeedback(feedback(first.id, { title: stored.title, requestId: stored.id.slice(9) }))).id, stored.id);
  });
});

test("notices stay private, broadcast only to existing users and read receipts cannot cross accounts", async () => {
  await withStore(async (store) => {
    const first = await user(store, "First");
    const second = await user(store, "Second");
    const input = notice(first.id, { requestId: randomUUID(), body: '<img src=x onerror="alert(1)">' });
    const sent = await store.createSystemNotice(input);
    assert.equal((await store.createSystemNotice(input)).id, sent.id);
    assert.equal(store.getSystemNotices(second.id).length, 0);
    assert.equal(store.getSystemNoticeForUser(sent.id, second.id), null);
    assert.deepEqual(await store.markSystemNoticesRead(second.id, [sent.id]), []);
    const reads = await store.markSystemNoticesRead(first.id, [sent.id, sent.id]);
    assert.equal(reads.length, 1);
    assert.equal(store.getSystemNotices(first.id)[0].readAt, reads[0].readAt);
    assert.deepEqual(await store.markSystemNoticesRead(first.id, [sent.id]), reads);
    await assert.rejects(() => store.markSystemNoticesRead(first.id, "all"), { status: 400 });
    await assert.rejects(() => store.createSystemNotice(notice("missing")), { status: 404 });
    const global = await store.createSystemNotice(notice(null));
    assert.ok(store.getSystemNotices(second.id).some((item) => item.id === global.id));
    const later = await user(store, "Later");
    store.data.users[later.id].createdAt = new Date(Date.parse(global.createdAt) + 1000).toISOString();
    assert.equal(store.getSystemNotices(later.id).length, 0);
    assert.equal(store.getAdminSystemNotices().length, 2);
  });
});

test("feedback, processing status, offline notices and read receipts survive a store restart", async () => {
  await withStore(async (store, _root, reload) => {
    const first = await user(store, "Persistent");
    const submitted = await store.createFeedback(feedback(first.id));
    await store.updateFeedbackStatus(submitted.id, "closed");
    const sent = await store.createSystemNotice(notice(first.id));
    const read = await store.markSystemNoticesRead(first.id, [sent.id]);
    const reloaded = await reload();
    assert.equal(reloaded.getFeedback({ category: "bug", status: "closed" })[0].id, submitted.id);
    assert.equal(reloaded.getFeedback({ status: "open" }).length, 0);
    assert.equal(reloaded.getSystemNotices(first.id)[0].readAt, read[0].readAt);
  });
});

test("notice delivery defaults to alerts, persists popups and rejects ambiguous retries", async () => {
  await withStore(async (store, _root, reload) => {
    const first = await user(store, "Delivery");
    const alert = await store.createSystemNotice(notice(first.id));
    assert.equal(alert.delivery, "notification");
    const input = notice(first.id, { delivery: "popup", requestId: randomUUID() });
    const popup = await store.createSystemNotice(input);
    assert.equal((await store.createSystemNotice(input)).id, popup.id);
    assert.equal(store.getSystemNoticeForUser(popup.id, first.id).delivery, "popup");
    await assert.rejects(() => store.createSystemNotice({ ...input, delivery: "notification" }), { status: 409 });
    for (const delivery of ["email", "", null, {}, true]) {
      await assert.rejects(() => store.createSystemNotice(notice(first.id, { delivery })), { status: 400 });
    }
    delete store.data.systemNotices[alert.id].delivery;
    assert.equal(store.getSystemNoticeForUser(alert.id, first.id).delivery, "notification");
    assert.equal(store.getAdminSystemNotices().find((item) => item.id === alert.id).delivery, "notification");
    await store.markSystemNoticesRead(first.id, [popup.id]);
    const reloaded = await reload();
    const restored = reloaded.getSystemNoticeForUser(popup.id, first.id);
    assert.equal(restored.delivery, "popup");
    assert.ok(restored.readAt);
    assert.equal(reloaded.getSystemNoticeForUser(alert.id, first.id).delivery, "notification");
  });
});

test("failed support writes do not publish feedback, status, notices or read receipts", async () => {
  await withStore(async (store, root) => {
    const first = await user(store, "Rollback");
    const submitted = await store.createFeedback(feedback(first.id));
    const sent = await store.createSystemNotice(notice(first.id));
    const before = structuredClone(store.data);
    const filename = path.join(root, "rankings.json");
    await rm(filename); await mkdir(filename);
    await assert.rejects(() => store.createFeedback(feedback(first.id)));
    await assert.rejects(() => store.updateFeedbackStatus(submitted.id, "closed"));
    await assert.rejects(() => store.createSystemNotice(notice(first.id)));
    await assert.rejects(() => store.markSystemNoticesRead(first.id, [sent.id]));
    for (const key of ["feedback", "systemNotices", "noticeReads"]) assert.deepEqual(store.data[key], before[key]);
  });
});

test("account deletion removes linked support data without deleting other users' notices", async () => {
  await withStore(async (store) => {
    const first = await user(store, "Deleted");
    const second = await user(store, "Retained");
    await store.createFeedback(feedback(first.id));
    await store.createSystemNotice(notice(first.id));
    const retained = await store.createSystemNotice(notice(second.id));
    const global = await store.createSystemNotice(notice(null));
    await store.markSystemNoticesRead(first.id, [global.id]);
    await store.markSystemNoticesRead(second.id, [global.id]);
    await store.deleteUserAccount(first.id);
    assert.equal(store.getFeedback().length, 0);
    assert.equal(store.getAdminSystemNotices().length, 2);
    assert.ok(store.getSystemNotices(second.id).some((item) => item.id === retained.id));
    assert.ok(store.getSystemNotices(second.id).find((item) => item.id === global.id).readAt);
    assert.ok(Object.values(store.data.noticeReads).every((item) => item.userId === second.id));
    await assert.rejects(() => store.createFeedback(feedback(first.id)), { status: 404 });
  });
});

test("Postgres support rows hydrate dates, recipients and read status", async () => {
  const now = new Date();
  const pool = { query: async (sql) => ({ rows: sql.includes("support_feedback") ? [{ id: "f", user_id: "u", category: "bug", title: "t", body: "b", page_path: "/", status: "open", created_at: now, updated_at: now }]
    : sql.includes("system_notice_reads") ? [{ notice_id: "n", user_id: "u", read_at: now }]
      : [{ id: "n", target_user_id: "u", title: "t", body: "b", delivery: "popup", created_at: now },
        { id: "legacy", target_user_id: "u", title: "t", body: "b", created_at: now }] }) };
  const data = {};
  await loadSupportPostgres(pool, data);
  assert.equal(data.feedback.f.userId, "u");
  assert.equal(data.systemNotices.n.targetUserId, "u");
  assert.equal(data.systemNotices.n.delivery, "popup");
  assert.equal(data.systemNotices.legacy.delivery, "notification");
  assert.equal(data.noticeReads["n:u"].readAt, now.toISOString());
});

test("client notice merging keeps new arrivals and preserves confirmed reads", async () => {
  const source = await readFile(new URL("../src/support.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("support.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = ["normalizeSystemNotices", "mergeSystemNotices", "applyNoticeReadReceipts", "getNextPopupNotice"];
  const functions = ast.statements.filter((node) => ts.isFunctionDeclaration(node) && names.includes(node.name?.text))
    .map((node) => node.getText(ast).replace(/^export /, "")).join("\n");
  const js = ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const { mergeSystemNotices, normalizeSystemNotices, applyNoticeReadReceipts, getNextPopupNotice } = new Function(js + `;return {${names.join(",")}}`)();
  const old = { id: "a", title: "old", body: "body", createdAt: "2026-10-08T00:00:00.000Z", readAt: null };
  const newer = { ...old, id: "b", createdAt: "2026-10-08T01:00:00.000Z" };
  const read = applyNoticeReadReceipts([old], [{ id: "a", readAt: "read" }]);
  const merged = mergeSystemNotices(read, normalizeSystemNotices([old, newer, null]));
  assert.deepEqual(merged.map((item) => item.id), ["b", "a"]);
  assert.equal(merged[1].readAt, "read");
  assert.equal(merged[1].delivery, "notification");
  assert.equal(getNextPopupNotice(merged), null);
  const popups = normalizeSystemNotices([{ ...newer, delivery: "popup" }, { ...old, delivery: "popup" }]);
  assert.equal(getNextPopupNotice(popups).id, old.id);
  assert.equal(getNextPopupNotice(applyNoticeReadReceipts(popups, [{ id: old.id, readAt: "read" }])).id, newer.id);
  assert.equal(getNextPopupNotice(applyNoticeReadReceipts(popups, [{ id: old.id, readAt: "read" }, { id: newer.id, readAt: "read" }])), null);
});
