import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import { AdditiveBlending, Bone, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, PointLight, Quaternion, Vector3 } from 'three';
import { SkeletonUtils } from 'three-stdlib';
import wraithModel from '@/assets/models/shadow-wraith.glb.asset.json';
import { createWraithPose, wraithPose, WRAITH_BONES, WRAITH_SECOND_GRIP, type WraithBone, type WraithPoseInput } from '@/game/wraith-pose';
import { createWraith, stepWraith, wraithSwing, WRAITH_ALTITUDE, WRAITH_FLY, WRAITH_GLIDE, WRAITH_HOME, WRAITH_UNIT, type WraithState } from '@/game/sim/wraith';
import { useSceneryCover } from './scenery-cover';
import { SceneryCut } from './SceneryCut';
import { buildScythe, scytheEdge } from './wraith-scythe';

// Canvas box in map px; FEET is where the cloak's hem touches the map inside it. The box leaves room for
// flight and for the scythe at full reach. Seen from the same low third-person angle as the other models.
const SIZE = 300, FEET = 205, PPU = 25, ELEVATION = 35 * Math.PI / 180;
const SCALE = WRAITH_UNIT / PPU;
/** Where the scythe's grip sits in the right hand, in the hand bone's space. */
const SCYTHE_GRIP = new Vector3(0, -.06, .03);
const WISPS = 90, EDGE = scytheEdge(12);
/** Wisps born each second with the scythe at rest, and extra ones per scene unit its tip travels. */
const WISP_RATE = 34, WISP_TRAIL = 30;
// Soul-fire stays bright to the end and dies by thinning away: a dim wisp would draw as dark smoke over the map.
const HOT = new Color(.75, 1, .8), COLD = new Color(.1, 1, .35), LAST = new Color(0, .55, .3);

export type WraithDebug = {
  readonly state: WraithState;
  /** True stops the wraith's own stepping so a test can place it and pick a pose. */
  paused: boolean;
  /** Pose values to draw while paused, over the standing pose. */
  pose: Partial<WraithPoseInput>;
  sim: (seconds: number) => number;
};
declare global { interface Window { __wraith?: WraithDebug } }

function wispTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(.3, 'rgba(255,255,255,.5)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

function WraithModel({ wrapper }: { wrapper: RefObject<HTMLDivElement | null> }) {
  const root = useRef<Group>(null);
  const wisps = useRef<InstancedMesh>(null);
  const { scene } = useGLTF(wraithModel.url);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const state = useMemo(createWraith, []);
  const pose = useMemo(createWraithPose, []);
  const bones = useMemo(() => {
    const found = new Map<WraithBone, Bone>();
    for (const name of WRAITH_BONES) { const bone = model.getObjectByName(name); if (bone instanceof Bone) found.set(name, bone); }
    return found;
  }, [model]);
  const hipsRest = useMemo(() => bones.get('Hips')?.position.clone() ?? new Vector3(), [bones]);
  const weapon = useMemo(buildScythe, []);
  const glow = useMemo(wispTexture, []);
  // The blade's own cold light on the cloak; it rides on the scythe.
  const light = useMemo(() => { const l = new PointLight('#38ff8c', 0, 2.4, 1.6); l.position.set(0, -.3, 1); return l; }, []);
  const fire = useMemo(() => ({
    at: new Float32Array(WISPS * 3), speed: new Float32Array(WISPS * 3), age: new Float32Array(WISPS).fill(1), life: new Float32Array(WISPS).fill(1),
    size: new Float32Array(WISPS), next: 0, owed: 0, tip: new Vector3(), started: false,
  }), []);
  // Two-bone reach for each arm: its bones, and the bind directions and lengths of the upper arm and forearm.
  const arms = useMemo(() => (['R', 'L'] as const).map(side => {
    const arm = bones.get(`${side}Arm`), lower = bones.get(`${side}Fore`), hand = bones.get(`${side}Hand`);
    const upper = lower?.position.clone() ?? new Vector3(0, -1, 0), fore = hand?.position.clone() ?? new Vector3(0, -1, 0);
    return { arm, lower, hand, upper: upper.length(), fore: fore.length(), upperDir: upper.clone().normalize(), foreDir: fore.clone().normalize(),
      pole: new Vector3(side === 'R' ? -.7 : .7, -1, -.2), turn: new Quaternion(), bend: new Quaternion() };
  }), [bones]);
  const grip = useMemo(() => ({ x: new Vector3(), y: new Vector3(), z: new Vector3(), basis: new Matrix4(), aim: new Quaternion(), undo: new Quaternion(),
    target: new Vector3(), dir: new Vector3(), side: new Vector3(), elbow: new Vector3() }), []);
  const scratch = useMemo(() => ({ a: new Vector3(), tip: new Vector3(), matrix: new Matrix4(), scale: new Vector3(), colour: new Color(), turn: new Quaternion() }), []);
  const motion = useRef({ move: 0, bank: 0, yaw: state.yaw, time: 0 });
  const debug = useRef<{ paused: boolean; pose: Partial<WraithPoseInput> }>({ paused: false, pose: {} });

  useLayoutEffect(() => {
    model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false; } });
    const hand = bones.get('RHand');
    weapon.scythe.position.copy(SCYTHE_GRIP);
    weapon.scythe.add(light);
    hand?.add(weapon.scythe);
    const mesh = wisps.current;
    if (mesh) { const dark = new Color(0, 0, 0), none = new Matrix4().makeScale(0, 0, 0); for (let i = 0; i < WISPS; i++) { mesh.setColorAt(i, dark); mesh.setMatrixAt(i, none); } }
    return () => { hand?.remove(weapon.scythe); };
  }, [model, bones, weapon, light]);
  useEffect(() => () => { glow.dispose(); weapon.dispose(); }, [glow, weapon]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const d = debug.current;
    window.__wraith = {
      state,
      get paused() { return d.paused; }, set paused(v) { d.paused = v; },
      get pose() { return d.pose; }, set pose(v) { d.pose = v; },
      sim: seconds => { let hits = 0; for (let t = 0; t < Math.min(seconds, 300); t += 1 / 60) if (stepWraith(state, 1 / 60)) hits++; return hits; },
    };
    return () => { delete window.__wraith; };
  }, [state]);

  const cover = useSceneryCover(wrapper, SIZE, FEET);
  useFrame(({ camera }, delta) => {
    const group = root.current, element = wrapper.current;
    if (!group || !element) return;
    const dt = Math.min(delta, .05), d = debug.current;
    if (!d.paused) stepWraith(state, delta);
    const m = motion.current, ease = 1 - Math.exp(-7 * dt);
    m.time += dt;
    const airborne = state.mode === 'fly' || state.mode === 'hover' || state.mode === 'dive';
    m.move += (Math.min(1, state.speed / (airborne ? WRAITH_FLY : WRAITH_GLIDE)) - m.move) * ease;
    // It rolls into its turns, more the higher it flies.
    const turned = Math.atan2(Math.sin(state.yaw - m.yaw), Math.cos(state.yaw - m.yaw));
    m.yaw = state.yaw;
    const fly = state.alt / WRAITH_ALTITUDE;
    m.bank += (Math.max(-.4, Math.min(.4, dt > 0 ? -turned / dt * .16 : 0)) * (.3 + .7 * fly) * m.move - m.bank) * ease;
    const cut = wraithSwing(state.mode === 'slash' || state.mode === 'dive' ? state.swing : 0);
    const posed: WraithPoseInput = { time: m.time, move: m.move, fly, bank: m.bank, raise: cut.raise, chop: cut.chop, dive: state.mode === 'dive' ? 1 : 0 };
    const input = d.paused ? { ...posed, ...d.pose } : posed;
    wraithPose(input, pose);
    for (const [name, bone] of bones) { const a = pose.angles[name]; bone.rotation.set(a[0], a[1], a[2], 'YXZ'); }
    bones.get('Hips')?.position.set(hipsRest.x, hipsRest.y + pose.lift, hipsRest.z);
    group.rotation.y = state.yaw;
    group.position.y = state.alt * SCALE;
    // For a strike both hands hold the shaft: the scythe is laid where the pose puts it (chest space) and each arm is solved to reach its grip.
    const [right, left] = arms;
    if (pose.hold > 0 && right && left && right.hand) {
      const g = grip, k = pose.scythe, hold = pose.hold;
      g.z.set(...k.shaft); g.y.set(...k.blade).negate(); g.x.crossVectors(g.y, g.z);
      g.aim.setFromRotationMatrix(g.basis.makeBasis(g.x, g.y, g.z));
      for (const side of [right, left]) {
        if (!side.arm || !side.lower) continue;
        // The right hand's bone sits GRIP short of the shaft; the left hand takes the shaft lower down.
        if (side === right) g.target.copy(SCYTHE_GRIP).applyQuaternion(g.aim).negate().add(g.dir.set(...k.grip));
        else g.target.set(...k.grip).addScaledVector(g.z, -WRAITH_SECOND_GRIP);
        g.dir.copy(g.target).sub(side.arm.position);
        const far = Math.min(Math.max(g.dir.length(), Math.abs(side.upper - side.fore) + 1e-3), (side.upper + side.fore) * .999);
        g.dir.normalize();
        const along = (side.upper * side.upper + far * far - side.fore * side.fore) / (2 * far), out = Math.sqrt(Math.max(0, side.upper * side.upper - along * along));
        g.side.copy(side.pole).addScaledVector(g.dir, -side.pole.dot(g.dir)).normalize();
        g.elbow.copy(g.dir).multiplyScalar(along).addScaledVector(g.side, out);
        side.turn.setFromUnitVectors(side.upperDir, g.side.copy(g.elbow).normalize());
        // The forearm runs from the elbow to the grip, seen from the turned upper arm.
        g.side.copy(g.dir).multiplyScalar(far).sub(g.elbow).normalize().applyQuaternion(g.undo.copy(side.turn).invert());
        side.bend.setFromUnitVectors(side.foreDir, g.side);
        side.arm.quaternion.slerp(side.turn, hold);
        side.lower.quaternion.slerp(side.bend, hold);
      }
      // The wrist turns the scythe the rest of the way to where it should lie.
      right.hand.quaternion.slerp(g.undo.copy(right.turn).multiply(right.bend).invert().multiply(g.aim), hold);
      if (import.meta.env.DEV && left.hand) {
        // How far the left hand is from its place on the shaft, in model units, for the checks.
        group.updateWorldMatrix(true, true);
        element.dataset['gripGap'] = (left.hand.getWorldPosition(g.elbow).distanceTo(weapon.scythe.localToWorld(g.target.set(0, 0, -WRAITH_SECOND_GRIP))) / SCALE).toFixed(3);
      }
    } else if (import.meta.env.DEV) delete element.dataset['gripGap'];
    element.style.transform = `translate3d(${state.x - SIZE / 2}px, ${state.y - FEET}px, 0)`;
    element.style.zIndex = String(Math.round(state.y));
    cover(state.x, state.y, fly > .5);
    element.dataset['sceneReady'] = '1';
    element.dataset['mode'] = state.mode;
    element.dataset['strikes'] = String(state.strikes);

    // Soul-fire along the cutting edge: wisps are born on the steel, drift up and die, so a moving blade trails them.
    const mesh = wisps.current;
    if (!mesh) return;
    group.updateWorldMatrix(true, true);
    const s = scratch, f = fire, world = weapon.scythe.matrixWorld, tip = EDGE[EDGE.length - 1];
    if (tip) s.tip.copy(tip).applyMatrix4(world);
    const travelled = f.started ? Math.min(s.tip.distanceTo(f.tip), 2) : 0;
    f.tip.copy(s.tip); f.started = true;
    f.owed += WISP_RATE * dt + WISP_TRAIL * travelled;
    while (f.owed >= 1) {
      f.owed -= 1;
      const i = f.next; f.next = (f.next + 1) % WISPS;
      const spot = EDGE[Math.floor(Math.random() ** .7 * EDGE.length)] ?? tip;
      if (spot) s.a.copy(spot).applyMatrix4(world);
      f.at[i * 3] = s.a.x; f.at[i * 3 + 1] = s.a.y; f.at[i * 3 + 2] = s.a.z;
      f.speed[i * 3] = (Math.random() - .5) * .2; f.speed[i * 3 + 1] = .3 + Math.random() * .45; f.speed[i * 3 + 2] = (Math.random() - .5) * .2;
      f.age[i] = 0; f.life[i] = .35 + Math.random() * .45; f.size[i] = .16 + Math.random() * .14;
    }
    s.turn.copy(camera.quaternion);
    for (let i = 0; i < WISPS; i++) {
      const life = f.life[i] ?? 1, age = Math.min((f.age[i] ?? 1) + dt, life), k = age / life;
      f.age[i] = age;
      if (k >= 1) { s.matrix.makeScale(0, 0, 0); mesh.setMatrixAt(i, s.matrix); continue; }
      for (let c = 0; c < 3; c++) f.at[i * 3 + c] = (f.at[i * 3 + c] ?? 0) + (f.speed[i * 3 + c] ?? 0) * dt;
      const size = (f.size[i] ?? 0) * Math.min(1, k * 8) * (1 - k) ** .8;
      s.a.set(f.at[i * 3] ?? 0, f.at[i * 3 + 1] ?? 0, f.at[i * 3 + 2] ?? 0);
      s.matrix.compose(s.a, s.turn, s.scale.set(size * .8, size * (1.1 + 1.2 * k), 1));
      mesh.setMatrixAt(i, s.matrix);
      if (k < .4) s.colour.copy(HOT).lerp(COLD, k / .4); else s.colour.copy(COLD).lerp(LAST, (k - .4) / .6);
      mesh.setColorAt(i, s.colour);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    light.intensity = .8 + .2 * Math.sin(m.time * 9) + .15 * Math.sin(m.time * 15.7);
  });

  return <>
    <group ref={root} scale={SCALE}><primitive object={model} /></group>
    <instancedMesh ref={wisps} args={[undefined, undefined, WISPS]} frustumCulled={false} renderOrder={2}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={glow} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  </>;
}

useGLTF.preload(wraithModel.url);

/** The battleground's enemy, the owner's pick: a green cloaked wraith with a scythe. It glides between spots on the dirt, reaps at each stop, and flies and strikes from the air. */
export function ShadowWraith() {
  const wrapper = useRef<HTMLDivElement>(null);
  const half = SIZE / 2 / PPU;
  return (
    <div ref={wrapper} className="player-character" aria-label="Green cloaked wraith with a scythe" data-testid="shadow-wraith"
      style={{ width: SIZE, height: SIZE, transform: `translate3d(${WRAITH_HOME.x - SIZE / 2}px, ${WRAITH_HOME.y - FEET}px, 0)` }}>
      <Canvas style={{ pointerEvents: 'none' }} resize={{ offsetSize: true }} orthographic dpr={[1, import.meta.env.DEV ? 6 : 2]} shadows
        camera={{ position: [0, Math.sin(ELEVATION) * 10, Math.cos(ELEVATION) * 10], left: -half, right: half, top: FEET / PPU, bottom: (FEET - SIZE) / PPU, near: .1, far: 50 }}
        gl={{ alpha: true, antialias: true }} onCreated={s => { s.gl.setClearColor(0, 0); s.camera.lookAt(0, 0, 0); }}>
        <SceneryCut wrapper={wrapper} size={SIZE} />
        <ambientLight intensity={.6} />
        <hemisphereLight args={['#fff7df', '#536b45', 1.6]} />
        <directionalLight position={[-3, 9, 5]} intensity={2.4} color="#fff1cf" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-.0005}
          shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={8} shadow-camera-bottom={-6} />
        <Environment resolution={64}>
          <Lightformer intensity={1.5} position={[0, 5, 0]} scale={[8, 8, 1]} />
          <Lightformer intensity={.7} color="#a9d7ee" position={[-4, 2, 2]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        </Environment>
        <mesh rotation-x={-Math.PI / 2} position={[0, -.005, 0]} receiveShadow><planeGeometry args={[12, 12]} /><shadowMaterial transparent opacity={.3} /></mesh>
        <Suspense fallback={null}><WraithModel wrapper={wrapper} /></Suspense>
      </Canvas>
    </div>
  );
}
