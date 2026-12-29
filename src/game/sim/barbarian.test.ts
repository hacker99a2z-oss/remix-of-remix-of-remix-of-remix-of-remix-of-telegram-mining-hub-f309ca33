import { describe, expect, it } from 'vitest';
import { canStand } from './ground';
import { groundDistance } from './orc';
import { createBarbarian, barbarianSwing, stepBarbarian, BARBARIAN_HIT_1, BARBARIAN_HIT_2, BARBARIAN_HOME, BARBARIAN_GUARD, BARBARIAN_ROAM, BARBARIAN_REACH, BARBARIAN_WIND_1, BARBARIAN_WIND_2 } from './barbarian';

const run = (s: ReturnType<typeof createBarbarian>, enemy: { x: number; y: number } | null, seconds: number) => {
  let hits = 0;
  for (let i = 0; i < seconds * 60; i++) if (stepBarbarian(s, enemy, 1 / 60)) hits++;
  return hits;
};

describe('barbarian orc', () => {
  it('wanders from spot to spot on open ground, never onto trees, bushes or walls', () => {
    const s = createBarbarian();
    const stops: { x: number; y: number }[] = [];
    let was = s.mode;
    for (let i = 0; i < 60 * 240; i++) {
      stepBarbarian(s, null, 1 / 60);
      expect(canStand(s.x, s.y, 2)).toBe(true);
      expect(Math.hypot(s.x - s.roam.home.x, s.y - s.roam.home.y)).toBeLessThanOrEqual(BARBARIAN_ROAM * 1.5);
      if (s.mode === 'pause' && was === 'patrol') stops.push({ x: s.x, y: s.y });
      was = s.mode;
    }
    expect(stops.length).toBeGreaterThanOrEqual(4);
    expect(new Set(stops.map(p => `${Math.round(p.x / 20)},${Math.round(p.y / 20)}`)).size).toBeGreaterThanOrEqual(3);
    expect(s.hits).toBe(0);
  });
  it('leaves a far-away enemy alone', () => {
    const s = createBarbarian();
    expect(run(s, { x: BARBARIAN_HOME.x - 400, y: BARBARIAN_HOME.y }, 20)).toBe(0);
    expect(s.mode === 'patrol' || s.mode === 'pause').toBe(true);
  });
  it('comes for an enemy at his post from the far end of his beat', () => {
    const s = createBarbarian();
    Object.assign(s, { x: BARBARIAN_HOME.x + 30, y: BARBARIAN_HOME.y + 10, mode: 'patrol' });
    expect(run(s, { x: BARBARIAN_HOME.x + 100, y: BARBARIAN_HOME.y + 60 }, 8)).toBeGreaterThanOrEqual(1);
  });
  it('goes up to a close enemy and lands his cuts', () => {
    const s = createBarbarian();
    const enemy = { x: BARBARIAN_HOME.x + 100, y: BARBARIAN_HOME.y + 60 };
    const hits = run(s, enemy, 4);
    expect(hits).toBeGreaterThanOrEqual(1);
    expect(s.hits).toBe(hits);
    expect(groundDistance(s, enemy)).toBeLessThanOrEqual(BARBARIAN_REACH + 1);
  });
  it('misses when the enemy steps away while the cleaver is up', () => {
    const s = createBarbarian();
    const enemy = { x: BARBARIAN_HOME.x - 60, y: BARBARIAN_HOME.y };
    while (s.mode !== 'attack') stepBarbarian(s, enemy, 1 / 60);
    expect(run(s, { x: enemy.x - 150, y: enemy.y }, 2)).toBe(0);
  });
  it('never follows an enemy beyond his post', () => {
    const s = createBarbarian();
    let farthest = 0;
    for (let i = 0; i < 30 * 60; i++) {
      stepBarbarian(s, { x: BARBARIAN_HOME.x - BARBARIAN_GUARD - 5, y: BARBARIAN_HOME.y }, 1 / 60);
      farthest = Math.max(farthest, Math.hypot(s.x - BARBARIAN_HOME.x, s.y - BARBARIAN_HOME.y));
    }
    expect(s.hits).toBe(0);
    expect(farthest).toBeLessThan(BARBARIAN_GUARD);
  });
  it('cuts twice per attack: from his upper right to the lower left, then from his upper left to the lower right', () => {
    const none = { highRight: 0, lowLeft: 0, highLeft: 0, lowRight: 0 };
    expect(barbarianSwing(0)).toEqual(none);
    expect(barbarianSwing(BARBARIAN_WIND_1)).toEqual({ ...none, highRight: 1 });
    expect(barbarianSwing(BARBARIAN_HIT_1)).toEqual({ ...none, lowLeft: 1 });
    expect(barbarianSwing(BARBARIAN_WIND_2)).toEqual({ ...none, highLeft: 1 });
    expect(barbarianSwing(BARBARIAN_HIT_2)).toEqual({ ...none, lowRight: 1 });
    expect(barbarianSwing(1)).toEqual(none);
    expect(BARBARIAN_WIND_1 < BARBARIAN_HIT_1 && BARBARIAN_HIT_1 < BARBARIAN_WIND_2 && BARBARIAN_WIND_2 < BARBARIAN_HIT_2).toBe(true);
  });
  it('lands both cuts of one attack on an enemy who stays in reach', () => {
    const s = createBarbarian();
    const enemy = { x: BARBARIAN_HOME.x - 30, y: BARBARIAN_HOME.y };
    while (s.mode !== 'attack') stepBarbarian(s, enemy, 1 / 60);
    let hits = 0;
    while (s.mode === 'attack') if (stepBarbarian(s, enemy, 1 / 60)) hits++;
    expect(hits).toBe(2);
  });
});
