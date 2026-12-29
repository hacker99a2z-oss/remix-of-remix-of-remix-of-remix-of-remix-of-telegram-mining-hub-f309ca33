"""Gives the static green cloaked wraith (Pixabay 3D model 7418, Pixabay Content License) a skeleton:
blender -b -P scripts/wraith/build_wraith.py -- cloak.glb out.glb [weights.npy]
The source is one fused 457k-triangle mesh, 0.9 high. It is thinned to FACES triangles, scaled to HEIGHT and
weighted by position alone to the 12 bones of BONES (the same names the earlier enemy used), then smoothed.
All bones point straight up, so in the GLB each bone's axes are the model's own.
Out: Y up, facing +Z, hem at y = 0."""
import bpy, sys, numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
FACES, HEIGHT = 36000, 1.9
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]; me = ob.data
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
dec = ob.modifiers.new('thin', 'DECIMATE'); dec.ratio = FACES / len(me.polygons)
bpy.ops.object.modifier_apply(modifier='thin')
me = ob.data
lo = min(v.co.z for v in me.vertices); K = HEIGHT / (max(v.co.z for v in me.vertices) - lo)

# Joints in the source's own coordinates (z up, facing -y, 0.9 high), measured off the mesh.
BONES = [
    ('Hips', (0, 0, .45), None), ('Chest', (0, 0, .58), 'Hips'), ('Head', (0, 0, .74), 'Chest'),
    ('RArm', (-.13, 0, .68), 'Chest'), ('RFore', (-.2, -.02, .52), 'RArm'), ('RHand', (-.22, -.05, .38), 'RFore'),
    ('LArm', (.13, 0, .68), 'Chest'), ('LFore', (.22, -.02, .58), 'LArm'), ('LHand', (.26, -.05, .45), 'LFore'),
    ('Robe1', (0, 0, .32), 'Hips'), ('Robe2', (0, 0, .2), 'Robe1'), ('Robe3', (0, 0, .08), 'Robe2'),
]
INDEX = {n: i for i, (n, _, _) in enumerate(BONES)}
JOINT = {n: np.array(p) for n, p, _ in BONES}
P = np.array([v.co for v in me.vertices]); P[:, 2] -= lo
x, y, z = P.T
ramp = lambda v, a, c: np.clip((v - a) / (c - a), 0, 1)

body = np.zeros((len(P), len(BONES)))
for a, c, below, above in ((.45, .58, 'Hips', 'Chest'), (.32, .45, 'Robe1', 'Hips'), (.2, .32, 'Robe2', 'Robe1'), (.08, .2, 'Robe3', 'Robe2')):
    m = (z >= a) & (z < c); k = ramp(z, a, c)
    body[m, INDEX[below]] = (1 - k)[m]; body[m, INDEX[above]] = k[m]
body[z >= .58, INDEX['Chest']] = 1; body[z < .08, INDEX['Robe3']] = 1
head = ramp(z, .7, .76)
body *= (1 - head)[:, None]; body[:, INDEX['Head']] += head
# the arms: what hangs outside the trunk below the shoulders; the cloak's hem stays with the robe
for s, sign in (('R', -1), ('L', 1)):
    out = ramp(sign * x, .13, .2) * ramp(z, .25, .4) * (1 - ramp(z, .66, .72))
    elbow = JOINT[s + 'Fore'][2]; fore = 1 - ramp(z, elbow - .05, elbow + .05)
    near = 1 - ramp(np.linalg.norm(P - JOINT[s + 'Hand'], axis=1), .05, .13)
    arm = np.zeros_like(body)
    arm[:, INDEX[s + 'Arm']] = 1 - fore; arm[:, INDEX[s + 'Fore']] = fore * (1 - near); arm[:, INDEX[s + 'Hand']] = fore * near
    body = body * (1 - out)[:, None] + arm * out[:, None]

# smooth across seams; the texture's seams split vertices, so copies at one spot share one weight
key = {}; same = np.zeros(len(P), dtype=int)
for i, p in enumerate(P): same[i] = key.setdefault(tuple(np.round(p, 5)), len(key))
E = np.array([e.vertices[:] for e in me.edges]); ea, eb = same[E[:, 0]], same[E[:, 1]]
n = len(key); Wm = np.zeros((n, len(BONES))); np.add.at(Wm, same, body); Wm /= np.bincount(same, minlength=n)[:, None]
for _ in range(6):
    acc = Wm.copy(); deg = np.ones(n)
    np.add.at(acc, ea, Wm[eb]); np.add.at(acc, eb, Wm[ea]); np.add.at(deg, ea, 1); np.add.at(deg, eb, 1)
    Wm = acc / deg[:, None]
Wt = Wm[same]; Wt /= Wt.sum(1, keepdims=True)
print('faces', len(me.polygons), 'weights', {nm: int((Wt[:, i] > .5).sum()) for nm, i in INDEX.items()})

for v in me.vertices: v.co = Vector((v.co.x * K, v.co.y * K, (v.co.z - lo) * K))
for name, _, _ in BONES: ob.vertex_groups.new(name=name)
for i in range(len(P)):
    for j in np.nonzero(Wt[i] > .01)[0]: ob.vertex_groups[int(j)].add([i], float(Wt[i, j]), 'REPLACE')

arm = bpy.data.armatures.new('WraithRig'); rig = bpy.data.objects.new('Wraith', arm)
bpy.context.scene.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for name, head_, parent in BONES:
    b = arm.edit_bones.new(name); b.head = Vector(head_) * K; b.tail = b.head + Vector((0, 0, .1)); b.roll = 0
    if parent: b.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
ob.parent = rig; ob.modifiers.new('Armature', 'ARMATURE').object = rig; ob.name = 'WraithBody'
bpy.ops.export_scene.gltf(filepath=args[1], export_format='GLB', export_yup=True, export_animations=False)
if len(args) > 2: np.save(args[2], np.hstack([P, Wt]))
