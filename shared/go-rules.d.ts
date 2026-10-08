import GoBoard from "@sabaki/go-board";

export type GoColor = "black" | "white";
export type GoPoint = { row: number; col: number };
export type GoStone = GoColor | null;
export type GoScore = { black: number; white: number; komi: number; ownership: GoStone[][] };
export type GoState = {
  captures: Record<GoColor, number>;
  komi: number;
  passCount: number;
  phase: "playing" | "scoring";
  positionHistory: string[];
  scoringRevision: number;
  resumeColor: GoColor;
  scoring: {
    revision: number;
    deadStones: GoPoint[];
    accepted: Record<GoColor, boolean>;
    score: GoScore;
  } | null;
};
export const GO_BOARD_SIZE: 19;
export const GO_KOMI: 7.5;
export function createGoBoard(): GoStone[][];
export function getGoPositionKey(board: GoStone[][]): string;
export function toGoEngineBoard(board: GoStone[][]): GoBoard;
export function createGoState(board?: GoStone[][]): GoState;
export function applyGoMove(board: GoStone[][], state: GoState, color: GoColor, row: number, col: number):
  | { ok: true; board: GoStone[][]; captures: number; state: GoState }
  | { ok: false; message: string };
export function passGoTurn(board: GoStone[][], state: GoState, color: GoColor):
  | { ok: true; state: GoState }
  | { ok: false; message: string };
export function updateGoScoring(board: GoStone[][], state: GoState, color: GoColor,
  action: "toggleDead" | "accept" | "resume", revision: number, row?: number, col?: number):
  | { ok: true; state: GoState; complete?: boolean }
  | { ok: false; message: string };
export function calculateGoScore(board: GoStone[][], deadStones?: GoPoint[]): GoScore;
export function evaluateGoResult(board: GoStone[][], deadStones?: GoPoint[]): {
  winner: GoColor; title: string; detail: string; badukScore: GoScore;
};
