export type ServerClock = {
  serverTime: number;
  receivedAt: number;
};

export function createServerClock(serverTime: unknown, receivedAt = performance.now()): ServerClock | null {
  if (typeof serverTime !== "number" || !Number.isFinite(serverTime) || serverTime <= 0) {
    return null;
  }
  return { serverTime, receivedAt };
}

export function getClockTime(clock?: ServerClock | null, monotonicNow = performance.now()) {
  // Advance the server timestamp without depending on the device's wall clock.
  return clock ? clock.serverTime + Math.max(0, monotonicNow - clock.receivedAt) : Date.now();
}

export function getRemainingSeconds(expiresAt?: string | null, now = Date.now()) {
  const deadline = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(deadline) && Number.isFinite(now)
    ? Math.max(0, Math.ceil((deadline - now) / 1000))
    : null;
}

export function getElapsedSeconds(startedAt?: string | null, now = Date.now()) {
  const startedTime = startedAt ? Date.parse(startedAt) : NaN;
  return Number.isFinite(startedTime) && Number.isFinite(now)
    ? Math.max(0, Math.floor((now - startedTime) / 1000))
    : null;
}
