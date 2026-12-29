import tops from './scenery-tops.json';

// How high something in the air must be over each spot of the map to clear the scenery standing under it and
// in front of it (trees, walls, towers, the statue), traced by scripts/ground/heights.py from the scenery heights.
const CELL = tops.cell, COLS = tops.cols, ROWS = tops.rows.length;
const TOP = new Uint16Array(COLS * ROWS);
tops.rows.forEach((row, r) => { for (let c = 0; c < COLS; c++) TOP[r * COLS + c] = parseInt(row[c] ?? '0', 36) * tops.unit; });

/** Map px a flier whose ground spot is (x, y) must be lifted to pass over the scenery there; 0 over open ground. */
export function sceneryTop(x: number, y: number): number {
  const c = Math.floor((x - tops.x) / CELL), r = Math.floor((y - tops.y) / CELL);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return 0;
  return TOP[r * COLS + c] ?? 0;
}
