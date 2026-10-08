import type { Color, PieceSymbol } from "chess.js";

export const GAME_CATEGORIES = ["gomoku", "chess", "baduk", "go"] as const;
export const BOARD_SIZE = 15;
export const BADUK_BOARD_SIZE = 9;
export const BADUK_KOMI = 5.5;
export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const;

export const ORTHOGONAL_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export const CHESS_GLYPHS: Record<Color, Record<PieceSymbol, string>> = {
  w: {
    p: "\u2659",
    n: "\u2658",
    b: "\u2657",
    r: "\u2656",
    q: "\u2655",
    k: "\u2654",
  },
  b: {
    p: "\u265f",
    n: "\u265e",
    b: "\u265d",
    r: "\u265c",
    q: "\u265b",
    k: "\u265a",
  },
};

export const CHESS_PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};
