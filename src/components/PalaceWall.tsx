import wall from '@/assets/palace-wall-joined.webp.asset.json';
import { WORLD, WORLD_ORIGIN, TILT_BOX } from '@/game/map-size';
import { standUpright } from '@/game/map-view';

// The boundary wall from the palace's right side up to its first torch pillar, redrawn from the owner's
// kingdom picture and placed relative to the palace as it is there. Old-picture map px; `right` is the
// pillar's outer edge and `foot` its base, which sets the depth sort (the wall's left end tucks behind the palace).
// The wall reaches far enough left that, after each sprite's own upright shear, it still tucks behind the palace's back-right tower.
const SPRITE = { w: 720, h: 338 };
export const PALACE_WALL = { right: 499, foot: 5, width: 238.5 };

export function PalaceWall() {
  const { right, foot, width } = PALACE_WALL;
  const height = width * SPRITE.h / SPRITE.w;
  const { shear, stretch } = standUpright(TILT_BOX, { x: right - width / 2 + WORLD_ORIGIN.x, y: foot + WORLD_ORIGIN.y });
  return (
    <img data-testid="palace-wall" src={wall.url} alt="Stone boundary wall ending in a torch pillar" draggable={false}
      width={width} height={height} decoding="async"
      className="pointer-events-none absolute max-w-none select-none"
      style={{ left: right - width, top: foot - height, zIndex: Math.max(1, Math.round(foot)), transformOrigin: '50% 100%', transform: `matrix(1, 0, ${shear}, ${stretch}, 0, 0)`, filter: 'drop-shadow(0 4px 5px rgba(20, 70, 10, .4))' }} />
  );
}
