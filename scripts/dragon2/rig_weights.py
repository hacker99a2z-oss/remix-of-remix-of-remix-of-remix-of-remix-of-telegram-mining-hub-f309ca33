"""Blender step: skins the black dragon to the skeleton with automatic (bone heat) weights and saves them per welded vertex.
The source faces +z with y up and is 7 times the normalised size.
Usage: blender -b -P rig_weights.py -- src.glb joints.json weights.npz [check.png]"""
import bpy, json, sys
import numpy as np
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]; src, joints, out = args[:3]
SIZE = 7
spec = json.load(open(joints)); J, TAIL, MAIN = spec['J'], spec['TAIL'], spec['MAIN_CHILD']
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = sorted((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: -len(o.data.vertices))
mesh = meshes[0]
for o in meshes[1:]: bpy.data.objects.remove(o)             # the eyes: build_dragon.py hangs them on the head
ground = min(v.co.z for v in mesh.data.vertices)             # after import: x left, -y forward, z up
to_blender = lambda p: Vector((p[0] * SIZE, -p[2] * SIZE, p[1] * SIZE + ground))
bpy.context.view_layer.objects.active = mesh; mesh.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5)
bpy.ops.object.mode_set(mode='OBJECT')
arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
children = {}
for name, (parent, _) in J.items():
    if parent: children.setdefault(parent, []).append(name)
for name, (parent, head) in J.items():
    bone = arm.edit_bones.new(name); bone.head = to_blender(head)
    bone.tail = to_blender(TAIL[name] if name in TAIL else J[MAIN.get(name, children[name][0])][1])
for name, (parent, _) in J.items():
    if parent: arm.edit_bones[name].parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT'); mesh.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
names = list(J); group = {g.index: names.index(g.name) for g in mesh.vertex_groups if g.name in names}
W = np.zeros((len(mesh.data.vertices), len(names)), np.float32); P = np.zeros((len(mesh.data.vertices), 3))
for v in mesh.data.vertices:
    P[v.index] = (v.co.x / SIZE, (v.co.z - ground) / SIZE, -v.co.y / SIZE)
    for g in v.groups:
        if g.group in group: W[v.index, group[g.group]] = g.weight
print('vertices', len(P), 'unweighted', int((W.sum(1) < 1e-6).sum()))
np.savez(out, P=P, W=W)
