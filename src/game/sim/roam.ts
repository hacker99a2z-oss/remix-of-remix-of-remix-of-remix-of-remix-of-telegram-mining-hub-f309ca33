import { canStand, clearLine, findPath, nearestFree, type Point } from './ground';

// A model's wandering: it picks an open spot near its home, walks there round the scenery, stops, and picks another.
export type Roam = {
  home: Point;
  /** How far from home it wanders, in map px. */
  reach: number;
  /** How far its feet keep from scenery, in map px. */
  body: number;
  seed: number;
  /** Corners still to walk to; the last one is where it stops. */
  path: Point[];
  /** Seconds it has been held up by scenery in its way. */
  held: number;
};

/** Stands the model on the open spot nearest to where it was placed and gives it its wandering ground. */
export function createRoam(placed: Point, reach: number, body: number, seed: number): Roam {
  const home = nearestFree(placed, body + 2) ?? { x: placed.x, y: placed.y };
  return { home, reach, body, seed, path: [], held: 0 };
}

function random(roam: Roam): number {
  let t = (roam.seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const length = (from: Point, path: Point[]) => path.reduce((sum, p, i) => { const a = path[i - 1] ?? from; return sum + Math.hypot(p.x - a.x, p.y - a.y); }, 0);

/** Picks the next spot to walk to and the way there. False when no spot could be found this time. */
export function planLeg(roam: Roam, from: Point): boolean {
  roam.held = 0;
  for (let n = 0; n < 16; n++) {
    const angle = random(roam) * Math.PI * 2, far = roam.reach * Math.sqrt(random(roam));
    const to = { x: roam.home.x + Math.cos(angle) * far, y: roam.home.y + Math.sin(angle) * far * .7 };
    if (!canStand(to.x, to.y, roam.body + 4) || Math.hypot(to.x - from.x, to.y - from.y) < 45) continue;
    const path = findPath(from, to, roam.body);
    if (!path || !path.length || length(from, path) > roam.reach * 3) continue;
    roam.path = path;
    return true;
  }
  roam.path = [];
  return false;
}

/** The corner to walk to now, dropping the ones already reached; null once the model has arrived. With `sight`, a corner
 * counts as reached only once the next one is in plain sight from where the model stands: a model that turns off early
 * (a wide `near`) must not cut the corner through the scenery the way went round. */
export function roamTarget(roam: Roam, at: Point, near = 3, sight = false): Point | null {
  while (roam.path.length > 1) {
    const p = roam.path[0], next = roam.path[1];
    if (!p || Math.hypot(p.x - at.x, p.y - at.y) >= near) break;
    if (sight && next && !clearLine(at, next, Math.max(2, roam.body - 3))) break;
    roam.path.shift();
  }
  return roam.path[0] ?? null;
}

/** True when the model may step to (x, y); a little closer to scenery than its planned way keeps. */
export const mayStep = (roam: Roam, x: number, y: number) => canStand(x, y, Math.max(2, roam.body - 3));

/** Called while scenery holds the model up: after a moment it looks for a fresh way to the same spot. */
export function heldUp(roam: Roam, at: Point, dt: number) {
  roam.held += dt;
  if (roam.held < .8) return;
  roam.held = 0;
  const goal = roam.path[roam.path.length - 1];
  const path = goal ? findPath(at, goal, roam.body) : null;
  if (path && path.length) roam.path = path; else planLeg(roam, at);
}
