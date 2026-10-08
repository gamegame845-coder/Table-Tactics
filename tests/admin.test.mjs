import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAdminReportsPayload, requireAdminRequest } from "../server/admin.js";
import { getAdminPageHtml, getAdminPageScript } from "../server/admin-page.js";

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

test("admin page exposes Korean categories and protected support controls", () => {
  const html = getAdminPageHtml();
  for (const label of ["운영 현황", "유저 관리", "신고", "제보", "안내 발송", "닉네임 재설정", "강제 탈퇴", "인증 해제"]) assert.ok(html.includes(label));
  assert.match(html, /noindex,nofollow/);
  assert.match(html, /type="password"/);
  assert.match(html, /id="notice-delivery"/);
  assert.match(html, /value="notification">알림/);
  assert.match(html, /value="popup">팝업 메시지/);
  assert.ok(!html.includes(ADMIN_TOKEN));
  assert.match(getAdminPageScript(), /timeZone:"Asia\/Seoul"/);
});
