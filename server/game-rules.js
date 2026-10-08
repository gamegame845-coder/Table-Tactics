export const BOARD_SIZE = 15;
export const BADUK_BOARD_SIZE = 9;
export const BADUK_KOMI = 5.5;
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];
const ORTHOGONAL_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function createEmptyGomokuBoard() {
  return createEmptyBoard(BOARD_SIZE);
}

export function createEmptyBoard(size) {
  return Array.from({ length: size }, () => Array(size).fill(null));
}

export function createBadukState() {
  return {
    captures: { black: 0, white: 0 },
    passCount: 0,
    previousBoardKey: null,
  };
}

function cloneGomokuBoard(board) {
  return board.map((row) => [...row]);
}

function cloneBoard(board) {
  return board.map((row) => [...row]);
}

function isInside(row, col) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

function isInsideBoard(board, row, col) {
  return row >= 0 && row < board.length && col >= 0 && col < (board[row]?.length ?? 0);
}

function countDirection(board, row, col, dr, dc, color) {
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

function lineLength(board, row, col, dr, dc, color) {
  return (
    1 +
    countDirection(board, row, col, dr, dc, color) +
    countDirection(board, row, col, -dr, -dc, color)
  );
}

function hasExactFive(board, row, col, color) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) === 5);
}

function hasOverline(board, row, col, color) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) > 5);
}

function hasFiveOrMore(board, row, col, color) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) >= 5);
}

export function evaluateGomokuResult(board, row, col, color) {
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

export function applyBadukMove(room, color, row, col) {
  if (!Number.isInteger(row) || !Number.isInteger(col) || !isInsideBoard(room.board, row, col)) {
    return { ok: false, message: "둘 수 없는 자리입니다." };
  }
  if (room.board[row][col]) {
    return { ok: false, message: "이미 돌이 놓인 자리입니다." };
  }

  const opponent = getOppositeColor(color);
  const beforeKey = getBoardKey(room.board);
  const nextBoard = cloneBoard(room.board);
  nextBoard[row][col] = color;
  let captures = 0;
  const checkedOpponentGroups = new Set();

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

  const nextKey = getBoardKey(nextBoard);
  if (room.baduk?.previousBoardKey && nextKey === room.baduk.previousBoardKey) {
    return { ok: false, message: "패 규칙상 바로 되돌릴 수 없습니다." };
  }

  room.board = nextBoard;
  room.baduk.previousBoardKey = beforeKey;
  room.baduk.captures[color] = (room.baduk.captures[color] ?? 0) + captures;
  return { ok: true, captures };
}

function getBadukGroup(board, startRow, startCol) {
  const color = board[startRow]?.[startCol] ?? null;
  const stones = [];
  const liberties = new Set();
  const visited = new Set();
  const stack = [{ row: startRow, col: startCol }];

  while (stack.length) {
    const point = stack.pop();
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

export function evaluateBadukResult(board) {
  const score = calculateBadukScore(board);
  if (score.black > score.white) {
    return {
      winner: "black",
      title: "흑 승",
      detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
      badukScore: score,
    };
  }

  return {
    winner: "white",
    title: "백 승",
    detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
    badukScore: score,
  };
}

export function calculateBadukScore(board) {
  let black = 0;
  let white = BADUK_KOMI;
  const visited = new Set();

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

function collectBadukTerritory(board, startRow, startCol, visited) {
  const stack = [{ row: startRow, col: startCol }];
  const borderColors = new Set();
  let points = 0;

  while (stack.length) {
    const point = stack.pop();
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

function getBoardKey(board) {
  return board.map((row) => row.map((cell) => (cell ? cell[0] : ".")).join("")).join("/");
}

export function getOppositeColor(color) {
  return color === "black" ? "white" : "black";
}

export function getForbiddenReason(board, row, col) {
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

function countFourThreats(board, row, col) {
  return DIRECTIONS.reduce((total, [dr, dc]) => total + countFourThreatsInDirection(board, row, col, dr, dc), 0);
}

function countFourThreatsInDirection(board, row, col, dr, dc) {
  const fours = new Set();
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
      const stones = [];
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

function countOpenThrees(board, row, col) {
  return DIRECTIONS.filter(([dr, dc]) => hasOpenThreeInDirection(board, row, col, dr, dc)).length;
}

function hasOpenThreeInDirection(board, row, col, dr, dc) {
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

function createsStraightOpenFour(board, originRow, originCol, testRow, testCol, dr, dc) {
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

function isInSameRun(board, originRow, originCol, testRow, testCol, dr, dc) {
  const back = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const startRow = testRow - dr * back;
  const startCol = testCol - dc * back;
  const length = lineLength(board, testRow, testCol, dr, dc, "black");
  const endRow = startRow + dr * (length - 1);
  const endCol = startCol + dc * (length - 1);
  return isPointOnSegment(originRow, originCol, startRow, startCol, endRow, endCol, dr, dc);
}

function isPointOnSegment(row, col, startRow, startCol, endRow, endCol, dr, dc) {
  for (let cursorRow = startRow, cursorCol = startCol; ; cursorRow += dr, cursorCol += dc) {
    if (cursorRow === row && cursorCol === col) {
      return true;
    }
    if (cursorRow === endRow && cursorCol === endCol) {
      return false;
    }
  }
}

export function evaluateChessResult(game) {
  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "black" : "white";
    return {
      winner,
      title: `${formatPlayer(winner)} 체크메이트`,
      detail: "킹이 합법적으로 벗어날 수 없습니다.",
    };
  }

  if (game.isStalemate()) {
    return { winner: "draw", title: "스테일메이트", detail: "둘 수 있는 합법수가 없습니다." };
  }

  if (game.isThreefoldRepetition()) {
    return { winner: "draw", title: "3회 반복 무승부", detail: "동일 포지션이 세 번 반복되었습니다." };
  }

  if (game.isInsufficientMaterial()) {
    return { winner: "draw", title: "기물 부족 무승부", detail: "체크메이트를 만들 수 없습니다." };
  }

  if (game.isDrawByFiftyMoves()) {
    return { winner: "draw", title: "50수 규칙 무승부", detail: "폰 이동이나 포획 없이 50수가 진행되었습니다." };
  }

  if (game.isDraw()) {
    return { winner: "draw", title: "무승부", detail: "체스 규정상 무승부 포지션입니다." };
  }

  return null;
}

export function formatPlayer(color) {
  return color === "black" ? "흑" : "백";
}
