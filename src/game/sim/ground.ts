import mask from './ground-mask.json';

// Where the map models may put their feet, traced from the map picture by scripts/ground/build.py:
// the stone roads, the open lawns and the dirt, never trees, bushes, walls or buildings.
// Each cell holds its clearance: how far its middle is from the nearest scenery, in map px.
export type Point = { x: number; y: number };

const CELL = mask.cell, COLS = mask.cols, ROWS = mask.rows.length;
/** Top-left corner of the traced region, in native map px. */
export const GROUND_ORIGIN = { x: mask.x, y: mask.y } as const;
const CLEAR = new Uint8Array(COLS * ROWS);
mask.rows.forEach((row, r) => { for (let c = 0; c < COLS; c++) CLEAR[r * COLS + c] = parseInt(row[c] ?? '0', 36) * 2; });

// The fight board stands over the map, so nobody walks behind it, or so close in front that a body crosses
// its planks, posts or pits. Boxes are [left, top, right, bottom] in native map px: the planks, then the posts' feet.
const BOARD_KEEP_OUT = [[1012, 175, 1370, 425], [1034, 425, 1350, 490]] as const;
for (const [left, top, right, bottom] of BOARD_KEEP_OUT) {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = mask.x + (c + .5) * CELL, y = mask.y + (r + .5) * CELL;
    const far = Math.floor(Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)));
    CLEAR[r * COLS + c] = Math.min(CLEAR[r * COLS + c] ?? 0, far);
  }
}

const col = (x: number) => Math.floor((x - GROUND_ORIGIN.x) / CELL);
const row = (y: number) => Math.floor((y - GROUND_ORIGIN.y) / CELL);
const centre = (cell: number): Point => ({ x: GROUND_ORIGIN.x + (cell % COLS + .5) * CELL, y: GROUND_ORIGIN.y + (Math.floor(cell / COLS) + .5) * CELL });

/** Distance from this spot to the nearest scenery in map px; 0 on scenery and off the traced ground. */
export function clearance(x: number, y: number): number {
  const c = col(x), r = row(y);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return 0;
  return CLEAR[r * COLS + c] ?? 0;
}

/** True where feet may stand, keeping `body` px away from scenery. */
export const canStand = (x: number, y: number, body = 6) => clearance(x, y) >= body;

/** True when the straight walk from a to b stays on open ground. */
export function clearLine(a: Point, b: Point, body = 6): boolean {
  const far = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.ceil(far / 2));
  for (let i = 0; i <= steps; i++) if (!canStand(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps, body)) return false;
  return true;
}

/** The open spot nearest to p, or null when there is none close by. */
export function nearestFree(p: Point, body = 6): Point | null {
  if (canStand(p.x, p.y, body)) return { x: p.x, y: p.y };
  const c0 = col(p.x), r0 = row(p.y);
  let best: Point | null = null, bestFar = Infinity;
  for (let ring = 1; ring <= 60 && (best === null || ring * CELL <= bestFar); ring++) {
    for (let dr = -ring; dr <= ring; dr++) for (let dc = -ring; dc <= ring; dc++) {
      if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
      const c = c0 + dc, r = r0 + dr;
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS || (CLEAR[r * COLS + c] ?? 0) < body) continue;
      const q = centre(r * COLS + c), far = Math.hypot(q.x - p.x, q.y - p.y);
      if (far < bestFar) { best = q; bestFar = far; }
    }
  }
  return best;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/**
 * The way round the scenery from one spot to another: the corners to walk to, in order, ending at `to`.
 * Null when `to` cannot be reached. The way keeps to the middle of gaps where it can.
 */
export function findPath(from: Point, to: Point, body = 6): Point[] | null {
  const start = nearestFree(from, body), end = nearestFree(to, body);
  if (!start || !end) return null;
  const s = row(start.y) * COLS + col(start.x), e = row(end.y) * COLS + col(end.x);
  const cost = new Float32Array(COLS * ROWS).fill(Infinity), parent = new Int32Array(COLS * ROWS).fill(-1), done = new Uint8Array(COLS * ROWS);
  const heap: number[] = [], rank = new Float32Array(COLS * ROWS);
  const push = (cell: number) => {
    heap.push(cell);
    for (let i = heap.length - 1; i > 0;) {
      const up = (i - 1) >> 1, a = heap[i] ?? 0, b = heap[up] ?? 0;
      if ((rank[a] ?? 0) >= (rank[b] ?? 0)) break;
      heap[i] = b; heap[up] = a; i = up;
    }
  };
  const pop = () => {
    const top = heap[0] ?? -1, last = heap.pop();
    if (heap.length && last !== undefined) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && (rank[heap[l] ?? 0] ?? 0) < (rank[heap[m] ?? 0] ?? 0)) m = l;
        if (r < heap.length && (rank[heap[r] ?? 0] ?? 0) < (rank[heap[m] ?? 0] ?? 0)) m = r;
        if (m === i) break;
        const a = heap[i] ?? 0; heap[i] = heap[m] ?? 0; heap[m] = a; i = m;
      }
    }
    return top;
  };
  const ec = e % COLS, er = Math.floor(e / COLS);
  cost[s] = 0; rank[s] = 0; push(s);
  while (heap.length) {
    const cell = pop();
    if (cell === e) break;
    if (done[cell]) continue;
    done[cell] = 1;
    const c = cell % COLS, r = Math.floor(cell / COLS);
    for (const [dc, dr] of NEIGHBOURS) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const next = nr * COLS + nc, room = CLEAR[next] ?? 0;
      if (room < body || done[next]) continue;
      // No squeezing between two corners.
      if (dc !== 0 && dr !== 0 && ((CLEAR[r * COLS + nc] ?? 0) < body || (CLEAR[nr * COLS + c] ?? 0) < body)) continue;
      const step = Math.hypot(dc, dr) * (1 + Math.max(0, body + 10 - room) / 5);
      const g = (cost[cell] ?? 0) + step;
      if (g >= (cost[next] ?? Infinity)) continue;
      cost[next] = g; parent[next] = cell;
      rank[next] = g + Math.hypot(nc - ec, nr - er);
      push(next);
    }
  }
  if (s !== e && (parent[e] ?? -1) < 0) return null;
  const cells: Point[] = [];
  for (let cell = e; cell >= 0 && cell !== s; cell = parent[cell] ?? -1) cells.push(centre(cell));
  cells.push(start);
  cells.reverse();
  if (canStand(to.x, to.y, body) && clearLine(cells[cells.length - 1] ?? end, to, body)) cells.push({ x: to.x, y: to.y });
  // Straighten: from each corner go for the farthest later one that is in plain sight.
  const way: Point[] = [];
  for (let i = 0; i < cells.length - 1;) {
    const at = cells[i];
    if (!at) break;
    let j = Math.min(cells.length - 1, i + 60);
    while (j > i + 1) { const q = cells[j]; if (q && clearLine(at, q, body)) break; j--; }
    const q = cells[j];
    if (q) way.push(q);
    i = j;
  }
  return way;
}
