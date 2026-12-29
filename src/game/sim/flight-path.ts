import type { Point } from './ground';
import { sceneryTop } from './scenery-tops';

// A flying model's round over the map, in native map pixels: a smooth closed curve through its marks, with the height
// to fly over each spot so that it tops the trees, walls and statues under it.
/** Steepest climb or descent: model units of height for each map pixel flown. */
const SLOPE = .024;
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export type DragonFlightPath = {
  /** Ground spots a few pixels apart, from home round and back to home. */
  points: Point[];
  /** Map pixels flown to reach each spot. */
  far: number[];
  /** Height flown over each spot, in model units. */
  height: number[];
  length: number;
};

/** How one dragon flies: its round, cruising height, clearance and map pixels risen for each model unit. `ends` starts and
 * finishes the round low: its height at both ends and the map pixels over which it climbs to and comes down from cruising. */
export type DragonFlightPlan = { route: readonly Point[]; cruise: number; clear: number; rise: number; ends?: { height: number; over: number } };

/** The round from `home` through the route and back, as a smooth closed curve, with the height flown over each spot:
 * cruising height over open ground and, ahead of anything taller, a steady climb that tops it with room to spare. */
export function dragonFlightPath(home: Point, plan: DragonFlightPlan): DragonFlightPath {
  const marks = [home, ...plan.route], n = marks.length;
  const points: Point[] = [], far: number[] = [];
  let length = 0;
  for (let i = 0; i < n; i++) {
    const p0 = marks[(i + n - 1) % n], p1 = marks[i], p2 = marks[(i + 1) % n], p3 = marks[(i + 2) % n];
    if (!p0 || !p1 || !p2 || !p3) continue;
    const steps = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 4));
    for (let k = 0; k < steps + (i === n - 1 ? 1 : 0); k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const at = (a: number, b: number, c: number, d: number) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      const p = { x: at(p0.x, p1.x, p2.x, p3.x), y: at(p0.y, p1.y, p2.y, p3.y) }, last = points[points.length - 1];
      if (last) length += Math.hypot(p.x - last.x, p.y - last.y);
      points.push(p); far.push(length);
    }
  }
  const must = points.map(p => { const top = sceneryTop(p.x, p.y); return top > 0 ? (top + plan.clear) / plan.rise : 0; });
  const height = points.map((_, i) => {
    const end = plan.ends, near = Math.min(far[i] ?? 0, length - (far[i] ?? 0));
    let h = end ? end.height + (plan.cruise - end.height) * smooth(near / end.over) : plan.cruise;
    for (let j = 0; j < must.length; j++) h = Math.max(h, (must[j] ?? 0) - SLOPE * Math.abs((far[j] ?? 0) - (far[i] ?? 0)));
    return h;
  });
  return { points, far, height, length };
}

/** Where it is `along` map pixels into the round: its ground spot, the height it flies there, and which way the round heads. */
export function dragonFlightAt(path: DragonFlightPath, along: number): { x: number; y: number; height: number; dx: number; dy: number } {
  const { points, far, height } = path, d = Math.min(Math.max(along, 0), path.length);
  let lo = 0, hi = far.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((far[mid] ?? 0) <= d) lo = mid; else hi = mid; }
  const a = points[lo] ?? { x: 0, y: 0 }, b = points[hi] ?? a, span = (far[hi] ?? 0) - (far[lo] ?? 0), t = span > 0 ? (d - (far[lo] ?? 0)) / span : 0;
  const ha = height[lo] ?? 0, hb = height[hi] ?? ha;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, height: ha + (hb - ha) * t, dx: b.x - a.x, dy: b.y - a.y };
}
