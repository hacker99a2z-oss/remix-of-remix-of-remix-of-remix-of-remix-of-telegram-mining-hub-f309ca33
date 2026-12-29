"""Turn the owner's static barbarian warrior woman (figurine-2) into a skinned GLB with a 20-bone skeleton.
She was sculpted mid-pose, feet wide apart and one ahead of the other, so the legs are first brought in under
the hips (baked into the bind pose). Her mane, sculpted streaming out behind her, is laid down her back on a
four-bone chain (owner request). The battle axe and the fist holding it ride rigidly on RHand.
Usage: bunx @gltf-transform/cli dequantize figurine-2.glb raw.glb
       python3 build_warrior.py raw.glb out.glb && bunx @gltf-transform/cli meshopt out.glb warrior-woman.glb"""
import io, os, sys
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix, identity, diags
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.interpolate import CubicSpline
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'orc'))
sys.path.insert(0, os.path.join(HERE, '..', 'golem'))
from build_barbarian import load, acc, image_bytes, seg_dist
import build_golem

# name: (parent, head position) in the new bind pose (y up, facing +z, 1 unit tall, centred). Her right is -x.
# src/game/warrior-pose.ts repeats the leg joints.
J = {
    'Hips': (None, (0, 0.02, 0.025)), 'Spine': ('Hips', (0, 0.09, 0.025)), 'Chest': ('Spine', (0, 0.18, 0.02)),
    'Head': ('Chest', (-0.012, 0.315, 0.005)),
    # Her hair hangs down her back on a chain; build() sets these four where the laid hair runs.
    'Hair': ('Head', (0, 0, 0)), 'Hair2': ('Hair', (0, 0, 0)), 'Hair3': ('Hair2', (0, 0, 0)), 'Hair4': ('Hair3', (0, 0, 0)),
    'RArm': ('Chest', (-0.112, 0.265, -0.005)), 'RFore': ('RArm', (-0.142, 0.145, -0.02)), 'RHand': ('RFore', (-0.197, 0.015, 0.012)),
    'LArm': ('Chest', (0.112, 0.265, -0.005)), 'LFore': ('LArm', (0.14, 0.145, -0.02)), 'LHand': ('LFore', (0.185, 0.015, 0.005)),
    'RLeg': ('Hips', (-0.062, 0.0, 0.025)), 'RKnee': ('RLeg', (-0.066, -0.21, 0.032)), 'RFoot': ('RKnee', (-0.07, -0.43, 0.015)),
    'LLeg': ('Hips', (0.062, 0.0, 0.025)), 'LKnee': ('LLeg', (0.066, -0.21, 0.032)), 'LFoot': ('LKnee', (0.07, -0.43, 0.015)),
}
NAMES = list(J)
# The leg joints as sculpted, and how far each foot is turned out.
SCULPT = {
    'RLeg': (-0.06, 0.0, 0.03), 'RKnee': (-0.105, -0.21, 0.055), 'RFoot': (-0.163, -0.43, 0.09),
    'LLeg': (0.065, 0.0, 0.03), 'LKnee': (0.102, -0.21, 0.0), 'LFoot': (0.148, -0.43, -0.025),
}
TOE_OUT = 0.12  # radians each toe still points outward once her feet are side by side
SMOOTH = 14
HAIR = ('Hair', 'Hair2', 'Hair3', 'Hair4')
# The sculpt's mane streams out behind her right shoulder. It is laid down her back instead: along this line from
# the nape (its first point is replaced by the nape itself), narrowed, thinned and a little shortened.
BACK = [(0, 0, 0), (-0.012, 0.335, -0.112), (-0.012, 0.25, -0.098), (-0.012, 0.15, -0.072), (-0.012, 0.05, -0.074), (-0.012, -0.08, -0.08)]
HAIR_WIDTH, HAIR_THICK, HAIR_LENGTH = .68, .42, .9
HAIR_BONE = .085  # length of one bone of the hair chain

def smoothstep(t):
    t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)

def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)

def lay_hair(W, e, hair, loose):
    """Bends the mane from where it streams out behind her to down her back.
    Returns each welded vertex's shift, how far down the laid hair it sits (from the nape, negative above it)
    and the four chain joints."""
    nW = len(W)
    length = np.linalg.norm(W[e[:, 0]] - W[e[:, 1]], axis=1)
    G = coo_matrix((length, (e[:, 0], e[:, 1])), shape=(nW, nW)).tocsr()
    # Nothing moves where the hair joins the rest of her; the bend fades in over a few centimetres of hair.
    still = ~hair | (W[:, 2] > -.05) & (W[:, 1] > .33)
    free = smoothstep(dijkstra(G, directed=False, indices=np.flatnonzero(still), min_only=True) / .06)
    # The line the mane was sculpted along, crown to tip.
    P = W[loose]; centre = P.mean(0)
    axes = np.linalg.svd(P - centre, full_matrices=False)[2]
    main, wide = (axes[0] if axes[0][1] < 0 else -axes[0]), axes[1]
    if wide[0] > 0: wide = -wide
    t = (P - centre) @ main
    edges = np.arange(t.min(), t.max() + .02, .02)
    mids = np.array([P[(t >= a) & (t < a + .02)].mean(0) for a in edges[:-1] if ((t >= a) & (t < a + .02)).sum() > 20])
    for _ in range(3): mids[1:-1] = (mids[:-2] + 2 * mids[1:-1] + mids[2:]) / 4
    s_mid = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(mids, axis=0), axis=1))])
    old = CubicSpline(s_mid, mids)
    s = np.linspace(0, s_mid[-1], 500)
    C_old = old(s); T_old = unit(old(s, 1))
    W_old = unit(wide - (T_old @ wide)[:, None] * T_old); N_old = np.cross(T_old, W_old)
    # The nape: where the mane leaves the back of her head.
    nape = s[np.argmax(C_old[:, 1] < .385)]
    blend = smoothstep((s - nape) / .09)
    line = np.array(BACK, float); line[0] = old(nape)
    u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    back = CubicSpline(u, line)
    C_new = C_old + blend[:, None] * (back(np.clip((s - nape) * HAIR_LENGTH, 0, u[-1])) - C_old)
    T_new = unit(np.gradient(C_new, s, axis=0))
    W_new = W_old + blend[:, None] * (np.array((-1., 0, 0)) - W_old)
    W_new = unit(W_new - (T_new * W_new).sum(1, keepdims=True) * T_new); N_new = np.cross(T_new, W_new)
    down = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C_new, axis=0), axis=1))]); down -= np.interp(nape, s, down)

    # Where along the mane each vertex sits: the nearest point of its line, then evened out over the surface so
    # that neighbours never land far apart (the mane is thicker than its line's bend is wide).
    ids = np.flatnonzero(hair); where = np.zeros(nW)
    for part in np.array_split(ids, max(1, len(ids) // 2000)):
        where[part] = s[np.linalg.norm(W[part, None] - C_old[None], axis=2).argmin(1)]
    inside = hair[e[:, 0]] & hair[e[:, 1]]
    A = coo_matrix((np.ones(inside.sum()), (e[inside, 0], e[inside, 1])), shape=(nW, nW)).tocsr(); A.data[:] = 1
    even = (identity(nW) * .5 + diags(.5 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A).tocsr()
    for _ in range(60): where = np.where(hair, even @ where, where)
    k = np.clip(np.round(where[ids] / s[1]).astype(int), 0, len(s) - 1)
    o = W[ids] - C_old[k]; b = blend[k, None]
    laid = C_new[k] + (o * T_old[k]).sum(1, keepdims=True) * (1 + b * (HAIR_LENGTH - 1)) * T_new[k] \
        + (o * W_old[k]).sum(1, keepdims=True) * (1 + b * (HAIR_WIDTH - 1)) * W_new[k] \
        + (o * N_old[k]).sum(1, keepdims=True) * (1 + b * (HAIR_THICK - 1)) * N_new[k]
    shift = np.zeros((nW, 3)); along = np.full(nW, -1.)
    shift[ids] = free[ids, None] * (laid - W[ids]); along[ids] = down[k]
    joints = [C_new[np.argmin(abs(down - i * HAIR_BONE))] for i in range(len(HAIR))]
    return shift, along, free, joints, C_new[np.argmin(abs(down - len(HAIR) * HAIR_BONE))]

def normalised(src):
    """Positions and normals facing +z, 1 unit tall, spine at x = 0."""
    j, b = load(src); prim = j['meshes'][0]['primitives'][0]
    node = [n for n in j['nodes'] if 'mesh' in n][0]
    x, y, z, w = node['rotation']
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    a = np.radians(248); c, s = np.cos(a), np.sin(a)
    T = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) @ R
    pos = acc(j, b, prim['attributes']['POSITION']).astype(float) @ T.T
    nor = acc(j, b, prim['attributes']['NORMAL']).astype(float) @ T.T
    pos /= np.ptp(pos[:, 1]); pos -= (pos.max(0) + pos.min(0)) / 2; pos[:, 0] -= .065
    return j, b, prim, pos, nor

def turn(a, b):
    """The smallest rotation that takes direction a onto direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)

def yaw(a):
    return np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])

def build(src):
    j, b, prim, pos, nor = normalised(src)
    uv = acc(j, b, prim['attributes']['TEXCOORD_0']); idx = acc(j, b, prim['indices']).reshape(-1, 3).astype(int)
    q = np.round(pos * 1e5).astype(np.int64)
    u, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); W = u / 1e5
    tw = inv[idx]; nW = len(W)
    x, y, z = W.T
    images = {i['name'].split('_')[0]: image_bytes(j, b, n) for n, i in enumerate(j['images'])}
    tex = np.asarray(Image.open(io.BytesIO(images['Color'])).convert('RGB')).astype(int); th, tw_ = tex.shape[:2]
    colour = tex[np.clip((uv[first, 1] % 1 * th).astype(int), 0, th - 1), np.clip((uv[first, 0] % 1 * tw_).astype(int), 0, tw_ - 1)]
    r, g, bl = colour.T
    skin = (r > 140) & (g > 85) & (r - g > 22) & (r - bl > 35) & (r - g < 95)

    pads = [np.linalg.norm(W - np.array((s * .135, .285, -.01)), axis=1) < .082 for s in (-1, 1)]
    # The mane is everything behind her back above the waist (its highlights are skin-coloured); on the head, what is not skin.
    hair = (y > .17) & ~pads[0] & ~pads[1] & ((z < -.07) | (x < -.19) | (y > .34) & ~skin)
    e = np.concatenate([tw[:, [0, 1]], tw[:, [1, 2]], tw[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    loose_hair = hair & (np.linalg.norm(W - np.array((-.012, .39, 0)), axis=1) > .09) & (z < -.03)
    shift, along, free, hair_joints, hair_tip = lay_hair(W, e, hair, loose_hair)
    for n, p in zip(HAIR, hair_joints): J[n] = (J[n][0], tuple(p))
    heads = {n: np.array(J[n][1], float) for n in NAMES}
    was = {n: np.array(SCULPT.get(n, J[n][1]), float) for n in NAMES}
    tail = {'Head': (-0.012, 0.44, 0.01), 'Hair4': hair_tip, 'RHand': (-0.2, -0.045, 0.02), 'LHand': (0.19, -0.045, 0.02),
            'RFoot': was['RFoot'] + (0, -0.055, 0.085), 'LFoot': was['LFoot'] + (0, -0.055, 0.085)}
    child = {'Hair': 'Hair2', 'Hair2': 'Hair3', 'Hair3': 'Hair4', 'Hips': 'Spine', 'Spine': 'Chest', 'Chest': 'Head', 'RArm': 'RFore', 'RFore': 'RHand', 'LArm': 'LFore', 'LFore': 'LHand',
             'RLeg': 'RKnee', 'RKnee': 'RFoot', 'LLeg': 'LKnee', 'LKnee': 'LFoot'}
    tail = {n: np.array(tail[n], float) if n in tail else was[child[n]] for n in NAMES}

    # The battle axe and the fist that holds it, apart from the right boot it was sculpted against.
    def boot_dist(side):
        ankle = was[side + 'Foot']
        return np.minimum(seg_dist(W, was[side + 'Knee'], ankle), seg_dist(W, ankle, ankle + (0, -0.06, 0.06)))
    handle = seg_dist(W, np.array((-0.19, -0.03, 0.02)), np.array((-0.29, -0.27, 0.16)))
    blade = (x < -.2) & (y < -.135) & (y > -.43) & (z > .05) & (boot_dist('R') > .078)
    blade |= (x < -.245) & (y < -.135) & (y > -.43)
    fist = (x < -.155) & (y < 0) & (y > -.07) & (z > -.05)
    weapon = fist | blade | (handle < .036) & (y < -.03)

    boots = (y < -.215) & ((boot_dist('R') < .085) | (boot_dist('L') < .085))

    allow = {n: np.ones(nW, bool) for n in NAMES}
    allow['Head'] = (y > .31) & (abs(x + .012) < .085) & (z > -.05)
    for n in HAIR: allow[n] = np.zeros(nW, bool)
    arms = np.zeros(nW, bool)
    for s, side in (('R', x < 0), ('L', x > 0)):
        # An arm is what lies close round its bones; the belt and tatters beside it are not.
        n = 'R' if s == 'R' else 'L'
        near = (seg_dist(W, was[n + 'Arm'], was[n + 'Fore']) < .05) | (seg_dist(W, was[n + 'Fore'], was[n + 'Hand']) < .068) \
            | (seg_dist(W, was[n + 'Hand'], tail[n + 'Hand']) < .045)
        arm = side & ~hair & ((abs(x) > .11) & (y > .19) | near & (abs(x) > .1) & (y > -.062) & ((y > .075) | (abs(x) > .128)))
        # Only the arm itself: a scrap of tatter caught by the reach above would fly off with the hand.
        _, island = connected_components(coo_matrix((np.ones((arm[e[:, 0]] & arm[e[:, 1]]).sum()), tuple(e[arm[e[:, 0]] & arm[e[:, 1]]].T)), shape=(nW, nW)), directed=False)
        arm &= island == np.bincount(island[arm]).argmax()
        arms |= arm
        for n in ('Arm', 'Fore', 'Hand'): allow[s + n] = arm
        leg = side & (y < .02) & ~arm
        for n in ('Leg', 'Knee', 'Foot'): allow[s + n] = leg
        allow[s + 'Leg'] = leg & (y > -.26)
        allow[s + 'Knee'] = leg & (y < -.15)
        allow[s + 'Foot'] = leg & (y < -.4)
    for n in ('Hips', 'Spine', 'Chest'): allow[n] = ~arms | (y > .24)
    radius = dict(Hips=.11, Spine=.1, Chest=.13, Head=.1, Hair=.1, Hair2=.1, Hair3=.1, Hair4=.1, RArm=.07, RFore=.07, RHand=.05, LArm=.07, LFore=.07, LHand=.05,
                  RLeg=.085, RKnee=.085, RFoot=.08, LLeg=.085, LKnee=.085, LFoot=.08)
    cost = np.stack([np.where(allow[n], seg_dist(W, was[n], tail[n]) / radius[n], 1e9) for n in NAMES], 1)
    wts = np.zeros((nW, len(NAMES))); wts[np.arange(nW), cost.argmin(1)] = 1
    at = NAMES.index

    # The loincloth and belt tatters hang from the hips and only partly follow the thigh under them.
    cloth = (y < .07) & (y > -.27) & ~skin & ~arms & ~weapon & ~boots
    down = np.clip((.03 - y) / .2, 0, 1) * .62
    right = np.clip(.5 - x / .07, 0, 1)
    wts[cloth] = 0
    wts[cloth, at('Hips')] = 1 - down[cloth]
    wts[cloth, at('RLeg')] = (down * right)[cloth]
    wts[cloth, at('LLeg')] = (down * (1 - right))[cloth]

    # The sculpt fuses the axe to the boot and the cloth where they touch: those bridges are cut.
    # The same goes for where her forearms rest against the belt: cut, or a raised arm drags the cloth up.
    low, waist = y < -.06, y < .11
    limb = arms | weapon
    crosses = lambda part, where: part[tw].any(1) & (~part[tw]).any(1) & where[tw].all(1)
    idx = idx[~(crosses(weapon, low) | crosses(limb, waist))]
    bridge = (weapon[e[:, 0]] != weapon[e[:, 1]]) & low[e[:, 0]] | (limb[e[:, 0]] != limb[e[:, 1]]) & waist[e[:, 0]] & waist[e[:, 1]]
    A = coo_matrix((np.ones((~bridge).sum()), (e[~bridge, 0], e[~bridge, 1])), shape=(nW, nW)).tocsr(); A.data[:] = 1
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    M = (identity(nW) * .5 + diags(.5 / deg) @ A).tocsr()
    hand = at('RHand')
    for _ in range(SMOOTH):
        wts = M @ wts
        wts[weapon] = 0; wts[weapon, hand] = 1

    # The spiked shoulder plates ride mostly on the chest, so a raised arm does not fold them into her neck.
    for arm, pad in zip(('RArm', 'LArm'), pads):
        ai, ci = at(arm), at('Chest'); moved = wts[:, ai] * pad * .6
        wts[:, ci] += moved; wts[:, ai] -= moved
    # Her hair: the roots stay with the head, and from the nape down each stretch follows its own bone of the chain,
    # sharing with its neighbours so the hair bends in a curve. Where it joins her back it keeps the back's weights.
    chain = np.zeros((nW, len(NAMES)))
    step = lambda i: smoothstep((along - i * HAIR_BONE) / HAIR_BONE + .5)
    chain[:, at('Head')] = 1 - step(0)
    for i, n in enumerate(HAIR): chain[:, at(n)] = step(i) - (step(i + 1) if i + 1 < len(HAIR) else 0)
    wts[hair] = wts[hair] * (1 - free[hair, None]) + chain[hair] * free[hair, None]
    onhead = hair & (along < 0) & (y > .34)
    wts[onhead] = chain[onhead]
    wts /= wts.sum(1, keepdims=True)

    # Bring her legs in under the hips and set her feet side by side, soles flat as sculpted.
    moves = {n: (np.eye(3), was[n], heads[n]) for n in NAMES}
    for s, out in (('R', -1), ('L', 1)):
        leg, knee, foot = s + 'Leg', s + 'Knee', s + 'Foot'
        moves[leg] = (turn(was[knee] - was[leg], heads[knee] - heads[leg]), was[leg], heads[leg])
        moves[knee] = (turn(was[foot] - was[knee], heads[foot] - heads[knee]), was[knee], heads[knee])
        sole = W[(y < -.485) & ((x < 0) if s == 'R' else (x > 0)) & ~weapon]
        axis = np.linalg.svd(sole[:, [0, 2]] - sole[:, [0, 2]].mean(0))[2][0]
        if axis[1] < 0: axis = -axis
        moves[foot] = (yaw(out * TOE_OUT - np.arctan2(axis[0], axis[1])), was[foot], heads[foot])
    full = wts[inv]
    # The laid hair first: its surface normals are worked out again from where it now lies.
    pos = pos + shift[inv]
    laid = W + shift; face = np.cross(laid[tw[:, 1]] - laid[tw[:, 0]], laid[tw[:, 2]] - laid[tw[:, 0]])
    smooth_nor = np.zeros((nW, 3))
    for c in range(3): np.add.at(smooth_nor, tw[:, c], face)
    moved = (np.linalg.norm(shift, axis=1) > .004) & (np.linalg.norm(smooth_nor, axis=1) > 0)
    nor = np.where(moved[inv, None], unit(np.where(moved[:, None], smooth_nor, 1))[inv], nor)
    new_pos = sum(full[:, i, None] * ((pos - moves[n][1]) @ moves[n][0].T + moves[n][2]) for i, n in enumerate(NAMES))
    new_nor = sum(full[:, i, None] * (nor @ moves[n][0].T) for i, n in enumerate(NAMES))
    new_nor /= np.linalg.norm(new_nor, axis=1, keepdims=True)

    order = np.argsort(-wts, 1)[:, :4]
    top = np.take_along_axis(wts, order, 1); top /= top.sum(1, keepdims=True)
    body = dict(pos=new_pos, uv=uv, nor=new_nor, idx=idx, joints=order[inv], weights=top[inv])
    return body, heads, [images['Color'], images['ORM'], images['NormalGL']]

if __name__ == '__main__':
    parts = build(sys.argv[1])
    build_golem.J, build_golem.NAMES = J, NAMES
    build_golem.write(*parts, sys.argv[2])
    print('vertices', len(parts[0]['pos']), 'triangles', len(parts[0]['idx']))
