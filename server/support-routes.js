import { requireAdminRequest } from "./admin.js";

const fail = (status, message) => Object.assign(new Error(message), { status });
function objectBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw fail(400, "요청 내용이 올바르지 않습니다.");
  return body;
}

export async function handleSupportRequest(req, res, url, context) {
  const { store, adminToken, readAuthenticatedJsonBody, readJsonBody, requireRequestUser,
    sendJsonResponse, notifySystemNotice, notifyNoticeReads, ops } = context;
  if (url.pathname === "/api/feedback" && req.method === "POST") {
    const authenticated = await readAuthenticatedJsonBody(req);
    const body = objectBody(authenticated.body);
    const feedback = await store.createFeedback({ ...body, userId: authenticated.user.id });
    ops.record("feedback.created", { feedbackId: feedback.id, category: feedback.category });
    sendJsonResponse(res, 201, { ok: true, id: feedback.id });
    return true;
  }
  if (url.pathname === "/api/notices" && req.method === "GET") {
    const user = requireRequestUser(req);
    sendJsonResponse(res, 200, { ok: true, notices: store.getSystemNotices(user.id) });
    return true;
  }
  if (url.pathname === "/api/notices/read" && req.method === "POST") {
    const { user, body: raw } = await readAuthenticatedJsonBody(req);
    const receipts = await store.markSystemNoticesRead(user.id, objectBody(raw).ids);
    notifyNoticeReads(user.id, receipts);
    sendJsonResponse(res, 200, { ok: true, receipts });
    return true;
  }
  if (url.pathname === "/api/admin/users" && req.method === "GET") {
    requireAdminRequest(req, adminToken);
    const query = (url.searchParams.get("q") ?? "").trim().toLocaleLowerCase().slice(0, 80);
    const users = Object.values(store.data.users).filter((user) => user.status === "active" &&
      (!query || user.nickname.toLocaleLowerCase().includes(query) || user.id === query))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20)
      .map((user) => ({ id: user.id, nickname: user.nickname, createdAt: user.createdAt }));
    sendJsonResponse(res, 200, { ok: true, users });
    return true;
  }
  if (url.pathname === "/api/admin/feedback" && req.method === "GET") {
    requireAdminRequest(req, adminToken);
    const category = url.searchParams.get("category") || undefined;
    const status = url.searchParams.get("status") || undefined;
    if (category && !["bug", "feedback"].includes(category)) throw fail(400, "제보 유형이 올바르지 않습니다.");
    if (status && !["open", "closed"].includes(status)) throw fail(400, "제보 상태가 올바르지 않습니다.");
    sendJsonResponse(res, 200, { ok: true, feedback: store.getFeedback({ category, status }) });
    return true;
  }
  const feedbackStatus = url.pathname.match(/^\/api\/admin\/feedback\/(feedback-[a-f0-9-]+)\/status$/i);
  if (feedbackStatus && req.method === "POST") {
    requireAdminRequest(req, adminToken);
    const body = objectBody(await readJsonBody(req));
    const feedback = await store.updateFeedbackStatus(feedbackStatus[1], body.status);
    ops.record("feedback.status", { feedbackId: feedback.id, status: feedback.status });
    sendJsonResponse(res, 200, { ok: true, feedback });
    return true;
  }
  if (url.pathname === "/api/admin/notices" && req.method === "GET") {
    requireAdminRequest(req, adminToken);
    sendJsonResponse(res, 200, { ok: true, notices: store.getAdminSystemNotices() });
    return true;
  }
  if (url.pathname === "/api/admin/notices" && req.method === "POST") {
    requireAdminRequest(req, adminToken);
    const body = objectBody(await readJsonBody(req));
    const audience = body.audience ?? "user";
    if (!["user", "all"].includes(audience) || (audience === "all" && body.confirmAll !== true)) {
      throw fail(400, "안내 대상과 전체 발송 확인을 확인해 주세요.");
    }
    const targetUserId = audience === "all" ? null : body.targetUserId;
    if (audience === "user" && (typeof targetUserId !== "string" || !targetUserId)) throw fail(400, "안내를 받을 사용자를 선택해 주세요.");
    const notice = await store.createSystemNotice({ targetUserId, title: body.title, body: body.body, delivery: body.delivery, requestId: body.requestId });
    notifySystemNotice(notice);
    ops.record("admin.notice_sent", { noticeId: notice.id, targetUserId, audience, delivery: notice.delivery });
    sendJsonResponse(res, 201, { ok: true, notice });
    return true;
  }
  return false;
}
