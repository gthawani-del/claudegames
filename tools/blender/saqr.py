# Saqr 300: red double-cab race pickup from Gt's photo 1. Built in Blender 5.3 (bpy) from code; exported to GLB.
import bpy, bmesh, math, sys, json, os
sys.path.insert(0, '/tmp/bl')
from kit import *
OUT = os.environ.get('OUT', '/tmp/bl/out'); os.makedirs(OUT, exist_ok=True)
reset()
F, RR = 2.62, 2.62           # body front / rear overhang from the origin (game z)
ZF, ZR, AR, AY = 1.62, -1.55, 0.58, 0.50   # axles, arch radius and arch centre height (lifted)
W = 1.96; CAB_R = -0.98; SILL = 0.62; BELT = 1.30; BED = 1.02; BEDTOP = 1.42; ROOF = 2.0
img = bpy.data.images.load('/tmp/bl/saqr_atlas.png'); img.colorspace_settings.name = 'sRGB'
imr = bpy.data.images.load('/tmp/bl/saqr_rm.png'); imr.colorspace_settings.name = 'Non-Color'
# --- materials ---
def paint_mat():
    m = bpy.data.materials.new('paint'); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    r = nt.nodes.new('ShaderNodeTexImage'); r.image = imr; sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(r.outputs['Color'], sep.inputs['Color']); nt.links.new(sep.outputs['Green'], p.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    p.inputs['Coat Weight'].default_value = 0.8; p.inputs['Coat Roughness'].default_value = 0.06
    return m
M = dict(paint=paint_mat(), flare=mat('flare', (0.17, 0.10, 0.05), 0.85), rail=mat('rail', (0.22, 0.14, 0.08), 0.85),
         trim=mat('trim', (0.02, 0.02, 0.022), 0.6), black=mat('black', (0.015, 0.015, 0.016), 0.45, 0.3),
         steel=mat('steel', (0.55, 0.56, 0.58), 0.3, 1.0), chrome=mat('chrome', (0.9, 0.9, 0.92), 0.08, 1.0),
         glass=mat('glass', (0.03, 0.045, 0.06), 0.03, 0.0, alpha=0.45), tail=mat('tail', (0.35, 0.0, 0.0), 0.25, emit=(1, 0.05, 0.02), emit_strength=1.5),
         head=mat('head', (0.9, 0.9, 0.9), 0.1, emit=(1, 0.97, 0.9), emit_strength=0.8), lens=mat('lens', (0.85, 0.86, 0.88), 0.05, 0.2),
         red=mat('redparts', (0.42, 0.01, 0.015), 0.4, 0.2, coat=0.5), seat=mat('seat', (0.03, 0.03, 0.035), 0.8),
         smoke=mat('smoke', (0.12, 0.0, 0.0), 0.08, 0.1, coat=1.0), alu=mat('alu', (0.62, 0.63, 0.64), 0.35, 1.0), amber=mat('amber', (0.4, 0.15, 0.0), 0.3, emit=(1, 0.5, 0), emit_strength=0.6))
parts = []
def P(o): parts.append(o); return o
# --- lower body: side profile with arch cut-outs, open bed above the floor ---
pts = []
def arc(zc, a_from, a_to, n=16):
    for k in range(n + 1):
        a = a_from + (a_to - a_from) * k / n; pts.append((zc + math.cos(a) * AR, AY + math.sin(a) * AR))
a0 = math.asin((SILL - AY) / AR)
pts.append((-RR + 0.04, SILL)); arc(ZR, math.pi - a0, a0); arc(ZF, math.pi - a0, a0)
pts += [(F - 0.10, SILL), (F, 0.70), (F + 0.02, 1.02), (F - 0.04, 1.16), (F - 0.16, 1.22), (1.9, 1.26), (1.15, BELT), (CAB_R, BELT), (CAB_R, BED), (-RR + 0.55, BED), (-RR + 0.55, 0.80), (-RR + 0.04, 0.80)]
lower = P(profile_extrude('lower', pts, -W / 2, W / 2, M['paint'], bevel=0.035, segs=3))
# hood bulge and a shallow power dome
P(box('hood', W - 0.36, 0.05, 1.25, 0, 1.27, 1.85, M['paint'], bevel=0.02))
# --- cab greenhouse: roof, pillars, glass (with tumblehome) ---
def xw(y): return 0.91 - (y - BELT) / (ROOF - BELT) * 0.08
P(box('roof', 1.70, 0.06, 1.38 - CAB_R + 0.0 - 0.95, 0, ROOF, (0.42 + CAB_R + 0.04) / 2, M['paint'], bevel=0.025))
P(box('roofrail_l', 0.06, 0.03, 1.30, 0.80, ROOF + 0.04, (0.40 + CAB_R + 0.06) / 2, M['rail'])); P(box('roofrail_r', 0.06, 0.03, 1.30, -0.80, ROOF + 0.04, (0.40 + CAB_R + 0.06) / 2, M['rail']))
for s in (1, -1):
    P(tube(f'apillar{s}', [(s * xw(BELT), BELT, 1.15), (s * xw(ROOF), ROOF - 0.02, 0.44)], 0.045, M['paint']))
    P(tube(f'bpillar{s}', [(s * xw(BELT), BELT, 0.06), (s * xw(ROOF), ROOF - 0.02, 0.06)], 0.05, M['trim']))
    P(tube(f'cpillar{s}', [(s * xw(BELT), BELT, CAB_R + 0.05), (s * xw(ROOF), ROOF - 0.02, CAB_R + 0.07)], 0.055, M['paint']))
    P(tube(f'sill_glass{s}', [(s * (xw(BELT) + 0.01), BELT + 0.01, 1.10), (s * (xw(BELT) + 0.01), BELT + 0.01, CAB_R + 0.08)], 0.015, M['trim']))
# glass panes
bm = bmesh.new()
def quad(a, b, c, d):
    vs = [bm.verts.new(G(*q)) for q in (a, b, c, d)]; bm.faces.new(vs)
for s in (1, -1):
    yb, yt = BELT + 0.03, ROOF - 0.05
    quad((s * xw(yb), yb, 1.10), (s * xw(yb), yb, 0.10), (s * xw(yt), yt, 0.10), (s * xw(yt), yt, 0.47))
    quad((s * xw(yb), yb, 0.02), (s * xw(yb), yb, CAB_R + 0.09), (s * xw(yt), yt, CAB_R + 0.10), (s * xw(yt), yt, 0.02))
quad((xw(BELT) - 0.04, BELT + 0.02, 1.13), (-xw(BELT) + 0.04, BELT + 0.02, 1.13), (-xw(ROOF) + 0.05, ROOF - 0.04, 0.46), (xw(ROOF) - 0.05, ROOF - 0.04, 0.46))
quad((xw(BELT) - 0.06, BELT + 0.05, CAB_R + 0.02), (xw(ROOF) - 0.06, ROOF - 0.06, CAB_R + 0.04), (-xw(ROOF) + 0.06, ROOF - 0.06, CAB_R + 0.04), (-xw(BELT) + 0.06, BELT + 0.05, CAB_R + 0.02))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
glass = obj_from_bm('glass', bm, M['glass'])
# --- fender flares ---
for s in (1, -1):
    for z in (ZF, ZR): P(arch_flare(f'flare{s}{z}', z, s, AR, W, M['flare'], y0=AY, wband=0.13, depth=0.10))
# --- bed: sides, front wall, tailgate, tan top rails ---
L = CAB_R + RR; CZ = (CAB_R - RR) / 2
for s in (1, -1):
    P(box(f'bedside{s}', 0.06, BEDTOP - BED, L, s * (W / 2 - 0.03), (BEDTOP + BED) / 2, CZ, M['paint'], bevel=0.012))
    P(box(f'bedrail{s}', 0.13, 0.05, L + 0.02, s * (W / 2 - 0.05), BEDTOP + 0.02, CZ, M['rail'], bevel=0.012))
P(box('bedwall', W - 0.1, BEDTOP - BED, 0.05, 0, (BEDTOP + BED) / 2, CAB_R - 0.03, M['paint']))
P(box('bedfloor', W - 0.12, 0.03, L - 0.05, 0, BED + 0.01, CZ, M['trim'], bevel=0))
P(box('tailgate', W - 0.02, BEDTOP - 0.80, 0.07, 0, (BEDTOP + 0.80) / 2, -RR + 0.035, M['paint'], bevel=0.015))
P(box('bedrear_floor', W - 0.12, 0.05, 0.55, 0, BED - 0.02, -RR + 0.30, M['trim'], bevel=0))
P(box('rear_valance', W - 0.30, 0.08, 0.05, 0, 0.84, -RR + 0.06, M['black'], bevel=0.01))
P(box('tailgate_rail', W, 0.05, 0.13, 0, BEDTOP + 0.02, -RR + 0.06, M['rail'], bevel=0.012))
# --- front end: grille, lights, bumper ---
P(box('grille', 1.30, 0.26, 0.05, 0, 0.98, F + 0.02, M['black'], bevel=0.01))
for k in range(5): P(box(f'slat{k}', 1.26, 0.018, 0.02, 0, 0.88 + k * 0.05, F + 0.045, M['trim'], bevel=0))
for s in (1, -1):
    P(box(f'headlamp{s}', 0.34, 0.07, 0.05, s * 0.73, 1.10, F - 0.02, M['head'], bevel=0.015))
    P(box(f'drl{s}', 0.30, 0.018, 0.03, s * 0.73, 1.05, F, M['amber'], bevel=0))
    P(box(f'mirror{s}', 0.07, 0.17, 0.22, s * 1.07, 1.52, 1.0, M['trim'], bevel=0.02)); P(box(f'mirrorarm{s}', 0.12, 0.03, 0.05, s * 0.99, 1.45, 1.02, M['trim'], bevel=0))
    P(box(f'fog{s}', 0.12, 0.07, 0.04, s * 0.70, 0.74, F + 0.10, M['head'], bevel=0.01))
P(box('bumper', W + 0.06, 0.24, 0.24, 0, 0.75, F + 0.06, M['trim'], bevel=0.05, segs=3))
P(box('skid', 1.2, 0.03, 0.6, 0, 0.55, F - 0.25, M['alu'], bevel=0.01))
# --- rear: LED tail lights, plate area, tube bumper and prerunner bars, twin exhausts ---
for s in (1, -1):
    P(box(f'tail_h{s}', 0.52, 0.13, 0.05, s * 0.66, 1.29, -RR - 0.01, M['smoke'], bevel=0.015))
    P(box(f'tail_hl{s}', 0.48, 0.025, 0.02, s * 0.66, 1.31, -RR - 0.04, M['tail'], bevel=0))
    P(box(f'tail_v{s}', 0.10, 0.36, 0.05, s * 0.92, 1.10, -RR - 0.01, M['smoke'], bevel=0.015))
    P(box(f'tail_vl{s}', 0.025, 0.32, 0.02, s * 0.92, 1.10, -RR - 0.04, M['tail'], bevel=0))
cage = []
HZ, TOP, RZ = CAB_R - 0.10, 2.12, -RR + 0.16
for s in (1, -1):
    cage.append(tube(f'hoop{s}', [(s * 0.82, BED, HZ), (s * 0.82, TOP - 0.1, HZ), (s * 0.70, TOP, HZ)], 0.024, M['paint']))
    cage.append(tube(f'back{s}', [(s * 0.74, TOP - 0.01, HZ), (s * 0.78, BEDTOP + 0.06, RZ)], 0.024, M['paint']))
    cage.append(tube(f'pre{s}', [(s * 0.78, BEDTOP + 0.06, RZ), (s * 0.80, 1.0, -RR - 0.08), (s * 0.86, 0.66, -RR - 0.24)], 0.024, M['paint']))
    cage.append(tube(f'bumpleg{s}', [(s * 0.86, 0.66, -RR - 0.24), (s * 0.55, 0.62, -RR + 0.12)], 0.022, M['paint']))
    cage.append(tube(f'mid{s}', [(s * 0.82, 1.62, HZ), (s * 0.79, 1.52, RZ + 0.2)], 0.02, M['paint']))
cage.append(tube('hooptop', [(0.70, TOP, HZ), (-0.70, TOP, HZ)], 0.024, M['paint']))
cage.append(tube('x1', [(0.74, TOP - 0.01, HZ), (-0.78, BEDTOP + 0.06, RZ)], 0.02, M['paint']))
cage.append(tube('x2', [(-0.74, TOP - 0.01, HZ), (0.78, BEDTOP + 0.06, RZ)], 0.02, M['paint']))
cage.append(tube('rearbar', [(0.78, BEDTOP + 0.06, RZ), (-0.78, BEDTOP + 0.06, RZ)], 0.024, M['paint']))
cage.append(tube('bumper_r', [(0.86, 0.66, -RR - 0.24), (-0.86, 0.66, -RR - 0.24)], 0.026, M['paint']))
# inner cage visible through the side glass (red)
for s in (1, -1):
    cage.append(tube(f'in{s}', [(s * 0.80, BELT - 0.2, CAB_R + 0.2), (s * 0.78, ROOF - 0.08, CAB_R + 0.2), (s * 0.80, ROOF - 0.1, 0.40), (s * 0.84, BELT, 1.05)], 0.02, M['red']))
cage.append(tube('in_x', [(0.78, ROOF - 0.08, CAB_R + 0.2), (-0.78, ROOF - 0.08, CAB_R + 0.2)], 0.02, M['red']))
cage.append(tube('in_d', [(0.78, ROOF - 0.08, CAB_R + 0.2), (-0.80, BELT - 0.2, CAB_R + 0.2)], 0.018, M['red']))
# four round lamps on the hoop
for k in range(4):
    x = -0.57 + k * 0.38; ly = TOP + 0.19
    P(cyl(f'lamp{k}', 0.14, 0.16, (x, ly, HZ + 0.02), 'z', M['black'], 20, 0.12))
    P(cyl(f'lens{k}', 0.12, 0.01, (x, ly, HZ + 0.105), 'z', M['head'], 20))
    P(cyl(f'lampstem{k}', 0.018, 0.12, (x, TOP + 0.07, HZ), 'y', M['black'], 8))
# exhausts out of the back
for s in (1, -1):
    cage.append(tube(f'exh{s}', [(s * 0.40, 1.12, -1.95), (s * 0.34, 0.74, -RR + 0.45), (s * 0.30, 0.70, -RR + 0.05), (s * 0.24, 0.66, -RR - 0.40)], 0.062, M['steel']))
    P(cyl(f'exhtip{s}', 0.07, 0.10, (s * 0.24, 0.66, -RR - 0.42), 'z', M['black'], 16, 0.07))
# radiator and a V8 in the bed
P(box('rad_frame', 0.12, 0.58, 0.64, 0.52, BED + 0.33, CAB_R - 0.42, M['alu'], bevel=0.01))
for k in range(10): P(box(f'fin{k}', 0.13, 0.50, 0.012, 0.52, BED + 0.33, CAB_R - 0.68 + k * 0.058, M['steel'], bevel=0))
EZ = (CAB_R - RR) / 2 - 0.05
P(box('block', 0.48, 0.34, 0.72, 0, BED + 0.19, EZ, M['black'], bevel=0.03))
for s in (1, -1):
    o = box(f'valvecover{s}', 0.17, 0.10, 0.68, s * 0.22, BED + 0.42, EZ, M['red'], bevel=0.03, rot=(0, 0, s * 0.6)); P(o)
    for k in range(4): cage.append(tube(f'hdr{s}{k}', [(s * 0.28, BED + 0.30, EZ - 0.24 + k * 0.16), (s * 0.42, BED + 0.14, EZ - 0.24 + k * 0.16), (s * 0.42, BED + 0.10, EZ + 0.4)], 0.018, M['steel']))
P(box('intake', 0.28, 0.12, 0.52, 0, BED + 0.52, EZ, M['alu'], bevel=0.02))
for s in (1, -1): P(cyl(f'filter{s}', 0.09, 0.14, (s * 0.12, BED + 0.66, EZ + s * 0.12), 'y', M['red'], 16))
# interior: seats, dash, wheel (crew stays in the game code so the cockpit view can hide the driver)
for s in (1, -1):
    P(box(f'seat{s}', 0.48, 0.12, 0.48, s * 0.42, 0.98, 0.05, M['seat'], bevel=0.03)); P(box(f'seatback{s}', 0.48, 0.7, 0.12, s * 0.42, 1.36, -0.22, M['seat'], bevel=0.04))
P(box('rearbench', 1.6, 0.14, 0.42, 0, 1.0, -0.62, M['seat'], bevel=0.03)); P(box('rearback', 1.6, 0.56, 0.12, 0, 1.3, -0.86, M['seat'], bevel=0.04))
P(box('dash', 1.72, 0.12, 0.34, 0, 1.38, 1.02, M['seat'], bevel=0.03))
# door handles
for s in (1, -1):
    for z in (0.95, -0.12): P(box(f'handle{s}{z}', 0.03, 0.035, 0.16, s * (W / 2 + 0.012), 1.22, z, M['trim'], bevel=0.008))
body_objs = parts + cage
body = join('saqr_body', body_objs)
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.convert(target='MESH')
# --- UVs: side faces project onto the livery bands, the tailgate onto its panel, everything else onto the graded strip ---
me = body.data; bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.verify()
pid = {m.name: i for i, m in enumerate(me.materials)}
AWp, AHp, SIDE_H = 2048, 1024, 352
for f in bm.faces:
    nrm = f.normal  # blender frame: x = game x, y = -game z, z = game y
    for l in f.loops:
        bx_, by_, bz_ = l.vert.co; gx, gy, gz = bx_, bz_, -by_
        if me.materials[f.material_index].name != 'paint':
            l[uv].uv = (1050 / AWp, 1 - (704 + (2.4 - min(max(gy, 0.4), 2.4)) / 2.0 * 320) / AHp); continue
        if abs(nrm.x) > 0.6 and 0.5 < gy < 1.5:
            vv = (1.45 - gy) / 0.90 * SIDE_H
            if nrm.x > 0: u = (2.62 - gz) / 5.24 * AWp; v = vv
            else: u = (gz + 2.62) / 5.24 * AWp; v = SIDE_H + vv
            l[uv].uv = (min(max(u, 1), AWp - 1) / AWp, 1 - min(max(v, 1), 2 * SIDE_H - 1) / AHp)
        elif nrm.y > 0.6 and gz < -2.5 and gy < 1.46:   # tailgate face (blender +y = game -z = rear)
            u = (0.98 - gx) / 1.96 * 1024; v = 704 + (1.42 - gy) / 0.62 * 320
            l[uv].uv = (min(max(u, 1), 1023) / AWp, 1 - min(max(v, 705), 1023) / AHp)
        else:
            l[uv].uv = (1050 / AWp, 1 - (704 + (2.4 - min(max(gy, 0.4), 2.4)) / 2.0 * 320) / AHp)
bm.to_mesh(me); bm.free()
# a second UV set for the baked ambient occlusion
me.uv_layers[0].name = 'UVMap'
ao_uv = me.uv_layers.new(name='AO')
me.uv_layers.active = ao_uv
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
me.uv_layers.active = me.uv_layers['UVMap']
stats = {'body_tris': tris(body), 'glass_tris': tris(glass)}
json.dump(stats, open(f'{OUT}/saqr_build.json', 'w'))
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/saqr_stage1.blend')
print('STAGE1', json.dumps(stats))
