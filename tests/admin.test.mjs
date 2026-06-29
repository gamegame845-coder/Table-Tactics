import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAdminReportsPayload, requireAdminRequest } from "../server/admin.js";
import { getAdminPageScript } from "../server/admin-page.js";

const ADMIN_TOKEN = "abcdefghijklmnopqrstuvwxyz123456";

test("admin request accepts a matching token", () => {
  assert.doesNotThrow(() =>
    requireAdminRequest(
      {
        headers: {
          "x-admin-token": ADMIN_TOKEN,
        },
      },
      ADMIN_TOKEN,
    ),
  );
});

test("admin request rejects missing, short, or invalid tokens", () => {
  assert.throws(() => requireAdminRequest({ headers: {} }, ADMIN_TOKEN), { status: 403 });
  assert.throws(() => requireAdminRequest({ headers: { "x-admin-token": ADMIN_TOKEN } }, "short"), { status: 404 });
  assert.throws(
    () =>
      requireAdminRequest(
        {
          headers: {
            "x-admin-token": "wrong-token-wrong-token-wrong-token",
          },
        },
        ADMIN_TOKEN,
      ),
    { status: 403 },
  );
});

test("admin report payload applies status and limit parameters", () => {
  const store = {
    getReportSummary: () => ({ total: 2, byStatus: { open: 1, closed: 1 } }),
    getReports: ({ limit, status }) => [{ limit, status }],
  };
  const url = new URL("https://tabletactics.kr/api/admin/reports?limit=5&status=open");
  const payload = makeAdminReportsPayload(store, url);

  assert.equal(payload.ok, true);
  assert.deepEqual(payload.summary, { total: 2, byStatus: { open: 1, closed: 1 } });
  assert.deepEqual(payload.reports, [{ limit: 5, status: "open" }]);
});

test("admin page script stays syntactically valid", () => {
  assert.doesNotThrow(() => new Function(getAdminPageScript()));
});
