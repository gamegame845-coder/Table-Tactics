import GoBoard from "@sabaki/go-board";

export const GO_BOARD_SIZE = 19;
export const GO_KOMI = 7.5;

export function createGoBoard() {
  return Array.from({ length: GO_BOARD_SIZE }, () => Array(GO_BOARD_SIZE).fill(null));
}

export function getGoPositionKey(board) {
  return board.map((row) => row.map((stone) => stone === "black" ? "b" : stone === "white" ? "w" : ".").join("")).join("/");
}

export function toGoEngineBoard(board) {
  return new GoBoard(board.map((row) => row.map((stone) => stone === "black" ? 1 : stone === "white" ? -1 : 0)));
}

export function createGoState(board = createGoBoard()) {
  return {
    captures: { black: 0, white: 0 },
    komi: GO_KOMI,
    passCount: 0,
    phase: "playing",
    positionHistory: [getGoPositionKey(board)],
    scoring: null,
    scoringRevision: 0,
    resumeColor: "black",
  };
}

export function applyGoMove(board, state, color, row, col) {
  if (state.phase !== "playing") return { ok: false, message: "계가 중에는 착수할 수 없습니다." };
  if ((color !== "black" && color !== "white") || !Number.isInteger(row) || !Number.isInteger(col)
    || row < 0 || col < 0 || row >= board.length || col >= (board[row]?.length ?? 0)) {
    return { ok: false, message: "둘 수 없는 자리입니다." };
  }
  if (board[row][col]) return { ok: false, message: "이미 돌이 놓인 자리입니다." };

  const engine = toGoEngineBoard(board);
  const sign = color === "black" ? 1 : -1;
  if (engine.analyzeMove(sign, [col, row]).suicide) return { ok: false, message: "자살수는 둘 수 없습니다." };
  const next = engine.makeMove(sign, [col, row], { preventOverwrite: true, preventSuicide: true });
  const nextBoard = next.signMap.map((line) => line.map((value) => value === 1 ? "black" : value === -1 ? "white" : null));
  const key = getGoPositionKey(nextBoard);
  if (state.positionHistory.includes(key)) return { ok: false, message: "동일한 판 모양을 반복하는 수는 둘 수 없습니다." };
  const captures = next.getCaptures(sign);
  return {
    ok: true,
    board: nextBoard,
    captures,
    state: {
      ...state,
      captures: { ...state.captures, [color]: state.captures[color] + captures },
      passCount: 0,
      positionHistory: [...state.positionHistory, key],
    },
  };
}

export function passGoTurn(board, state, color) {
  if (state.phase !== "playing" || (color !== "black" && color !== "white")) {
    return { ok: false, message: "지금은 패스할 수 없습니다." };
  }
  const next = { ...state, passCount: state.passCount + 1, resumeColor: color === "black" ? "white" : "black" };
  if (next.passCount >= 2) {
    next.phase = "scoring";
    next.scoringRevision = state.scoringRevision + 1;
    next.scoring = {
      revision: next.scoringRevision,
      deadStones: [],
      accepted: { black: false, white: false },
      score: calculateGoScore(board),
    };
  }
  return { ok: true, state: next };
}

export function updateGoScoring(board, state, color, action, revision, row, col) {
  const scoring = state.scoring;
  if (state.phase !== "scoring" || !scoring || (color !== "black" && color !== "white")) {
    return { ok: false, message: "계가 확인 단계가 아닙니다." };
  }
  if (!Number.isInteger(revision) || revision !== scoring.revision) {
    return { ok: false, message: "계가 내용이 변경되었습니다. 다시 확인해 주세요." };
  }
  if (action === "resume") {
    return { ok: true, state: { ...state, phase: "playing", passCount: 0, scoring: null } };
  }
  if (action === "accept") {
    const accepted = { ...scoring.accepted, [color]: true };
    return {
      ok: true,
      state: { ...state, scoring: { ...scoring, accepted } },
      complete: accepted.black && accepted.white,
    };
  }
  if (action !== "toggleDead" || !Number.isInteger(row) || !Number.isInteger(col) || !board[row]?.[col]) {
    return { ok: false, message: "사석으로 표시할 돌을 선택하세요." };
  }
  const group = toGoEngineBoard(board).getChain([col, row]);
  const dead = new Set(scoring.deadStones.map((point) => `${point.col}:${point.row}`));
  const remove = dead.has(`${col}:${row}`);
  for (const [x, y] of group) {
    if (remove) dead.delete(`${x}:${y}`);
    else dead.add(`${x}:${y}`);
  }
  const deadStones = [...dead].sort().map((key) => {
    const [x, y] = key.split(":").map(Number);
    return { row: y, col: x };
  });
  const nextRevision = state.scoringRevision + 1;
  return {
    ok: true,
    state: {
      ...state,
      scoringRevision: nextRevision,
      scoring: {
        revision: nextRevision,
        deadStones,
        accepted: { black: false, white: false },
        score: calculateGoScore(board, deadStones),
      },
    },
  };
}

export function calculateGoScore(board, deadStones = []) {
  const engine = toGoEngineBoard(board);
  for (const { row, col } of deadStones) engine.set([col, row], 0);
  const ownership = board.map((line) => line.map(() => null));
  const visited = new Set();
  let black = 0;
  let white = GO_KOMI;
  for (let row = 0; row < engine.height; row += 1) {
    for (let col = 0; col < engine.width; col += 1) {
      const sign = engine.get([col, row]);
      if (sign) {
        if (sign === 1) black += 1;
        else white += 1;
        continue;
      }
      if (visited.has(`${col}:${row}`)) continue;
      const region = engine.getChain([col, row]);
      const borders = new Set();
      for (const point of region) {
        visited.add(`${point[0]}:${point[1]}`);
        for (const neighbor of engine.getNeighbors(point)) {
          const border = engine.get(neighbor);
          if (border) borders.add(border);
        }
      }
      if (borders.size !== 1) continue;
      const owner = borders.has(1) ? "black" : "white";
      if (owner === "black") black += region.length;
      else white += region.length;
      for (const [x, y] of region) ownership[y][x] = owner;
    }
  }
  return { black, white, komi: GO_KOMI, ownership };
}

export function evaluateGoResult(board, deadStones = []) {
  const score = calculateGoScore(board, deadStones);
  const winner = score.black > score.white ? "black" : "white";
  return {
    winner,
    title: winner === "black" ? "흑 승" : "백 승",
    detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
    badukScore: score,
  };
}
