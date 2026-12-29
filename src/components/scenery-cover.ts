import { useCallback, useEffect, useRef, type RefObject } from 'react';
import heightMap from '@/assets/scenery-height.png.asset.json';
import { GROUND_ORIGIN } from '@/game/sim/ground';

// The map picture is flat, so trees, bushes and walls are given depth here: each scenery pixel knows how far
// below it its base stands (scenery-height.png, traced by scripts/ground/build.py). A model whose feet are
// above that base is behind the thing, so those pixels are cut out of the model (SceneryCut). The map picture
// is never painted again on top of anything: a second copy of it shows as patches over the board and the road.
type Scenery = { width: number; height: number; base: Uint8Array };

// The fight board's planks and its two posts, in native map px (FightBoard's box less the art layer's offset).
const BOARD = [[1028, 160, 1352, 350], [1054, 160, 1092, 440], [1290, 160, 1328, 440]] as const;

let loading: Promise<Scenery | null> | null = null;
function loadScenery(): Promise<Scenery | null> {
  loading ??= new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image); image.onerror = reject;
    image.src = heightMap.url;
  }).then(heights => {
    const width = heights.naturalWidth, height = heights.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(heights, 0, 0);
    const read = ctx.getImageData(0, 0, width, height).data, base = new Uint8Array(width * height);
    for (let i = 0; i < base.length; i++) base[i] = read[i * 4] ?? 0;
    // Nothing under the fight board stands in front of a model.
    for (const [x0, y0, x1, y1] of BOARD) for (let y = y0 - GROUND_ORIGIN.y; y < y1 - GROUND_ORIGIN.y; y++) {
      if (y >= 0 && y < height) base.fill(0, y * width + Math.max(0, x0 - GROUND_ORIGIN.x), y * width + Math.min(width, x1 - GROUND_ORIGIN.x));
    }
    return { width, height, base };
  }).catch(() => null);
  return loading;
}

/** What one model is cut with: opaque where scenery stands in front of it. `listeners` hear each repaint. */
export type CoverMask = { canvas: HTMLCanvasElement; listeners: Set<() => void> };
const masks = new WeakMap<Element, CoverMask>();
export function coverMask(element: Element, size: number): CoverMask {
  let mask = masks.get(element);
  if (!mask) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    mask = { canvas, listeners: new Set() };
    masks.set(element, mask);
  }
  return mask;
}

/** Returns draw(x, y): call it with the model's feet (native map px) whenever it moves. `size` and `feet` are its box and where the soles sit in it. */
export function useSceneryCover(wrapper: RefObject<HTMLDivElement | null>, size: number, feet: number) {
  const draw = useRef<((x: number, y: number, flying?: boolean) => void) | null>(null);
  useEffect(() => {
    const element = wrapper.current;
    if (!element) return;
    const mask = coverMask(element, size);
    const ctx = mask.canvas.getContext('2d');
    const image = ctx?.createImageData(size, size);
    let scenery: Scenery | null = null, alive = true, drawn = '', last: [number, number] | null = null;
    const repainted = (covered: number) => {
      element.dataset['covered'] = String(covered);
      for (const listener of mask.listeners) listener();
    };
    const paint = (x: number, y: number, flying = false) => {
      last = [x, y];
      if (!scenery || !ctx || !image) return;
      // In the air a model is above the scenery, so nothing stands in front of it.
      if (flying) { if (drawn !== 'air') { ctx.clearRect(0, 0, size, size); drawn = 'air'; repainted(0); } return; }
      const left = Math.round(x - size / 2), top = Math.round(y - feet);
      const key = `${left},${top}`;
      if (key === drawn) return;
      drawn = key;
      const out = image.data, { width, height, base } = scenery, sole = top + feet;
      let covered = 0;
      for (let py = 0; py < size; py++) {
        const my = top + py - GROUND_ORIGIN.y;
        for (let px = 0; px < size; px++) {
          const mx = left + px - GROUND_ORIGIN.x;
          const tall = mx >= 0 && my >= 0 && mx < width && my < height ? base[my * width + mx] ?? 0 : 0;
          // In front of the model when the thing's base stands lower on the map than the model's feet.
          const front = tall > 0 && top + py + tall - 1 > sole;
          out[(py * size + px) * 4 + 3] = front ? 255 : 0;
          if (front) covered++;
        }
      }
      ctx.putImageData(image, 0, 0);
      repainted(covered);
    };
    draw.current = paint;
    void loadScenery().then(s => { if (!alive) return; scenery = s; if (last) paint(last[0], last[1]); });
    return () => { alive = false; draw.current = null; };
  }, [wrapper, size, feet]);
  return useCallback((x: number, y: number, flying?: boolean) => draw.current?.(x, y, flying), []);
}
