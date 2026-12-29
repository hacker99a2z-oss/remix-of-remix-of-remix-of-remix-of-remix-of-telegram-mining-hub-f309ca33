import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useAnimations, useGLTF } from '@react-three/drei';
import { Group, Mesh } from 'three';
import { SkeletonUtils } from 'three-stdlib';
import reaperModel from '@/assets/models/winged-reaper.glb.asset.json';

// Where it hovers, in native map px: open dirt to the right of the green wraith, outside the ground the wraith wanders over.
const POST = { x: 1780, y: 800 };
/** Turned a little to the left of straight out of the map, so the scythe and both wings show. */
const YAW = -.35;
// Canvas box in map px; FEET is where the cloak's hem touches the map inside it. The box leaves room for the
// wings and the scythe through the whole idle. Seen from the same low third-person angle as the other models.
const SIZE = 290, FEET = 185, PPU = 25, ELEVATION = 35 * Math.PI / 180;
/** Map pixels per model unit: it is 1.9 units to the horns, so it stands about 80 px high under its wings. */
const SCALE = 42 / PPU;

function ReaperModel({ wrapper }: { wrapper: RefObject<HTMLDivElement | null> }) {
  const root = useRef<Group>(null);
  const { scene, animations } = useGLTF(reaperModel.url);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const { actions, names } = useAnimations(animations, root);

  useLayoutEffect(() => {
    // The bones carry the wings far outside the mesh's own bounds, so it is never culled.
    model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false; } });
  }, [model]);
  // The file's one clip, the owner's Idle, loops the whole time.
  useEffect(() => {
    const idle = actions[names[0] ?? ''];
    idle?.reset().play();
    return () => { idle?.stop(); };
  }, [actions, names]);
  useFrame(() => { if (wrapper.current) wrapper.current.dataset['sceneReady'] = '1'; });

  return <group ref={root} scale={SCALE} rotation-y={YAW}><primitive object={model} /></group>;
}

useGLTF.preload(reaperModel.url);

/** The battleground's second enemy, supplied by the owner: a horned reaper with bone wings and a scythe, hovering at its post. */
export function WingedReaper() {
  const wrapper = useRef<HTMLDivElement>(null);
  const half = SIZE / 2 / PPU;
  return (
    <div ref={wrapper} className="player-character" aria-label="Horned reaper with bone wings and a scythe" data-testid="winged-reaper"
      style={{ width: SIZE, height: SIZE, zIndex: POST.y, transform: `translate3d(${POST.x - SIZE / 2}px, ${POST.y - FEET}px, 0)` }}>
      <Canvas style={{ pointerEvents: 'none' }} resize={{ offsetSize: true }} orthographic dpr={[1, import.meta.env.DEV ? 6 : 2]} shadows
        camera={{ position: [0, Math.sin(ELEVATION) * 10, Math.cos(ELEVATION) * 10], left: -half, right: half, top: FEET / PPU, bottom: (FEET - SIZE) / PPU, near: .1, far: 50 }}
        gl={{ alpha: true, antialias: true }} onCreated={s => { s.gl.setClearColor(0, 0); s.camera.lookAt(0, 0, 0); }}>
        <ambientLight intensity={.6} />
        <hemisphereLight args={['#fff7df', '#536b45', 1.6]} />
        <directionalLight position={[-3, 9, 5]} intensity={2.4} color="#fff1cf" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-.0005}
          shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={8} shadow-camera-bottom={-6} />
        <Environment resolution={64}>
          <Lightformer intensity={1.5} position={[0, 5, 0]} scale={[8, 8, 1]} />
          <Lightformer intensity={.7} color="#a9d7ee" position={[-4, 2, 2]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        </Environment>
        <mesh rotation-x={-Math.PI / 2} position={[0, -.005, 0]} receiveShadow><planeGeometry args={[12, 12]} /><shadowMaterial transparent opacity={.3} /></mesh>
        <Suspense fallback={null}><ReaperModel wrapper={wrapper} /></Suspense>
      </Canvas>
    </div>
  );
}
