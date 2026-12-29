import { describe, expect, it } from 'vitest';
import rig from '@/game/fire-dragon-rig.json';
import { createDragonKit, createDragonPose, type DragonLeg, type DragonPose } from '@/game/dragon-pose';
import { add, dot, len, qmul, sub, turn, unit, type Vec } from '@/game/pose-math';
import { canStand } from '@/game/sim/ground';
import { sceneryTop } from '@/game/sim/scenery-tops';
import { createFireDragon, fireDragonShow, stepFireDragon, FIRE_DRAGON_RISE, FIRE_DRAGON_STRIDE_UNITS, type FireDragonState } from '@/game/sim/fire-dragon';

const kit = createDragonKit(rig, { centre: { LH: 0, LF: 0, RH: 0, RF: 0 }, jaw: [0, .5], roarLift: -.12 });
const LEGS: DragonLeg[] = ['LH', 'LF', 'RH', 'RF'];
const live = (seconds: number, each: (s: FireDragonState) => void) => {
  const s = createFireDragon();
  for (let i = 0; i < seconds * 60; i++) { stepFireDragon(s, 1 / 60); each(s); }
  return s;
};
const poseOf = (s: FireDragonState) => kit.pose({ gait: s.gait, walk: 0, travel: s.travel, time: 0, tail: s.tail, ...fireDragonShow(s) }, FIRE_DRAGON_STRIDE_UNITS, createDragonPose());

describe('fire dragon', () => {
  it('walks, breathes fire on the ground, flies, breathes fire from the air and lands, over and over', () => {
    const seen = new Set<string>();
    const s = live(300, d => {
      const show = fireDragonShow(d);
      if (d.mode === 'patrol' && d.speed > 5) seen.add('walk');
      if (d.mode === 'breath' && show.fire > .9) seen.add('ground fire');
      if (d.mode === 'fly' && show.fire > .9) seen.add('air fire');
      if (d.mode === 'fly' && d.flap < .1) seen.add('glide');
      if (d.mode === 'fly' && d.flap > .8) seen.add('beat');
    });
    expect([...seen].sort()).toEqual(['air fire', 'beat', 'glide', 'ground fire', 'walk']);
    expect(s.flights).toBeGreaterThanOrEqual(3); expect(s.breaths).toBeGreaterThanOrEqual(3);
  });

  it('keeps its wings folded while it walks and never leaves the ground without opening them', () => {
    live(120, d => {
      const open = Math.min(...fireDragonShow(d).air.wing.open);
      if (d.mode === 'patrol') { expect(open).toBe(0); expect(d.height).toBe(0); }
      if (d.height > .01) expect(open).toBeGreaterThan(.75);
    });
  });

  it('on the ground folds each wing shut against its body: wrist back on the shoulder, elbow behind, fingers in one bundle down to the tail', () => {
    const J = (n: string) => (rig.head as Record<string, number[]>)[n] as Vec, tip = (n: string) => (rig.tail as Record<string, number[]>)[n] as Vec;
    const wing = (pose: DragonPose) => {
      const body = qmul(qmul(pose.local.Hips, pose.local.Spine), pose.local.Chest), arm = qmul(body, pose.local.LWingArm), fore = qmul(arm, pose.local.LWingFore);
      const elbow = add(J('LWingArm'), turn(arm, sub(J('LWingFore'), J('LWingArm')))), wrist = add(elbow, turn(fore, sub(J('LFinger1'), J('LWingFore'))));
      const fingers = ([1, 2, 3, 4] as const).map(i => turn(qmul(fore, pose.local[`LFinger${i}`]), sub(tip(`LFinger${i}`), J(`LFinger${i}`))));
      return { shoulder: J('LWingArm'), elbow, wrist, fingers, tips: fingers.map(f => add(wrist, f)) };
    };
    const walking = createFireDragon(); walking.mode = 'patrol';
    const shut = wing(poseOf(walking));
    expect(len(sub(shut.wrist, shut.shoulder))).toBeLessThan(.1);
    expect(shut.elbow[2]).toBeLessThan(shut.shoulder[2] - .2);
    const first = unit(shut.fingers[0] as Vec), last = unit(shut.fingers[3] as Vec);
    expect(Math.acos(dot(first, last)) * 180 / Math.PI).toBeLessThan(15);
    for (const t of shut.tips) { expect(t[2]).toBeLessThan(J('Hips')[2] - .3); expect(t[1]).toBeLessThan(shut.wrist[1] - .1); expect(Math.abs(t[0])).toBeLessThan(.2); }
    let flying: FireDragonState | null = null;
    live(40, d => { if (!flying && d.mode === 'fly' && d.timer > 4) flying = structuredClone(d); });
    if (!flying) throw new Error('it never flew');
    const spread = wing(poseOf({ ...(flying as FireDragonState), pitch: 0, roll: 0, beat: Math.PI / 2 }));
    expect(spread.tips[0]?.[0]).toBeGreaterThan(1.1);
    expect(len(sub(spread.wrist, spread.shoulder))).toBeGreaterThan(.5);
  });

  it('trails its hind legs behind it and folds its paws up in flight, and has all four feet down to land', () => {
    let flying: FireDragonState | null = null, landed: FireDragonState | null = null;
    live(80, d => {
      if (!flying && d.mode === 'fly' && d.timer > 4) flying = structuredClone(d);
      if (!landed && d.flights === 1 && d.mode === 'settle' && d.timer > 1.9) landed = structuredClone(d);
    });
    if (!flying || !landed) throw new Error('it never flew and landed');
    const up = poseOf({ ...(flying as FireDragonState), pitch: 0, roll: 0 }), down = poseOf(landed);
    for (const leg of LEGS) {
      const held = kit.ankle(up, leg), stood = kit.ankle(down, leg), rest = kit.foot(leg, 0, 0, 1, 1).at;
      expect(held[1]).toBeGreaterThan(rest[1] + .15);
      if (leg.endsWith('H')) expect(held[2]).toBeLessThan(rest[2] - .2);
      expect(Math.hypot(stood[0] - rest[0], stood[1] - rest[1], stood[2] - rest[2])).toBeLessThan(.02);
    }
  });

  it('never stands stuck: it keeps walking on to its next stop', () => {
    let waited = 0, longest = 0;
    live(600, d => { waited = d.mode === 'patrol' && d.stepping < .5 ? waited + 1 / 60 : 0; longest = Math.max(longest, waited); });
    expect(longest).toBeLessThan(4);
  });

  it('clears the trees, walls and statue under its flight and lands on open ground', () => {
    live(400, d => {
      if (d.mode === 'fly') expect(d.height * FIRE_DRAGON_RISE).toBeGreaterThanOrEqual(sceneryTop(d.x, d.y));
      if (d.mode === 'settle') expect(canStand(d.x, d.y, 2)).toBe(true);
    });
  });

  it('banks into its turns: turning left its left wing goes down', () => {
    let steep = 0;
    live(80, d => { if (d.mode === 'fly' && Math.abs(d.veer) > .4 && Math.abs(d.roll) > .15) { expect(Math.sign(d.roll)).toBe(-Math.sign(d.veer)); steep++; } });
    expect(steep).toBeGreaterThan(30);
  });
});
