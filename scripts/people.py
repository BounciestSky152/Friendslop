#!/usr/bin/env python3
"""Make the game's realistic people ("ultra" graphics) from MakeHuman data.

The base body, body shapes, skins, eyes, hair and clothes are MakeHuman
assets, released into the public domain (CC0). They are read here from the
`ara3d-data` npm package's `assets` folder; nothing in that package is run.

    npm pack ara3d-data@1.4.0 && tar -xzf ara3d-data-1.4.0.tgz -C /tmp/mh
    python3 -I scripts/people.py /tmp/mh/package/assets assets/people

Each person becomes <id>.bin (gzipped: "PPL1", header length, JSON header,
then arrays) plus shared .webp textures. Needs numpy and Pillow.
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

DATA = Path(sys.argv[1])
OUT = Path(sys.argv[2])
TYPES = {'Float32Array': np.float32, 'Uint32Array': np.uint32, 'Uint16Array': np.uint16, 'Int16Array': np.int16, 'Uint8Array': np.uint8}


def read_pack(path):
    """The source data's bundles: "MHP1", a JSON header, raw arrays."""
    data = gzip.decompress(path.read_bytes())
    assert data[:4] == b'MHP1', path
    n = struct.unpack('<I', data[4:8])[0]
    head = json.loads(data[8:8 + n])
    start = 8 + n
    arrays = {a['name']: np.frombuffer(data, TYPES[a['type']], a['length'], start + a['offset']) for a in head['arrays']}
    return head['meta'], arrays


# ---------------------------------------------------------------- the body
base_meta, base = read_pack(DATA / 'base.pack')
BASE = base['positions'].reshape(-1, 3).astype(np.float64)
BODY_FACES = base['faceVerts'].reshape(-1, 4)
BODY_UVS = base['faceUVs'].reshape(-1, 4)
UVS = base['uvs'].reshape(-1, 2)
target_meta, target = read_pack(DATA / 'targets.pack')
CATALOG = json.loads((DATA / 'catalog.json').read_text())


def morph(name):
    """One body shape as (vertex indices, offsets)."""
    start, count, scale = target_meta['targets'][name]
    s = slice(start, start + count)
    # Point numbers and offsets are both stored as running differences (mod 65536).
    total = lambda v: (np.cumsum(v.astype(np.int64)) & 65535)
    axis = [total(target[a + 'lo'][s] | (target[a + 'hi'][s].astype(np.uint16) << 8)).astype(np.uint16).astype(np.int16) for a in 'xyz']
    return total(target['idx'][s]), np.stack(axis, 1) * scale


def add(positions, name, weight):
    if weight > 1e-4 and name in target_meta['targets']:
        index, delta = morph(name)
        positions[index] += delta * weight


def clamp(v):
    return max(0.0, min(1.0, v))


def shape(spec):
    """The base body morphed into one person, and their expression offsets."""
    g, age = spec['gender'], spec['age']
    genders = {'female': 1 - g, 'male': g}
    old = clamp((age - 0.5) * 2)
    ages = {'young': 1 - old, 'old': old}

    def span(value, low, mid, high):
        lo, hi = clamp(1 - 2 * value), clamp(2 * value - 1)
        return {low: lo, mid: 1 - lo - hi, high: hi}

    muscles = span(spec.get('muscle', 0.5), 'minmuscle', 'averagemuscle', 'maxmuscle')
    weights = span(spec.get('weight', 0.5), 'minweight', 'averageweight', 'maxweight')
    heights = span(spec.get('height', 0.5), 'minheight', 'none', 'maxheight')
    shapely = clamp(2 * spec.get('proportions', 0.75) - 1)
    ethnic = spec['ethnic']

    p = BASE.copy()
    for e, ew in ethnic.items():
        for gn, gw in genders.items():
            for an, aw in ages.items():
                add(p, f'macrodetails/{e}-{gn}-{an}', ew * gw * aw)
    for gn, gw in genders.items():
        for an, aw in ages.items():
            for mn, mw in muscles.items():
                for wn, ww in weights.items():
                    k = gw * aw * mw * ww
                    add(p, f'macrodetails/universal-{gn}-{an}-{mn}-{wn}', k)
                    for hn, hw in heights.items():
                        if hn != 'none':
                            add(p, f'macrodetails/height/{gn}-{an}-{mn}-{wn}-{hn}', k * hw)
                    add(p, f'macrodetails/proportions/{gn}-{an}-{mn}-{wn}-idealproportions', k * shapely)
    for name, weight in spec.get('face', {}).items():
        add(p, name, weight)

    faces = {'blink': ['eye-left-closure', 'eye-right-closure'], 'talk': ['mouth-open'], 'frown': ['eyebrows-left-down', 'eyebrows-right-down']}
    expressions = {}
    for key, units in faces.items():
        d = np.zeros_like(p)
        for e, ew in ethnic.items():
            for unit in units:
                add(d, f'expression/units/{e}/{unit}', ew)
        expressions[key] = d
    return p, expressions


# ---------------------------------------------------------------- clothes etc.
def fit(meta, a, body):
    """A garment's points, pinned to triangles of the body plus an offset."""
    refs = a['refs'].reshape(-1, 3)
    w = a['weights'].reshape(-1, 3)
    offsets = a['offsets'].reshape(-1, 3).astype(np.float64)
    # Offsets grow with the body; an axis without a reference keeps its size.
    scale = np.array([abs(body[s[0], axis] - body[s[1], axis]) / s[2] if s else 1.0 for axis, s in enumerate(meta['scale'])])
    return (body[refs] * w[..., None]).sum(1) + offsets * scale


def polygons(sizes, corners, uvs):
    out, at = [], 0
    for n in sizes.tolist():
        out.append([(corners[at + k], uvs[at + k]) for k in range(n)])
        at += n
    return out


# ---------------------------------------------------------------- skeleton
# The game's simplified skeleton: name, parent, joint it sits at, and which of
# the source's bones move with it.
def arm(side):
    fingers = [f'finger{i}-{j}.{side}' for i in range(1, 6) for j in range(1, 4)] + [f'metacarpal{i}.{side}' for i in range(1, 5)]
    return [
        (f'shoulder{side}', 'chest', f'clavicle.{side}____head', [f'clavicle.{side}', f'shoulder01.{side}']),
        (f'upperarm{side}', f'shoulder{side}', f'upperarm01.{side}____head', [f'upperarm01.{side}', f'upperarm02.{side}']),
        (f'forearm{side}', f'upperarm{side}', f'lowerarm01.{side}____head', [f'lowerarm01.{side}', f'lowerarm02.{side}']),
        (f'hand{side}', f'forearm{side}', f'wrist.{side}____head', [f'wrist.{side}', *fingers]),
    ]


def leg(side):
    toes = [f'toe{i}-{j}.{side}' for i in range(1, 6) for j in range(1, 4)]
    return [
        (f'thigh{side}', 'hips', f'upperleg01.{side}____head', [f'upperleg01.{side}', f'upperleg02.{side}', f'pelvis.{side}']),
        (f'shin{side}', f'thigh{side}', f'lowerleg01.{side}____head', [f'lowerleg01.{side}', f'lowerleg02.{side}']),
        (f'foot{side}', f'shin{side}', f'foot.{side}____head', [f'foot.{side}', *toes]),
    ]


BONES = [
    ('hips', None, 'spine05____head', ['root', 'spine05']),
    ('spine', 'hips', 'spine04____head', ['spine04', 'spine03']),
    ('chest', 'spine', 'spine02____head', ['spine02', 'spine01', 'breast.L', 'breast.R']),
    ('neck', 'chest', 'neck01____head', ['neck01', 'neck02', 'neck03']),
    ('head', 'neck', 'head____head', None),  # everything else: the face
    *arm('L'), *arm('R'), *leg('L'), *leg('R'),
]
SOURCE = [b['name'] for b in base_meta['bones']]
GROUP = np.full(len(SOURCE), [b[0] for b in BONES].index('head'))
for i, (_, _, _, names) in enumerate(BONES):
    for name in names or []:
        if name in SOURCE:
            GROUP[SOURCE.index(name)] = i
# Weight of every body vertex on every game bone.
WEIGHTS = np.zeros((len(BASE), len(BONES)))
for v in range(len(BASE)):
    for k in range(base['wOff'][v], base['wOff'][v + 1]):
        WEIGHTS[v, GROUP[base['wBone'][k]]] += base['wVal'][k]
WEIGHTS[WEIGHTS.sum(1) == 0, 0] = 1


# ---------------------------------------------------------------- hands
# The source body is modelled with stiff, spread fingers. Relax them: draw
# them together a little and curl each joint, as a hand hangs at rest.
CURL = {1: (0, 10, 12), 2: (12, 20, 14), 3: (17, 26, 16), 4: (21, 30, 18), 5: (24, 32, 18)}  # degrees, by finger
CLOSE = {2: 0.55, 4: 0.55, 5: 0.65}  # how much of the splay away from the middle finger to take out
NAMES = {b['name']: b for b in base_meta['bones']}


def about(point, axis, angle):
    """A rotation about a line, as a 4x4 matrix."""
    x, y, z = axis / np.linalg.norm(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    r = np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k
    m = np.eye(4)
    m[:3, :3] = r
    m[:3, 3] = point - r @ point
    return m


def relax_hands(body):
    joint = lambda name: body[base_meta['joints'][name]].mean(0)
    head = lambda bone: joint(f'{bone}____head')
    moved = {}  # source bone -> its transform
    for side in 'LR':
        along = head(f'finger3-1.{side}') - head(f'wrist.{side}')
        across = head(f'finger5-1.{side}') - head(f'finger2-1.{side}')
        palm = np.cross(along, across)
        palm /= np.linalg.norm(palm)
        if np.dot(joint(f'finger1-3.{side}____tail') - head(f'finger3-1.{side}'), palm) < 0:
            palm = -palm  # the thumb sits on the palm's side
        middle = joint(f'finger3-1.{side}____tail') - head(f'finger3-1.{side}')
        for finger, curls in CURL.items():
            total = np.eye(4)
            for segment, degrees in enumerate(curls, 1):
                bone = f'finger{finger}-{segment}.{side}'
                start, stop = head(bone), joint(f'{bone}____tail')
                way = (stop - start) / np.linalg.norm(stop - start)
                if segment == 1 and finger in CLOSE:
                    flat = lambda v: v - palm * np.dot(v, palm)
                    a, b = flat(way), flat(middle)
                    turn = np.arctan2(np.dot(np.cross(a, b), palm), np.dot(a, b))
                    total = about(start, palm, turn * CLOSE[finger])
                    way = total[:3, :3] @ way
                    start = (total @ np.append(start, 1))[:3]
                elif segment == 1 and finger == 1:  # the thumb comes in alongside
                    index = joint(f'finger2-1.{side}____tail') - head(f'finger2-1.{side}')
                    index /= np.linalg.norm(index)
                    total = about(start, np.cross(way, index), 0.4 * np.arccos(np.clip(np.dot(way, index), -1, 1)))
                    way = total[:3, :3] @ way
                    start = (total @ np.append(start, 1))[:3]
                else:
                    start = (total @ np.append(start, 1))[:3]
                    way = total[:3, :3] @ way
                # Turning about this axis tips the finger towards the palm.
                total = about(start, np.cross(way, palm), np.radians(degrees)) @ total
                moved[bone] = total
    # Each point follows its bones by their weights.
    out = body.copy()
    for v in range(len(body)):
        ws = [(SOURCE[base['wBone'][k]], base['wVal'][k]) for k in range(base['wOff'][v], base['wOff'][v + 1])]
        if not any(name in moved for name, _ in ws):
            continue
        point = np.append(body[v], 1)
        total = sum(w for _, w in ws)
        out[v] = sum(w * (moved.get(name, np.eye(4)) @ point)[:3] for name, w in ws) / total
    return out


# ---------------------------------------------------------------- textures
TEX = OUT / 'textures'
done = {}


def texture(name, size):
    """Copy one source texture, smaller, as WebP. Returns its new file name."""
    if name is None:
        return None
    key = Path(name).stem
    if key not in done:
        image = Image.open(DATA / 'textures' / name)
        image = image.convert('RGBA' if image.mode in ('RGBA', 'LA', 'P') else 'RGB')
        if max(image.size) > size:
            k = size / max(image.size)
            image = image.resize((max(1, round(image.width * k)), max(1, round(image.height * k))), Image.LANCZOS)
        image.save(TEX / f'{key}.webp', quality=82, alpha_quality=90, method=6)
        done[key] = f'{key}.webp'
    return done[key]


# ---------------------------------------------------------------- one person
# metres, standing on y = 0, facing -z like everything else in the game
def to_game(v):
    return v * np.array([-0.1, 0.1, -0.1])


def normals(positions, triangles):
    n = np.zeros_like(positions)
    a, b, c = (positions[triangles[:, i]] for i in range(3))
    face = np.cross(b - a, c - a)
    for i in range(3):
        np.add.at(n, triangles[:, i], face)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


class Writer:
    def __init__(self):
        self.blobs, self.arrays, self.at = [], [], 0

    def add(self, name, array):
        data = array.tobytes()
        pad = (-len(data)) % 4
        kind = {'float32': 'Float32Array', 'int16': 'Int16Array', 'int8': 'Int8Array', 'uint16': 'Uint16Array', 'uint32': 'Uint32Array', 'uint8': 'Uint8Array'}[array.dtype.name]
        self.arrays.append({'name': name, 'type': kind, 'offset': self.at, 'length': int(array.size)})
        self.blobs.append(data + b'\0' * pad)
        self.at += len(data) + pad

    def save(self, path, meta):
        head = json.dumps({'meta': meta, 'arrays': self.arrays}, separators=(',', ':')).encode()
        head += b' ' * ((-len(head)) % 4)
        path.write_bytes(gzip.compress(b'PPL1' + struct.pack('<I', len(head)) + head + b''.join(self.blobs), 9, mtime=0))


def part(writer, name, corners_by_face, positions, uvs, weights, expressions, material, parts):
    """One textured piece: split vertices at texture seams, pack it small."""
    index, order, triangles = {}, [], []
    for face in corners_by_face:
        ids = []
        for corner in face:
            if corner not in index:
                index[corner] = len(order)
                order.append(corner)
            ids.append(index[corner])
        for k in range(1, len(ids) - 1):
            triangles.append((ids[0], ids[k], ids[k + 1]))
    if not triangles:
        return
    verts = np.array([c[0] for c in order])
    uv = uvs[np.array([c[1] for c in order])]
    triangles = np.array(triangles)
    # Smooth normals follow the original vertices, so seams do not show.
    source = np.array([[index_[0] for index_ in face] for face in [[order[i] for i in t] for t in triangles]])
    smooth = normals(positions, source)[verts]
    pos = positions[verts]
    lo, hi = pos.min(0), pos.max(0)
    scale = np.maximum(hi - lo, 1e-6) / 65530
    writer.add(f'{name}.position', np.round((pos - lo) / scale - 32765).astype(np.int16))
    writer.add(f'{name}.normal', np.round(smooth * 127).astype(np.int8))
    writer.add(f'{name}.uv', np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16))
    w = weights[verts]
    top = np.argsort(-w, axis=1)[:, :4]
    best = np.take_along_axis(w, top, 1)
    best = best / np.maximum(best.sum(1, keepdims=True), 1e-9)
    bytes_ = np.floor(best * 255).astype(np.int32)
    bytes_[:, 0] += 255 - bytes_.sum(1)
    writer.add(f'{name}.bone', top.astype(np.uint8))
    writer.add(f'{name}.weight', bytes_.astype(np.uint8))
    moves = []
    for key, delta in expressions.items():
        d = delta[verts]
        which = np.nonzero(np.abs(d).max(1) > 1e-4)[0]  # only the points that move
        if len(which):
            writer.add(f'{name}.{key}.index', which.astype(np.uint16 if len(order) < 65536 else np.uint32))
            writer.add(f'{name}.{key}', np.round(d[which] / 2e-5).astype(np.int16))
            moves.append(key)
    writer.add(f'{name}.index', triangles.astype(np.uint16 if len(order) < 65536 else np.uint32).ravel())
    parts.append({'name': name, 'material': material, 'offset': lo.round(6).tolist(), 'scale': scale.tolist(), 'moves': moves})


def item(kind, ident):
    return next(i for i in CATALOG[kind] if i['id'] == ident)


def build(spec):
    body, expressions = shape(spec)
    body = relax_hands(body)
    joints = {name: body[verts].mean(0) for name, verts in base_meta['joints'].items()}

    wear = []  # (part name, catalogue entry, look)
    for slot, kind in (('outfit', 'outfits'), ('shoes', 'shoes'), ('hair', 'hair'), ('brows', 'eyebrows')):
        ident = spec.get(slot)
        if ident:
            wear.append((slot, item(kind, ident)))
    wear.append(('lashes', item('eyelashes', 'eyelashes01')))
    wear.append(('teeth', item('teeth', 'teeth_base')))

    fitted = []
    hidden = set()
    for slot, entry in wear:
        meta, a = read_pack(DATA / entry['file'])
        fitted.append((slot, entry, meta, a, fit(meta, a, body)))
        if slot in ('outfit', 'shoes'):
            hidden.update(a['deleteVerts'].tolist())
    eyes_meta, eyes_a = read_pack(DATA / CATALOG['eyeMesh'])

    everything = [body] + [f for *_, f in fitted]
    floor = min(to_game(f)[:, 1].min() for f in everything[1:] + [body[:13380]])
    lift = np.array([0.0, -floor, 0.0])
    place = lambda v: to_game(v) + lift
    moved = {k: to_game(d) for k, d in expressions.items()}

    writer, parts = Writer(), []
    skin = item('skins', spec['skin'])['material']
    faces = [[(int(v), int(u)) for v, u in zip(f, t)] for f, t in zip(BODY_FACES, BODY_UVS) if not all(int(v) in hidden for v in f)]
    part(writer, 'skin', faces, place(body), UVS, WEIGHTS, moved,
         {'map': texture(skin['diffuse'], 1024), 'roughness': 0.55, 'kind': 'skin'}, parts)

    looks = {
        'outfit': lambda m: {'map': texture(m.get('dye') if spec.get('outfitTint') else m['diffuse'], 768), 'normalMap': texture(m.get('normal'), 512), 'color': spec.get('outfitTint'), 'roughness': 0.82, 'alphaTest': 0.5 if m.get('alpha') == 'mask' else 0, 'doubleSided': m.get('doubleSided', False), 'kind': 'cloth'},
        'shoes': lambda m: {'map': texture(m['diffuse'], 256), 'normalMap': texture(m.get('normal'), 256), 'roughness': 0.35, 'kind': 'leather'},
        'hair': lambda m: {'map': texture(m.get('dye') if spec.get('hairTint') and m.get('dye') else m['diffuse'], 512), 'color': spec.get('hairTint'), 'roughness': 0.55, 'alphaTest': 0.35, 'doubleSided': True, 'kind': 'hair'},
        'brows': lambda m: {'map': texture(m['diffuse'], 256), 'color': spec.get('hairTint'), 'roughness': 0.7, 'alphaTest': 0.2, 'doubleSided': True, 'transparent': True, 'kind': 'hair'},
        'lashes': lambda m: {'map': texture(m['diffuse'], 256), 'roughness': 0.7, 'alphaTest': 0.2, 'doubleSided': True, 'transparent': True, 'kind': 'hair'},
        'teeth': lambda m: {'map': texture(m['diffuse'], 256), 'roughness': 0.25, 'alphaTest': 0.5, 'kind': 'teeth'},
    }
    for slot, entry, meta, a, points in fitted:
        refs = a['refs'].reshape(-1, 3)
        w = np.clip(a['weights'].reshape(-1, 3), 0, None)
        weights = (WEIGHTS[refs] * w[..., None]).sum(1)
        deltas = {k: to_game(fit(meta, a, body + d) - points) for k, d in expressions.items()}
        polys = polygons(a['faceSizes'], a['faceVerts'].tolist(), a['faceUVs'].tolist())
        part(writer, slot, polys, place(points), a['uvs'].reshape(-1, 2), weights, deltas, looks[slot](entry['material']), parts)

    # Eyes: rigid, they turn with the head.
    points = fit(eyes_meta, eyes_a, body)
    head_only = np.zeros((len(points), len(BONES)))
    head_only[:, [b[0] for b in BONES].index('head')] = 1
    eye = item('eyes', spec.get('eyes', 'brown'))['material']
    polys = polygons(eyes_a['faceSizes'], eyes_a['faceVerts'].tolist(), eyes_a['faceUVs'].tolist())
    part(writer, 'eyes', polys, place(points), eyes_a['uvs'].reshape(-1, 2), head_only, {},
         # (the cornea over them is mapped to a clear patch of the picture: cut it out)
         {'map': texture(eye['diffuse'], 256), 'roughness': 0.05, 'alphaTest': 0.5, 'kind': 'eye'}, parts)

    bones = []
    names = [b[0] for b in BONES]
    for name, parent, joint, _ in BONES:
        at = place(joints[joint][None])[0]
        bones.append({'name': name, 'parent': names.index(parent) if parent else -1, 'at': at.round(5).tolist()})
    head_points = place(body[np.argsort(-WEIGHTS[:13380, names.index('head')])[:2500]])
    everything_high = max(place(f)[:, 1].max() for f in [body[:13380]])
    meta = {
        'bones': bones, 'parts': parts, 'height': round(float(everything_high), 4),
        'eyes': place(points).mean(0).round(4).tolist(),
        'headTop': round(float(place(body[:13380])[:, 1].max()), 4),
        'headBox': [head_points.min(0).round(4).tolist(), head_points.max(0).round(4).tolist()],
    }
    writer.save(OUT / f"{spec['id']}.bin", meta)
    size = (OUT / f"{spec['id']}.bin").stat().st_size
    print(f"{spec['id']:<14} {size / 1e3:7.0f} KB  height {meta['height']:.2f} m  parts {len(parts)}")


AFRICAN, ASIAN, CAUCASIAN = {'african': 1.0}, {'asian': 1.0}, {'caucasian': 1.0}
# id, body, face and wardrobe for everyone at the party
PEOPLE = [
    # guests: even numbers are men, odd are women
    dict(id='guest0', gender=1, age=0.66, ethnic=CAUCASIAN, weight=0.6, height=0.55, skin='middleage_caucasian_male', eyes='blue',
         outfit='toigo_suit_with_jacket_and_bowtie', shoes='shoes01', hair='short02', brows='eyebrow001'),
    dict(id='guest1', gender=0, age=0.5, ethnic=AFRICAN, weight=0.45, skin='young_african_female', eyes='darkbrown',
         outfit='toigo_halter_dress_midi', shoes='shoes03', hair='rehmanpolanski_hair_bun_brown', brows='eyebrow005'),
    dict(id='guest2', gender=1, age=0.52, ethnic=ASIAN, height=0.45, skin='young_asian_male', eyes='blackbrown',
         outfit='male_elegantsuit01', shoes='shoes04', hair='short04', brows='eyebrow002'),
    dict(id='guest3', gender=0, age=0.48, ethnic=CAUCASIAN, weight=0.4, skin='young_caucasian_female', eyes='green',
         outfit='toigo_dress_with_tiered_skirt', shoes='shoes03', hair='long01', brows='eyebrow006'),
    dict(id='guest4', gender=1, age=0.62, ethnic=AFRICAN, muscle=0.6, height=0.55, skin='middleage_african_male', eyes='brown',
         outfit='toigo_male_double-breasted_suit', shoes='shoes01', hair='short01', brows='eyebrow003'),
    dict(id='guest5', gender=0, age=0.7, ethnic=ASIAN, weight=0.55, skin='middleage_asian_female', eyes='darkbrown',
         outfit='aethelraed_flapper_dress', shoes='shoes03', hair='toigo_curled_under_bob', brows='eyebrow007'),
    # staff
    dict(id='waiter', gender=1, age=0.55, ethnic={'caucasian': 0.6, 'asian': 0.4}, weight=0.45, skin='young_caucasian_male2', eyes='brownlight',
         outfit='toigo_suit_with_jacket_and_bowtie', shoes='shoes01', hair='short03', brows='eyebrow004'),
    dict(id='waitress', gender=0, age=0.62, ethnic=CAUCASIAN, weight=0.6, skin='middleage_caucasian_female', eyes='bluegreen',
         outfit='toigo_female_suit', shoes='shoes04', hair='bob02', brows='eyebrow008'),
    dict(id='guard', gender=1, age=0.62, ethnic={'african': 0.5, 'caucasian': 0.5}, muscle=0.95, weight=0.75, height=0.58, skin='middleage_african_male', eyes='brown',
         outfit='male_elegantsuit01', outfitTint='#27314f', shoes='shoes04', hair='short01', brows='eyebrow009'),
    dict(id='guardwoman', gender=0, age=0.58, ethnic=CAUCASIAN, muscle=0.85, weight=0.65, height=0.62, skin='young_caucasian_female2', eyes='grey',
         outfit='female_elegantsuit01', outfitTint='#27314f', shoes='shoes04', hair='ponytail01', brows='eyebrow010'),
    dict(id='officer0', gender=1, age=0.64, ethnic=CAUCASIAN, muscle=0.75, weight=0.8, height=0.52, skin='middleage_caucasian_male', eyes='brown',
         outfit='male_worksuit01', outfitTint='#7d8a3e', shoes='shoes04', hair='short02', hairTint='#6b4a2a', brows='eyebrow011'),
    dict(id='officer1', gender=0, age=0.55, ethnic=AFRICAN, muscle=0.7, skin='young_african_female', eyes='darkbrown',
         outfit='male_worksuit01', outfitTint='#7d8a3e', shoes='shoes04', hair='braid01', brows='eyebrow012'),
    # the four hosts
    dict(id='mansion', gender=0, age=0.93, ethnic=CAUCASIAN, weight=0.55, height=0.4, skin='old_caucasian_female', eyes='ice',
         outfit='toigo_bodice_dress_with_lace_ruffle_skirt', shoes='shoes03', hair='rehmanpolanski_hair_bun_brown', hairTint='#d9d6e4', brows='eyebrow005'),
    dict(id='museum', gender=1, age=0.9, ethnic=CAUCASIAN, weight=0.4, height=0.4, skin='old_caucasian_male', eyes='grey',
         outfit='male_casualsuit03', outfitTint='#8a7a4a', shoes='shoes04', hair='short04', hairTint='#b9b9c0', brows='eyebrow001'),
    dict(id='cruise', gender=1, age=0.86, ethnic=CAUCASIAN, weight=0.85, muscle=0.6, skin='old_caucasian_male', eyes='blue',
         outfit='toigo_male_double-breasted_suit', outfitTint='#31477a', shoes='shoes01', hair='short02', hairTint='#e8e8ec', brows='eyebrow001'),
    dict(id='casino', gender=1, age=0.68, ethnic={'caucasian': 0.7, 'african': 0.3}, weight=0.7, skin='middleage_caucasian_male', eyes='brown',
         outfit='toigo_suit_with_dinner_jacket', outfitTint='#8a2fb8', shoes='shoes01', hair='short03', hairTint='#17171c', brows='eyebrow002'),
]

TEX.mkdir(parents=True, exist_ok=True)
for spec in PEOPLE:
    if len(sys.argv) < 4 or spec['id'] in sys.argv[3:]:
        build(spec)
(OUT / 'LICENSE.txt').write_text(
    'The people in this folder were generated by scripts/people.py from MakeHuman\n'
    'assets (base mesh, body shapes, skins, eyes, eyebrows, eyelashes, teeth, hair\n'
    'and clothes), which their authors released under CC0 1.0 (public domain).\n'
    'Taken from the ara3d-data npm package, version 1.4.0 (CC0-1.0).\n'
    'https://www.makehumancommunity.org  https://creativecommons.org/publicdomain/zero/1.0/\n')
total = sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file())
print(f'total {total / 1e6:.1f} MB')
