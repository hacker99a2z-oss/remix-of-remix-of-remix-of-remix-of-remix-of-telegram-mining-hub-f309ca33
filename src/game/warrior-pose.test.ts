import { describe, expect, it } from 'vitest';
import { canStand } from './sim/ground';
import { createWarrior, stepWarrior, warriorSwing, WARRIOR_HOME, WARRIOR_ROAM, WARRIOR_STRIDE_UNITS } from './sim/warrior';
import { createHairSpring, createWarriorPose, stepHair, warriorFoot, warriorPose, NO_SWING, WARRIOR_HAIR } from './warrior-pose';

const lowest = (pose: ReturnType<typeof createWarriorPose>, side: 'R' | 'L') => {
  const f = warriorFoot(pose, side);
  return Math.min(f.heel[1], f.toe[1]);
};

describe('warrior woman', () => {
  it('keeps a sole on the ground, with no gap and no sinking, standing, walking and striking', () => {
    const pose = createWarriorPose();
    const check = (walk: number, gait: number, swing = NO_SWING) => {
      warriorPose({ gait, walk, time: gait, swing }, WARRIOR_STRIDE_UNITS, pose);
      expect(Math.abs(Math.min(lowest(pose, 'R'), lowest(pose, 'L')))).toBeLessThan(.004);
      expect(Math.min(lowest(pose, 'R'), lowest(pose, 'L'))).toBeGreaterThan(-.004);
    };
    for (let i = 0; i < 64; i++) { check(1, i / 64 * Math.PI * 2); check(0, i / 8); }
    for (let i = 0; i <= 50; i++) check(0, 0, warriorSwing(i / 50));
  });
  it('stands with her feet close together', () => {
    const pose = warriorPose({ gait: 0, walk: 0, time: 0, swing: NO_SWING }, WARRIOR_STRIDE_UNITS);
    const gap = warriorFoot(pose, 'L').ankle[0] - warriorFoot(pose, 'R').ankle[0];
    expect(gap).toBeGreaterThan(.11);
    expect(gap).toBeLessThan(.15);
  });
  it('walks about the circled spot on open ground and strikes twice at each stop', () => {
    const s = createWarrior();
    let walked = 0;
    for (let i = 0; i < 60 * 180; i++) {
      stepWarrior(s, 1 / 60);
      walked += s.speed / 60;
      expect(canStand(s.x, s.y, 2)).toBe(true);
      expect(Math.hypot(s.x - WARRIOR_HOME.x, s.y - WARRIOR_HOME.y)).toBeLessThanOrEqual(WARRIOR_ROAM * 1.4);
    }
    expect(walked).toBeGreaterThan(600);
    expect(s.blows).toBeGreaterThanOrEqual(8);
  });
  it('keeps her hair lying down her back when she stands, and never lets it swing into her back', () => {
    const pose = createWarriorPose();
    const off = () => WARRIOR_HAIR.map((_, i) => WARRIOR_HAIR.slice(0, i + 1).reduce((sum, name) => sum + pose.angles[name][0], 0));
    for (let i = 0; i < 40; i++) {
      warriorPose({ gait: 0, walk: 0, time: i / 4, swing: NO_SWING }, WARRIOR_STRIDE_UNITS, pose);
      // The head looks about; the hair stays on the back instead of turning with it.
      expect(Math.abs(pose.angles.Hair[1] + pose.angles.Head[1])).toBeLessThan(.06);
      for (const lifted of off()) { expect(lifted).toBeGreaterThanOrEqual(0); expect(lifted).toBeLessThan(.12); }
    }
    for (let i = 0; i <= 50; i++) {
      warriorPose({ gait: 0, walk: 0, time: 0, swing: warriorSwing(i / 50) }, WARRIOR_STRIDE_UNITS, pose);
      for (const lifted of off()) expect(lifted).toBeGreaterThanOrEqual(0);
    }
  });
  it('moves her hair with her body: it sways with each step, and a quick turn throws it before it settles', () => {
    const pose = createWarriorPose(), side: number[] = [], lift: number[] = [];
    for (let i = 0; i < 64; i++) {
      warriorPose({ gait: i / 64 * Math.PI * 2, walk: 1, time: 0, swing: NO_SWING }, WARRIOR_STRIDE_UNITS, pose);
      side.push(pose.angles.Hair4[2]); lift.push(pose.angles.Hair4[0]);
    }
    expect(Math.max(...side) - Math.min(...side)).toBeGreaterThan(.08);
    expect(Math.max(...lift) - Math.min(...lift)).toBeGreaterThan(.04);
    const hair = createHairSpring();
    for (let i = 0; i < 60; i++) stepHair(hair, 0, 0, 1 / 60);
    expect(hair.back).toBe(0);
    let thrown = 0;
    for (let i = 1; i <= 15; i++) { stepHair(hair, i / 15 * 1.5, 0, 1 / 60); thrown = Math.max(thrown, hair.back); }
    expect(thrown).toBeGreaterThan(.05);
    for (let i = 0; i < 240; i++) stepHair(hair, 1.5, 0, 1 / 60);
    expect(Math.abs(hair.back)).toBeLessThan(.005);
    expect(Math.abs(hair.side)).toBeLessThan(.005);
  });
  it('carries the axe like the dark barbarian his cleaver: elbow bent, the arm swinging against its own leg', () => {
    const at = (gait: number, walk: number) => warriorPose({ gait, walk, time: 0, swing: NO_SWING }, WARRIOR_STRIDE_UNITS).angles;
    expect(at(0, 0).RFore[0]).toBeLessThan(-.2);
    // Right heel down in front at gait 0: the right arm is back and the left arm forward; half a cycle on, the reverse.
    expect(at(0, 1).RArm[0]).toBeGreaterThan(.15);
    expect(at(0, 1).LArm[0]).toBeLessThan(-.15);
    expect(at(Math.PI, 1).RArm[0]).toBeLessThan(-.1);
    expect(at(Math.PI, 1).LArm[0]).toBeGreaterThan(.15);
    // The axe itself hangs steady: the whole arm turns it by far less than the shoulder swings.
    const turn = (gait: number) => { const a = at(gait, 1); return a.RArm[0] + a.RFore[0] + a.RHand[0]; };
    expect(Math.abs(turn(0) - turn(Math.PI))).toBeLessThan(.25);
  });
});
