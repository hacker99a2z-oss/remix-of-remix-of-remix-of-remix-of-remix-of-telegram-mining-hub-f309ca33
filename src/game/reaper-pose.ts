import { add, cross, len, mul, sub, unit, type Vec } from './pose-math';
import { REAPER_FEET, REAPER_HEIGHT, REAPER_HITS, REAPER_LEAP, REAPER_SPEED, REAPER_WAYS, REAPER_YAW, type ReaperState } from './sim/reaper';

// The reaper's body as pure maths, in its own frame (x to its left, y up, z ahead, model units): where its rods
// stand, where the scythe lies, how far its back bones have come round. reaper-rig.ts bends the skeleton to it,
// on top of the owner's own Idle clip, which shows through wherever a weight here is 0.
export type ReaperPose = {
  /** Height of the body over where Idle floats it. */
  lift: number;
  /** Lean forward and to its left, radians. */
  pitch: number; bank: number;
  /** Where the chest faces (0 is straight ahead) and how far it is taken there from Idle's own twist. */
  torso: number; square: number;
  /** Bow of the back during a strike, radians. */
  bow: number;
  feet: Vec[];
  /** How far the cloak's hem is thrown out, 0..1. */
  flare: number;
  scythe: { /** 0 leaves it to Idle. */ hold: number; /** The left hand's own share. */ left: number; /** From between the shoulders. */ grip: Vec; shaft: Vec; blade: Vec };
  claws: { /** Drawn back and up. */ gather: number; /** Round from behind to the front. */ sweep: number; /** Each pair's stab. */ jab: [number, number, number] };
};

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const blend = (a: Vec, b: Vec, k: number): Vec => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** Rises from t0 to t1 and falls from t2 to t3. */
const hump = (t: number, t0: number, t1: number, t2: number, t3: number) => smooth((t - t0) / (t1 - t0)) * (1 - smooth((t - t2) / (t3 - t2)));
/** A swing that starts slowly and is fastest where it lands. */
const swing = (t: number, from: number, hit: number) => clamp((t - from) / (hit - from)) ** 2;

/** The scythe in a swing: the shaft turns in the plane of `ahead` and `over`, and the blade leads the way it turns. */
function turned(ahead: Vec, over: Vec, angle: number, way: 1 | -1): { shaft: Vec; blade: Vec } {
  const a = unit(ahead), o = unit(sub(over, mul(a, over[0] * a[0] + over[1] * a[1] + over[2] * a[2]))), c = Math.cos(angle), s = Math.sin(angle);
  return { shaft: add(mul(a, c), mul(o, s)), blade: mul(add(mul(a, -s), mul(o, c)), way) };
}

/** How far it stands below Idle's floating height, and how much further the rods let it down when pressed. */
const STAND = -.13, PRESS = -.36;

export function reaperPose(s: ReaperState, time: number): ReaperPose {
  const t = s.timer, attack = s.mode === 'attack' ? s.attack : null, way = REAPER_WAYS[s.walk], go = s.mode === 'walk' ? s.speed / REAPER_SPEED : 0;
  const cos = Math.cos(REAPER_YAW), sin = Math.sin(REAPER_YAW), air = smooth(s.alt / .4);
  const pose: ReaperPose = {
    lift: STAND + s.alt + PRESS * s.press + go * .025 * Math.sin(time * 13), pitch: way.z * go * .12, bank: way.x * go * .1, torso: 0, square: 0, bow: 0, flare: .25 * s.press,
    feet: s.feet.map((f, i): Vec => {
      const dx = f.x - s.gx, dz = f.z - s.gz, home = REAPER_FEET[i] ?? { x: 0, z: 0 };
      // In the air the rods hang together under it, swaying.
      const hang: Vec = [home.x * .62, s.alt - .12 + .05 * Math.sin(time * 7 + i * 1.7), home.z * .6 - .1];
      return blend([dx * cos - dz * sin, f.lift, dx * sin + dz * cos], hang, air);
    }),
    scythe: { hold: 0, left: 0, grip: [0, 0, .3], shaft: [-1, 0, 0], blade: [0, -1, 0] },
    claws: { gather: 0, sweep: 0, jab: [0, 0, 0] },
  };
  if (attack === 'chop') {
    const hit = REAPER_HITS.chop[0] ?? 0, k = swing(t, .58, hit), hold = hump(t, 0, .5, 1.08, 1.6);
    // From over its right shoulder down to its left, on a slant.
    pose.scythe = { hold, left: 0, grip: blend([-.24, .34, .02], [.04, -.22, .36], k), ...turned([.3, 0, 1], [-.5, 1, 0], mix(2.25, -.12, k), -1) };
    pose.square = hold; pose.torso = mix(-.5, .3, k); pose.bow = hold * mix(-.16, .3, k); pose.lift -= hold * k * .08;
  } else if (attack === 'claws') {
    // Each pair draws back a little, then shoots out.
    const jab = (n: number) => { const hit = REAPER_HITS.claws[n] ?? 0; return swing(t, hit - .14, hit) * (1 - smooth((t - hit - .12) / .5)) - .15 * hump(t, hit - .4, hit - .16, hit - .14, hit - .08); };
    pose.claws = { gather: hump(t, 0, .42, .5, .95), sweep: hump(t, .4, 1.02, 1.9, 2.5), jab: [jab(0), jab(1), jab(2)] };
    pose.bow = hump(t, .1, .45, .6, .9) * -.12 + hump(t, .8, 1.15, 1.8, 2.3) * .14;
    pose.square = hump(t, .3, .9, 1.8, 2.4) * .7;
  } else if (attack === 'leapUp') {
    const hit = REAPER_HITS.leapUp[0] ?? 0, k = swing(t, 1, hit), hold = hump(t, .1, REAPER_LEAP.spring, 1.5, 2.2);
    // From low on its right, up through the front and over: the blade climbs into whatever is above.
    pose.scythe = { hold, left: hold, grip: blend([-.14, -.3, .26], [.02, .3, .24], k), ...turned([-.85, -.35, .3], [.1, .78, .62], mix(-.1, 1.95, k), 1) };
    pose.square = hold; pose.torso = mix(-.6, .25, k); pose.bow = hold * mix(.16, -.24, k);
  } else if (attack === 'leapDown') {
    const hit = REAPER_HITS.leapDown[0] ?? 0, k = swing(t, 1.4, hit), hold = hump(t, .1, 1, 1.98, 2.55);
    // Up behind its head on the way up, then straight down with its whole weight as it lands.
    pose.scythe = { hold, left: hold, grip: blend([-.03, .34, .06], [0, -.2, .36], k), ...turned([.08, 0, 1], [-.12, 1, 0], mix(2.35, .2, k), -1) };
    pose.square = hold; pose.torso = mix(-.15, .05, k); pose.bow = hold * mix(-.3, .32, k);
  }
  if (attack === 'leapUp' || attack === 'leapDown') {
    pose.pitch += .1 * s.press;
    // The back bones open to both sides while it is up, and the hem billows as it drops.
    pose.claws.sweep = .34 * smooth(s.alt / REAPER_HEIGHT);
    pose.claws.gather = .4 * s.press;
    pose.flare = Math.max(pose.flare, .6 * hump(t, REAPER_LEAP.fall, REAPER_LEAP.land, REAPER_LEAP.land, REAPER_LEAP.up));
  }
  return pose;
}

/** Bends a chain of joints so its last point comes to `target` with every length kept (FABRIK). The first point stays. Mutates `points`. */
export function reachChain(points: Vec[], target: Vec, rounds = 8): Vec[] {
  const first = points[0], n = points.length;
  if (!first || n < 2) return points;
  const sizes = points.slice(1).map((p, i) => len(sub(p, points[i] ?? p))), whole = sizes.reduce((a, b) => a + b, 0);
  const far = len(sub(target, first)), goal = far > whole * .999 ? add(first, mul(unit(sub(target, first)), whole * .999)) : target;
  const pull = (a: Vec, b: Vec, size: number): Vec => add(b, mul(unit(sub(a, b)), size));
  for (let r = 0; r < rounds; r++) {
    points[n - 1] = goal;
    for (let i = n - 2; i > 0; i--) points[i] = pull(points[i] ?? goal, points[i + 1] ?? goal, sizes[i] ?? 0);
    for (let i = 1; i < n; i++) points[i] = pull(points[i] ?? goal, points[i - 1] ?? first, sizes[i - 1] ?? 0);
  }
  return points;
}

/** Where a rod's joints lie from its root at the waist to its spear point: out over a raised knee and down onto the point. `sizes` are the lengths between them. */
export function reaperLeg(hip: Vec, foot: Vec, sizes: readonly number[]): Vec[] {
  const flat: Vec = [foot[0] - hip[0], 0, foot[2] - hip[2]], away = unit(flat), spear = sizes[sizes.length - 1] ?? 0;
  const ankle = add(foot, mul(unit([-away[0] * .12, 1, -away[2] * .12]), spear)), along = sub(ankle, hip), out = unit(cross(cross(unit(along), [0, 1, 0]), along)), upper = sizes.slice(0, -1);
  const total = upper.reduce((a, b) => a + b, 0), slack = Math.sqrt(Math.max(0, total * total - len(along) ** 2)) * .5;
  let done = 0;
  const points: Vec[] = [hip, ...upper.map(size => { done += size; const k = done / total; return add(add(hip, mul(along, k)), mul(out, slack * Math.sin(Math.PI * k))); })];
  reachChain(points, ankle);
  const last = points[points.length - 1] ?? ankle;
  return [...points, add(last, mul(unit(sub(foot, last)), spear))];
}

/** Where a back bone's point goes: round the body from where Idle has it, and out into the stab. `side` is 1 for its left ones, -1 for its right. */
export function reaperClaw(base: Vec, side: 1 | -1, n: number, claws: ReaperPose['claws']): { target: Vec; round: number } {
  let from = Math.atan2(base[0], base[2]) * side;
  if (from < -Math.PI / 2) from += Math.PI * 2;
  const r = Math.hypot(base[0], base[2]), k = claws.sweep, j = claws.jab[n] ?? 0;
  const stab = [{ r: 1.3, y: 1, a: .3 }, { r: 1.75, y: .72, a: .2 }, { r: 2.15, y: .5, a: .1 }][n] ?? { r: 1, y: 1, a: 0 };
  const ready = { r: 1.05 + .28 * n, y: 1.05 - .15 * n, a: .8 };
  const angle = mix(from + claws.gather * .25, mix(ready.a, stab.a, j), k), reach = mix(r * (1 + .1 * claws.gather), mix(ready.r, stab.r, j), k);
  // Half-way round they swing wide of the arms.
  const wide = reach + .35 * Math.sin(Math.PI * k) * (1 - j);
  return { target: [Math.sin(angle) * wide * side, mix(base[1] + claws.gather * .2, mix(ready.y, stab.y, j), k), Math.cos(angle) * wide], round: (angle - from) * side };
}
