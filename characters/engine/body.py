"""Build an MPFB body + cmu_mb skeleton from a character.json. build_grey() alone gives a grey body
with no skin, eyes, hair or clothes (all that Part C's movement tests need). build_face() adds a
real face on top, from the character.json "face" block, once that face has been approved on its own
(Stage 1 of the face-building method) -- clothes are a separate step, in dress.py."""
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


def build_face(human, character, mustache_module=None):
    """Add the character.json "face" block's skin/eyes/eyebrows/eyelashes/hair/mustache onto a grey
    body from build_grey(). Needs MPFB's free system-assets pack installed. mustache_module: pass
    the boxer's own mustache.py module to add the particle-hair mustache; omit to skip it."""
    face = character.get("face")
    if not face:
        return
    enable_mpfb()
    HumanService = _mpfb("mpfb.services.humanservice", "HumanService")
    AssetService = _mpfb("mpfb.services.assetservice", "AssetService")

    def asset(filename, folder, kind):
        if not filename:
            return
        path = AssetService.find_asset_absolute_path(filename, asset_subdir=folder)
        if not path:
            print("MISSING ASSET:", folder, filename)
            return
        HumanService.add_mhclo_asset(path, human, asset_type=kind)

    asset(face.get("eyes"), "eyes", "Eyes")
    asset(face.get("eyebrows"), "eyebrows", "Eyebrows")
    asset(face.get("eyelashes"), "eyelashes", "Eyelashes")
    asset(face.get("hair"), "hair", "Hair")

    skin_file = face.get("skin")
    if skin_file:
        skin = AssetService.find_asset_absolute_path(skin_file, asset_subdir="skins")
        if not skin:
            raise RuntimeError("Skin not found: " + skin_file)
        HumanService.set_character_skin(skin, human, skin_type="ENHANCED_SSS")

    if face.get("mustache") and mustache_module is not None:
        mustache_module.add_mustache(human)
