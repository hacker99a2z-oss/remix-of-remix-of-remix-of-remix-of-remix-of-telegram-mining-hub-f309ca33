import { describe, expect, it } from 'vitest';
import { reaperPose } from '../reaper-pose';
import { createReaper, reaperLeap, reaperLeapAt, stepReaper, REAPER_HEIGHT, REAPER_HITS, REAPER_LEAP, REAPER_WALK, REAPER_YAW, type ReaperAttack } from './reaper';

const DT = 1 / 60;
const at = (attack: ReaperAttack, t: number) => { const s = createReaper(); s.mode = 'attack'; s.attack = attack; s.timer = 0; while (s.timer < t) stepReaper(s, DT); return s; };

describe('winged reaper', () => {
  it('walks forward, to its left, back and to its right in turn, and attacks after each', () => {
    const s = createReaper(), done: string[] = [];
    let was = s.mode, from = { x: 0, z: 0 };
    for (let i = 0; i < 60 * 40; i++) {
      stepReaper(s, DT);
      if (s.mode === 'walk' && was !== 'walk') from = { x: s.gx, z: s.gz };
      if (was === 'walk' && s.mode !== 'walk') {
        const dx = s.gx - from.x, dz = s.gz - from.z, ahead = dx * Math.sin(REAPER_YAW) + dz * Math.cos(REAPER_YAW), left = dx * Math.cos(REAPER_YAW) - dz * Math.sin(REAPER_YAW);
        done.push(Math.abs(ahead) > Math.abs(left) ? (ahead > 0 ? 'forward' : 'back') : (left > 0 ? 'left' : 'right'));
        expect(Math.hypot(ahead, left)).toBeCloseTo(REAPER_WALK, 1);
      }
      if (s.mode === 'attack' && was !== 'attack') done.push('attack');
      was = s.mode;
    }
    expect(done.slice(1, 9)).toEqual(['forward', 'attack', 'left', 'attack', 'back', 'attack', 'right', 'attack']);
  });
  it('steps with its rods: a planted one never slides and two always stand while it walks', () => {
    const s = createReaper();
    let steps = 0;
    for (let i = 0; i < 60 * 40; i++) {
      const was = s.feet.map(f => ({ ...f }));
      stepReaper(s, DT);
      if (s.mode === 'attack') continue;
      const up = s.feet.filter(f => f.lift > 0).length;
      expect(up).toBeLessThanOrEqual(2);
      if (up && !was.some(f => f.lift > 0)) steps++;
      s.feet.forEach((f, n) => { if (f.lift === 0 && was[n]?.lift === 0) expect(Math.hypot(f.x - (was[n]?.x ?? 0), f.z - (was[n]?.z ?? 0))).toBeLessThan(.02); });
    }
    expect(steps).toBeGreaterThan(20);
  });
  it('presses the rods down before it leaves the ground, and is down again when the slash lands', () => {
    expect(reaperLeapAt(REAPER_LEAP.pressed)).toEqual({ alt: 0, press: 1 });
    expect(reaperLeapAt(REAPER_HITS.leapUp[0] ?? 0).alt).toBe(REAPER_HEIGHT);
    expect(reaperLeapAt(REAPER_HITS.leapDown[0] ?? 0).alt).toBe(0);
  });
  it('strikes up at an enemy in the air and down at one on the ground', () => {
    expect(reaperLeap('air', 1)).toBe('leapUp');
    expect(reaperLeap('ground', 0)).toBe('leapDown');
    expect([0, 1].map(n => reaperLeap(null, n))).toEqual(['leapUp', 'leapDown']);
    const high = reaperPose(at('leapUp', 1.31), 0).scythe, low = reaperPose(at('leapDown', 1.67), 0).scythe;
    expect(high.shaft[1]).toBeGreaterThan(.5);
    expect(low.blade[1]).toBeLessThan(-.9);
    expect(Math.min(high.hold, high.left, low.hold, low.left)).toBe(1);
  });
  it('chops from over its right shoulder down to its left', () => {
    const up = reaperPose(at('chop', .55), 0).scythe, down = reaperPose(at('chop', .9), 0).scythe;
    expect(up.shaft[1]).toBeGreaterThan(.5); expect(up.shaft[0]).toBeLessThan(0);
    expect(down.shaft[1]).toBeLessThan(.1); expect(down.shaft[0]).toBeGreaterThan(0);
  });
});
