"""Turn the static Fire Dragon GLB (blen3d viewer file) into a skinned GLB with the skeleton of joints.py.
Usage: python3 joints.py joints.json ../../src/game/fire-dragon-rig.json
       blender -b -P rig_weights.py -- src.glb joints.json weights.npz
       python3 build_dragon.py src.glb weights.npz out.glb && bunx @gltf-transform/cli meshopt out.glb final.glb"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'orc'))
from build_barbarian import load, acc, image_bytes
from joints import J, NAMES

SIZE = 7

def part(j, b, mesh):
    prim = j['meshes'][mesh]['primitives'][0]; a = prim['attributes']
    return (acc(j, b, a['POSITION']).astype(float) / SIZE, acc(j, b, a['NORMAL']).astype(float), acc(j, b, a['TEXCOORD_0']),
            acc(j, b, prim['indices']).reshape(-1, 3).astype(int))

def build(src, weights):
    j, b = load(src)
    big = max(range(len(j['meshes'])), key=lambda i: j['accessors'][j['meshes'][i]['primitives'][0]['attributes']['POSITION']]['count'])
    pos, nor, uv, idx = part(j, b, big); ground = pos[:, 1].min()
    w = np.load(weights); far, near = cKDTree(w['P']).query(pos - [0, ground, 0])
    assert far.max() < 1e-4, far.max()
    wts = w['W'][near].astype(float)
    # The lower jaw: bone heat spreads the hinge over the whole muzzle, so everything under the lips' line and
    # ahead of the hinge rides the jaw, blending over a short band at the corner of the mouth.
    y, z = pos[:, 1] - ground, pos[:, 2]; hinge = np.array(J['Jaw'][1]); head = NAMES.index('Head'); jaw = NAMES.index('Jaw')
    lips = hinge[1] + (z - hinge[2]) * -.1
    under = np.clip((lips - y) / .012 + .5, 0, 1) * np.clip((z - hinge[2]) / .03, 0, 1) * (y > hinge[1] - .12)
    skull = wts[:, head] + wts[:, jaw]
    wts[:, jaw] = skull * under; wts[:, head] = skull * (1 - under)
    # The eyes are separate little meshes: they ride the head.
    for m in range(len(j['meshes'])):
        if m == big: continue
        p, n, t, i = part(j, b, m); rigid = np.zeros((len(p), len(NAMES))); rigid[:, head] = 1
        idx = np.vstack([idx, i + len(pos)]); pos = np.vstack([pos, p]); nor = np.vstack([nor, n]); uv = np.vstack([uv, t]); wts = np.vstack([wts, rigid])
    pos[:, 1] -= ground
    order = np.argsort(-wts, 1)[:, :4]
    top = np.take_along_axis(wts, order, 1); top /= top.sum(1, keepdims=True)
    mat = j['materials'][0]; pbr = mat['pbrMetallicRoughness']
    def webp(texture, mode):
        im = Image.open(io.BytesIO(image_bytes(j, b, j['textures'][texture]['source']))).convert(mode); out = io.BytesIO()
        im.save(out, 'WEBP', quality=90, method=6); return out.getvalue()
    images = [webp(pbr['baseColorTexture']['index'], 'RGB'), webp(pbr['metallicRoughnessTexture']['index'], 'RGB'), webp(mat['normalTexture']['index'], 'RGB')]
    return dict(pos=pos, uv=uv, nor=nor, idx=idx, joints=order, weights=top), images

def write(body, images, out):
    chunks, views, accs = [], [], []
    def add(arr, ctype, typ, target=None, minmax=False):
        data = arr.tobytes(); offset = sum(len(c) for c in chunks)
        chunks.append(data + b'\0' * (-len(data) % 4))
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(data)}
        if target: view['target'] = target
        views.append(view)
        a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    def blob(data):
        offset = sum(len(c) for c in chunks); chunks.append(data + b'\0' * (-len(data) % 4))
        views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(data)}); return {'bufferView': len(views) - 1, 'mimeType': 'image/webp'}
    f32 = lambda a: np.ascontiguousarray(a, '<f4')
    attr = {'POSITION': add(f32(body['pos']), 5126, 'VEC3', 34962, True), 'NORMAL': add(f32(body['nor']), 5126, 'VEC3', 34962),
            'TEXCOORD_0': add(f32(body['uv']), 5126, 'VEC2', 34962),
            'JOINTS_0': add(np.ascontiguousarray(body['joints'], '<u2'), 5123, 'VEC4', 34962), 'WEIGHTS_0': add(f32(body['weights']), 5126, 'VEC4', 34962)}
    indices = add(np.ascontiguousarray(body['idx'].ravel(), '<u4'), 5125, 'SCALAR', 34963)
    heads = {n: np.array(J[n][1], float) for n in NAMES}
    ibm = np.tile(np.eye(4, dtype='<f4'), (len(NAMES), 1, 1))
    for i, n in enumerate(NAMES): ibm[i, 3, :3] = -heads[n]
    ibm_acc = add(ibm.reshape(-1, 16), 5126, 'MAT4')
    nodes = [{'name': 'Dragon', 'children': [1, 2]}, {'name': 'DragonBody', 'mesh': 0, 'skin': 0}]
    first = len(nodes)
    for n in NAMES:
        par = J[n][0]; p = heads[n] - (heads[par] if par else 0)
        nodes.append({'name': n, 'translation': [float(v) for v in p]})
    for i, n in enumerate(NAMES):
        par = J[n][0]
        if par: nodes[first + NAMES.index(par)].setdefault('children', []).append(first + i)
    gltf = {'asset': {'version': '2.0', 'generator': 'dragon2/build_dragon.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes,
            'meshes': [{'name': 'DragonBody', 'primitives': [{'attributes': attr, 'indices': indices, 'material': 0}]}],
            'skins': [{'joints': [first + i for i in range(len(NAMES))], 'inverseBindMatrices': ibm_acc, 'skeleton': first}],
            'materials': [{'name': 'Dragon', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}},
                           'normalTexture': {'index': 2}}],
            'textures': [{'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(3)],
            'images': [blob(d) for d in images], 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'],
            'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(c) for c in chunks)}]}
    js = json.dumps(gltf, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    binary = b''.join(chunks)
    with open(out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(binary), 0x004E4942)); f.write(binary)

if __name__ == '__main__':
    body, images = build(sys.argv[1], sys.argv[2]); write(body, images, sys.argv[3])
    print('vertices', len(body['pos']), 'triangles', len(body['idx']))
