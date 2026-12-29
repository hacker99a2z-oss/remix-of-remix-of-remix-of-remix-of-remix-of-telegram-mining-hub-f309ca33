import palace from '@/assets/snow-palace.webp.asset.json';
import { WORLD, WORLD_ORIGIN, TILT_BOX } from '@/game/map-size';
import { standUpright } from '@/game/map-view';

// The castle cut out of the owner's snowy kingdom picture, in the old picture's map px.
// It fills the world's top-left corner, as in that picture (owner request): its roofs reach up into
// the strip added above the old picture. `foot` is the bottom of its front steps, which sets the depth sort.
const SPRITE = { w: 900, h: 1067 };
export const SNOW_PALACE = { centreX: 150, foot: 170, width: 320 };

export function SnowPalace() {
  const { centreX, foot, width } = SNOW_PALACE;
  const height = width * SPRITE.h / SPRITE.w;
  // The map leans away from the viewer; without this the palace lies on it and looks slanted.
  const { shear, stretch } = standUpright(TILT_BOX, { x: centreX + WORLD_ORIGIN.x, y: foot + WORLD_ORIGIN.y });
  return (
    <img data-testid="snow-palace" src={palace.url} alt="Blue-roofed stone palace with red flags" draggable={false}
      width={width} height={height} fetchPriority="high" decoding="async"
      className="pointer-events-none absolute max-w-none select-none"
      style={{ left: centreX - width / 2, top: foot - height, zIndex: Math.round(foot), transformOrigin: '50% 100%', transform: `matrix(1, 0, ${shear}, ${stretch}, 0, 0)`, filter: 'drop-shadow(0 5px 6px rgba(70, 95, 150, .4))' }} />
  );
}
