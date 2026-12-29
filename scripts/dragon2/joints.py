"""The black dragon's skeleton: the red dragon's 39 joints (same names, so dragon-pose.ts drives both) placed in this
sculpt, in its normalised space (x = the dragon's left, y up from the ground, z forward; source units / 7: it stands
1.32 units to its wing claws and is 2.4 long). Shared by rig_weights.py (Blender) and build_dragon.py.
Usage: python3 joints.py joints.json [src/game/fire-dragon-rig.json]"""
import json, sys

K = 6 / 7   # the joints were read off plots drawn at source units / 6
def s(p): return tuple(round(v * K, 4) for v in p)
J = {
    'Hips': (None, (0, .62, -.1)), 'Spine': ('Hips', (0, .68, .1)), 'Chest': ('Spine', (0, .76, .28)),
    'Neck': ('Chest', (0, .93, .38)), 'Neck2': ('Neck', (0, 1.08, .43)), 'Head': ('Neck2', (0, 1.2, .5)), 'Jaw': ('Head', (0, 1.18, .57)),
}
TAIL = {'Head': (0, 1.2, .78), 'Jaw': (0, 1.13, .76)}
for side, m in (('L', 1), ('R', -1)):
    J[side + 'Arm'] = ('Chest', (m * .2, .7, .36)); J[side + 'Fore'] = (side + 'Arm', (m * .26, .47, .27)); J[side + 'Paw'] = (side + 'Fore', (m * .27, .1, .42))
    TAIL[side + 'Paw'] = (m * .27, .02, .57)
    J[side + 'Thigh'] = ('Hips', (m * .21, .58, -.1)); J[side + 'Shin'] = (side + 'Thigh', (m * .27, .33, .05)); J[side + 'Foot'] = (side + 'Shin', (m * .28, .13, -.2))
    TAIL[side + 'Foot'] = (m * .3, .02, .03)
    wrist = (m * .53, 1.47, .36)
    J[side + 'WingArm'] = ('Chest', (m * .14, .9, .22)); J[side + 'WingFore'] = (side + 'WingArm', (m * .34, 1.2, .3))
    TAIL[side + 'WingFore'] = wrist
    for i, tip in enumerate([(1.15, 1.47, -.45), (1.12, 1.2, -.68), (.75, 1.0, -.5), (.45, .87, -.23)]):
        J[f'{side}Finger{i + 1}'] = (side + 'WingFore', wrist); TAIL[f'{side}Finger{i + 1}'] = (m * tip[0], tip[1], tip[2])
TAIL_LINE = [(0, .58, -.25), (0, .5, -.47), (0, .42, -.69), (0, .35, -.91), (0, .31, -1.13), (0, .31, -1.35), (0, .34, -1.57), (0, .38, -1.79), (0, .41, -2.03)]
prev = 'Hips'
for i, at in enumerate(TAIL_LINE[:-1]):
    J[f'Tail{i + 1}'] = (prev, at); prev = f'Tail{i + 1}'
TAIL[prev] = TAIL_LINE[-1]
J = {n: (p, s(h)) for n, (p, h) in J.items()}; TAIL = {n: s(v) for n, v in TAIL.items()}
# The same order as the red dragon's bones.
ORDER = ['Hips', 'Spine', 'Chest', 'Neck', 'Neck2', 'Head', 'Jaw', 'LArm', 'LFore', 'LPaw', 'RArm', 'RFore', 'RPaw', 'LThigh', 'LShin', 'LFoot', 'RThigh', 'RShin', 'RFoot',
         'LWingArm', 'LWingFore', 'LFinger1', 'LFinger2', 'LFinger3', 'LFinger4', 'RWingArm', 'RWingFore', 'RFinger1', 'RFinger2', 'RFinger3', 'RFinger4'] + [f'Tail{i}' for i in range(1, 9)]
J = {n: J[n] for n in ORDER}
NAMES = list(J)
MAIN_CHILD = {'Hips': 'Spine', 'Chest': 'Neck'}

if __name__ == '__main__':
    json.dump({'J': J, 'TAIL': TAIL, 'MAIN_CHILD': MAIN_CHILD}, open(sys.argv[1], 'w'))
    if len(sys.argv) > 2:
        json.dump({'parent': {n: J[n][0] for n in NAMES}, 'head': {n: list(J[n][1]) for n in NAMES}, 'tail': {n: list(v) for n, v in TAIL.items()}},
                  open(sys.argv[2], 'w'), separators=(',', ':'))
