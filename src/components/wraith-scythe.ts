import { ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, OctahedronGeometry, Shape, TorusGeometry, Vector3 } from 'three';

// The wraith's scythe, in model units, built to sit in its right hand: the shaft runs along +z through the
// grip at the origin, the blade leaves the shaft's top toward -y and hooks back toward the hand.
const BUTT = -.62, TOP = 1.08, BLADE_AT = 1;
// The blade's outline: x out from the shaft, y along it. The inner curve is the cutting edge.
const HEEL: [number, number] = [-.06, .09], BACK: [number, number] = [.5, .26], TIP: [number, number] = [.92, -.36];
const BELLY: [number, number] = [.44, .0], THROAT: [number, number] = [-.04, -.1];
// Shape x -> -y, shape y -> +z, thickness -> x.
const PLACE = new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0)).setPosition(0, 0, BLADE_AT);

/** Points along the cutting edge, heel to tip, in the scythe's own space. */
export function scytheEdge(count: number): Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const k = i / (count - 1), u = 1 - k;
    return new Vector3(u * u * THROAT[0] + 2 * u * k * BELLY[0] + k * k * TIP[0], u * u * THROAT[1] + 2 * u * k * BELLY[1] + k * k * TIP[1], 0).applyMatrix4(PLACE);
  });
}

export function buildScythe(): { scythe: Group; dispose: () => void } {
  const scythe = new Group();
  const wood = new MeshStandardMaterial({ color: '#17130f', roughness: .75, metalness: .2 });
  const iron = new MeshStandardMaterial({ color: '#2b2f2d', roughness: .4, metalness: .9 });
  const steel = new MeshStandardMaterial({ color: '#c9d6cf', roughness: .22, metalness: 1, emissive: '#2cff7a', emissiveIntensity: .07 });
  const bone = new MeshStandardMaterial({ color: '#d8d2bd', roughness: .7 });
  const made: { dispose: () => void }[] = [wood, iron, steel, bone];
  const part = (geometry: Mesh['geometry'], material: MeshStandardMaterial) => {
    made.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true; mesh.frustumCulled = false;
    scythe.add(mesh);
    return mesh;
  };

  const shaft = part(new CylinderGeometry(.02, .026, TOP - BUTT, 8), wood);
  shaft.rotation.x = Math.PI / 2; shaft.position.z = (TOP + BUTT) / 2;
  // Iron bands, a spike on the butt and a spear point on top.
  for (const z of [BUTT + .06, -.1, .12, BLADE_AT - .1, BLADE_AT + .06]) part(new TorusGeometry(.03, .011, 6, 12), iron).position.z = z;
  const spike = part(new ConeGeometry(.03, .16, 6), iron); spike.rotation.x = -Math.PI / 2; spike.position.z = BUTT - .08;
  const point = part(new ConeGeometry(.034, .26, 4), steel); point.rotation.x = Math.PI / 2; point.position.z = TOP + .13;
  // A small skull-white knuckle where blade meets shaft.
  part(new OctahedronGeometry(.055), bone).position.z = BLADE_AT;

  const outline = new Shape();
  outline.moveTo(...HEEL); outline.quadraticCurveTo(...BACK, ...TIP); outline.quadraticCurveTo(...BELLY, ...THROAT); outline.closePath();
  const blade = new ExtrudeGeometry(outline, { depth: .016, bevelEnabled: true, bevelThickness: .006, bevelSize: .012, bevelSegments: 1, curveSegments: 14 });
  blade.translate(0, 0, -.008); blade.applyMatrix4(PLACE);
  part(blade, steel);
  // A hooked barb on the back of the blade's root.
  const barb = new Shape();
  barb.moveTo(-.02, .06); barb.lineTo(-.26, .2); barb.lineTo(-.05, -.06); barb.closePath();
  const hook = new ExtrudeGeometry(barb, { depth: .014, bevelEnabled: false });
  hook.translate(0, 0, -.007); hook.applyMatrix4(PLACE);
  part(hook, iron);

  return { scythe, dispose: () => { for (const item of made) item.dispose(); } };
}
