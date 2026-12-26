"""A mustache, by particle hair, not a modelled mesh -- the free MPFB system-assets pack has no
facial-hair mesh. Uses the body's own 'lips' vertex group to find the upper-lip boundary, then
restricts hair emission to a Mustache vertex group covering the philtrum/upper-lip strip."""
import bpy


def add_mustache(body, color=(.06, .04, .03), length=.007, seed=7):
    me = body.data
    lips = body.vertex_groups.get("lips")
    if lips is None:
        raise RuntimeError("Body has no 'lips' vertex group")
    lidx = lips.index
    lip_top_z = max(v.co.z for v in me.vertices
                     for ge in v.groups if ge.group == lidx and ge.weight > .3)
    lip_x = [v.co.x for v in me.vertices for ge in v.groups if ge.group == lidx and ge.weight > .3]
    xmin, xmax = min(lip_x), max(lip_x)
    xpad = (xmax - xmin) * .08

    must = body.vertex_groups.new(name="Mustache")
    for v in me.vertices:
        if (lip_top_z) <= v.co.z <= (lip_top_z + .009) and \
           (xmin - xpad) <= v.co.x <= (xmax + xpad) and \
           v.normal.y < -.7:
            must.add([v.index], 1.0, "REPLACE")

    ps_mod = body.modifiers.new("Mustache", "PARTICLE_SYSTEM")
    ps = ps_mod.particle_system
    ps.vertex_group_density = "Mustache"
    settings = ps.settings
    settings.type = "HAIR"
    settings.count = 250
    settings.hair_length = length
    settings.hair_step = 3
    settings.child_type = "INTERPOLATED"
    settings.rendered_child_count = 6
    settings.child_length = .85
    settings.child_radius = .0006
    settings.clump_factor = .25
    settings.roughness_endpoint = .01
    settings.use_advanced_hair = True
    settings.brownian_factor = 0
    settings.root_radius = .3
    settings.tip_radius = .05
    settings.radius_scale = .01
    ps.seed = seed

    mat = bpy.data.materials.new("mustache_mat")
    mat.use_nodes = True
    p = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = .55
    body.data.materials.append(mat)
    settings.material = len(body.data.materials)
    return ps
