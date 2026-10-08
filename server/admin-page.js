import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RefreshCw, Search, Send, LogOut } from "lucide-react";

const icon = (component) => renderToStaticMarkup(createElement(component, { size: 16, "aria-hidden": true }));

export function getAdminPageHtml() {
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Table Tactics 관리자</title>
  <style>
    :root { color-scheme:dark; --bg:#15110d; --line:#463d31; --text:#f4e9cf; --muted:#b0a792; --gold:#d7b46a; --mint:#7adec7; }
    * { box-sizing:border-box; letter-spacing:0; }
    body { margin:0; background:var(--bg); color:var(--text); font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif; }
    main { width:min(1180px,calc(100% - 40px)); margin:auto; padding:28px 0 60px; }
    header,.toolbar,.actions,.entry-top { display:flex; align-items:center; justify-content:space-between; gap:12px; }
    header { margin-bottom:24px; } h1 { margin:2px 0 0; font-size:26px; } h2 { margin:0 0 16px; font-size:18px; }
    h3,p { margin:0; } a { color:var(--gold); } .muted,small { color:var(--muted); } small { font-size:12px; }
    button,input,select,textarea { font:inherit; border:1px solid var(--line); border-radius:6px; background:#241e17; color:var(--text); }
    input,select,textarea { width:100%; padding:10px 12px; min-width:0; }
    textarea { resize:vertical; min-height:132px; } button { display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:9px 13px; cursor:pointer; white-space:nowrap; min-height:40px; }
    button:hover { border-color:var(--gold); } button:disabled { opacity:.5; cursor:wait; } button.primary { background:var(--gold); color:#20170f; font-weight:700; }
    button.danger { color:#ffab9e; border-color:#795046; } button svg { flex-shrink:0; } :focus-visible { outline:2px solid var(--mint); outline-offset:3px; }
    label { display:grid; gap:6px; color:var(--muted); } .auth { padding:18px 0; border-block:1px solid var(--line); }
    .auth-row { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:8px; margin-top:10px; }
    .tabs { display:flex; gap:5px; overflow-x:auto; border-bottom:1px solid var(--line); margin:24px 0; padding-bottom:12px; }
    .tabs button[aria-selected="true"] { color:var(--gold); border-color:var(--gold); background:#302719; }
    [hidden] { display:none!important; } .columns { display:grid; grid-template-columns:1fr 1fr; gap:28px; }
    .stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:0; border-block:1px solid var(--line); margin-bottom:24px; }
    .stat { padding:18px 12px; border-bottom:1px solid #332b23; } .stat span { display:block; color:var(--muted); font-size:12px; }
    .stat strong { font-size:24px; font-variant-numeric:tabular-nums; color:var(--mint); }
    .toolbar { flex-wrap:wrap; margin-bottom:14px; } .filters { display:flex; gap:8px; } .filters select { width:auto; }
    .list { display:grid; gap:10px; max-height:680px; overflow-y:auto; padding:2px 4px 2px 0; }
    .entry { border:1px solid var(--line); border-radius:6px; padding:16px; background:#1d1812; min-width:0; }
    .entry p { white-space:pre-wrap; overflow-wrap:anywhere; margin-top:8px; } .entry strong { overflow-wrap:anywhere; }
    .entry-top { align-items:flex-start; } .entry .actions { justify-content:flex-start; flex-wrap:wrap; margin-top:12px; }
    .badge { color:var(--mint); border:1px solid #3c6558; padding:2px 7px; border-radius:4px; white-space:nowrap; font-size:12px; }
    .badge.warn { color:#e8c179; border-color:#6e5835; } .badge.error { color:#ffab9e; border-color:#795046; }
    .search-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; margin-bottom:12px; }
    .user-list { display:grid; gap:6px; max-height:320px; overflow-y:auto; margin-bottom:20px; }
    .user-row { justify-content:space-between; white-space:normal; text-align:left; min-width:0; } .user-row small { overflow-wrap:anywhere; }
    .form { display:grid; gap:14px; } .selected { padding:12px 0; border-block:1px solid var(--line); margin-bottom:18px; overflow-wrap:anywhere; }
    .actions { justify-content:flex-start; flex-wrap:wrap; } .notice { min-height:24px; margin-top:10px; color:var(--mint); } .error { color:#ffab9e; }
    .empty { color:var(--muted); padding:28px 0; text-align:center; } .count { color:var(--gold); }
    @media(max-width:700px) { main { width:calc(100% - 28px); padding-top:18px; } .columns { grid-template-columns:1fr; gap:24px; } .stats { grid-template-columns:repeat(2,minmax(0,1fr)); } h1 { font-size:22px; } .auth-row { grid-template-columns:minmax(0,1fr) auto; } #forget-token { grid-column:1/-1; justify-self:start; } header { align-items:flex-start; } }
    @media(prefers-reduced-motion:no-preference) { button { transition:border-color .15s,background .15s; } }
  </style>
</head>
<body>
  <main>
    <header><div><a href="/">Table Tactics</a><h1>관리자 페이지</h1></div><button id="refresh" type="button" title="새로고침">${icon(RefreshCw)}새로고침</button></header>
    <section class="auth" aria-label="관리자 인증">
      <strong>관리자 인증</strong>
      <div class="auth-row"><input id="token" type="password" autocomplete="off" aria-label="관리자 토큰" placeholder="ADMIN_TOKEN" /><button id="save-token" class="primary" type="button">인증</button><button id="forget-token" type="button">${icon(LogOut)}인증 해제</button></div>
      <p id="auth-state" class="notice" role="status">인증 대기</p><p id="error" class="error" role="alert"></p>
    </section>
    <nav class="tabs" role="tablist" aria-label="관리자 메뉴">
      <button type="button" role="tab" id="tab-health" aria-controls="panel-health" aria-selected="true" data-tab="health">운영 현황</button>
      <button type="button" role="tab" id="tab-users" aria-controls="panel-users" aria-selected="false" data-tab="users">유저 관리</button>
      <button type="button" role="tab" id="tab-reports" aria-controls="panel-reports" aria-selected="false" data-tab="reports">신고</button>
      <button type="button" role="tab" id="tab-feedback" aria-controls="panel-feedback" aria-selected="false" data-tab="feedback">제보</button>
      <button type="button" role="tab" id="tab-notices" aria-controls="panel-notices" aria-selected="false" data-tab="notices">안내 발송</button>
    </nav>
    <section id="panel-health" role="tabpanel" aria-labelledby="tab-health">
      <h2>실시간 서버 상태</h2><div id="health" class="stats"></div><p id="runtime" class="muted"></p>
      <div class="toolbar" style="margin-top:24px"><h2>최근 운영 기록</h2><div class="filters"><select id="level" aria-label="로그 수준"><option value="">전체</option><option value="error">오류</option><option value="warn">주의</option><option value="info">정보</option></select></div></div>
      <div id="events" class="list"></div>
    </section>
    <section id="panel-users" role="tabpanel" aria-labelledby="tab-users" hidden>
      <div class="columns"><div><h2>사용자 검색</h2><form id="user-search" class="search-row"><input id="user-query" aria-label="닉네임 또는 유저 ID" placeholder="닉네임 또는 유저 ID" maxlength="80" /><button type="submit">${icon(Search)}검색</button></form><div id="users" class="user-list"></div></div>
      <div><h2>유저 관리</h2><div class="selected" id="selected-user">선택한 사용자가 없습니다.</div><div class="form"><label>대상 유저 ID<input id="moderation-user-id" autocomplete="off" /></label><label>변경할 닉네임 (선택)<input id="moderation-nickname" autocomplete="off" maxlength="20" /></label><div class="actions"><button id="force-nickname" type="button">닉네임 재설정</button><button id="force-delete" class="danger" type="button">강제 탈퇴</button><button id="message-selected" type="button">안내 보내기</button></div></div><p id="moderation-result" class="notice" role="status"></p></div></div>
    </section>
    <section id="panel-reports" role="tabpanel" aria-labelledby="tab-reports" hidden><div class="toolbar"><h2>유저 신고</h2><div class="filters"><select id="status" aria-label="신고 상태"><option value="">전체</option><option value="open">접수</option></select></div></div><div id="reports" class="list"></div></section>
    <section id="panel-feedback" role="tabpanel" aria-labelledby="tab-feedback" hidden><div class="toolbar"><h2>버그 및 피드백 제보 <span id="feedback-count" class="count"></span></h2><div class="filters"><select id="feedback-category" aria-label="제보 유형"><option value="">전체 유형</option><option value="bug">버그</option><option value="feedback">피드백</option></select><select id="feedback-status" aria-label="제보 상태"><option value="">전체 상태</option><option value="open">접수</option><option value="closed">처리 완료</option></select></div></div><div id="feedback" class="list"></div></section>
    <section id="panel-notices" role="tabpanel" aria-labelledby="tab-notices" hidden><div class="columns"><div><h2>운영자 안내 발송</h2>
      <form id="notice-form" class="form">
        <label>발송 대상<select id="notice-audience"><option value="user">개별 사용자</option><option value="all">현재 가입한 전체 사용자</option></select></label>
        <label>전달 방식<select id="notice-delivery"><option value="notification">알림</option><option value="popup">팝업 메시지</option></select></label>
        <label id="notice-target-label">대상 유저 ID<input id="notice-target" autocomplete="off" required /></label><p id="notice-target-name" class="muted"></p>
        <label>제목<input id="notice-title" maxlength="80" required /></label><label>안내 내용<textarea id="notice-body" maxlength="3000" required></textarea></label>
        <div class="actions"><button id="send-notice" class="primary" type="submit">${icon(Send)}안내 발송</button></div>
      </form><p id="notice-result" class="notice" role="status"></p></div><div><h2>최근 발송 내역</h2><div id="notices" class="list"></div></div></div></section>
  </main>
  <script src="/admin/admin.js"></script>
</body>
</html>`;
}

export function getAdminPageScript() {
  return String.raw`const $ = (id) => document.getElementById(id);
let authenticated = false;
let activeTab = "health";
let feedbackItems = [];
let noticeRequestId = null;
let refreshInFlight = false;
let authRevision = 0;
const token = () => $("token").value.trim();
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
const formatDate = value => value ? new Date(value).toLocaleString("ko-KR", { timeZone:"Asia/Seoul", hour12:false }) : "-";
const categoryLabel = value => ({ gomoku:"오목", chess:"체스", baduk:"미니 바둑", go:"바둑" })[value] || value;
const modeLabel = value => ({ casual:"일반전", ranked:"랭크전" })[value] || value;
const reasonLabel = value => String(value || "").split(",").map(reason => ({ abuse:"욕설 및 비매너", cheating:"부정행위", stalling:"고의 지연", exploit:"버그 악용", ranking:"랭킹 조작", other:"기타" })[reason] || reason).join(" · ");
const statusLabel = value => value === "closed" ? "처리 완료" : "접수";
const deliveryLabel = value => value === "popup" ? "팝업 메시지" : "알림";
const empty = message => '<p class="empty">' + escapeHtml(message) + '</p>';
try { $("token").value = sessionStorage.getItem("tt_admin_token") || ""; } catch {}

function clearProtectedData() {
  authRevision += 1;
  authenticated = false;
  feedbackItems = [];
  for (const id of ["reports", "events", "users", "feedback", "notices"]) $(id).innerHTML = empty("관리자 인증이 필요합니다.");
  $("feedback-count").textContent = "";
  $("auth-state").textContent = "인증 대기";
}
async function getJson(url, options = {}) {
  const response = await fetch(url, { cache:"no-store", ...options });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if ([401,403].includes(response.status)) clearProtectedData();
    throw new Error(payload.message || "요청을 처리하지 못했습니다.");
  }
  return payload;
}
async function adminJson(url, options = {}) {
  const revision = authRevision;
  const credential = token();
  const payload = await getJson(url, { ...options, headers:{ ...options.headers, "x-admin-token":credential } });
  if (revision !== authRevision || credential !== token()) throw new Error("관리자 인증이 변경되었습니다. 다시 인증해 주세요.");
  return payload;
}
const adminGet = url => adminJson(url);
const adminPost = (url, body = {}) => adminJson(url, { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify(body) });
function showError(error) { $("error").textContent = error?.message || "요청을 처리하지 못했습니다."; }
async function busy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  $("error").textContent = "";
  try { await action(); } catch (error) { showError(error); } finally { button.disabled = false; }
}
function selectTab(tab) {
  activeTab = tab;
  document.querySelectorAll("[data-tab]").forEach(button => button.setAttribute("aria-selected", String(button.dataset.tab === tab)));
  for (const name of ["health","users","reports","feedback","notices"]) $("panel-" + name).hidden = name !== tab;
}
document.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => { selectTab(button.dataset.tab); if (authenticated) refresh().catch(showError); }));
$("save-token").addEventListener("click", () => busy($("save-token"), async () => {
  if (token().length < 32) throw new Error("32자 이상의 관리자 토큰을 입력해 주세요.");
  await adminGet("/api/admin/users");
  authenticated = true;
  try { sessionStorage.setItem("tt_admin_token", token()); } catch {}
  $("auth-state").textContent = "관리자 인증 완료";
  await refresh();
}));
$("forget-token").addEventListener("click", () => {
  try { sessionStorage.removeItem("tt_admin_token"); } catch {}
  $("token").value = "";
  clearProtectedData();
  $("moderation-user-id").value = ""; $("notice-target").value = "";
  $("notice-title").value = ""; $("notice-body").value = "";
  $("selected-user").textContent = "선택한 사용자가 없습니다.";
  $("notice-target-name").textContent = "";
  $("error").textContent = "";
});
$("refresh").addEventListener("click", () => busy($("refresh"), refresh));
$("status").addEventListener("change", () => refreshReports().catch(showError));
$("level").addEventListener("change", () => refreshEvents().catch(showError));
for (const id of ["feedback-category","feedback-status"]) $(id).addEventListener("change", () => refreshFeedback().catch(showError));
$("user-search").addEventListener("submit", event => { event.preventDefault(); busy(event.submitter, refreshUsers); });

function selectUser(userId, nickname = "") {
  $("moderation-user-id").value = userId;
  $("notice-target").value = userId;
  $("notice-audience").value = "user";
  updateAudience();
  $("selected-user").textContent = nickname ? nickname + " · " + userId : userId;
  $("notice-target-name").textContent = nickname;
  noticeRequestId = null;
}
$("users").addEventListener("click", event => {
  const button = event.target.closest("[data-user]");
  if (button) selectUser(button.dataset.user, button.dataset.nickname);
});
$("reports").addEventListener("click", event => {
  const button = event.target.closest("[data-fill-user]");
  if (button) { selectUser(button.dataset.fillUser, button.dataset.nickname); selectTab("users"); }
});
$("message-selected").addEventListener("click", () => {
  const id = $("moderation-user-id").value.trim();
  if (!id) return showError(new Error("대상 사용자를 선택해 주세요."));
  selectUser(id); selectTab("notices"); $("notice-title").focus();
});
$("force-nickname").addEventListener("click", () => busy($("force-nickname"), async () => {
  const id = $("moderation-user-id").value.trim();
  if (!id) throw new Error("대상 사용자를 선택해 주세요.");
  if (!confirm("이 사용자의 닉네임을 재설정할까요? 진행 중인 대국과 접속이 종료됩니다.")) return;
  const payload = await adminPost("/api/admin/users/" + encodeURIComponent(id) + "/force-nickname", { nickname:$("moderation-nickname").value.trim() });
  $("moderation-result").textContent = "닉네임을 " + payload.user.nickname + "(으)로 변경했습니다. 사용자는 재접속 후 닉네임을 설정해야 합니다.";
  selectUser(id, payload.user.nickname); $("moderation-nickname").value = ""; await refresh();
}));
$("force-delete").addEventListener("click", () => busy($("force-delete"), async () => {
  const id = $("moderation-user-id").value.trim();
  if (!id) throw new Error("대상 사용자를 선택해 주세요.");
  if (!confirm("이 계정을 강제 탈퇴시킬까요? 진행 중인 대국이 종료되며 이 작업은 되돌릴 수 없습니다.")) return;
  await adminPost("/api/admin/users/" + encodeURIComponent(id) + "/force-delete");
  $("moderation-result").textContent = "강제 탈퇴 처리가 완료되었습니다.";
  $("moderation-user-id").value = ""; $("notice-target").value = "";
  $("selected-user").textContent = "선택한 사용자가 없습니다."; $("notice-target-name").textContent = "";
  await refresh();
}));
$("feedback").addEventListener("click", event => {
  const button = event.target.closest("[data-feedback]");
  if (!button) return;
  const item = feedbackItems.find(item => item.id === button.dataset.feedback);
  if (!item) return;
  if (button.dataset.action === "reply") {
    selectUser(item.userId, item.nickname); selectTab("notices");
    $("notice-title").value = ("제보 답변: " + item.title).slice(0,80); $("notice-body").value = ""; $("notice-body").focus();
  } else busy(button, async () => {
    await adminPost("/api/admin/feedback/" + encodeURIComponent(item.id) + "/status", { status:item.status === "closed" ? "open" : "closed" });
    await refreshFeedback();
  });
});
function updateAudience() {
  const all = $("notice-audience").value === "all";
  $("notice-target-label").hidden = all; $("notice-target").required = !all;
  $("notice-target-name").hidden = all;
}
$("notice-audience").addEventListener("change", updateAudience);
$("notice-form").addEventListener("input", () => { noticeRequestId = null; $("notice-result").textContent = ""; });
$("notice-form").addEventListener("submit", event => {
  event.preventDefault();
  busy($("send-notice"), async () => {
    const audience = $("notice-audience").value;
    if (audience === "all" && !confirm("현재 가입한 모든 사용자에게 안내를 발송할까요? 발송된 안내는 취소할 수 없습니다.")) return;
    noticeRequestId ||= crypto.randomUUID();
    await adminPost("/api/admin/notices", { audience, confirmAll:audience === "all", delivery:$("notice-delivery").value, targetUserId:$("notice-target").value.trim(), title:$("notice-title").value.trim(), body:$("notice-body").value.trim(), requestId:noticeRequestId });
    $("notice-result").textContent = "안내를 발송했습니다. 오프라인 사용자도 다음 접속 시 확인할 수 있습니다.";
    $("notice-title").value = ""; $("notice-body").value = ""; noticeRequestId = null; await refreshNotices();
  });
});

async function refresh() {
  if (refreshInFlight) return;
  refreshInFlight = true;
  try {
    const tasks = [refreshHealth()];
    if (authenticated) tasks.push(refreshEvents(), refreshReports(), refreshFeedback(), refreshNotices(), refreshUsers());
    const results = await Promise.allSettled(tasks);
    const failed = results.find(result => result.status === "rejected");
    if (failed) throw failed.reason;
  } finally { refreshInFlight = false; }
}
function stat(label, value) { return '<div class="stat"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>'; }
async function refreshHealth() {
  const health = await getJson("/api/health");
  $("health").innerHTML = [stat("접속자",health.online),stat("연결 수",health.socketHealth?.open),stat("진행 중 대국",health.roomHealth?.active),stat("랭크 대기",health.queues?.totalRankedWaiting),stat("관전자",health.roomHealth?.spectators),stat("재접속 중",health.roomHealth?.reconnectingPlayers),stat("힙 메모리 (MB)",health.memoryMb?.heapUsed),stat("운영 기록",health.operations?.retained)].join("");
  $("runtime").textContent = "저장소: " + (health.storage === "postgres" ? "PostgreSQL" : "로컬 JSON") + " · 실행 시간: " + Math.floor((health.uptimeSeconds || 0)/60) + "분 · 서버 인스턴스: 단일";
}
async function refreshUsers() {
  const payload = await adminGet("/api/admin/users?q=" + encodeURIComponent($("user-query").value.trim()));
  $("users").innerHTML = payload.users.length ? payload.users.map(user => '<button class="user-row" type="button" data-user="' + escapeHtml(user.id) + '" data-nickname="' + escapeHtml(user.nickname) + '"><strong>' + escapeHtml(user.nickname) + '</strong><small>' + escapeHtml(user.id) + '</small></button>').join("") : empty("검색된 사용자가 없습니다.");
}
async function refreshEvents() {
  const payload = await adminGet("/api/admin/events?limit=80&level=" + encodeURIComponent($("level").value));
  const levels = { error:"오류", warn:"주의", info:"정보", debug:"상세" };
  const eventNames = { "server.started":"서버 시작", "server.shutdown":"서버 종료", "room.created":"대국 생성", "room.finished":"대국 종료", "room.persist_error":"대국 저장 오류", "http.error":"요청 오류", "ws.connect":"접속", "ws.close":"접속 종료", "ws.message_error":"실시간 요청 오류", "ws.protocol_error":"연결 규약 오류", "ws.limit.ip":"주소별 연결 제한", "ws.limit.user":"계정별 연결 제한", "report.created":"유저 신고 접수", "feedback.created":"제보 접수", "feedback.status":"제보 상태 변경", "admin.notice_sent":"운영자 안내 발송", "admin.force_nickname":"강제 닉네임 재설정", "admin.force_delete":"강제 탈퇴" };
  $("events").innerHTML = payload.events.length ? payload.events.map(item => '<article class="entry"><div class="entry-top"><strong>' + escapeHtml(eventNames[item.type] || item.type) + '</strong><span class="badge ' + escapeHtml(item.level) + '">' + escapeHtml(levels[item.level] || item.level) + '</span></div><small>' + escapeHtml(formatDate(item.createdAt)) + '</small><p>' + escapeHtml(JSON.stringify(item.details || {})) + '</p></article>').join("") : empty("최근 운영 기록이 없습니다.");
}
async function refreshReports() {
  const payload = await adminGet("/api/admin/reports?limit=100&status=" + encodeURIComponent($("status").value));
  $("reports").innerHTML = payload.reports.length ? payload.reports.map(item => '<article class="entry"><div class="entry-top"><strong>' + escapeHtml(item.reporterNickname) + ' → ' + escapeHtml(item.reportedNickname) + '</strong><span class="badge">' + escapeHtml(statusLabel(item.status)) + '</span></div><small>' + escapeHtml(reasonLabel(item.reason)) + ' · ' + escapeHtml(formatDate(item.createdAt)) + (item.match ? ' · ' + escapeHtml(categoryLabel(item.match.category)) + ' ' + escapeHtml(modeLabel(item.match.mode)) : ' · 대국 정보 없음') + '</small><p>' + escapeHtml(item.detail || "상세 내용 없음") + '</p><div class="actions"><button type="button" data-fill-user="' + escapeHtml(item.reportedUserId) + '" data-nickname="' + escapeHtml(item.reportedNickname) + '">신고 대상 관리</button></div></article>').join("") : empty("접수된 신고가 없습니다.");
}
async function refreshFeedback() {
  const payload = await adminGet("/api/admin/feedback?category=" + encodeURIComponent($("feedback-category").value) + "&status=" + encodeURIComponent($("feedback-status").value));
  feedbackItems = payload.feedback;
  $("feedback-count").textContent = feedbackItems.length + "건";
  $("feedback").innerHTML = feedbackItems.length ? feedbackItems.map(item => '<article class="entry"><div class="entry-top"><strong>' + escapeHtml(item.title) + '</strong><span class="badge">' + statusLabel(item.status) + '</span></div><small>' + (item.category === "bug" ? "버그" : "피드백") + ' · ' + escapeHtml(item.nickname) + ' · ' + escapeHtml(formatDate(item.createdAt)) + '</small><p>' + escapeHtml(item.body) + '</p><small>접수 위치: ' + escapeHtml(item.pagePath) + '</small><div class="actions"><button type="button" data-feedback="' + escapeHtml(item.id) + '" data-action="reply">안내로 답변</button><button type="button" data-feedback="' + escapeHtml(item.id) + '" data-action="status">' + (item.status === "closed" ? "다시 접수" : "처리 완료") + '</button></div></article>').join("") : empty("접수된 제보가 없습니다.");
}
async function refreshNotices() {
  const payload = await adminGet("/api/admin/notices");
  $("notices").innerHTML = payload.notices.length ? payload.notices.map(item => '<article class="entry"><div class="entry-top"><strong>' + escapeHtml(item.title) + '</strong><span class="badge">' + escapeHtml(item.targetNickname || "전체 안내") + '</span></div><small>' + deliveryLabel(item.delivery) + ' · ' + escapeHtml(formatDate(item.createdAt)) + '</small><p>' + escapeHtml(item.body) + '</p></article>').join("") : empty("발송한 안내가 없습니다.");
}
clearProtectedData();
refreshHealth().catch(showError);
if (token().length >= 32) $("save-token").click();
setInterval(() => { if (authenticated && !document.hidden && !refreshInFlight) refresh().catch(showError); }, 15000);
`;
}
