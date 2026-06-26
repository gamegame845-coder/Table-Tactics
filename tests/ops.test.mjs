import assert from "node:assert/strict";
import { test } from "node:test";
import { createOpsMonitor, makeAdminEventsPayload } from "../server/ops.js";

test("ops monitor keeps recent events within capacity", () => {
  const ops = createOpsMonitor({ limit: 3 });
  ops.record("first");
  ops.record("second");
  ops.record("third");
  ops.record("fourth");

  const events = ops.list({ limit: 10 });
  assert.equal(events.length, 3);
  assert.deepEqual(events.map((event) => event.type), ["fourth", "third", "second"]);
  assert.equal(ops.summary().retained, 3);
  assert.equal(ops.summary().byType.first, 1);
});

test("ops monitor removes sensitive details", () => {
  const ops = createOpsMonitor();
  ops.record("auth.check", {
    token: "secret-token",
    cookie: "secret-cookie",
    userId: "user-1",
    nested: { password: "hidden", ok: true },
  });

  const [event] = ops.list();
  assert.equal(event.details.token, undefined);
  assert.equal(event.details.cookie, undefined);
  assert.equal(event.details.userId, "user-1");
  assert.equal(event.details.nested.password, undefined);
  assert.equal(event.details.nested.ok, true);
});

test("admin events payload supports level filters", () => {
  const ops = createOpsMonitor();
  ops.record("room.created", {}, "info");
  ops.record("room.persist_error", {}, "error");

  const payload = makeAdminEventsPayload(
    ops,
    new URL("https://tabletactics.kr/api/admin/events?level=error&limit=5"),
  );

  assert.equal(payload.ok, true);
  assert.equal(payload.events.length, 1);
  assert.equal(payload.events[0].level, "error");
  assert.equal(payload.summary.byLevel.error, 1);
});
