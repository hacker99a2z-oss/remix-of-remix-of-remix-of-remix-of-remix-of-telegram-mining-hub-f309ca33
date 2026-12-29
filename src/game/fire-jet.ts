// The fire dragon's flame as plain numbers: a fixed pool of puffs blown from the mouth, each slowing, swelling,
// rising and burning out. No three.js here: the scene only draws the pool.
export const FIRE_PUFFS = 300;
/** Puffs blown a second at full strength, and how long one burns, in seconds. */
const RATE = 190, LIFE = .95;
/** Speed out of the mouth, in model units a second, how fast that is lost, and how fast the hot air rises. */
const SPEED = 4.3, DRAG = 2.5, RISE = .5, SPRAY = .1;

export type FireJet = {
  /** x, y, z per puff, in the scene's units. */
  at: Float32Array; vel: Float32Array;
  /** 0 just blown to 1 burnt out; 1 is also a free slot. */
  age: Float32Array;
  /** Each puff's own size and burn rate, 0..1. */
  seed: Float32Array;
  next: number; owed: number; rng: number;
};
export const createFireJet = (): FireJet => ({
  at: new Float32Array(FIRE_PUFFS * 3), vel: new Float32Array(FIRE_PUFFS * 3), age: new Float32Array(FIRE_PUFFS).fill(1), seed: new Float32Array(FIRE_PUFFS), next: 0, owed: 0, rng: 7,
});
function random(jet: FireJet): number {
  let t = (jet.rng += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Advances the flame: `strength` 0..1 blows new puffs from `mouth` along the unit vector `aim`; `scale` is scene units per model unit; `drift` is
 * how far the scene itself moved over the map this step, so burning puffs hang in the air behind a flying dragon. Returns the puffs still burning. */
export function stepFireJet(jet: FireJet, dt: number, strength: number, mouth: readonly [number, number, number], aim: readonly [number, number, number], scale: number, drift: readonly [number, number, number] = [0, 0, 0]): number {
  let burning = 0;
  const slow = Math.exp(-DRAG * dt);
  for (let i = 0; i < FIRE_PUFFS; i++) {
    const age = jet.age[i] ?? 1;
    if (age >= 1) continue;
    const a = Math.min(1, age + dt / (LIFE * (.75 + .5 * (jet.seed[i] ?? 0))));
    jet.age[i] = a;
    if (a >= 1) continue;
    burning++;
    const k = i * 3;
    jet.vel[k] = (jet.vel[k] ?? 0) * slow; jet.vel[k + 1] = (jet.vel[k + 1] ?? 0) * slow + RISE * scale * a * dt * 4; jet.vel[k + 2] = (jet.vel[k + 2] ?? 0) * slow;
    jet.at[k] = (jet.at[k] ?? 0) + (jet.vel[k] ?? 0) * dt - drift[0]; jet.at[k + 1] = (jet.at[k + 1] ?? 0) + (jet.vel[k + 1] ?? 0) * dt - drift[1]; jet.at[k + 2] = (jet.at[k + 2] ?? 0) + (jet.vel[k + 2] ?? 0) * dt - drift[2];
  }
  jet.owed = strength > .01 ? jet.owed + RATE * strength * dt : 0;
  while (jet.owed >= 1) {
    jet.owed -= 1;
    const i = jet.next; jet.next = (jet.next + 1) % FIRE_PUFFS;
    const k = i * 3, speed = SPEED * scale * (.7 + .5 * random(jet)) * (.55 + .45 * strength), back = random(jet) * dt;
    for (let c = 0; c < 3; c++) {
      const v = ((aim[c] ?? 0) + (random(jet) - .5) * 2 * SPRAY) * speed;
      jet.vel[k + c] = v; jet.at[k + c] = (mouth[c] ?? 0) + v * back;
    }
    jet.age[i] = 0; jet.seed[i] = random(jet); burning++;
  }
  return burning;
}
