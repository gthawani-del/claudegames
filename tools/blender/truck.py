# One Blender (bpy) build script for all four trucks; TRUCK=saqr|oryx|ghazal|wadi. Game frame: x left, y up, z forward.
import bpy, bmesh, math, sys, json, os
sys.path.insert(0, '/tmp/bl')
from kit import *
from specs import SPECS
NAME = os.environ.get('TRUCK', 'saqr'); SP = SPECS[NAME]
OUT = os.environ.get('OUT', '/tmp/bl/out'); os.makedirs(OUT, exist_ok=True)
reset()
SUV = SP['type'] == 'suv'
F, RR = SP['front'], SP['rear']; ZF, ZR = SP['zf'], SP['zr']; AR, AY = 0.58, 0.50
W = 1.96; CAB_R = -0.98; SILL = 0.62; BELT = 1.30; BED = 1.02; BEDTOP = 1.42; ROOF = 2.02 if SUV else 2.0
REAR_TOP = -RR + 0.10   # SUV: top of the rear door
img = bpy.data.images.load(f'/tmp/bl/{NAME}_atlas.png'); img.colorspace_settings.name = 'sRGB'
imr = bpy.data.images.load(f'/tmp/bl/{NAME}_rm.png'); imr.colorspace_settings.name = 'Non-Color'
def paint_mat():
    m = bpy.data.materials.new('paint'); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    r = nt.nodes.new('ShaderNodeTexImage'); r.image = imr; sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(r.outputs['Color'], sep.inputs['Color']); nt.links.new(sep.outputs['Green'], p.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    p.inputs['Coat Weight'].default_value = 0.35; p.inputs['Coat Roughness'].default_value = 0.14
    return m
pc = tuple((int(SP['paint'][i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))
M = dict(paint=paint_mat(), flare=mat('flare', SP['flare'], 0.85), rail=mat('rail', SP['rail'], 0.85),
         trim=mat('trim', (0.02, 0.02, 0.022), 0.6), black=mat('black', (0.015, 0.015, 0.016), 0.45, 0.3),
         steel=mat('steel', (0.55, 0.56, 0.58), 0.3, 1.0),
         glass=mat('glass', (0.03, 0.045, 0.06), 0.03, 0.0, alpha=0.45), tail=mat('tail', (0.35, 0.0, 0.0), 0.25, emit=(1, 0.05, 0.02), emit_strength=1.5),
         head=mat('head', (0.9, 0.9, 0.9), 0.1, emit=(1, 0.97, 0.9), emit_strength=0.8),
         red=mat('redparts', (0.42, 0.01, 0.015), 0.4, 0.2, coat=0.5), seat=mat('seat', (0.03, 0.03, 0.035), 0.8),
         smoke=mat('smoke', (0.12, 0.0, 0.0), 0.08, 0.1, coat=1.0), alu=mat('alu', (0.62, 0.63, 0.64), 0.35, 1.0),
         amber=mat('amber', (0.4, 0.15, 0.0), 0.3, emit=(1, 0.5, 0), emit_strength=0.6), cagebk=mat('cagebk', (0.02, 0.02, 0.02), 0.45, 0.4),
         tyre=mat('tyre2', (0.025, 0.024, 0.023), 0.92), canvas=mat('canvas', (0.05, 0.07, 0.04), 0.9), jerry=mat('jerry', (0.10, 0.14, 0.06), 0.6),
         jred=mat('jred', (0.35, 0.02, 0.02), 0.6), box=mat('box', (0.05, 0.05, 0.05), 0.7))
parts, extra = [], []
def P(o): parts.append(o); return o
# --- lower body profile with arch cut-outs ---
pts = []
def arc(zc, a_from, a_to, n=16):
    for k in range(n + 1):
        a = a_from + (a_to - a_from) * k / n; pts.append((zc + math.cos(a) * AR, AY + math.sin(a) * AR))
a0 = math.asin((SILL - AY) / AR)
pts.append((-RR + 0.04, SILL)); arc(ZR, math.pi - a0, a0); arc(ZF, math.pi - a0, a0)
pts += [(F - 0.10, SILL), (F, 0.70), (F + 0.02, 1.02), (F - 0.04, 1.16), (F - 0.16, 1.22), (F - 0.72, 1.26), (F - 1.47, BELT)]
if SUV: pts += [(-RR + 0.02, BELT), (-RR, 1.0), (-RR + 0.02, 0.80)]
else: pts += [(CAB_R, BELT), (CAB_R, BED), (-RR + 0.55, BED), (-RR + 0.55, 0.80), (-RR + 0.04, 0.80)]
P(profile_extrude('lower', pts, -W / 2, W / 2, M['paint'], bevel=0.035, segs=3))
P(box('hood', W - 0.36, 0.05, 1.25, 0, 1.27, F - 0.77, M['paint'], bevel=0.02))
# --- greenhouse ---
def xw(y): return 0.91 - (y - BELT) / (ROOF - BELT) * 0.08
WS = F - 1.47   # base of the windscreen
ROOF_F, ROOF_R = WS - 0.71, (REAR_TOP if SUV else CAB_R + 0.04)
P(box('roof', 1.70, 0.06, ROOF_F - ROOF_R, 0, ROOF, (ROOF_F + ROOF_R) / 2, M['paint'], bevel=0.025))
pillars = [0.06] + ([-1.05] if SUV else [])
for s in (1, -1):
    P(tube(f'apillar{s}', [(s * xw(BELT), BELT, WS), (s * xw(ROOF), ROOF - 0.02, ROOF_F + 0.02)], 0.045, M['paint']))
    for z in pillars: P(tube(f'pil{s}{z}', [(s * xw(BELT), BELT, z), (s * xw(ROOF), ROOF - 0.02, z)], 0.05, M['trim']))
    P(tube(f'cpillar{s}', [(s * xw(BELT), BELT, ROOF_R + 0.01), (s * xw(ROOF), ROOF - 0.02, ROOF_R + 0.03)], 0.055, M['paint']))
    P(tube(f'sill_glass{s}', [(s * (xw(BELT) + 0.01), BELT + 0.01, WS - 0.05), (s * (xw(BELT) + 0.01), BELT + 0.01, ROOF_R + 0.04)], 0.015, M['trim']))
    if SUV:   # roof rails along the whole roof
        P(box(f'rr{s}', 0.05, 0.05, ROOF_F - ROOF_R - 0.1, s * 0.80, ROOF + 0.05, (ROOF_F + ROOF_R) / 2, M['black'], bevel=0.01))
bm = bmesh.new()
def quad(a, b, c, d): bm.faces.new([bm.verts.new(G(*q)) for q in (a, b, c, d)])
yb, yt = BELT + 0.03, ROOF - 0.05
for s in (1, -1):
    quad((s * xw(yb), yb, WS - 0.05), (s * xw(yb), yb, 0.10), (s * xw(yt), yt, 0.10), (s * xw(yt), yt, ROOF_F + 0.03))
    rb_ = -1.01 if SUV else ROOF_R + 0.05
    quad((s * xw(yb), yb, 0.02), (s * xw(yb), yb, rb_), (s * xw(yt), yt, rb_), (s * xw(yt), yt, 0.02))
    if SUV: quad((s * xw(yb), yb, -1.10), (s * xw(yb), yb, -RR + 0.16), (s * xw(yt), yt, -RR + 0.16), (s * xw(yt), yt, -1.10))
quad((xw(BELT) - 0.04, BELT + 0.02, WS - 0.02), (-xw(BELT) + 0.04, BELT + 0.02, WS - 0.02), (-xw(ROOF) + 0.05, ROOF - 0.04, ROOF_F + 0.02), (xw(ROOF) - 0.05, ROOF - 0.04, ROOF_F + 0.02))
rz = (-RR + 0.03) if SUV else ROOF_R - 0.02
quad((xw(BELT) - 0.06, BELT + 0.05, rz), (xw(ROOF) - 0.06, ROOF - 0.06, rz + 0.06), (-xw(ROOF) + 0.06, ROOF - 0.06, rz + 0.06), (-xw(BELT) + 0.06, BELT + 0.05, rz))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
glass = obj_from_bm('glass', bm, M['glass'])
if SUV:   # rear upper shell between the side windows and the rear glass
    for s in (1, -1): P(box(f'dpil{s}', 0.07, ROOF - BELT, 0.08, s * 0.86, (ROOF + BELT) / 2, -RR + 0.10, M['paint'], bevel=0.02))
# --- fender flares ---
for s in (1, -1):
    for z in (ZF, ZR): P(arch_flare(f'flare{s}{z}', z, s, AR, W, M['flare'], y0=AY, wband=0.13, depth=0.10))
if not SUV:   # bed
    L = CAB_R + RR; CZ = (CAB_R - RR) / 2
    for s in (1, -1):
        P(box(f'bedside{s}', 0.06, BEDTOP - BED, L, s * (W / 2 - 0.03), (BEDTOP + BED) / 2, CZ, M['paint'], bevel=0.012))
        P(box(f'bedrail{s}', 0.13, 0.05, L + 0.02, s * (W / 2 - 0.05), BEDTOP + 0.02, CZ, M['rail'], bevel=0.012))
    P(box('bedwall', W - 0.1, BEDTOP - BED, 0.05, 0, (BEDTOP + BED) / 2, CAB_R - 0.03, M['paint']))
    P(box('bedfloor', W - 0.12, 0.03, L - 0.05, 0, BED + 0.01, CZ, M['trim'], bevel=0))
    P(box('tailgate', W - 0.02, BEDTOP - 0.80, 0.07, 0, (BEDTOP + 0.80) / 2, -RR + 0.035, M['paint'], bevel=0.015))
    P(box('bedrear_floor', W - 0.12, 0.05, 0.55, 0, BED - 0.02, -RR + 0.30, M['trim'], bevel=0))
    P(box('tailgate_rail', W, 0.05, 0.13, 0, BEDTOP + 0.02, -RR + 0.06, M['rail'], bevel=0.012))
else:
    P(box('rear_door', W - 0.06, BELT - 0.80, 0.05, 0, (BELT + 0.80) / 2, -RR + 0.01, M['paint'], bevel=0.015))
P(box('rear_valance', W - 0.30, 0.08, 0.05, 0, 0.84, -RR + 0.06, M['black'], bevel=0.01))
# --- front end ---
P(box('grille', 1.30, 0.26, 0.05, 0, 0.98, F + 0.02, M['black'], bevel=0.01))
for k in range(5): P(box(f'slat{k}', 1.26, 0.018, 0.02, 0, 0.88 + k * 0.05, F + 0.045, M['trim'], bevel=0))
for s in (1, -1):
    P(box(f'headlamp{s}', 0.34, 0.07 if not SUV else 0.14, 0.05, s * 0.73, 1.10, F - 0.02, M['head'], bevel=0.015))
    P(box(f'drl{s}', 0.30, 0.018, 0.03, s * 0.73, 1.03, F, M['amber'], bevel=0))
    P(box(f'mirror{s}', 0.07, 0.17, 0.22, s * 1.07, 1.52, WS - 0.15, M['trim'], bevel=0.02)); P(box(f'mirrorarm{s}', 0.12, 0.03, 0.05, s * 0.99, 1.45, WS - 0.13, M['trim'], bevel=0))
    P(box(f'fog{s}', 0.12, 0.07, 0.04, s * 0.70, 0.74, F + 0.10, M['head'], bevel=0.01))
P(box('bumper', W + 0.06, 0.24, 0.24, 0, 0.75, F + 0.06, M['trim'], bevel=0.05, segs=3))
P(box('skid', 1.2, 0.03, 0.6, 0, 0.55, F - 0.25, M['alu'], bevel=0.01))
cage = []
if SP.get('bullbar'):
    for s in (1, -1): cage.append(tube(f'bb{s}', [(s * 0.92, 0.62, F + 0.20), (s * 0.95, 1.15, F + 0.24), (s * 0.55, 1.18, F + 0.26)], 0.035, M['black']))
    cage.append(tube('bbtop', [(0.55, 1.18, F + 0.26), (-0.55, 1.18, F + 0.26)], 0.035, M['black']))
    for x in (0.32, -0.32): cage.append(tube(f'bbv{x}', [(x, 0.70, F + 0.24), (x, 1.18, F + 0.26)], 0.03, M['black']))
    P(box('bbplate', 1.10, 0.16, 0.10, 0, 0.66, F + 0.22, M['black'], bevel=0.02)); P(cyl('winch', 0.09, 0.62, (0, 0.80, F + 0.30), 'x', M['steel'], 14))
if SP.get('snorkel'):
    cage.append(tube('snork', [(-1.0, 0.98, F - 0.62), (-1.0, 1.28, WS + 0.06), (-0.99, ROOF - 0.08, ROOF_F + 0.10)], 0.055, M['black']))
    P(box('snorkhead', 0.16, 0.14, 0.22, -0.99, ROOF - 0.02, ROOF_F + 0.08, M['black'], bevel=0.03))
# --- rear lights ---
for s in (1, -1):
    if SUV:
        P(box(f'tail_v{s}', 0.12, 0.42, 0.05, s * 0.90, 1.08, -RR - 0.01, M['smoke'], bevel=0.015))
        P(box(f'tail_vl{s}', 0.03, 0.38, 0.02, s * 0.90, 1.08, -RR - 0.04, M['tail'], bevel=0))
    else:
        P(box(f'tail_h{s}', 0.52, 0.13, 0.05, s * 0.66, 1.29, -RR - 0.01, M['smoke'], bevel=0.015))
        P(box(f'tail_hl{s}', 0.48, 0.025, 0.02, s * 0.66, 1.31, -RR - 0.04, M['tail'], bevel=0))
        P(box(f'tail_v{s}', 0.10, 0.36, 0.05, s * 0.92, 1.10, -RR - 0.01, M['smoke'], bevel=0.015))
        P(box(f'tail_vl{s}', 0.025, 0.32, 0.02, s * 0.92, 1.10, -RR - 0.04, M['tail'], bevel=0))
if SP.get('mudflaps'):
    for s in (1, -1): P(box(f'flap{s}', 0.30, 0.34, 0.015, s * 0.84, 0.36, ZR - 0.64, M['black'], bevel=0.005))
# --- cage / rollbar ---
HZ, TOP, RZ = CAB_R - 0.10, 2.12, -RR + 0.16
def lamp_round(x, y, z):
    P(cyl(f'lamp{x}', 0.14, 0.16, (x, y, z), 'z', M['black'], 20, 0.12)); P(cyl(f'lens{x}', 0.12, 0.01, (x, y, z + 0.085), 'z', M['head'], 20))
if SP.get('cage') == 'red':
    cm = M['paint']
    for s in (1, -1):
        cage.append(tube(f'hoop{s}', [(s * 0.82, BED, HZ), (s * 0.82, TOP - 0.1, HZ), (s * 0.70, TOP, HZ)], 0.024, cm))
        cage.append(tube(f'back{s}', [(s * 0.74, TOP - 0.01, HZ), (s * 0.78, BEDTOP + 0.06, RZ)], 0.024, cm))
        cage.append(tube(f'mid{s}', [(s * 0.82, 1.62, HZ), (s * 0.79, 1.52, RZ + 0.2)], 0.02, cm))
        cage.append(tube(f'in{s}', [(s * 0.80, BELT - 0.2, CAB_R + 0.2), (s * 0.78, ROOF - 0.08, CAB_R + 0.2), (s * 0.80, ROOF - 0.1, 0.40), (s * 0.84, BELT, 1.05)], 0.02, M['red']))
    cage.append(tube('hooptop', [(0.70, TOP, HZ), (-0.70, TOP, HZ)], 0.024, cm))
    cage.append(tube('x1', [(0.74, TOP - 0.01, HZ), (-0.78, BEDTOP + 0.06, RZ)], 0.02, cm)); cage.append(tube('x2', [(-0.74, TOP - 0.01, HZ), (0.78, BEDTOP + 0.06, RZ)], 0.02, cm))
    cage.append(tube('rearbar', [(0.78, BEDTOP + 0.06, RZ), (-0.78, BEDTOP + 0.06, RZ)], 0.024, cm))
    cage.append(tube('in_x', [(0.78, ROOF - 0.08, CAB_R + 0.2), (-0.78, ROOF - 0.08, CAB_R + 0.2)], 0.02, M['red']))
    for k in range(4):
        x = -0.57 + k * 0.38; lamp_round(x, TOP + 0.19, HZ + 0.02); P(cyl(f'lampstem{k}', 0.018, 0.12, (x, TOP + 0.07, HZ), 'y', M['black'], 8))
elif SP.get('cage') == 'rollbar':
    cm = M['cagebk']; T2 = 1.95
    for s in (1, -1):
        cage.append(tube(f'rb{s}', [(s * 0.84, BEDTOP, HZ), (s * 0.80, T2 - 0.1, HZ), (s * 0.66, T2, HZ)], 0.035, cm))
        cage.append(tube(f'rbs{s}', [(s * 0.80, T2 - 0.05, HZ), (s * 0.84, BEDTOP + 0.02, HZ - 0.75)], 0.03, cm))
        P(box(f'sqlamp{s}', 0.16, 0.13, 0.08, s * 0.40, T2 + 0.12, HZ, M['black'], bevel=0.02)); P(box(f'sqlens{s}', 0.13, 0.10, 0.01, s * 0.40, T2 + 0.12, HZ + 0.045, M['head'], bevel=0))
    cage.append(tube('rbtop', [(0.66, T2, HZ), (-0.66, T2, HZ)], 0.035, cm)); cage.append(tube('rbx', [(0.80, T2 - 0.1, HZ), (-0.84, BEDTOP + 0.05, HZ)], 0.028, cm))
if SP.get('tubebumper'):
    cm = M['red'] if SP.get('cage') == 'red' else M['cagebk']
    for s in (1, -1):
        if SP.get('cage') == 'red': cage.append(tube(f'pre{s}', [(s * 0.78, BEDTOP + 0.06, RZ), (s * 0.80, 1.0, -RR - 0.08), (s * 0.86, 0.66, -RR - 0.24)], 0.024, cm))
        cage.append(tube(f'bumpleg{s}', [(s * 0.86, 0.66, -RR - 0.24), (s * 0.55, 0.62, -RR + 0.12)], 0.022, cm))
    cage.append(tube('bumper_r', [(0.86, 0.66, -RR - 0.24), (-0.86, 0.66, -RR - 0.24)], 0.026, cm))
else:
    P(box('rbumper', W, 0.18, 0.20, 0, 0.72, -RR - 0.04, M['trim'], bevel=0.04))
if SP.get('exhaust'):
    for s in (1, -1):
        cage.append(tube(f'exh{s}', [(s * 0.40, 1.12, -1.95), (s * 0.34, 0.74, -RR + 0.45), (s * 0.30, 0.70, -RR + 0.05), (s * 0.26, 0.66, -RR - 0.18)], 0.05, M['steel']))
        P(cyl(f'exhtip{s}', 0.07, 0.10, (s * 0.26, 0.66, -RR - 0.20), 'z', M['black'], 16, 0.058))
# --- spare tyre (re-used by the bed and the roof racks) ---
def spare(name, x, y, z, flat=False, tilt=0.0):
    o = cyl(name, 0.40, 0.26, (0, 0, 0), 'y' if flat else 'x', M['tyre'], 24, 0.40)
    h = cyl(name + 'h', 0.24, 0.27, (0, 0, 0), 'y' if flat else 'x', M['black'], 16, 0.24)
    for ob in (o, h): ob.location = G(x, y, z); ob.rotation_euler[1] += tilt; P(ob)
bl = SP.get('bedload')
if bl == 'v8':
    P(box('rad_frame', 0.12, 0.58, 0.64, 0.52, BED + 0.33, CAB_R - 0.42, M['alu'], bevel=0.01))
    for k in range(10): P(box(f'fin{k}', 0.13, 0.50, 0.012, 0.52, BED + 0.33, CAB_R - 0.68 + k * 0.058, M['steel'], bevel=0))
    EZ = (CAB_R - RR) / 2 - 0.05
    P(box('block', 0.48, 0.34, 0.72, 0, BED + 0.19, EZ, M['black'], bevel=0.03))
    for s in (1, -1):
        P(box(f'valvecover{s}', 0.17, 0.10, 0.68, s * 0.22, BED + 0.42, EZ, M['red'], bevel=0.03, rot=(0, 0, s * 0.6)))
        for k in range(4): cage.append(tube(f'hdr{s}{k}', [(s * 0.28, BED + 0.30, EZ - 0.24 + k * 0.16), (s * 0.42, BED + 0.14, EZ - 0.24 + k * 0.16), (s * 0.42, BED + 0.10, EZ + 0.4)], 0.018, M['steel']))
    P(box('intake', 0.28, 0.12, 0.52, 0, BED + 0.52, EZ, M['alu'], bevel=0.02))
    for s in (1, -1): P(cyl(f'filter{s}', 0.09, 0.14, (s * 0.12, BED + 0.66, EZ + s * 0.12), 'y', M['red'], 16))
elif bl == 'spare':
    spare('bedspare', 0.0, BED + 0.42, CAB_R - 0.45, tilt=0.0)
# --- roof racks ---
rk = SP.get('rack')
if rk:
    RY = ROOF + 0.14; rz0, rz1 = ROOF_F - 0.05, ROOF_R + 0.05
    for s in (1, -1): P(box(f'rackside{s}', 0.05, 0.05, rz0 - rz1, s * 0.78, RY, (rz0 + rz1) / 2, M['black'], bevel=0.01))
    for k in range(6): P(box(f'rackbar{k}', 1.56, 0.035, 0.04, 0, RY, rz1 + (rz0 - rz1) * k / 5, M['black'], bevel=0.008))
    for z in (rz0 - 0.05, rz1 + 0.05):
        for s in (1, -1): P(box(f'rackleg{s}{z}', 0.04, 0.12, 0.04, s * 0.78, ROOF + 0.08, z, M['black'], bevel=0))
    def jerry(name, x, z, m): P(box(name, 0.17, 0.34, 0.36, x, RY + 0.19, z, m, bevel=0.03))
    if rk == 'expedition':
        spare('rackspare', 0.0, RY + 0.15, rz1 + 0.55, flat=True)
        P(box('case1', 0.70, 0.22, 0.48, 0.38, RY + 0.13, rz0 - 0.40, M['box'], bevel=0.03)); P(box('case2', 0.62, 0.20, 0.44, -0.38, RY + 0.12, rz0 - 0.42, M['alu'], bevel=0.03))
        for k, x in enumerate((-0.60, -0.40)): jerry(f'jerry{k}', x, rz0 - 1.05, M['jred'] if k else M['jerry'])
    else:   # rooftop tent case and jerry cans
        P(box('tent', 1.40, 0.28, 1.40, 0, RY + 0.17, rz1 + 0.75, M['canvas'], bevel=0.05))
        for k, x in enumerate((0.55, 0.32, 0.09)): jerry(f'jerry{k}', x, rz0 - 0.35, M['jerry'])
        P(box('case1', 0.55, 0.20, 0.40, -0.40, RY + 0.12, rz0 - 0.32, M['box'], bevel=0.03))
    if False:   # rear ladder (not on either photo)
        for s in (1, -1): cage.append(tube(f'lad{s}', [(s * -0.55 + -0.25, 0.85, -RR - 0.05), (s * -0.55 + -0.25, RY, -RR - 0.05)], 0.015, M['black']))
        for k in range(6): cage.append(tube(f'rung{k}', [(-0.80, 0.95 + k * 0.2, -RR - 0.05), (0.30, 0.95 + k * 0.2, -RR - 0.05)], 0.012, M['black']))
# --- door handles ---
for s in (1, -1):
    for z in SP['seams'][:2]: P(box(f'handle{s}{z}', 0.03, 0.035, 0.16, s * (W / 2 + 0.012), 1.22, z - 0.16, M['trim'], bevel=0.008))
# interior only for the offline render: the game keeps its own seats, crew and dash
for s in (1, -1):
    extra.append(box(f'seat{s}', 0.48, 0.12, 0.48, s * 0.42, 0.98, 0.05, M['seat'], bevel=0.03)); extra.append(box(f'seatback{s}', 0.48, 0.7, 0.12, s * 0.42, 1.36, -0.22, M['seat'], bevel=0.04))
extra.append(box('dash', 1.72, 0.12, 0.34, 0, 1.38, WS - 0.45, M['seat'], bevel=0.03))
seats = join('seats', extra)
body = join(f'{NAME}_body', parts + cage)
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.convert(target='MESH')
# --- UVs ---
me = body.data; bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.verify()
AWp, AHp, SIDE_H = 2048, 1024, 352
TG0, TG1 = (0.80, 1.30) if SUV else (0.80, 1.42)
strip = lambda gy: (1050 / AWp, 1 - (704 + (2.4 - min(max(gy, 0.4), 2.4)) / 2.0 * 320) / AHp)
# every flat-colour part gets a 16 px swatch in the atlas, so the whole body draws with one material
import numpy as np
SW = {}; pix = np.array(img.pixels[:]).reshape(AHp, AWp, 4); rpx = np.array(imr.pixels[:]).reshape(AHp, AWp, 4)
def lin2s(c): return (1.055 * c ** (1 / 2.4) - 0.055) if c > 0.0031308 else 12.92 * c
for i, m in enumerate(me.materials):
    if m.name == 'paint': continue
    p = m.node_tree.nodes['Principled BSDF']; k = len(SW); col, row = 1104 + (k % 50) * 18, 712 + (k // 50) * 18
    c = list(p.inputs['Base Color'].default_value)[:3]; e = list(p.inputs['Emission Color'].default_value)[:3]; es = p.inputs['Emission Strength'].default_value
    if es > 0: c = [min(1.0, a * 0.4 + b * min(es, 1.0) * 0.8) for a, b in zip(c, e)]
    y0 = AHp - row - 16   # blender pixel rows run bottom-up
    pix[y0:y0 + 16, col:col + 16, :3] = [lin2s(v) for v in c]; pix[y0:y0 + 16, col:col + 16, 3] = 1
    rpx[y0:y0 + 16, col:col + 16, 1] = p.inputs['Roughness'].default_value; rpx[y0:y0 + 16, col:col + 16, 2] = p.inputs['Metallic'].default_value
    SW[i] = ((col + 8) / AWp, 1 - (row + 8) / AHp)
img.pixels[:] = pix.ravel(); imr.pixels[:] = rpx.ravel()
img.filepath_raw = f'/tmp/bl/{NAME}_atlas_sw.png'; img.file_format = 'PNG'; img.save(); imr.filepath_raw = f'/tmp/bl/{NAME}_rm_sw.png'; imr.file_format = 'PNG'; imr.save()
PAINT_I = [i for i, m in enumerate(me.materials) if m.name == 'paint'][0]
for f in bm.faces:
    nrm = f.normal
    if f.material_index != PAINT_I:
        for l in f.loops: l[uv].uv = SW[f.material_index]
        f.material_index = PAINT_I; continue
    for l in f.loops:
        bx_, by_, bz_ = l.vert.co; gx, gy, gz = bx_, bz_, -by_
        if abs(nrm.x) > 0.6 and 0.5 < gy < 1.5:
            vv = (1.45 - gy) / 0.90 * SIDE_H
            if nrm.x > 0: u = (F - gz) / (F + RR) * AWp; v = vv
            else: u = (gz + RR) / (F + RR) * AWp; v = SIDE_H + vv
            l[uv].uv = (min(max(u, 1), AWp - 1) / AWp, 1 - min(max(v, 1), 2 * SIDE_H - 1) / AHp)
        elif nrm.y > 0.6 and gz < -RR + 0.12 and TG0 - 0.02 < gy < TG1 + 0.04:
            u = (0.98 - gx) / 1.96 * 1024; v = 704 + (TG1 - gy) / (TG1 - TG0) * 320
            l[uv].uv = (min(max(u, 1), 1023) / AWp, 1 - min(max(v, 705), 1023) / AHp)
        else: l[uv].uv = strip(gy)
bm.to_mesh(me); bm.free()
while len(me.materials) > 1:
    j = [i for i, m in enumerate(me.materials) if m.name != 'paint'][-1]; me.materials.pop(index=j)
me.uv_layers[0].name = 'UVMap'; ao_uv = me.uv_layers.new(name='AO'); me.uv_layers.active = ao_uv
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
me.uv_layers.active = me.uv_layers['UVMap']
stats = {'truck': NAME, 'body_tris': tris(body), 'glass_tris': tris(glass)}
json.dump(stats, open(f'{OUT}/{NAME}_build.json', 'w'))
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{NAME}_stage1.blend')
print('STAGE1', json.dumps(stats))
