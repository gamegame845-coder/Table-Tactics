import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/match-clock.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { createServerClock, getClockTime, getElapsedSeconds, getRemainingSeconds } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);
const SERVER_NOW = Date.parse("2026-10-07T00:00:00Z");

test("turn countdown and match duration ignore a device clock ahead or behind the server", (context) => {
  const clock = createServerClock(SERVER_NOW, 1000);
  const deadline = new Date(SERVER_NOW + 30_000).toISOString();
  const started = new Date(SERVER_NOW - 60_000).toISOString();
  context.mock.method(Date, "now", () => SERVER_NOW + 3_600_000);
  assert.equal(getRemainingSeconds(deadline, getClockTime(clock, 1000)), 30);
  assert.equal(getRemainingSeconds(deadline, getClockTime(clock, 6200)), 25);
  assert.equal(getElapsedSeconds(started, getClockTime(clock, 6200)), 65);
  Date.now.mock.mockImplementation(() => SERVER_NOW - 3_600_000);
  assert.equal(getRemainingSeconds(deadline, getClockTime(clock, 11_000)), 20);
  assert.equal(getRemainingSeconds(deadline, getClockTime(clock, 31_000)), 0);
});

test("receiving another room update or reconnecting keeps the original turn deadline", () => {
  const deadline = new Date(SERVER_NOW + 30_000).toISOString();
  const chatUpdateClock = createServerClock(SERVER_NOW + 9000, 50_000);
  assert.equal(getRemainingSeconds(deadline, getClockTime(chatUpdateClock, 51_000)), 20);
  const reconnectClock = createServerClock(SERVER_NOW + 15_000, 100);
  assert.equal(getRemainingSeconds(deadline, getClockTime(reconnectClock, 5100)), 10);
  const nextTurnClock = createServerClock(SERVER_NOW + 22_000, 6000);
  const nextDeadline = new Date(SERVER_NOW + 52_000).toISOString();
  assert.equal(getRemainingSeconds(nextDeadline, getClockTime(nextTurnClock, 6000)), 30);
});

test("missing or invalid timer data remains unknown rather than displaying an expired turn", () => {
  for (const value of [null, undefined, "", "invalid"]) {
    assert.equal(getRemainingSeconds(value, SERVER_NOW), null);
    assert.equal(getElapsedSeconds(value, SERVER_NOW), null);
  }
  for (const value of [null, undefined, "invalid", 0, NaN, Infinity]) {
    assert.equal(createServerClock(value, 100), null);
  }
});

test("legacy and local deadlines still use local time when no server clock is available", (context) => {
  context.mock.method(Date, "now", () => SERVER_NOW);
  assert.equal(getRemainingSeconds(new Date(SERVER_NOW + 15_000).toISOString(), getClockTime(null, 100)), 15);
});
