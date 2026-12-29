import { describe, expect, it } from 'vitest';
import { createWraithPose, wraithPose, WRAITH_BONES, WRAITH_SECOND_GRIP, type WraithPoseInput } from './wraith-pose';

const still: WraithPoseInput = { time: 0, move: 0, fly: 0, bank: 0, raise: 0, chop: 0, dive: 0 };
const pose = (input: Partial<WraithPoseInput>) => wraithPose({ ...still, ...input }, createWraithPose());

describe('wraith pose', () => {
  it('keeps its hands and cloak moving while it stands', () => {
    const a = pose({ time: 0 }), b = pose({ time: .8 });
    for (const bone of ['LArm', 'LFore', 'LHand', 'RArm', 'Robe2'] as const) expect(a.angles[bone]).not.toEqual(b.angles[bone]);
    expect(a.lift).toBeGreaterThan(0);
  });
  it('leans into its travel, further when it flies', () => {
    const glide = pose({ move: 1 }).angles.Hips[0], flight = pose({ move: 1, fly: 1 }).angles.Hips[0];
    expect(glide).toBeGreaterThan(pose({}).angles.Hips[0]);
    expect(flight).toBeGreaterThan(glide * 2);
  });
  it('reaps from its right to its left on the ground, and from overhead downward out of the air', () => {
    const back = pose({ raise: 1, chop: 0 }).angles.RArm, through = pose({ raise: 1, chop: 1 }).angles.RArm;
    expect(back[1]).toBeLessThan(-1);
    expect(through[1]).toBeGreaterThan(.8);
    const up = pose({ raise: 1, chop: 0, dive: 1, fly: 1 }).angles.RArm, down = pose({ raise: 1, chop: 1, dive: 1 }).angles.RArm;
    expect(up[0]).toBeLessThan(-2.4);
    expect(down[0]).toBeGreaterThan(-1);
  });
  it('holds the scythe in both hands through both strikes, each grip within its arm\'s reach', () => {
    // Shoulders and arm lengths of the skeleton, in the chest's space.
    const right = [-.271, .209, 0], left = [.271, .209, 0], rightReach = .669, leftReach = .575;
    const far = (a: readonly number[], b: readonly number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
    expect(pose({}).hold).toBe(0);
    for (const dive of [0, 1]) for (let k = 0; k <= 20; k++) {
      const p = pose({ raise: 1, chop: k / 20, dive });
      expect(p.hold).toBe(1);
      const { grip, shaft, blade } = p.scythe;
      expect(Math.hypot(...shaft)).toBeCloseTo(1, 5);
      expect(shaft[0] * blade[0] + shaft[1] * blade[1] + shaft[2] * blade[2]).toBeCloseTo(0, 5);
      expect(far(grip, right)).toBeLessThan(rightReach * .95);
      expect(far(grip.map((v, i) => v - (shaft[i] ?? 0) * WRAITH_SECOND_GRIP), left)).toBeLessThan(leftReach * .97);
    }
    // The reap goes from the wraith's right (-x) across to its left.
    expect(pose({ raise: 1, chop: 0 }).scythe.shaft[0]).toBeLessThan(-.6);
    expect(pose({ raise: 1, chop: 1 }).scythe.shaft[0]).toBeGreaterThan(.6);
    // Out of the air the shaft starts behind the head and ends level in front.
    expect(pose({ raise: 1, chop: 0, dive: 1 }).scythe.shaft[2]).toBeLessThan(-.6);
    expect(pose({ raise: 1, chop: 1, dive: 1 }).scythe.shaft[2]).toBeGreaterThan(.9);
  });
  it('gives every bone a finite angle in every pose', () => {
    for (const input of [{}, { move: 1 }, { move: 1, fly: 1, bank: .3 }, { raise: .5 }, { raise: 1, chop: .5, dive: 1, fly: .5 }]) {
      const p = pose({ time: 3.3, ...input });
      for (const bone of WRAITH_BONES) for (const v of p.angles[bone]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
