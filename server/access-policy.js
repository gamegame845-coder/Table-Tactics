export const AI_BOT_TOKENS = Object.freeze([
  "GPTBot", "OAI-SearchBot", "ChatGPT-User",
  "ClaudeBot", "Claude-SearchBot", "Claude-User",
]);

const aiBotPattern = new RegExp(`(?:^|[^a-z0-9_-])(${AI_BOT_TOKENS.join("|")})(?=$|[^a-z0-9_-])`, "i");

export function createAccessPolicy(env = process.env) {
  const mode = (env.ONLINE_ACCESS_MODE || "open").trim();
  if (!["open", "approved"].includes(mode)) {
    throw new Error("ONLINE_ACCESS_MODE must be open or approved.");
  }
  const blocking = (env.AI_BOT_BLOCKING_ENABLED || "true").trim();
  if (!["true", "false"].includes(blocking)) {
    throw new Error("AI_BOT_BLOCKING_ENABLED must be true or false.");
  }
  const allowedUserIds = new Set((env.ONLINE_ALLOWED_USER_IDS || "").split(",").map((id) => id.trim()).filter(Boolean));
  return Object.freeze({
    mode,
    allowsOnlineUser: (user) => Boolean(user?.id && user.status === "active" && (mode === "open" || allowedUserIds.has(user.id))),
    blockedBot: (req, pathname) => {
      // Crawlers must be able to read the exclusion policy itself.
      if (blocking === "false" || (pathname === "/robots.txt" && ["GET", "HEAD"].includes(req.method))) return null;
      return aiBotPattern.exec(String(req.headers["user-agent"] ?? ""))?.[1] ?? null;
    },
  });
}

export function requiresOnlineAccess(pathname) {
  if (pathname === "/api/profile/nickname") return false;
  return /^\/api\/(?:profile|profiles|shop|reports|blocks|friends|messages)(?:\/|$)/.test(pathname);
}
