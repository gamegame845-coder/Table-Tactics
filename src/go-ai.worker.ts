import { chooseGoAiMove } from "../shared/go-ai.js";
import type { GoColor, GoState, GoStone } from "../shared/go-rules.js";
import type { AiDifficultyId } from "./app-types";

self.onmessage = (event: MessageEvent<{
  board: GoStone[][]; state: GoState; color: GoColor; difficulty: AiDifficultyId; moveCount: number;
}>) => {
  const { board, state, color, difficulty, moveCount } = event.data;
  self.postMessage(chooseGoAiMove(board, state, color, difficulty, moveCount));
};
