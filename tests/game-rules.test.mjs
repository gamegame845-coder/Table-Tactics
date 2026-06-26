import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";

import {
  BADUK_KOMI,
  BOARD_SIZE,
  applyBadukMove,
  calculateBadukScore,
  createBadukState,
  createEmptyBoard,
  evaluateChessResult,
  evaluateGomokuResult,
  getForbiddenReason,
} from "../server/game-rules.js";

test("empty boards are created with stable dimensions", () => {
  const board = createEmptyBoard(BOARD_SIZE);
  assert.equal(board.length, 15);
  assert.equal(board[0].length, 15);
  assert.equal(board[7][7], null);
});

test("renju scoring keeps black exact-five and white five-or-more behavior", () => {
  const blackBoard = createEmptyBoard(BOARD_SIZE);
  for (let col = 3; col <= 7; col += 1) {
    blackBoard[7][col] = "black";
  }
  assert.equal(evaluateGomokuResult(blackBoard, 7, 7, "black")?.winner, "black");

  blackBoard[7][8] = "black";
  assert.equal(evaluateGomokuResult(blackBoard, 7, 8, "black"), null);

  const whiteBoard = createEmptyBoard(BOARD_SIZE);
  for (let col = 3; col <= 8; col += 1) {
    whiteBoard[7][col] = "white";
  }
  assert.equal(evaluateGomokuResult(whiteBoard, 7, 8, "white")?.winner, "white");
});

test("renju forbidden move catches black overline before placement", () => {
  const board = createEmptyBoard(BOARD_SIZE);
  for (let col = 3; col <= 7; col += 1) {
    board[7][col] = "black";
  }

  assert.equal(typeof getForbiddenReason(board, 7, 8), "string");
});

test("mini baduk move captures a surrounded group and tracks komi", () => {
  const board = createEmptyBoard(5);
  board[1][1] = "white";
  board[0][1] = "black";
  board[1][0] = "black";
  board[1][2] = "black";
  const room = { board, baduk: createBadukState() };

  const result = applyBadukMove(room, "black", 2, 1);

  assert.equal(result.ok, true);
  assert.equal(result.captures, 1);
  assert.equal(room.board[1][1], null);
  assert.equal(room.baduk.captures.black, 1);
  assert.equal(calculateBadukScore(createEmptyBoard(5)).komi, BADUK_KOMI);
});

test("chess result detects checkmate winner", () => {
  const game = new Chess();
  game.move("f3");
  game.move("e5");
  game.move("g4");
  game.move("Qh4#");

  assert.equal(evaluateChessResult(game)?.winner, "black");
});
