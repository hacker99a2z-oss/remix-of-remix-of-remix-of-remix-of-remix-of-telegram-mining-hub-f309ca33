import { Bone, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { Vec } from '@/game/pose-math';
import { reachChain, reaperClaw, reaperLeg, type ReaperPose } from '@/game/reaper-pose';

// Bends the owner's reaper skeleton to a ReaperPose, on top of whatever Idle has just written. Everything is
// solved in the model's own frame (y up, z ahead) by turning each bone about its joint, so the bones' own
// axes never matter. GLTFLoader drops the dots and spaces of the file's bone names.
const LEGS = ['FL', 'FR', 'L', 'R'].map(s => [1, 2, 3, 4].map(n => `Bone_Skirt_Acc_${s}_0${n}`));
const HEMS = ['F', 'L', 'R', 'BL', 'BR'].map(s => [1, 2, 3, 4].map(n => `Bone_Skirt_${s}_0${n}`));
const MIDDLE = ['Bone_Skirt_002', 'Bone_Skirt_003', 'Bone_Skirt_004'];
const wing = (s: string, ...n: string[]) => n.map(i => `Bone_Wing_${s}_${i}`);
/** The rods are drawn this much longer than in the file, so they can stand bent under the cloak's hem. */
const ROD = 1.32;
/** Spear point, claw points and hem from their last joint, in the file's units. */
const SPEAR = 10.8, CLAWS = [14.6, 23.9, 22], HEM = 9;
/** The left hand takes the shaft this far below the right one, in model units. */
const SECOND_GRIP = .28;

const mix = (x: number, y: number, k: number) => x + (y - x) * k;
const middleOf = (v: readonly Vec[]): Vec => { const sum: Vec = [0, 0, 0]; for (const p of v) for (let i = 0; i < 3; i++) sum[i] = (sum[i] ?? 0) + (p[i] ?? 0) / v.length; return sum; };

type Arm = { upper: Bone; fore: Bone; twist: Bone; hand: Bone; fingers: Bone[]; /** Which way the fingers pointed last, so the hand never flips over on the shaft. */ way: Vector3 };
export type ReaperRig = {
  /** Call before the mixer writes Idle, then `bend` after it. */
  restore: () => void;
  bend: (pose: ReaperPose) => void;
  /** How far the left hand is off its place on the shaft, in model units. */
  gripGap: () => number;
};

export function buildReaperRig(model: Object3D): ReaperRig {
  const all: Bone[] = [];
  const named = new Map<string, Bone>();
  model.traverse(o => { if (o instanceof Bone) { all.push(o); named.set(o.name.replace(/[^A-Za-z0-9_]/g, ''), o); } });
  const bone = (name: string): Bone => { const b = named.get(name); if (!b) throw new Error(`The reaper has no bone ${name}`); return b; };
  const kept = all.map(b => ({ b, p: b.position.clone(), q: b.quaternion.clone() }));
  const legs = LEGS.map(l => l.map(bone)), hems = HEMS.map(l => l.map(bone)), middle = MIDDLE.map(bone);
  const body = bone('Bip001'), spine = bone('Bip001Spine'), chest = bone('Bip001Spine2'), neck = bone('Bip001Neck'), prop = bone('Bip001Prop1');
  const arm = (s: string): Arm => ({ upper: bone(`Bip001${s}UpperArm`), fore: bone(`Bip001${s}Forearm`), twist: bone(`Bip001${s}ForeTwist`), hand: bone(`Bip001${s}Hand`),
    fingers: ['0', '01', '1', '11', '2', '21'].map(n => bone(`Bip001${s}Finger${n}`)), way: new Vector3() });
  const right = arm('R'), left = arm('L'), sleeves = [bone('Arm_L_Bone01'), bone('Arm_R_Bone01')];
  const wings = ([['L', 1, '010'], ['R', -1, '10']] as const).map(([s, side]) => ({
    side, root: wing(s, '01', '02').map(bone), palm: bone(`Bone_Wing_${s}_03`),
    claws: [wing(s, '04', '05'), wing(s, '07', '08', '09'), wing(s, '11', '12', '13')].map(l => l.map(bone)),
  }));

  // The model's own frame, whatever it stands in on screen.
  const home = new Matrix4(), homeTurn = new Quaternion(), a = new Vector3(), b = new Vector3(), q = new Quaternion(), p = new Quaternion(), w = new Quaternion();
  let unit = 1;
  const at = (o: Object3D, x = 0, y = 0, z = 0): Vec => { a.set(x, y, z).applyMatrix4(o.matrixWorld).applyMatrix4(home); return [a.x, a.y, a.z]; };
  const facingOf = (o: Object3D, to: Quaternion) => to.setFromRotationMatrix(m.extractRotation(o.matrixWorld)).premultiply(homeTurn);
  const m = new Matrix4();
  /** Turns a bone about its joint by `turn`, given in the model's frame. */
  const spin = (o: Bone, turn: Quaternion) => {
    if (o.parent) facingOf(o.parent, p);
    o.quaternion.premultiply(p).premultiply(turn).premultiply(p.invert());
    o.updateWorldMatrix(false, true);
  };
  const face = (o: Bone, want: Quaternion) => { if (o.parent) facingOf(o.parent, p); o.quaternion.copy(p.invert()).multiply(want); o.updateWorldMatrix(false, true); };
  /** Swings a bone so that the point `end` on it (now) lies toward `to`. */
  const aim = (o: Bone, end: Vec, to: Vec) => {
    const from = at(o);
    b.set(end[0] - from[0], end[1] - from[1], end[2] - from[2]).normalize();
    a.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
    spin(o, q.setFromUnitVectors(b, a));
  };
  const axis = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
  const about = (o: Bone, way: Vector3, angle: number) => { if (angle) spin(o, w.setFromAxisAngle(way, angle)); };
  /** Lays a chain of bones along the points, the last bone's own point included. */
  const lay = (chain: readonly Bone[], tip: number, points: readonly Vec[]) => chain.forEach((o, i) => {
    const next = chain[i + 1], to = points[i + 1];
    if (to) aim(o, next ? at(next) : at(o, tip), to);
  });
  const jointsOf = (chain: readonly Bone[], tip: number): Vec[] => { const last = chain[chain.length - 1]; return [...chain.map(o => at(o)), ...(last ? [at(last, tip)] : [])]; };
  const gapOf = (x: Vec, y: Vec) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);

  /** Frame with one axis exactly along `first` and another as near as it can be to `second`. */
  const s1 = new Vector3(), s2 = new Vector3(), s3 = new Vector3();
  const frame = (first: Vector3, second: Vector3, to: Matrix4) => {
    s1.copy(first).normalize(); s2.copy(second).addScaledVector(s1, -second.dot(s1)).normalize(); s3.crossVectors(s1, s2);
    return to.makeBasis(s1, s2, s3);
  };
  const m1 = new Matrix4(), m2 = new Matrix4(), scytheWas = new Quaternion(), scytheNow = new Quaternion(), handWas = new Quaternion(), handNow = new Quaternion(), shaftIn = new Vector3(), shaft = new Vector3(), fingers = new Vector3(1, 0, 0), reachWay = new Vector3(), hold3 = new Vector3(), elbowWay = new Vector3();
  const propIn = prop.position, propTurn = new Quaternion(), elbow = new Vector3(), wrist = new Vector3(), shoulder = new Vector3();
  /** Brings a hand to the shaft at `grip`: two-bone reach for the arm, then the hand turned to close round the shaft. */
  const takeShaft = (limb: Arm, grip: Vec, share: number, mirror: 1 | -1) => {
    const S = at(limb.upper), E = at(limb.fore), W = at(limb.hand), upper = gapOf(S, E), fore = gapOf(E, W);
    const was = facingOf(limb.hand, handWas);
    shaftIn.set(0, 0, 1).applyQuaternion(propTurn); shaftIn.z *= mirror;
    hold3.copy(propIn); hold3.z *= mirror;
    shaft.set(0, 0, 1).applyQuaternion(scytheNow);
    reachWay.set(grip[0] - S[0], grip[1] - S[1], grip[2] - S[2]);
    if (share < .02) limb.way.copy(fingers).applyQuaternion(was);
    // The wrist depends on how the hand lies and the hand on where the forearm comes from: a few rounds settle it.
    for (let i = 0; i < 3; i++) {
      frame(shaftIn, fingers, m1); frame(shaft, reachWay.normalize().multiplyScalar(.12).add(limb.way), m2);
      handNow.setFromRotationMatrix(m2.multiply(m1.transpose()));
      handNow.slerp(was, 1 - share);
      wrist.copy(hold3).multiplyScalar(unit).applyQuaternion(handNow).negate().add(b.set(...grip));
      if (share < 1) wrist.lerp(b.set(...W), 1 - share);
      shoulder.set(...S);
      b.copy(wrist).sub(shoulder);
      const far = Math.min(Math.max(b.length(), Math.abs(upper - fore) + 1e-3), (upper + fore) * .998);
      b.normalize();
      wrist.copy(shoulder).addScaledVector(b, far);
      const along = (upper * upper + far * far - fore * fore) / (2 * far), out = Math.sqrt(Math.max(0, upper * upper - along * along));
      // The elbow leaves where Idle has it for low, outside and a little behind.
      elbowWay.set(E[0] - S[0], E[1] - S[1], E[2] - S[2]).normalize().multiplyScalar(1 - share).add(s1.set(.75 * -mirror, -.8, -.25).multiplyScalar(share));
      elbowWay.addScaledVector(b, -elbowWay.dot(b)).normalize();
      elbow.copy(shoulder).addScaledVector(b, along).addScaledVector(elbowWay, out);
      reachWay.copy(wrist).sub(elbow);
    }
    limb.way.copy(fingers).applyQuaternion(handNow);
    const twist = limb.fore.quaternion.clone().invert().multiply(limb.twist.quaternion);
    aim(limb.upper, at(limb.fore), [elbow.x, elbow.y, elbow.z]);
    aim(limb.fore, at(limb.hand), [wrist.x, wrist.y, wrist.z]);
    limb.twist.quaternion.copy(limb.fore.quaternion).multiply(twist);
    limb.twist.updateWorldMatrix(false, true);
    face(limb.hand, handNow);
  };

  const bend = (pose: ReaperPose) => {
    for (const k of kept) { k.p.copy(k.b.position); k.q.copy(k.b.quaternion); }
    const root = model.parent;
    model.updateWorldMatrix(true, true);
    // Measured from what holds the model, so its place, turn and size on the map drop out.
    if (root) home.copy(root.matrixWorld).invert(); else home.identity();
    homeTurn.setFromRotationMatrix(m.extractRotation(home));
    unit = gapOf(at(spine), at(spine, 1));
    propTurn.copy(prop.quaternion);

    // The whole body: up or down, and leaning into its way.
    for (const leg of legs) for (const o of leg.slice(1)) o.position.multiplyScalar(ROD);
    // The cloak draws up as the body comes down, most in the middle, where it has nowhere to fold.
    const low = Math.max(0, -pose.lift);
    for (const o of middle) o.position.multiplyScalar(Math.max(.35, 1 - low * 1.25));
    for (const hem of hems) for (const o of hem.slice(1)) o.position.multiplyScalar(Math.max(.5, 1 - low * 1.05));
    if (body.parent) body.position.add(b.set(0, pose.lift / unit, 0).applyQuaternion(facingOf(body.parent, q).invert()));
    body.updateWorldMatrix(false, true);
    about(body, axis.x, pose.pitch); about(body, axis.z, -pose.bank);

    // Idle keeps the chest twisted; a strike squares it up first.
    const L = at(left.upper), R = at(right.upper), now = Math.atan2(R[2] - L[2], L[0] - R[0]);
    facingOf(neck, handWas);
    const turn = (pose.torso - now) * pose.square;
    about(spine, axis.y, turn * .5); about(chest, axis.y, turn * .5);
    about(spine, axis.x, pose.bow * .5); about(chest, axis.x, pose.bow * .5);
    if (pose.square > 0) { facingOf(neck, handNow).slerp(handWas, .5 * pose.square); face(neck, handNow.clone()); }

    // Back bones: the arm of the wing first, its palm next, then each claw to its own point.
    const { gather, sweep, jab } = pose.claws, lunge = Math.max(0, ...jab);
    if (gather > 0 || sweep > 0) for (const { side, root: base, palm, claws } of wings) {
      const tipOf = (n: number): Vec => { const c = claws[n], last = c?.[c.length - 1]; return last ? at(last, CLAWS[n]) : at(palm); };
      const goals = claws.map((_, n) => { const g = reaperClaw(tipOf(n), side, n, pose.claws); g.target[1] += pose.lift * sweep; return g; });
      const from = at(palm), front: Vec = [side * mix(.66, .56, lunge), 2.02 + pose.lift - lunge * .12, .12 + lunge * .3], back: Vec = [from[0], from[1] + gather * .12, from[2] - gather * .1];
      const joints: Vec[] = [...base.map(o => at(o)), from];
      reachChain(joints, [mix(back[0], front[0], sweep), mix(back[1], front[1], sweep), mix(back[2], front[2], sweep)]);
      base.forEach((o, i) => { const to = joints[i + 1]; if (to) aim(o, at(base[i + 1] ?? palm), to); });
      // The palm comes round with the claws it carries, and turns most of the way to where they are going.
      about(palm, axis.y, goals.reduce((sum, g) => sum + g.round, 0) / goals.length * .5);
      const root = at(palm), now = middleOf([0, 1, 2].map(tipOf)), will = middleOf(goals.map(g => g.target));
      s1.set(now[0] - root[0], now[1] - root[1], now[2] - root[2]).normalize();
      s2.set(will[0] - root[0], will[1] - root[1], will[2] - root[2]).normalize();
      spin(palm, w.identity().slerp(q.setFromUnitVectors(s1, s2), .8 * Math.min(1, sweep + gather)));
      claws.forEach((chain, n) => {
        const goal = goals[n], tip = CLAWS[n] ?? 0;
        if (!goal) return;
        // Brought round, it arches evenly outward and up between the palm and its point, like a spider's leg.
        const points = jointsOf(chain, tip), top = points[0] ?? root, sizes = points.slice(1).map((v, i) => gapOf(v, points[i] ?? v)), whole = sizes.reduce((x, y) => x + y, 0);
        const bulge = Math.sqrt(Math.max(0, whole * whole - gapOf(top, goal.target) ** 2)) * .42;
        for (let i = 1, done = 0; i < points.length; i++) {
          const v = points[i] ?? root, prev = points[i - 1] ?? root, size = sizes[i - 1] ?? 0;
          done += size;
          const k = done / whole, out = bulge * Math.sin(Math.PI * k), arch: Vec = [mix(top[0], goal.target[0], k) + side * out * .75, mix(top[1], goal.target[1], k) + out * .55, mix(top[2], goal.target[2], k) + out * .35];
          // Pulled tight again, so every bone keeps its length.
          const to: Vec = [mix(v[0], arch[0], sweep), mix(v[1], arch[1], sweep), mix(v[2], arch[2], sweep)], d = gapOf(to, prev) || 1;
          points[i] = [mix(prev[0], to[0], size / d), mix(prev[1], to[1], size / d), mix(prev[2], to[2], size / d)];
        }
        lay(chain, tip, reachChain(points, goal.target));
      });
    }

    // The scythe goes from where Idle holds it to where the strike wants it, and the hands go with it.
    const k = pose.scythe;
    facingOf(prop, scytheWas);
    if (k.hold > 0) {
      const l = at(left.upper), r = at(right.upper), from = at(prop);
      m1.makeBasis(s1.set(...k.blade).negate(), s2.crossVectors(s3.set(...k.shaft), s1), s3);
      scytheNow.setFromRotationMatrix(m1); if (scytheNow.dot(scytheWas) < 0) scytheNow.set(-scytheNow.x, -scytheNow.y, -scytheNow.z, -scytheNow.w);
      scytheNow.slerp(scytheWas, 1 - k.hold);
      const want: Vec = [(l[0] + r[0]) / 2 + k.grip[0], (l[1] + r[1]) / 2 + k.grip[1], (l[2] + r[2]) / 2 + k.grip[2]];
      takeShaft(right, [mix(from[0], want[0], k.hold), mix(from[1], want[1], k.hold), mix(from[2], want[2], k.hold)], k.hold, 1);
      face(prop, scytheNow.clone());
      if (k.left > 0) {
        for (const [i, o] of left.fingers.entries()) { const f = right.fingers[i]; if (f) o.quaternion.slerp(w.set(-f.quaternion.x, -f.quaternion.y, f.quaternion.z, f.quaternion.w), k.left); }
        takeShaft(left, at(prop, 0, 0, -SECOND_GRIP / unit), k.left, -1);
      }
      // The sleeves hang from the arms instead of turning with them.
      for (const o of sleeves) { const root = at(o), end = at(o, 8), hang = k.hold * .8; aim(o, end, [mix(end[0], root[0], hang), mix(end[1], root[1] - .27, hang), mix(end[2], root[2], hang)]); }
    }

    // The rods stand on their points.
    legs.forEach((leg, i) => {
      const foot = pose.feet[i], joints = jointsOf(leg, SPEAR);
      if (!foot || !joints[0]) return;
      const sizes = joints.slice(1).map((v, n) => gapOf(v, joints[n] ?? v));
      lay(leg, SPEAR, reaperLeg(joints[0], foot, sizes));
    });
    // The hem is thrown out, and never hangs through the ground.
    for (const hem of hems) {
      const joints = jointsOf(hem, HEM), end = joints[joints.length - 1], top = joints[0];
      if (!end || !top) continue;
      const deep = Math.max(0, .1 - end[1]), throwOut = deep * .8 + pose.flare * .3;
      if (throwOut <= 0) continue;
      const r = Math.hypot(end[0], end[2] - .03) || 1;
      lay(hem, HEM, reachChain(joints, [end[0] + end[0] / r * throwOut, end[1] + deep + pose.flare * .12, end[2] + (end[2] - .03) / r * throwOut]));
    }
  };
  return {
    bend,
    // The mixer does not write a bone whose clip value has not changed, so a bent bone is put back first.
    restore: () => { for (const k of kept) { k.b.position.copy(k.p); k.b.quaternion.copy(k.q); } },
    gripGap: () => { const grip = at(prop, 0, 0, -SECOND_GRIP / unit), palm = at(left.hand, propIn.x, propIn.y, -propIn.z); return gapOf(grip, palm); },
  };
}
