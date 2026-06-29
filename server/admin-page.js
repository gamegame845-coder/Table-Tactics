export function getAdminPageHtml() {
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Table Tactics Admin</title>
  <style>
    :root { color-scheme: dark; --bg: #15110d; --panel: #211b15; --line: rgba(255,244,216,.14); --gold: #d7b46a; --mint: #7adec7; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; background: radial-gradient(circle at 15% 0%, rgba(215,180,106,.12), transparent 28rem), var(--bg); color: #fff4d8; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    main { width: min(1180px, calc(100% - 32px)); margin: 0 auto; padding: 34px 0 46px; }
    header { display: flex; align-items: end; justify-content: space-between; gap: 18px; margin-bottom: 18px; }
    h1, h2, p { margin: 0; }
    h1 { font-family: Georgia, "Times New Roman", serif; font-size: clamp(2rem, 4vw, 3.2rem); letter-spacing: .01em; }
    header p, .muted { color: rgba(255,244,216,.62); font-weight: 750; }
    .grid { display: grid; grid-template-columns: minmax(0, 1fr) 1.45fr; gap: 14px; align-items: start; }
    .panel { border: 1px solid var(--line); border-radius: 10px; background: linear-gradient(145deg, rgba(255,244,216,.045), rgba(255,255,255,.018)), var(--panel); box-shadow: 0 18px 44px rgba(0,0,0,.26); padding: 18px; }
    .panel h2 { font-size: .82rem; text-transform: uppercase; color: rgba(255,244,216,.58); letter-spacing: .08em; margin-bottom: 10px; }
    .token-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; margin-top: 14px; }
    input, select, button { border-radius: 8px; border: 1px solid rgba(255,244,216,.16); background: rgba(0,0,0,.2); color: #fff4d8; min-height: 40px; padding: 0 12px; font: inherit; font-weight: 800; }
    button { cursor: pointer; background: linear-gradient(135deg, rgba(215,180,106,.95), rgba(255,239,184,.86)); color: #20170f; border-color: rgba(255,244,216,.22); }
    button.danger { background: linear-gradient(135deg, rgba(255,112,95,.95), rgba(255,177,137,.88)); color: #21100c; }
    button.ghost { background: rgba(255,244,216,.06); color: #fff4d8; }
    .stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .stat { padding: 12px; border: 1px solid rgba(255,244,216,.1); border-radius: 8px; background: rgba(0,0,0,.14); }
    .stat span { display: block; color: rgba(255,244,216,.56); font-size: .76rem; font-weight: 850; }
    .stat strong { display: block; margin-top: 4px; color: var(--mint); font-size: 1.3rem; }
    .moderation-form { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; margin-top: 14px; }
    .moderation-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .notice { min-height: 20px; margin-top: 10px; color: var(--mint); font-weight: 900; }
    .toolbar { display: flex; gap: 8px; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .reports { display: grid; gap: 8px; max-height: 620px; overflow: auto; padding-right: 2px; }
    .events { display: grid; gap: 8px; max-height: 360px; overflow: auto; padding-right: 2px; margin-top: 14px; }
    .report, .event { border: 1px solid rgba(255,244,216,.12); border-radius: 8px; background: rgba(0,0,0,.16); padding: 12px; }
    .report-top, .event-top { display: flex; justify-content: space-between; gap: 10px; align-items: center; margin-bottom: 8px; }
    .pill { display: inline-flex; align-items: center; min-height: 24px; padding: 0 8px; border-radius: 999px; background: rgba(122,222,199,.12); color: var(--mint); border: 1px solid rgba(122,222,199,.25); font-size: .72rem; font-weight: 950; }
    .pill.warn { color: #f3c66d; border-color: rgba(243,198,109,.3); background: rgba(243,198,109,.12); }
    .pill.error { color: #ff9a8a; border-color: rgba(255,154,138,.35); background: rgba(255,154,138,.12); }
    .report strong, .event strong { color: #fff4d8; }
    .report p, .event p { color: rgba(255,244,216,.68); line-height: 1.45; margin-top: 5px; white-space: pre-wrap; }
    .report-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .error { color: #ff9a8a; font-weight: 900; margin-top: 10px; }
    @media (max-width: 840px) { .grid, .moderation-form { grid-template-columns: 1fr; } header { align-items: start; flex-direction: column; } }
  </style>
</head>
<body>
  <main>
    <header>
      <div>
        <p>Operations Console</p>
        <h1>Table Tactics Admin</h1>
      </div>
      <button id="refresh">Refresh</button>
    </header>
    <section class="panel" style="margin-bottom:14px">
      <h2>Admin Token</h2>
      <p class="muted">Enter the ADMIN_TOKEN from Railway Variables. It is stored only in this browser session.</p>
      <div class="token-row">
        <input id="token" type="password" autocomplete="off" placeholder="ADMIN_TOKEN" />
        <button id="save-token">Save</button>
      </div>
      <p id="error" class="error"></p>
    </section>
    <section class="panel" style="margin-bottom:14px">
      <h2>Moderation Actions</h2>
      <p class="muted">Use a reported user id or paste a user id directly. Forced nickname reset immediately replaces the public name and requires the user to set a new nickname.</p>
      <div class="moderation-form">
        <input id="moderation-user-id" autocomplete="off" placeholder="target user id" />
        <input id="moderation-nickname" autocomplete="off" placeholder="replacement nickname, optional" />
      </div>
      <div class="moderation-actions">
        <button id="force-nickname" type="button">Force Nickname Reset</button>
        <button id="force-delete" class="danger" type="button">Force Account Deletion</button>
      </div>
      <p id="moderation-result" class="notice"></p>
    </section>
    <div class="grid">
      <section class="panel">
        <h2>Live Health</h2>
        <div id="health" class="stats"></div>
        <div class="toolbar" style="margin-top:18px">
          <h2>Recent Events</h2>
          <select id="level">
            <option value="">All</option>
            <option value="error">Error</option>
            <option value="warn">Warn</option>
            <option value="info">Info</option>
          </select>
        </div>
        <div id="events" class="events"></div>
      </section>
      <section class="panel">
        <div class="toolbar">
          <h2>Reports</h2>
          <select id="status">
            <option value="">All</option>
            <option value="open">Open</option>
          </select>
        </div>
        <div id="reports" class="reports"></div>
      </section>
    </div>
  </main>
  <script src="/admin/admin.js"></script>
</body>
</html>`;
}

export function getAdminPageScript() {
  return `const tokenInput = document.querySelector("#token");
const saveButton = document.querySelector("#save-token");
const refreshButton = document.querySelector("#refresh");
const statusInput = document.querySelector("#status");
const levelInput = document.querySelector("#level");
const errorBox = document.querySelector("#error");
const healthBox = document.querySelector("#health");
const reportsBox = document.querySelector("#reports");
const eventsBox = document.querySelector("#events");
const moderationTargetInput = document.querySelector("#moderation-user-id");
const moderationNicknameInput = document.querySelector("#moderation-nickname");
const moderationResultBox = document.querySelector("#moderation-result");
const forceNicknameButton = document.querySelector("#force-nickname");
const forceDeleteButton = document.querySelector("#force-delete");

tokenInput.value = sessionStorage.getItem("tt_admin_token") || "";

saveButton.addEventListener("click", () => {
  sessionStorage.setItem("tt_admin_token", tokenInput.value.trim());
  refresh();
});
refreshButton.addEventListener("click", refresh);
statusInput.addEventListener("change", refreshReports);
levelInput.addEventListener("change", refreshEvents);
forceNicknameButton.addEventListener("click", forceNicknameReset);
forceDeleteButton.addEventListener("click", forceDeleteUser);
reportsBox.addEventListener("click", (event) => {
  const button = event.target?.closest?.("[data-fill-user]");
  if (!button) return;
  moderationTargetInput.value = button.getAttribute("data-fill-user") || "";
  moderationResultBox.textContent = "Target user id selected.";
});

function token() {
  return tokenInput.value.trim() || sessionStorage.getItem("tt_admin_token") || "";
}

async function getJson(url, options = {}) {
  const response = await fetch(url, { cache: "no-store", ...options });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || "Request failed");
  }
  return payload;
}

async function postAdminJson(url, body = {}) {
  return getJson(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-admin-token": token(),
    },
    body: JSON.stringify(body),
  });
}

function selectedUserId() {
  const userId = moderationTargetInput.value.trim();
  if (!userId) {
    throw new Error("Target user id is required.");
  }
  return userId;
}

async function forceNicknameReset() {
  moderationResultBox.textContent = "";
  try {
    const userId = selectedUserId();
    const nickname = moderationNicknameInput.value.trim();
    const payload = await postAdminJson("/api/admin/users/" + encodeURIComponent(userId) + "/force-nickname", { nickname });
    moderationResultBox.textContent = "Nickname reset: " + payload.user.nickname + " / setup required";
    moderationNicknameInput.value = "";
    await refresh();
  } catch (error) {
    moderationResultBox.textContent = error?.message || "Nickname reset failed.";
  }
}

async function forceDeleteUser() {
  moderationResultBox.textContent = "";
  try {
    const userId = selectedUserId();
    if (!confirm("Force delete this user account? This cannot be undone.")) {
      return;
    }
    await postAdminJson("/api/admin/users/" + encodeURIComponent(userId) + "/force-delete");
    moderationResultBox.textContent = "Account deletion completed.";
    moderationTargetInput.value = "";
    moderationNicknameInput.value = "";
    await refresh();
  } catch (error) {
    moderationResultBox.textContent = error?.message || "Account deletion failed.";
  }
}

async function refresh() {
  errorBox.textContent = "";
  await Promise.allSettled([refreshHealth(), refreshReports(), refreshEvents()]).then((results) => {
    const rejected = results.find((result) => result.status === "rejected");
    if (rejected) {
      errorBox.textContent = rejected.reason?.message || "Refresh failed";
    }
  });
}

async function refreshHealth() {
  const health = await getJson("/api/health");
  const socketHealth = health.socketHealth || {};
  const roomHealth = health.roomHealth || {};
  const queueTotal = health.queues?.totalRankedWaiting ?? 0;
  const runtime = health.runtime || {};
  healthBox.innerHTML = [
    stat("Online", health.online ?? 0),
    stat("Sockets", socketHealth.open ?? health.socketConnections ?? 0),
    stat("Active Rooms", roomHealth.active ?? health.rooms ?? 0),
    stat("Ranked Queue", queueTotal),
    stat("Spectators", roomHealth.spectators ?? 0),
    stat("Reconnect", roomHealth.reconnectingPlayers ?? 0),
    stat("Heap MB", health.memoryMb?.heapUsed ?? "-"),
    stat("Events", health.operations?.retained ?? 0),
  ].join("");
}

async function refreshEvents() {
  const params = new URLSearchParams({ limit: "80" });
  if (levelInput.value) {
    params.set("level", levelInput.value);
  }
  const payload = await getJson("/api/admin/events?" + params.toString(), {
    headers: { "x-admin-token": token() },
  });
  const events = payload.events || [];
  eventsBox.innerHTML = events.length
    ? events.map(renderEvent).join("")
    : '<p class="muted">No events.</p>';
}

async function refreshReports() {
  const params = new URLSearchParams({ limit: "100" });
  if (statusInput.value) {
    params.set("status", statusInput.value);
  }
  const payload = await getJson("/api/admin/reports?" + params.toString(), {
    headers: { "x-admin-token": token() },
  });
  const reports = payload.reports || [];
  reportsBox.innerHTML = reports.length
    ? reports.map(renderReport).join("")
    : '<p class="muted">No reports.</p>';
}

function stat(label, value) {
  return '<div class="stat"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>';
}

function renderReport(report) {
  const match = report.match ? report.match.category + " / " + report.match.mode + " / " + report.match.endReason : "No match";
  return '<article class="report">' +
    '<div class="report-top"><strong>' + escapeHtml(report.reporterNickname) + ' -> ' + escapeHtml(report.reportedNickname) + '</strong><span class="pill">' + escapeHtml(report.status) + '</span></div>' +
    '<span class="muted">' + escapeHtml(report.reason) + ' / ' + escapeHtml(match) + ' / ' + escapeHtml(formatDate(report.createdAt)) + '</span>' +
    '<p>reported user id: ' + escapeHtml(report.reportedUserId || "-") + '</p>' +
    '<p>' + escapeHtml(report.detail || "-") + '</p>' +
    '<div class="report-actions"><button class="ghost" type="button" data-fill-user="' + escapeHtml(report.reportedUserId || "") + '">Use reported user</button></div>' +
  '</article>';
}

function renderEvent(event) {
  return '<article class="event">' +
    '<div class="event-top"><strong>' + escapeHtml(event.type) + '</strong><span class="pill ' + escapeHtml(event.level) + '">' + escapeHtml(event.level) + '</span></div>' +
    '<span class="muted">' + escapeHtml(formatDate(event.createdAt)) + '</span>' +
    '<p>' + escapeHtml(JSON.stringify(event.details || {})) + '</p>' +
  '</article>';
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("ko-KR", { hour12: false });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

refreshHealth();`;
}
