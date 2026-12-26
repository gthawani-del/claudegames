# Stage 2: wheel, baked AO, glTF export, offline Cycles comparison render.
import bpy, bmesh, math, sys, json, os
sys.path.insert(0, '/tmp/bl'); from kit import *
OUT = os.environ.get('OUT', '/tmp/bl/out'); NAME = os.environ.get('TRUCK', 'saqr')
bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{NAME}_stage1.blend')
body = bpy.data.objects[f'{NAME}_body']; glass = bpy.data.objects['glass']
WHEEL_R = 0.44; HALFW = 0.16; TRACK = 0.88; ZF, ZR = float(os.environ.get('ZF', 1.62)), float(os.environ.get('ZR', -1.55))
mt = mat('tyre', (0.025, 0.024, 0.023), 0.92); mr = mat('rim', (0.035, 0.036, 0.038), 0.45, 0.6)
# --- wheel: lathed tyre carcass + tread and shoulder blocks + ten-spoke rim with a bolted lip ---
def wheel():
    bm = bmesh.new()
    prof = [(0.26, -HALFW), (0.35, -HALFW - 0.012), (WHEEL_R - 0.035, -HALFW), (WHEEL_R, -HALFW + 0.045), (WHEEL_R, HALFW - 0.045), (WHEEL_R - 0.035, HALFW), (0.35, HALFW + 0.012), (0.26, HALFW)]
    N = 36; rings = []
    for k in range(N):
        a = 2 * math.pi * k / N; rings.append([bm.verts.new((x, math.cos(a) * r, math.sin(a) * r)) for r, x in prof])
    for k in range(N):
        A, B = rings[k], rings[(k + 1) % N]
        for i in range(len(prof) - 1): bm.faces.new([A[i], B[i], B[i + 1], A[i + 1]])
    def block(cx, cy, cz, sx, sy, sz, ang):
        r = bmesh.ops.create_cube(bm, size=1)['verts']
        for v in r:
            x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz + cz
            v.co = (cx + x, y * math.cos(ang) - z * math.sin(ang), y * math.sin(ang) + z * math.cos(ang))
    for k in range(24):
        for row in (-1, 1):
            ang = 2 * math.pi * (k + (0.5 if row > 0 else 0)) / 24
            block(row * 0.075, 0, WHEEL_R + 0.006, 0.15, 0.10, 0.045, ang)
            block(row * (HALFW + 0.004), 0, WHEEL_R - 0.05, 0.03, 0.08, 0.07, ang)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    tyre = obj_from_bm('tyre', bm, mt, smooth=True)
    bm = bmesh.new()
    def ring(r0, r1, x0, x1, n=28):
        vs = []
        for k in range(n):
            a = 2 * math.pi * k / n; vs.append([bm.verts.new((x, math.cos(a) * r, math.sin(a) * r)) for r, x in ((r0, x0), (r1, x0), (r1, x1), (r0, x1))])
        for k in range(n):
            A, B = vs[k], vs[(k + 1) % n]
            for i in range(4): bm.faces.new([A[i], B[i], B[(i + 1) % 4], A[(i + 1) % 4]])
    ring(0.245, 0.27, -0.10, 0.11)          # barrel and lip
    ring(0.255, 0.285, 0.09, 0.125)         # beadlock ring
    ring(0.05, 0.085, 0.05, 0.13)           # hub
    for k in range(10):
        a = 2 * math.pi * k / 10
        r = bmesh.ops.create_cube(bm, size=1)['verts']
        for v in r:
            x, y, z = v.co.x * 0.035, v.co.y * 0.032, v.co.z * 0.17 + 0.165
            v.co = (x + 0.095, y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a))
    for k in range(16):
        a = 2 * math.pi * k / 16; r = bmesh.ops.create_cube(bm, size=1)['verts']
        for v in r: v.co = (v.co.x * 0.02 + 0.13, v.co.y * 0.014 + math.cos(a) * 0.27, v.co.z * 0.014 + math.sin(a) * 0.27)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rim = obj_from_bm('rim', bm, mr)
    w = join('wheel', [tyre, rim]); return w
proto = wheel()
wheels = []
for i, (x, z) in enumerate([(TRACK, ZF), (-TRACK, ZF), (TRACK, ZR), (-TRACK, ZR)]):
    o = proto if i == 0 else proto.copy()
    if i: o.data = proto.data; bpy.context.collection.objects.link(o)
    o.location = G(x, WHEEL_R, z); o.rotation_euler = (0, 0, 0 if x > 0 else math.pi); wheels.append(o)
# ground for occlusion and the render
bpy.ops.mesh.primitive_plane_add(size=60); ground = bpy.context.object; ground.name = 'ground'
gm = bpy.data.materials.new('sand'); gm.use_nodes = True; gp = gm.node_tree.nodes['Principled BSDF']
gp.inputs['Base Color'].default_value = (0.52, 0.40, 0.27, 1); gp.inputs['Roughness'].default_value = 0.95
nt = gm.node_tree; tn = nt.nodes.new('ShaderNodeTexNoise'); tn.inputs['Scale'].default_value = 60; bmp = nt.nodes.new('ShaderNodeBump'); bmp.inputs['Strength'].default_value = 0.25
nt.links.new(tn.outputs['Fac'], bmp.inputs['Height']); nt.links.new(bmp.outputs['Normal'], gp.inputs['Normal']); ground.data.materials.append(gm)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
# --- bake AO into the second UV set ---
aoimg = bpy.data.images.new(f'{NAME}_ao', 1024, 1024); aoimg.colorspace_settings.name = 'Non-Color'
tmp = []
for m in body.data.materials:
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = aoimg; uvn = m.node_tree.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'AO'
    m.node_tree.links.new(uvn.outputs['UV'], n.inputs['Vector']); m.node_tree.nodes.active = n; tmp.append((m, n, uvn))
sc.cycles.samples = 64; sc.render.bake.margin = 6
for o in bpy.context.selected_objects: o.select_set(False)
body.select_set(True); bpy.context.view_layer.objects.active = body
import time; t = time.time(); bpy.ops.object.bake(type='AO', uv_layer='AO'); bake_s = time.time() - t
aoimg.filepath_raw = f'{OUT}/{NAME}_ao.png'; aoimg.file_format = 'PNG'; aoimg.save()
# wire the AO into the glTF occlusion slot
grp = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
if not grp.interface.items_tree: grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
for m, n, uvn in tmp:
    g = m.node_tree.nodes.new('ShaderNodeGroup'); g.node_tree = grp
    sep = m.node_tree.nodes.new('ShaderNodeSeparateColor'); m.node_tree.links.new(n.outputs['Color'], sep.inputs['Color']); m.node_tree.links.new(sep.outputs['Red'], g.inputs['Occlusion'])
# --- export: body + glass in one GLB, the wheel prototype in another ---
def export(objs, path):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in objs: o.select_set(True)
    loc = [o.location.copy() for o in objs]
    if objs == [proto]: proto.location = (0, 0, 0); proto.rotation_euler = (0, 0, 0)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_texcoords=True, export_normals=True, export_vertex_color='NONE', export_image_format='JPEG', export_jpeg_quality=88)
    for o, l in zip(objs, loc): o.location = l
export([body, glass], f'{OUT}/{NAME}_body.glb')
export([proto], f'{OUT}/{NAME}_wheel.glb'); proto.location = G(TRACK, WHEEL_R, ZF)
# --- offline comparison render, roughly the photo's angle ---
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True; wn = world.node_tree
sky = wn.nodes.new('ShaderNodeTexSky')
for t_ in ('NISHITA', 'MULTIPLE_SCATTERING', 'SINGLE_SCATTERING'):
    try: sky.sky_type = t_; break
    except Exception: pass
try: sky.sun_elevation = math.radians(48); sky.sun_rotation = math.radians(-35)
except Exception: pass
wn.links.new(sky.outputs['Color'], wn.nodes['Background'].inputs['Color']); wn.nodes['Background'].inputs['Strength'].default_value = 0.12
bpy.ops.object.light_add(type='SUN'); sun = bpy.context.object; sun.data.energy = 3.2; sun.data.angle = math.radians(0.6)
sun.rotation_euler = (math.radians(42), 0, math.radians(-35))
cx, cy, cz = [float(v) for v in os.environ.get('CAM', '4.6,1.2,-6.9').split(',')]; tx, ty, tz = [float(v) for v in os.environ.get('TGT', '0.2,1.05,-0.4').split(',')]
bpy.ops.object.camera_add(location=G(cx, cy, cz)); cam = bpy.context.object; sc.camera = cam; cam.data.lens = float(os.environ.get('LENS', 26))
d = G(tx, ty, tz) - G(cx, cy, cz); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
sc.render.resolution_x, sc.render.resolution_y = 1050, 724; sc.cycles.samples = 48; sc.cycles.use_denoising = True
try: sc.view_settings.view_transform = os.environ.get('VT', 'Standard'); sc.view_settings.look = 'None'; sc.view_settings.exposure = float(os.environ.get('EXPO', -0.9))
except Exception: pass
sc.render.filepath = f'{OUT}/{NAME}_render.png'; t = time.time(); bpy.ops.render.render(write_still=True); rs = time.time() - t
st = json.load(open(f'{OUT}/{NAME}_build.json')); st.update(wheel_tris=tris(proto), ao_bake_s=round(bake_s, 1), render_s=round(rs, 1), total_tris_4_wheels=st['body_tris'] + st['glass_tris'] + 4 * tris(proto))
json.dump(st, open(f'{OUT}/{NAME}_build.json', 'w')); print('STAGE2', json.dumps(st))
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{NAME}_stage2.blend')
