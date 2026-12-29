import houseLeft from '@/assets/snow-house-left.webp.asset.json';
import houseRight from '@/assets/snow-house-right.webp.asset.json';
import { WORLD, WORLD_ORIGIN, TILT_BOX } from '@/game/map-size';
import { standUpright } from '@/game/map-view';

// The two small snow-roofed cottages cut out of the owner's snowy kingdom picture, one on each side of
// the palace and offset from it as they are there. Old-picture map px; `foot` is the base's front edge.
export const SNOW_HOUSES = [
  { x: 374, foot: 108, width: 190, url: houseRight.url, w: 500, h: 358, alt: 'Snow-roofed cottage right of the palace' },
  { x: 58, foot: 252, width: 150, url: houseLeft.url, w: 500, h: 495, alt: 'Snow-roofed cottage left of the palace' },
];

export function SnowHouses() {
  return (
    <>
      {SNOW_HOUSES.map(({ x, foot, width, url, w, h, alt }) => {
        const height = width * h / w;
        const { shear, stretch } = standUpright(TILT_BOX, { x: x + WORLD_ORIGIN.x, y: foot + WORLD_ORIGIN.y });
        return (
          <img key={url} data-testid="snow-house" src={url} alt={alt} draggable={false}
            width={width} height={height} decoding="async"
            className="pointer-events-none absolute max-w-none select-none"
            style={{ left: x - width / 2, top: foot - height, zIndex: Math.round(foot), transformOrigin: '50% 100%', transform: `matrix(1, 0, ${shear}, ${stretch}, 0, 0)`, filter: 'drop-shadow(0 4px 5px rgba(70, 95, 150, .4))' }} />
        );
      })}
    </>
  );
}
