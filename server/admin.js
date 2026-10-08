import { timingSafeEqual } from "node:crypto";

export function requireAdminRequest(req, adminToken) {
  if (adminToken.length < 32) {
    throw Object.assign(new Error("관리자 인증이 설정되지 않았습니다. ADMIN_TOKEN을 확인해 주세요."), { status: 404 });
  }
  const providedToken = String(req.headers["x-admin-token"] ?? "");
  if (!safeTokenEqual(providedToken, adminToken)) {
    throw Object.assign(new Error("관리자 인증에 실패했습니다. 토큰을 확인해 주세요."), { status: 403 });
  }
}

export function makeAdminReportsPayload(store, url) {
  const limit = clampInteger(url.searchParams.get("limit"), 1, 300, 100);
  const status = url.searchParams.get("status");
  return {
    ok: true,
    summary: store.getReportSummary(),
    reports: store.getReports({ limit, status }),
  };
}

function safeTokenEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(number)));
}
