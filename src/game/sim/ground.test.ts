import { describe, expect, it } from 'vitest';
import { canStand, clearLine, findPath } from './ground';

describe('map ground', () => {
  it('lets feet stand on the stone road and the open lawn, not on trees, the statue or the wall', () => {
    expect(canStand(1060, 510)).toBe(true);   // road through the gate
    expect(canStand(750, 180)).toBe(true);    // big lawn
    expect(canStand(900, 420)).toBe(false);   // trees beside the path
    expect(canStand(420, 330)).toBe(false);   // lion statue
    expect(canStand(600, 800)).toBe(false);   // south wall
  });
  it('finds a way round scenery that stands between two open spots', () => {
    const from = { x: 1034, y: 522 }, to = { x: 700, y: 620 };
    expect(clearLine(from, to)).toBe(false);
    const path = findPath(from, to);
    expect(path).not.toBeNull();
    let at = from;
    for (const p of path ?? []) { expect(clearLine(at, p)).toBe(true); at = p; }
    expect(Math.hypot(at.x - to.x, at.y - to.y)).toBeLessThan(1);
  });
});
