// The wraith's body pose as pure maths: floating idle, glide, flight, the reaping cut on the ground and the
// strike out of the air. Bone angles are Euler YXZ about the model's own axes (y up, facing +z, its right
// arm at -x), the order ShadowWraith writes them in; the skeleton comes from scripts/wraith/build_wraith.py.
// The scythe lies along the right hand's +z with its blade toward -y, so a forearm held level carries it upright.
export const WRAITH_BONES = ['Hips', 'Chest', 'Head', 'RArm', 'RFore', 'RHand', 'LArm', 'LFore', 'LHand', 'Robe1', 'Robe2', 'Robe3'] as const;
export type WraithBone = typeof WRAITH_BONES[number];
export type Angles = [number, number, number];
export type WraithPose = {
  angles: Record<WraithBone, Angles>;
  /** How far the hips float above their bind height: a ghost never quite stands. */
  lift: number;
  /** 0..1: how firmly both hands hold the scythe where `scythe` puts it; 0 leaves the arms to their angles. */
  hold: number;
  /** The scythe for a strike, in the chest's space: where the right hand grips it, which way the shaft's top points and which way the blade points. */
  scythe: { grip: Angles; shaft: Angles; blade: Angles };
};
/** The left hand grips this far down the shaft from the right one, in model units. */
export const WRAITH_SECOND_GRIP = .25;
export type WraithPoseInput = {
  /** Seconds, for floating, the cloak and the hands. */
  time: number;
  /** 0 still to 1 at full speed for the way it is travelling. */
  move: number;
  /** 0 on the ground to 1 at flying height. */
  fly: number;
  /** Roll into a turn, radians. */
  bank: number;
  /** Strike weights from wraithSwing. */
  raise: number;
  chop: number;
  /** 0 for the reaping cut on the ground, 1 for the strike out of the air. */
  dive: number;
};

export function createWraithPose(): WraithPose {
  const angles = {} as Record<WraithBone, Angles>;
  for (const name of WRAITH_BONES) angles[name] = [0, 0, 0];
  return { angles, lift: 0, hold: 0, scythe: { grip: [0, 0, .3], shaft: [0, 0, 1], blade: [0, -1, 0] } };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const blend = (a: Readonly<Angles>, b: Readonly<Angles>, k: number, out: Angles) => { for (let i = 0; i < 3; i++) out[i] = mix(a[i] ?? 0, b[i] ?? 0, k); };
const normalise = (v: Angles) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; };

// The reaping cut in the chest's space, at the wind-up, half-way and the follow-through: the shaft swings from the
// wraith's right, across its front, to its left with the blade lying flat and leading. The chest's own twist adds to it.
type Key = { grip: Angles; shaft: Angles; blade: Angles };
const REAP: readonly [Key, Key, Key] = [
  { grip: [-.15, 0, .28], shaft: [-.92, .33, -.22], blade: [-.2, 0, 1] },
  { grip: [0, -.05, .4], shaft: [0, .25, .97], blade: [1, 0, 0] },
  { grip: [.12, -.02, .34], shaft: [.82, .27, .49], blade: [.5, 0, -.85] },
];
// The strike out of the air: the shaft turns from behind the head, over the top, to level in front; the blade leads it.
const FALL_GRIP_UP: Angles = [-.05, .6, 0], FALL_GRIP_DOWN: Angles = [0, -.05, .45], FALL_BACK = 2.6, FALL_THROUGH = -.15;

function strikeScythe(dive: number, c: number, out: Key) {
  if (dive >= .5) {
    const turn = mix(FALL_BACK, FALL_THROUGH, c);
    blend(FALL_GRIP_UP, FALL_GRIP_DOWN, c, out.grip);
    out.shaft[0] = 0; out.shaft[1] = Math.sin(turn); out.shaft[2] = Math.cos(turn);
    out.blade[0] = 0; out.blade[1] = -Math.cos(turn); out.blade[2] = Math.sin(turn);
    return;
  }
  const from = c < .5 ? REAP[0] : REAP[1], to = c < .5 ? REAP[1] : REAP[2], k = c < .5 ? c * 2 : c * 2 - 2 + 1;
  blend(from.grip, to.grip, k, out.grip); blend(from.shaft, to.shaft, k, out.shaft); blend(from.blade, to.blade, k, out.blade);
  normalise(out.shaft);
  // Keep the blade square to the shaft.
  const along = out.blade[0] * out.shaft[0] + out.blade[1] * out.shaft[1] + out.blade[2] * out.shaft[2];
  for (let i = 0; i < 3; i++) out.blade[i] = (out.blade[i] ?? 0) - along * (out.shaft[i] ?? 0);
  normalise(out.blade);
}

export function wraithPose(input: WraithPoseInput, out: WraithPose): WraithPose {
  const { time: t, move, fly, bank, chop: c } = input;
  const a = out.angles, sin = Math.sin;
  const go = Math.max(move, fly), cruise = move * fly;
  // `calm` is what is left of the everyday pose during a strike; `reap` and `fall` are the two strikes.
  const strike = input.raise, calm = 1 - strike, reap = strike * (1 - input.dive), fall = strike * input.dive;
  const lean = move * (.14 + .46 * fly);

  a.Hips = [lean * calm + reap * .12 * c + fall * mix(-.3, .32, c), reap * mix(-.3, .3, c), bank + .03 * sin(t * .9)];
  a.Chest = [.04 * sin(t * 1.7 + .6) + lean * .2 * calm + fall * mix(-.28, .22, c), reap * mix(-.6, .65, c), 0];
  a.Head = [(-lean * .9 + .05 * sin(t * .7)) * calm + fall * mix(-.35, .2, c), .22 * sin(t * .45) * (1 - go) * calm + reap * mix(.35, -.25, c), 0];
  out.hold = strike * strike * (3 - 2 * strike);
  strikeScythe(input.dive, c, out.scythe);
  out.lift = .05 + .035 * sin(t * 1.7) + fly * .03 * sin(t * 2.3) - reap * c * .05;

  // The cloak hangs from three bones: it trails behind, and a wave runs down it.
  const trail = move * (.07 + .15 * fly) * calm - fall * c * .1;
  ([['Robe1', 1], ['Robe2', 2], ['Robe3', 3]] as const).forEach(([name, n]) => {
    a[name] = [trail + (.03 + .05 * go) * sin(t * 3.1 - n * .9), -reap * mix(-.12, .12, c), (.025 + .03 * go) * sin(t * 2.3 - n * 1.1) - bank * .5];
  });

  // Scythe arm: carried upright in front, laid back like a lance in flight.
  const rx = mix(-.5 + .05 * sin(t * 1.7), .35, cruise), rz = mix(-.12, -.45, cruise), rf = mix(-.9 + .04 * sin(t * 1.7 + 1), -.35, cruise);
  a.RArm = [rx * calm + reap * -.95 + fall * mix(-2.75, -.75, c), reap * mix(-1.25, .95, c), rz * calm + fall * -.1];
  a.RFore = [rf * calm + reap * -.4 + fall * mix(-.55, -.25, c), 0, 0];
  // The wrist lays the blade flat and leading for the reap, and snaps it over for the strike from above.
  a.RHand = [reap * .9 + fall * mix(-.2, .35, c), 0, reap * 1.45];

  // Free hand: slow, restless clawing; it reaches ahead in flight. For a strike ShadowWraith solves both arms onto the shaft (`hold`, `scythe`), so the strike angles here are only where they start from.
  const g = t * 2.1, wave = .12 + .2 * move;
  const lx = mix(-.3 + wave * sin(g), -2.1, cruise), lf = mix(-.55 - wave * sin(g + .9), -.25, cruise);
  a.LArm = [lx * calm + reap * -.3 + fall * mix(-2.6, -.9, c), reap * mix(.3, -.3, c), (.18 + .08 * sin(g * .5)) * calm + reap * mix(.75, .4, c) + fall * .25];
  a.LFore = [lf * calm + reap * -.5 + fall * mix(-.6, -.3, c), 0, 0];
  a.LHand = [.25 * sin(g + .4) * calm, 0, .3 * sin(g * 1.3) * calm];
  return out;
}
