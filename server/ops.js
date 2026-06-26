export function createOpsMonitor({ limit = 500 } = {}) {
  const eventLimit = clampInteger(limit, 1, 5000, 500);
  const events = [];
  const counters = new Map();

  function record(type, details = {}, level = "info") {
    const event = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      type: String(type || "event").slice(0, 80),
      level: normalizeLevel(level),
      details: sanitizeDetails(details),
      createdAt: new Date().toISOString(),
    };
    events.push(event);
    if (events.length > eventLimit) {
      events.splice(0, events.length - eventLimit);
    }
    counters.set(event.type, (counters.get(event.type) ?? 0) + 1);
    return event;
  }

  function list({ limit = 100, type = null, level = null } = {}) {
    const safeLimit = clampInteger(limit, 1, eventLimit, 100);
    const normalizedType = typeof type === "string" && type.trim() ? type.trim() : null;
    const normalizedLevel = typeof level === "string" && level.trim() ? normalizeLevel(level) : null;
    return events
      .filter((event) => !normalizedType || event.type === normalizedType)
      .filter((event) => !normalizedLevel || event.level === normalizedLevel)
      .slice(-safeLimit)
      .reverse();
  }

  function summary() {
    const byLevel = {};
    for (const event of events) {
      byLevel[event.level] = (byLevel[event.level] ?? 0) + 1;
    }
    return {
      retained: events.length,
      capacity: eventLimit,
      lastEventAt: events.at(-1)?.createdAt ?? null,
      byLevel,
      byType: Object.fromEntries([...counters.entries()].sort((left, right) => right[1] - left[1]).slice(0, 20)),
    };
  }

  return { record, list, summary };
}

export function makeAdminEventsPayload(opsMonitor, url) {
  return {
    ok: true,
    summary: opsMonitor.summary(),
    events: opsMonitor.list({
      limit: clampInteger(url.searchParams.get("limit"), 1, 500, 100),
      type: url.searchParams.get("type"),
      level: url.searchParams.get("level"),
    }),
  };
}

function sanitizeDetails(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(details)
      .filter(([key, value]) => value != null && !isSensitiveKey(key))
      .map(([key, value]) => [String(key).slice(0, 60), sanitizeValue(value)]),
  );
}

function sanitizeValue(value) {
  if (typeof value === "string") {
    return value.slice(0, 500);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(sanitizeValue);
  }
  if (value && typeof value === "object") {
    return sanitizeDetails(value);
  }
  return String(value ?? "");
}

function isSensitiveKey(key) {
  return /token|secret|password|cookie|authorization/i.test(String(key));
}

function normalizeLevel(level) {
  return ["debug", "info", "warn", "error"].includes(level) ? level : "info";
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(number)));
}
