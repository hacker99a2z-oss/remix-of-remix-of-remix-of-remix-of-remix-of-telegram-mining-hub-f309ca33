import tree1 from '@/assets/green-tree-1.webp.asset.json';
import tree2 from '@/assets/green-tree-2.webp.asset.json';
import tree3 from '@/assets/green-tree-3.webp.asset.json';
import { WORLD, WORLD_ORIGIN, TILT_BOX } from '@/game/map-size';
import { standUpright } from '@/game/map-view';

// Green pines (the owner asked for normal green trees instead of the snow-laden ones), standing in a band behind the palace's
// upper-left side, along the line the owner drew (back row first, so nearer trees overlap farther ones). Old-picture map px; `foot` is the trunk base and sets the depth sort.
const ART = [
  { url: tree1.url, w: 223, h: 300 },
  { url: tree2.url, w: 203, h: 300 },
  { url: tree3.url, w: 245, h: 300 },
];
export const SNOW_TREES = [
  { x: 205, foot: -410, height: 108, art: 1 },
  { x: 95, foot: -380, height: 112, art: 0 },
  { x: 160, foot: -345, height: 115, art: 2 },
  { x: 20, foot: -315, height: 110, art: 1 },
  { x: 105, foot: -280, height: 118, art: 0 },
  { x: -50, foot: -250, height: 112, art: 2 },
  { x: 45, foot: -225, height: 120, art: 1 },
  { x: -95, foot: -190, height: 110, art: 0 },
  { x: -15, foot: -170, height: 122, art: 2 },
  { x: -75, foot: -120, height: 120, art: 0 },
];

export function SnowTrees() {
  return (
    <>
      {SNOW_TREES.map(({ x, foot, height, art }, i) => {
        const { url, w, h } = ART[art]!;
        const width = height * w / h;
        const { shear, stretch } = standUpright(TILT_BOX, { x: x + WORLD_ORIGIN.x, y: foot + WORLD_ORIGIN.y });
        return (
          <img key={i} data-testid="snow-tree" src={url} alt="" aria-hidden="true" draggable={false}
            width={width} height={height} loading="lazy" decoding="async"
            className="pointer-events-none absolute max-w-none select-none"
            style={{ left: x - width / 2, top: foot - height, zIndex: Math.max(1, Math.round(foot)), transformOrigin: '50% 100%', transform: `matrix(1, 0, ${shear}, ${stretch}, 0, 0)`, filter: 'drop-shadow(0 3px 4px rgba(20, 70, 10, .4))' }} />
        );
      })}
    </>
  );
}
