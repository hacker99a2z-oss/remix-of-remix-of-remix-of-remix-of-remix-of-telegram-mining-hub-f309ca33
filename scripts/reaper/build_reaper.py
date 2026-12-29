"""Turns the owner's winged reaper (Idle.blend with BaseColor, Normal and Spec PNGs) into a GLB:
blender -b Idle.blend -P scripts/reaper/build_reaper.py -- textures_dir out.glb
Its own skeleton and Idle loop are kept. The Spec picture becomes roughness (shiny where it is bright), since glTF
has no plain specular slot. An empty above the rig scales it so the horns stand HEIGHT units tall.
Then: bunx @gltf-transform/cli optimize out.glb small.glb --compress meshopt --texture-compress webp --texture-size 1024 --join false --flatten false --simplify false
Out: Y up, facing +Z, the cloak's hem at about y = 0."""
import bpy, sys
import numpy as np
textures, out = sys.argv[sys.argv.index('--') + 1:]
HORNS, HEIGHT = 55, 1.9

mat = bpy.data.materials['Material.001']; tree = mat.node_tree
for name in ('BaseColor', 'Normal', 'Spec'):
    image = bpy.data.images[name + '.png']; image.filepath = f'{textures}/{name}.png'; image.reload()
bpy.data.images['Normal.png'].colorspace_settings.name = 'Non-Color'
spec = bpy.data.images['Spec.png']; w, h = spec.size
px = np.empty(w * h * 4, dtype=np.float32); spec.pixels.foreach_get(px); px = px.reshape(-1, 4)
rough = bpy.data.images.new('Roughness', w, h, is_data=True)
data = np.zeros_like(px); data[:, 0] = data[:, 3] = 1; data[:, 1] = np.clip(.9 - .6 * px[:, 0], .3, .9)
rough.pixels.foreach_set(data.ravel()); rough.pack()

node = {n.image.name: n for n in tree.nodes if n.type == 'TEX_IMAGE'}
bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
for link in list(tree.links):
    if link.to_node == bsdf and link.to_socket.name in ('Normal', 'Specular IOR Level'): tree.links.remove(link)
bsdf.inputs['Specular IOR Level'].default_value = .5
bend = tree.nodes.new('ShaderNodeNormalMap'); split = tree.nodes.new('ShaderNodeSeparateColor')
node['Spec.png'].image = rough
tree.links.new(node['Normal.png'].outputs['Color'], bend.inputs['Color']); tree.links.new(bend.outputs['Normal'], bsdf.inputs['Normal'])
tree.links.new(node['Spec.png'].outputs['Color'], split.inputs['Color'])
tree.links.new(split.outputs['Green'], bsdf.inputs['Roughness'])

# The file is flat shaded; its Normal picture was baked for smooth normals.
body = bpy.data.objects['Object39'].data; body.polygons.foreach_set('use_smooth', [True] * len(body.polygons)); body.update()

rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
rig.animation_data.action.name = 'Idle'
top = bpy.data.objects.new('Reaper', None); bpy.context.scene.collection.objects.link(top)
top.scale = [HEIGHT / HORNS] * 3; rig.parent = top
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_animations=True, export_animation_mode='ACTIVE_ACTIONS', export_image_format='AUTO')
