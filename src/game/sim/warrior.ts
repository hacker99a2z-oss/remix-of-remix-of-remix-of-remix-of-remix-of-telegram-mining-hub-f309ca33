import { VIEW_ELEVATION } from './player';
import { createRoam, heldUp, mayStep, planLeg, roamTarget, type Roam } from './roam';
import { NO_SWING, type WarriorSwing } from '../warrior-pose';

// The warrior woman, in native map pixels. She walks about the lawn the owner circled and, at each stop,
// turns to face out of the map and strikes twice with her axe. There is no enemy yet: she cuts the air.
export const WARRIOR_HOME = { x: 710, y: 650 };
/** How far from the circled spot she wanders, and how far her feet keep from trees, bushes and walls, in map pixels. */
export const WARRIOR_ROAM = 115;
export const WARRIOR_BODY = 12;
/** Map pixels to one model unit: she is one unit tall. */
export const WARRIOR_HEIGHT = 65;
/** Ground covered by one full walk cycle (two steps) in model units; the pose plants the feet to this. */
export const WARRIOR_STRIDE_UNITS = .5;
const STRIDE = WARRIOR_STRIDE_UNITS * WARRIOR_HEIGHT;
/** Walking speed over the ground in map pixels a second: an easy walk of under two steps a second. */
export const WARRIOR_WALK = 26;
const ACCEL = 45, TURN = 5.5;
export const WARRIOR_PAUSE = 1.6;
export const WARRIOR_REST = 1.1;
export const WARRIOR_ATTACK_TIME = 2.3;
/** Fractions of one attack: axe back at WIND, slash lands at SLASH, overhead at OVER, chop lands at CHOP. */
export const WARRIOR_WIND = .22;
export const WARRIOR_SLASH = .33;
export const WARRIOR_FOLLOW = .42;
export const WARRIOR_OVER = .62;
export const WARRIOR_CHOP = .72;
export const WARRIOR_HOLD = .82;
/** Where she faces to strike: out of the map and a little to her left, so the whole blow shows. */
export const WARRIOR_DRILL_YAW = .5;

export type WarriorMode = 'patrol' | 'pause' | 'attack' | 'rest';
export type WarriorState = {
  x: number; y: number; yaw: number;
  /** Ground speed in map pixels a second. */
  speed: number;
  mode: WarriorMode; timer: number;
  /** Walk cycle angle, advanced by ground walked. */
  gait: number;
  /** Progress of the current attack, 0..1. */
  swing: number;
  /** Axe blows struck so far. */
  blows: number;
  roam: Roam;
};
export function createWarrior(): WarriorState {
  const roam = createRoam(WARRIOR_HOME, WARRIOR_ROAM, WARRIOR_BODY, 61);
  return { ...roam.home, yaw: WARRIOR_DRILL_YAW, speed: 0, mode: 'pause', timer: WARRIOR_PAUSE, gait: 0, swing: 0, blows: 0, roam };
}

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const part = (v: number, from: number, to: number) => (v - from) / (to - from);
const FLAT = Math.sin(VIEW_ELEVATION);

/** One attack as pose weights: a diagonal slash, then an overhead chop, stepping into both. */
export function warriorSwing(swing: number): WarriorSwing {
  if (swing <= 0 || swing >= 1) return NO_SWING;
  const w = { wind: 0, slash: 0, over: 0, chop: 0, lunge: 0 };
  // The blows speed up into their landing; raising the axe is gentle.
  if (swing < WARRIOR_WIND) w.wind = smooth(swing / WARRIOR_WIND);
  else if (swing < WARRIOR_SLASH) { const t = part(swing, WARRIOR_WIND, WARRIOR_SLASH) ** 2; w.wind = 1 - t; w.slash = t; }
  else if (swing < WARRIOR_FOLLOW) w.slash = 1;
  else if (swing < WARRIOR_OVER) { const t = smooth(part(swing, WARRIOR_FOLLOW, WARRIOR_OVER)); w.slash = 1 - t; w.over = t; }
  else if (swing < WARRIOR_CHOP) { const t = part(swing, WARRIOR_OVER, WARRIOR_CHOP) ** 2; w.over = 1 - t; w.chop = t; }
  else if (swing < WARRIOR_HOLD) w.chop = 1;
  else w.chop = 1 - smooth(part(swing, WARRIOR_HOLD, 1));
  w.lunge = swing < WARRIOR_HOLD ? smooth(part(swing, WARRIOR_WIND * .6, WARRIOR_SLASH)) : 1 - smooth(part(swing, WARRIOR_HOLD, 1));
  return w;
}

/** Turns toward `want` and returns how far off she still is. */
function turn(s: WarriorState, want: number, dt: number): number {
  const diff = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
  s.yaw += diff * (1 - Math.exp(-TURN * dt));
  return Math.abs(diff);
}

/** Advances her. Returns true on each step in which an axe blow lands: twice per attack. */
export function stepWarrior(s: WarriorState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05);
  if (s.mode === 'attack') {
    const before = s.swing;
    s.swing += dt / WARRIOR_ATTACK_TIME;
    s.speed = 0;
    const landed = [WARRIOR_SLASH, WARRIOR_CHOP].some(at => before < at && s.swing >= at);
    if (landed) s.blows += 1;
    if (s.swing >= 1) { s.swing = 0; s.mode = 'rest'; s.timer = WARRIOR_REST; }
    return landed;
  }
  if (s.mode === 'pause' || s.mode === 'rest') {
    s.speed = Math.max(0, s.speed - ACCEL * 2 * dt);
    s.timer -= dt;
    if (s.mode === 'pause') {
      const off = turn(s, WARRIOR_DRILL_YAW, dt);
      if (s.timer <= 0 && off < .12) { s.mode = 'attack'; s.swing = 0; }
    } else if (s.timer <= 0) { s.mode = 'patrol'; planLeg(s.roam, s); }
    return false;
  }
  const target = roamTarget(s.roam, s, 5);
  if (!target) { s.mode = 'pause'; s.timer = WARRIOR_PAUSE; return false; }
  const last = s.roam.path.length <= 1;
  // Distances on the ground: the map is seen from above at an angle, so up/down pixels count for more.
  const dx = target.x - s.x, dz = (target.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < .5) { s.roam.path = []; s.mode = 'pause'; s.timer = WARRIOR_PAUSE; return false; }
  const off = turn(s, Math.atan2(dx, dz), dt);
  // She turns first, sets off gently and eases up as she arrives.
  const want = WARRIOR_WALK * Math.max(0, Math.cos(Math.min(off * 1.4, Math.PI / 2))) * (last ? Math.min(1, .25 + far / 14) : 1);
  s.speed += Math.min(Math.max(want - s.speed, -ACCEL * 2 * dt), ACCEL * dt);
  const step = Math.min(far, s.speed * dt);
  const x = s.x + dx / far * step, y = s.y + dz / far * step * FLAT;
  if (step > 0 && !mayStep(s.roam, x, y)) { s.speed = 0; heldUp(s.roam, s, dt); return false; }
  s.x = x; s.y = y; s.roam.held = 0;
  s.gait += step / STRIDE * Math.PI * 2;
  return false;
}
