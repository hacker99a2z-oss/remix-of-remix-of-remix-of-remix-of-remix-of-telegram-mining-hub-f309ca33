import { describe, expect, it } from 'vitest';
import { canStand } from './ground';
import { VIEW_ELEVATION } from './player';
import { createGolem, golemSwing, stepGolem, GOLEM_HEIGHT, GOLEM_HIT, GOLEM_ROAM, GOLEM_RAISED, GOLEM_STRIDE_UNITS, GOLEM_WALK } from './golem';

describe('stone golem', () => {
  it('wanders from spot to spot on open ground, never onto trees, bushes or walls', () => {
    const s = createGolem();
    const stops = new Set<string>();
    let was = s.mode;
    for (let i = 0; i < 300 * 60; i++) {
      stepGolem(s, 1 / 60);
      expect(canStand(s.x, s.y, 2)).toBe(true);
      expect(Math.hypot(s.x - s.roam.home.x, s.y - s.roam.home.y)).toBeLessThanOrEqual(GOLEM_ROAM * 1.5);
      if (s.mode === 'pause' && was === 'patrol') stops.add(`${Math.round(s.x / 20)},${Math.round(s.y / 20)}`);
      was = s.mode;
    }
    expect(stops.size).toBeGreaterThanOrEqual(3);
  });
  it('steps exactly as far as he travels, so his feet do not slide', () => {
    const s = createGolem();
    let ground = 0;
    for (let i = 0; i < 40 * 60; i++) {
      const x = s.x, y = s.y;
      stepGolem(s, 1 / 60);
      ground += Math.hypot(s.x - x, (s.y - y) / Math.sin(VIEW_ELEVATION));
      expect(s.speed).toBeLessThanOrEqual(GOLEM_WALK + 1e-6);
    }
    expect(ground).toBeGreaterThan(50);
    expect(s.gait).toBeCloseTo(ground / (GOLEM_STRIDE_UNITS * GOLEM_HEIGHT) * Math.PI * 2, 6);
  });
  it('stops and makes one cut at every stop, standing still while he does', () => {
    const s = createGolem();
    let cuts = 0, stops = 0, mode = s.mode;
    for (let i = 0; i < 90 * 60; i++) {
      const x = s.x, y = s.y;
      if (stepGolem(s, 1 / 60)) cuts++;
      if (s.mode === 'attack') { expect(s.x).toBe(x); expect(s.y).toBe(y); }
      if (s.mode === 'rest' && mode !== 'rest') stops++;
      mode = s.mode;
    }
    expect(stops).toBeGreaterThanOrEqual(4);
    expect(cuts).toBe(s.cuts);
    expect(cuts === stops || cuts === stops + 1).toBe(true);
  });
  it('raises the sword fully before it comes down', () => {
    expect(golemSwing(0)).toEqual({ raise: 0, chop: 0 });
    expect(golemSwing(GOLEM_RAISED)).toEqual({ raise: 1, chop: 0 });
    expect(golemSwing(GOLEM_HIT)).toEqual({ raise: 1, chop: 1 });
    expect(golemSwing(1)).toEqual({ raise: 0, chop: 0 });
    let last = 0;
    for (let t = 0; t <= GOLEM_RAISED; t += .01) { const r = golemSwing(t).raise; expect(r).toBeGreaterThanOrEqual(last); last = r; }
  });
});
