import { describe, expect, it } from 'vitest';
import { canStand } from './ground';
import { createWraith, stepWraith, wraithDiveHeight, wraithSwing, WRAITH_ALTITUDE, WRAITH_FLIGHT_EVERY, WRAITH_FLY, WRAITH_GLIDE, WRAITH_HIT, WRAITH_ROAM } from './wraith';

const GROUNDED = new Set(['glide', 'pause', 'slash', 'rest']);

describe('wraith', () => {
  it('moves from spot to spot over open ground and stays near its post', () => {
    const s = createWraith();
    const stops = new Set<string>();
    let was = s.mode;
    for (let i = 0; i < 300 * 60; i++) {
      stepWraith(s, 1 / 60);
      expect(canStand(s.x, s.y, 2)).toBe(true);
      expect(Math.hypot(s.x - s.roam.home.x, s.y - s.roam.home.y)).toBeLessThanOrEqual(WRAITH_ROAM * 1.5);
      if ((s.mode === 'pause' || s.mode === 'hover') && was !== s.mode) stops.add(`${Math.round(s.x / 20)},${Math.round(s.y / 20)}`);
      was = s.mode;
    }
    expect(stops.size).toBeGreaterThanOrEqual(3);
  });
  it('glides on the ground and flies at full height, faster than it glides', () => {
    const s = createWraith();
    let glideTop = 0, flyTop = 0, flown = 0, was = s.mode;
    for (let i = 0; i < 200 * 60; i++) {
      stepWraith(s, 1 / 60);
      if (GROUNDED.has(s.mode)) expect(s.alt).toBe(0);
      if (s.mode === 'fly' || s.mode === 'hover') expect(s.alt).toBe(WRAITH_ALTITUDE);
      if (s.mode === 'glide') glideTop = Math.max(glideTop, s.speed);
      if (s.mode === 'fly') { flyTop = Math.max(flyTop, s.speed); if (was !== 'fly') flown++; }
      was = s.mode;
    }
    expect(flown).toBeGreaterThanOrEqual(2);
    expect(glideTop).toBeGreaterThan(WRAITH_GLIDE * .8);
    expect(glideTop).toBeLessThanOrEqual(WRAITH_GLIDE + 1e-6);
    expect(flyTop).toBeGreaterThan(glideTop * 1.5);
    expect(flyTop).toBeLessThanOrEqual(WRAITH_FLY + 1e-6);
  });
  it('strikes once at every stop without moving, and from the air after every flight', () => {
    const s = createWraith();
    let strikes = 0, rests = 0, flights = 0, was = s.mode;
    for (let i = 0; i < 200 * 60; i++) {
      const x = s.x, y = s.y;
      if (stepWraith(s, 1 / 60)) strikes++;
      if (s.mode === 'slash' || s.mode === 'dive') { expect(s.x).toBe(x); expect(s.y).toBe(y); }
      if (s.mode === 'rest' && was !== 'rest') rests++;
      if (s.mode === 'dive' && was !== 'dive') { flights++; expect(was).toBe('hover'); }
      was = s.mode;
    }
    expect(strikes).toBeGreaterThanOrEqual(6);
    expect(strikes).toBe(s.strikes);
    expect(Math.abs(strikes - rests)).toBeLessThanOrEqual(1);
    expect(s.airStrikes).toBeGreaterThanOrEqual(2);
    expect(Math.abs(s.airStrikes - flights)).toBeLessThanOrEqual(1);
    expect(s.strikes - s.airStrikes).toBeGreaterThanOrEqual(s.airStrikes * (WRAITH_FLIGHT_EVERY - 1) - 2);
  });
  it('drops out of the air with the blade and is on the ground when it lands', () => {
    expect(wraithDiveHeight(0)).toBe(WRAITH_ALTITUDE);
    expect(wraithDiveHeight(WRAITH_HIT)).toBe(0);
    expect(wraithSwing(WRAITH_HIT)).toEqual({ raise: 1, chop: 1 });
    expect(wraithSwing(0)).toEqual({ raise: 0, chop: 0 });
    for (let k = 0, last = WRAITH_ALTITUDE; k <= 100; k++) { const h = wraithDiveHeight(k / 100); expect(h).toBeLessThanOrEqual(last); last = h; }
  });
});
