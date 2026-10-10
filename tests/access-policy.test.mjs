import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AI_BOT_TOKENS, createAccessPolicy, requiresOnlineAccess } from "../server/access-policy.js";

test("open access preserves authenticated active accounts without granting admin rights", () => {
  const policy = createAccessPolicy({});
  assert.equal(policy.mode, "open");
  assert.equal(policy.allowsOnlineUser(null), false);
  assert.equal(policy.allowsOnlineUser({ id: "one", status: "active" }), true);
  assert.equal(policy.allowsOnlineUser({ id: "one", status: "deleted" }), false);
  assert.equal(policy.allowsOnlineUser({ id: "one", status: "banned" }), false);
});

test("approved access uses only server-configured account IDs and fails closed for an empty list", () => {
  const policy = createAccessPolicy({ ONLINE_ACCESS_MODE: "approved", ONLINE_ALLOWED_USER_IDS: " one, two,one " });
  assert.equal(policy.allowsOnlineUser({ id: "one", status: "active" }), true);
  assert.equal(policy.allowsOnlineUser({ id: "three", status: "active", onlineAccess: true, role: "admin", provider: "google" }), false);
  assert.equal(policy.allowsOnlineUser({ id: "one", status: "deleted" }), false);
  assert.equal(createAccessPolicy({ ONLINE_ACCESS_MODE: "approved" }).allowsOnlineUser({ id: "one", status: "active" }), false);
  assert.throws(() => createAccessPolicy({ ONLINE_ACCESS_MODE: "approvd" }), /ONLINE_ACCESS_MODE/);
  assert.throws(() => createAccessPolicy({ AI_BOT_BLOCKING_ENABLED: "yes" }), /AI_BOT_BLOCKING_ENABLED/);
});

test("known AI agents are denied while normal browsers and search remain accessible", () => {
  const policy = createAccessPolicy({});
  for (const token of AI_BOT_TOKENS) {
    const req = { method: "GET", headers: { "user-agent": `Mozilla/5.0; ${token.toLowerCase()}/1.4` } };
    assert.ok(policy.blockedBot(req, "/"), token);
    assert.ok(policy.blockedBot(req, "/ws"), token);
    assert.equal(policy.blockedBot(req, "/robots.txt"), null);
    assert.ok(policy.blockedBot({ ...req, method: "POST" }, "/robots.txt"));
    assert.equal(createAccessPolicy({ AI_BOT_BLOCKING_ENABLED: "false" }).blockedBot(req, "/"), null);
  }
  for (const ua of ["Mozilla/5.0 Chrome/140.0 Safari/537.36", "Googlebot/2.1", "bingbot/2.0", "NotGPTBot/1.0", "", "node"]) {
    assert.equal(policy.blockedBot({ method: "GET", headers: { "user-agent": ua } }, "/"), null);
  }
  const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
  for (const token of [...AI_BOT_TOKENS, "Google-Extended"]) assert.ok(robots.includes(`User-agent: ${token}`));
  assert.match(robots, /User-agent: \*\s+Allow: \//);
});

test("approval restricts community routes but keeps account cleanup and support accessible", () => {
  for (const pathname of ["/api/profiles/search", "/api/profile/id", "/api/shop", "/api/shop/purchase", "/api/reports", "/api/blocks/id", "/api/friends", "/api/messages"]) {
    assert.equal(requiresOnlineAccess(pathname), true, pathname);
  }
  for (const pathname of ["/api/me", "/api/profile/nickname", "/api/account", "/api/feedback", "/api/notices/read", "/auth/logout", "/api/admin/users", "/", "/gomoku"]) {
    assert.equal(requiresOnlineAccess(pathname), false, pathname);
  }
});
