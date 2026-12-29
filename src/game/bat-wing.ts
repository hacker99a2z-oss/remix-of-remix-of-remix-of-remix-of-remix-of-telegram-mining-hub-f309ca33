// A dragon's wing jointed like a bat's: shoulder, elbow, wrist and four long fingers holding the skin. The wing is laid
// out flat first (each bone at an angle in the wing's own plane, 0 straight out to 90 straight back), then that plane is
// lifted, swept and twisted at the shoulder. The two ends are folded against the flank and stretched open in flight.
import { about, cross, facing, inv, qmul, sub, unit, X, Y, Z, type Quat, type Vec } from './pose-math';
import type { DragonBone } from './dragon-pose';

export type WingStroke = {
  /** 0 folded against the flank to 1 stretched open: left, right. */
  open: readonly [number, number];
  /** How strongly they beat: 0 gliding to 1 a full stroke. */
  flap: number;
  /** Held up over the back while open, 0 to 1, as it does to threaten and to brake. */
  raise: number;
  /** Quiver of the open skin, 0 to 1. */
  shake: number;
};
type Side = 'L' | 'R';
type Bone = 'WingArm' | 'WingFore' | 'Finger1' | 'Finger2' | 'Finger3' | 'Finger4';
const BONES: readonly Bone[] = ['WingArm', 'WingFore', 'Finger1', 'Finger2', 'Finger3', 'Finger4'];
/** For each bone, the turn that takes the sculpted wing back to "straight out, skin level" (left wing). */
export type BatWing = Record<Bone, Quat>;

export function createBatWing(rig: { head: Record<string, number[]>; tail?: Record<string, number[]> }): BatWing {
  const at = (from: Record<string, number[]> | undefined, name: string): Vec => { const p = from?.[name]; return [p?.[0] ?? 0, p?.[1] ?? 0, p?.[2] ?? 0]; };
  const wrist = at(rig.head, 'LFinger1'), dir = (bone: Bone): Vec => unit(
    bone === 'WingArm' ? sub(at(rig.head, 'LWingFore'), at(rig.head, 'LWingArm')) : bone === 'WingFore' ? sub(wrist, at(rig.head, 'LWingFore')) : sub(at(rig.tail, `L${bone}`), wrist));
  // The skin's upper side: across the arm and the middle fingers.
  const up = unit(cross(dir('WingArm'), dir('Finger2')));
  return Object.fromEntries(BONES.map(b => [b, inv(facing(dir(b), up))])) as BatWing;
}

const deg = Math.PI / 180, TAU = Math.PI * 2;
/** The folded wing, in degrees: the bones' angles in the wing's plane, how upright that plane stands against the body,
 * and how far the two bundles are turned in toward each other over the tail. */
export const FOLD = { arm: 76, fore: -100, fingers: [103, 106, 109, 113], lift: 80, toe: 5 };
/** Share of a beat spent pushing down: the power stroke is the slower one, the wing is snatched back up half closed. */
export const DOWNSTROKE = .57;
// In the wing's plane, in degrees: arm, forearm, then the fingers from the leading edge to the one nearest the body.
// Folded, the wing closes like a bird's or a bat's: the arm lies back along the spine to an elbow over the hips, the
// forearm doubles forward again so the wrist rests on the shoulder, and the fingers close into one bundle that slopes
// back down the flank, its tips over the root of the tail.
const FOLDED = [FOLD.arm, FOLD.fore, ...FOLD.fingers] as const, OPENED = [10, -6, 34, 57, 84, 116] as const;
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
/** The stroke at a beat angle (0 is the top): height from 1 to -1, how hard it pushes down, how far it is into the snatch up. */
export function wingStroke(beat: number): { at: number; down: number; up: number } {
  const p = beat / TAU - Math.floor(beat / TAU);
  if (p < DOWNSTROKE) { const v = p / DOWNSTROKE; return { at: Math.cos(Math.PI * v), down: Math.sin(Math.PI * v), up: 0 }; }
  const v = (p - DOWNSTROKE) / (1 - DOWNSTROKE);
  return { at: -Math.cos(Math.PI * v), down: 0, up: Math.sin(Math.PI * v) };
}

/** `rest` is 1 while it stands still on the ground: now and then it loosens its folded wings a little and settles them again. */
export type WingLife = { breath: number; bounce: number; sway: number; time: number; rest?: number };
export function batWing(wing: BatWing, w: WingStroke, beat: number, life: WingLife, set: (name: DragonBone, q: Quat) => void) {
  const { at, down, up } = wingStroke(beat), tipBeat = wingStroke(beat - .7);
  (['L', 'R'] as const).forEach((side: Side, n) => {
    const open = Math.min(1, Math.max(0, w.open[n] ?? 0)), flap = w.flap * open;
    // Opening, the arm swings out and unbends first and the fingers fan out after it; closing, the fingers shut first.
    const reach = smooth(open / .7), fan = smooth((open - .25) / .75), shut = 1 - reach;
    const mix = (i: number) => { const k = i < 2 ? reach : fan; return (FOLDED[i] ?? 0) * (1 - k) + (OPENED[i] ?? 0) * k; };
    // Shoulder: high at the top of the beat, below the belly at the bottom; swept forward as it comes down; leading
    // edge down to pull itself along, then tipped up so the half-closed wing slips back up through the air.
    const shrug = shut * (life.rest ?? 0) * Math.max(0, Math.sin(life.time * .42 + 1.9 + n * .25)) ** 20;
    const lift = (FOLD.lift - 9 * shrug) * shut + reach * (9 + 40 * w.raise) + flap * (at > 0 ? 50 : 40) * at + shut * (1.6 * life.breath + 2.2 * life.bounce);
    const sweep = reach * (3 - 12 * w.raise) - flap * 13 * at;
    const twist = FOLD.toe * shut + reach * (-3 - 10 * w.raise) + flap * (13 * down - 24 * up);
    const plane = qmul(qmul(about(Z, lift * deg), about(Y, -sweep * deg)), about(X, twist * deg));
    const snatch = flap * up, late = flap * tipBeat.up;
    // How far each bone bends out of the plane: the skin fills upward against the push and trails below on the way up.
    const bend = [0, flap * (3 * down - 6 * up), 0, 0, 0, 0];
    const angle = [mix(0) + 26 * snatch, mix(1) - 34 * snatch, mix(2) + 34 * late, mix(3) + 27 * late, mix(4) + 17 * late, mix(5) + 5 * late];
    for (let i = 2; i < 6; i++) {
      const outer = (6 - i) / 4, quiver = w.shake * open * 4 * Math.sin(life.time * 27 - i * 1.3 + n);
      bend[i] = flap * outer * (15 * tipBeat.down - 26 * tipBeat.up) + fan * (4 * outer + 1.2 * Math.sin(life.time * 2.1 - i * .8 + n)) + quiver + (1 - fan) * (i - 2) * -2;
      angle[i] = (angle[i] ?? 0) + (1.2 * life.sway) * (i - 1) * .5 + (1 - fan) * .5 * life.bounce * (i - 1) - shrug * (5 - i) * 2.2;
    }
    let parent: Quat = [0, 0, 0, 1];
    BONES.forEach((bone, i) => {
      const model = qmul(qmul(qmul(plane, about(Y, (angle[i] ?? 0) * deg)), about(Z, (bend[i] ?? 0) * deg)), wing[bone]), q = qmul(inv(parent), model);
      // The right wing is the left one's mirror image.
      set(`${side}${bone}`, side === 'L' ? q : [q[0], -q[1], -q[2], q[3]]);
      if (i < 2) parent = model;
    });
  });
}
