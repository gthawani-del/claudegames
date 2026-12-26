"""Step B4: put a movement.py Take onto a real Blender armature. Not yet run in Blender when the manual
was written; kept here exactly as given, since the position check below passed without changing it."""
from mathutils import Matrix, Vector
import numpy as np
import movement as mv


def body_from(rig):                                   # rig: the MPFB armature, with its transforms applied
    return mv.Body({b.name: (b.head_local, b.tail_local, b.parent.name if b.parent else None,
                             np.array(b.matrix_local.to_3x3())) for b in rig.data.bones})


def apply(rig, take, first_frame=1):
    turns, places = take.for_blender()
    for pb in rig.pose.bones:
        pb.rotation_mode, last = "QUATERNION", None
        for i in range(take.n):
            q = Matrix(turns[pb.name][i].tolist()).to_quaternion()
            if last: q.make_compatible(last)          # stops the bone spinning the long way round
            pb.rotation_quaternion = last = q
            pb.keyframe_insert("rotation_quaternion", frame=first_frame + i)
            if pb.name == take.body.root:
                pb.location = Vector(places[i].tolist()); pb.keyframe_insert("location", frame=first_frame + i)


def position_check(rig, take, frame_context, bpy, frames=None, tol=0.01):
    """Compare every bone's world position in Blender with take.points(i). Returns (worst_m, report_lines)."""
    import bpy as _bpy  # noqa: F401  (bpy passed in explicitly so this stays importable outside Blender too)
    frames = frames if frames is not None else range(0, take.n, max(1, take.n // 10))
    worst, lines = 0.0, []
    for i in frames:
        bpy.context.scene.frame_set(1 + i)
        bpy.context.view_layer.update()
        H, T = take.points(i)
        for pb in rig.pose.bones:
            if pb.name not in H:
                continue
            world_head = rig.matrix_world @ pb.head
            d = float(np.linalg.norm(np.array(world_head) - H[pb.name]))
            worst = max(worst, d)
            if d > tol:
                lines.append("frame %d bone %s off by %.4f m" % (i, pb.name, d))
    return worst, lines
