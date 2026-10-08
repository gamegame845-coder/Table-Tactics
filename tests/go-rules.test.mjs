import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";
import {
  GO_BOARD_SIZE, GO_KOMI, applyGoMove, calculateGoScore, createGoBoard, createGoState,
  evaluateGoResult, getGoPositionKey, passGoTurn, updateGoScoring,
} from "../shared/go-rules.js";
import { chooseGoAiMove } from "../shared/go-ai.js";

test("standard Go has a separate 19x19 board and 7.5 komi", () => {
  const board = createGoBoard();
  assert.equal(board.length, GO_BOARD_SIZE);
  assert.ok(board.every((row) => row.length === 19 && row.every((stone) => stone === null)));
  const state = createGoState(board);
  assert.equal(state.komi, GO_KOMI);
  assert.equal(state.phase, "playing");
  assert.deepEqual(state.positionHistory, [getGoPositionKey(board)]);
  assert.equal(calculateGoScore(board).white, 7.5);
});

test("Go validates coordinates, occupancy, suicide and captures without mutating rejected state", () => {
  let board = createGoBoard();
  let state = createGoState(board);
  for (const [row, col] of [[-1, 0], [19, 0], [0, 19], [0.5, 1], [null, 1], [1, "1"]]) {
    assert.equal(applyGoMove(board, state, "black", row, col).ok, false);
  }
  const corner = applyGoMove(board, state, "black", 18, 18);
  assert.ok(corner.ok);
  assert.equal(corner.board[18][18], "black");
  assert.equal(board[18][18], null);
  assert.equal(applyGoMove(corner.board, corner.state, "white", 18, 18).ok, false);
  board = createGoBoard();
  board[0][1] = "white";
  board[1][0] = "white";
  state = createGoState(board);
  const before = structuredClone({ board, state });
  assert.equal(applyGoMove(board, state, "black", 0, 0).ok, false);
  assert.deepEqual({ board, state }, before);
  board[0][0] = "black";
  board[1][0] = null;
  state = createGoState(board);
  const capture = applyGoMove(board, state, "white", 1, 0);
  assert.ok(capture.ok);
  assert.equal(capture.captures, 1);
  assert.equal(capture.board[0][0], null);
  assert.equal(capture.state.captures.white, 1);
});

test("positional superko rejects repeats even after intervening passes", () => {
  const board = createGoBoard();
  for (const [row, col] of [[0, 1], [1, 0], [2, 1]]) board[row][col] = "black";
  for (const [row, col] of [[1, 1], [0, 2], [1, 3], [2, 2]]) board[row][col] = "white";
  const captured = applyGoMove(board, createGoState(board), "black", 1, 2);
  assert.ok(captured.ok);
  assert.equal(applyGoMove(captured.board, captured.state, "white", 1, 1).ok, false);
  const passed = passGoTurn(captured.board, captured.state, "white");
  assert.ok(passed.ok);
  assert.equal(applyGoMove(captured.board, passed.state, "white", 1, 1).ok, false);
  assert.equal(applyGoMove(captured.board, captured.state, "white", 5, 5).ok, true);
});

test("two passes open review, group changes invalidate confirmations, and score needs both players", () => {
  const board = createGoBoard();
  board[0][0] = board[0][1] = "black";
  board[18][18] = "white";
  let state = createGoState(board);
  state = passGoTurn(board, state, "black").state;
  assert.equal(state.phase, "playing");
  state = passGoTurn(board, state, "white").state;
  assert.equal(state.phase, "scoring");
  assert.equal(applyGoMove(board, state, "black", 9, 9).ok, false);
  assert.equal(passGoTurn(board, state, "black").ok, false);
  const revision = state.scoring.revision;
  const first = updateGoScoring(board, state, "black", "accept", revision);
  assert.ok(first.ok);
  assert.equal(first.complete, false);
  state = updateGoScoring(board, first.state, "white", "toggleDead", revision, 0, 0).state;
  assert.equal(state.scoring.deadStones.length, 2);
  assert.deepEqual(state.scoring.accepted, { black: false, white: false });
  assert.equal(updateGoScoring(board, state, "black", "accept", revision).ok, false);
  const secondRevision = state.scoring.revision;
  assert.equal(updateGoScoring(board, state, null, "accept", secondRevision).ok, false);
  assert.equal(updateGoScoring(board, state, "black", "toggleDead", secondRevision, null, 0).ok, false);
  assert.equal(updateGoScoring(board, state, "black", "toggleDead", secondRevision, 9, 9).ok, false);
  const one = updateGoScoring(board, state, "black", "accept", secondRevision);
  const both = updateGoScoring(board, one.state, "white", "accept", secondRevision);
  assert.equal(both.complete, true);
  assert.equal(evaluateGoResult(board, state.scoring.deadStones).winner, "white");
  assert.equal(board[0][0], "black", "review cannot mutate the actual board");
});

test("resuming Go preserves superko history and creates a fresh review revision on later passes", () => {
  const board = createGoBoard();
  let state = createGoState(board);
  state = passGoTurn(board, state, "black").state;
  state = passGoTurn(board, state, "white").state;
  const revision = state.scoring.revision;
  state = updateGoScoring(board, state, "white", "resume", revision).state;
  assert.equal(state.phase, "playing");
  assert.equal(state.resumeColor, "black");
  assert.equal(state.passCount, 0);
  assert.equal(state.scoring, null);
  assert.deepEqual(state.positionHistory, [getGoPositionKey(board)]);
  state = passGoTurn(board, state, "black").state;
  state = passGoTurn(board, state, "white").state;
  assert.ok(state.scoring.revision > revision);
  assert.equal(updateGoScoring(board, state, "black", "accept", revision).ok, false);
});

test("area scoring counts living stones and enclosed points, leaves shared regions neutral, and includes komi once", () => {
  const board = createGoBoard();
  board[0][1] = board[1][0] = "black";
  board[18][17] = board[17][18] = "white";
  const score = calculateGoScore(board);
  assert.equal(score.black, 3);
  assert.equal(score.white, 10.5);
  assert.equal(score.ownership[0][0], "black");
  assert.equal(score.ownership[18][18], "white");
  assert.equal(score.ownership[9][9], null);
  board[0][0] = "white";
  assert.equal(calculateGoScore(board, [{ row: 0, col: 0 }]).black, 3);
  assert.equal(calculateGoScore(board, [{ row: 0, col: 0 }]).white, 10.5);
});

test("all Go AI difficulties play legal moves and tactical replies within a bounded budget", () => {
  const board = createGoBoard();
  board[0][0] = "white";
  board[0][1] = "black";
  const state = createGoState(board);
  const before = structuredClone({ board, state });
  for (const difficulty of ["beginner", "normal", "hard"]) {
    const started = performance.now();
    const move = chooseGoAiMove(board, state, "black", difficulty, 2, () => 0);
    assert.ok(!("pass" in move));
    assert.equal(applyGoMove(board, state, "black", move.row, move.col).ok, true);
    assert.ok(performance.now() - started < 2000);
    assert.deepEqual({ board, state }, before);
    assert.deepEqual(move, { row: 1, col: 0 });
  }
  const full = Array.from({ length: 19 }, () => Array(19).fill("black"));
  assert.deepEqual(chooseGoAiMove(full, createGoState(full), "white", "hard", 361), { pass: true });
});
