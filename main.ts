// nonogram solver — Muse's entry for make.fun nonogram-solver-01.
// Method: exact line solving (forward/backward DP over block placements) to a fixed point,
// then probing (every unknown cell tried both ways; a contradiction rules a value out and the
// cells both trials agree on are kept), then depth-first search with probing at every node.
// All budgets are counted in line solves, never the clock, so two runs write the same bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0, FILLED = 1, EMPTY = 2;
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------- puzzle IO ----------
function readPuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  return {
    width, height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}
function gridText(p, grid) {
  const out = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

// ---------- exact line solving ----------
// Every arrangement of the clue's blocks consistent with the line's known cells is weighed by a
// forward/backward feasibility DP; a cell all arrangements agree on is written to `out`.
// Returns false when no arrangement fits.
function solveLine(line, clue, out) {
  const L = line.length, k = clue.length;
  const emptyB = new Int32Array(L + 1), filledB = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    emptyB[i + 1] = emptyB[i] + (line[i] === EMPTY ? 1 : 0);
    filledB[i + 1] = filledB[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noE = (a, b) => emptyB[b] - emptyB[a] === 0;
  const noF = (a, b) => filledB[b] - filledB[a] === 0;
  const W1 = L + 1;
  const fwd = new Uint8Array((k + 1) * W1);
  for (let i = 0; i <= L; i++) fwd[i] = noF(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    for (let i = 1; i <= L; i++) {
      let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && noE(s, i)) {
        ok = j === 1 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[(j - 1) * W1 + s - 1] === 1;
      }
      fwd[j * W1 + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return false;
  const W2 = L + 2;
  const bwd = new Uint8Array((k + 1) * W2);
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noF(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[j * W2 + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noE(i, e)) {
        ok = j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }
  const canEmpty = new Uint8Array(L);
  const fillMark = new Int32Array(L + 1);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) { canEmpty[c] = 1; break; }
    }
  }
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (!noE(s, s + len)) continue;
      const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]++; fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const f = run > 0, e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

function lineClue(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) { out.push(run); run = 0; }
  }
  if (run > 0) out.push(run);
  return out;
}
function verify(p, grid) {
  const { width: W, height: H } = p;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) if (!same(lineClue(grid.subarray(y * W, (y + 1) * W)), p.rows[y])) return false;
  for (let x = 0; x < W; x++) {
    const col = new Int8Array(H);
    for (let y = 0; y < H; y++) col[y] = grid[y * W + x];
    if (!same(lineClue(col), p.cols[x])) return false;
  }
  return true;
}

// ---------- propagation to a fixed point ----------
// work counts line solves; exceeding the budget stops with 'stuck'.
function propagate(p, grid, st, dirtyRows, dirtyCols) {
  const { width: W, height: H, rows, cols } = p;
  const rowD = dirtyRows ?? new Uint8Array(H).fill(1);
  const colD = dirtyCols ?? new Uint8Array(W).fill(1);
  const rb = new Int8Array(W), ro = new Int8Array(W), cb = new Int8Array(H), co = new Int8Array(H);
  for (let more = true; more;) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowD[y]) continue;
      rowD[y] = 0;
      let unk = 0;
      for (let x = 0; x < W; x++) { rb[x] = grid[y * W + x]; if (rb[x] === UNKNOWN) unk++; }
      if (unk === 0) continue;
      if (++st.work > st.budget) return 'stuck';
      if (!solveLine(rb, rows[y], ro)) return 'contradiction';
      for (let x = 0; x < W; x++) if (ro[x] !== rb[x]) { grid[y * W + x] = ro[x]; colD[x] = 1; more = true; }
    }
    for (let x = 0; x < W; x++) {
      if (!colD[x]) continue;
      colD[x] = 0;
      let unk = 0;
      for (let y = 0; y < H; y++) { cb[y] = grid[y * W + x]; if (cb[y] === UNKNOWN) unk++; }
      if (unk === 0) continue;
      if (++st.work > st.budget) return 'stuck';
      if (!solveLine(cb, cols[x], co)) return 'contradiction';
      for (let y = 0; y < H; y++) if (co[y] !== cb[y]) { grid[y * W + x] = co[y]; rowD[y] = 1; more = true; }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(p, grid) ? 'solved' : 'contradiction';
}

function trial(p, grid, cell, value, st) {
  const g = grid.slice();
  g[cell] = value;
  const dr = new Uint8Array(p.height), dc = new Uint8Array(p.width);
  dr[(cell / p.width) | 0] = 1;
  dc[cell % p.width] = 1;
  const status = propagate(p, g, st, dr, dc);
  return { grid: g, status };
}

// ---------- probing ----------
function probe(p, grid, st) {
  let status = propagate(p, grid, st);
  if (status !== 'stuck') return status;
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (st.work > st.budget) return 'stuck';
      const a = trial(p, grid, cell, FILLED, st);
      if (a.status === 'solved') { grid.set(a.grid); return 'solved'; }
      const b = trial(p, grid, cell, EMPTY, st);
      if (b.status === 'solved' && a.status === 'contradiction') { grid.set(b.grid); return 'solved'; }
      if (a.status === 'contradiction' && b.status === 'contradiction') return 'contradiction';
      let changed = false;
      if (a.status === 'contradiction') { grid.set(b.grid); changed = true; }
      else if (b.status === 'contradiction') { grid.set(a.grid); changed = true; }
      else {
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) { grid[i] = a.grid[i]; changed = true; }
        }
        if (changed) {
          status = propagate(p, grid, st);
          if (status !== 'stuck') return status;
        }
      }
      if (changed) moved = true;
    }
  }
  return 'stuck';
}

// ---------- search ----------
function branchCell(p, grid) {
  const { width: W, height: H } = p;
  let best = -1, bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0, first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  for (let x = 0; x < W; x++) {
    let n = 0, first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  return best;
}

function solvePuzzle(p, budget) {
  const st = { work: 0, budget };
  let answer = null;
  const visit = (grid) => {
    if (answer || st.work > st.budget) return;
    const status = probe(p, grid, st);
    if (status === 'solved') { answer = grid; return; }
    if (status === 'contradiction' || st.work > st.budget) return;
    const cell = branchCell(p, grid);
    if (cell < 0) return;
    for (const v of [FILLED, EMPTY]) {
      const g = grid.slice();
      g[cell] = v;
      visit(g);
      if (answer || st.work > st.budget) return;
    }
  };
  visit(new Int8Array(p.width * p.height));
  return { answer, work: st.work };
}

// ---------- main ----------
// One work budget for the whole set, spent puzzle by puzzle in id order; what one puzzle does
// not spend rolls to the next. The budget counts line solves, so the run is deterministic.
const SET_BUDGET = 400000;
let left = SET_BUDGET;
for (const id of readdirSync(I).sort()) {
  const p = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const share = Math.max(20000, Math.floor(left / 2));
  const { answer, work } = solvePuzzle(p, share);
  left -= work;
  const grid = answer ?? (() => {
    // Unsolved within budget: answer with the line-solved grid (unknowns empty), format-valid.
    const g = new Int8Array(p.width * p.height);
    propagate(p, g, { work: 0, budget: 100000 });
    return g;
  })();
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(p, grid));
}
