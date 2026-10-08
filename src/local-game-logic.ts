import { Chess, type Color, type Move, type Square } from "chess.js";
import {
  BADUK_BOARD_SIZE,
  BADUK_KOMI,
  BOARD_SIZE,
  CHESS_GLYPHS,
  CHESS_PIECE_VALUES,
  DIRECTIONS,
  FILES,
  ORTHOGONAL_DIRECTIONS,
} from "./game-constants";
import type {
  AiDifficultyId,
  BadukRoomState,
  BoardPoint,
  ChessHistoryMove,
  GomokuMove,
  GomokuThreatSummary,
  MatchResult,
  PlayerColor,
  ScoredChessMove,
  ScoredPoint,
  Stone,
} from "./app-types";

export function createEmptyGomokuBoard(): Stone[][] {
  return Array.from({ length: BOARD_SIZE }, () => Array<Stone>(BOARD_SIZE).fill(null));
}

export function createEmptyBadukBoard(): Stone[][] {
  return Array.from({ length: BADUK_BOARD_SIZE }, () => Array<Stone>(BADUK_BOARD_SIZE).fill(null));
}

export function cloneGomokuBoard(board: Stone[][]): Stone[][] {
  return board.map((row) => [...row]);
}

function isInside(row: number, col: number) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

export function isStarPoint(row: number, col: number) {
  const points = [3, 7, 11];
  return points.includes(row) && points.includes(col);
}

export function isBadukStarPoint(row: number, col: number) {
  const points = [2, 4, 6];
  return points.includes(row) && points.includes(col);
}

export function formatBoardMovePoint(move: GomokuMove) {
  if (move.pass || move.row == null || move.col == null) {
    return "패스";
  }
  return `${String.fromCharCode(65 + move.col)}${move.row + 1}`;
}

function countDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
  color: PlayerColor,
) {
  let count = 0;
  let nextRow = row + dr;
  let nextCol = col + dc;
  while (isInside(nextRow, nextCol) && board[nextRow][nextCol] === color) {
    count += 1;
    nextRow += dr;
    nextCol += dc;
  }
  return count;
}

function lineLength(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
  color: PlayerColor,
) {
  return (
    1 +
    countDirection(board, row, col, dr, dc, color) +
    countDirection(board, row, col, -dr, -dc, color)
  );
}

function hasExactFive(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) === 5);
}

function hasOverline(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) > 5);
}

export function evaluateGomokuResult(
  board: Stone[][],
  row: number,
  col: number,
  color: PlayerColor,
): MatchResult | null {
  const won = color === "black" ? hasExactFive(board, row, col, color) : hasFiveOrMore(board, row, col, color);

  if (won) {
    return {
      winner: color,
      title: `${formatPlayer(color)} 승리`,
      detail: color === "black" ? "정확한 5목을 완성했습니다." : "5목 이상을 완성했습니다.",
    };
  }

  if (board.every((boardRow) => boardRow.every(Boolean))) {
    return {
      winner: "draw",
      title: "무승부",
      detail: "보드가 모두 채워졌습니다.",
    };
  }

  return null;
}

function hasFiveOrMore(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) >= 5);
}

export function getForbiddenReason(board: Stone[][], row: number, col: number): string | null {
  if (board[row][col]) {
    return null;
  }

  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = "black";

  if (hasExactFive(nextBoard, row, col, "black")) {
    return null;
  }

  if (hasOverline(nextBoard, row, col, "black")) {
    return "흑 장목 금수: 6목 이상은 둘 수 없습니다.";
  }

  if (countFourThreats(nextBoard, row, col) >= 2) {
    return "흑 4-4 금수: 두 개 이상의 4를 동시에 만들 수 없습니다.";
  }

  if (countOpenThrees(nextBoard, row, col) >= 2) {
    return "흑 3-3 금수: 두 개 이상의 열린 3을 동시에 만들 수 없습니다.";
  }

  return null;
}

function countFourThreats(board: Stone[][], row: number, col: number) {
  return DIRECTIONS.reduce((total, [dr, dc]) => total + countFourThreatsInDirection(board, row, col, dr, dc), 0);
}

function hasFourThreatInDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
) {
  return countFourThreatsInDirection(board, row, col, dr, dc) > 0;
}

function countFourThreatsInDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
) {
  const fours = new Set<string>();
  for (let offset = -4; offset <= 4; offset += 1) {
    const testRow = row + dr * offset;
    const testCol = col + dc * offset;
    if (!isInside(testRow, testCol) || board[testRow][testCol]) {
      continue;
    }

    const testBoard = cloneGomokuBoard(board);
    testBoard[testRow][testCol] = "black";
    if (
      lineLength(testBoard, testRow, testCol, dr, dc, "black") === 5 &&
      isInSameRun(testBoard, row, col, testRow, testCol, dr, dc)
    ) {
      const back = countDirection(testBoard, testRow, testCol, -dr, -dc, "black");
      const stones: string[] = [];
      for (let index = 0; index < 5; index += 1) {
        const stoneRow = testRow + dr * (index - back);
        const stoneCol = testCol + dc * (index - back);
        if (stoneRow !== testRow || stoneCol !== testCol) {
          stones.push(`${stoneRow}:${stoneCol}`);
        }
      }
      // Both winning ends of a straight four refer to the same four stones.
      fours.add(stones.join("|"));
    }
  }
  return fours.size;
}

function countOpenThrees(board: Stone[][], row: number, col: number) {
  return DIRECTIONS.filter(([dr, dc]) => hasOpenThreeInDirection(board, row, col, dr, dc)).length;
}

function hasOpenThreeInDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
) {
  for (let offset = -4; offset <= 4; offset += 1) {
    const testRow = row + dr * offset;
    const testCol = col + dc * offset;
    if (!isInside(testRow, testCol) || board[testRow][testCol]) {
      continue;
    }

    const testBoard = cloneGomokuBoard(board);
    testBoard[testRow][testCol] = "black";
    if (
      createsStraightOpenFour(testBoard, row, col, testRow, testCol, dr, dc) &&
      !hasExactFive(testBoard, testRow, testCol, "black") &&
      getForbiddenReason(board, testRow, testCol) === null
    ) {
      return true;
    }
  }
  return false;
}

function createsStraightOpenFour(
  board: Stone[][],
  originRow: number,
  originCol: number,
  testRow: number,
  testCol: number,
  dr: number,
  dc: number,
) {
  const startBack = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const runStartRow = testRow - dr * startBack;
  const runStartCol = testCol - dc * startBack;
  const runLength = lineLength(board, testRow, testCol, dr, dc, "black");

  if (runLength !== 4) {
    return false;
  }

  const runEndRow = runStartRow + dr * (runLength - 1);
  const runEndCol = runStartCol + dc * (runLength - 1);
  const beforeRow = runStartRow - dr;
  const beforeCol = runStartCol - dc;
  const afterRow = runEndRow + dr;
  const afterCol = runEndCol + dc;

  const beforeOpen = isInside(beforeRow, beforeCol) && board[beforeRow][beforeCol] === null;
  const afterOpen = isInside(afterRow, afterCol) && board[afterRow][afterCol] === null;

  return (
    beforeOpen &&
    afterOpen &&
    lineLength(board, beforeRow, beforeCol, dr, dc, "black") === 5 &&
    lineLength(board, afterRow, afterCol, dr, dc, "black") === 5 &&
    isPointOnSegment(originRow, originCol, runStartRow, runStartCol, runEndRow, runEndCol, dr, dc)
  );
}

function isInSameRun(
  board: Stone[][],
  originRow: number,
  originCol: number,
  testRow: number,
  testCol: number,
  dr: number,
  dc: number,
) {
  const back = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const startRow = testRow - dr * back;
  const startCol = testCol - dc * back;
  const length = lineLength(board, testRow, testCol, dr, dc, "black");
  const endRow = startRow + dr * (length - 1);
  const endCol = startCol + dc * (length - 1);
  return isPointOnSegment(originRow, originCol, startRow, startCol, endRow, endCol, dr, dc);
}

function isPointOnSegment(
  row: number,
  col: number,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  dr: number,
  dc: number,
) {
  for (let cursorRow = startRow, cursorCol = startCol; ; cursorRow += dr, cursorCol += dc) {
    if (cursorRow === row && cursorCol === col) {
      return true;
    }
    if (cursorRow === endRow && cursorCol === endCol) {
      return false;
    }
  }
}

export function getAiDifficultyLabel(difficulty: AiDifficultyId) {
  if (difficulty === "beginner") {
    return "입문 난이도";
  }
  if (difficulty === "hard") {
    return "어려움 난이도";
  }
  return "보통 난이도";
}

export function getAiMoveDelay(difficulty: AiDifficultyId) {
  if (difficulty === "beginner") {
    return 420;
  }
  if (difficulty === "hard") {
    return 820;
  }
  return 620;
}

export function getOppositeColor(color: PlayerColor): PlayerColor {
  return color === "black" ? "white" : "black";
}

export function chooseGomokuAiMove(board: Stone[][], color: PlayerColor, difficulty: AiDifficultyId): BoardPoint | null {
  const candidates = getGomokuCandidateMoves(board, color, difficulty);
  if (!candidates.length) {
    return null;
  }
  const opponent = getOppositeColor(color);
  const forcedMove = chooseGomokuForcedMove(board, candidates, color, opponent, difficulty);
  if (forcedMove) {
    return forcedMove;
  }
  const scored = candidates.map((point) => ({
    ...point,
    score: scoreGomokuMove(board, point.row, point.col, color, opponent, difficulty) + Math.random() * 0.25,
  }));
  return pickScoredPoint(scored, difficulty);
}

function getGomokuCandidateMoves(board: Stone[][], color: PlayerColor, difficulty: AiDifficultyId) {
  const occupied: BoardPoint[] = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row][col]) {
        occupied.push({ row, col });
      }
    }
  }

  if (!occupied.length) {
    return [{ row: Math.floor(BOARD_SIZE / 2), col: Math.floor(BOARD_SIZE / 2) }];
  }

  const radius = difficulty === "hard" ? 3 : 2;
  const seen = new Set<string>();
  const candidates: BoardPoint[] = [];
  for (const stone of occupied) {
    for (let row = stone.row - radius; row <= stone.row + radius; row += 1) {
      for (let col = stone.col - radius; col <= stone.col + radius; col += 1) {
        const key = `${row}:${col}`;
        if (seen.has(key) || !isInside(row, col) || !isLegalGomokuMove(board, row, col, color)) {
          continue;
        }
        seen.add(key);
        candidates.push({ row, col });
      }
    }
  }
  return candidates;
}

function isLegalGomokuMove(board: Stone[][], row: number, col: number, color: PlayerColor) {
  if (!isInside(row, col) || board[row][col]) {
    return false;
  }
  return color !== "black" || !getForbiddenReason(board, row, col);
}

function scoreGomokuMove(
  board: Stone[][],
  row: number,
  col: number,
  color: PlayerColor,
  opponent: PlayerColor,
  difficulty: AiDifficultyId = "normal",
) {
  const ownBoard = cloneGomokuBoard(board);
  ownBoard[row][col] = color;
  const ownResult = evaluateGomokuResult(ownBoard, row, col, color);
  if (ownResult?.winner === color) {
    return 1_000_000;
  }

  const ownThreat = getGomokuThreatSummary(ownBoard, row, col, color);
  let score =
    getGomokuPotentialScore(ownBoard, row, col, color) * 1.2 +
    scoreGomokuThreatSummary(ownThreat, "attack", difficulty);
  if (isLegalGomokuMove(board, row, col, opponent)) {
    const opponentBoard = cloneGomokuBoard(board);
    opponentBoard[row][col] = opponent;
    const opponentResult = evaluateGomokuResult(opponentBoard, row, col, opponent);
    if (opponentResult?.winner === opponent) {
      score += 920_000;
    }
    const opponentThreat = getGomokuThreatSummary(opponentBoard, row, col, opponent);
    score +=
      getGomokuPotentialScore(opponentBoard, row, col, opponent) * 1.05 +
      scoreGomokuThreatSummary(opponentThreat, "defense", difficulty);
  }

  const center = (BOARD_SIZE - 1) / 2;
  const distanceFromCenter = Math.abs(row - center) + Math.abs(col - center);
  score += Math.max(0, 30 - distanceFromCenter * 2);
  return score;
}

function chooseGomokuForcedMove(
  board: Stone[][],
  candidates: BoardPoint[],
  color: PlayerColor,
  opponent: PlayerColor,
  difficulty: AiDifficultyId,
) {
  const tactical = candidates
    .map((point) => ({
      ...point,
      attack: evaluateGomokuTacticalMove(board, point.row, point.col, color),
      defense: isLegalGomokuMove(board, point.row, point.col, opponent)
        ? evaluateGomokuTacticalMove(board, point.row, point.col, opponent)
        : 0,
    }))
    .sort((a, b) => Math.max(b.attack, b.defense) - Math.max(a.attack, a.defense));

  const winningMove = tactical.find((point) => point.attack >= 1_000_000);
  if (winningMove) {
    return winningMove;
  }

  const blockLoss = tactical.find((point) => point.defense >= 1_000_000);
  if (blockLoss) {
    return blockLoss;
  }

  const ownOpenFour = tactical.find((point) => point.attack >= 620_000);
  if (ownOpenFour) {
    return ownOpenFour;
  }

  const blockOpenFour = tactical.find((point) => point.defense >= 600_000);
  if (blockOpenFour) {
    return blockOpenFour;
  }

  if (difficulty !== "beginner") {
    const strongAttack = tactical.find((point) => point.attack >= 145_000);
    const strongDefense = tactical.find((point) => point.defense >= 135_000);
    return strongAttack ?? strongDefense ?? null;
  }

  return null;
}

function evaluateGomokuTacticalMove(board: Stone[][], row: number, col: number, color: PlayerColor) {
  if (!isLegalGomokuMove(board, row, col, color)) {
    return Number.NEGATIVE_INFINITY;
  }
  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = color;
  const result = evaluateGomokuResult(nextBoard, row, col, color);
  if (result?.winner === color) {
    return 1_000_000;
  }
  const threat = getGomokuThreatSummary(nextBoard, row, col, color);
  if (threat.openFour > 0) {
    return 640_000;
  }
  if (threat.four > 0) {
    return 320_000;
  }
  if (threat.openThree >= 2) {
    return 180_000;
  }
  if (threat.openThree > 0) {
    return 120_000;
  }
  if (threat.three >= 2) {
    return 70_000;
  }
  return 0;
}

function getGomokuThreatSummary(board: Stone[][], row: number, col: number, color: PlayerColor): GomokuThreatSummary {
  return DIRECTIONS.reduce<GomokuThreatSummary>(
    (summary, [dr, dc]) => {
      const forward = countDirection(board, row, col, dr, dc, color);
      const backward = countDirection(board, row, col, -dr, -dc, color);
      const length = 1 + forward + backward;
      const forwardRow = row + dr * forward + dr;
      const forwardCol = col + dc * forward + dc;
      const backwardRow = row - dr * backward - dr;
      const backwardCol = col - dc * backward - dc;
      const openEnds =
        Number(isInside(forwardRow, forwardCol) && board[forwardRow][forwardCol] === null) +
        Number(isInside(backwardRow, backwardCol) && board[backwardRow][backwardCol] === null);

      summary.maxLength = Math.max(summary.maxLength, length);
      if (length >= 4 && openEnds === 2) {
        summary.openFour += 1;
      }
      if (length >= 4 && openEnds >= 1) {
        summary.four += 1;
      }
      if (length === 3 && openEnds === 2) {
        summary.openThree += 1;
      }
      if (length === 3 && openEnds >= 1) {
        summary.three += 1;
      }
      return summary;
    },
    { maxLength: 0, openFour: 0, four: 0, openThree: 0, three: 0 },
  );
}

function scoreGomokuThreatSummary(
  threat: GomokuThreatSummary,
  intent: "attack" | "defense",
  difficulty: AiDifficultyId,
) {
  const defenseMultiplier = intent === "defense" ? 1.08 : 1;
  const difficultyMultiplier = difficulty === "hard" ? 1.22 : difficulty === "normal" ? 1.12 : 0.96;
  return (
    threat.openFour * 610_000 +
    threat.four * 255_000 +
    threat.openThree * 88_000 +
    threat.three * 24_000 +
    threat.maxLength ** 3 * 18
  ) * defenseMultiplier * difficultyMultiplier;
}

function getGomokuPotentialScore(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.reduce((score, [dr, dc]) => {
    const length = lineLength(board, row, col, dr, dc, color);
    const forwardRow = row + dr * countDirection(board, row, col, dr, dc, color) + dr;
    const forwardCol = col + dc * countDirection(board, row, col, dr, dc, color) + dc;
    const backwardRow = row - dr * countDirection(board, row, col, -dr, -dc, color) - dr;
    const backwardCol = col - dc * countDirection(board, row, col, -dr, -dc, color) - dc;
    const openEnds =
      Number(isInside(forwardRow, forwardCol) && board[forwardRow][forwardCol] === null) +
      Number(isInside(backwardRow, backwardCol) && board[backwardRow][backwardCol] === null);
    return score + length ** 4 * (openEnds + 1) * 7;
  }, 0);
}

function pickScoredPoint(points: ScoredPoint[], difficulty: AiDifficultyId): BoardPoint {
  const sorted = [...points].sort((a, b) => b.score - a.score);
  const windowSize =
    difficulty === "hard"
      ? Math.min(2, sorted.length)
      : difficulty === "normal"
        ? Math.min(3, sorted.length)
        : Math.min(Math.max(4, Math.ceil(sorted.length * 0.18)), sorted.length);
  const pool = sorted.slice(0, Math.max(1, windowSize));
  return pool[Math.floor(Math.random() * pool.length)];
}

export function chooseChessAiMove(game: Chess, aiColor: Color, difficulty: AiDifficultyId): ScoredChessMove | null {
  const legalMoves = game.moves({ verbose: true }) as Move[];
  if (!legalMoves.length) {
    return null;
  }

  const scored = legalMoves.flatMap((move) => {
    const nextGame = cloneChessGame(game);
    const promotion = move.isPromotion() ? "q" : move.promotion;
    try {
      const appliedMove = nextGame.move({ from: move.from, to: move.to, promotion });
      if (!appliedMove) {
        return [];
      }
      return [
        {
          from: move.from,
          to: move.to,
          promotion,
          score: scoreChessMove(nextGame, appliedMove, aiColor) + Math.random() * 0.5,
        },
      ];
    } catch {
      return [];
    }
  });

  if (!scored.length) {
    return null;
  }

  const sorted = scored.sort((a, b) => b.score - a.score);
  const windowSize =
    difficulty === "hard"
      ? Math.min(2, sorted.length)
      : difficulty === "normal"
        ? Math.min(4, sorted.length)
        : Math.min(Math.max(6, Math.ceil(sorted.length * 0.25)), sorted.length);
  return sorted[Math.floor(Math.random() * Math.max(1, windowSize))];
}

function scoreChessMove(gameAfterMove: Chess, move: Move, aiColor: Color) {
  if (gameAfterMove.isCheckmate()) {
    return 1_000_000;
  }

  let score = evaluateChessMaterial(gameAfterMove, aiColor);
  if (move.captured) {
    score += CHESS_PIECE_VALUES[move.captured] * 1.8;
  }
  if (move.promotion) {
    score += CHESS_PIECE_VALUES[move.promotion] * 0.8;
  }
  if (gameAfterMove.isCheck()) {
    score += 75;
  }
  score += getChessCenterBonus(move.to);
  score -= getChessOpponentReplyRisk(gameAfterMove, aiColor);
  return score;
}

function getChessOpponentReplyRisk(gameAfterMove: Chess, aiColor: Color) {
  if (gameAfterMove.isGameOver()) {
    return 0;
  }

  const replies = gameAfterMove.moves({ verbose: true }) as Move[];
  return replies.reduce((risk, reply) => {
    const nextGame = cloneChessGame(gameAfterMove);
    try {
      const promotion = reply.isPromotion() ? "q" : reply.promotion;
      const applied = nextGame.move({ from: reply.from, to: reply.to, promotion });
      if (!applied) {
        return risk;
      }
      if (nextGame.isCheckmate()) {
        return Math.max(risk, 900_000);
      }
      let replyRisk = 0;
      if (applied.captured) {
        replyRisk += CHESS_PIECE_VALUES[applied.captured] * 1.55;
      }
      if (nextGame.isCheck()) {
        replyRisk += 65;
      }
      const materialSwing = evaluateChessMaterial(nextGame, aiColor) - evaluateChessMaterial(gameAfterMove, aiColor);
      if (materialSwing < 0) {
        replyRisk += Math.abs(materialSwing) * 0.9;
      }
      return Math.max(risk, replyRisk);
    } catch {
      return risk;
    }
  }, 0);
}

function evaluateChessMaterial(game: Chess, aiColor: Color) {
  return game.board().reduce((score, row) => {
    return row.reduce((sum, piece) => {
      if (!piece) {
        return sum;
      }
      const value = CHESS_PIECE_VALUES[piece.type];
      return sum + (piece.color === aiColor ? value : -value);
    }, score);
  }, 0);
}

function getChessCenterBonus(square: Square) {
  const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rank = Number(square[1]) - 1;
  const fileDistance = Math.abs(file - 3.5);
  const rankDistance = Math.abs(rank - 3.5);
  return Math.max(0, 28 - (fileDistance + rankDistance) * 8);
}

export function createLocalBadukState(): BadukRoomState {
  return {
    captures: { black: 0, white: 0 },
    komi: BADUK_KOMI,
    passCount: 0,
    previousBoardKey: null,
  };
}

export function chooseBadukAiMove(
  board: Stone[][],
  state: BadukRoomState,
  color: PlayerColor,
  difficulty: AiDifficultyId,
  moveCount: number,
): BoardPoint | { pass: true } | null {
  const legalMoves = getLegalBadukMoves(board, state, color);
  if (!legalMoves.length) {
    return { pass: true };
  }

  const currentScore = calculateBadukScore(board);
  const colorScore = currentScore[color];
  const opponentScore = currentScore[getOppositeColor(color)];
  const passThreshold = difficulty === "hard" ? 42 : difficulty === "normal" ? 52 : 62;
  if (state.passCount > 0 && moveCount >= passThreshold && colorScore >= opponentScore - 1) {
    return { pass: true };
  }

  const scored = legalMoves.map((point) => ({
    ...point,
    score: scoreBadukMove(board, state, point.row, point.col, color) + Math.random() * 0.5,
  }));
  const picked = pickScoredPoint(scored, difficulty);
  const bestScore = [...scored].sort((a, b) => b.score - a.score)[0]?.score ?? 0;
  if (state.passCount > 0 && moveCount > 32 && bestScore < 18) {
    return { pass: true };
  }
  return picked;
}

function getLegalBadukMoves(board: Stone[][], state: BadukRoomState, color: PlayerColor) {
  const moves: BoardPoint[] = [];
  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      if (applyBadukMoveToBoard(board, state, color, row, col).ok) {
        moves.push({ row, col });
      }
    }
  }
  return moves;
}

function scoreBadukMove(board: Stone[][], state: BadukRoomState, row: number, col: number, color: PlayerColor) {
  const before = calculateBadukScore(board);
  const applied = applyBadukMoveToBoard(board, state, color, row, col);
  if (!applied.ok) {
    return Number.NEGATIVE_INFINITY;
  }
  const after = calculateBadukScore(applied.board);
  const ownDelta = after[color] - before[color];
  const opponent = getOppositeColor(color);
  const opponentDelta = after[opponent] - before[opponent];
  const group = getBadukGroup(applied.board, row, col);
  const center = (BADUK_BOARD_SIZE - 1) / 2;
  const centerBonus = Math.max(0, 12 - (Math.abs(row - center) + Math.abs(col - center)) * 2);
  const adjacentBonus = countAdjacentStones(board, row, col, color) * 8;
  const cutBonus = countAdjacentStones(board, row, col, opponent) * 4;
  const selfAtariPenalty =
    group.liberties.size <= 1 && applied.captures === 0 ? 240 : group.liberties.size === 2 ? 34 : 0;
  const pressureBonus = getBadukPressureBonus(applied.board, row, col, opponent);
  return (
    ownDelta * 24 -
    opponentDelta * 20 +
    applied.captures * 220 +
    group.liberties.size * 10 +
    pressureBonus +
    centerBonus +
    adjacentBonus +
    cutBonus -
    selfAtariPenalty
  );
}

function countAdjacentStones(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return ORTHOGONAL_DIRECTIONS.reduce((count, [dr, dc]) => {
    const nextRow = row + dr;
    const nextCol = col + dc;
    return count + Number(isInsideBoard(board, nextRow, nextCol) && board[nextRow][nextCol] === color);
  }, 0);
}

function getBadukPressureBonus(board: Stone[][], row: number, col: number, opponent: PlayerColor) {
  const checked = new Set<string>();
  return ORTHOGONAL_DIRECTIONS.reduce((bonus, [dr, dc]) => {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (!isInsideBoard(board, nextRow, nextCol) || board[nextRow][nextCol] !== opponent) {
      return bonus;
    }
    const group = getBadukGroup(board, nextRow, nextCol);
    const key = group.stones.map((stone) => `${stone.row}:${stone.col}`).sort().join("|");
    if (checked.has(key)) {
      return bonus;
    }
    checked.add(key);
    if (group.liberties.size <= 1) {
      return bonus + 160;
    }
    if (group.liberties.size === 2) {
      return bonus + 48;
    }
    return bonus;
  }, 0);
}

export function applyBadukMoveToBoard(
  board: Stone[][],
  state: BadukRoomState,
  color: PlayerColor,
  row: number,
  col: number,
):
  | { ok: true; board: Stone[][]; captures: number; previousBoardKey: string }
  | { ok: false; message: string } {
  if (!isInsideBoard(board, row, col)) {
    return { ok: false, message: "둘 수 없는 자리입니다." };
  }
  if (board[row][col]) {
    return { ok: false, message: "이미 돌이 놓인 자리입니다." };
  }

  const opponent = getOppositeColor(color);
  const beforeKey = getBoardKey(board);
  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = color;
  let captures = 0;
  const checkedOpponentGroups = new Set<string>();

  for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (!isInsideBoard(nextBoard, nextRow, nextCol) || nextBoard[nextRow][nextCol] !== opponent) {
      continue;
    }
    const group = getBadukGroup(nextBoard, nextRow, nextCol);
    const groupKey = group.stones.map((stone) => `${stone.row}:${stone.col}`).sort().join("|");
    if (checkedOpponentGroups.has(groupKey)) {
      continue;
    }
    checkedOpponentGroups.add(groupKey);
    if (group.liberties.size === 0) {
      captures += group.stones.length;
      for (const stone of group.stones) {
        nextBoard[stone.row][stone.col] = null;
      }
    }
  }

  const ownGroup = getBadukGroup(nextBoard, row, col);
  if (ownGroup.liberties.size === 0) {
    return { ok: false, message: "자살수는 둘 수 없습니다." };
  }

  if (state.previousBoardKey && getBoardKey(nextBoard) === state.previousBoardKey) {
    return { ok: false, message: "패 규칙상 바로 되돌릴 수 없습니다." };
  }

  return { ok: true, board: nextBoard, captures, previousBoardKey: beforeKey };
}

function isInsideBoard(board: Stone[][], row: number, col: number) {
  return row >= 0 && row < board.length && col >= 0 && col < (board[row]?.length ?? 0);
}

function getBadukGroup(board: Stone[][], startRow: number, startCol: number) {
  const color = board[startRow]?.[startCol] ?? null;
  const stones: BoardPoint[] = [];
  const liberties = new Set<string>();
  const visited = new Set<string>();
  const stack: BoardPoint[] = [{ row: startRow, col: startCol }];

  while (stack.length) {
    const point = stack.pop();
    if (!point) {
      continue;
    }
    const key = `${point.row}:${point.col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);
    stones.push(point);

    for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
      const row = point.row + dr;
      const col = point.col + dc;
      if (!isInsideBoard(board, row, col)) {
        continue;
      }
      if (board[row][col] === null) {
        liberties.add(`${row}:${col}`);
      } else if (board[row][col] === color) {
        stack.push({ row, col });
      }
    }
  }

  return { stones, liberties };
}

export function calculateBadukScore(board: Stone[][]) {
  let black = 0;
  let white = BADUK_KOMI;
  const visited = new Set<string>();

  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      const stone = board[row][col];
      if (stone === "black") {
        black += 1;
        continue;
      }
      if (stone === "white") {
        white += 1;
        continue;
      }

      const key = `${row}:${col}`;
      if (visited.has(key)) {
        continue;
      }
      const territory = collectBadukTerritory(board, row, col, visited);
      if (territory.borderColors.size === 1) {
        const owner = [...territory.borderColors][0];
        if (owner === "black") {
          black += territory.points;
        } else if (owner === "white") {
          white += territory.points;
        }
      }
    }
  }

  return { black, white, komi: BADUK_KOMI };
}

function collectBadukTerritory(board: Stone[][], startRow: number, startCol: number, visited: Set<string>) {
  const stack: BoardPoint[] = [{ row: startRow, col: startCol }];
  const borderColors = new Set<PlayerColor>();
  let points = 0;

  while (stack.length) {
    const point = stack.pop();
    if (!point) {
      continue;
    }
    const key = `${point.row}:${point.col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);
    points += 1;

    for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
      const row = point.row + dr;
      const col = point.col + dc;
      if (!isInsideBoard(board, row, col)) {
        continue;
      }
      const value = board[row][col];
      if (value === null) {
        stack.push({ row, col });
      } else {
        borderColors.add(value);
      }
    }
  }

  return { points, borderColors };
}

export function evaluateBadukResult(board: Stone[][]): MatchResult {
  const score = calculateBadukScore(board);
  const winner: PlayerColor = score.black > score.white ? "black" : "white";
  return {
    winner,
    title: `${formatPlayer(winner)} 승`,
    detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
  };
}

function getBoardKey(board: Stone[][]) {
  return board.map((row) => row.map((cell) => (cell ? cell[0] : ".")).join("")).join("/");
}

export function cloneChessGame(game: Chess) {
  const next = new Chess();
  const pgn = game.pgn();
  if (pgn) {
    next.loadPgn(pgn);
  }
  return next;
}

export function evaluateChessResult(game: Chess): MatchResult | null {
  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "black" : "white";
    return {
      winner,
      title: `${formatPlayer(winner)} 체크메이트`,
      detail: "킹이 합법적으로 벗어날 수 없습니다.",
    };
  }

  if (game.isStalemate()) {
    return {
      winner: "draw",
      title: "스테일메이트",
      detail: "체크는 아니지만 둘 수 있는 합법수가 없습니다.",
    };
  }

  if (game.isThreefoldRepetition()) {
    return {
      winner: "draw",
      title: "3회 반복 무승부",
      detail: "동일 포지션이 세 번 반복되었습니다.",
    };
  }

  if (game.isInsufficientMaterial()) {
    return {
      winner: "draw",
      title: "기물 부족 무승부",
      detail: "체크메이트를 만들 수 있는 충분한 기물이 없습니다.",
    };
  }

  if (game.isDrawByFiftyMoves()) {
    return {
      winner: "draw",
      title: "50수 규칙 무승부",
      detail: "폰 이동이나 기물 포획 없이 50수가 진행되었습니다.",
    };
  }

  if (game.isDraw()) {
    return {
      winner: "draw",
      title: "무승부",
      detail: "체스 규정상 무승부 포지션입니다.",
    };
  }

  return null;
}

export function getCapturedPieces(moves: Array<Move | ChessHistoryMove>) {
  return moves.reduce<Record<Color, string[]>>(
    (captured, move) => {
      if (!move.captured) {
        return captured;
      }
      const capturedColor = move.color === "w" ? "b" : "w";
      captured[move.color].push(CHESS_GLYPHS[capturedColor][move.captured]);
      return captured;
    },
    { w: [], b: [] },
  );
}

export function formatPlayer(color: PlayerColor) {
  return color === "black" ? "흑" : "백";
}

export function formatChessTurn(color: Color) {
  return color === "w" ? "화이트" : "블랙";
}
