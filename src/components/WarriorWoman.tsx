import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import { Bone, CanvasTexture, Group, Mesh, Vector3 } from 'three';
import { SkeletonUtils } from 'three-stdlib';
import warriorModel from '@/assets/models/warrior-woman.glb.asset.json';
import { createWarrior, stepWarrior, warriorSwing, WARRIOR_HEIGHT, WARRIOR_HOME, WARRIOR_STRIDE_UNITS, WARRIOR_WALK, type WarriorState } from '@/game/sim/warrior';
import { createHairSpring, createWarriorPose, stepHair, warriorFoot, warriorPose, WARRIOR_BONES, type WarriorBone } from '@/game/warrior-pose';
import { useSceneryCover } from './scenery-cover';
import { SceneryCut } from './SceneryCut';

// Canvas box in map px; FEET is where the soles touch the map inside it. The box leaves room for the
// axe raised above her head and swung out to either side.
// Seen from the original low third-person angle (owner request).
const SIZE = 180, FEET = 132, PPU = 25, ELEVATION = 35 * Math.PI / 180;
// The model is 1 unit tall.
const SCALE = WARRIOR_HEIGHT / PPU;

export type WarriorDebug = {
  readonly state: WarriorState;
  /** True stops her own stepping so a test can place her and pick a pose. */
  paused: boolean;
  /** Walk blend to draw while paused, 0 standing to 1 walking. */
  blend: number;
  sim: (seconds: number) => number;
};
declare global { interface Window { __warrior?: WarriorDebug } }

/** The dark patch right under a sole, which is what makes a foot look set on the ground. */
function contactTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const shade = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    shade.addColorStop(0, 'rgba(0,0,0,1)'); shade.addColorStop(.55, 'rgba(0,0,0,.6)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

function WarriorModel({ wrapper }: { wrapper: RefObject<HTMLDivElement | null> }) {
  const root = useRef<Group>(null);
  const contacts = useRef<(Mesh | null)[]>([null, null]);
  const { scene } = useGLTF(warriorModel.url);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const state = useMemo(createWarrior, []);
  const pose = useMemo(createWarriorPose, []);
  const hair = useMemo(createHairSpring, []);
  const bones = useMemo(() => {
    const found = new Map<WarriorBone, Bone>();
    for (const name of WARRIOR_BONES) { const bone = model.getObjectByName(name); if (bone instanceof Bone) found.set(name, bone); }
    return found;
  }, [model]);
  const hipsRest = useMemo(() => bones.get('Hips')?.position.clone() ?? new Vector3(), [bones]);
  const shade = useMemo(contactTexture, []);
  const motion = useRef({ blend: 0, time: 0 });
  const debug = useRef({ paused: false, blend: 0 });

  useLayoutEffect(() => {
    model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false; } });
  }, [model]);
  useEffect(() => () => shade.dispose(), [shade]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const d = debug.current;
    window.__warrior = {
      state,
      get paused() { return d.paused; }, set paused(v) { d.paused = v; },
      get blend() { return d.blend; }, set blend(v) { d.blend = v; },
      sim: seconds => {
        let blows = 0;
        for (let t = 0; t < Math.min(seconds, 120); t += 1 / 60) if (stepWarrior(state, 1 / 60)) blows++;
        return blows;
      },
    };
    return () => { delete window.__warrior; };
  }, [state]);

  const cover = useSceneryCover(wrapper, SIZE, FEET);
  useFrame((_, delta) => {
    const group = root.current, element = wrapper.current;
    if (!group || !element) return;
    const dt = Math.min(delta, .05);
    if (!debug.current.paused) stepWarrior(state, delta);
    const m = motion.current;
    m.time += dt;
    m.blend += (Math.min(1, state.speed / (WARRIOR_WALK * .55)) - m.blend) * (1 - Math.exp(-10 * dt));
    const walk = debug.current.paused ? debug.current.blend : m.blend;
    // Her hair follows the body one frame behind: it is thrown by how the last pose turned and bent her.
    const was = pose.angles;
    stepHair(hair, state.yaw + was.Hips[1] + was.Spine[1] + was.Chest[1], was.Hips[0] + was.Spine[0] + was.Chest[0], dt);
    warriorPose({ gait: state.gait, walk, time: m.time, swing: warriorSwing(state.mode === 'attack' ? state.swing : 0), hair }, WARRIOR_STRIDE_UNITS, pose);
    for (const [name, bone] of bones) { const a = pose.angles[name]; bone.rotation.set(a[0], a[1], a[2], 'YXZ'); }
    bones.get('Hips')?.position.set(hipsRest.x + pose.hips.x, hipsRest.y + pose.hips.y, hipsRest.z + pose.hips.z);
    (['R', 'L'] as const).forEach((side, i) => {
      const patch = contacts.current[i];
      if (!patch) return;
      const foot = warriorFoot(pose, side), lift = Math.max(0, Math.min(foot.heel[1], foot.toe[1]));
      patch.position.set((foot.heel[0] + foot.toe[0]) / 2, .002 + i * .0005, (foot.heel[2] + foot.toe[2]) / 2);
      const material = patch.material;
      if (!Array.isArray(material)) material.opacity = .55 * Math.max(0, 1 - lift / .06);
    });
    group.rotation.y = state.yaw;
    element.style.transform = `translate3d(${state.x - SIZE / 2}px, ${state.y - FEET}px, 0)`;
    element.style.zIndex = String(Math.round(state.y));
    cover(state.x, state.y);
    element.dataset['sceneReady'] = '1';
    element.dataset['mode'] = state.mode;
    element.dataset['blows'] = String(state.blows);
  });

  return <group ref={root} scale={SCALE}>
    <primitive object={model} />
    {[0, 1].map(i => <mesh key={i} ref={mesh => { contacts.current[i] = mesh; }} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[.17, .24]} />
      <meshBasicMaterial map={shade} transparent depthWrite={false} />
    </mesh>)}
  </group>;
}

useGLTF.preload(warriorModel.url);

/** The owner's barbarian warrior woman: walks about the lawn he circled and strikes with her axe at each stop. */
export function WarriorWoman() {
  const wrapper = useRef<HTMLDivElement>(null);
  const half = SIZE / 2 / PPU;
  return (
    <div ref={wrapper} className="player-character" aria-label="Barbarian warrior woman with a battle axe" data-testid="warrior-woman"
      style={{ width: SIZE, height: SIZE, transform: `translate3d(${WARRIOR_HOME.x - SIZE / 2}px, ${WARRIOR_HOME.y - FEET}px, 0)` }}>
      <Canvas style={{ pointerEvents: 'none' }} resize={{ offsetSize: true }} orthographic dpr={[1, import.meta.env.DEV ? 6 : 2]} shadows
        camera={{ position: [0, Math.sin(ELEVATION) * 10, Math.cos(ELEVATION) * 10], left: -half, right: half, top: FEET / PPU, bottom: (FEET - SIZE) / PPU, near: .1, far: 50 }}
        gl={{ alpha: true, antialias: true }} onCreated={s => { s.gl.setClearColor(0, 0); s.camera.lookAt(0, 0, 0); }}>
        <SceneryCut wrapper={wrapper} size={SIZE} />
        <ambientLight intensity={.6} />
        <hemisphereLight args={['#fff7df', '#536b45', 1.6]} />
        <directionalLight position={[-3, 7, 5]} intensity={2.4} color="#fff1cf" castShadow shadow-mapSize={[512, 512]} shadow-bias={-.0005}
          shadow-camera-left={-4} shadow-camera-right={4} shadow-camera-top={5} shadow-camera-bottom={-4} />
        <Environment resolution={64}>
          <Lightformer intensity={1.5} position={[0, 5, 0]} scale={[8, 8, 1]} />
          <Lightformer intensity={.7} color="#a9d7ee" position={[-4, 2, 2]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        </Environment>
        <mesh rotation-x={-Math.PI / 2} position={[0, -.005, 0]} receiveShadow><planeGeometry args={[7, 7]} /><shadowMaterial transparent opacity={.3} /></mesh>
        <Suspense fallback={null}><WarriorModel wrapper={wrapper} /></Suspense>
      </Canvas>
    </div>
  );
}
