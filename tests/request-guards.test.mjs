import assert from "node:assert/strict";
import { test } from "node:test";
import { consumeWindow, getClientAddress, getHttpRateScope, getPublicErrorMessage } from "../server/request-guards.js";

test("rejected requests cannot grow the rate-limit timestamp budget", () => {
  let timestamps = [];
  for (let index = 0; index < 10_000; index += 1) {
    const result = consumeWindow(timestamps, 45, 10_000, 1000);
    timestamps = result.timestamps;
    assert.equal(result.allowed, index < 45);
    assert.ok(timestamps.length <= 45);
  }
  const afterExpiry = consumeWindow(timestamps, 45, 10_000, 11_000);
  assert.equal(afterExpiry.allowed, true);
  assert.deepEqual(afterExpiry.timestamps, [11_000]);
});

test("dynamic IDs and nonexistent paths share bounded HTTP quota scopes", () => {
  assert.equal(getHttpRateScope("/ws"), "ws:connect");
  assert.equal(getHttpRateScope("/api/profiles/one"), getHttpRateScope("/api/profiles/two"));
  assert.equal(getHttpRateScope("/api/nonexistent-one"), getHttpRateScope("/api/nonexistent-two"));
  assert.equal(getHttpRateScope("/auth/google/callback"), getHttpRateScope("/auth/discord"));
  assert.notEqual(getHttpRateScope("/api/shop/purchase"), getHttpRateScope("/api/shop/equip"));
});

test("production responses conceal internal failures but preserve expected user errors", () => {
  const error = new Error("connection failed: private database details");
  assert.ok(!getPublicErrorMessage(error, true).includes("private"));
  assert.equal(getPublicErrorMessage(error, false), error.message);
  assert.equal(getPublicErrorMessage({ status: 403, message: "Permission denied" }, true), "Permission denied");
  assert.equal(getPublicErrorMessage({ status: 429, message: "Slow down" }, true), "Slow down");
});

test("client addresses ignore untrusted headers and use trusted proxy hops from the right", () => {
  const req = { headers: { "x-forwarded-for": "192.0.2.99, 198.51.100.4, 203.0.113.8" }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(getClientAddress(req), "127.0.0.1");
  assert.equal(getClientAddress(req, { trustProxy: true }), "203.0.113.8");
  assert.equal(getClientAddress(req, { trustProxy: true, proxyHops: 2 }), "198.51.100.4");
  req.headers["x-forwarded-for"] = "invalid";
  assert.equal(getClientAddress(req, { trustProxy: true }), "127.0.0.1");
});
