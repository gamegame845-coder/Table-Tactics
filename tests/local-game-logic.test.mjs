import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import { Chess } from "chess.js";
import { applyBadukMove, createBadukState, createEmptyBoard, getForbiddenReason } from "../server/game-rules.js";

const require = createRequire(import.meta.url);
const constants = await loadTypeScript("../src/game-constants.ts");
const local = await loadTypeScript("../src/local-game-logic.ts", (id) => id === "./game-constants" ? constants : require(id));

async function loadTypeScript(relativePath, resolve = require) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, resolve);
  return module.exports;
}

test("online and AI renju rules agree on forbidden and fake-double-three positions", () => {
  const patterns = [
    [[7, 1], [7, 3], [7, 5], [7, 7]],
    [[7, 6], [7, 8], [6, 7], [8, 7]],
    [[7, 6], [7, 8], [6, 7], [8, 7], [4, 5], [5, 5], [6, 5], [4, 9], [5, 9], [6, 9]],
    [[7, 3], [7, 6], [7, 8], [7, 11], [6, 7], [8, 7]],
  ];
  for (const stones of patterns) {
    const board = createEmptyBoard(15);
    for (const [row, col] of stones) board[row][col] = "black";
    const before = structuredClone(board);
    for (let row = 3; row <= 10; row += 1) {
      for (let col = 3; col <= 10; col += 1) {
        if (board[row][col]) continue;
        assert.equal(Boolean(local.getForbiddenReason(board, row, col)), Boolean(getForbiddenReason(board, row, col)));
      }
    }
    assert.deepEqual(board, before);
  }
});

test("AI difficulty levels produce legal moves without mutating a tactical renju board", () => {
  const board = createEmptyBoard(15);
  for (const [row, col] of [[7, 6], [7, 8], [6, 7], [8, 7], [6, 6], [8, 8]]) board[row][col] = "black";
  for (const [row, col] of [[5, 7], [9, 7], [7, 5], [7, 9]]) board[row][col] = "white";
  const before = structuredClone(board);
  for (const difficulty of ["beginner", "normal", "hard"]) {
    const move = local.chooseGomokuAiMove(board, "black", difficulty);
    assert.ok(move);
    assert.equal(board[move.row][move.col], null);
    assert.equal(getForbiddenReason(board, move.row, move.col), null);
    assert.deepEqual(board, before);
  }
});

test("every AI difficulty sustains legal alternating games without corrupting its input", () => {
  for (const difficulty of ["beginner", "normal", "hard"]) {
    const chess = new Chess();
    let gomoku = createEmptyBoard(15);
    let baduk = createEmptyBoard(9);
    let badukState = local.createLocalBadukState();
    for (let ply = 0; ply < 16; ply += 1) {
      const color = ply % 2 ? "white" : "black";
      if (!chess.isGameOver()) {
        const fen = chess.fen();
        const history = chess.history();
        const move = local.chooseChessAiMove(chess, chess.turn(), difficulty);
        assert.ok(move);
        assert.equal(chess.fen(), fen);
        assert.deepEqual(chess.history(), history);
        assert.ok(chess.move(move));
      }
      const beforeGomoku = structuredClone(gomoku);
      const stone = local.chooseGomokuAiMove(gomoku, color, difficulty);
      assert.ok(stone);
      assert.equal(gomoku[stone.row][stone.col], null);
      if (color === "black") assert.equal(getForbiddenReason(gomoku, stone.row, stone.col), null);
      assert.deepEqual(gomoku, beforeGomoku);
      gomoku[stone.row][stone.col] = color;
      if (local.evaluateGomokuResult(gomoku, stone.row, stone.col, color)) gomoku = createEmptyBoard(15);
      const beforeBaduk = structuredClone({ baduk, badukState });
      const point = local.chooseBadukAiMove(baduk, badukState, color, difficulty);
      assert.deepEqual({ baduk, badukState }, beforeBaduk);
      if (point) {
        const moved = local.applyBadukMoveToBoard(baduk, badukState, color, point.row, point.col);
        assert.equal(moved.ok, true);
        baduk = moved.board;
        badukState = { ...badukState, previousBoardKey: moved.previousBoardKey, passCount: 0 };
      }
    }
  }
});

test("online and AI mini baduk agree on capture and ko rejection", () => {
  const board = createEmptyBoard(9);
  for (const [row, col] of [[0, 1], [1, 0], [2, 1]]) board[row][col] = "black";
  for (const [row, col] of [[1, 1], [0, 2], [1, 3], [2, 2]]) board[row][col] = "white";
  const room = { board: structuredClone(board), baduk: createBadukState() };
  const capture = local.applyBadukMoveToBoard(board, local.createLocalBadukState(), "black", 1, 2);
  assert.equal(capture.ok, true);
  assert.equal(applyBadukMove(room, "black", 1, 2).ok, true);
  assert.deepEqual(capture.board, room.board);
  assert.equal(capture.captures, 1);
  const state = { ...local.createLocalBadukState(), previousBoardKey: capture.previousBoardKey };
  assert.equal(local.applyBadukMoveToBoard(capture.board, state, "white", 1, 1).ok, false);
  assert.equal(applyBadukMove(room, "white", 1, 1).ok, false);
  state.previousBoardKey = null;
  room.baduk.previousBoardKey = null;
  assert.equal(local.applyBadukMoveToBoard(capture.board, state, "white", 1, 1).ok, true);
  assert.equal(applyBadukMove(room, "white", 1, 1).ok, true);
});
