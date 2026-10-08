import { isIP } from "node:net";

export function consumeWindow(timestamps, limit, windowMs, now = Date.now()) {
  const active = timestamps.filter((timestamp) => now - timestamp < windowMs);
  const allowed = active.length < limit;
  if (allowed) active.push(now);
  return { allowed, timestamps: active };
}

export function getHttpRateScope(pathname) {
  if (pathname.startsWith("/auth/")) return "auth";
  if (/^\/api\/shop\/(purchase|equip|use)$/.test(pathname)) return pathname;
  if (pathname === "/api/dev/load-test/session") return pathname;
  const section = pathname.match(/^\/api\/(me|health|rankings|profile|profiles|shop|account|reports|feedback|notices|blocks|friends|messages|admin|dev)(?:\/|$)/)?.[1];
  return section ? `api:${section}` : "api:other";
}

export function getClientAddress(req, { trustProxy = false, proxyHops = 1 } = {}) {
  if (trustProxy) {
    const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",").map((part) => part.trim());
    const address = forwarded[forwarded.length - proxyHops];
    if (address && isIP(address)) return address;
  }
  return req.socket.remoteAddress || "unknown";
}
