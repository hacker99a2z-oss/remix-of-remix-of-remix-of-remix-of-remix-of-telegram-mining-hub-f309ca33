import { VIEW_ELEVATION } from './player';

// The horned reaper on the battleground's open dirt, in native map pixels. It stands on the four spear-tipped
// rods that hang from its waist and walks on them forward, to its left, back and to its right, always facing out
// of the map, so four legs of the way bring it home again. After each it attacks, in turn: a slanting chop from
// above, its back bones round both sides into a stab, and a leap off the pressed-down rods with the scythe in
// both hands. With no enemy it shows both leaps by turns.
export const REAPER_HOME = { x: 1800, y: 770 };
/** Map pixels per model unit: it is 1.9 units to the horns, so it stands about 80 px high under its wings. */
export const REAPER_UNIT = 42;
/** Turned a little to the left of straight out of the map, so the scythe and both wings show. */
export const REAPER_YAW = -.35;
/** Length of one walk and its top speed, in model units over the ground. */
export const REAPER_WALK = 1.7;
export const REAPER_SPEED = .8;
const ACCEL = 1.6;
/** Seconds it stands before and after an attack. */
export const REAPER_PAUSE = .35;
export const REAPER_REST = .6;

export type ReaperAttack = 'chop' | 'claws' | 'leapUp' | 'leapDown';
/** Where its enemy is: up in the air, on the ground, or nowhere. */
export type ReaperEnemy = 'air' | 'ground' | null;
export const REAPER_WALKS = ['forward', 'left', 'back', 'right'] as const;
export type ReaperWalk = typeof REAPER_WALKS[number];
/** Each walk's way in its own frame: x to its left, z ahead of it. */
export const REAPER_WAYS: Record<ReaperWalk, { x: number; z: number }> = {
  forward: { x: 0, z: 1 }, left: { x: 1, z: 0 }, back: { x: 0, z: -1 }, right: { x: -1, z: 0 },
};
/** Seconds each attack takes, and the moment in it that lands (each of the back bones' three pairs has its own). */
export const REAPER_ATTACK_TIME: Record<ReaperAttack, number> = { chop: 1.6, claws: 2.5, leapUp: 2.6, leapDown: 2.6 };
export const REAPER_HITS: Record<ReaperAttack, readonly number[]> = { chop: [.88], claws: [1.18, 1.4, 1.62], leapUp: [1.3], leapDown: [1.66] };

/** The leap, in seconds: the rods press down, spring straight, it rises, hangs, falls and lands bent. */
export const REAPER_LEAP = { pressed: .4, spring: .6, off: .7, top: 1.1, fall: 1.42, land: 1.66, up: 1.95, over: 2.45 } as const;
/** How high it leaps, in model units. */
export const REAPER_HEIGHT = 1.2;

// Its rods in this order; opposite pairs step together. Where each one stands, in its own frame.
export const REAPER_FEET = [{ x: .4, z: .62 }, { x: -.4, z: .62 }, { x: .82, z: -.12 }, { x: -.82, z: -.12 }] as const;
const PAIRS = [[0, 3], [1, 2]] as const;
const STEP_TIME = .24, STEP_HEIGHT = .2, STEP_AT = .1;

export type ReaperFoot = { /** Over the ground from home, in model units. */ x: number; z: number; lift: number; fromX: number; fromZ: number };
export type ReaperState = {
  /** Its spot on the map in native px, and from home over the ground in model units. */
  x: number; y: number; gx: number; gz: number;
  speed: number;
  mode: 'walk' | 'pause' | 'attack' | 'rest';
  walk: ReaperWalk; attack: ReaperAttack;
  /** Seconds into the attack, or left of a stop. */
  timer: number;
  /** How far of this walk is done. */
  gone: number;
  turn: number; leaps: number;
  enemy: ReaperEnemy;
  /** Height over the ground in model units, and how far the rods are pressed down, 0..1. */
  alt: number; press: number;
  feet: ReaperFoot[];
  /** The pair in the air and how far through its step, or -1. */
  stepping: number; stepped: number;
  hits: number;
};

const COS = Math.cos(REAPER_YAW), SIN = Math.sin(REAPER_YAW), FLAT = Math.sin(VIEW_ELEVATION);
/** From its own frame to the ground. */
const out = (x: number, z: number) => ({ x: x * COS + z * SIN, z: z * COS - x * SIN });
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export function createReaper(): ReaperState {
  return {
    ...REAPER_HOME, gx: 0, gz: 0, speed: 0, mode: 'pause', walk: 'right', attack: 'chop', timer: 1, gone: 0, turn: 0, leaps: 0, enemy: null, alt: 0, press: 0,
    feet: REAPER_FEET.map(f => { const p = out(f.x, f.z); return { ...p, lift: 0, fromX: p.x, fromZ: p.z }; }), stepping: -1, stepped: 0, hits: 0,
  };
}

/** The leap that suits the enemy: up at one in the air, down on one on the ground, by turns when there is none. */
export function reaperLeap(enemy: ReaperEnemy, leaps: number): ReaperAttack {
  if (enemy) return enemy === 'air' ? 'leapUp' : 'leapDown';
  return leaps % 2 ? 'leapDown' : 'leapUp';
}

/** Height and press of the rods, `t` seconds into a leap. */
export function reaperLeapAt(t: number): { alt: number; press: number } {
  const k = REAPER_LEAP;
  if (t < k.spring) return { alt: 0, press: smooth(t / k.pressed) };
  if (t < k.off) return { alt: 0, press: 1 - ((t - k.spring) / (k.off - k.spring)) ** 2 };
  if (t < k.top) return { alt: REAPER_HEIGHT * (1 - (1 - (t - k.off) / (k.top - k.off)) ** 2), press: 0 };
  if (t < k.fall) return { alt: REAPER_HEIGHT, press: 0 };
  if (t < k.land) return { alt: REAPER_HEIGHT * (1 - ((t - k.fall) / (k.land - k.fall)) ** 2), press: 0 };
  if (t < k.up) return { alt: 0, press: .85 * smooth((t - k.land) / .1) };
  return { alt: 0, press: .85 * (1 - smooth((t - k.up) / (k.over - k.up))) };
}

/** Puts down and lifts the rods: a planted one never slides; a pair steps when the body has left it behind. */
function stepFeet(s: ReaperState, dt: number) {
  const way = REAPER_WAYS[s.walk], ahead = s.mode === 'walk' ? s.speed * STEP_TIME * 1.1 : 0;
  const homes = REAPER_FEET.map(f => { const p = out(f.x + way.x * ahead, f.z + way.z * ahead); return { x: s.gx + p.x, z: s.gz + p.z }; });
  const off = (i: number) => { const f = s.feet[i], h = homes[i]; return f && h ? Math.hypot(h.x - f.x, h.z - f.z) : 0; };
  if (s.stepping < 0) {
    const worst = PAIRS.map(p => Math.max(...p.map(off))), next = (worst[1] ?? 0) > (worst[0] ?? 0) ? 1 : 0;
    if ((worst[next] ?? 0) < (s.mode === 'walk' ? STEP_AT : .03)) return;
    s.stepping = next; s.stepped = 0;
    for (const i of PAIRS[next] ?? []) { const f = s.feet[i]; if (f) { f.fromX = f.x; f.fromZ = f.z; } }
  }
  s.stepped = Math.min(1, s.stepped + dt / STEP_TIME);
  const k = smooth(s.stepped);
  for (const i of PAIRS[s.stepping] ?? []) {
    const f = s.feet[i], h = homes[i];
    if (!f || !h) continue;
    f.x = f.fromX + (h.x - f.fromX) * k; f.z = f.fromZ + (h.z - f.fromZ) * k;
    f.lift = s.stepped < 1 ? STEP_HEIGHT * Math.sin(Math.PI * s.stepped) : 0;
  }
  if (s.stepped >= 1) s.stepping = -1;
}

/** Advances the reaper. Returns true on each single step in which a strike lands. */
export function stepReaper(s: ReaperState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05);
  if (s.mode === 'attack') {
    const before = s.timer;
    s.timer += dt;
    if (s.attack === 'leapUp' || s.attack === 'leapDown') Object.assign(s, reaperLeapAt(s.timer));
    const landed = REAPER_HITS[s.attack].some(hit => before < hit && s.timer >= hit);
    if (landed) s.hits += 1;
    if (s.timer >= REAPER_ATTACK_TIME[s.attack]) { s.mode = 'rest'; s.timer = REAPER_REST; s.alt = s.press = 0; }
    return landed;
  }
  if (s.mode === 'walk') {
    const left = REAPER_WALK - s.gone;
    s.speed = Math.min(REAPER_SPEED, s.speed + ACCEL * dt, Math.sqrt(2 * ACCEL * Math.max(0, left)) + .02);
    const go = Math.min(left, s.speed * dt), way = REAPER_WAYS[s.walk], p = out(way.x * go, way.z * go);
    s.gone += go; s.gx += p.x; s.gz += p.z;
    s.x = REAPER_HOME.x + s.gx * REAPER_UNIT; s.y = REAPER_HOME.y + s.gz * REAPER_UNIT * FLAT;
    if (s.gone >= REAPER_WALK - 1e-6) { s.mode = 'pause'; s.timer = REAPER_PAUSE; s.speed = 0; }
  } else {
    s.timer -= dt;
    if (s.timer <= 0 && s.stepping < 0) {
      if (s.mode === 'rest') {
        s.walk = REAPER_WALKS[s.turn % 4] ?? 'forward'; s.turn += 1;
        s.mode = 'walk'; s.gone = 0;
      } else {
        const kind = s.turn % 3;
        s.attack = kind === 0 ? 'chop' : kind === 1 ? 'claws' : reaperLeap(s.enemy, s.leaps++);
        s.mode = 'attack'; s.timer = 0;
        return false;
      }
    }
  }
  stepFeet(s, dt);
  return false;
}
