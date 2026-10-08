import { applyGoMove, toGoEngineBoard } from "./go-rules.js";

// Bounded tactical search runs in a worker; all candidate moves use the match rules.
export function chooseGoAiMove(board, state, color, difficulty, moveCount, random = Math.random) {
  if (state.phase !== "playing") return { pass: true };
  const engine = toGoEngineBoard(board);
  const sign = color === "black" ? 1 : -1;
  const candidates = [];
  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board.length; col += 1) {
      const point = [col, row];
      if (engine.get(point)) continue;
      const analysis = engine.analyzeMove(sign, point);
      if (analysis.suicide || isOwnEye(engine, point, sign)) continue;
      const neighbors = engine.getNeighbors(point);
      const own = neighbors.filter((p) => engine.get(p) === sign);
      const enemy = neighbors.filter((p) => engine.get(p) === -sign);
      const save = own.reduce((sum, p) => sum + (engine.getLiberties(p).length === 1 ? engine.getChain(p).length * 90 : 0), 0);
      const edgeDistance = Math.min(row, col, board.length - 1 - row, board.length - 1 - col);
      const opening = edgeDistance === 3 ? 32 : edgeDistance === 2 ? 22 : edgeDistance > 3 ? 9 : -16;
      const proximity = own.length * 7 + enemy.length * 11;
      const score = (analysis.capturing ? 500 : 0) + save + opening + proximity + random() * 5;
      candidates.push({ row, col, score });
    }
  }
  const limit = difficulty === "hard" ? 80 : difficulty === "normal" ? 48 : 28;
  const scored = [];
  for (const point of candidates.sort((a, b) => b.score - a.score).slice(0, limit)) {
    const applied = applyGoMove(board, state, color, point.row, point.col);
    if (!applied.ok) continue;
    const next = toGoEngineBoard(applied.board);
    const vertex = [point.col, point.row];
    const liberties = next.getLiberties(vertex).length;
    const selfAtari = liberties <= 1 ? 650 : liberties === 2 ? 40 : 0;
    let pressure = 0;
    const checked = new Set();
    for (const neighbor of next.getNeighbors(vertex)) {
      if (next.get(neighbor) !== -sign || checked.has(neighbor.join(":"))) continue;
      const group = next.getChain(neighbor);
      for (const p of group) checked.add(p.join(":"));
      const enemyLiberties = next.getLiberties(neighbor).length;
      pressure += enemyLiberties === 1 ? group.length * 65 : enemyLiberties === 2 ? group.length * 10 : 0;
    }
    scored.push({ row: point.row, col: point.col,
      score: point.score + applied.captures * 250 + Math.min(liberties, 5) * 5 + pressure - selfAtari });
  }
  if (!scored.length) {
    // Superko can reject every shortlisted move; don't pass while another legal move exists.
    for (const point of candidates.slice(limit)) {
      if (applyGoMove(board, state, color, point.row, point.col).ok) return { row: point.row, col: point.col };
    }
    return { pass: true };
  }
  scored.sort((a, b) => b.score - a.score);
  if (state.passCount > 0 && moveCount > board.length * 8 && scored[0].score < 55) return { pass: true };
  const choices = difficulty === "hard" ? 1 : difficulty === "normal" ? 3 : 5;
  const good = scored.filter((point) => point.score >= scored[0].score - 35).slice(0, choices);
  const picked = good[Math.min(good.length - 1, Math.floor(random() * good.length))];
  return { row: picked.row, col: picked.col };
}

function isOwnEye(engine, vertex, sign) {
  if (!engine.getNeighbors(vertex).every((p) => engine.get(p) === sign)) return false;
  const [x, y] = vertex;
  const diagonals = [[x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]].filter((p) => engine.has(p));
  const enemies = diagonals.filter((p) => engine.get(p) === -sign).length;
  return enemies <= (diagonals.length === 4 ? 1 : 0);
}
