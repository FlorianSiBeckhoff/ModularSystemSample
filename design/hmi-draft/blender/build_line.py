"""
Cup filling line, 3D model for the HMI draft.

Builds the whole line from code, so it can be changed and rebuilt at any time:
    blender --background --python build_line.py -- <output folder> [--cups N] [--render] [--samples N] [--res W H]

Writes into the output folder:
    cup-line.glb          the model for the HMI. It fits every number of cups (see below).
    cup-line-preview.glb  the model put together for N cups (--cups, default 2), for the draft page
    cup-line.blend        the Blender file for N cups, with plates, cups, floor, lights and camera
    cup-line.png          a Cycles render (only with --render)

Blender axes: X along the line (cups travel towards -X), -Y is the operator side, Z is up. Metres.
In the glTF file this becomes (x, z, -y), as usual.

One model for 1 to 12 cups in a row (CUPS_PER_ROW of the PLC). The HMI puts it together when it loads:
    - Parts that exist once per cup (magazine, suction cup, nozzle, load cell, heater ring, press pad,
      gripper, sensors) are made once, for a cup in the middle (y = 0), inside "with lane():".
      They carry the extra  lane = 1. The HMI copies them to every cup. A device of one cup has the extra
      cup = 1; its copies get cup = 2 .. N (HmiDevice.Cup in the PLC).
    - Everything else is drawn for 2 cups. Every point carries the attribute _SHIFT: -1 at the front,
      +1 at the rear, 0 in the middle (closer than BAND to the middle). For N cups the HMI moves each point
      by _SHIFT * EXTRA, with EXTRA = (N - 1) * 0.15 / 2 - 0.075 (never below 0). So a beam across the
      line gets longer, a part at the front or at the rear wall just moves. Round parts that do not lie
      along Y move as a whole, so they stay round. Hoses bend over a short distance.
    - The plate (template Plate, material Aluminium) is made again by the HMI, with one hole per cup.
"""
import bpy, bmesh, math, sys, os, time
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else os.path.join(os.path.dirname(__file__), '..', 'build'))
os.makedirs(OUT, exist_ok=True)
DO_RENDER = '--render' in ARGS
SAMPLES = int(ARGS[ARGS.index('--samples') + 1]) if '--samples' in ARGS else 128
RES = (int(ARGS[ARGS.index('--res') + 1]), int(ARGS[ARGS.index('--res') + 2])) if '--res' in ARGS else (1920, 1080)
CUPS = max(1, min(12, int(ARGS[ARGS.index('--cups') + 1]) if '--cups' in ARGS else 2))   # for the preview only

LOG = open(os.path.join(OUT, 'build.log'), 'w', buffering=1)
sys.stdout = sys.stderr = LOG
T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------------ Materials
MAT = {}
def mat(name, color, metal=0.0, rough=0.5, **k):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    def put(sock, v):
        if sock in p.inputs: p.inputs[sock].default_value = v
    put('Base Color', (*color, 1.0)); put('Metallic', metal); put('Roughness', rough)
    if 'transmission' in k: put('Transmission Weight', k['transmission'])
    if 'ior' in k: put('IOR', k['ior'])
    if 'coat' in k: put('Coat Weight', k['coat']); put('Coat Roughness', 0.05)
    if 'emit' in k: put('Emission Color', (*k['emit'], 1.0)); put('Emission Strength', k.get('emit_strength', 1.0))
    if 'sss' in k: put('Subsurface Weight', k['sss']); put('Subsurface Radius', (0.004, 0.004, 0.003))
    m.diffuse_color = (*color, 1.0)
    MAT[name] = m
    return m

def srgb(h):  # '#rrggbb' -> linear
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

mat('Stainless',        srgb('#c9ccd0'), 1.0, 0.30)
mat('StainlessPolished',srgb('#dfe2e5'), 1.0, 0.13)
mat('Aluminium',        srgb('#c3c7cc'), 1.0, 0.40)
mat('AluDark',          srgb('#2a2c30'), 0.7, 0.42)
mat('CastGrey',         srgb('#8d9298'), 0.4, 0.55)
mat('Chrome',           srgb('#eef0f2'), 1.0, 0.06)
mat('BlackPlastic',     srgb('#1a1b1d'), 0.0, 0.42)
mat('ServoBlack',       srgb('#141517'), 0.0, 0.32, coat=0.4)
mat('WhitePOM',         srgb('#ecebe6'), 0.0, 0.38)
mat('Ceramic',          srgb('#d9cfb8'), 0.0, 0.70)
mat('Rubber',           srgb('#151515'), 0.0, 0.85)
mat('Belt',             srgb('#2c2f33'), 0.0, 0.78)
mat('MotorGrey',        srgb('#5b6570'), 0.3, 0.48)
mat('Polycarbonate',    srgb('#f2f6f8'), 0.0, 0.03, transmission=1.0, ior=1.58)
mat('HoseClear',        srgb('#e8f0ee'), 0.0, 0.12, transmission=0.85, ior=1.45)
mat('HoseBlue',         srgb('#2d64c8'), 0.0, 0.32)
mat('CableGrey',        srgb('#4a4d52'), 0.0, 0.55)
mat('Brass',            srgb('#c9a464'), 1.0, 0.28)
mat('Copper',           srgb('#c27a52'), 1.0, 0.30)
mat('CupPP',            srgb('#f3f1ea'), 0.0, 0.32, sss=0.15)
mat('Yoghurt',          srgb('#efe6d2'), 0.0, 0.42, sss=0.3)
mat('Fruit',            srgb('#8e1030'), 0.0, 0.22, coat=0.6)
mat('Foil',             srgb('#d6d9dd'), 1.0, 0.20)
mat('LidPS',            srgb('#f4f4f2'), 0.0, 0.25)
mat('LampRed',          srgb('#c81e1e'), 0.0, 0.18, transmission=0.4)
mat('LampYellow',       srgb('#e8a50c'), 0.0, 0.18, transmission=0.4)
mat('LampGreen',        srgb('#1f9e4a'), 0.0, 0.18, transmission=0.4)
mat('LampWhite',        srgb('#e8e8e8'), 0.0, 0.30)
mat('EstopRed',         srgb('#c4151c'), 0.0, 0.28, coat=0.5)
mat('SafetyYellow',     srgb('#f2c200'), 0.0, 0.40)
mat('SensorLens',       srgb('#ff6a2a'), 0.0, 0.10, emit=srgb('#ff3b00'), emit_strength=2.0)
mat('GaugeFace',        srgb('#f4f4f4'), 0.0, 0.30)
mat('Floor',            srgb('#4a4e54'), 0.0, 0.36)
mat('FloorLine',        srgb('#e8b90c'), 0.0, 0.55)

# ------------------------------------------------------------------ Groups (devices, moving parts, templates)
# Every object goes into the group that is open while it is made. At the end every group becomes one
# empty with its properties, and its meshes are joined per material.
GROUPS = {}            # key -> {'objs':[], 'props':{}, 'parent':key|None, 'render':bool}
STACK = ['Static']
GROUPS['Static'] = {'objs': [], 'props': {'part': 'frame'}, 'parent': None, 'render': False}

class group:
    def __init__(self, key, props=None, render=False):
        self.key = key
        if key not in GROUPS:
            GROUPS[key] = {'objs': [], 'props': props or {}, 'parent': None if STACK[-1] == 'Static' else STACK[-1],
                           'render': render or GROUPS[STACK[-1]]['render']}
    def __enter__(self): STACK.append(self.key); return self
    def __exit__(self, *a): STACK.pop()

def device(key, name, module, kind, cup=0):
    """cup = 0: one device for the whole row. cup = 1: the device of one cup, made inside "with lane():".
    The HMI copies it for the cups 2 .. N (PLC: HmiDevice.Cup)."""
    if cup: key = f'{key}.{cup}'
    props = {'device': key, 'name': name, 'module': module, 'kind': kind, 'cup': cup}
    if cup: props['lane'] = 1
    return group('Dev:' + key, props)

# Parts made inside "with lane():" exist once per cup: the HMI copies them to every cup.
# Parts made inside "with fixed():" never move (the plate, which the HMI makes again).
# Both stand at y = 0 here; nothing else may be in the middle of a lane.
LANE, FIXED = [False], [False]
LANE_PARTS, FIXED_PARTS, ROUND_PARTS = set(), set(), set()
class lane:
    def __enter__(self): LANE.append(True); return self
    def __exit__(self, *a): LANE.pop()
class fixed:
    def __enter__(self): FIXED.append(True); return self
    def __exit__(self, *a): FIXED.pop()

def moving(stroke, key=None):
    """Parts that move with the device. stroke = offset in Blender metres at 100 %."""
    k = (key or STACK[-1]) + '#mov'
    s = Vector(stroke)
    return group(k, {'moving': 1, 'stroke': f'{s.x:.4f},{s.z:.4f},{-s.y:.4f}'})   # stored in glTF axes

def module(key):
    return group('Mod:' + key, {'module': key, 'part': 'frame'})

# ------------------------------------------------------------------ Primitives
COL = scene.collection
def link(ob):
    COL.objects.link(ob)
    GROUPS[STACK[-1]]['objs'].append(ob)
    if LANE[-1]: LANE_PARTS.add(ob.as_pointer())
    if FIXED[-1]: FIXED_PARTS.add(ob.as_pointer())
    return ob

def round_part(ob, axis):
    """Round parts that do not lie along Y move as a whole when the machine gets deeper."""
    if axis != 'y': ROUND_PARTS.add(ob.as_pointer())
    return ob

def mk(bm, m, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, seg=3):
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('o', me)
    ob.location = loc; ob.rotation_euler = rot
    me.materials.append(MAT[m])
    if bevel > 0:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(40)
    return link(ob)

def box(size, loc, m, bevel=None, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel is None: bevel = min(0.003, 0.18 * min(size))
    return mk(bm, m, loc, rot, bevel)

def span(p0, p1, m, bevel=None):
    """Box between two corners."""
    c = [(a + b) / 2 for a, b in zip(p0, p1)]
    s = [abs(a - b) for a, b in zip(p0, p1)]
    return box(s, c, m, bevel)

AX = {'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0), 'z': (0, 0, 0)}
def cyl(r, h, loc, m, axis='z', r2=None, seg=40, bevel=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r,
                          radius2=r if r2 is None else r2, depth=h)
    if bevel is None: bevel = min(0.0015, 0.12 * min(r, h))
    return round_part(mk(bm, m, loc, AX[axis], bevel, 2), axis)

def cyl_between(p0, p1, r, m, seg=24):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    ob = mk(bm, m, (p0 + p1) / 2)
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = d.to_track_quat('Z', 'Y')
    return ob

def lathe(profile, loc, m, seg=48, axis='z'):
    """profile: (radius, height) points, spun around the axis."""
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    es = [bm.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=2 * math.pi, steps=seg, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return round_part(mk(bm, m, loc, AX[axis]), axis)

def ring(r_in, r_out, h, loc, m, axis='z', seg=48):
    return lathe([(r_in, -h / 2), (r_out, -h / 2), (r_out, h / 2), (r_in, h / 2), (r_in, -h / 2)], loc, m, seg, axis)

def prism_xz(points, y0, y1, m, bevel=0.002):
    """Closed outline in the X-Z plane, extruded from y0 to y1."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in points]
    b = [bm.verts.new((x, y1, z)) for x, z in points]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    n = len(points)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mk(bm, m, bevel=bevel, seg=2)

def hose(points, r, m='HoseBlue'):
    points = [Vector(p) for p in points]
    cu = bpy.data.curves.new('hose', 'CURVE')
    cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 3; cu.use_fill_caps = True; cu.resolution_u = 10
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    cu.materials.append(MAT[m])
    return link(bpy.data.objects.new('hose', cu))

# ------------------------------------------------------------------ Line geometry (same numbers as LineConfig)
P = 0.2                  # plate pitch
XE = 1.75                # x of the sprocket centres
TOP = 0.95               # top of the plates
RAD = 0.5 / math.pi      # radius of the plate path around a sprocket
LANE_PITCH = 0.15       # from one cup to the next in a row
LANES = (0.0,)          # the parts of one cup are made in the middle, see "with lane():"
BAND = 0.055            # points nearer to the middle than this do not move (_SHIFT = 0)
HOSE_RAMP = 0.05        # hoses: _SHIFT goes from 0 to 1 over this distance, so they bend instead of tearing
def cup_y(n):           # y of cup 1 .. n in a machine for n cups; cup 1 at the operator side
    return [-(n - 1) * LANE_PITCH / 2 + i * LANE_PITCH for i in range(n)]
def extra(n):           # so much deeper on each side than the machine for 2 cups
    return max(0.0, (n - 1) * LANE_PITCH / 2 - 0.075)
def px(k): return XE - k * P
CB, CT = -0.045, 0.055   # bottom and rim of a cup, seen from the plate top
def cr(z): return 0.034 + 0.12 * (z - CB)
WALL_Y = 0.36            # rear wall
FRONT_Y = -0.44          # guard front
X_LEFT = -2.62           # guard end over the conveyor
X_RIGHT = 1.95

# ------------------------------------------------------------------ Shared parts
def cup_profile():
    t = 0.0011
    return [(0.0, CB), (0.0300, CB), (0.0334, CB + 0.003), (cr(CT - 0.006), CT - 0.006), (0.0472, CT - 0.0042),
            (0.0497, CT - 0.0016), (0.0497, CT + 0.0006), (0.0478, CT + 0.0021), (cr(CT) - t, CT),
            (cr(CB + 0.004) - t, CB + 0.004), (0.0290, CB + 0.0013), (0.0, CB + 0.0013)]

def lid_profile():
    return [(0.0, CT + 0.0150), (0.036, CT + 0.0132), (0.046, CT + 0.0072), (0.0515, CT + 0.0030),
            (0.0526, CT - 0.0040), (0.0512, CT - 0.0040), (0.0500, CT + 0.0012), (0.0440, CT + 0.0055),
            (0.0345, CT + 0.0116), (0.0, CT + 0.0134)]

def pneumatic(front, axis, sign, length, bore, rod_out, stroke, tool=None, port_hose=None):
    """ISO profile cylinder. front = centre of the rod end cap. The body goes back from there.
    rod_out = visible rod when retracted. tool(tip) builds what is fixed to the rod (moves with it)."""
    i = 'xyz'.index(axis)
    d = Vector((0, 0, 0)); d[i] = sign
    f = Vector(front)
    w = bore * 2.5
    dims = [w, w, w]; dims[i] = length
    body_c = f - d * (length / 2 + 0.012)
    box(dims, body_c, 'Aluminium', 0.003)
    cap = [w * 1.06, w * 1.06, w * 1.06]; cap[i] = 0.012
    box(cap, f - d * 0.006, 'AluDark', 0.002)
    box(cap, f - d * (length + 0.018), 'AluDark', 0.002)
    for k in (-1, 1):  # tie rods look
        pass
    # ports with fittings
    up = Vector((0, 0, 1)) if axis != 'z' else Vector((0, -1, 0))
    for s in (0.02, length - 0.005):
        pp = f - d * (0.012 + s) + up * (w / 2)
        cyl(0.0045, 0.012, pp + up * 0.004, 'Brass', 'z' if axis != 'z' else 'y', seg=16)
        cyl(0.0055, 0.012, pp + up * 0.014, 'BlackPlastic', 'z' if axis != 'z' else 'y', seg=16)
    if port_hose:
        pp = f - d * (0.012 + 0.02) + up * (w / 2 + 0.02)
        hose([pp] + [Vector(p) for p in port_hose], 0.003)
    with moving(d * stroke):
        rr = bore * 0.42
        tip = f + d * rod_out
        cyl_between(f - d * 0.05, tip, rr, 'Chrome', 24)
        cyl_between(tip - d * 0.004, tip + d * 0.006, rr * 1.7, 'Stainless', 6)   # rod nut
        if tool: tool(tip + d * 0.006)

def servo(front, axis, sign, size=0.085, length=0.19, cable_to=None):
    """Servo motor; front = centre of the flange face."""
    i = 'xyz'.index(axis)
    d = Vector((0, 0, 0)); d[i] = sign
    f = Vector(front)
    def dims(a, l):
        v = [a, a, a]; v[i] = l; return v
    box(dims(size * 1.08, 0.016), f - d * 0.008, 'AluDark', 0.002)
    box(dims(size, length), f - d * (0.016 + length / 2), 'ServoBlack', 0.006)
    box(dims(size * 0.9, 0.02), f - d * (0.026 + length), 'ServoBlack', 0.004)
    up = Vector((0, 0, 1)) if axis != 'z' else Vector((0, 1, 0))
    conn = f - d * (0.016 + length * 0.75) + up * (size / 2 + 0.014)
    box([0.03, 0.03, 0.03], conn, 'BlackPlastic', 0.004)
    cyl(0.009, 0.03, conn + up * 0.025, 'CableGrey', 'z' if axis != 'z' else 'y', seg=16)
    if cable_to:
        hose([conn + up * 0.04, conn + up * 0.09] + [Vector(p) for p in cable_to], 0.0055, 'CableGrey')

def magazine_rods(x, z0, z1, r_ring):
    with lane():
        for y in LANES:
            for a in range(4):
                ang = math.radians(45 + 90 * a)
                cyl(0.004, z1 - z0, (x + r_ring * math.cos(ang), y + r_ring * math.sin(ang), (z0 + z1) / 2), 'Chrome', seg=12)
            ring(r_ring - 0.006, r_ring + 0.012, 0.012, (x, y, z1), 'Stainless')
            ring(r_ring - 0.006, r_ring + 0.012, 0.012, (x, y, z0 + 0.03), 'Stainless')
        # the bars that carry the magazines, on both sides of each cup (two cups share the bar between them)
        for y in LANES:
            for b in (y - LANE_PITCH / 2, y + LANE_PITCH / 2):
                span((x - 0.14, b - 0.015, 1.035), (x + 0.14, b + 0.015, 1.047), 'Stainless', 0.002)

def stack_low(code, label, x, z):
    """Sensor 'stack low' at the side of each magazine (one device per cup)."""
    with lane():
        for k, y in enumerate(LANES, 1):
            with device(f'{code}.StackLow', label, code, 'Sensor', k):
                sx = x + 0.085
                span((sx - 0.012, y - 0.012, z - 0.02), (sx + 0.012, y + 0.012, z + 0.02), 'BlackPlastic', 0.003)
                cyl(0.0035, 0.004, (sx - 0.013, y, z), 'SensorLens', 'x', seg=12)
                span((sx + 0.012, y - 0.004, z - 0.004), (sx + 0.045, y + 0.004, z + 0.004), 'Stainless', 0.001)

def check_bar(code, name, x, z, label):
    """A bar across the plates with one sensor above each cup (cup in the plate, lid on the cup)."""
    with module(code):
        span((x - 0.012, -0.2, z + 0.03), (x + 0.012, WALL_Y - 0.008, z + 0.05), 'Stainless', 0.002)
        span((x - 0.03, WALL_Y - 0.02, z + 0.0), (x + 0.03, WALL_Y - 0.008, z + 0.08), 'Stainless', 0.002)
    with lane():
        for k, y in enumerate(LANES, 1):
            with device(f'{code}.{name}', label, code, 'Sensor', k):
                span((x - 0.011, y - 0.011, z - 0.012), (x + 0.011, y + 0.011, z + 0.03), 'BlackPlastic', 0.003)
                cyl(0.004, 0.003, (x, y, z - 0.0135), 'SensorLens', seg=12)

def wall_arm(x, z, y_front, w=0.06, h=0.05):
    span((x - w / 2, y_front, z - h / 2), (x + w / 2, WALL_Y - 0.008, z + h / 2), 'Stainless', 0.004)
    span((x - w * 1.2, WALL_Y - 0.02, z - h * 1.4), (x + w * 1.2, WALL_Y - 0.008, z + h * 1.4), 'Stainless', 0.002)
    for dx in (-w * 0.8, w * 0.8):
        for dz in (-h * 1.0, h * 1.0):
            cyl(0.006, 0.006, (x + dx, WALL_Y - 0.023, z + dz), 'Chrome', 'y', seg=6)

def duct_hose(p0, x_duct):
    """Blue pneumatic hose from a port up into the cable duct on the rear wall."""
    return [(p0[0], 0.22, 1.86), (x_duct, WALL_Y - 0.06, 1.93)]

# ================================================================== MACHINE FRAME
log('frame')
with group('Static'):
    # cabinet
    span((-1.94, -0.36, 0.10), (1.94, 0.36, 0.56), 'Stainless', 0.006)
    span((-1.90, -0.33, 0.07), (1.90, 0.33, 0.10), 'AluDark', 0.002)
    for i, x in enumerate((-1.455, -0.485, 0.485, 1.455)):
        span((x - 0.465, -0.372, 0.135), (x + 0.465, -0.360, 0.535), 'Stainless', 0.004)
        hx = x + (0.39 if i % 2 == 0 else -0.39)
        span((hx - 0.009, -0.405, 0.30), (hx + 0.009, -0.392, 0.43), 'Chrome', 0.004)
        for hz in (0.315, 0.415):
            cyl(0.005, 0.022, (hx, -0.383, hz), 'Chrome', 'y', seg=12)
        cyl(0.007, 0.004, (x, -0.374, 0.50), 'BlackPlastic', 'y', seg=24)   # lock
    for x in (-1.85, 0.0, 1.85):
        for y in (-0.30, 0.30):
            cyl(0.04, 0.014, (x, y, 0.007), 'Rubber', seg=32)
            cyl(0.026, 0.008, (x, y, 0.018), 'Stainless', seg=32)
            cyl(0.011, 0.055, (x, y, 0.048), 'Chrome', seg=16)
            cyl(0.019, 0.012, (x, y, 0.064), 'Stainless', seg=6)
    # deck
    span((-1.97, -0.39, 0.56), (1.97, 0.39, 0.58), 'Stainless', 0.004)
    # indexer housing: stadium-shaped side walls
    pts = []
    zc, rr = 0.765, 0.18
    for a in range(0, 181, 10):
        t = math.radians(-90 + a)
        pts.append((XE + rr * math.cos(t), zc + rr * math.sin(t)))
    for a in range(0, 181, 10):
        t = math.radians(90 + a)
        pts.append((-XE + rr * math.cos(t), zc + rr * math.sin(t)))
    for y0, y1 in ((-0.228, -0.212), (0.212, 0.228)):
        prism_xz(pts, y0, y1, 'Stainless')
    span((-1.74, -0.21, 0.585), (1.74, 0.21, 0.595), 'Stainless', 0.002)
    for y in (-0.17, 0.17):
        span((-1.72, y - 0.012, 0.922), (1.72, y + 0.012, 0.931), 'WhitePOM', 0.001)
        for x in (-1.2, -0.4, 0.4, 1.2):
            span((x - 0.01, y - 0.01, 0.60), (x + 0.01, y + 0.01, 0.922), 'Stainless', 0.002)
    for x in (-XE, XE):
        cyl(0.026, 0.52, (x, 0, TOP - RAD - 0.01), 'Chrome', 'y')
        for y in (-0.24, 0.24):
            cyl(0.055, 0.024, (x, y, TOP - RAD - 0.01), 'CastGrey', 'y')
            cyl(0.03, 0.03, (x, y * 1.04, TOP - RAD - 0.01), 'CastGrey', 'y')
    # rear wall, rails and cable duct
    span((-1.95, WALL_Y, 0.58), (1.95, WALL_Y + 0.015, 1.97), 'Stainless', 0.003)
    for z in (1.18, 1.72):
        span((-1.93, WALL_Y - 0.03, z - 0.015), (1.93, WALL_Y, z + 0.015), 'Aluminium', 0.003)
    span((-1.93, WALL_Y - 0.08, 1.905), (1.93, WALL_Y - 0.005, 1.965), 'CastGrey', 0.003)
    span((-1.93, WALL_Y - 0.085, 1.962), (1.93, WALL_Y, 1.970), 'BlackPlastic', 0.002)
    # valve terminal on the rear wall
    span((0.05, WALL_Y - 0.06, 1.77), (0.55, WALL_Y - 0.005, 1.84), 'Aluminium', 0.004)
    for i in range(8):
        x = 0.08 + i * 0.06
        span((x, WALL_Y - 0.075, 1.775), (x + 0.045, WALL_Y - 0.06, 1.835), 'BlackPlastic', 0.003)
        cyl(0.004, 0.004, (x + 0.0225, WALL_Y - 0.077, 1.82), 'LampGreen', 'y', seg=12)
    # second wall for the discharge, over the conveyor
    span((-2.62, WALL_Y, 0.95), (-1.95, WALL_Y + 0.015, 1.97), 'Stainless', 0.003)
    span((-2.62, WALL_Y - 0.08, 1.905), (-1.95, WALL_Y - 0.005, 1.965), 'CastGrey', 0.003)

# ------------------------------------------------------------------ guard (not clickable)
log('guard')
with group('Guard', {'part': 'guard'}):
    POST = 0.045
    for x in (X_LEFT, -1.95, -0.98, 0.0, 0.98, X_RIGHT):
        z0 = 0.0 if x == X_LEFT else 0.58
        span((x - POST / 2, FRONT_Y - POST / 2, z0), (x + POST / 2, FRONT_Y + POST / 2, 2.05), 'Aluminium', 0.004)
    for x in (X_LEFT, X_RIGHT):
        z0 = 0.0 if x == X_LEFT else 0.58
        span((x - POST / 2, WALL_Y + 0.02, z0), (x + POST / 2, WALL_Y + 0.065, 2.05), 'Aluminium', 0.004)
    for x in (X_LEFT,):
        for y in (FRONT_Y, WALL_Y + 0.04):
            span((x - 0.06, y - 0.06, 0), (x + 0.06, y + 0.06, 0.008), 'Stainless', 0.002)
    for y in (FRONT_Y, WALL_Y + 0.04):
        span((X_LEFT, y - POST / 2, 2.05 - POST), (X_RIGHT, y + POST / 2, 2.05), 'Aluminium', 0.004)
    span((X_LEFT, FRONT_Y - POST / 2, 0.95), (X_RIGHT, FRONT_Y + POST / 2, 0.95 + POST), 'Aluminium', 0.004)
    for x in (X_LEFT, X_RIGHT):
        span((x - POST / 2, FRONT_Y, 2.05 - POST), (x + POST / 2, WALL_Y + 0.04, 2.05), 'Aluminium', 0.004)
        span((x - POST / 2, FRONT_Y, 0.95), (x + POST / 2, WALL_Y + 0.04, 0.95 + POST), 'Aluminium', 0.004)
    # doors: frame + pane + handle + hinges
    bays = [(X_LEFT, -1.95), (-1.95, -0.98), (-0.98, 0.0), (0.0, 0.98), (0.98, X_RIGHT)]
    for n, (x0, x1) in enumerate(bays):
        a, b = x0 + POST / 2 + 0.004, x1 - POST / 2 - 0.004
        z0, z1 = 0.95 + POST + 0.004, 2.05 - POST - 0.004
        y = FRONT_Y - 0.004
        F = 0.03
        span((a, y - 0.014, z0), (b, y + 0.014, z0 + F), 'Aluminium', 0.003)
        span((a, y - 0.014, z1 - F), (b, y + 0.014, z1), 'Aluminium', 0.003)
        span((a, y - 0.014, z0), (a + F, y + 0.014, z1), 'Aluminium', 0.003)
        span((b - F, y - 0.014, z0), (b, y + 0.014, z1), 'Aluminium', 0.003)
        span((a + F - 0.004, y - 0.003, z0 + F - 0.004), (b - F + 0.004, y + 0.003, z1 - F + 0.004), 'Polycarbonate', 0.001)
        hx = b - 0.07 if n % 2 else a + 0.07
        for hz in (1.40, 1.56):
            cyl(0.008, 0.04, (hx, y - 0.034, hz), 'BlackPlastic', 'y', seg=16)
        span((hx - 0.012, y - 0.062, 1.38), (hx + 0.012, y - 0.046, 1.58), 'BlackPlastic', 0.006)
        hinge_x = a + 0.006 if n % 2 else b - 0.006
        for hz in (z0 + 0.12, z1 - 0.12):
            span((hinge_x - 0.012, y - 0.03, hz - 0.035), (hinge_x + 0.012, y - 0.012, hz + 0.035), 'AluDark', 0.003)
    # sides and roof
    for x in (X_LEFT, X_RIGHT):
        span((x - 0.003, FRONT_Y + 0.03, 0.95 + POST), (x + 0.003, WALL_Y + 0.01, 2.05 - POST), 'Polycarbonate', 0.001)
    span((X_LEFT + 0.03, FRONT_Y + 0.02, 2.05 - 0.006), (X_RIGHT - 0.03, WALL_Y + 0.03, 2.05), 'Polycarbonate', 0.001)

# ================================================================== MACHINE DEVICES
log('machine devices')
with device('Machine.RedLamp', 'Red lamp', 'Machine', 'Output'):
    cyl(0.034, 0.058, (1.86, FRONT_Y + 0.08, 2.05 + 0.208 + 0.029 + 0.124), 'LampRed', seg=40)
with group('Static'):
    sx, sy, sz = 1.86, FRONT_Y + 0.08, 2.05
    cyl(0.032, 0.03, (sx, sy, sz + 0.015), 'BlackPlastic')
    cyl(0.011, 0.17, (sx, sy, sz + 0.115), 'Aluminium', seg=24)
    cyl(0.035, 0.008, (sx, sy, sz + 0.2 + 0.004), 'LampWhite')
    for k in range(3):
        cyl(0.035, 0.004, (sx, sy, sz + 0.208 + 0.058 + k * 0.062), 'LampWhite')
    cyl(0.034, 0.025, (sx, sy, sz + 0.208 + 3 * 0.062 + 0.012), 'LampWhite')
with device('Machine.YellowLamp', 'Yellow lamp', 'Machine', 'Output'):
    cyl(0.034, 0.058, (1.86, FRONT_Y + 0.08, 2.05 + 0.208 + 0.029 + 0.062), 'LampYellow', seg=40)
with device('Machine.GreenLamp', 'Green lamp', 'Machine', 'Output'):
    cyl(0.034, 0.058, (1.86, FRONT_Y + 0.08, 2.05 + 0.208 + 0.029), 'LampGreen', seg=40)

with device('Machine.EmergencyStop', 'Emergency stop', 'Machine', 'Sensor'):
    ex, ey, ez = 1.70, -0.40, 0.46
    span((ex - 0.04, ey - 0.02, ez - 0.04), (ex + 0.04, -0.372, ez + 0.04), 'SafetyYellow', 0.006)
    cyl(0.03, 0.006, (ex, ey - 0.023, ez), 'SafetyYellow', 'y')
    cyl(0.016, 0.014, (ex, ey - 0.032, ez), 'EstopRed', 'y')
    lathe([(0, -0.012), (0.024, -0.012), (0.026, -0.006), (0.024, 0.0), (0.0, 0.002)], (ex, ey - 0.045, ez), 'EstopRed', 48, 'y')
    cyl(0.016, 0.03, (ex, -0.36, ez - 0.06), 'CableGrey', 'z', seg=12)

with device('Machine.GuardDoors', 'Guard doors', 'Machine', 'Sensor'):
    gx, gz = 0.0, 1.47
    span((gx + 0.026, FRONT_Y - 0.05, gz - 0.05), (gx + 0.056, FRONT_Y - 0.02, gz + 0.05), 'SafetyYellow', 0.004)
    span((gx + 0.03, FRONT_Y - 0.054, gz - 0.035), (gx + 0.052, FRONT_Y - 0.049, gz + 0.02), 'BlackPlastic', 0.002)
    cyl(0.004, 0.004, (gx + 0.041, FRONT_Y - 0.055, gz + 0.035), 'LampGreen', 'y', seg=12)
    span((gx - 0.06, FRONT_Y - 0.045, gz - 0.012), (gx + 0.026, FRONT_Y - 0.03, gz + 0.012), 'Stainless', 0.002)
    hose([(gx + 0.041, FRONT_Y - 0.035, gz + 0.05), (gx + 0.041, FRONT_Y - 0.03, gz + 0.2), (gx + 0.03, FRONT_Y, 2.0)], 0.004, 'CableGrey')

with device('Machine.AirPressure', 'Air pressure', 'Machine', 'Sensor'):
    ax_, ay, az = 1.975, -0.12, 0.36
    span((1.94, ay - 0.08, az - 0.1), (1.95, ay + 0.17, az + 0.12), 'Stainless', 0.002)
    span((ax_ - 0.025, ay - 0.03, az - 0.01), (ax_ + 0.025, ay + 0.03, az + 0.06), 'AluDark', 0.005)
    cyl(0.021, 0.07, (ax_, ay, az - 0.045), 'HoseClear', seg=32)
    cyl(0.023, 0.016, (ax_, ay, az - 0.088), 'AluDark', seg=32)
    cyl(0.024, 0.012, (ax_ + 0.031, ay, az + 0.03), 'AluDark', 'x', seg=40)
    cyl(0.02, 0.004, (ax_ + 0.038, ay, az + 0.03), 'GaugeFace', 'x', seg=40)
    span((ax_ - 0.012, ay + 0.03, az + 0.01), (ax_ + 0.012, ay + 0.11, az + 0.05), 'Aluminium', 0.004)
    span((ax_ + 0.012, ay + 0.06, az + 0.035), (ax_ + 0.02, ay + 0.1, az + 0.045), 'EstopRed', 0.002)
    hose([(ax_, ay - 0.03, az + 0.04), (ax_, ay - 0.1, az + 0.06), (1.95, -0.2, 0.1)], 0.005)

# ================================================================== INDEXER
log('indexer')
with device('Indexer.PlateChain', 'Plate chain', 'Indexer', 'Axis'):
    zc = TOP - RAD - 0.01
    span((XE - 0.075, -0.33, zc - 0.075), (XE + 0.075, -0.25, zc + 0.075), 'CastGrey', 0.008)
    cyl(0.04, 0.02, (XE, -0.34, zc), 'CastGrey', 'y')
    servo((XE, -0.35, zc), 'y', 1, 0.10, 0.22, cable_to=[(XE + 0.15, -0.30, 0.3), (XE + 0.15, -0.2, 0.1)])

# ================================================================== CUP INFEED
log('cup infeed')
x0 = px(1)
with module('CupInfeed'):
    for ax in (x0 - 0.125, x0 + 0.125):
        wall_arm(ax, 1.041, -0.17, 0.03, 0.012)
    magazine_rods(x0, 1.03, 1.58, 0.058)
    with lane():
        for y in LANES:          # stacks of cups waiting, nested
            for k in range(28):
                lathe(cup_profile(), (x0, y, 1.10 - CB + k * 0.014), 'CupPP', 36)
stack_low('CupInfeed', 'Cup stack low', x0, 1.16)
def separator_blade(x0, half):
    """Blade with one finger per magazine, pushed in from the operator side."""
    def blade(tip):
        span((x0 + half - 0.02, tip.y, 1.028), (x0 + half, 0.135, 1.034), 'WhitePOM', 0.001)   # across all cups
        with lane():
            for y in LANES:
                span((x0 - half, y - 0.125, 1.028), (x0 + half - 0.02, y - 0.055, 1.034), 'WhitePOM', 0.001)
    return blade
with device('CupInfeed.Separator', 'Cup separator', 'CupInfeed', 'Cylinder'):
    pneumatic((x0, -0.215, 1.031), 'y', 1, 0.09, 0.012, 0.012, 0.025, separator_blade(x0, 0.09),
              port_hose=[(x0 + 0.05, -0.2, 1.2), (x0 + 0.1, 0.1, 1.86), (1.3, WALL_Y - 0.05, 1.93)])
with device('CupInfeed.Lifter', 'Cup lifter', 'CupInfeed', 'Cylinder'):
    span((x0 - 0.05, -0.04, 0.60), (x0 + 0.05, 0.04, 0.62), 'Stainless', 0.002)
    def suction(tip):
        span((x0 - 0.015, -0.11, tip.z), (x0 + 0.015, 0.11, tip.z + 0.015), 'Stainless', 0.002)
        with lane():
            for k, y in enumerate(LANES, 1):
                cyl(0.006, 0.05, (x0, y, tip.z + 0.04), 'Stainless', seg=16)
                lathe([(0.0, 0), (0.012, 0), (0.016, 0.006), (0.012, 0.010), (0.018, 0.016), (0.0, 0.016)], (x0, y, tip.z + 0.065), 'Rubber', 32)
                with device('CupInfeed.VacuumReached', 'Vacuum reached', 'CupInfeed', 'Sensor', k):
                    span((x0 + 0.016, y - 0.012, tip.z - 0.005), (x0 + 0.04, y + 0.012, tip.z + 0.025), 'BlackPlastic', 0.003)
                    cyl(0.003, 0.003, (x0 + 0.041, y, tip.z + 0.018), 'LampGreen', 'x', seg=12)
    pneumatic((x0, 0, 0.74), 'z', 1, 0.11, 0.014, 0.072, 0.20, suction)
check_bar('CupInfeed', 'CupInPlate', px(2), 1.06, 'Cup in the plate')
with device('CupInfeed.Vacuum', 'Vacuum', 'CupInfeed', 'Output'):
    vx, vy, vz = x0 + 0.08, -0.245, 0.80
    span((vx - 0.04, vy - 0.012, vz - 0.015), (vx + 0.04, vy + 0.012, vz + 0.015), 'Aluminium', 0.003)
    cyl(0.012, 0.045, (vx + 0.062, vy, vz), 'BlackPlastic', 'x', seg=24)
    span((vx - 0.02, vy - 0.022, vz + 0.015), (vx + 0.01, vy - 0.002, vz + 0.04), 'BlackPlastic', 0.003)
    cyl(0.003, 0.003, (vx - 0.005, vy - 0.023, vz + 0.033), 'LampGreen', 'y', seg=12)
    hose([(vx - 0.04, vy, vz), (vx - 0.12, vy - 0.02, vz - 0.05), (vx - 0.2, vy + 0.01, 0.62)], 0.004)

# ================================================================== FILLERS
def filler(code, label, x0, hopper_r, product):
    log('filler', code)
    hz = 1.62                                                # bottom of the hopper cylinder
    hy = 0.19
    with module(code):
        # hopper with lid, outlet pipe and arms
        lathe([(0.03, hz - 0.08), (hopper_r, hz), (hopper_r, hz + 0.24), (hopper_r + 0.012, hz + 0.245),
               (hopper_r + 0.012, hz + 0.252), (hopper_r - 0.004, hz + 0.252), (hopper_r - 0.004, hz + 0.004),
               (0.026, hz - 0.074), (0.026, hz - 0.08)], (x0, hy, 0), 'StainlessPolished', 56)
        lathe([(0.0, hz + 0.29), (hopper_r * 0.35, hz + 0.285), (hopper_r * 0.9, hz + 0.262), (hopper_r + 0.014, hz + 0.255),
               (hopper_r + 0.014, hz + 0.248), (0.0, hz + 0.248)], (x0, hy, 0), 'StainlessPolished', 56)
        cyl(0.018, 0.03, (x0, hy, hz + 0.305), 'BlackPlastic', seg=24)
        cyl(0.028, 0.06, (x0, hy, hz - 0.11), 'StainlessPolished', seg=32)          # clamp + pipe
        ring(0.027, 0.034, 0.012, (x0, hy, hz - 0.085), 'StainlessPolished')
        for s in (-1, 1):
            span((x0 + s * (hopper_r + 0.012) - 0.015, hy + 0.04, hz + 0.12), (x0 + s * (hopper_r + 0.012) + 0.015, WALL_Y - 0.008, hz + 0.16), 'Stainless', 0.003)
        # stand: top bars carry the lift cylinder and the guide rods
        span((x0 - 0.13, -0.17, 1.475), (x0 - 0.05, WALL_Y - 0.008, 1.495), 'Stainless', 0.003)
        span((x0 + 0.04, -0.17, 1.475), (x0 + 0.12, WALL_Y - 0.008, 1.495), 'Stainless', 0.003)
        for y in (-0.13, 0.13):
            cyl(0.008, 0.37, (x0 + 0.075, y, 1.30), 'Chrome', seg=20)
        span((x0 - 0.13, WALL_Y - 0.02, 1.15), (x0 + 0.12, WALL_Y - 0.008, 1.52), 'Stainless', 0.002)
    with device(code + '.NozzleLift', 'Nozzle lift', code, 'Cylinder'):
        def head(tip):
            mz = tip.z - 0.045                                 # middle of the manifold
            span((x0 - 0.12, -0.03, tip.z - 0.012), (x0 - 0.06, 0.03, tip.z), 'Stainless', 0.003)
            span((x0 - 0.06, -0.15, mz - 0.035), (x0 + 0.10, 0.15, mz + 0.035), 'StainlessPolished', 0.006)
            for y in (-0.13, 0.13):
                cyl(0.016, 0.06, (x0 + 0.075, y, mz), 'WhitePOM', seg=24)          # linear bearings
            with lane():
                for k, y in enumerate(LANES, 1):
                    cyl(0.024, 0.11, (x0, y, mz + 0.09), 'StainlessPolished', seg=40)   # piston barrels
                    ring(0.023, 0.028, 0.01, (x0, y, mz + 0.045), 'Stainless')
                    ring(0.023, 0.028, 0.01, (x0, y, mz + 0.14), 'Stainless')
                    with device(code + '.FillValve', 'Fill valve', code, 'Output', k):   # nozzle with its valve
                        cyl(0.013, 0.05, (x0, y, mz - 0.06), 'StainlessPolished', seg=32)
                        cyl(0.013, 0.022, (x0, y, mz - 0.096), 'StainlessPolished', r2=0.006, seg=32)
                        ring(0.012, 0.016, 0.006, (x0, y, mz - 0.04), 'Stainless')
                        span((x0 - 0.075, y - 0.012, mz - 0.075), (x0 - 0.06, y + 0.012, mz - 0.045), 'BlackPlastic', 0.002)
                        cyl(0.003, 0.003, (x0 - 0.0765, y, mz - 0.052), 'LampGreen', 'x', seg=12)
            hose([(x0 + 0.03, 0.14, mz + 0.035), (x0 + 0.03, hy, mz + 0.12), (x0, hy, 1.50)], 0.012, 'HoseClear')
            with device(code + '.Dosing', 'Dosing pistons', code, 'Axis'):
                servo((x0, 0, mz + 0.24), 'z', -1, 0.075, 0.16)
                span((x0 - 0.05, -0.05, mz + 0.18), (x0 + 0.05, 0.05, mz + 0.24), 'CastGrey', 0.006)
                for y in (-0.04, 0.04):
                    cyl(0.006, 0.1, (x0 - 0.035, y, mz + 0.13), 'Chrome', seg=16)
                with moving((0, 0, 0.05)):
                    span((x0 - 0.035, -0.11, mz + 0.16), (x0 + 0.035, 0.11, mz + 0.178), 'Stainless', 0.003)
                    with lane():
                        for y in LANES:
                            cyl(0.008, 0.05, (x0, y, mz + 0.14), 'Chrome', seg=16)
                    cyl(0.009, 0.06, (x0, 0, mz + 0.19), 'Chrome', seg=16)
        pneumatic((x0 - 0.09, 0, 1.31), 'z', -1, 0.15, 0.016, 0.08, 0.05, head,
                  port_hose=[(x0 - 0.05, 0.12, 1.55), (x0 - 0.05, 0.22, 1.86), (0.2 + x0 * 0.2, WALL_Y - 0.05, 1.93)])
    with device(code + '.HopperLow', 'Hopper low', code, 'Sensor'):
        sx, sy, sz = x0, hy - hopper_r - 0.004, hz + 0.05
        cyl(0.009, 0.07, (sx, sy - 0.025, sz), 'Chrome', 'y', seg=24)
        cyl(0.011, 0.006, (sx, sy - 0.012, sz), 'Stainless', 'y', seg=6)
        cyl(0.0035, 0.004, (sx + 0.006, sy - 0.061, sz + 0.006), 'SensorLens', 'y', seg=10)
        hose([(sx, sy - 0.06, sz), (sx, sy - 0.08, sz + 0.03), (sx + 0.05, sy - 0.02, hz + 0.3), (sx + 0.1, WALL_Y - 0.06, 1.93)], 0.0035, 'CableGrey')

filler('FillMain', 'Filling main', px(4), 0.17, 'Yoghurt')
filler('FillAdd', 'Filling add', px(6), 0.13, 'Fruit')

# ================================================================== WEIGH
log('weigh')
x0 = px(8)
with device('Weigh.ScaleLift', 'Scale lift', 'Weigh', 'Cylinder'):
    span((x0 - 0.05, -0.04, 0.60), (x0 + 0.05, 0.04, 0.62), 'Stainless', 0.002)
    def fork(tip):
        span((x0 - 0.02, -0.12, tip.z), (x0 + 0.02, 0.12, tip.z + 0.015), 'Stainless', 0.002)
        with lane():
            for k, y in enumerate(LANES, 1):
                with device('Weigh.LoadCell', 'Load cell', 'Weigh', 'Analog', k):
                    span((x0 - 0.015, y - 0.045, tip.z + 0.015), (x0 + 0.015, y + 0.045, tip.z + 0.035), 'Aluminium', 0.002)
                    cyl(0.008, 0.11, (x0, y, tip.z + 0.09), 'StainlessPolished', seg=20)
                    cyl(0.022, 0.006, (x0, y, tip.z + 0.148), 'StainlessPolished', seg=32)
    pneumatic((x0, 0, 0.72), 'z', 1, 0.09, 0.014, 0.012, 0.03, fork)
with module('Weigh'):
    span((x0 - 0.09, -0.262, 0.74), (x0 + 0.09, -0.229, 0.86), 'Stainless', 0.006)
    span((x0 - 0.06, -0.265, 0.79), (x0 + 0.02, -0.261, 0.84), 'AluDark', 0.002)
    cyl(0.004, 0.004, (x0 + 0.05, -0.265, 0.825), 'LampGreen', 'y', seg=12)

# ================================================================== FOIL SEAL
log('foil seal')
x0 = px(10)
with module('FoilSeal'):
    rx, rz = x0 + 0.17, 1.72
    for y in (-0.21, 0.21):
        span((rx - 0.02, y - 0.006, rz - 0.03), (rx + 0.02, y + 0.006, rz + 0.03), 'Stainless', 0.002)
        span((rx - 0.02, y - 0.006, rz), (rx + 0.02, y + 0.006, rz + 0.012), 'Stainless', 0.002)
    span((rx - 0.02, 0.204, rz - 0.03), (rx + 0.02, WALL_Y - 0.008, rz + 0.03), 'Stainless', 0.003)
    span((rx - 0.02, -0.216, rz - 0.03), (rx + 0.02, 0.216, rz - 0.015), 'Stainless', 0.002)
    cyl(0.012, 0.44, (rx, 0, rz), 'Chrome', 'y', seg=24)
    cyl(0.135, 0.32, (rx, 0, rz), 'Foil', 'y', seg=72)
    for y in (-0.165, 0.165):
        cyl(0.15, 0.008, (rx, y, rz), 'Aluminium', 'y', seg=72)
    cyl(0.04, 0.33, (rx, 0, rz), 'Ceramic', 'y', seg=32)
    # web: roll -> guide roller -> under the head -> pull rollers
    span((rx + 0.134, -0.16, 1.03), (rx + 0.1352, 0.16, rz), 'Foil', 0.0)
    cyl(0.016, 0.36, (rx + 0.118, 0, 1.03), 'Chrome', 'y', seg=24)
    span((x0 - 0.146, -0.16, 1.0125), (rx + 0.118, 0.16, 1.0133), 'Foil', 0.0)
    span((x0 - 0.1458, -0.16, 1.0125), (x0 - 0.145, 0.16, 1.12), 'Foil', 0.0)
    # bridge for the seal cylinder
    span((x0 - 0.1, -0.20, 1.46), (x0 + 0.1, WALL_Y - 0.008, 1.48), 'Stainless', 0.003)
    for y in (-0.19, 0.19):
        span((x0 - 0.09, y - 0.01, 1.06), (x0 - 0.07, y + 0.01, 1.46), 'Stainless', 0.002)
        span((x0 + 0.07, y - 0.01, 1.06), (x0 + 0.09, y + 0.01, 1.46), 'Stainless', 0.002)
with device('FoilSeal.FoilFeed', 'Foil feed', 'FoilSeal', 'Axis'):
    fx, fz = x0 - 0.1455, 1.13
    for dx in (-0.0165, 0.0165):
        cyl(0.016, 0.36, (fx + dx, 0, fz), 'Rubber', 'y', seg=32)
        cyl(0.006, 0.42, (fx + dx, 0, fz), 'Chrome', 'y', seg=16)
    for y in (-0.21, 0.21):
        span((fx - 0.04, y - 0.008, fz - 0.04), (fx + 0.04, y + 0.008, fz + 0.03), 'Stainless', 0.003)
    span((fx - 0.05, 0.218, fz - 0.04), (fx + 0.05, 0.25, fz + 0.04), 'CastGrey', 0.005)
    servo((fx, 0.25, fz), 'y', -1, 0.07, 0.14, cable_to=[(fx, WALL_Y - 0.05, 1.6), (fx + 0.05, WALL_Y - 0.06, 1.93)])
with device('FoilSeal.FoilEmpty', 'Foil torn or empty', 'FoilSeal', 'Sensor'):
    sx = x0 + 0.17 + 0.16
    span((sx - 0.01, -0.2, 1.24), (sx + 0.03, -0.17, 1.30), 'BlackPlastic', 0.003)
    span((sx - 0.01, -0.17, 1.27), (sx + 0.01, 0.0, 1.29), 'BlackPlastic', 0.002)
    cyl(0.004, 0.004, (sx - 0.011, -0.185, 1.285), 'SensorLens', 'x', seg=12)
    hose([(sx + 0.01, -0.19, 1.30), (sx + 0.02, -0.15, 1.45), (sx, 0.1, 1.86), (sx - 0.1, WALL_Y - 0.06, 1.93)], 0.003, 'CableGrey')
with device('FoilSeal.SealHead', 'Seal head', 'FoilSeal', 'Cylinder'):
    def sealhead(tip):
        z = tip.z
        span((x0 - 0.085, -0.17, z - 0.035), (x0 + 0.085, 0.17, z), 'AluDark', 0.005)
        span((x0 - 0.08, -0.165, z - 0.048), (x0 + 0.08, 0.165, z - 0.035), 'Ceramic', 0.002)
        for y in (-0.16, 0.16):
            cyl(0.007, 0.03, (x0 + 0.08, y, z - 0.02), 'Chrome', seg=16)
        with device('FoilSeal.Heater', 'Heater', 'FoilSeal', 'Output'):
            span((x0 - 0.075, -0.155, z - 0.078), (x0 + 0.075, 0.155, z - 0.048), 'Aluminium', 0.004)
            with lane():
                for y in LANES:
                    ring(0.04, 0.0505, 0.012, (x0, y, z - 0.084), 'Copper')
            for y in (-0.1, 0.0, 0.1):
                cyl(0.005, 0.03, (x0 + 0.09, y, z - 0.063), 'Chrome', 'x', seg=12)
                hose([(x0 + 0.105, y, z - 0.063), (x0 + 0.13, y, z - 0.03), (x0 + 0.12, y * 0.5, z + 0.12)], 0.003, 'CableGrey')
        with device('FoilSeal.HeadTemperature', 'Head temperature', 'FoilSeal', 'Analog'):
            cyl(0.003, 0.05, (x0 - 0.02, -0.17, z - 0.063), 'Chrome', 'y', seg=10)
            span((x0 - 0.032, -0.212, z - 0.075), (x0 - 0.008, -0.192, z - 0.05), 'BlackPlastic', 0.003)
            hose([(x0 - 0.02, -0.212, z - 0.062), (x0 - 0.02, -0.25, z), (x0 - 0.05, -0.2, z + 0.12)], 0.003, 'CableGrey')
    pneumatic((x0, 0, 1.455), 'z', -1, 0.12, 0.024, 0.309, 0.037, sealhead,
              port_hose=[(x0 + 0.04, 0.15, 1.62), (x0, 0.25, 1.86), (-0.1, WALL_Y - 0.05, 1.93)])
    for y in (-0.1, 0.1):
        cyl(0.008, 0.25, (x0 + 0.05, y, 1.33), 'Chrome', seg=20)

# ================================================================== LID PLACE
log('lid place')
x0 = px(12)
xp = px(13)
with module('LidPlace'):
    for ax in (x0 - 0.12, x0 + 0.12):
        wall_arm(ax, 1.041, -0.17, 0.03, 0.012)
    magazine_rods(x0, 1.03, 1.42, 0.057)
    with lane():
        for y in LANES:
            for k in range(26):
                lathe(lid_profile(), (x0, y, 1.06 - CT + k * 0.0095), 'LidPS', 40)
    span((xp - 0.09, -0.2, 1.40), (xp + 0.09, WALL_Y - 0.008, 1.42), 'Stainless', 0.003)
    for y in (-0.19, 0.19):
        span((xp - 0.08, y - 0.01, 1.06), (xp - 0.06, y + 0.01, 1.40), 'Stainless', 0.002)
stack_low('LidPlace', 'Lid stack low', x0, 1.12)
with device('LidPlace.LidSeparator', 'Lid separator', 'LidPlace', 'Cylinder'):
    pneumatic((x0, -0.215, 1.031), 'y', 1, 0.09, 0.012, 0.012, 0.025, separator_blade(x0, 0.085),
              port_hose=[(x0 + 0.05, -0.2, 1.2), (x0 + 0.1, 0.1, 1.86), (-0.5, WALL_Y - 0.05, 1.93)])
with device('LidPlace.LidPress', 'Lid press', 'LidPlace', 'Cylinder'):
    def press(tip):
        span((xp - 0.06, -0.15, tip.z - 0.015), (xp + 0.06, 0.15, tip.z), 'WhitePOM', 0.003)
        with lane():
            for y in LANES:
                cyl(0.045, 0.012, (xp, y, tip.z - 0.021), 'Rubber', seg=40)
    pneumatic((xp, 0, 1.395), 'z', -1, 0.12, 0.018, 0.27, 0.07, press,
              port_hose=[(xp + 0.04, 0.15, 1.55), (xp, 0.25, 1.86), (-0.8, WALL_Y - 0.05, 1.93)])
    for y in (-0.08, 0.08):
        cyl(0.007, 0.22, (xp + 0.04, y, 1.29), 'Chrome', seg=20)
check_bar('LidPlace', 'LidOnCup', px(14), 1.10, 'Lid on the cup')

# ================================================================== DISCHARGE
log('discharge')
x0 = px(16)
BZ = 1.52            # beam centre
BY = 0.20
with module('Discharge'):
    span((-2.56, BY - 0.04, BZ - 0.045), (-1.18, BY + 0.04, BZ + 0.045), 'Aluminium', 0.004)
    for x in (-2.50, -1.30):
        span((x - 0.04, BY + 0.04, BZ - 0.06), (x + 0.04, WALL_Y - 0.008, BZ + 0.06), 'Stainless', 0.004)
    for x in range(12):     # slots along the beam
        pass
    span((-2.56, BY - 0.043, BZ - 0.006), (-1.18, BY - 0.04, BZ + 0.006), 'AluDark', 0.0)
    span((-2.56, BY - 0.043, BZ + 0.03), (-1.18, BY - 0.04, BZ + 0.036), 'Chrome', 0.0)
    span((-2.56, BY - 0.043, BZ - 0.036), (-1.18, BY - 0.04, BZ - 0.03), 'Chrome', 0.0)
with device('Discharge.Transfer', 'Transfer', 'Discharge', 'Axis'):
    span((-1.20, BY - 0.05, BZ - 0.055), (-1.10, BY + 0.05, BZ + 0.055), 'CastGrey', 0.006)
    servo((-1.10, BY, BZ), 'x', -1, 0.08, 0.17, cable_to=[(-0.9, WALL_Y - 0.06, BZ + 0.2), (-0.85, WALL_Y - 0.06, 1.93)])
    with moving((-0.80, 0, 0)):
        span((x0 - 0.08, BY - 0.095, BZ - 0.06), (x0 + 0.08, BY - 0.043, BZ + 0.06), 'AluDark', 0.006)
        span((x0 - 0.03, -0.06, BZ + 0.03), (x0 + 0.03, BY - 0.095, BZ + 0.055), 'Stainless', 0.003)
        span((x0 - 0.03, -0.03, BZ + 0.016), (x0 + 0.03, 0.03, BZ + 0.03), 'Stainless', 0.002)
        hose([(x0 + 0.06, BY - 0.07, BZ + 0.06), (x0 + 0.2, BY - 0.05, BZ + 0.22), (x0 + 0.45, WALL_Y - 0.06, 1.93)], 0.006, 'CableGrey')
        with device('Discharge.GripperLift', 'Gripper lift', 'Discharge', 'Cylinder'):
            def gripper(tip):
                span((x0 - 0.025, -0.14, tip.z - 0.018), (x0 + 0.025, 0.14, tip.z), 'Stainless', 0.003)
                with lane():
                    for k, y in enumerate(LANES, 1):
                        with device('Discharge.Gripper', 'Gripper', 'Discharge', 'Output', k):   # suction cup with its valve
                            cyl(0.006, 0.05, (x0, y, tip.z - 0.04), 'Stainless', seg=16)
                            lathe([(0.0, 0.02), (0.014, 0.02), (0.02, 0.012), (0.014, 0.007), (0.022, 0.0), (0.0, 0.0)],
                                  (x0, y, tip.z - 0.088), 'Rubber', 32)
                        with device('Discharge.CupInGripper', 'Cup in the gripper', 'Discharge', 'Sensor', k):
                            span((x0 + 0.026, y - 0.011, tip.z - 0.03), (x0 + 0.048, y + 0.011, tip.z - 0.002), 'BlackPlastic', 0.003)
                            cyl(0.003, 0.003, (x0 + 0.049, y, tip.z - 0.012), 'SensorLens', 'x', seg=12)
            pneumatic((x0, 0.0, 1.40), 'z', -1, 0.12, 0.014, 0.206, 0.088, gripper)

# ================================================================== CONVEYOR
log('conveyor')
CX0, CX1, CZ = -4.65, -2.0, 0.905     # belt from x0 to x1, top at CZ
with module('Conveyor'):
    for y in (-0.19, 0.19):
        span((CX0, y - 0.015, CZ - 0.105), (CX1, y + 0.015, CZ - 0.005), 'Aluminium', 0.004)
    for x in (CX1 - 0.12, -3.3, CX0 + 0.12):
        for y in (-0.16, 0.16):
            span((x - 0.02, y - 0.02, 0.06), (x + 0.02, y + 0.02, CZ - 0.105), 'Aluminium', 0.003)
            cyl(0.03, 0.012, (x, y, 0.006), 'Rubber', seg=24)
            cyl(0.01, 0.05, (x, y, 0.035), 'Chrome', seg=12)
        span((x - 0.015, -0.16, 0.25), (x + 0.015, 0.16, 0.28), 'Aluminium', 0.003)
    for y in (-0.15, 0.15):
        cyl(0.006, CX1 - CX0, ((CX0 + CX1) / 2, y, CZ + 0.055), 'StainlessPolished', 'x', seg=16)
        for x in (-2.15, -2.8, -3.45, -4.1, -4.55):
            cyl(0.004, 0.06, (x, y, CZ + 0.025), 'Stainless', seg=10)
            span((x - 0.008, y - 0.004 + (0.04 if y > 0 else -0.04), CZ - 0.04), (x + 0.008, y + 0.004, CZ - 0.01), 'Stainless', 0.001)
with device('Conveyor.Belt', 'Belt', 'Conveyor', 'Motor'):
    span((CX0 + 0.04, -0.17, CZ - 0.01), (CX1 - 0.04, 0.17, CZ), 'Belt', 0.002)
    span((CX0 + 0.04, -0.17, CZ - 0.09), (CX1 - 0.04, 0.17, CZ - 0.08), 'Belt', 0.002)
    for x in (CX0 + 0.045, CX1 - 0.045):
        cyl(0.045, 0.34, (x, 0, CZ - 0.045), 'Belt', 'y', seg=40)
    mx = CX0 + 0.045
    span((mx - 0.07, -0.29, CZ - 0.11), (mx + 0.07, -0.205, CZ + 0.02), 'MotorGrey', 0.008)
    cyl(0.055, 0.17, (mx, -0.375, CZ - 0.045), 'MotorGrey', 'y', seg=40)
    for k in range(10):
        a = k * math.pi / 5
        box((0.006, 0.15, 0.012), (mx + 0.058 * math.cos(a), -0.375, CZ - 0.045 + 0.058 * math.sin(a)), 'MotorGrey', 0.001,
            rot=(0, -a, 0))
    cyl(0.05, 0.02, (mx, -0.47, CZ - 0.045), 'BlackPlastic', 'y', seg=40)
    span((mx - 0.04, -0.41, CZ + 0.01), (mx + 0.04, -0.34, CZ + 0.05), 'MotorGrey', 0.004)
    hose([(mx, -0.375, CZ + 0.05), (mx + 0.05, -0.36, CZ + 0.2), (mx + 0.3, -0.25, 0.3), (mx + 0.5, -0.2, 0.02)], 0.006, 'CableGrey')
with device('Conveyor.ConveyorFull', 'Conveyor full', 'Conveyor', 'Sensor'):
    sx = CX0 + 0.35
    span((sx - 0.01, -0.235, CZ - 0.03), (sx + 0.01, -0.205, CZ + 0.10), 'Stainless', 0.002)
    span((sx - 0.015, -0.255, CZ + 0.03), (sx + 0.015, -0.225, CZ + 0.075), 'BlackPlastic', 0.003)
    cyl(0.006, 0.003, (sx, -0.224, CZ + 0.055), 'SensorLens', 'y', seg=16)
    span((sx - 0.01, 0.205, CZ - 0.03), (sx + 0.01, 0.235, CZ + 0.10), 'Stainless', 0.002)
    cyl(0.02, 0.006, (sx, 0.204, CZ + 0.055), 'LampRed', 'y', seg=32)

# ================================================================== TEMPLATES (the HMI places them)
log('templates')
# The plate body (Aluminium) is made for --cups here; the HMI makes it again for its number of cups
# with these sizes: 'plateLength' along the line, 'plateMargin' outside the outer holes, 'holeRadius'.
PLATE = {'plateLength': 0.196, 'plateThickness': 0.018, 'plateMargin': 0.125, 'holeRadius': 0.0365, 'lanePitch': LANE_PITCH}
with group('Tpl:Plate', dict({'template': 'Plate'}, **PLATE)):
    with fixed():
        PH = 0.2 + extra(CUPS)       # half the width of a plate
        pl = span((-0.098, -PH, -0.018), (0.098, PH, 0.0), 'Aluminium', 0.002)
        bm = bmesh.new()
        for y in cup_y(CUPS):
            bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=0.0365, radius2=0.0365, depth=0.06,
                                  matrix=Matrix.Translation((0, y, -0.009)))
        me = bpy.data.meshes.new('cut'); bm.to_mesh(me); bm.free()
        cutter = bpy.data.objects.new('cut', me); COL.objects.link(cutter)
        bo = pl.modifiers.new('holes', 'BOOLEAN'); bo.object = cutter; bo.operation = 'DIFFERENCE'
        try: bo.solver = 'EXACT'
        except Exception: pass
    for y in (-0.17, 0.17):          # the links to the chain, at both ends: they move out with _SHIFT
        span((-0.03, y - 0.015, -0.05), (0.03, y + 0.015, -0.018), 'BlackPlastic', 0.003)
        cyl(0.011, 0.02, (0.0, y + (0.025 if y > 0 else -0.025), -0.04), 'Chrome', 'y', seg=20)
with group('Tpl:Cup', {'template': 'Cup'}):
    lathe(cup_profile(), (0, 0, 0), 'CupPP', 40)
H1, H2 = 0.058, 0.022
with group('Tpl:Main', {'template': 'Main'}):
    lathe([(0, CB + 0.0015), (0.0300, CB + 0.0015), (cr(CB + H1) - 0.0013, CB + H1 - 0.002), (cr(CB + H1) - 0.0035, CB + H1),
           (0, CB + H1 + 0.002)], (0, 0, 0), 'Yoghurt', 40)
with group('Tpl:Add', {'template': 'Add'}):
    lathe([(0, CB + H1 - 0.001), (cr(CB + H1) - 0.0014, CB + H1 - 0.002), (cr(CB + H1 + H2) - 0.0014, CB + H1 + H2 - 0.003),
           (cr(CB + H1 + H2) - 0.006, CB + H1 + H2 + 0.001), (0, CB + H1 + H2 + 0.003)], (0, 0, 0), 'Fruit', 40)
with group('Tpl:Foil', {'template': 'Foil'}):
    cyl(0.0505, 0.0012, (0, 0, CT + 0.0028), 'Foil', seg=48)
    span((0.044, -0.008, CT + 0.0022), (0.062, 0.008, CT + 0.0034), 'Foil', 0.0005)
with group('Tpl:Lid', {'template': 'Lid'}):
    lathe(lid_profile(), (0, 0, 0), 'LidPS', 48)

# ================================================================== BAKE: apply modifiers, join per group and material
log('bake')
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
EXPORT, RENDER = [], []
EMPTIES = {}
def clean_name(k): return k.replace('Dev:', '').replace('Mod:', '').replace('Tpl:', 'Tpl_').replace('#mov', '_mov').replace('.', '_')
for key, g in GROUPS.items():
    e = bpy.data.objects.new(clean_name(key), None)
    e.empty_display_size = 0.05
    COL.objects.link(e)
    for k, v in g['props'].items(): e[k] = v
    if g['parent']: e.parent = EMPTIES[g['parent']]
    EMPTIES[key] = e
    (RENDER if g['render'] else EXPORT).append(e)
    by_mat = {}                      # (material, lane part?) -> [(mesh, shift of each point)]
    for ob in g['objs']:
        m = ob.data.materials[0].name
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
        me.transform(ob.matrix_world)
        ptr = ob.as_pointer()
        is_lane = ptr in LANE_PARTS
        ys = [v.co.y for v in me.vertices]
        if is_lane or ptr in FIXED_PARTS or not ys:
            shift = [0.0] * len(ys)
        elif ptr in ROUND_PARTS:                       # moves as a whole
            c = (min(ys) + max(ys)) / 2
            shift = [math.copysign(1.0, c) if abs(c) > BAND else 0.0] * len(ys)
        elif ob.type == 'CURVE':                       # hoses bend over HOSE_RAMP
            shift = [math.copysign(min(1.0, max(0.0, (abs(y) - BAND) / HOSE_RAMP)), y) for y in ys]
        else:                                          # every point by itself: beams get longer
            shift = [math.copysign(1.0, y) if abs(y) > BAND else 0.0 for y in ys]
        by_mat.setdefault((m, is_lane), []).append((me, shift))
    for (m, is_lane), mes in by_mat.items():
        bm = bmesh.new()
        layer = bm.verts.layers.float.new('_SHIFT')
        for me, shift in mes:
            n0 = len(bm.verts)
            bm.from_mesh(me); bpy.data.meshes.remove(me)
            bm.verts.ensure_lookup_table()
            for i, sv in enumerate(shift): bm.verts[n0 + i][layer] = sv
        for f in bm.faces: f.material_index = 0
        name = clean_name(key) + '_' + m + ('_lane' if is_lane else '')
        out = bpy.data.meshes.new(name); bm.to_mesh(out); bm.free()
        if is_lane: out.attributes.remove(out.attributes['_SHIFT'])
        out.materials.clear(); out.materials.append(MAT[m])
        out.shade_smooth()
        out.set_sharp_from_angle(angle=math.radians(38))
        ob = bpy.data.objects.new(out.name, out)
        if is_lane: ob['lane'] = 1
        COL.objects.link(ob)
        ob.parent = e
        (RENDER if g['render'] else EXPORT).append(ob)
# remove the parts
for g in GROUPS.values():
    for ob in g['objs']:
        d = ob.data
        bpy.data.objects.remove(ob)
        if d and d.users == 0:
            (bpy.data.meshes if isinstance(d, bpy.types.Mesh) else bpy.data.curves).remove(d)
for ob in list(bpy.data.objects):
    if ob.name.startswith('cut'): bpy.data.objects.remove(ob)
log('objects for export', len(EXPORT))

# ------------------------------------------------------------------ Export glTF
def export(file, objects, attributes):
    for ob in bpy.data.objects: ob.select_set(False)
    for ob in objects: ob.select_set(True)
    path = os.path.join(OUT, file)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_extras=True, export_yup=True,
                              export_apply=True, export_lights=False, export_cameras=False, export_texcoords=False,
                              export_normals=True, export_materials='EXPORT', export_attributes=attributes)
    log(file, os.path.getsize(path) // 1024, 'KiB')
export('cup-line.glb', EXPORT, True)          # for the HMI: one cup, with _SHIFT

# ------------------------------------------------------------------ Put the model together for --cups (as the HMI does)
log('preview for', CUPS, 'cups')
def assemble(n):
    e, ys = extra(n), cup_y(n)
    for ob in list(EXPORT):
        if ob.type == 'MESH' and '_SHIFT' in ob.data.attributes:
            sh = ob.data.attributes['_SHIFT'].data
            for v, a in zip(ob.data.vertices, sh): v.co.y += a.value * e
        if ob.get('lane') and not (ob.parent and ob.parent.get('lane')):
            for k, y in enumerate(ys[1:], 2):         # copies for the cups 2 .. n, with their children
                def copy(src, parent):
                    c = src.copy(); COL.objects.link(c); c.parent = parent
                    if c.get('cup'):
                        c['cup'] = k; c['device'] = c['device'].rsplit('.', 1)[0] + f'.{k}'
                    EXPORT.append(c)
                    for ch in src.children: copy(ch, c)
                    return c
                copy(ob, ob.parent).location.y = ob.location.y + y
            ob.location.y += ys[0]
assemble(CUPS)
export('cup-line-preview.glb', EXPORT, False)

# ================================================================== RENDER SCENE: plates, cups, floor, light, camera
log('render scene')
rc = bpy.data.collections.new('RenderOnly'); scene.collection.children.link(rc)
tpl = {k[4:]: [c for c in bpy.data.objects if c.parent == EMPTIES[k] and c.type == 'MESH'] for k in GROUPS if k.startswith('Tpl:')}
for k in GROUPS:
    if k.startswith('Tpl:'):
        for c in tpl[k[4:]]: c.hide_render = True; c.hide_viewport = True
def place(name, mw):
    for src in tpl[name]:
        o = bpy.data.objects.new(src.name + '_r', src.data); rc.objects.link(o); o.matrix_world = mw
def loop_at(s):
    d = ((s + P) % 8 + 8) % 8
    if d < 3.5: return XE - d, TOP, 0.0
    d -= 3.5
    if d < 0.5: a = d / RAD; return -XE - RAD * math.sin(a), TOP - RAD + RAD * math.cos(a), a
    d -= 0.5
    if d < 3.5: return -XE + d, TOP - 2 * RAD, math.pi
    d -= 3.5; a = math.pi + d / RAD; return XE - RAD * math.sin(a), TOP - RAD + RAD * math.cos(a), a
for i in range(40):
    x, z, a = loop_at(i * P)
    mw = Matrix.Translation((x, 0, z)) @ Matrix.Rotation(-a, 4, 'Y')
    place('Plate', mw)
    k = i + 1
    if 1 <= k <= 16 and a == 0.0:
        for y in cup_y(CUPS):
            cm = Matrix.Translation((x, y, z))
            place('Cup', cm)
            if k >= 5: place('Main', cm)
            if k >= 7: place('Add', cm)
            if k >= 11: place('Foil', cm)
for x in (-2.35, -2.55, -3.1, -3.3, -3.8, -4.0, -4.45):
    for y in cup_y(CUPS):
        cm = Matrix.Translation((x, y, CZ - CB))
        for n in ('Cup', 'Main', 'Add', 'Foil'): place(n, cm)
# floor with safety marking
def rbox(size, loc, m):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    me = bpy.data.meshes.new('r'); bm.to_mesh(me); bm.free(); me.materials.append(MAT[m])
    o = bpy.data.objects.new('r', me); o.location = loc; rc.objects.link(o); return o
rbox((30, 30, 0.02), (0, 0, -0.01), 'Floor')
FY0, FY1 = -1.25 - extra(CUPS), 1.08 + extra(CUPS)     # yellow walkway marking around the machine
for (x0, x1, y0, y1) in ((-5.0, 2.6, FY0, FY0 + 0.08), (-5.0, 2.6, FY1 - 0.08, FY1), (-5.0, -4.92, FY0, FY1), (2.52, 2.6, FY0, FY1)):
    rbox((x1 - x0, y1 - y0, 0.002), ((x0 + x1) / 2, (y0 + y1) / 2, 0.001), 'FloorLine')
# world and lights
w = bpy.data.worlds.new('World'); scene.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.42, 0.45, 0.5, 1); bg.inputs[1].default_value = 0.18
def area(name, loc, target, size, energy, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = energy; l.color = color
    o = bpy.data.objects.new(name, l); rc.objects.link(o); o.location = loc
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y')
area('Key', (2.5, -5.5, 6.0), (-0.8, 0, 1.0), (4, 2.5), 4200, (1.0, 0.96, 0.9))
area('Fill', (-6.5, -3.0, 3.0), (-1.0, 0, 1.0), (4, 3), 1600, (0.88, 0.93, 1.0))
area('Rim', (0.0, 5.0, 5.0), (-0.8, 0, 1.2), (8, 2), 2500)
for x in (-3.5, -1.0, 1.5):
    area('Ceiling', (x, 0, 5.5), (x, 0, 0), (0.4, 3.0), 900)
cam_d = bpy.data.cameras.new('Camera'); cam_d.lens = 32
cam = bpy.data.objects.new('Camera', cam_d); rc.objects.link(cam); scene.camera = cam
cam.location = (3.1, -5.0 - 1.6 * extra(CUPS), 2.55 + 0.6 * extra(CUPS))
cam.rotation_mode = 'QUATERNION'; cam.rotation_quaternion = (Vector((-1.05, 0.0, 1.0)) - cam.location).to_track_quat('-Z', 'Y')
cam_d.dof.use_dof = False

scene.render.engine = 'CYCLES'
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
try: scene.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception: pass
scene.render.resolution_x, scene.render.resolution_y = RES
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
try:
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception as ex: log('look', ex)
dev = 'CPU'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            prefs.compute_device_type = t
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == t]
            if gpus:
                for d in prefs.devices: d.use = d.type == t
                dev = t; break
        except Exception: pass
except Exception as ex: log('gpu', ex)
scene.cycles.device = 'GPU' if dev != 'CPU' else 'CPU'
log('render device', dev)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'cup-line.blend'))
log('blend saved')
if DO_RENDER:
    scene.render.filepath = os.path.join(OUT, 'cup-line.png')
    bpy.ops.render.render(write_still=True)
    log('render saved')
log('DONE')
LOG.close()
