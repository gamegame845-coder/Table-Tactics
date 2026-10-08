import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/time-format.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { formatRoomElapsed } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("match duration keeps Korean defaults and uses English units in the English interface", () => {
  assert.equal(formatRoomElapsed(125.9), "2분 5초");
  assert.equal(formatRoomElapsed(125.9, "ko"), "2분 5초");
  assert.equal(formatRoomElapsed(125.9, "en"), "2m 5s");
  assert.equal(formatRoomElapsed(-1, "en"), "0m 0s");
});
