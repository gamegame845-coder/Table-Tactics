import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";

test("Postgres store transactions commit and roll back on one connection", async (context) => {
  try {
    const probe = await promisify(execFile)(process.execPath, ["--experimental-test-module-mocks", "-e", "process.stdout.write(typeof require('node:test').mock.module)"]);
    if (probe.stdout !== "function") return context.skip("Node test module mocks are unavailable");
  } catch (error) {
    if (/bad option: --experimental-test-module-mocks/.test(error.stderr ?? "")) return context.skip("Node test module mocks are unavailable");
    throw error;
  }
  const result = await promisify(execFile)(process.execPath, [
    "--experimental-test-module-mocks",
    fileURLToPath(new URL("./fixtures/postgres-store.mjs", import.meta.url)),
  ], { timeout: 20_000 });
  assert.match(result.stdout, /postgres transaction fixture passed/);
});
