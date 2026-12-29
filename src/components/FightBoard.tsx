import { useRef, useState } from "react";
import board from "@/assets/fight-board-slim.webp.asset.json";

// The owner-marked wooden board at the mouth of the battleground road, in world px.
// FEET are the centres of the two pits its posts stand in (where he marked them); the
// picture is sheared so the right post reaches its own (higher) pit while both posts stay upright.
const FEET = { left: { x: 1073, y: 625 }, right: { x: 1309, y: 625 } };
// Where the posts' centres sit in the picture, as fractions of its width.
const POSTS = { left: 63.5 / 506, right: 443.5 / 506 };
const ASPECT = 436 / 506;
const WIDTH = (FEET.right.x - FEET.left.x) / (POSTS.right - POSTS.left);
const HEIGHT = WIDTH * ASPECT;
const SHEAR = Math.atan2(FEET.right.y - FEET.left.y, FEET.right.x - FEET.left.x);
// How far below a pit's centre its post ends: under the pit's front rim, so the post reads as sunk in.
const SUNK = 10;
const PITS = [FEET.left, FEET.right];
// A tap is shorter than the press animation, so the button stays down at least this long.
const PRESS_MS = 160;

export function FightBoard({ onFight }: { onFight?: () => void }) {
  const [pressed, setPressed] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downAt = useRef(0);
  const press = () => {
    if (release.current) clearTimeout(release.current);
    downAt.current = performance.now();
    setPressed(true);
  };
  const lift = () => {
    if (release.current) clearTimeout(release.current);
    release.current = setTimeout(() => setPressed(false), Math.max(0, PRESS_MS - (performance.now() - downAt.current)));
  };
  return (
    <>
    {PITS.map(pit => <span key={pit.x} className="fight-pit" style={{ left: pit.x, top: pit.y }} />)}
    <div
      data-testid="fight-board"
      className="fight-board absolute"
      style={{
        left: FEET.left.x - POSTS.left * WIDTH, top: FEET.left.y + SUNK - HEIGHT, width: WIDTH, height: HEIGHT,
        transform: `skewY(${SHEAR}rad)`, transformOrigin: `${POSTS.left * 100}% 100%`,
      }}
    >
      <img src={board.url} alt="" draggable={false} decoding="async" className="pointer-events-none absolute inset-0 h-full w-full max-w-none select-none" />
      {/* The Fight button sits inside the board, on its bottom plank. */}
      <button
        type="button"
        data-testid="fight-button"
        data-pressed={pressed}
        className="fight-button"
        onPointerDown={press}
        onPointerUp={lift}
        onPointerLeave={lift}
        onPointerCancel={lift}
        onKeyDown={event => { if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) press(); }}
        onKeyUp={lift}
        onClick={onFight}
      >
        <span className="fight-button-cap">FIGHT</span>
      </button>
    </div>
    {PITS.map(pit => <span key={pit.x} className="fight-pit fight-pit-rim" style={{ left: pit.x, top: pit.y }} />)}
    </>
  );
}
