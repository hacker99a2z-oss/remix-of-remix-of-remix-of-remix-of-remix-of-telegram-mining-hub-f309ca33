import { describe, expect, it } from 'vitest';
import { createBarbarian, stepBarbarian } from './barbarian';
import { createFireDragon, stepFireDragon } from './fire-dragon';
import { createGolem, stepGolem } from './golem';
import { createOrc, stepOrc } from './orc';

// The fight board's picture in native map px: planks and posts, down to the front of its pits.
const behindOrOnBoard = (x: number, y: number) => x > 1034 && x < 1348 && y > 175 && y < 490;

const walk = (at: () => { x: number; y: number }, step: () => void, seconds = 900) => {
  let crossed = 0, travelled = 0, last = { ...at() };
  for (let t = 0; t < seconds * 30; t++) {
    step();
    const { x, y } = at();
    if (behindOrOnBoard(x, y)) crossed++;
    travelled += Math.hypot(x - last.x, y - last.y);
    last = { x, y };
  }
  return { crossed, travelled };
};

describe('the fight board', () => {
  it('is never walked behind or over by the map characters', () => {
    const dragon = createFireDragon(), golem = createGolem(), orc = createOrc(), barbarian = createBarbarian();
    const walks = [
      walk(() => dragon, () => stepFireDragon(dragon, 1 / 30)),
      walk(() => golem, () => stepGolem(golem, 1 / 30)),
      walk(() => orc, () => stepOrc(orc, null, 1 / 30)),
      walk(() => barbarian, () => stepBarbarian(barbarian, null, 1 / 30)),
    ];
    for (const { crossed, travelled } of walks) {
      expect(crossed).toBe(0);
      expect(travelled).toBeGreaterThan(300); // still wandering, not stuck
    }
  });
});
