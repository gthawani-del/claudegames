"""Build an MPFB body + cmu_mb skeleton from a character.json. Grey only: no skin, eyes, hair or clothes
(that is step A2.2 onward, not needed for the movement tests in Part C)."""
import importlib
import sys


def _mpfb(module, key):
    """MPFB is an extension, so its package path is only known at run time."""
    for name in list(sys.modules):
        if name.endswith(module):
            m = importlib.import_module(name)
            if hasattr(m, key):
                return getattr(m, key)
    raise RuntimeError("MPFB is not enabled: missing " + module)


def enable_mpfb():
    import bpy
    for name in ("bl_ext.blender_org.mpfb", "bl_ext.user_default.mpfb"):
        try:
            bpy.ops.preferences.addon_enable(module=name)
            return
        except Exception:
            pass
    raise RuntimeError("MPFB extension not installed")


def build_grey(character):
    """character: the dict from a character.json file (its "body" and "rig" keys). Returns (human, rig)."""
    enable_mpfb()
    HumanService = _mpfb("mpfb.services.humanservice", "HumanService")
    TargetService = _mpfb("mpfb.services.targetservice", "TargetService")
    HumanObjectProperties = _mpfb("mpfb.entities.objectproperties", "HumanObjectProperties")

    human = HumanService.create_human()
    for k, v in character["body"].items():
        HumanObjectProperties.set_value(k, v, entity_reference=human)
    TargetService.reapply_macro_details(human)

    rig = HumanService.add_builtin_rig(human, character.get("rig", "cmu_mb"))
    rig = rig or human.parent
    return human, rig
