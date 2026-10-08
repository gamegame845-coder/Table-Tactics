import type { GoColor, GoPoint, GoState, GoStone } from "./go-rules.js";
export function chooseGoAiMove(board: GoStone[][], state: GoState, color: GoColor,
  difficulty: "beginner" | "normal" | "hard", moveCount: number, random?: () => number): GoPoint | { pass: true };
