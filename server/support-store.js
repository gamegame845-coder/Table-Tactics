import { randomUUID } from "node:crypto";

const fail = (status, message) => Object.assign(new Error(message), { status });
const dateValue = (value) => value?.toISOString?.() ?? value;
const requestPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function text(value, label, max) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw fail(400, `${label}을(를) 1~${max}자 이내로 입력해 주세요.`);
  }
  return value.trim();
}

function recordId(prefix, requestId) {
  if (requestId !== undefined && (typeof requestId !== "string" || !requestPattern.test(requestId))) {
    throw fail(400, "전송 식별자가 올바르지 않습니다.");
  }
  return `${prefix}-${requestId ?? randomUUID()}`;
}

export function createSupportStore({ data, pool, persistJson, requireActiveUsers }) {
  const visible = (notice, userId) => notice.targetUserId === userId || (
    notice.targetUserId === null && data.users[userId]?.status === "active" &&
    data.users[userId].createdAt <= notice.createdAt
  );
  const newest = (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  const cleanLimit = (limit) => Math.min(100, Math.max(1, Number(limit) || 100));

  async function publish(map, key, value) {
    const previous = map[key];
    map[key] = value;
    if (!pool) {
      try { await persistJson(); }
      catch (error) {
        if (previous) map[key] = previous;
        else delete map[key];
        throw error;
      }
    }
    return value;
  }

  async function createFeedback({ userId, category, title, body, pagePath, requestId }) {
    requireActiveUsers(userId);
    if (!["bug", "feedback"].includes(category)) throw fail(400, "제보 유형이 올바르지 않습니다.");
    const id = recordId("feedback", requestId);
    const cleanTitle = text(title, "제목", 80);
    const cleanBody = text(body, "내용", 3000);
    const pathname = typeof pagePath === "string" && pagePath.startsWith("/")
      ? pagePath.split(/[?#]/)[0].slice(0, 256) : "/";
    const existing = data.feedback[id];
    if (existing) {
      if (existing.userId !== userId || existing.title !== cleanTitle || existing.body !== cleanBody || existing.category !== category) {
        throw fail(409, "다른 제보에 사용된 전송 식별자입니다.");
      }
      return existing;
    }
    const recent = Object.values(data.feedback).filter((item) => item.userId === userId && Date.now() - Date.parse(item.createdAt) < 600_000);
    if (recent.length >= 5) throw fail(429, "제보는 10분에 5회까지 보낼 수 있습니다. 잠시 후 다시 시도해 주세요.");
    const now = new Date().toISOString();
    const feedback = { id, userId, category, title: cleanTitle, body: cleanBody, pagePath: pathname, status: "open", createdAt: now, updatedAt: now };
    if (pool) await pool.query(
      `insert into support_feedback (id, user_id, category, title, body, page_path, status, created_at, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, userId, category, cleanTitle, cleanBody, pathname, "open", now, now],
    );
    return publish(data.feedback, id, feedback);
  }

  function getFeedback({ category, status, limit = 100 } = {}) {
    return Object.values(data.feedback)
      .filter((item) => (!category || item.category === category) && (!status || item.status === status))
      .sort(newest).slice(0, cleanLimit(limit))
      .map((item) => ({ ...item, nickname: data.users[item.userId]?.nickname ?? "탈퇴한 사용자" }));
  }

  async function updateFeedbackStatus(id, status) {
    if (!["open", "closed"].includes(status)) throw fail(400, "제보 상태가 올바르지 않습니다.");
    const previous = Object.hasOwn(data.feedback, id) ? data.feedback[id] : null;
    if (!previous) throw fail(404, "제보를 찾을 수 없습니다.");
    const next = { ...previous, status, updatedAt: new Date().toISOString() };
    if (pool) await pool.query(`update support_feedback set status = $2, updated_at = $3 where id = $1`, [id, status, next.updatedAt]);
    return publish(data.feedback, id, next);
  }

  async function createSystemNotice({ targetUserId = null, title, body, delivery = "notification", requestId }) {
    if (targetUserId !== null) requireActiveUsers(targetUserId);
    if (!["notification", "popup"].includes(delivery)) throw fail(400, "안내 전달 방식이 올바르지 않습니다.");
    const id = recordId("notice", requestId);
    const cleanTitle = text(title, "제목", 80);
    const cleanBody = text(body, "내용", 3000);
    const existing = data.systemNotices[id];
    if (existing) {
      if (existing.targetUserId !== targetUserId || existing.title !== cleanTitle || existing.body !== cleanBody || (existing.delivery ?? "notification") !== delivery) {
        throw fail(409, "다른 안내에 사용된 전송 식별자입니다.");
      }
      return existing;
    }
    const notice = { id, targetUserId, title: cleanTitle, body: cleanBody, delivery, createdAt: new Date().toISOString() };
    if (pool) await pool.query(
      `insert into system_notices (id, target_user_id, title, body, delivery, created_at) values ($1,$2,$3,$4,$5,$6)`,
      [id, targetUserId, cleanTitle, cleanBody, delivery, notice.createdAt],
    );
    return publish(data.systemNotices, id, notice);
  }

  function serializeNotice(notice, userId) {
    return { id: notice.id, title: notice.title, body: notice.body, delivery: notice.delivery ?? "notification", createdAt: notice.createdAt,
      readAt: data.noticeReads[`${notice.id}:${userId}`]?.readAt ?? null };
  }

  function getSystemNotices(userId) {
    requireActiveUsers(userId);
    return Object.values(data.systemNotices).filter((notice) => visible(notice, userId)).sort(newest).slice(0, 100)
      .map((notice) => serializeNotice(notice, userId));
  }

  function getSystemNoticeForUser(id, userId) {
    const notice = Object.hasOwn(data.systemNotices, id) ? data.systemNotices[id] : null;
    return notice && data.users[userId]?.status === "active" && visible(notice, userId) ? serializeNotice(notice, userId) : null;
  }

  function getAdminSystemNotices() {
    return Object.values(data.systemNotices).sort(newest).slice(0, 100).map((notice) => ({ ...notice, delivery: notice.delivery ?? "notification",
      targetNickname: notice.targetUserId ? data.users[notice.targetUserId]?.nickname ?? "탈퇴한 사용자" : null }));
  }

  async function markSystemNoticesRead(userId, ids) {
    requireActiveUsers(userId);
    if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => typeof id !== "string")) throw fail(400, "안내 목록이 올바르지 않습니다.");
    const readAt = new Date().toISOString();
    const validIds = [...new Set(ids)].filter((id) => getSystemNoticeForUser(id, userId));
    const unreadIds = validIds.filter((id) => !data.noticeReads[`${id}:${userId}`]);
    if (pool && unreadIds.length) await pool.query(
      `insert into system_notice_reads (notice_id, user_id, read_at)
       select unnest($1::text[]), $2, $3::timestamptz on conflict (notice_id, user_id) do nothing`, [unreadIds, userId, readAt],
    );
    for (const id of unreadIds) data.noticeReads[`${id}:${userId}`] = { noticeId: id, userId, readAt };
    if (!pool && unreadIds.length) {
      try { await persistJson(); }
      catch (error) { for (const id of unreadIds) delete data.noticeReads[`${id}:${userId}`]; throw error; }
    }
    return validIds.map((id) => ({ id, readAt: data.noticeReads[`${id}:${userId}`].readAt }));
  }

  return { createFeedback, getFeedback, updateFeedbackStatus, createSystemNotice, getSystemNotices,
    getSystemNoticeForUser, getAdminSystemNotices, markSystemNoticesRead };
}

export async function initSupportPostgres(pool) {
  await pool.query(`
    create table if not exists support_feedback (
      id text primary key, user_id text not null references users(id) on delete cascade,
      category text not null, title text not null, body text not null, page_path text not null default '/',
      status text not null default 'open', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
    );
    create table if not exists system_notices (
      id text primary key, target_user_id text references users(id) on delete cascade,
      title text not null, body text not null, delivery text not null default 'notification', created_at timestamptz not null default now()
    );
    alter table system_notices add column if not exists delivery text not null default 'notification';
    create table if not exists system_notice_reads (
      notice_id text not null references system_notices(id) on delete cascade,
      user_id text not null references users(id) on delete cascade, read_at timestamptz not null default now(),
      primary key (notice_id, user_id)
    );
    create index if not exists support_feedback_status_created_idx on support_feedback (status, created_at desc);
    create index if not exists support_feedback_user_created_idx on support_feedback (user_id, created_at desc);
    create index if not exists system_notices_target_created_idx on system_notices (target_user_id, created_at desc);
  `);
}

export async function loadSupportPostgres(pool, data) {
  data.feedback = {};
  data.systemNotices = {};
  data.noticeReads = {};
  for (const row of (await pool.query(`select * from support_feedback`)).rows) {
    data.feedback[row.id] = { id: row.id, userId: row.user_id, category: row.category, title: row.title, body: row.body,
      pagePath: row.page_path, status: row.status, createdAt: dateValue(row.created_at), updatedAt: dateValue(row.updated_at) };
  }
  for (const row of (await pool.query(`select * from system_notices`)).rows) {
    data.systemNotices[row.id] = { id: row.id, targetUserId: row.target_user_id, title: row.title, body: row.body,
      delivery: row.delivery === "popup" ? "popup" : "notification", createdAt: dateValue(row.created_at) };
  }
  for (const row of (await pool.query(`select * from system_notice_reads`)).rows) {
    data.noticeReads[`${row.notice_id}:${row.user_id}`] = { noticeId: row.notice_id, userId: row.user_id, readAt: dateValue(row.read_at) };
  }
}
