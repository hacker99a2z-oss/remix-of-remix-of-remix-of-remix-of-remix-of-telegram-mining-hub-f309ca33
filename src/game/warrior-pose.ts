// The warrior woman's body pose as pure maths: a walk on planted feet, a standing idle and her two axe
// blows, in the skeleton's own units (she is 1 unit tall, facing +z, her right is -x, the ground is y = 0).
// Legs are solved to exact foot spots, so a sole that should be on the ground is on it.
// Bone angles are Euler YXZ, the order WarriorWoman writes them in. Joints come from scripts/warrior/build_warrior.py.
export const WARRIOR_BONES = ['Hips', 'Spine', 'Chest', 'Head', 'Hair', 'Hair2', 'Hair3', 'Hair4', 'RArm', 'RFore', 'RHand', 'LArm', 'LFore', 'LHand', 'RLeg', 'RKnee', 'RFoot', 'LLeg', 'LKnee', 'LFoot'] as const;
export type WarriorBone = typeof WARRIOR_BONES[number];
export type Angles = [number, number, number];
export type WarriorPose = {
  angles: Record<WarriorBone, Angles>;
  /** How far the hips sit from their bind position. */
  hips: { x: number; y: number; z: number };
};
/** Weights of the four axe poses and how far she has stepped into the blow. */
export type WarriorSwing = { wind: number; slash: number; over: number; chop: number; lunge: number };
/** The four bones of her hair, nape to tip. */
export const WARRIOR_HAIR = ['Hair', 'Hair2', 'Hair3', 'Hair4'] as const;
/** How far her hair has been thrown off her back and to one side by the way she just moved, in radians a bone. */
export type HairSway = { back: number; side: number };
export type WarriorPoseInput = {
  /** Walk cycle angle: one full turn is two steps. The right heel lands at 0, the left at half a turn. */
  gait: number;
  /** 0 standing to 1 walking. */
  walk: number;
  /** Seconds, for breathing and looking around. */
  time: number;
  swing: WarriorSwing;
  /** From stepHair; left out, her hair only moves with her steps. */
  hair?: HairSway;
};
export const NO_SWING: WarriorSwing = { wind: 0, slash: 0, over: 0, chop: 0, lunge: 0 };

type Vec = readonly [number, number, number];
type Mat = readonly [number, number, number, number, number, number, number, number, number];
// Bind positions, each relative to its parent; the left leg (the right mirrors x).
const HIPS: Vec = [0, .52, .025], LEG: Vec = [.062, -.02, 0], KNEE: Vec = [.004, -.21, .007], FOOT: Vec = [.004, -.22, -.017];
// The sole under the ankle: back of the heel and tip of the toes.
const HEEL: Vec = [0, -.07, -.035], TOE: Vec = [0, -.07, .15];

/** Share of the cycle a foot spends on the ground: more than half, so both feet are down between steps. */
export const WARRIOR_STANCE = .62;
/** Gap between the ankles' middle lines, standing and walking: the boots all but touch. */
export const WARRIOR_STAND_X = .066, WARRIOR_WALK_X = .058;
const HIP_HIGH = -.012, HIP_BOB = .022;
const HEEL_STRIKE = .3, TOE_OFF = .5, FOOT_LIFT = .05, LUNGE = .17;
/** How far the axe arm's elbow stays bent to carry the axe, and how far that arm swings from the shoulder each step. */
export const AXE_CARRY = .3, AXE_ARM_SWING = .22;
// Her hair, in radians a bone: how much of a turn of the head it does not follow, how far it trails and lifts
// on the move and how far it swings from side to side.
const HAIR_STAYS = .85, HAIR_TRAIL = .03, HAIR_BOUNCE = .07, HAIR_SWING = .06;

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const frac = (v: number) => v - Math.floor(v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function rotation([x, y, z]: Readonly<Angles>): Mat {
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  // Ry * Rx * Rz
  return [
    cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx,
    cx * sz, cx * cz, -sx,
    -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx,
  ];
}
const apply = (m: Mat, v: Vec): Vec => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const transpose = (m: Mat): Mat => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const times = (a: Mat, b: Mat): Mat => {
  const c = [apply(a, [b[0], b[3], b[6]]), apply(a, [b[1], b[4], b[7]]), apply(a, [b[2], b[5], b[8]])] as const;
  return [c[0][0], c[1][0], c[2][0], c[0][1], c[1][1], c[2][1], c[0][2], c[1][2], c[2][2]];
};
const euler = (m: Mat): Angles => [Math.asin(Math.min(1, Math.max(-1, -m[5]))), Math.atan2(m[2], m[8]), Math.atan2(m[3], m[4])];
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mirrored = (v: Vec, side: 'R' | 'L'): Vec => [side === 'R' ? -v[0] : v[0], v[1], v[2]];

/** Where one foot should be: the ankle over the ground, the sole's pitch (toe down is positive) and its turn. */
type Plan = { x: number; z: number; lift: number; pitch: number; yaw: number };

/** One foot of the walk at phase p of its own cycle; `reach` is how far ahead of the body it lands. */
function footPlan(p: number, reach: number): { z: number; lift: number; pitch: number } {
  if (p < WARRIOR_STANCE) {
    // On the ground: heel first, flat as the body passes over, heel peeling up before the toes leave.
    const u = p / WARRIOR_STANCE;
    return { z: reach * (1 - 2 * u), lift: 0, pitch: -HEEL_STRIKE * (1 - smooth(u / .2)) + TOE_OFF * smooth((u - .6) / .4) };
  }
  // In the air: carried forward, the knee folding, toes coming up for the next heel strike.
  const v = (p - WARRIOR_STANCE) / (1 - WARRIOR_STANCE);
  return { z: reach * (2 * smooth(v) - 1), lift: FOOT_LIFT * Math.sin(Math.PI * v), pitch: TOE_OFF - (TOE_OFF + HEEL_STRIKE) * smooth(v) };
}

/** The ankle that puts a pitched sole `lift` above the ground, rolling over its heel or toes without sliding. */
function ankle(plan: Plan): Vec {
  const c = Math.cos(plan.pitch), s = Math.sin(plan.pitch);
  const heelY = HEEL[1] * c - HEEL[2] * s, toeY = TOE[1] * c - TOE[2] * s;
  const pivot = plan.pitch > 0 ? TOE : HEEL;
  const roll = pivot[2] - (pivot[1] * s + pivot[2] * c);
  return [plan.x, plan.lift - Math.min(heelY, toeY), HIPS[2] + plan.z + roll];
}

/** Bends one leg so its ankle lands on `target` (model space) with the pelvis as given. */
function reachLeg(side: 'R' | 'L', target: Vec, pelvis: Mat, hipsAt: Vec, plan: Plan, out: Record<WarriorBone, Angles>) {
  const k = mirrored(KNEE, side), f = mirrored(FOOT, side);
  let v = minus(apply(transpose(pelvis), minus(target, hipsAt)), mirrored(LEG, side));
  const thigh = Math.hypot(...k), shin = Math.hypot(...f);
  const length = Math.hypot(...v), far = Math.min(Math.max(length, Math.abs(thigh - shin) + 1e-4), (thigh + shin) * .9995);
  if (length > 0) v = [v[0] * far / length, v[1] * far / length, v[2] * far / length];
  // Knee bend from the distance: k . Rx(bend) f = d.
  const d = (far * far - thigh * thigh - shin * shin) / 2 - k[0] * f[0];
  const a = k[1] * f[1] + k[2] * f[2], b = k[2] * f[1] - k[1] * f[2];
  const bend = Math.atan2(b, a) + Math.acos(Math.min(1, Math.max(-1, d / Math.hypot(a, b))));
  const bent = plus(k, apply(rotation([bend, 0, 0]), f));
  // Sideways swing first, then forward.
  const across = Math.hypot(bent[0], bent[1]);
  const roll = -Math.acos(Math.min(1, Math.max(-1, v[0] / across))) - Math.atan2(bent[1], bent[0]);
  const rolled = apply(rotation([0, 0, roll]), bent);
  const swing = Math.atan2(v[2], v[1]) - Math.atan2(rolled[2], rolled[1]);
  const hip: Angles = [Math.atan2(Math.sin(swing), Math.cos(swing)), 0, Math.atan2(Math.sin(roll), Math.cos(roll))];
  out[`${side}Leg`] = hip;
  out[`${side}Knee`] = [bend, 0, 0];
  const chain = times(times(pelvis, rotation(hip)), rotation([bend, 0, 0]));
  out[`${side}Foot`] = euler(times(transpose(chain), rotation([plan.pitch, plan.yaw, 0])));
}

export type WarriorFoot = { ankle: Vec; heel: Vec; toe: Vec };
/** Where the pose puts a foot, in model space with the ground at height 0. */
export function warriorFoot(pose: WarriorPose, side: 'R' | 'L'): WarriorFoot {
  const a = pose.angles, pelvis = rotation(a.Hips), leg = rotation(a[`${side}Leg`]), knee = rotation(a[`${side}Knee`]), foot = rotation(a[`${side}Foot`]);
  const hipsAt = plus(HIPS, [pose.hips.x, pose.hips.y, pose.hips.z]);
  const at = (p: Vec): Vec => {
    const inKnee = plus(mirrored(FOOT, side), apply(foot, p)), inLeg = plus(mirrored(KNEE, side), apply(knee, inKnee)), inHips = plus(mirrored(LEG, side), apply(leg, inLeg));
    return plus(hipsAt, apply(pelvis, inHips));
  };
  return { ankle: at([0, 0, 0]), heel: at(HEEL), toe: at(TOE) };
}

type PoseTable = Partial<Record<WarriorBone, Readonly<Angles>>>;
// The axe arm's angles put the hand and the axe head on the path of each blow.
// Axe swung back over her right shoulder, body wound to the right.
const WIND: PoseTable = {
  Hips: [0, -.25, 0], Spine: [-.06, -.18, 0], Chest: [-.12, -.34, 0], Head: [.08, .5, 0],
  RArm: [-1.36, .08, -.1], RFore: [-.89, 0, 0], RHand: [-1.01, -.27, -.38], LArm: [-1, 0, .1], LFore: [-.8, 0, 0],
};
// Slashed down across to her lower left, weight thrown onto the front leg.
const SLASH: PoseTable = {
  Hips: [.06, .25, 0], Spine: [.15, .2, 0], Chest: [.18, .4, 0], Head: [-.18, -.55, 0],
  RArm: [-.51, -.06, .31], RFore: [-.41, 0, 0], RHand: [.05, .09, .13], LArm: [.55, 0, .4], LFore: [-.5, 0, 0],
};
// Raised high above her head, back arched, the free hand up with it.
const OVER: PoseTable = {
  Spine: [-.1, -.05, 0], Chest: [-.2, -.08, 0], Head: [.12, .08, 0],
  RArm: [-2.4, .23, .27], RFore: [-.24, 0, 0], RHand: [-1.1, .33, .19], LArm: [-2.1, 0, .1], LFore: [-.7, 0, 0],
};
// Brought straight down in front of her.
const CHOP: PoseTable = {
  Hips: [.12, .05, 0], Spine: [.22, 0, 0], Chest: [.3, .05, 0], Head: [-.45, -.05, 0],
  RArm: [-1.06, .03, .35], RFore: [-.27, 0, 0], RHand: [.56, -.07, -.24], LArm: [-.6, 0, .45], LFore: [-.4, 0, 0],
};
const BLOWS = [['wind', WIND], ['slash', SLASH], ['over', OVER], ['chop', CHOP]] as const;

/** Her hair's own motion: a springy lag behind the body, so it is thrown by a quick turn or blow and settles after. */
export type HairSpring = HairSway & { backSpeed: number; sideSpeed: number; turn: number; lean: number; fresh: boolean };
export const createHairSpring = (): HairSpring => ({ back: 0, side: 0, backSpeed: 0, sideSpeed: 0, turn: 0, lean: 0, fresh: true });
const HAIR_SPRING = 11, HAIR_DAMPING = .35, HAIR_THROW = .03, HAIR_MAX = .1;
/**
 * Advances her hair by `dt` seconds. `turn` is which way her chest faces (her heading plus the twist of hips,
 * spine and chest) and `lean` how far she bends forward, both in radians.
 */
export function stepHair(h: HairSpring, turn: number, lean: number, dt: number): HairSpring {
  if (dt <= 0) return h;
  if (h.fresh) { h.turn = turn; h.lean = lean; h.fresh = false; }
  const turned = Math.atan2(Math.sin(turn - h.turn), Math.cos(turn - h.turn)) / dt, bent = (lean - h.lean) / dt;
  h.turn = turn; h.lean = lean;
  // A turn flings the hair out and a little to the side it came from; bending forward fast tosses it up.
  const back = Math.min(HAIR_MAX, HAIR_THROW * (Math.abs(turned) + Math.max(0, bent)));
  const side = Math.max(-HAIR_MAX, Math.min(HAIR_MAX, -.6 * HAIR_THROW * turned));
  const steps = Math.max(1, Math.ceil(dt / .01)), d = dt / steps;
  for (let i = 0; i < steps; i++) {
    h.backSpeed += (HAIR_SPRING * HAIR_SPRING * (back - h.back) - 2 * HAIR_DAMPING * HAIR_SPRING * h.backSpeed) * d;
    h.sideSpeed += (HAIR_SPRING * HAIR_SPRING * (side - h.side) - 2 * HAIR_DAMPING * HAIR_SPRING * h.sideSpeed) * d;
    h.back += h.backSpeed * d; h.side += h.sideSpeed * d;
  }
  return h;
}

export function createWarriorPose(): WarriorPose {
  const angles = {} as Record<WarriorBone, Angles>;
  for (const name of WARRIOR_BONES) angles[name] = [0, 0, 0];
  return { angles, hips: { x: 0, y: 0, z: 0 } };
}

/**
 * Poses the warrior. `stride` is the ground covered by one walk cycle in model units, so a planted foot
 * moves back under the body exactly as fast as the body moves forward. Writes into and returns `out`.
 */
export function warriorPose(input: WarriorPoseInput, stride: number, out: WarriorPose = createWarriorPose()): WarriorPose {
  const a = out.angles, w = input.walk, still = 1 - w, t = input.time, swing = input.swing;
  for (const name of WARRIOR_BONES) { const v = a[name]; v[0] = 0; v[1] = 0; v[2] = 0; }
  const add = (name: WarriorBone, x: number, y = 0, z = 0) => { const v = a[name]; v[0] += x; v[1] += y; v[2] += z; };
  const right = frac(input.gait / (Math.PI * 2)), left = frac(right + .5);
  // +1 with the right leg leading, -1 with the left; +1 with the weight on the right leg, -1 on the left.
  const lead = Math.cos(right * Math.PI * 2), onRight = Math.sin(right * Math.PI * 2);
  const breath = Math.sin(t * 1.9), shift = Math.sin(t * .7) * still * (1 - swing.lunge);
  const blow = Math.min(1, swing.wind + swing.slash + swing.over + swing.chop), calm = 1 - blow;

  // Standing: breathing, the weight drifting from hip to hip, the head looking about.
  add('Spine', .012 * breath * still, 0, .02 * shift); add('Chest', -.03 * breath * still, 0, .012 * shift);
  add('Head', .025 * breath * still * calm, .28 * Math.sin(t * .45) * still * calm, -.02 * shift);
  add('RArm', .025 * breath * still * calm, 0, -.015 * breath * still); add('LArm', .04 * breath * still * calm, 0, .025 * breath * still * calm);
  add('LFore', -.06 * still * calm); add('LHand', .06 * Math.sin(t * 1.3) * still * calm); add('RHand', .04 * Math.sin(t * 1.1) * still * calm);
  add('Hips', 0, 0, -.035 * shift);

  // Walking: the hips turn and sway with each step, the chest turns back against them, the head stays level.
  add('Hips', 0, .1 * lead * w, -.05 * onRight * w);
  add('Spine', .04 * w, -.06 * lead * w, .03 * onRight * w); add('Chest', .03 * w, -.1 * lead * w, .016 * onRight * w);
  add('Head', -.06 * w, .06 * lead * w);
  // Carrying: the axe arm a little bent so the blade hangs clear of the ground and of her knee.
  add('RFore', -AXE_CARRY * calm); add('RArm', .05 * calm, 0, -.04 * calm);
  // The free arm swings from the shoulder against its leg, forward as the other leg steps out. The axe arm does
  // the same but less, and the wrist gives against it, so the heavy axe hangs steady while the hand travels.
  add('LArm', -.36 * lead * w, 0, .03 * w); add('LFore', -(.18 + .24 * Math.max(0, lead)) * w);
  add('RArm', AXE_ARM_SWING * lead * w); add('RFore', (-.05 + .08 * lead) * w); add('RHand', -.22 * lead * w);

  // The two blows, blended on top.
  for (const [key, pose] of BLOWS) {
    const k = swing[key];
    if (k <= 0) continue;
    for (const name of WARRIOR_BONES) { const target = pose[name]; if (target) add(name, k * target[0], k * target[1], k * target[2]); }
  }
  // Her hair lies down her back. It stays there when her head turns or nods, hangs clear when she leans back,
  // lifts off and falls back with each step, sways from side to side with her hips, and is thrown by quick moves.
  const lean = a.Hips[0] + a.Spine[0] + a.Chest[0], sway = input.hair, cycle = right * Math.PI * 2;
  add('Hair', -HAIR_STAYS * a.Head[0] + Math.max(0, -lean), -HAIR_STAYS * a.Head[1], -HAIR_STAYS * a.Head[2]);
  let off = 0;
  WARRIOR_HAIR.forEach((name, i) => {
    const late = .55 * i, far = .5 + .25 * i;
    add(name,
      (HAIR_TRAIL + HAIR_BOUNCE * (.5 + .5 * Math.sin(2 * cycle - .6 - late))) * w + .012 * (1 + Math.sin(t * 1.3 - late)) * still + (sway?.back ?? 0) * far,
      0,
      HAIR_SWING * Math.sin(cycle - .4 - late) * w + .012 * Math.sin(t * .8 - late) * still + (sway?.side ?? 0) * far);
    // Her back is in the way: the hair never swings into it.
    const v = a[name]; off += v[0];
    if (off < 0) { v[0] -= off; off = 0; }
  });

  // Feet: standing side by side; walking a narrow line; the left one stepping into a blow.
  const reach = WARRIOR_STANCE * stride / 2;
  const plan = (side: 'R' | 'L', phase: number): Plan => {
    const flip = side === 'R' ? -1 : 1, step = footPlan(phase, reach);
    const lunge = side === 'L' ? swing.lunge : 0;
    return {
      x: flip * mix(WARRIOR_STAND_X, WARRIOR_WALK_X, w),
      z: step.z * w + LUNGE * lunge,
      lift: step.lift * w + (side === 'L' ? .035 * Math.sin(Math.PI * lunge) : 0),
      pitch: step.pitch * w,
      yaw: flip * mix(.02, -.06, w),
    };
  };
  const plans = { R: plan('R', right), L: plan('L', left) };
  const ankles = { R: ankle(plans.R), L: ankle(plans.L) };

  // The pelvis: over the carrying leg, dipping between steps and sinking into a blow.
  out.hips.x = -.012 * onRight * w + .012 * shift;
  out.hips.z = .075 * swing.lunge;
  let y = HIP_HIGH * w - .006 * still - HIP_BOB * w * (1 - Math.cos(Math.PI * 4 * (right - WARRIOR_STANCE / 2))) / 2
    - .045 * swing.lunge - .03 * swing.chop - .012 * swing.wind + .002 * breath * still;
  // Never so high that a planted foot would have to leave the ground.
  const pelvis = rotation(a.Hips), longest = (Math.hypot(...KNEE) + Math.hypot(...FOOT)) * .997;
  for (const side of ['R', 'L'] as const) {
    if (plans[side].lift > .001) continue;
    const hip = plus(plus(HIPS, [out.hips.x, 0, out.hips.z]), apply(pelvis, mirrored(LEG, side)));
    const flat = Math.hypot(ankles[side][0] - hip[0], ankles[side][2] - hip[2]);
    if (flat < longest) y = Math.min(y, ankles[side][1] + Math.sqrt(longest * longest - flat * flat) - hip[1]);
  }
  out.hips.y = y;
  const hipsAt = plus(HIPS, [out.hips.x, out.hips.y, out.hips.z]);
  for (const side of ['R', 'L'] as const) reachLeg(side, ankles[side], pelvis, hipsAt, plans[side], a);
  return out;
}
