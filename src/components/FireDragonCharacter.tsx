import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useSceneryCover } from './scenery-cover';
import { SceneryCut } from './SceneryCut';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import { AddEquation, Bone, BufferAttribute, BufferGeometry, Group, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, PointLight, ShaderMaterial, ShadowMaterial, Vector3 } from 'three';
import { SkeletonUtils } from 'three-stdlib';
import fireDragonModel from '@/assets/models/fire-dragon.glb.asset.json';
import rig from '@/game/fire-dragon-rig.json';
import { createDragonKit, createDragonPose, DRAGON_BONES, type DragonBone } from '@/game/dragon-pose';
import { createFireJet, stepFireJet, FIRE_PUFFS } from '@/game/fire-jet';
import { createFireDragon, fireDragonShow, stepFireDragon, FIRE_DRAGON_HOME, FIRE_DRAGON_RISE, FIRE_DRAGON_STRIDE_UNITS, FIRE_DRAGON_UNIT, FIRE_DRAGON_WALK, type FireDragonState } from '@/game/sim/fire-dragon';

// Canvas box in map px; FEET is where the feet touch the map inside it. The box leaves room for the long tail
// swinging round as it turns and for the flame ahead of the mouth. Same low third-person angle as the other models.
const SIZE = 360, FEET = 270, PPU = 25, ELEVATION = 35 * Math.PI / 180;
const SCALE = FIRE_DRAGON_UNIT / PPU;
// This sculpt's mouth is shut: the jaw drops wide to breathe fire, the head stays level so the flame goes forward.
const kit = createDragonKit(rig, { centre: { LH: 0, LF: 0, RH: 0, RF: 0 }, jaw: [0, .5], roarLift: -.12 });
// Where the flame leaves the mouth, from the head joint, in model units.
const MOUTH = new Vector3(0, -.045, .2);
// The box only has room for a low hover: higher than this (model units) the whole box is carried up the map instead,
// and the shadow it casts inside the box gives way to one drawn on the map under it.
const BOX_LIFT = 2, SHADOW = .3;
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

export type FireDragonDebug = {
  readonly state: FireDragonState;
  /** True stops the dragon's own stepping so a test can place it and pick a pose. */
  paused: boolean;
  /** Walk blend to draw while paused, 0 standing to 1 walking. */
  blend: number;
  /** Steps the rules alone and returns the fire breaths finished. */
  sim: (seconds: number) => number;
};
declare global { interface Window { __fireDragon?: FireDragonDebug } }

const FLAME_VERTEX = `
  attribute float age; attribute float seed; uniform float pixels; varying float vAge; varying float vSeed;
  void main() {
    vAge = age; vSeed = seed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = age >= 1.0 ? 0.0 : max(1.5, pixels * (0.1 + 0.78 * pow(age, 0.8)) * (0.6 + 0.8 * seed));
  }`;
// Each puff is a torn tongue of flame: white-hot at the mouth, yellow, orange, deep red, breaking up into dark smoke.
const FLAME_FRAGMENT = `
  varying float vAge; varying float vSeed;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float a = vSeed * 6.28 + vAge * (vSeed - 0.5) * 5.0, c = cos(a), s = sin(a);
    p = mat2(c, -s, s, c) * p;
    vec2 q = p * 5.0 + vSeed * 37.0;
    float torn = noise(q + vec2(0.0, vAge * 3.0)) * 0.65 + noise(q * 2.3) * 0.35;
    float body = smoothstep(1.0, 0.0, length(p) * 2.0) - torn * (0.35 + 0.55 * vAge);
    float heat = clamp(body * 1.9, 0.0, 1.0);
    if (heat <= 0.0) discard;
    float cool = vAge + (1.0 - heat) * 0.28;
    vec3 hot = mix(vec3(1.0, 0.95, 0.72), vec3(1.0, 0.7, 0.14), smoothstep(0.02, 0.2, cool));
    hot = mix(hot, vec3(1.0, 0.34, 0.03), smoothstep(0.2, 0.5, cool));
    hot = mix(hot, vec3(0.55, 0.08, 0.01), smoothstep(0.48, 0.78, cool));
    float burn = heat * (1.0 - smoothstep(0.45, 0.85, vAge));
    float smoke = heat * smoothstep(0.5, 0.75, vAge) * (1.0 - smoothstep(0.75, 1.0, vAge)) * 0.3;
    gl_FragColor = vec4(hot * burn * 0.6 + vec3(0.13, 0.11, 0.1) * smoke, clamp(burn * 0.42 + smoke, 0.0, 1.0));
  }`;

function FireDragonModel({ wrapper, shadow }: { wrapper: RefObject<HTMLDivElement | null>; shadow: RefObject<HTMLDivElement | null> }) {
  const ground = useRef<ShadowMaterial>(null), root = useRef<Group>(null), glow = useRef<PointLight>(null);
  const { scene } = useGLTF(fireDragonModel.url);
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const state = useMemo(createFireDragon, []);
  const pose = useMemo(createDragonPose, []);
  const jet = useMemo(createFireJet, []);
  const bones = useMemo(() => {
    const found = new Map<DragonBone, Bone>();
    for (const name of DRAGON_BONES) { const bone = model.getObjectByName(name); if (bone instanceof Bone) found.set(name, bone); }
    return found;
  }, [model]);
  const hipsRest = useMemo(() => bones.get('Hips')?.position.clone() ?? new Vector3(), [bones]);
  const flame = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(jet.at, 3));
    geometry.setAttribute('age', new BufferAttribute(jet.age, 1));
    geometry.setAttribute('seed', new BufferAttribute(jet.seed, 1));
    // Premultiplied: the flame mostly adds light to the map behind it, its smoke mostly covers it.
    const material = new ShaderMaterial({ vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, uniforms: { pixels: { value: 40 } }, transparent: true, depthWrite: false, depthTest: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true });
    return { geometry, material };
  }, [jet]);
  useEffect(() => () => { flame.geometry.dispose(); flame.material.dispose(); }, [flame]);
  const motion = useRef({ blend: 0, time: 0, x: state.x, y: state.y, carried: 0 });
  const debug = useRef({ paused: false, blend: 0 });
  const scratch = useMemo(() => ({ mouth: new Vector3(), ahead: new Vector3() }), []);

  useLayoutEffect(() => {
    // The wings and tail sweep outside the sculpted bounds, so the body is never culled by them.
    model.traverse(o => { if (o instanceof Mesh) { o.castShadow = true; o.frustumCulled = false; } });
  }, [model]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const d = debug.current;
    window.__fireDragon = {
      state,
      get paused() { return d.paused; }, set paused(v) { d.paused = v; },
      get blend() { return d.blend; }, set blend(v) { d.blend = v; },
      sim: seconds => { let breaths = 0; for (let t = 0; t < Math.min(seconds, 300); t += 1 / 60) if (stepFireDragon(state, 1 / 60)) breaths++; return breaths; },
    };
    return () => { delete window.__fireDragon; };
  }, [state]);

  const cover = useSceneryCover(wrapper, SIZE, FEET);
  useFrame(({ size, viewport }, delta) => {
    const group = root.current, element = wrapper.current, head = bones.get('Head');
    if (!group || !element || !head) return;
    const dt = Math.min(delta, .05);
    if (!debug.current.paused) stepFireDragon(state, delta);
    const m = motion.current;
    m.time += dt;
    m.blend += (Math.min(1, state.stepping / (FIRE_DRAGON_WALK * .5)) - m.blend) * (1 - Math.exp(-6 * dt));
    const show = fireDragonShow(state);
    kit.pose({ gait: state.gait, walk: debug.current.paused ? debug.current.blend : m.blend, travel: state.travel, time: m.time, tail: state.tail, ...show }, FIRE_DRAGON_STRIDE_UNITS, pose);
    for (const [name, bone] of bones) { const q = pose.local[name]; bone.quaternion.set(q[0], q[1], q[2], q[3]); }
    bones.get('Hips')?.position.set(hipsRest.x + pose.hips[0], hipsRest.y + pose.hips[1], hipsRest.z + pose.hips[2]);
    group.rotation.y = state.yaw;
    // In the air it rises above its ground spot: first inside its box, then the box itself is carried up.
    const inBox = Math.min(state.height, BOX_LIFT), carried = (state.height - inBox) * FIRE_DRAGON_RISE, high = smooth(state.height / 1.4);
    group.position.y = inBox * SCALE;
    // The flame leaves the mouth along the way the head points, wherever the pose has put it.
    group.updateMatrixWorld(true);
    const { mouth, ahead } = scratch;
    head.localToWorld(mouth.copy(MOUTH)); head.localToWorld(ahead.set(MOUTH.x, MOUTH.y - .04, MOUTH.z + 1)).sub(mouth).normalize();
    const drift = [(state.x - m.x) / PPU, (carried - m.carried) / (PPU * Math.cos(ELEVATION)), (state.y - m.y) / (PPU * Math.sin(ELEVATION))] as const;
    m.x = state.x; m.y = state.y; m.carried = carried;
    const burning = stepFireJet(jet, dt, show.fire, [mouth.x, mouth.y, mouth.z], [ahead.x, ahead.y, ahead.z], SCALE, drift);
    for (const name of ['position', 'age', 'seed'] as const) { const a = flame.geometry.getAttribute(name); if (a) a.needsUpdate = true; }
    flame.material.uniforms['pixels']!.value = size.height / (SIZE / PPU) * viewport.dpr * SCALE * .62;
    // The fire lights its own face and chest.
    if (glow.current) { glow.current.position.copy(mouth).addScaledVector(ahead, .5 * SCALE); glow.current.intensity = show.fire * (9 + 2.5 * Math.sin(m.time * 23) + 1.5 * Math.sin(m.time * 41)); }
    element.style.transform = `translate3d(${state.x - SIZE / 2}px, ${state.y - FEET - carried}px, 0)`;
    // Flying it passes over everything on the map; standing it sorts with the others by where its feet are.
    element.style.zIndex = String(state.height > .3 ? 5001 : Math.round(state.y));
    if (ground.current) ground.current.opacity = SHADOW * (1 - high);
    const blob = shadow.current;
    if (blob) {
      // Its shadow stays on the ground under it, wider and fainter the higher it flies.
      blob.style.transform = `translate3d(${state.x}px, ${state.y}px, 0) translate(-50%, -50%) scale(${1 + .12 * Math.min(state.height, 6)})`;
      blob.style.opacity = String(high * (.5 - .03 * Math.min(state.height, 6)));
    }
    cover(state.x, state.y, state.height > .02);
    element.dataset['sceneReady'] = '1';
    element.dataset['mode'] = state.mode;
    element.dataset['height'] = state.height.toFixed(2);
    element.dataset['flights'] = String(state.flights);
    element.dataset['breaths'] = String(state.breaths);
    element.dataset['fire'] = show.fire.toFixed(2);
    element.dataset['burning'] = String(burning);
  });

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, -.01, 0]} receiveShadow><planeGeometry args={[14, 14]} /><shadowMaterial ref={ground} transparent opacity={SHADOW} /></mesh>
      <group ref={root} scale={SCALE}><primitive object={model} /></group>
      <pointLight ref={glow} color="#ff8a2a" intensity={0} distance={5} decay={1.4} />
      <points geometry={flame.geometry} material={flame.material} frustumCulled={false} renderOrder={10} />
    </>
  );
}

useGLTF.preload(fireDragonModel.url);

/** The fire dragon: it prowls the palace lawn, breathes fire at one stop and at the next takes off, flies a round of the palace breathing fire from the air, and lands. */
export function FireDragonCharacter() {
  const wrapper = useRef<HTMLDivElement>(null), shadow = useRef<HTMLDivElement>(null);
  const half = SIZE / 2 / PPU;
  return (
    <>
    <div ref={shadow} aria-hidden data-testid="fire-dragon-shadow" className="pointer-events-none absolute left-0 top-0"
      style={{ width: 110, height: 48, opacity: 0, zIndex: 29, borderRadius: '50%', background: 'radial-gradient(closest-side, rgb(20 30 10 / .9), rgb(20 30 10 / 0))', willChange: 'transform, opacity' }} />
    <div ref={wrapper} className="player-character" aria-label="Fire dragon prowling, flying over the palace and breathing fire" data-testid="fire-dragon"
      style={{ width: SIZE, height: SIZE, transform: `translate3d(${FIRE_DRAGON_HOME.x - SIZE / 2}px, ${FIRE_DRAGON_HOME.y - FEET}px, 0)` }}>
      <Canvas style={{ pointerEvents: 'none' }} resize={{ offsetSize: true }} orthographic dpr={[1, import.meta.env.DEV ? 6 : 2]} shadows
        camera={{ position: [0, Math.sin(ELEVATION) * 10, Math.cos(ELEVATION) * 10], left: -half, right: half, top: FEET / PPU, bottom: (FEET - SIZE) / PPU, near: .1, far: 50 }}
        gl={{ alpha: true, antialias: true }} onCreated={s => { s.gl.setClearColor(0, 0); s.camera.lookAt(0, 0, 0); }}>
        <SceneryCut wrapper={wrapper} size={SIZE} />
        <ambientLight intensity={.6} />
        <hemisphereLight args={['#fff7df', '#536b45', 1.6]} />
        <directionalLight position={[-3, 7, 5]} intensity={2.4} color="#fff1cf" castShadow shadow-mapSize={[512, 512]}
          shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={9} shadow-camera-bottom={-6} shadow-normalBias={.03} />
        <Environment resolution={64}>
          <Lightformer intensity={1.5} position={[0, 5, 0]} scale={[8, 8, 1]} />
          <Lightformer intensity={.7} color="#a9d7ee" position={[-4, 2, 2]} rotation-y={Math.PI / 2} scale={[5, 3, 1]} />
        </Environment>
        <Suspense fallback={null}><FireDragonModel wrapper={wrapper} shadow={shadow} /></Suspense>
      </Canvas>
    </div>
    </>
  );
}
