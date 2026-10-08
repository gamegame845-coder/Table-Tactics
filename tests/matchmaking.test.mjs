import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";
import WebSocket from "ws";
import * as ranks from "../server/rank-system.js";

// Load the actual server's pure policy functions without starting a server or duplicating policy.
const source = ts.createSourceFile("server/index.js", await readFile(new URL("../server/index.js", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
const functions = new Map(source.statements.filter(ts.isFunctionDeclaration).map((node) => [node.name.text, node]));
const roots = ["evaluateRankedMatch", "findRankedOpponentIndex", "getPlacementMatchRange", "getNextRankRecord", "getPlacementOpponentScore"];
const entries = new Map();
const sessions = new Map();
const blocks = new Set();
const now = 1_800_000_000_000;
const bindings = {
  ...ranks, WebSocket, Date: class extends Date { static now() { return now; } },
  getLeaderboardEntryBase: (_category, id) => entries.get(id),
  store: { getUserBySessionHash: (hash) => sessions.get(hash), hasBlockBetween: (a, b) => blocks.has([a, b].sort().join(":")) },
};
const selected = new Set();
function include(name) {
  if (selected.has(name) || Object.hasOwn(bindings, name) || !functions.has(name)) return;
  selected.add(name);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) include(node.expression.text);
    ts.forEachChild(node, visit);
  }
  visit(functions.get(name));
}
roots.forEach(include);
const constants = source.statements.filter(ts.isVariableStatement).flatMap((statement) => statement.declarationList.declarations)
  .filter((node) => ts.isIdentifier(node.name) && !Object.hasOwn(bindings, node.name.text) && node.initializer
    && (ts.isNumericLiteral(node.initializer) || ts.isStringLiteral(node.initializer) || ts.isPrefixUnaryExpression(node.initializer)))
  .map((node) => `const ${node.getText(source)};`).join("\n");
const policy = new Function(...Object.keys(bindings), `${constants}\n${[...selected].map((name) => functions.get(name).getText(source)).join("\n")}\nreturn {${roots.join(",")}};`)(...Object.values(bindings));

function placed(lp, winStreak = 0) {
  return { lp, rank: 1, winStreak, tier: ranks.getTier(lp, 1), placement: { complete: true } };
}
function placement(wins = 0, previousLp = 0) {
  return { lp: 0, winStreak: wins, tier: ranks.UNRANKED_TIER,
    placement: { complete: false, games: wins, wins, draws: 0, losses: 0, previousLp, baseLp: Math.min(499, Math.round(previousLp * 0.55)) } };
}
function pair(aEntry, bEntry, wait = 0) {
  entries.set("a", aEntry); entries.set("b", bEntry);
  return [{ id: "a", queueJoinedAt: now - wait }, { id: "b", queueJoinedAt: now }];
}

test("ranked fairness is symmetric and widens only within tier and rating caps", () => {
  const cases = [
    [placed(0), placed(200), true], [placed(99), placed(300), false],
    [placed(99, 5), placed(300), true], [placed(99, 4), placed(300), false],
    [placed(99), placed(300, 5), false], [placed(200), placed(400), true],
    [placed(300), placed(500), true], [placed(500), placed(700), true],
    [placed(0, 5), placed(400), false], [placed(0), placed(900), false],
    [placement(), placed(0), true], [placement(), placed(100), false],
    [placement(3), placed(200), true], [placement(3), placed(500), false],
    [placement(0, 500), placed(300), true], [placement(0, 500), placed(200), false],
    [placement(0, 700), placed(500), true], [placement(0, 700), placed(400), false],
    [placement(0, 900), placed(700), true], [placement(0, 900), placed(500), false],
  ];
  for (const category of ["gomoku", "chess", "baduk", "go"]) {
    for (const [left, right, expected] of cases) {
      const [a, b] = pair(left, right);
      assert.equal(policy.evaluateRankedMatch(a, b, category).allowed, expected, `${category}: ${left.lp}/${right.lp}`);
      for (const wait of [0, 30_000, 90_000, 600_000]) {
        a.queueJoinedAt = now - wait;
        assert.deepEqual(policy.evaluateRankedMatch(a, b, category), policy.evaluateRankedMatch(b, a, category));
      }
    }
    const [a, b] = pair(placed(49), placed(299), 30_000);
    assert.equal(policy.evaluateRankedMatch(a, b, category).allowed, true);
    entries.set("b", placed(500));
    a.queueJoinedAt = now - 600_000;
    assert.equal(policy.evaluateRankedMatch(a, b, category).allowed, false);
  }
});

test("best candidate selection excludes blocked, expired, busy and same-account clients", () => {
  entries.clear(); sessions.clear(); blocks.clear();
  function client(id, lp = 200, wait = 0) {
    const user = { id };
    sessions.set(id, user); entries.set(id, placed(lp));
    return { id, user, sessionHash: id, queueKey: "go:ranked", queueJoinedAt: now - wait, ws: { readyState: WebSocket.OPEN } };
  }
  const a = client("self");
  const old = client("old", 200, 5000);
  const near = client("near", 201);
  const blocked = client("blocked", 200);
  blocks.add([a.id, blocked.id].sort().join(":"));
  const expired = client("expired"); sessions.delete(expired.id);
  const busy = { ...client("busy"), roomId: "active-room" };
  const spectator = { ...client("spectator"), spectatingRoomId: "watched-room" };
  const nickname = { ...client("nickname"), user: { id: "nickname", needsNicknameSetup: true } };
  const wrongCategory = { ...client("wrong"), queueKey: "chess:ranked" };
  const closed = { ...client("closed"), ws: { readyState: WebSocket.CLOSED } };
  const queue = [blocked, expired, busy, spectator, nickname, wrongCategory, closed, { ...a }, near, old];
  assert.equal(policy.findRankedOpponentIndex(a, queue, "go", "go:ranked"), 9);
  assert.equal(policy.findRankedOpponentIndex(a, queue.slice(0, 8), "go", "go:ranked"), -1);
});

test("placement stays unranked for five games and all six-game outcomes respect the placement ceiling", () => {
  for (const category of ["gomoku", "chess", "baduk", "go"]) {
    for (let wins = 0; wins <= 6; wins += 1) {
      let record = { id: "placement", name: "Placement", lp: 0, wins: 0, draws: 0, losses: 0,
        placementGames: 0, placementWins: 0, placementDraws: 0, placementLosses: 0, placementComplete: false,
        placementBaseLp: 0, placementPreviousLp: 0 };
      for (let game = 0; game < 6; game += 1) {
        record = policy.getNextRankRecord(record, { category, outcome: game < wins ? "win" : "loss",
          moveCount: 30, endReason: "normal", opponentScore: 48 });
        assert.equal(record.placementGames, game + 1);
        assert.equal(record.placementComplete, game === 5);
        assert.ok(record.lp >= 0 && record.lp <= ranks.PLACEMENT_MAX_LP);
        assert.ok(record.placementOpponentScore <= 120);
      }
      assert.equal(record.wins, wins);
      assert.equal(record.losses, 6 - wins);
    }
  }
});
