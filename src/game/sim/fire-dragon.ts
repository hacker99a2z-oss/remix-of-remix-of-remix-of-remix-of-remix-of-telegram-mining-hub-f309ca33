import { VIEW_ELEVATION } from './player';
import { dragonFlightAt, dragonFlightPath, type DragonFlightPath, type DragonFlightPlan } from './flight-path';
import type { DragonAir } from '../dragon-pose';
import { createRoam, heldUp, mayStep, planLeg, roamTarget, type Roam } from './roam';

// The fire dragon, in native map pixels. It prowls the palace lawn on all fours with its wings folded. At one stop it
// turns side on, fills its chest and breathes a long jet of fire; at the next it turns to the open sky, crouches, leaps
// and flies a round of the palace, beating and gliding, breathing fire from the air, and comes down where it left.
export const FIRE_DRAGON_HOME = { x: 690, y: 370 };
/** How far from its post it wanders, and how far its feet keep from trees, bushes and walls, in map pixels. */
export const FIRE_DRAGON_ROAM = 150;
export const FIRE_DRAGON_BODY = 14;
/** Map pixels to one model unit: it stands 1.32 units to its wing claws and is 2.4 long with its tail. */
export const FIRE_DRAGON_UNIT = 44;
/** Ground covered by one full walk cycle (each foot steps once) in model units; the pose plants the feet to this. */
export const FIRE_DRAGON_STRIDE_UNITS = .6;
const STRIDE = FIRE_DRAGON_STRIDE_UNITS * FIRE_DRAGON_UNIT;
/** Walking speed over the ground in map pixels a second: a heavy prowl. */
export const FIRE_DRAGON_WALK = 21;
const ACCEL = 22, TURN = 1.7;
/** Ground the feet cover for each radian turned, in map pixels: it steps round, it does not spin on planted feet. */
const TURN_ARM = 20;
/** Seconds it stands at a stop before breathing fire, turning side on, and after it. */
export const FIRE_DRAGON_PAUSE = 1.2;
export const FIRE_DRAGON_REST = 1.6;
/** Seconds one fire breath takes, from rearing up to settling again. */
export const FIRE_DRAGON_BREATH = 6.4;
/** Where it faces to breathe fire: side on and a little toward the viewer, so the whole flame shows. It alternates sides. */
export const FIRE_DRAGON_AIM = 1.15;

/** Map pixels it is drawn higher for each model unit it flies up. */
export const FIRE_DRAGON_RISE = FIRE_DRAGON_UNIT * Math.cos(35 * Math.PI / 180);
/** The round it flies, all inside the boundary wall: off over the north lawn, past the palace front, down the west side,
 * along the south lawn and in from the east. */
export const FIRE_DRAGON_FLIGHT: DragonFlightPlan = {
  route: [{ x: 590, y: 225 }, { x: 440, y: 178 }, { x: 290, y: 225 }, { x: 185, y: 350 }, { x: 240, y: 510 }, { x: 400, y: 610 }, { x: 590, y: 630 }, { x: 760, y: 575 }, { x: 838, y: 455 }],
  cruise: 3.1, clear: 22, rise: FIRE_DRAGON_RISE, ends: { height: 1, over: 190 },
};
export const FIRE_DRAGON_FLY_SPEED = 78;
/** Seconds from standing to flying, the moment in it at which it leaps, and how hard, in model units a second. */
export const FIRE_DRAGON_TAKEOFF = 2.5;
const LEAP_AT = 1.05, LEAP = 2.3;
/** Seconds of flight it looks ahead for scenery to climb over, on top of the time its climb lags behind. */
const LOOK_AHEAD = .5;
/** Seconds on the ground to take up the landing, fold its wings and settle. */
export const FIRE_DRAGON_SETTLE = 2.1;
/** The parts of the round over which it breathes fire. */
const STRAFE = [[.1, .2], [.66, .8]] as const;
/** Wing beats a second: slow and heavy on the way, quicker while it hangs from its wings. */
const BEAT_FLY = 1.25, BEAT_HOVER = 1.9;

export type FireDragonMode = 'patrol' | 'pause' | 'breath' | 'rest' | 'takeoff' | 'fly' | 'land' | 'settle';
export type FireDragonState = {
  x: number; y: number; yaw: number;
  /** Ground speed in map pixels a second. */
  speed: number;
  mode: FireDragonMode; timer: number;
  /** Walk cycle angle, advanced by ground walked and by stepping round a turn. */
  gait: number;
  /** How fast the feet are stepping, in map pixels of foot travel a second (walking plus turning). */
  stepping: number;
  /** Share of that stepping that carries the body forward, 0 turning on the spot to 1 walking straight. */
  travel: number;
  /** Progress of the current fire breath, 0..1. */
  breath: number;
  /** How far the tail swings behind a turn, in radians over its whole length (a damped spring), and its speed. */
  tail: number; tailVel: number;
  /** Fire breaths finished so far. */
  breaths: number;
  /** What it does at its next stop. */
  next: 'fly' | 'breath';
  /** Height of the feet above the ground in model units, and how fast that changes. */
  height: number; rise: number;
  /** The round it is flying and how far along it is, in map pixels. */
  path: DragonFlightPath | null; along: number;
  /** Wing beat angle, 0 at the top, and how strongly it is beating. */
  beat: number; flap: number;
  /** The body's tilt: nose down, left side up; and how sharply it is turning to its left, in radians a second. */
  pitch: number; roll: number; veer: number;
  /** How far its legs reach down to land, and how hard it is breathing fire from the air, 0..1. */
  reach: number; blaze: number;
  /** Flights finished so far. */
  flights: number;
  /** Its wandering: the open spot it is walking to and the way there round the scenery. */
  roam: Roam;
};
export function createFireDragon(): FireDragonState {
  const roam = createRoam(FIRE_DRAGON_HOME, FIRE_DRAGON_ROAM, FIRE_DRAGON_BODY, 211);
  return { ...roam.home, yaw: FIRE_DRAGON_AIM, speed: 0, mode: 'pause', timer: FIRE_DRAGON_PAUSE, gait: 0, stepping: 0, travel: 1, breath: 0, tail: 0, tailVel: 0, breaths: 0, next: 'fly',
    height: 0, rise: 0, path: null, along: 0, beat: 0, flap: 0, pitch: 0, roll: 0, veer: 0, reach: 0, blaze: 0, flights: 0, roam };
}

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const FLAT = Math.sin(VIEW_ELEVATION), TAU = Math.PI * 2;

export type FireDragonShow = {
  /** Lifts the chest and neck. */ rear: number;
  /** Wing beat strength and its angle. */ flap: number; beat: number;
  /** Opens the jaws. */ roar: number;
  spread: number;
  /** 0 on the ground to 1 clear of it. */ lift: number;
  /** Sinks on its legs. */ crouch: number;
  /** How hard the flame blows, 0 none to 1 full. */
  fire: number;
  air: DragonAir;
};
/** What the body does at this moment, as weights for the pose. */
export function fireDragonShow(s: FireDragonState): FireDragonShow {
  const on = (v: number) => [v, v] as const, lift = smooth(s.height / .6);
  const show: FireDragonShow = { rear: 0, flap: 0, beat: s.beat, roar: 0, spread: 1, lift, crouch: 0, fire: 0, air: { pitch: s.pitch, roll: s.roll, height: s.height, fore: 0, hind: 0, reach: s.reach, stretch: 0, look: 0, aim: 0, coil: 0, wing: { open: on(0), flap: s.flap, raise: 0, shake: 0 } } };
  const air = show.air;
  if (s.mode === 'breath') {
    // It dips and draws its neck back to fill its chest, wings rising; the head strikes forward as the flame bursts out,
    // sweeps slowly from side to side while it burns, and sinks as the last of it dies.
    const d = s.breath, fire = smooth((d - .27) / .05) * (1 - smooth((d - .76) / .08)), held = smooth((d - .05) / .17) * (1 - smooth((d - .84) / .14));
    show.fire = fire; show.rear = held;
    show.roar = smooth((d - .24) / .05) * (1 - smooth((d - .82) / .08));
    show.crouch = .8 * smooth(d / .08) * (1 - smooth((d - .1) / .12)) + .35 * fire;
    air.coil = smooth((d - .04) / .17) * (1 - smooth((d - .25) / .055));
    air.stretch = .5 * fire;
    air.aim = .12 * fire + .08 * fire * Math.sin(d * 17);
    air.look = .34 * fire * Math.sin((d - .27) * 13);
    air.wing = { open: on(.86 * held), flap: 0, raise: held, shake: fire };
    return show;
  }
  if (s.mode === 'takeoff') {
    // The wings open and go up, it sinks low under them, then the hind legs throw it off the ground on the first downstroke.
    const t = s.timer, gather = smooth((t - .45) / .4) * (1 - smooth((t - LEAP_AT) / .16));
    show.crouch = 1.7 * gather;
    air.coil = .5 * gather;
    air.wing = { open: on(smooth(t / .65)), flap: s.flap, raise: .5 * smooth(t / .6) * (1 - smooth((t - LEAP_AT) / .3)), shake: 0 };
  } else if (s.mode === 'settle') {
    // The legs give under its weight, it straightens, holds its wings a moment and folds them away.
    const t = s.timer;
    show.crouch = 1.5 * smooth(t / .16) * (1 - smooth((t - .2) / .55));
    air.wing = { open: on(1 - smooth((t - .5) / 1.05)), flap: s.flap, raise: .55 * (1 - smooth((t - .35) / .8)), shake: 0 };
  } else if (s.mode === 'fly' || s.mode === 'land') {
    // Banking, it draws the inside wing in a little.
    const tuck = Math.min(.22, Math.abs(s.roll) * .35);
    air.wing = { open: [1 - (s.roll < 0 ? tuck : 0), 1 - (s.roll > 0 ? tuck : 0)], flap: s.flap, raise: .5 * s.reach, shake: 0 };
    show.fire = s.blaze; show.roar = smooth(s.blaze * 3);
    air.aim = .42 * s.blaze;
  }
  if (s.height > 0) {
    // Its feet stay down until the leap has straightened the legs; coming down, all four reach for the ground.
    const up = s.mode === 'land' ? .03 : .1;
    air.hind = smooth((s.height - up) / .3); air.fore = smooth((s.height - up * .3) / .2);
    air.stretch = smooth((s.height - .5) / .9) * (1 - .8 * s.reach);
    air.look = Math.max(-.6, Math.min(.6, s.veer * .4)) * lift;
  }
  return show;
}
/** Picks its next stop; where the lawn is tight it looks a few times before it gives up and stays where it is. */
function setOff(s: FireDragonState) { for (let n = 0; n < 6 && !planLeg(s.roam, s); n++); }
/** The side it turns to for its next breath. */
const aim = (s: FireDragonState) => s.breaths % 2 ? -FIRE_DRAGON_AIM : FIRE_DRAGON_AIM;

/** The way its round sets off from where it stands. */
function outward(s: FireDragonState) {
  if (s.speed > 0 || !s.path) s.path = dragonFlightPath(s, FIRE_DRAGON_FLIGHT);
  const start = dragonFlightAt(s.path, 6);
  return Math.atan2(start.dx, start.dy / FLAT);
}

/** Turns toward `want`, stepping the feet round, and returns how far it turned. */
function turn(s: FireDragonState, want: number, dt: number): number {
  const diff = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
  const by = diff * (1 - Math.exp(-TURN * dt));
  s.yaw += by;
  return Math.abs(by);
}

/** Advances the walk cycle by the ground walked and the ground the feet cover turning. */
function stepFeet(s: FireDragonState, walked: number, turned: number, dt: number) {
  const round = turned * TURN_ARM, total = walked + round;
  s.gait += total / STRIDE * Math.PI * 2;
  if (dt > 0) s.stepping += (total / dt - s.stepping) * (1 - Math.exp(-10 * dt));
  if (total > 1e-6) s.travel += (walked / total - s.travel) * (1 - Math.exp(-8 * dt));
}

// The tail trails a turn: it is pulled toward the side the body is turning away from and swings back past the middle.
const TAIL_DRAG = .55, TAIL_MAX = .8, TAIL_SPRING = 5.2, TAIL_DAMPING = .34;

/** Advances the dragon. Returns true on the single step in which a fire breath ends. */
export function stepFireDragon(s: FireDragonState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05), yaw = s.yaw;
  const done = advance(s, dt);
  if (dt > 0) {
    const rate = Math.atan2(Math.sin(s.yaw - yaw), Math.cos(s.yaw - yaw)) / dt;
    const want = Math.min(TAIL_MAX, Math.max(-TAIL_MAX, -rate * TAIL_DRAG));
    s.tailVel += (TAIL_SPRING * TAIL_SPRING * (want - s.tail) - 2 * TAIL_DAMPING * TAIL_SPRING * s.tailVel) * dt;
    s.tail += s.tailVel * dt;
  }
  return done;
}

/** Beats the wings and tilts the body to suit how it is moving; on the ground everything eases back to level. */
function steer(s: FireDragonState, dt: number, turned: number, flap: number, pitch: number) {
  const ease = (rate: number) => 1 - Math.exp(-rate * dt);
  s.veer += ((dt > 0 ? turned / dt : 0) - s.veer) * ease(4);
  s.flap += (flap - s.flap) * ease(flap > s.flap ? 6 : 2.6);
  s.pitch += (pitch - s.pitch) * ease(3.2);
  // It leans into a turn: turning left the left wing goes down.
  const lean = s.height > .3 ? Math.max(-.62, Math.min(.62, -s.veer * .62)) : 0;
  s.roll += (lean - s.roll) * ease(3);
}

/** Moves along the round and up or down toward the height it asks for a moment ahead. */
function fly(s: FireDragonState, path: DragonFlightPath, dt: number, pace: number, gain: number) {
  const here = dragonFlightAt(path, s.along), yaw = s.yaw;
  const want = Math.atan2(here.dx, here.dy / FLAT), off = Math.abs(Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)));
  s.yaw += Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)) * (1 - Math.exp(-2.6 * dt));
  // It climbs for the highest thing on the stretch just ahead, so it is up there before it arrives and does not sink
  // again until it is past; with a steep climb still to make it holds back and gains height first.
  const reach = s.speed * (2 / gain + LOOK_AHEAD);
  let need = Math.max(here.height, dragonFlightAt(path, s.along + reach).height);
  for (let d = 6; d < reach; d += 6) need = Math.max(need, dragonFlightAt(path, s.along + d).height);
  const steep = Math.min(1, Math.max(.06, 1 - (need - s.height - .25) / .9));
  const aim = pace * Math.max(.2, Math.cos(Math.min(off, Math.PI / 2))) * steep;
  s.speed += Math.min(Math.max(aim - s.speed, -55 * dt), 42 * dt);
  s.along = Math.min(path.length, s.along + s.speed * dt);
  const at = dragonFlightAt(path, s.along);
  s.x = at.x; s.y = at.y;
  s.rise += (gain * gain * (need - s.height) - 2 * gain * s.rise) * dt;
  s.height = Math.max(0, s.height + s.rise * dt);
  return Math.atan2(Math.sin(s.yaw - yaw), Math.cos(s.yaw - yaw));
}

function airborne(s: FireDragonState, dt: number): boolean {
  const path = s.path ??= dragonFlightPath(s, FIRE_DRAGON_FLIGHT);
  s.stepping = 0;
  s.timer += dt;
  if (s.mode === 'takeoff') {
    // The wings wait at the top of the beat until it leaps.
    if (s.timer < LEAP_AT) {
      s.beat = 0; s.speed = 0;
      steer(s, dt, 0, smooth(s.timer / .7), .1 * smooth((s.timer - .4) / .4));
      return false;
    }
    if (s.height === 0) s.rise = LEAP;
    s.beat += dt * BEAT_HOVER * TAU;
    steer(s, dt, fly(s, path, dt, FIRE_DRAGON_FLY_SPEED * .7, 2.4), 1, -.62);
    if (s.timer >= FIRE_DRAGON_TAKEOFF) { s.mode = 'fly'; s.timer = 0; }
    return false;
  }
  if (s.mode === 'fly') {
    const left = path.length - s.along, round = s.along / path.length;
    const turned = fly(s, path, dt, Math.min(FIRE_DRAGON_FLY_SPEED, 20 + left * .42), 2.4);
    const blazing = STRAFE.some(([from, to]) => round > from && round < to);
    s.blaze += ((blazing ? 1 : 0) - s.blaze) * (1 - Math.exp(-6 * dt));
    if (s.blaze < .002) s.blaze = 0;
    const slow = 1 - Math.min(1, s.speed / (FIRE_DRAGON_FLY_SPEED * .8));
    // It beats to climb and to gather speed, glides on set wings in between, and brakes with them as it comes in.
    const work = s.rise > .3 || slow > .2 || left < 170, stroke = work ? 1 : blazing ? .12 : s.timer % 5 < 2.5 ? .85 : .05;
    s.beat += dt * (BEAT_FLY + (BEAT_HOVER - BEAT_FLY) * Math.min(1, slow * 1.4)) * TAU;
    const climb = Math.atan2(s.rise * FIRE_DRAGON_UNIT, Math.max(30, s.speed));
    steer(s, dt, turned, stroke, Math.max(-.7, Math.min(.35, -climb * .8 - .55 * slow - .04)));
    s.reach += ((left < 95 ? 1 : 0) - s.reach) * (1 - Math.exp(-3 * dt));
    if (left < 1) { s.mode = 'land'; s.timer = 0; s.blaze = 0; }
    return false;
  }
  // Down the last stretch on braking wings, nose high, hind feet first.
  s.speed = 0;
  s.beat += dt * BEAT_HOVER * TAU;
  s.reach += (1 - s.reach) * (1 - Math.exp(-4 * dt));
  const want = -Math.min(.95, .32 + s.height * .9);
  s.rise += (want - s.rise) * (1 - Math.exp(-5 * dt));
  s.height = Math.max(0, s.height + s.rise * dt);
  steer(s, dt, 0, .8, s.height > .25 ? -.5 : -.12);
  if (s.height > 0) return false;
  s.rise = 0; s.mode = 'settle'; s.timer = 0; s.path = null; s.flights += 1;
  return false;
}

function advance(s: FireDragonState, dt: number): boolean {
  if (s.mode === 'takeoff' || s.mode === 'fly' || s.mode === 'land') return airborne(s, dt);
  s.blaze = 0; s.reach *= Math.exp(-5 * dt);
  steer(s, dt, 0, 0, 0);
  if (s.mode === 'settle') {
    s.timer += dt; s.speed = 0; stepFeet(s, 0, 0, dt);
    // The last beat finishes as the wings close.
    s.beat += dt * BEAT_HOVER * TAU * Math.min(1, s.flap * 2);
    if (s.timer >= FIRE_DRAGON_SETTLE) { s.mode = 'patrol'; setOff(s); }
    return false;
  }
  if (s.mode === 'breath') {
    s.breath += dt / FIRE_DRAGON_BREATH;
    s.speed = 0; stepFeet(s, 0, 0, dt);
    if (s.breath < 1) return false;
    s.breath = 0; s.breaths += 1; s.next = 'fly'; s.mode = 'rest'; s.timer = FIRE_DRAGON_REST;
    return true;
  }
  if (s.mode === 'pause' || s.mode === 'rest') {
    s.speed -= Math.min(s.speed, ACCEL * 2 * dt);
    const walked = s.speed * dt;
    const cx = s.x + Math.sin(s.yaw) * walked, cy = s.y + Math.cos(s.yaw) * walked * FLAT;
    if (mayStep(s.roam, cx, cy)) { s.x = cx; s.y = cy; } else s.speed = 0;
    s.timer -= dt;
    if (s.mode === 'pause') {
      const to = s.next === 'fly' ? outward(s) : aim(s), off = Math.atan2(Math.sin(to - s.yaw), Math.cos(to - s.yaw));
      stepFeet(s, walked, turn(s, to, dt), dt);
      // It breathes fire or takes off only once it stands still and faces the right way.
      if (s.timer <= 0 && Math.abs(off) < .1 && s.stepping < 1.5) {
        if (s.next === 'fly') { s.mode = 'takeoff'; s.timer = 0; s.along = 0; s.next = 'breath'; } else { s.mode = 'breath'; s.breath = 0; }
      }
    } else {
      stepFeet(s, walked, 0, dt);
      if (s.timer <= 0) { s.mode = 'patrol'; setOff(s); }
    }
    return false;
  }
  const target = roamTarget(s.roam, s, 7, true);
  if (!target) { s.mode = 'pause'; s.timer = FIRE_DRAGON_PAUSE; return false; }
  const last = s.roam.path.length <= 1;
  // Distances on the ground: the map is seen from above at an angle, so up/down pixels count for more.
  const dx = target.x - s.x, dz = (target.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < .6) {
    // Standing on a corner of its way it goes on to the next one; at the end of the way it stops.
    if (!last) { s.roam.path.shift(); return false; }
    s.roam.path = []; s.mode = 'pause'; s.timer = FIRE_DRAGON_PAUSE; return false;
  }
  const want = Math.atan2(dx, dz), off = Math.abs(Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)));
  const turned = turn(s, want, dt);
  // It walks where it faces, so it comes round in an arc: slowly while far off line, easing up as it arrives.
  const pace = FIRE_DRAGON_WALK * Math.max(.12, Math.cos(Math.min(off * 1.3, Math.PI / 2))) * (last ? Math.min(1, .25 + far / 10) : 1);
  s.speed += Math.min(Math.max(pace - s.speed, -ACCEL * 2 * dt), ACCEL * dt);
  // Close in and nearly on line it finishes straight onto the mark instead of circling it.
  const walked = Math.min(far, s.speed * dt), direct = far < 4 || off < .12;
  const hx = direct ? dx / far : Math.sin(s.yaw), hz = direct ? dz / far : Math.cos(s.yaw);
  // It never steps onto a tree, a bush or a wall: where its arc would, it goes straight for the corner instead,
  // and held up even so it stands, keeps turning and looks for another way.
  let x = s.x + hx * walked, y = s.y + hz * walked * FLAT;
  if (!mayStep(s.roam, x, y)) { x = s.x + dx / far * walked; y = s.y + dz / far * walked * FLAT; }
  // Brushing scenery it slides along it rather than stopping dead against it.
  if (walked > 0 && !mayStep(s.roam, x, y)) {
    if (mayStep(s.roam, x, s.y) && Math.abs(x - s.x) > 1e-4) y = s.y; else if (mayStep(s.roam, s.x, y) && Math.abs(y - s.y) > 1e-4) x = s.x;
  }
  if (walked > 0 && !mayStep(s.roam, x, y)) { s.speed = 0; stepFeet(s, 0, turned, dt); heldUp(s.roam, s, dt); return false; }
  s.x = x; s.y = y; s.roam.held = 0;
  stepFeet(s, walked, turned, dt);
  return false;
}
