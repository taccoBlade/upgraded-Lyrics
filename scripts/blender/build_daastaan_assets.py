"""
Reproducible Blender 5.3 Asset Pipeline for GATEKEEP Theme: DAASTAAN (Round 2 Craft Pass)
Generates a physically scaled Rajput-Mughal moonlit palace courtyard in 3D,
renders multi-layer color + Z-depth plates (desktop 16:9, authored mobile 9:16),
generates a mathematically exact antialiased 8-fold SDF jaali rosette mask,
and renders the Udaipur/Pichola-inspired secret MEHFIL lakeside city vista.

Usage (headless):
  blender --background --python scripts/blender/build_daastaan_assets.py -- --out assets/blender/renders --preview assets/blender/renders/daastaan-preview.png --blend assets/blender/daastaan_courtyard.blend
"""

import os
import sys
import math
import random
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

# ---------------------------------------------------------------------------
# CLI Argument Parsing
# ---------------------------------------------------------------------------
argv = sys.argv
if "--" in argv:
    argv = argv[argv.index("--") + 1:]
else:
    argv = []

def get_arg(flag, default):
    if flag in argv:
        idx = argv.index(flag)
        if idx + 1 < len(argv):
            return argv[idx + 1]
    return default

OUT_DIR = os.path.abspath(get_arg("--out", "assets/blender/renders"))
PREVIEW_OUT = os.path.abspath(get_arg("--preview", "assets/blender/renders/daastaan-preview.png"))
BLEND_OUT = os.path.abspath(get_arg("--blend", "assets/blender/daastaan_courtyard.blend"))
SAMPLES = int(get_arg("--samples", "64"))
MEHFIL_SAMPLES = int(get_arg("--mehfil-samples", "64"))
SKIP_DEPTH = get_arg("--skip-depth", "0") == "1"
ONLY_MEHFIL = get_arg("--only-mehfil", "0") == "1"
ONLY_JAALI = get_arg("--only-jaali", "0") == "1"

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)
os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)

rng = random.Random(1857)

# ---------------------------------------------------------------------------
# Scene Cleanup & Render Setup (Cycles GPU / CUDA with CPU fallback)
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def configure_cycles(samples=64):
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'GPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'CUDA'
        prefs.get_devices()
        gpu_found = False
        for d in prefs.devices:
            if d.type == 'CUDA':
                d.use = True
                gpu_found = True
            else:
                d.use = False
        if not gpu_found:
            scene.cycles.device = 'CPU'
    except Exception:
        scene.cycles.device = 'CPU'

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.035
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 3
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.sample_clamp_indirect = 5.0

    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        try:
            scene.view_settings.look = 'AgX - High Contrast'
        except Exception:
            pass
    scene.view_settings.exposure = 0.16
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'

configure_cycles(SAMPLES)

# ---------------------------------------------------------------------------
# Collections
# ---------------------------------------------------------------------------
def make_col(name, parent=None):
    c = bpy.data.collections.new(name)
    if parent is None:
        scene.collection.children.link(c)
    else:
        parent.children.link(c)
    return c

col_courtyard = make_col("Courtyard")
col_jaali = make_col("Jaali")
col_lamps = make_col("Lamps")
col_distant = make_col("DistantPalace")
col_mehfil = make_col("MehfilLakeWorld")
col_lights = make_col("Lights")

def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj

def new_mesh_obj(name, bm, mat, col, smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    return link_obj(obj, col)

def bevel_edges(bm, width=0.015, segments=2):
    try:
        if bm.edges:
            bmesh.ops.bevel(
                bm,
                geom=list(bm.edges),
                offset=width,
                segments=segments,
                affect='EDGES',
                clamp_overlap=True,
            )
    except Exception:
        pass

# ---------------------------------------------------------------------------
# Procedural Physically-Based Materials (Softened Weathering, Zero CG Stripes)
# ---------------------------------------------------------------------------
def build_sandstone_mat(
    name,
    base_dark,
    base_light,
    rough_base=0.74,
    scale=3.8,
    bump_str=0.18,
    use_courses=True,
    course_mix=0.28,
):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Macro cloud-like weathering noise
    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = scale * 0.65
    n_macro.inputs["Detail"].default_value = 9.0
    n_macro.inputs["Roughness"].default_value = 0.64

    # Vertical monsoon rain-streak weathering
    streak_map = nt.nodes.new("ShaderNodeMapping")
    streak_map.inputs["Scale"].default_value = (1.6, 1.6, 0.32)
    n_streak = nt.nodes.new("ShaderNodeTexNoise")
    n_streak.inputs["Scale"].default_value = scale * 1.15
    n_streak.inputs["Detail"].default_value = 6.0
    n_streak.inputs["Roughness"].default_value = 0.62

    # Fine sandstone mineral grain
    n_grain = nt.nodes.new("ShaderNodeTexNoise")
    n_grain.inputs["Scale"].default_value = scale * 10.5
    n_grain.inputs["Detail"].default_value = 7.0
    n_grain.inputs["Roughness"].default_value = 0.72

    # Base warm-to-cool mineral ramp (organic stone variation without horizontal stripes)
    stone_ramp = nt.nodes.new("ShaderNodeValToRGB")
    stone_ramp.color_ramp.elements[0].position = 0.25
    stone_ramp.color_ramp.elements[0].color = (*base_dark, 1.0)
    stone_ramp.color_ramp.elements[1].position = 0.78
    stone_ramp.color_ramp.elements[1].color = (*base_light, 1.0)

    streak_ramp = nt.nodes.new("ShaderNodeValToRGB")
    streak_ramp.color_ramp.elements[0].position = 0.30
    streak_ramp.color_ramp.elements[0].color = (0.72, 0.68, 0.66, 1.0)
    streak_ramp.color_ramp.elements[1].position = 0.76
    streak_ramp.color_ramp.elements[1].color = (1.06, 1.02, 0.98, 1.0)

    mix_base = nt.nodes.new("ShaderNodeMix")
    mix_base.data_type = 'RGBA'
    mix_base.blend_type = 'MULTIPLY'
    mix_base.inputs["Factor"].default_value = 0.55

    nt.links.new(tc.outputs["Object"], n_macro.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], streak_map.inputs["Vector"])
    nt.links.new(streak_map.outputs["Vector"], n_streak.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], n_grain.inputs["Vector"])
    nt.links.new(n_macro.outputs["Fac"], stone_ramp.inputs["Fac"])
    nt.links.new(n_streak.outputs["Fac"], streak_ramp.inputs["Fac"])
    nt.links.new(stone_ramp.outputs["Color"], mix_base.inputs["A"])
    nt.links.new(streak_ramp.outputs["Color"], mix_base.inputs["B"])

    color_out = mix_base.outputs["Result"]
    height_bump_node = None

    if use_courses:
        # Very subtle softly warped ashlar courses so walls have heritage scale without banded stripes
        warp_mix = nt.nodes.new("ShaderNodeMix")
        warp_mix.data_type = 'VECTOR'
        warp_mix.inputs["Factor"].default_value = 0.032

        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Rotation"].default_value = (math.pi * 0.5, 0.0, 0.0)

        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.offset = 0.5
        brick.inputs["Scale"].default_value = 1.45
        brick.inputs["Mortar Size"].default_value = 0.0055
        brick.inputs["Mortar Smooth"].default_value = 0.72
        brick.inputs["Brick Width"].default_value = 1.65
        brick.inputs["Row Height"].default_value = 0.58
        # Narrow color spread between blocks prevents high-contrast horizontal banding
        mid = tuple((base_dark[i] + base_light[i]) * 0.5 for i in range(3))
        c1 = tuple(mid[i] * 1.07 for i in range(3))
        c2 = tuple(mid[i] * 0.93 for i in range(3))
        brick.inputs["Color1"].default_value = (*c1, 1.0)
        brick.inputs["Color2"].default_value = (*c2, 1.0)
        brick.inputs["Mortar"].default_value = (
            base_dark[0] * 0.80,
            base_dark[1] * 0.78,
            base_dark[2] * 0.76,
            1.0,
        )

        course_blend = nt.nodes.new("ShaderNodeMix")
        course_blend.data_type = 'RGBA'
        course_blend.blend_type = 'MIX'
        course_blend.inputs["Factor"].default_value = course_mix

        nt.links.new(tc.outputs["Object"], warp_mix.inputs["A"])
        nt.links.new(n_macro.outputs["Color"], warp_mix.inputs["B"])
        nt.links.new(warp_mix.outputs["Result"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
        nt.links.new(color_out, course_blend.inputs["A"])
        nt.links.new(brick.outputs["Color"], course_blend.inputs["B"])
        color_out = course_blend.outputs["Result"]
        height_bump_node = brick.outputs["Fac"]

    # Ambient occlusion grime nestled into carvings & corbels
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 2
    ao.inputs["Distance"].default_value = 0.62

    ao_mix = nt.nodes.new("ShaderNodeMix")
    ao_mix.data_type = 'RGBA'
    ao_mix.blend_type = 'MULTIPLY'
    ao_mix.inputs["Factor"].default_value = 0.62

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.78
    r_map.inputs["To Min"].default_value = max(0.32, rough_base - 0.18)
    r_map.inputs["To Max"].default_value = min(0.96, rough_base + 0.14)

    bump_grain = nt.nodes.new("ShaderNodeBump")
    bump_grain.inputs["Strength"].default_value = bump_str * 0.58
    bump_grain.inputs["Distance"].default_value = 0.008
    nt.links.new(n_grain.outputs["Fac"], bump_grain.inputs["Height"])

    if height_bump_node is not None:
        bump_course = nt.nodes.new("ShaderNodeBump")
        bump_course.inputs["Strength"].default_value = bump_str * 0.42
        bump_course.inputs["Distance"].default_value = 0.012
        nt.links.new(height_bump_node, bump_course.inputs["Height"])
        nt.links.new(bump_grain.outputs["Normal"], bump_course.inputs["Normal"])
        nt.links.new(bump_course.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        nt.links.new(bump_grain.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(color_out, ao_mix.inputs["A"])
    nt.links.new(ao.outputs["Color"], ao_mix.inputs["B"])
    nt.links.new(ao_mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(n_macro.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Specular IOR Level"].default_value = 0.40
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_marble_floor_mat():
    mat = bpy.data.materials.new("DarkMoonMarble")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Fine aged stone slab seams — subtle, never thick black tile grid lines
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = 0.72
    brick.inputs["Mortar Size"].default_value = 0.0042
    brick.inputs["Mortar Smooth"].default_value = 0.76
    brick.inputs["Brick Width"].default_value = 1.25
    brick.inputs["Row Height"].default_value = 1.15
    brick.inputs["Color1"].default_value = (0.128, 0.122, 0.130, 1.0)
    brick.inputs["Color2"].default_value = (0.110, 0.106, 0.115, 1.0)
    brick.inputs["Mortar"].default_value = (0.086, 0.082, 0.089, 1.0)

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.8
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Distortion"].default_value = 1.55

    vein = nt.nodes.new("ShaderNodeValToRGB")
    vein.color_ramp.elements[0].position = 0.40
    vein.color_ramp.elements[0].color = (0.82, 0.81, 0.80, 1.0)
    vein.color_ramp.elements[1].position = 0.72
    vein.color_ramp.elements[1].color = (1.32, 1.26, 1.18, 1.0)

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 0.56

    wet_map = nt.nodes.new("ShaderNodeMapRange")
    wet_map.inputs["From Min"].default_value = 0.28
    wet_map.inputs["From Max"].default_value = 0.74
    wet_map.inputs["To Min"].default_value = 0.08
    wet_map.inputs["To Max"].default_value = 0.32

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.035
    bump.inputs["Distance"].default_value = 0.005

    nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], vein.inputs["Fac"])
    nt.links.new(brick.outputs["Color"], mix.inputs["A"])
    nt.links.new(vein.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(noise.outputs["Fac"], wet_map.inputs["Value"])
    nt.links.new(wet_map.outputs["Result"], bsdf.inputs["Roughness"])
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Coat Weight"].default_value = 0.42
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_water_mat(name="ReflectivePoolWater", wave_scale=9.5, bump_str=0.025):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = wave_scale
    n.inputs["Detail"].default_value = 5.0
    n.inputs["Roughness"].default_value = 0.45

    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (0.58, 2.85, 1.0)  # horizontal stretched moonlight ripples

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_str
    bump.inputs["Distance"].default_value = 0.015

    bsdf.inputs["Base Color"].default_value = (0.006, 0.014, 0.030, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.048
    bsdf.inputs["Specular IOR Level"].default_value = 0.92
    bsdf.inputs["IOR"].default_value = 1.333
    bsdf.inputs["Metallic"].default_value = 0.22

    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], n.inputs["Vector"])
    nt.links.new(n.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_brass_mat(hammered=False):
    mat = bpy.data.materials.new("HammeredAntiqueBrass" if hammered else "AntiqueBrass")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 18.0
    n.inputs["Detail"].default_value = 6.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (0.28, 0.18, 0.085, 1.0)
    ramp.color_ramp.elements[1].position = 0.70
    ramp.color_ramp.elements[1].color = (0.86, 0.64, 0.30, 1.0) if hammered else (0.76, 0.56, 0.27, 1.0)

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.18 if hammered else 0.24
    r_map.inputs["To Max"].default_value = 0.40 if hammered else 0.46

    nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
    nt.links.new(n.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(n.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.96

    if hammered:
        vor = nt.nodes.new("ShaderNodeTexVoronoi")
        vor.feature = 'SMOOTH_F1'
        vor.inputs["Scale"].default_value = 34.0
        vor.inputs["Smoothness"].default_value = 0.35
        vor.inputs["Randomness"].default_value = 0.85
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.14
        bump.inputs["Distance"].default_value = 0.008
        nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
        nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_emission_mat(name, color, strength):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Roughness"].default_value = 0.25
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_silk_curtain_mat():
    mat = bpy.data.materials.new("MaroonSilkCurtain")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.24, 0.045, 0.068, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.48
    bsdf.inputs["Sheen Weight"].default_value = 0.65
    bsdf.inputs["Alpha"].default_value = 0.72
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def build_petal_mat(name, color):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.48
    bsdf.inputs["Subsurface Weight"].default_value = 0.35
    return mat

def build_wood_mat():
    mat = bpy.data.materials.new("DarkTeakWood")
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.125, 0.068, 0.038, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Specular IOR Level"].default_value = 0.62
    return mat

def build_haze_ridge_mat(name, color, mist_color, mist_strength):
    """Atmospheric perspective ridge shader: soft indigo mist glow simulating night scattering."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*mist_color, 1.0)
    ramp.color_ramp.elements[1].position = 0.68
    ramp.color_ramp.elements[1].color = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.96
    bsdf.inputs["Emission Strength"].default_value = mist_strength
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

# Courtyard & shared materials
mat_sandstone = build_sandstone_mat(
    "WeatheredSandstone", (0.135, 0.092, 0.074), (0.265, 0.178, 0.138),
    rough_base=0.74, scale=3.6, bump_str=0.16, use_courses=True, course_mix=0.22,
)
mat_sandstone_pillar = build_sandstone_mat(
    "MonolithicSandstone", (0.140, 0.095, 0.076), (0.275, 0.184, 0.142),
    rough_base=0.70, scale=3.9, bump_str=0.15, use_courses=False,
)
mat_sandstone_dark = build_sandstone_mat(
    "ShadowSandstone", (0.068, 0.048, 0.042), (0.138, 0.095, 0.078),
    rough_base=0.80, scale=3.4, bump_str=0.14, use_courses=False,
)
mat_marble_coping = build_sandstone_mat(
    "CarvedPaleMarble", (0.30, 0.27, 0.24), (0.46, 0.41, 0.36),
    rough_base=0.42, scale=2.4, bump_str=0.07, use_courses=False,
)
mat_floor = build_marble_floor_mat()
mat_water = build_water_mat("PoolWater", wave_scale=8.0, bump_str=0.020)
mat_lake = build_water_mat("MehfilLake", wave_scale=17.0, bump_str=0.032)
mat_brass = build_brass_mat(hammered=False)
mat_urli_brass = build_brass_mat(hammered=True)
mat_flame = build_emission_mat("DiyaFlame", (1.0, 0.48, 0.12), 5.6)
mat_flame_dim = build_emission_mat("DiyaFlameDim", (1.0, 0.36, 0.08), 2.8)
mat_lantern_glass = build_emission_mat("LanternGlow", (1.0, 0.56, 0.20), 5.2)
mat_city_warm = build_emission_mat("CityWindowWarm", (1.0, 0.60, 0.20), 2.8)
mat_city_soft = build_emission_mat("CityWindowSoft", (1.0, 0.48, 0.14), 1.25)
mat_city_ember = build_emission_mat("CityWindowEmber", (0.95, 0.34, 0.08), 0.65)
mat_distant_stone = build_sandstone_mat(
    "DistantHaveliStone", (0.048, 0.058, 0.088), (0.105, 0.118, 0.156),
    rough_base=0.86, scale=1.8, bump_str=0.05, use_courses=False,
)
mat_palace_marble = build_sandstone_mat(
    "LakePalaceMarble", (0.18, 0.19, 0.22), (0.31, 0.30, 0.32),
    rough_base=0.58, scale=2.2, bump_str=0.04, use_courses=False,
)
mat_curtain = build_silk_curtain_mat()
mat_petal_rose = build_petal_mat("RosePetal", (0.48, 0.085, 0.115))
mat_petal_marigold = build_petal_mat("MarigoldPetal", (0.82, 0.44, 0.12))
mat_wood = build_wood_mat()
mat_dark_arch = build_emission_mat("DarkRecessedArch", (0.012, 0.015, 0.025), 0.0)

# ---------------------------------------------------------------------------
# Architectural Geometry Builders (bmesh)
# ---------------------------------------------------------------------------
def add_box(bm, center, size):
    mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)

def add_cyl(bm, center, r_bottom, r_top, height, segs=12, rot_euler=None):
    m = Matrix.Translation(Vector(center))
    if rot_euler:
        m = m @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r_bottom,
        radius2=r_top,
        depth=height,
        matrix=m,
    )

def make_mughal_pillar(name, x, y, base_z=0.0, shaft_h=3.55, radius=0.29, col=col_courtyard, mat=mat_sandstone_pillar):
    """Octagonal lotus-base Rajput-Mughal column with carved bands & bracketed capital."""
    bm = bmesh.new()
    add_box(bm, (x, y, base_z + 0.11), (radius * 2.95, radius * 2.95, 0.22))
    add_box(bm, (x, y, base_z + 0.27), (radius * 2.55, radius * 2.55, 0.10))
    add_cyl(bm, (x, y, base_z + 0.45), radius * 1.24, radius * 0.96, 0.28, segs=12)
    add_cyl(bm, (x, y, base_z + 0.62), radius * 1.08, radius * 1.02, 0.08, segs=8)
    sh_center = base_z + 0.66 + shaft_h * 0.5
    add_cyl(bm, (x, y, sh_center), radius * 0.96, radius * 0.87, shaft_h, segs=8)
    for frac in (0.16, 0.72, 0.88):
        rz = base_z + 0.66 + shaft_h * frac
        add_cyl(bm, (x, y, rz), radius * 1.08, radius * 1.08, 0.11, segs=8)
    top_z = base_z + 0.66 + shaft_h
    add_cyl(bm, (x, y, top_z + 0.16), radius * 0.88, radius * 1.28, 0.32, segs=12)
    add_box(bm, (x, y, top_z + 0.38), (radius * 2.75, radius * 2.75, 0.14))
    for dx, dy, sx, sy in (
        (radius * 1.5, 0, radius * 1.15, radius * 0.58),
        (-radius * 1.5, 0, radius * 1.15, radius * 0.58),
        (0, radius * 1.5, radius * 0.58, radius * 1.15),
        (0, -radius * 1.5, radius * 0.58, radius * 1.15),
    ):
        add_box(bm, (x + dx, y + dy, top_z + 0.34), (sx, sy, 0.18))
        add_box(bm, (x + dx * 0.68, y + dy * 0.68, top_z + 0.20), (sx * 0.72, sy * 0.72, 0.14))
    bevel_edges(bm, width=0.012, segments=1)
    return new_mesh_obj(name, bm, mat, col, smooth=False)

def make_cusped_arch_spandrel(name, center, span, height, thickness, top_height, cusps=9, rot_z=0.0, col=col_courtyard, mat=mat_sandstone_pillar):
    """True extruded 3D Mughal multi-foil engrailed arch spandrel."""
    half = span * 0.5
    pts = []
    samples_per_cusp = 7
    for i in range(cusps):
        u0 = i / cusps
        u1 = (i + 1) / cusps
        for s in range(samples_per_cusp):
            u = u0 + (u1 - u0) * (s / samples_per_cusp)
            t = (u - 0.5) * 2.0
            x = t * half
            abs_t = abs(t)
            base_curve = math.pow(max(0.0, 1.0 - math.pow(abs_t, 1.55)), 0.72) * height
            ogee = math.exp(-abs_t * 5.0) * (height * 0.085)
            cusp_local = (s / samples_per_cusp) * math.pi
            lobe = math.sin(cusp_local) * (span * 0.036) * (0.6 + 0.4 * (1.0 - abs_t))
            nx = -t * 0.42
            nz = 0.90
            pts.append((x + nx * lobe, base_curve + ogee - nz * lobe))
    pts.append((half, 0.0))

    bm = bmesh.new()
    y0 = -thickness * 0.5
    y1 = thickness * 0.5
    top_z = max(height + 0.45, top_height)
    for i in range(len(pts) - 1):
        x0, z0 = pts[i]
        x1, z1 = pts[i + 1]
        v0 = bm.verts.new((x0, y0, z0))
        v1 = bm.verts.new((x1, y0, z1))
        v2 = bm.verts.new((x1, y0, top_z))
        v3 = bm.verts.new((x0, y0, top_z))
        v4 = bm.verts.new((x0, y1, z0))
        v5 = bm.verts.new((x1, y1, z1))
        v6 = bm.verts.new((x1, y1, top_z))
        v7 = bm.verts.new((x0, y1, top_z))
        bm.faces.new((v0, v1, v2, v3))
        bm.faces.new((v7, v6, v5, v4))
        bm.faces.new((v4, v5, v1, v0))
        bm.faces.new((v3, v2, v6, v7))
        if i == 0:
            bm.faces.new((v4, v0, v3, v7))
        if i == len(pts) - 2:
            bm.faces.new((v1, v5, v6, v2))

    add_box(bm, (0, 0, top_z + 0.09), (span + 0.48, thickness + 0.14, 0.18))
    for sx in (-1, 1):
        add_cyl(bm, (sx * half * 0.72, -thickness * 0.5 - 0.025, height * 0.90), 0.17, 0.13, 0.05, segs=12, rot_euler=(math.pi * 0.5, 0, 0))

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    obj = new_mesh_obj(name, bm, mat, col, smooth=False)
    obj.location = Vector(center)
    obj.rotation_euler = Euler((0, 0, rot_z), 'XYZ')
    return obj

def make_jaali_panel(name, center, width, height, thickness=0.11, cols=4, rows=4, rot_z=0.0, col=col_jaali, mat=mat_marble_coping):
    """Perforated 3D carved octagonal-star jaali lattice casting crisp moonlight geometry."""
    bm = bmesh.new()
    frame = 0.08
    add_box(bm, (0, 0, height * 0.5 - frame * 0.5), (width, thickness * 1.25, frame))
    add_box(bm, (0, 0, -height * 0.5 + frame * 0.5), (width, thickness * 1.25, frame))
    add_box(bm, (-width * 0.5 + frame * 0.5, 0, 0), (frame, thickness * 1.25, height))
    add_box(bm, (width * 0.5 - frame * 0.5, 0, 0), (frame, thickness * 1.25, height))

    cw = (width - frame * 2) / cols
    ch = (height - frame * 2) / rows
    bar = min(cw, ch) * 0.125

    for r in range(rows):
        for c in range(cols):
            cx = -width * 0.5 + frame + (c + 0.5) * cw
            cz = -height * 0.5 + frame + (r + 0.5) * ch
            diag_len = math.hypot(cw, ch)
            ang = math.atan2(ch, cw)
            for sign in (1, -1):
                m = (
                    Matrix.Translation((cx, 0, cz))
                    @ Euler((0, sign * ang, 0), 'XYZ').to_matrix().to_4x4()
                    @ Matrix.Diagonal((diag_len, thickness * 0.85, bar, 1.0))
                )
                bmesh.ops.create_cube(bm, size=1.0, matrix=m)
            # Continuous smooth circular collar torus-ring inside each rosette cell
            ring_r = min(cw, ch) * 0.255
            segs = 20
            for k in range(segs):
                a0 = k * (2 * math.pi / segs)
                a1 = (k + 1) * (2 * math.pi / segs)
                am = (a0 + a1) * 0.5
                mx = cx + math.cos(am) * ring_r
                mz = cz + math.sin(am) * ring_r
                seg_len = 2 * ring_r * math.sin(math.pi / segs) * 1.30
                m = (
                    Matrix.Translation((mx, 0, mz))
                    @ Euler((0, -am, 0), 'XYZ').to_matrix().to_4x4()
                    @ Matrix.Diagonal((bar * 0.84, thickness * 0.90, seg_len, 1.0))
                )
                bmesh.ops.create_cube(bm, size=1.0, matrix=m)

    obj = new_mesh_obj(name, bm, mat, col, smooth=False)
    obj.location = Vector(center)
    obj.rotation_euler = Euler((0, 0, rot_z), 'XYZ')
    return obj

def make_chhatri_dome(name, center, radius=0.95, col=col_distant, mat=mat_distant_stone, num_cols=6):
    """Slender Rajput pillared chhatri kiosk topped with fluted onion dome & brass finial."""
    cx, cy, cz = center
    bm = bmesh.new()
    add_box(bm, (cx, cy, cz + 0.16), (radius * 2.35, radius * 2.35, 0.32))
    col_h = radius * 1.75
    for k in range(num_cols):
        a = k * (2 * math.pi / num_cols)
        px = cx + math.cos(a) * radius * 0.82
        py = cy + math.sin(a) * radius * 0.82
        add_cyl(bm, (px, py, cz + 0.32 + col_h * 0.5), radius * 0.082, radius * 0.068, col_h, segs=6)
    eave_z = cz + 0.32 + col_h
    add_cyl(bm, (cx, cy, eave_z + 0.07), radius * 1.36, radius * 1.06, 0.19, segs=16)
    add_cyl(bm, (cx, cy, eave_z + 0.28), radius * 0.78, radius * 0.74, 0.26, segs=18)

    rings = 12
    segs = 22
    ring_verts = []
    dome_base = eave_z + 0.40
    dome_h = radius * 1.40
    for r_i in range(rings + 1):
        t = r_i / rings
        rr = radius * (0.76 + 0.21 * math.sin(t * math.pi * 0.92)) * math.pow(max(0.0, 1.0 - t), 0.58)
        if r_i == rings:
            rr = 0.02
        zz = dome_base + math.pow(t, 0.88) * dome_h
        verts = []
        for s_i in range(segs):
            a = s_i * (2 * math.pi / segs)
            verts.append(bm.verts.new((cx + math.cos(a) * rr, cy + math.sin(a) * rr, zz)))
        ring_verts.append(verts)
    for r_i in range(rings):
        for s_i in range(segs):
            sn = (s_i + 1) % segs
            bm.faces.new((ring_verts[r_i][s_i], ring_verts[r_i][sn], ring_verts[r_i + 1][sn], ring_verts[r_i + 1][s_i]))
    add_cyl(bm, (cx, cy, dome_base + dome_h + 0.18), 0.08, 0.015, 0.44, segs=8)
    bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=0.075, matrix=Matrix.Translation((cx, cy, dome_base + dome_h + 0.09)))
    return new_mesh_obj(name, bm, mat, col, smooth=True)

def make_jharokha(name, center, rot_z=0.0, scale=1.0, col=col_courtyard, mat=mat_sandstone_pillar):
    """Projecting Rajasthani jharokha balcony window with carved brackets & curved bangla roof."""
    bm = bmesh.new()
    w = 1.65 * scale
    d = 0.75 * scale
    add_box(bm, (0, -d * 0.5, 0.0), (w * 1.08, d, 0.16 * scale))
    for bx in (-0.6, -0.2, 0.2, 0.6):
        add_box(bm, (bx * scale, -d * 0.4, -0.22 * scale), (0.12 * scale, d * 0.8, 0.34 * scale))
        add_box(bm, (bx * scale, -d * 0.25, -0.45 * scale), (0.10 * scale, d * 0.5, 0.22 * scale))
    add_box(bm, (0, -d + 0.08 * scale, 0.42 * scale), (w, 0.14 * scale, 0.68 * scale))
    for px in (-w * 0.44, -w * 0.16, w * 0.16, w * 0.44):
        add_cyl(bm, (px, -d + 0.10 * scale, 1.32 * scale), 0.065 * scale, 0.055 * scale, 1.25 * scale, segs=8)
    roof_w = w * 1.28
    steps = 9
    for i in range(steps):
        t = (i / (steps - 1)) * 2.0 - 1.0
        drop = (t * t) * 0.24 * scale
        rx = t * roof_w * 0.46
        add_box(bm, (rx, -d * 0.52, 2.15 * scale - drop), (roof_w / steps * 1.18, d * 1.38, 0.26 * scale))
    add_cyl(bm, (0, -d * 0.52, 2.48 * scale), 0.06 * scale, 0.015 * scale, 0.38 * scale, segs=8)
    obj = new_mesh_obj(name, bm, mat, col, smooth=False)
    obj.location = Vector(center)
    obj.rotation_euler = Euler((0, 0, rot_z), 'XYZ')
    return obj

def build_flame_mat(name, core_col, edge_col, strength):
    """Soft oil-lamp flame gradient: warm amber outer body with subtle golden core (no white cone)."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[0].color = (*core_col, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.45)
    e_mid.color = (1.0, 0.52, 0.14, 1.0)
    ramp.color_ramp.elements[2].position = 0.92
    ramp.color_ramp.elements[2].color = (*edge_col, 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat

mat_flame_grad = build_flame_mat("DiyaFlameGrad", (1.0, 0.78, 0.36), (0.92, 0.28, 0.04), 5.8)
mat_flame_dim_grad = build_flame_mat("DiyaFlameDimGrad", (1.0, 0.64, 0.24), (0.82, 0.22, 0.03), 3.0)

def add_teardrop_flame(bm, fx, fy, fz, scale, dim=False):
    """Sculpted curved oil-lamp teardrop flame instead of a stiff linear triangle cone."""
    rings = 8
    segs = 10
    fh = (0.072 if dim else 0.105) * scale
    max_r = (0.019 if dim else 0.026) * scale
    vert_rings = []
    for ri in range(rings + 1):
        t = ri / rings
        # Rounded base swelling around t=0.28, tapering gracefully to a soft breeze-tilted tip
        r = max(0.002 * scale, max_r * math.sin(math.pow(t, 0.62) * math.pi) * (1.0 - 0.18 * t))
        drift_x = math.pow(t, 1.9) * 0.012 * scale
        z = fz + t * fh
        row = []
        for si in range(segs):
            a = si * (2.0 * math.pi / segs)
            row.append(bm.verts.new((fx + drift_x + math.cos(a) * r, fy + math.sin(a) * r, z)))
        vert_rings.append(row)
    for ri in range(rings):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((vert_rings[ri][si], vert_rings[ri][sn], vert_rings[ri + 1][sn], vert_rings[ri + 1][si]))
    bm.faces.new(vert_rings[-1])
    bm.faces.new(list(reversed(vert_rings[0])))

def make_diya(name, x, y, z, scale=1.0, light_energy=18.0, col=col_lamps, dim=False, yaw_offset=0.0):
    """Handcrafted brass diya oil lamp with sculpted curved teardrop flame and warm practical light."""
    bm_bowl = bmesh.new()
    add_cyl(bm_bowl, (0, 0, 0.025 * scale), 0.07 * scale, 0.13 * scale, 0.055 * scale, segs=16)
    add_cyl(bm_bowl, (0, 0, 0.055 * scale), 0.13 * scale, 0.115 * scale, 0.02 * scale, segs=16)
    dir_x = 1.0 if x < 0 else -1.0
    add_box(bm_bowl, (dir_x * 0.09 * scale, 0, 0.055 * scale), (0.08 * scale, 0.045 * scale, 0.028 * scale))
    bowl = new_mesh_obj(f"{name}_Bowl", bm_bowl, mat_brass, col, smooth=True)
    bowl.location = Vector((x, y, z))
    bowl.rotation_euler = Euler((0, 0, yaw_offset), 'XYZ')

    bm_flame = bmesh.new()
    fx = dir_x * 0.105 * scale
    add_teardrop_flame(bm_flame, fx, 0.0, 0.052 * scale, scale, dim=dim)
    fl = new_mesh_obj(f"{name}_Flame", bm_flame, mat_flame_dim_grad if dim else mat_flame_grad, col, smooth=True)
    fl.location = Vector((x, y, z))
    fl.rotation_euler = Euler((0, 0, yaw_offset), 'XYZ')

    ldata = bpy.data.lights.new(f"{name}_Light", type='POINT')
    ldata.color = (1.0, 0.50 if dim else 0.54, 0.14 if dim else 0.18)
    ldata.energy = light_energy
    ldata.shadow_soft_size = 0.09
    lobj = bpy.data.objects.new(f"{name}_Light", ldata)
    wx = x + math.cos(yaw_offset) * fx
    wy = y + math.sin(yaw_offset) * fx
    lobj.location = (wx, wy, z + 0.20 * scale)
    lobj.visible_glossy = False
    link_obj(lobj, col_lights if col != col_mehfil else col_mehfil)

def make_hanging_lantern(name, x, y, top_z, drop_len=1.85, scale=1.0, energy=58.0, col=col_lamps):
    """Pierced antique brass fanoos hanging lantern on fine rod chain."""
    lz = top_z - drop_len
    bm = bmesh.new()
    add_cyl(bm, (x, y, top_z - drop_len * 0.5), 0.014, 0.014, drop_len, segs=6)
    add_cyl(bm, (x, y, lz + 0.30 * scale), 0.22 * scale, 0.05 * scale, 0.24 * scale, segs=8)
    add_cyl(bm, (x, y, lz - 0.30 * scale), 0.06 * scale, 0.20 * scale, 0.20 * scale, segs=8)
    for k in range(6):
        a = k * (math.pi / 3.0)
        rx = x + math.cos(a) * 0.19 * scale
        ry = y + math.sin(a) * 0.19 * scale
        add_cyl(bm, (rx, ry, lz), 0.016 * scale, 0.016 * scale, 0.42 * scale, segs=6)
    add_cyl(bm, (x, y, lz + 0.18 * scale), 0.21 * scale, 0.21 * scale, 0.03 * scale, segs=8)
    add_cyl(bm, (x, y, lz - 0.18 * scale), 0.20 * scale, 0.20 * scale, 0.03 * scale, segs=8)
    new_mesh_obj(f"{name}_Brass", bm, mat_brass, col, smooth=False)

    bm_g = bmesh.new()
    add_cyl(bm_g, (x, y, lz), 0.145 * scale, 0.145 * scale, 0.33 * scale, segs=8)
    new_mesh_obj(f"{name}_Glow", bm_g, mat_lantern_glass, col, smooth=True)

    ld = bpy.data.lights.new(f"{name}_Pt", type='POINT')
    ld.color = (1.0, 0.62, 0.24)
    ld.energy = energy
    ld.shadow_soft_size = 0.24
    lo = bpy.data.objects.new(f"{name}_Pt", ld)
    lo.location = (x, y, lz - 0.05)
    lo.visible_glossy = False
    link_obj(lo, col_lights if col != col_mehfil else col_mehfil)

def make_brass_urli(name, x, y, z=0.0, col=col_lamps):
    """Authentic wide flared hammered-brass urli basin filled with dark water, floating petals & single diya."""
    bm = bmesh.new()
    # Outer + inner lathe profile (hollow basin with rolled lip!)
    profile = [
        (0.01, 0.00),
        (0.20, 0.00),   # stable narrow foot
        (0.22, 0.035),
        (0.18, 0.06),   # waist neck
        (0.32, 0.14),   # swelling lower belly
        (0.41, 0.23),   # wide hammered bowl body
        (0.43, 0.29),
        (0.50, 0.33),   # wide gracefully flared flat lip
        (0.535, 0.35),  # rolled outer rim
        (0.53, 0.375),
        (0.495, 0.382),
        (0.425, 0.345), # curve back into hollow bowl
        (0.39, 0.29),
        (0.365, 0.22),
        (0.28, 0.13),
        (0.12, 0.085),
        (0.01, 0.082),  # inner floor
    ]
    segs = 44
    rings = []
    for r, h in profile:
        row = []
        for s in range(segs):
            a = s * (2 * math.pi / segs)
            row.append(bm.verts.new((x + math.cos(a) * r, y + math.sin(a) * r, z + h)))
        rings.append(row)
    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    # Sculpted lotus-ear handles flanking left & right
    for side in (-1.0, 1.0):
        hx = x + side * 0.48
        add_cyl(bm, (hx, y, z + 0.30), 0.048, 0.042, 0.08, segs=12, rot_euler=(0, math.pi * 0.5, 0))
        add_box(bm, (x + side * 0.525, y, z + 0.31), (0.045, 0.16, 0.032))
    new_mesh_obj(name, bm, mat_urli_brass, col, smooth=True)

    # Dark glossy water sheet inside the wide open basin
    bm_w = bmesh.new()
    bmesh.ops.create_circle(
        bm_w, cap_ends=True, cap_tris=False, segments=36, radius=0.41,
        matrix=Matrix.Translation((x, y, z + 0.318)),
    )
    new_mesh_obj(f"{name}_Water", bm_w, mat_water, col, smooth=True)

    # Floating delicate crimson rose & saffron marigold petals
    petal_defs = [
        (0.16, 0.11, 0.055, 0.4, mat_petal_rose),
        (-0.18, 0.14, 0.052, 1.9, mat_petal_marigold),
        (-0.08, -0.20, 0.058, 2.8, mat_petal_rose),
        (0.22, -0.09, 0.046, 0.9, mat_petal_marigold),
        (0.05, 0.24, 0.050, 4.1, mat_petal_rose),
        (-0.23, -0.05, 0.045, 3.6, mat_petal_rose),
        (0.04, -0.11, 0.048, 5.2, mat_petal_marigold),
    ]
    for p_i, (px, py, pr, ang, pmat) in enumerate(petal_defs):
        bm_p = bmesh.new()
        p_segs = 10
        vs = []
        for s in range(p_segs):
            a = s * (2 * math.pi / p_segs)
            lx = math.cos(a) * pr * 1.15
            ly = math.sin(a) * pr * 0.78
            lz = (lx * lx + ly * ly) * 1.6  # softly cupped petal edge
            vs.append(bm_p.verts.new((lx, ly, lz)))
        bm_p.faces.new(vs)
        pobj = new_mesh_obj(f"{name}_Petal_{p_i}", bm_p, pmat, col, smooth=True)
        pobj.location = Vector((x + px, y + py, z + 0.324))
        pobj.rotation_euler = Euler((0.04, -0.03, ang), 'XYZ')

    # Single tiny floating brass diya nestled off-center in the water
    dx = x - 0.06
    dy = y + 0.04
    bm_d = bmesh.new()
    add_cyl(bm_d, (dx, dy, z + 0.332), 0.042, 0.068, 0.032, segs=16)
    new_mesh_obj(f"{name}_FloatDiya", bm_d, mat_brass, col, smooth=True)
    bm_f = bmesh.new()
    add_teardrop_flame(bm_f, dx, dy, z + 0.342, 0.78, dim=False)
    new_mesh_obj(f"{name}_FloatFlame", bm_f, mat_flame_grad, col, smooth=True)

    ld = bpy.data.lights.new(f"{name}_Light", type='POINT')
    ld.color = (1.0, 0.56, 0.18)
    ld.energy = 15.0
    ld.shadow_soft_size = 0.05
    lo = bpy.data.objects.new(f"{name}_Light", ld)
    lo.location = (dx, dy, z + 0.44)
    lo.visible_glossy = False
    link_obj(lo, col_lights)

def make_curtain_drape(name, x_center, y, z_top, width, height, side=-1):
    bm = bmesh.new()
    cols_n = 14
    rows_n = 18
    grid = []
    for r in range(rows_n + 1):
        v = r / rows_n
        z = z_top - v * height
        tie = math.sin(v * math.pi) * 0.42 * side
        row = []
        for c in range(cols_n + 1):
            u = c / cols_n
            local_x = (u - 0.5) * width * (1.0 - 0.28 * math.sin(v * math.pi * 0.85))
            pleat = math.sin(u * math.pi * 5.0 + v * 1.4) * 0.11 * (0.35 + 0.65 * v)
            breeze = math.pow(v, 1.4) * 0.16 * (-side)
            row.append(bm.verts.new((x_center + local_x + tie + breeze, y + pleat, z)))
        grid.append(row)
    for r in range(rows_n):
        for c in range(cols_n):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    return new_mesh_obj(name, bm, mat_curtain, col_courtyard, smooth=True)

# ---------------------------------------------------------------------------
# Assemble Main Courtyard World
# ---------------------------------------------------------------------------
def build_courtyard():
    bm_fl = bmesh.new()
    add_box(bm_fl, (0, -0.45, -0.05), (18.0, 5.1, 0.10))
    add_box(bm_fl, (0, 12.1, -0.05), (18.0, 3.0, 0.10))
    add_box(bm_fl, (-5.68, 6.35, -0.05), (6.65, 8.5, 0.10))
    add_box(bm_fl, (5.68, 6.35, -0.05), (6.65, 8.5, 0.10))
    add_box(bm_fl, (0, 6.35, -0.22), (4.9, 8.7, 0.10))
    new_mesh_obj("CourtyardFloor", bm_fl, mat_floor, col_courtyard)

    bm_cp = bmesh.new()
    add_box(bm_cp, (0, 2.02, 0.045), (5.08, 0.24, 0.11))
    add_box(bm_cp, (0, 10.68, 0.045), (5.08, 0.24, 0.11))
    # Butt side coping beams cleanly between front/back rails so corners never Z-fight
    add_box(bm_cp, (-2.42, 6.35, 0.045), (0.24, 8.42, 0.11))
    add_box(bm_cp, (2.42, 6.35, 0.045), (0.24, 8.42, 0.11))
    add_box(bm_cp, (-2.18, 6.35, -0.07), (0.26, 8.3, 0.08))
    add_box(bm_cp, (2.18, 6.35, -0.07), (0.26, 8.3, 0.08))
    bevel_edges(bm_cp, width=0.015, segments=2)
    new_mesh_obj("PoolCoping", bm_cp, mat_marble_coping, col_courtyard)

    bm_w = bmesh.new()
    bmesh.ops.create_grid(
        bm_w, x_segments=24, y_segments=32, size=1.0,
        matrix=Matrix.Translation((0, 6.35, -0.02)) @ Matrix.Diagonal((2.36, 4.26, 1.0, 1.0)),
    )
    new_mesh_obj("HauzWater", bm_w, mat_water, col_courtyard, smooth=True)

    make_mughal_pillar("FG_Pillar_L", -3.95, 1.65, 0.0, 3.85, 0.34, mat=mat_sandstone_pillar)
    make_mughal_pillar("FG_Pillar_R", 4.10, 1.80, 0.0, 3.85, 0.34, mat=mat_sandstone_pillar)
    make_cusped_arch_spandrel(
        "FG_GrandArch", (0.08, 1.72, 4.65), span=7.45, height=2.15, thickness=0.68, top_height=3.4, cusps=11, mat=mat_sandstone_pillar
    )
    make_curtain_drape("Curtain_L", -3.65, 1.98, 5.85, 1.35, 5.85, side=-1)
    make_curtain_drape("Curtain_R", 3.85, 2.08, 5.85, 1.25, 5.85, side=1)

    bay_ys = [2.6, 6.0, 9.4, 12.8]
    for side, x_col, rot_z in ((-1, -4.45, math.pi * 0.5), (1, 4.45, -math.pi * 0.5)):
        for i, y in enumerate(bay_ys):
            make_mughal_pillar(f"Arcade_P_{side}_{i}", x_col, y, 0.0, 3.15, 0.27, mat=mat_sandstone_pillar)
            if i < len(bay_ys) - 1:
                mid_y = (bay_ys[i] + bay_ys[i + 1]) * 0.5
                make_cusped_arch_spandrel(
                    f"Arcade_Arch_{side}_{i}",
                    (x_col, mid_y, 3.80),
                    span=3.02, height=1.55, thickness=0.52, top_height=2.45, cusps=7, rot_z=rot_z,
                    mat=mat_sandstone_pillar if side == -1 else mat_sandstone_dark,
                )
        bm_eave = bmesh.new()
        add_box(bm_eave, (x_col - side * 0.35, 7.7, 6.05), (1.35, 11.4, 0.16))
        add_box(bm_eave, (x_col, 7.7, 6.65), (0.38, 11.2, 0.85))
        if side == -1:
            # Left backing wall uses softly weathered sandstone (zero harsh horizontal stripes)
            add_box(bm_eave, (-6.8, 7.7, 3.3), (0.45, 11.8, 6.8))
        new_mesh_obj(f"Arcade_Cornice_{side}", bm_eave, mat_sandstone if side == -1 else mat_sandstone_dark, col_courtyard)

    bm_dado = bmesh.new()
    add_box(bm_dado, (4.65, 7.7, 0.60), (0.34, 10.6, 1.25))
    add_box(bm_dado, (4.65, 7.7, 4.45), (0.42, 10.8, 0.30))
    add_box(bm_dado, (4.65, 13.0, 2.8), (0.40, 0.9, 5.8))
    add_box(bm_dado, (4.65, 2.4, 2.8), (0.40, 0.9, 5.8))
    new_mesh_obj("Jaali_Right_Dado", bm_dado, mat_sandstone_dark, col_courtyard)

    for i, mid_y in enumerate([4.3, 7.7, 11.1]):
        make_jaali_panel(
            f"Jaali_Right_{i}", (4.65, mid_y, 2.75),
            width=2.95, height=3.15, thickness=0.12, cols=4, rows=5, rot_z=math.pi * 0.5,
            col=col_jaali, mat=mat_marble_coping,
        )
    for i, mid_y in enumerate([4.3, 7.7]):
        make_jaali_panel(
            f"Jaali_Left_{i}", (-4.68, mid_y, 5.25),
            width=2.2, height=1.25, thickness=0.10, cols=4, rows=2, rot_z=math.pi * 0.5,
            col=col_jaali, mat=mat_sandstone_pillar,
        )

    make_mughal_pillar("Rear_P_L2", -4.45, 12.8, 0.0, 3.25, 0.28, mat=mat_sandstone_pillar)
    make_mughal_pillar("Rear_P_L1", -2.35, 12.8, 0.0, 3.45, 0.29, mat=mat_sandstone_pillar)
    make_mughal_pillar("Rear_P_R1", 2.35, 12.8, 0.0, 3.45, 0.29, mat=mat_sandstone_pillar)
    make_mughal_pillar("Rear_P_R2", 4.45, 12.8, 0.0, 3.25, 0.28, mat=mat_sandstone_pillar)

    make_cusped_arch_spandrel("Rear_Arch_C", (0.0, 12.8, 4.10), span=4.85, height=2.12, thickness=0.62, top_height=2.95, cusps=9, mat=mat_sandstone_pillar)
    make_cusped_arch_spandrel("Rear_Arch_L", (-3.45, 12.8, 3.85), span=2.35, height=1.40, thickness=0.58, top_height=3.20, cusps=5, mat=mat_sandstone_dark)
    make_cusped_arch_spandrel("Rear_Arch_R", (3.45, 12.8, 3.85), span=2.35, height=1.40, thickness=0.58, top_height=3.20, cusps=5, mat=mat_sandstone_dark)

    bm_r = bmesh.new()
    add_box(bm_r, (-2.35, 12.8, 5.45), (0.68, 0.64, 3.30))
    add_box(bm_r, (2.35, 12.8, 5.45), (0.68, 0.64, 3.30))
    add_box(bm_r, (-4.45, 12.8, 5.35), (0.68, 0.64, 3.50))
    add_box(bm_r, (4.45, 12.8, 5.35), (0.68, 0.64, 3.50))
    add_box(bm_r, (0, 12.8, 7.15), (10.8, 0.78, 0.36))
    add_box(bm_r, (0, 12.3, 6.72), (11.2, 0.98, 0.14))
    for bx in range(-45, 46, 7):
        add_box(bm_r, (bx * 0.1, 12.32, 6.54), (0.11, 0.52, 0.24))
    add_box(bm_r, (0, 18.0, -0.05), (26.0, 12.0, 0.14))
    add_box(bm_r, (-5.8, 13.3, 3.1), (4.2, 0.6, 6.4))
    add_box(bm_r, (5.8, 13.3, 3.1), (4.2, 0.6, 6.4))
    new_mesh_obj("RearFacadeTrim", bm_r, mat_sandstone_dark, col_courtyard)

    make_jharokha("Jharokha_Left", (-3.45, 12.55, 4.95), rot_z=0.0, scale=0.86, mat=mat_sandstone_pillar)
    make_jharokha("Jharokha_Right", (3.45, 12.55, 4.95), rot_z=0.0, scale=0.86, mat=mat_sandstone_pillar)

    # Distant palace silhouette ramparts (stepped merlons + subtle blind-arcade niches behind courtyard arch)
    bm_dist = bmesh.new()
    add_box(bm_dist, (0, 27.5, 0.85), (62.0, 2.6, 2.6))
    add_box(bm_dist, (0, 26.15, 2.15), (30.0, 0.36, 0.18))
    add_box(bm_dist, (-12.5, 23.0, 2.05), (16.0, 2.8, 4.8))
    add_box(bm_dist, (12.8, 24.4, 1.72), (16.0, 2.8, 4.2))
    for mx in range(-14, 15, 2):
        add_box(bm_dist, (mx * 0.85, 26.3, 2.34), (0.48, 0.32, 0.36))
    # Subtle blind-arcade pilasters breaking the flat blue rampart wall visible through Rear_Arch_C
    for px_n in range(-8, 9, 2):
        add_box(bm_dist, (px_n * 0.92, 26.16, 1.05), (0.28, 0.24, 2.15))
    new_mesh_obj("DistantRamparts", bm_dist, mat_distant_stone, col_distant)

    bm_dist_niche = bmesh.new()
    for nx_i in range(-7, 8, 2):
        add_box(bm_dist_niche, (nx_i * 0.92, 26.18, 0.92), (1.06, 0.16, 1.38))
    new_mesh_obj("DistantRampartNiches", bm_dist_niche, mat_dark_arch, col_distant)

    # Gently asymmetric chhatri cluster heights & offsets
    make_chhatri_dome("Chhatri_Rear_L", (-5.5, 21.6, 3.92), radius=1.24, num_cols=8)
    make_chhatri_dome("Chhatri_Rear_R", (5.8, 23.6, 3.60), radius=1.10, num_cols=6)
    make_chhatri_dome("Chhatri_Rear_C", (-0.18, 30.8, 2.05), radius=1.42, num_cols=8)
    make_chhatri_dome("Chhatri_Far_L", (-3.15, 27.4, 2.02), radius=0.88, num_cols=6)
    make_chhatri_dome("Chhatri_Far_R", (2.82, 26.3, 2.08), radius=1.06, num_cols=6)

    # Asymmetric brass diyas along pool coping (one softly dimmer, slight organic angles)
    diya_spots = [
        (-2.41, 3.12, 0.10, 1.12, 22.0, False, 0.14),
        (-2.38, 5.02, 0.10, 0.94, 15.0, False, -0.18),
        (-2.43, 7.18, 0.10, 1.06, 19.0, False, 0.08),
        (-2.37, 9.62, 0.10, 0.90, 14.0, False, -0.22),
        (2.41, 3.72, 0.10, 1.02, 20.0, False, -0.12),
        (2.43, 6.42, 0.10, 0.92, 6.5, True, 0.25),   # subtly dying dimmer lamp
        (2.37, 8.95, 0.10, 1.09, 22.0, False, 0.06),
        (-1.28, 10.69, 0.10, 0.96, 15.0, False, 0.19),
        (1.52, 10.67, 0.10, 0.88, 12.0, False, -0.15),
    ]
    for idx, (dx, dy, dz, sc, eng, is_dim, yaw) in enumerate(diya_spots):
        make_diya(f"Diya_{idx}", dx, dy, dz, scale=sc, light_energy=eng, dim=is_dim, yaw_offset=yaw)

    # Authentic wide flared hammered-brass urli basin positioned cleanly inside both desktop & portrait frames
    make_brass_urli("BrassUrli", -2.98, 4.02, 0.0)

    # Hanging antique brass fanoos lanterns (slightly varied heights for authentic grace)
    make_hanging_lantern("Fanoos_L", -3.02, 4.35, 5.95, drop_len=2.08, scale=1.06, energy=82.0)
    make_hanging_lantern("Fanoos_R", 3.12, 5.45, 5.95, drop_len=2.38, scale=0.98, energy=70.0)
    make_hanging_lantern("Fanoos_Rear_L", -2.92, 11.45, 5.85, drop_len=1.82, scale=0.88, energy=54.0)
    make_hanging_lantern("Fanoos_Rear_R", 2.98, 11.55, 5.85, drop_len=2.06, scale=0.84, energy=44.0)

def setup_courtyard_world_and_lights():
    world = bpy.data.worlds.new("MoonlitCourtyardSky")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.072, 0.108, 0.200, 1.0)
    e1 = ramp.color_ramp.elements.new(0.20)
    e1.color = (0.030, 0.050, 0.112, 1.0)
    ramp.color_ramp.elements[2].position = 0.72
    ramp.color_ramp.elements[2].color = (0.008, 0.015, 0.042, 1.0)

    n_cloud = nt.nodes.new("ShaderNodeTexNoise")
    n_cloud.inputs["Scale"].default_value = 4.6
    n_cloud.inputs["Detail"].default_value = 7.0
    n_cloud.inputs["Roughness"].default_value = 0.58
    c_map = nt.nodes.new("ShaderNodeMapping")
    c_map.inputs["Scale"].default_value = (1.6, 1.0, 5.2)
    c_ramp = nt.nodes.new("ShaderNodeValToRGB")
    c_ramp.color_ramp.elements[0].position = 0.46
    c_ramp.color_ramp.elements[0].color = (0.88, 0.90, 0.96, 1.0)
    c_ramp.color_ramp.elements[1].position = 0.76
    c_ramp.color_ramp.elements[1].color = (1.75, 1.88, 2.15, 1.0)
    sky_mix = nt.nodes.new("ShaderNodeMix")
    sky_mix.data_type = 'RGBA'
    sky_mix.blend_type = 'MULTIPLY'
    sky_mix.inputs["Factor"].default_value = 0.55

    bg.inputs["Strength"].default_value = 1.65
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(tc.outputs["Generated"], c_map.inputs["Vector"])
    nt.links.new(c_map.outputs["Vector"], n_cloud.inputs["Vector"])
    nt.links.new(n_cloud.outputs["Fac"], c_ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], sky_mix.inputs["A"])
    nt.links.new(c_ramp.outputs["Color"], sky_mix.inputs["B"])
    nt.links.new(sky_mix.outputs["Result"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    sun = bpy.data.lights.new("MoonKey", type='SUN')
    sun.color = (0.64, 0.76, 1.0)
    sun.energy = 3.6
    sun.angle = math.radians(1.6)
    sun_obj = bpy.data.objects.new("MoonKey", sun)
    sun_obj.rotation_euler = Euler((math.radians(52), math.radians(-18), math.radians(66)), 'XYZ')
    link_obj(sun_obj, col_lights)

    area = bpy.data.lights.new("SkyFill", type='AREA')
    area.color = (0.45, 0.58, 0.92)
    area.energy = 265.0
    area.size = 7.5
    area.size_y = 9.0
    a_obj = bpy.data.objects.new("SkyFill", area)
    a_obj.location = (0.0, 6.2, 8.8)
    a_obj.rotation_euler = Euler((0, 0, 0), 'XYZ')
    link_obj(a_obj, col_lights)

# ---------------------------------------------------------------------------
# Secret MEHFIL World — Udaipur / Lake Pichola Cinematic Moonlit Vista
# ---------------------------------------------------------------------------
def add_arched_window(bm_trim, bm_dark, bm_lit, wx, wy, wz, w, h, lit_mode=0):
    """Carved arched Mughal window with projecting chhajja hood & optional warm oil-lamp glow."""
    # Dark arched recess inside
    hw = w * 0.5
    segs = 7
    front_y = wy - 0.03
    verts = []
    verts.append(bm_dark.verts.new((wx - hw, front_y, wz)))
    for i in range(segs + 1):
        u = i / segs
        ang = math.pi * (1.0 - u)
        px = wx + math.cos(ang) * hw
        # Pointed ogee peak at center
        peak = math.exp(-abs(u - 0.5) * 6.0) * (h * 0.16)
        pz = wz + h * 0.56 + math.sin(ang) * h * 0.36 + peak
        verts.append(bm_dark.verts.new((px, front_y, pz)))
    verts.append(bm_dark.verts.new((wx + hw, front_y, wz)))
    bm_dark.faces.new(verts)

    # Projecting miniature curved stone eave (chhajja) above window
    add_box(bm_trim, (wx, wy - 0.09, wz + h + 0.08), (w + 0.28, 0.18, 0.08))
    add_box(bm_trim, (wx, wy - 0.06, wz - 0.04), (w + 0.18, 0.12, 0.07))

    if lit_mode > 0 and bm_lit is not None:
        # Soft diffused inner lamp glow slightly recessed behind the arch silhouette
        iw = w * 0.78
        ih = h * 0.72
        iy = wy - 0.055
        iv = [
            bm_lit.verts.new((wx - iw * 0.5, iy, wz + 0.04)),
            bm_lit.verts.new((wx + iw * 0.5, iy, wz + 0.04)),
            bm_lit.verts.new((wx + iw * 0.44, iy, wz + ih * 0.76)),
            bm_lit.verts.new((wx, iy, wz + ih * 1.02)),
            bm_lit.verts.new((wx - iw * 0.44, iy, wz + ih * 0.76)),
        ]
        bm_lit.faces.new(iv)

def make_curved_jharokha_turret(bm_stone, bm_trim, x, y, base_z, height, radius, segs=10):
    """Projecting curved Mewar palace balcony turret (burj) breaking rectangular box silhouettes."""
    add_cyl(bm_stone, (x, y, base_z + height * 0.5), radius * 0.96, radius * 1.04, height, segs=segs)
    add_cyl(bm_trim, (x, y, base_z + height + 0.08), radius * 1.24, radius * 1.06, 0.16, segs=segs)
    add_cyl(bm_trim, (x, y, base_z + 0.08), radius * 1.15, radius * 1.02, 0.14, segs=segs)

def make_curved_bangla_pavilion(bm_stone, bm_trim, x, y, base_z, w, d, h):
    """Udaipur-style curved vaulted bangla roof pavilion."""
    add_box(bm_stone, (x, y, base_z + h * 0.45), (w, d, h * 0.9))
    steps = 9
    for i in range(steps):
        t = (i / (steps - 1)) * 2.0 - 1.0
        drop = t * t * (h * 0.30)
        rx = x + t * w * 0.54
        add_box(bm_trim, (rx, y, base_z + h * 1.02 - drop), (w / steps * 1.24, d * 1.22, h * 0.24))
    add_cyl(bm_trim, (x, y, base_z + h * 1.32), 0.11, 0.02, 0.42, segs=8)

def make_arched_ghat_colonnade(name, x_start, x_end, y_base, z_floor, arch_w, arch_h, depth, curve_amp=0.0):
    """Stepped lakeside ghat terrace with authentic arched colonnade openings curving around the cove."""
    bm_st = bmesh.new()
    bm_tr = bmesh.new()
    bm_dk = bmesh.new()
    bm_lt = bmesh.new()
    span = x_end - x_start
    count = max(3, int(abs(span) / arch_w))
    step_x = span / count

    for i in range(count):
        cx = x_start + (i + 0.5) * step_x
        u = (cx / 44.0)
        cy = y_base - curve_amp * (u * u)
        # Multi-stepped stone ghat stairs descending visibly into dark lake water
        add_box(bm_st, (cx, cy - depth * 1.15, z_floor - 0.30), (abs(step_x) * 1.06, depth * 1.05, 0.24))
        add_box(bm_tr, (cx, cy - depth * 0.88, z_floor - 0.12), (abs(step_x) * 1.06, depth * 0.90, 0.22))
        add_box(bm_st, (cx, cy - depth * 0.60, z_floor + 0.08), (abs(step_x) * 1.06, depth * 0.82, 0.24))
        # Flanking piers framing arched opening
        pw = abs(step_x) * 0.22
        add_box(bm_st, (cx - abs(step_x) * 0.40, cy, z_floor + arch_h * 0.55), (pw, depth * 0.65, arch_h * 1.15))
        add_box(bm_st, (cx + abs(step_x) * 0.40, cy, z_floor + arch_h * 0.55), (pw, depth * 0.65, arch_h * 1.15))
        # Arch top lintel & chhajja
        add_box(bm_tr, (cx, cy - 0.12, z_floor + arch_h + 0.12), (abs(step_x) * 1.08, depth * 0.92, 0.22))
        add_box(bm_st, (cx, cy + 0.08, z_floor + arch_h + 0.56), (abs(step_x) * 1.06, depth * 0.72, 0.68))
        # Recessed dark arched bay
        add_box(bm_dk, (cx, cy + 0.18, z_floor + arch_h * 0.50), (abs(step_x) * 0.66, 0.22, arch_h * 0.98))
        # Occasional warm soft oil lamp inside ghat arch reflecting down across water steps
        if rng.random() < 0.34:
            add_box(bm_lt, (cx + rng.uniform(-0.18, 0.18), cy - 0.04, z_floor + 0.34), (0.28, 0.08, 0.34))

    new_mesh_obj(f"{name}_Stone", bm_st, mat_distant_stone, col_mehfil)
    new_mesh_obj(f"{name}_Trim", bm_tr, mat_palace_marble, col_mehfil)
    new_mesh_obj(f"{name}_Dark", bm_dk, mat_dark_arch, col_mehfil)
    if bm_lt.verts:
        new_mesh_obj(f"{name}_Lamps", bm_lt, mat_city_ember, col_mehfil)
    else:
        bm_lt.free()

def make_curved_shikara_boat(name, cx, cy, water_z=-1.60, yaw=0.22):
    """Graceful curved wooden shikara/rowboat with rising prow/stern, arched canopy & hanging brass lantern."""
    bm_wood = bmesh.new()
    bm_drape = bmesh.new()
    bm_brass = bmesh.new()
    bm_glow = bmesh.new()

    stations = 18
    length = 4.6
    hull_rings = []
    for i in range(stations + 1):
        t = (i / stations) * 2.0 - 1.0  # -1 stern .. +1 prow
        x = t * (length * 0.5)
        # Graceful narrow taper at ends, wide midship
        beam = math.pow(max(0.0, 1.0 - t * t), 0.72) * 0.72
        sheer = (t * t) * 0.62 + math.pow(abs(t), 4.0) * 0.36  # graceful sweeping upturned prow & stern!
        keel_z = -0.10 + math.pow(abs(t), 2.4) * 0.58
        rim_z = 0.24 + sheer
        if i == 0 or i == stations:
            beam = 0.025
        pts = [
            (x, -beam, rim_z),
            (x, -beam * 0.72, keel_z + 0.08),
            (x, 0.0, keel_z),
            (x, beam * 0.72, keel_z + 0.08),
            (x, beam, rim_z),
            (x, beam * 0.86, rim_z + 0.03),
            (x, beam * 0.55, keel_z + 0.14),
            (x, 0.0, keel_z + 0.07),
            (x, -beam * 0.55, keel_z + 0.14),
            (x, -beam * 0.86, rim_z + 0.03),
        ]
        hull_rings.append([bm_wood.verts.new(p) for p in pts])
    np_len = len(hull_rings[0])
    for i in range(stations):
        for k in range(np_len):
            kn = (k + 1) % np_len
            bm_wood.faces.new((hull_rings[i][k], hull_rings[i + 1][k], hull_rings[i + 1][kn], hull_rings[i][kn]))

    # Slender arched canopy frame & draped maroon awning covering midship
    for ax in (-0.75, 0.0, 0.75):
        for side in (-0.54, 0.54):
            add_cyl(bm_wood, (ax, side, 0.58), 0.022, 0.018, 0.78, segs=6)
    canopy_rings = []
    for ix, ax in enumerate((-0.86, -0.28, 0.28, 0.86)):
        row = []
        for s in range(9):
            a = math.pi * (s / 8.0)
            row.append(bm_drape.verts.new((ax, math.cos(a) * 0.58, 0.94 + math.sin(a) * 0.34)))
        canopy_rings.append(row)
    for ix in range(len(canopy_rings) - 1):
        for s in range(8):
            bm_drape.faces.new((canopy_rings[ix][s], canopy_rings[ix + 1][s], canopy_rings[ix + 1][s + 1], canopy_rings[ix][s + 1]))

    # Slender angled bamboo/brass lantern mast hanging from graceful bow!
    add_cyl(bm_wood, (1.82, 0.0, 0.98), 0.028, 0.014, 1.48, segs=6, rot_euler=(0, 0.38, 0))
    lx, ly, lz = 2.18, 0.0, 1.24
    add_cyl(bm_brass, (lx, ly, lz + 0.22), 0.01, 0.01, 0.36, segs=6)
    add_cyl(bm_brass, (lx, ly, lz + 0.09), 0.14, 0.04, 0.12, segs=8)
    add_cyl(bm_brass, (lx, ly, lz - 0.10), 0.04, 0.13, 0.09, segs=8)
    add_cyl(bm_glow, (lx, ly, lz), 0.095, 0.095, 0.20, segs=8)

    rot = Euler((0, 0, yaw), 'XYZ')
    for suffix, bm, mat, sm in (
        ("Hull", bm_wood, mat_wood, True),
        ("Canopy", bm_drape, mat_curtain, True),
        ("LanternBrass", bm_brass, mat_brass, True),
        ("LanternGlow", bm_glow, mat_lantern_glass, True),
    ):
        obj = new_mesh_obj(f"{name}_{suffix}", bm, mat, col_mehfil, smooth=sm)
        obj.location = Vector((cx, cy, water_z))
        obj.rotation_euler = rot

    # Subtle warm practical light kissing prow, canopy & rippling dark lake water
    ld = bpy.data.lights.new(f"{name}_LanternLight", type='POINT')
    ld.color = (1.0, 0.58, 0.22)
    ld.energy = 58.0
    ld.shadow_soft_size = 0.18
    lo = bpy.data.objects.new(f"{name}_LanternLight", ld)
    wx = cx + math.cos(yaw) * lx
    wy = cy + math.sin(yaw) * lx
    lo.location = (wx, wy, water_z + lz)
    lo.visible_glossy = False
    link_obj(lo, col_mehfil)

def build_mehfil_moon_and_clouds(moon_pos=(9.8, 134.0, 27.5)):
    """Luminous cratered moon with multi-stop radial atmospheric corona and wispy nocturnal cloud veil."""
    mx, my, mz = moon_pos
    bm_moon = bmesh.new()
    bmesh.ops.create_uvsphere(bm_moon, u_segments=40, v_segments=28, radius=3.55, matrix=Matrix.Translation(moon_pos))
    mat_moon = bpy.data.materials.new("FullMoonCinematic")
    nt = mat_moon.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.35

    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 0.52
    n1.inputs["Detail"].default_value = 8.0
    n1.inputs["Roughness"].default_value = 0.62
    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = 1.65
    n2.inputs["Detail"].default_value = 6.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.32
    ramp.color_ramp.elements[0].color = (0.38, 0.48, 0.68, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.56)
    e_mid.color = (0.68, 0.76, 0.90, 1.0)
    ramp.color_ramp.elements[2].position = 0.80
    ramp.color_ramp.elements[2].color = (0.94, 0.96, 1.0, 1.0)

    # Limb darkening so the moon sphere has soft photographic roundness rather than flat disc!
    limb_ramp = nt.nodes.new("ShaderNodeValToRGB")
    limb_ramp.color_ramp.elements[0].position = 0.0
    limb_ramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    limb_ramp.color_ramp.elements[1].position = 0.88
    limb_ramp.color_ramp.elements[1].color = (0.48, 0.58, 0.80, 1.0)

    mix_limb = nt.nodes.new("ShaderNodeMix")
    mix_limb.data_type = 'RGBA'
    mix_limb.blend_type = 'MULTIPLY'
    mix_limb.inputs["Factor"].default_value = 0.85

    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])
    nt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(lw.outputs["Facing"], limb_ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_limb.inputs["A"])
    nt.links.new(limb_ramp.outputs["Color"], mix_limb.inputs["B"])
    nt.links.new(mix_limb.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(mix_limb.outputs["Result"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 2.05
    bsdf.inputs["Roughness"].default_value = 0.98
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    new_mesh_obj("Mehfil_Moon", bm_moon, mat_moon, col_mehfil, smooth=True)

    # Multi-stop radial atmospheric silver-indigo corona halo behind moon
    bm_halo = bmesh.new()
    bmesh.ops.create_grid(bm_halo, x_segments=1, y_segments=1, size=24.0)
    mat_halo = bpy.data.materials.new("MoonCoronaHalo")
    hnt = mat_halo.node_tree
    hnt.nodes.clear()
    hout = hnt.nodes.new("ShaderNodeOutputMaterial")
    htrans = hnt.nodes.new("ShaderNodeBsdfTransparent")
    hem = hnt.nodes.new("ShaderNodeEmission")
    hmix = hnt.nodes.new("ShaderNodeMixShader")
    htc = hnt.nodes.new("ShaderNodeTexCoord")
    hmap = hnt.nodes.new("ShaderNodeMapping")
    hmap.inputs["Location"].default_value = (-1.0, -1.0, 0.0)
    hmap.inputs["Scale"].default_value = (2.0, 2.0, 0.0)
    hvec = hnt.nodes.new("ShaderNodeVectorMath")
    hvec.operation = 'LENGTH'

    hramp = hnt.nodes.new("ShaderNodeValToRGB")
    hramp.color_ramp.interpolation = 'B_SPLINE'
    hramp.color_ramp.elements[0].position = 0.0
    hramp.color_ramp.elements[0].color = (0.86, 0.92, 1.0, 1.0)
    he1 = hramp.color_ramp.elements.new(0.22)
    he1.color = (0.56, 0.68, 0.92, 1.0)
    he2 = hramp.color_ramp.elements.new(0.48)
    he2.color = (0.20, 0.31, 0.56, 1.0)
    hramp.color_ramp.elements[3].position = 0.96
    hramp.color_ramp.elements[3].color = (0.0, 0.0, 0.0, 1.0)

    haramp = hnt.nodes.new("ShaderNodeValToRGB")
    haramp.color_ramp.interpolation = 'B_SPLINE'
    haramp.color_ramp.elements[0].position = 0.12
    haramp.color_ramp.elements[0].color = (0.92, 0.92, 0.92, 1.0)
    ha1 = haramp.color_ramp.elements.new(0.32)
    ha1.color = (0.54, 0.54, 0.54, 1.0)
    ha2 = haramp.color_ramp.elements.new(0.62)
    ha2.color = (0.16, 0.16, 0.16, 1.0)
    haramp.color_ramp.elements[3].position = 0.96
    haramp.color_ramp.elements[3].color = (0.0, 0.0, 0.0, 1.0)

    hnt.links.new(htc.outputs["Generated"], hmap.inputs["Vector"])
    hnt.links.new(hmap.outputs["Vector"], hvec.inputs[0])
    hnt.links.new(hvec.outputs["Value"], hramp.inputs["Fac"])
    hnt.links.new(hvec.outputs["Value"], haramp.inputs["Fac"])
    hnt.links.new(hramp.outputs["Color"], hem.inputs["Color"])
    hem.inputs["Strength"].default_value = 2.45
    hnt.links.new(haramp.outputs["Color"], hmix.inputs["Fac"])
    hnt.links.new(htrans.outputs["BSDF"], hmix.inputs[1])
    hnt.links.new(hem.outputs["Emission"], hmix.inputs[2])
    hnt.links.new(hmix.outputs["Shader"], hout.inputs["Surface"])

    halo_obj = new_mesh_obj("Mehfil_MoonHalo", bm_halo, mat_halo, col_mehfil, smooth=False)
    # Check corner clip of halo plane — lift moon slightly lower so corona arches gracefully inside frame
    halo_obj.location = Vector((mx, my + 2.5, mz))
    # Use a slightly softer moon emission strength so crater maria remain legible inside the luminous corona
    bsdf.inputs["Emission Strength"].default_value = 1.72
    halo_obj.rotation_euler = Euler((math.pi * 0.5, 0.0, 0.0), 'XYZ')
    halo_obj.visible_shadow = False

    # Wispy translucent nocturnal clouds veiling the lower/right side of the moon & corona
    def make_cloud_veil(name, cx, cy, cz, sx, sy, seed_off, opacity=0.58):
        bm_c = bmesh.new()
        bmesh.ops.create_grid(bm_c, x_segments=1, y_segments=1, size=1.0)
        mat_c = bpy.data.materials.new(name + "Mat")
        cnt = mat_c.node_tree
        cnt.nodes.clear()
        cout = cnt.nodes.new("ShaderNodeOutputMaterial")
        ctrans = cnt.nodes.new("ShaderNodeBsdfTransparent")
        cem = cnt.nodes.new("ShaderNodeEmission")
        cmix = cnt.nodes.new("ShaderNodeMixShader")
        ctc = cnt.nodes.new("ShaderNodeTexCoord")

        nmap = cnt.nodes.new("ShaderNodeMapping")
        nmap.inputs["Location"].default_value = (seed_off, 0.4, 0.0)
        # Mild aspect ratio prevents laser-flat horizontal streaks across the moon halo
        nmap.inputs["Scale"].default_value = (1.15, 2.05, 1.0)
        cn = cnt.nodes.new("ShaderNodeTexNoise")
        cn.inputs["Scale"].default_value = 2.8
        cn.inputs["Detail"].default_value = 8.0
        cn.inputs["Roughness"].default_value = 0.66

        # Radial edge mask so cloud card borders are 100% invisible
        rmap = cnt.nodes.new("ShaderNodeMapping")
        rmap.inputs["Location"].default_value = (-1.0, -1.0, 0.0)
        rmap.inputs["Scale"].default_value = (2.0, 2.0, 0.0)
        rlen = cnt.nodes.new("ShaderNodeVectorMath")
        rlen.operation = 'LENGTH'
        rmask = cnt.nodes.new("ShaderNodeValToRGB")
        rmask.color_ramp.elements[0].position = 0.15
        rmask.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
        rmask.color_ramp.elements[1].position = 0.92
        rmask.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)

        cramp = cnt.nodes.new("ShaderNodeValToRGB")
        cramp.color_ramp.elements[0].position = 0.44
        cramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        cramp.color_ramp.elements[1].position = 0.72
        cramp.color_ramp.elements[1].color = (opacity, opacity, opacity, 1.0)

        cmul = cnt.nodes.new("ShaderNodeMath")
        cmul.operation = 'MULTIPLY'

        col_ramp = cnt.nodes.new("ShaderNodeValToRGB")
        col_ramp.color_ramp.elements[0].position = 0.44
        col_ramp.color_ramp.elements[0].color = (0.075, 0.115, 0.215, 1.0)
        col_ramp.color_ramp.elements[1].position = 0.76
        col_ramp.color_ramp.elements[1].color = (0.50, 0.62, 0.84, 1.0)

        cnt.links.new(ctc.outputs["Generated"], nmap.inputs["Vector"])
        cnt.links.new(nmap.outputs["Vector"], cn.inputs["Vector"])
        cnt.links.new(ctc.outputs["Generated"], rmap.inputs["Vector"])
        cnt.links.new(rmap.outputs["Vector"], rlen.inputs[0])
        cnt.links.new(rlen.outputs["Value"], rmask.inputs["Fac"])
        cnt.links.new(cn.outputs["Fac"], cramp.inputs["Fac"])
        cnt.links.new(cramp.outputs["Color"], cmul.inputs[0])
        cnt.links.new(rmask.outputs["Color"], cmul.inputs[1])
        cnt.links.new(cn.outputs["Fac"], col_ramp.inputs["Fac"])
        cnt.links.new(col_ramp.outputs["Color"], cem.inputs["Color"])
        cem.inputs["Strength"].default_value = 1.08
        cnt.links.new(cmul.outputs["Value"], cmix.inputs["Fac"])
        cnt.links.new(ctrans.outputs["BSDF"], cmix.inputs[1])
        cnt.links.new(cem.outputs["Emission"], cmix.inputs[2])
        cnt.links.new(cmix.outputs["Shader"], cout.inputs["Surface"])

        cobj = new_mesh_obj(name, bm_c, mat_c, col_mehfil, smooth=False)
        cobj.location = Vector((cx, cy, cz))
        cobj.scale = Vector((sx, sy, 1.0))
        cobj.rotation_euler = Euler((math.pi * 0.5, 0.0, 0.0), 'XYZ')
        cobj.visible_shadow = False

    make_cloud_veil("Mehfil_CloudVeil_Low", mx - 1.6, my - 6.5, mz - 2.6, 26.0, 9.2, 1.4, opacity=0.40)
    make_cloud_veil("Mehfil_CloudVeil_High", mx + 5.2, my - 7.5, mz + 2.4, 24.0, 8.6, 4.7, opacity=0.30)

def build_mehfil_lake_world():
    # Asymmetric framing jharokha stone window (natural organic offsets, weathered monolithic stone)
    make_mughal_pillar("Mehfil_Win_L", -2.26, -0.06, -0.6, 3.45, 0.25, col=col_mehfil, mat=mat_sandstone_dark)
    make_mughal_pillar("Mehfil_Win_R", 2.40, 0.05, -0.6, 3.45, 0.24, col=col_mehfil, mat=mat_sandstone_dark)
    make_cusped_arch_spandrel("Mehfil_Win_Arch", (0.06, 0.0, 3.35), span=4.80, height=1.54, thickness=0.48, top_height=2.3, cusps=9, col=col_mehfil, mat=mat_sandstone_dark)
    bm_sill = bmesh.new()
    add_box(bm_sill, (0, 0.05, 0.14), (8.6, 0.96, 0.34))
    add_box(bm_sill, (0, 0.50, 0.33), (5.2, 0.12, 0.07))
    add_box(bm_sill, (-4.25, -0.02, 2.4), (3.8, 0.56, 6.2))
    add_box(bm_sill, (4.35, 0.02, 2.4), (3.8, 0.56, 6.2))
    bevel_edges(bm_sill, width=0.015, segments=1)
    new_mesh_obj("Mehfil_Sill", bm_sill, mat_sandstone_dark, col_mehfil)

    # Asymmetric resting hanging pierced brass lantern tucked softly inside left inner arch!
    make_hanging_lantern("Mehfil_Fanoos_L", -1.66, -0.08, 3.65, drop_len=1.08, scale=0.72, energy=34.0, col=col_mehfil)

    # Uneven twin diyas + scattered rose petals on worn stone sill
    make_diya("Mehfil_Diya_L", -1.36, 0.24, 0.31, scale=0.92, light_energy=18.0, col=col_mehfil, yaw_offset=0.28)
    make_diya("Mehfil_Diya_R", 1.66, 0.16, 0.31, scale=0.72, light_energy=9.5, col=col_mehfil, dim=True, yaw_offset=-0.34)
    for pi, (px, py, pang) in enumerate([(-1.04, 0.28, 0.4), (-0.96, 0.16, 1.8), (-1.18, 0.10, 2.9)]):
        bm_p = bmesh.new()
        vs = [bm_p.verts.new((math.cos(s * 0.628) * 0.05, math.sin(s * 0.628) * 0.032, 0.008)) for s in range(10)]
        bm_p.faces.new(vs)
        po = new_mesh_obj(f"Mehfil_SillPetal_{pi}", bm_p, mat_petal_rose, col_mehfil, smooth=True)
        po.location = Vector((px, py, 0.315))
        po.rotation_euler = Euler((0.02, 0.0, pang), 'XYZ')

    # Vast moonlit lake stretching out to misty Aravalli ridges
    bm_lake = bmesh.new()
    bmesh.ops.create_grid(
        bm_lake, x_segments=80, y_segments=80, size=1.0,
        matrix=Matrix.Translation((0, 62.0, -1.60)) @ Matrix.Diagonal((125.0, 68.0, 1.0, 1.0)),
    )
    new_mesh_obj("Mehfil_LakeSurface", bm_lake, mat_lake, col_mehfil, smooth=True)

    # Layered Aravalli mountain ridges clearly rising above the lakeside city skyline in indigo mist
    def make_ridge(name, y_start, y_depth, base_h, amp, freq, phase, color, mist_col, mist_str):
        bm_h = bmesh.new()
        nx, ny = 96, 16
        grid_h = []
        for iy in range(ny):
            v = iy / (ny - 1)
            y = y_start + v * y_depth
            env = math.sin(v * math.pi)
            row = []
            for ix in range(nx):
                u = ix / (nx - 1)
                x = -115.0 + u * 230.0
                # Soft broad Aravalli ridge profiles (zero sharp cones!)
                dip = 1.0 - 0.25 * math.exp(-((x - 10.0) / 34.0) ** 2)
                ridge = (
                    base_h * env * dip
                    + amp * env * (
                        0.44 * math.sin(x * freq + phase)
                        + 0.26 * math.cos(x * freq * 2.05 - phase * 0.7)
                        + 0.18 * math.sin(x * freq * 4.1 + v * 2.2 + 0.5)
                        + 0.10 * math.cos(x * freq * 8.3 - phase * 1.4)
                    )
                )
                row.append(bm_h.verts.new((x, y, -2.5 + max(0.0, ridge))))
            grid_h.append(row)
        for iy in range(ny - 1):
            for ix in range(nx - 1):
                bm_h.faces.new((grid_h[iy][ix], grid_h[iy][ix + 1], grid_h[iy + 1][ix + 1], grid_h[iy + 1][ix]))
        m = build_haze_ridge_mat(name + "Mat", color, mist_col, mist_str)
        new_mesh_obj(name, bm_h, m, col_mehfil, smooth=True)

    make_ridge("Mehfil_Hills_Near", 70.0, 28.0, 12.8, 3.8, 0.056, 0.8, (0.022, 0.030, 0.058), (0.048, 0.068, 0.118), 0.36)
    make_ridge("Mehfil_Hills_Mid", 88.0, 32.0, 19.2, 5.2, 0.042, 2.3, (0.036, 0.052, 0.095), (0.070, 0.098, 0.162), 0.52)
    make_ridge("Mehfil_Hills_Far", 108.0, 38.0, 25.5, 6.6, 0.034, 4.1, (0.052, 0.074, 0.132), (0.096, 0.132, 0.205), 0.68)

    # Stepped lakeside ghats curving gently around both left and right coves
    make_arched_ghat_colonnade("Ghat_Left", -38.0, -5.0, 56.0, -1.32, 3.0, 1.55, 2.8, curve_amp=12.0)
    make_arched_ghat_colonnade("Ghat_Right", 4.5, 38.0, 56.5, -1.32, 3.0, 1.55, 2.8, curve_amp=11.0)
    make_arched_ghat_colonnade("Ghat_Center", -6.0, 6.0, 57.5, -1.32, 3.0, 1.55, 2.6, curve_amp=0.0)

    # Ornate curved Udaipur hillside havelis (varied organic warm amber window clusters — NO square dot grids!)
    bm_city = bmesh.new()
    bm_trim = bmesh.new()
    bm_dk = bmesh.new()
    bm_lit_warm = bmesh.new()
    bm_lit_soft = bmesh.new()
    bm_lit_ember = bmesh.new()
    lit_pools = [None, bm_lit_warm, bm_lit_soft, bm_lit_ember]

    palace_clusters = [
        (-30.0, 56.0, 1.05), (-22.5, 58.0, 1.25), (-15.0, 56.5, 1.0),
        (-9.0, 61.5, 1.10), (7.8, 58.0, 0.98), (15.0, 59.5, 1.32),
        (22.5, 56.8, 1.15), (30.5, 58.0, 1.02),
    ]
    for c_idx, (cx, cy, ch_scale) in enumerate(palace_clusters):
        for sub in range(4):
            bx = cx + rng.uniform(-4.4, 4.4)
            u_cove = bx / 42.0
            by = cy - 9.0 * (u_cove * u_cove) + rng.uniform(-2.0, 5.2)
            # Keep skyline gracefully lower below the right moon sightline
            moon_dip = 0.72 if 2.0 < bx < 16.0 else 1.0
            top_z = (1.6 + max(0.0, (by - 50.0) * 0.22) + rng.uniform(0.8, 3.8)) * ch_scale * moon_dip
            base_z = -2.2
            bh = top_z - base_z
            bw = rng.uniform(3.2, 5.8)
            bd = rng.uniform(2.8, 4.6)
            add_box(bm_city, (bx, by, base_z + bh * 0.5), (bw, bd, bh))
            # Projecting sloped chhajja eaves & stepped Mewar parapet
            add_box(bm_trim, (bx, by - bd * 0.10, top_z + 0.08), (bw + 0.54, bd + 0.48, 0.16))
            # Tiny parapet kangura crenelations breaking boxy horizontal roofline
            merlons = max(3, int(bw / 0.85))
            for mi in range(merlons):
                mx_p = bx - bw * 0.42 + (mi / max(1, merlons - 1)) * bw * 0.84
                add_box(bm_trim, (mx_p, by - bd * 0.46, top_z + 0.28), (0.38, 0.16, 0.26))
            # Corner curved burj turret on prominent havelis
            if rng.random() < 0.65:
                side_t = -1.0 if rng.random() < 0.5 else 1.0
                make_curved_jharokha_turret(
                    bm_city, bm_trim, bx + side_t * bw * 0.46, by - bd * 0.42,
                    base_z + 0.8, bh - 0.5, rng.uniform(0.68, 0.98), segs=10
                )
            # Varied arched jharokha windows (sparse warm oil lamps mixed with dark recessed arches)
            win_count = rng.randint(2, 4)
            for _ in range(win_count):
                wx = bx + rng.uniform(-bw * 0.36, bw * 0.36)
                wz = rng.uniform(0.4, max(0.8, top_z - 1.1))
                roll = rng.random()
                lm = 0 if roll < 0.45 else (1 if roll < 0.68 else (2 if roll < 0.86 else 3))
                add_arched_window(
                    bm_trim, bm_dk, lit_pools[lm], wx, by - bd * 0.50, wz,
                    rng.uniform(0.32, 0.46), rng.uniform(0.56, 0.78), lit_mode=lm
                )
            if rng.random() < 0.55:
                make_curved_bangla_pavilion(bm_city, bm_trim, bx + rng.uniform(-0.4, 0.4), by, top_z + 0.14, bw * 0.56, bd * 0.48, 0.95)
            else:
                make_chhatri_dome(
                    f"Mehfil_Dome_{c_idx}_{sub}",
                    (bx + rng.uniform(-0.6, 0.6), by, top_z + 0.14),
                    radius=rng.uniform(0.68, 1.24),
                    col=col_mehfil,
                    mat=mat_palace_marble if rng.random() < 0.45 else mat_distant_stone,
                    num_cols=8 if rng.random() < 0.4 else 6,
                )

    # Grand Udaipur Taj Lake Palace island with arched colonnade, curved corner burj turrets & bangla crown!
    px_c, py_c = -4.6, 35.5
    add_box(bm_city, (px_c, py_c, -1.05), (15.4, 5.4, 2.7))
    add_box(bm_trim, (px_c, py_c, 0.32), (16.2, 6.0, 0.22))
    # Curved white marble corner water-turrets framing the island palace
    for side in (-1.0, 1.0):
        make_curved_jharokha_turret(bm_city, bm_trim, px_c + side * 7.6, py_c - 1.9, -1.8, 2.25, 1.38, segs=14)
        make_chhatri_dome(f"LakePalace_BurjDome_{int(side)}", (px_c + side * 7.6, py_c - 1.9, 0.48), radius=1.08, col=col_mehfil, mat=mat_palace_marble, num_cols=8)
    # Recessed arched colonnade bays along lower terrace (organic lived-in candlelit clusters, NEVER uniform dots)
    for k in range(-5, 6):
        wx = px_c + k * 1.25
        if k in (-1, 0):
            lm = 1
        elif k in (-4, 3):
            lm = 2
        elif k == 4:
            lm = 3
        else:
            lm = 0
        add_arched_window(bm_trim, bm_dk, lit_pools[lm], wx, py_c - 2.70, -0.78, 0.54, 0.96, lit_mode=lm)

    # Middle gallery pavilion
    add_box(bm_city, (px_c, py_c + 0.35, 1.50), (11.6, 4.4, 2.15))
    add_box(bm_trim, (px_c, py_c + 0.25, 2.62), (12.4, 4.9, 0.18))
    for k in range(-3, 4):
        wx = px_c + k * 1.52
        if k == 0:
            lm = 1
        elif k == -2:
            lm = 3
        elif k == 1:
            lm = 2
        else:
            lm = 0
        add_arched_window(bm_trim, bm_dk, lit_pools[lm], wx, py_c - 1.85, 0.92, 0.48, 0.88, lit_mode=lm)

    # Curved bangla crown & grand onion-dome central pavilion
    make_curved_bangla_pavilion(bm_city, bm_trim, px_c, py_c + 0.45, 2.70, 5.4, 3.2, 1.28)
    make_chhatri_dome("LakePalace_Center", (px_c, py_c + 0.45, 4.18), radius=1.52, col=col_mehfil, mat=mat_palace_marble, num_cols=8)
    make_chhatri_dome("LakePalace_MidL", (px_c - 4.4, py_c + 0.20, 2.70), radius=1.02, col=col_mehfil, mat=mat_palace_marble, num_cols=6)
    make_chhatri_dome("LakePalace_MidR", (px_c + 4.4, py_c + 0.20, 2.70), radius=0.94, col=col_mehfil, mat=mat_palace_marble, num_cols=6)

    new_mesh_obj("Mehfil_CityBlocks", bm_city, mat_distant_stone, col_mehfil)
    new_mesh_obj("Mehfil_CityTrim", bm_trim, mat_palace_marble, col_mehfil)
    new_mesh_obj("Mehfil_DarkWindows", bm_dk, mat_dark_arch, col_mehfil)
    if bm_lit_warm.verts:
        new_mesh_obj("Mehfil_WinWarm", bm_lit_warm, mat_city_warm, col_mehfil)
    else:
        bm_lit_warm.free()
    if bm_lit_soft.verts:
        new_mesh_obj("Mehfil_WinSoft", bm_lit_soft, mat_city_soft, col_mehfil)
    else:
        bm_lit_soft.free()
    if bm_lit_ember.verts:
        new_mesh_obj("Mehfil_WinEmber", bm_lit_ember, mat_city_ember, col_mehfil)
    else:
        bm_lit_ember.free()

    # Graceful curved wooden shikara boat with canopy & hanging bow lantern!
    make_curved_shikara_boat("Mehfil_Shikara", 5.8, 22.8, water_z=-1.60, yaw=0.32)

    # Luminous textured moon + multi-stop corona halo + wispy nocturnal clouds
    build_mehfil_moon_and_clouds(moon_pos=(9.8, 134.0, 27.5))

# ---------------------------------------------------------------------------
# Exact Analytical 8-Fold Geometric Rosette SDF Generator for jaali-mask.png
# ---------------------------------------------------------------------------
def render_analytical_jaali_mask(out_path, size=512, supersample=4, tiles=4):
    """Generates a mathematically smooth, seamless, antialiased 8-fold Mughal rosette lattice."""
    hi = size * supersample
    y_idx, x_idx = np.mgrid[0:hi, 0:hi].astype(np.float32) / float(hi)
    # Periodic tile coordinates centered in [-0.5, 0.5] per lattice cell
    u = ((x_idx * tiles) % 1.0) - 0.5
    v = ((y_idx * tiles) % 1.0) - 0.5
    r = np.sqrt(u * u + v * v)
    theta = np.arctan2(v, u)

    # 1. Diagonal criss-cross stone bars stopped cleanly at outer rosette ring so medallions open up!
    inv_s2 = 0.70710678
    bar_half = 0.050
    d_diag1 = np.abs(u + v) * inv_s2 - bar_half
    d_diag2 = np.abs(u - v) * inv_s2 - bar_half
    d_diags_raw = np.minimum(d_diag1, d_diag2)
    # Clip diagonals out of inner circular rosette cavity (authentic Mughal pierced star-lattice!)
    r_outer = 0.255
    d_diags = np.maximum(d_diags_raw, r_outer - r)

    # 2. Mathematically smooth circular collar ring around each rosette (ZERO polygon facets or gaps!)
    ring_half = 0.036
    d_ring = np.abs(r - r_outer) - ring_half

    # 3. Delicate open inner 8-fold scalloped star/rosette medallion (smooth polar curve!)
    r_rosette = 0.145 + 0.032 * np.cos(8.0 * theta)
    d_rosette_ring = np.abs(r - r_rosette) - 0.022
    # Thin radial spokes linking inner star tips cleanly to outer circular ring
    spoke_ang = np.abs(((theta + np.pi / 8.0) % (np.pi / 4.0)) - np.pi / 8.0)
    d_spokes = np.maximum(np.maximum(r * np.sin(spoke_ang) - 0.015, r_rosette - r), r - r_outer)

    # 4. Corner half-rosettes at (+/-0.5, +/-0.5) so adjacent tiles interlock seamlessly
    uc = np.abs(u) - 0.5
    vc = np.abs(v) - 0.5
    rc = np.sqrt(uc * uc + vc * vc)
    tc = np.arctan2(vc, uc)
    d_corner_ring = np.abs(rc - (0.118 + 0.020 * np.cos(8.0 * tc))) - 0.024

    # Exact CSG union of stone struts via min() signed distance
    d_stone = np.minimum(
        np.minimum(np.minimum(d_diags, d_ring), d_spokes),
        np.minimum(d_rosette_ring, d_corner_ring),
    )

    # Open aperture = 1.0 (white), carved stone = 0.0 (black), crisp antialiased transition
    aa_w = 1.2 / (float(hi) / tiles)
    open_mask = np.clip((d_stone + aa_w * 0.5) / aa_w, 0.0, 1.0)
    # Smoothstep polish
    open_mask = open_mask * open_mask * (3.0 - 2.0 * open_mask)

    # Box-filter downsample supersample x supersample -> size x size
    ds = open_mask.reshape(size, supersample, size, supersample).mean(axis=(1, 3))
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, 0] = ds
    rgba[:, :, 1] = ds
    rgba[:, :, 2] = ds
    rgba[:, :, 3] = 1.0

    img = bpy.data.images.new("JaaliMaskAnalytical", width=size, height=size, alpha=True)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = out_path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    print(f"[DAASTAAN] Generated analytical 8-fold SDF jaali mask: {out_path} ({size}x{size}, {supersample}x AA)", flush=True)

# ---------------------------------------------------------------------------
# Camera Helper & Depth Pass Rendering
# ---------------------------------------------------------------------------
def make_camera(name, loc, target, lens=26.0):
    cdata = bpy.data.cameras.new(name)
    cdata.lens = lens
    cdata.clip_start = 0.1
    cdata.clip_end = 280.0
    cam = bpy.data.objects.new(name, cdata)
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    link_obj(cam, col_lights)
    return cam

def build_depth_override_mat(cam_loc, near_dist=1.2, far_dist=34.0):
    mat = bpy.data.materials.new("DepthPassMat")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    vec_math = nt.nodes.new("ShaderNodeVectorMath")
    vec_math.operation = 'DISTANCE'
    vec_math.inputs[1].default_value = (cam_loc[0], cam_loc[1], cam_loc[2])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.clamp = True
    mr.inputs["From Min"].default_value = near_dist
    mr.inputs["From Max"].default_value = far_dist
    mr.inputs["To Min"].default_value = 0.0
    mr.inputs["To Max"].default_value = 1.0
    nt.links.new(geo.outputs["Position"], vec_math.inputs[0])
    nt.links.new(vec_math.outputs["Value"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], em.inputs["Color"])
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat

def render_cam(cam, out_path, width, height, samples=SAMPLES):
    scene.camera = cam
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"[DAASTAAN] Rendered {out_path} ({width}x{height} @ {samples}spp)", flush=True)

def render_depth(cam, out_path, width, height, near_d=1.4, far_d=32.0):
    vl = scene.view_layers[0]
    old_vt = scene.view_settings.view_transform
    old_look = scene.view_settings.look
    old_exp = scene.view_settings.exposure
    old_samples = scene.cycles.samples
    old_denoise = scene.cycles.use_denoising
    old_bg = scene.world

    dmat = build_depth_override_mat(cam.location, near_d, far_d)
    dw = bpy.data.worlds.new("DepthWorld")
    dw.node_tree.nodes["Background"].inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    dw.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0

    vl.material_override = dmat
    scene.world = dw
    scene.view_settings.view_transform = 'Raw'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.0
    scene.cycles.use_denoising = False
    scene.cycles.samples = 8

    render_cam(cam, out_path, width, height, samples=8)

    vl.material_override = None
    scene.world = old_bg
    scene.view_settings.view_transform = old_vt
    scene.view_settings.look = old_look
    scene.view_settings.exposure = old_exp
    scene.cycles.samples = old_samples
    scene.cycles.use_denoising = old_denoise

# ---------------------------------------------------------------------------
# Build Both Worlds & Render Requested Plates
# ---------------------------------------------------------------------------
build_courtyard()
setup_courtyard_world_and_lights()
build_mehfil_lake_world()

col_mehfil.hide_render = True

cam_hero = make_camera("Cam_Hero", (0.18, -2.55, 1.80), (0.0, 11.2, 2.75), lens=23.0)
# Reframed portrait camera back slightly + wider 16.5mm lens so BOTH left/right fanoos lanterns sit cleanly unclipped!
cam_portrait = make_camera("Cam_Portrait", (0.04, -2.42, 1.60), (0.0, 10.6, 2.86), lens=16.5)
cam_mehfil = make_camera("Cam_Mehfil", (0.04, -4.15, 1.72), (0.0, 36.0, 2.15), lens=25.5)

bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
print(f"[DAASTAAN] Saved editable source: {BLEND_OUT}", flush=True)

if ONLY_JAALI:
    render_analytical_jaali_mask(os.path.join(OUT_DIR, "jaali-mask.png"), size=512, supersample=4, tiles=4)
elif ONLY_MEHFIL:
    col_courtyard.hide_render = True
    col_jaali.hide_render = True
    col_lamps.hide_render = True
    col_distant.hide_render = True
    col_mehfil.hide_render = False
    for obj in list(col_lights.objects):
        if obj.type == 'LIGHT':
            if obj.name == 'MoonKey':
                obj.data.energy = 1.65
                obj.rotation_euler = Euler((math.radians(66), 0, math.radians(-20)), 'XYZ')
            else:
                obj.hide_render = True
    scene.view_settings.exposure = 0.42
    render_cam(cam_mehfil, os.path.join(OUT_DIR, "mehfil-lake.png"), 1440, 810, samples=MEHFIL_SAMPLES)
else:
    # 1. Desktop Courtyard Hero (1440x810)
    render_cam(cam_hero, os.path.join(OUT_DIR, "courtyard-hero.png"), 1440, 810, samples=SAMPLES)
    if not SKIP_DEPTH:
        render_depth(cam_hero, os.path.join(OUT_DIR, "courtyard-depth.png"), 720, 405, near_d=1.8, far_d=34.0)

    # 2. Gallery Preview Thumbnail (640x360)
    render_cam(cam_hero, PREVIEW_OUT, 640, 360, samples=max(24, SAMPLES // 2))

    # 3. Authored Mobile Portrait Courtyard (768x1344)
    render_cam(cam_portrait, os.path.join(OUT_DIR, "courtyard-portrait.png"), 768, 1344, samples=SAMPLES)
    if not SKIP_DEPTH:
        render_depth(cam_portrait, os.path.join(OUT_DIR, "courtyard-portrait-depth.png"), 384, 672, near_d=1.6, far_d=34.0)

    # 4. Exact Analytical 8-Fold SDF Jaali Mask (512x512)
    render_analytical_jaali_mask(os.path.join(OUT_DIR, "jaali-mask.png"), size=512, supersample=4, tiles=4)

    # 5. Secret MEHFIL Moonlit Lake City Vista (1440x810)
    col_courtyard.hide_render = True
    col_jaali.hide_render = True
    col_lamps.hide_render = True
    col_distant.hide_render = True
    col_mehfil.hide_render = False
    for obj in list(col_lights.objects):
        if obj.type == 'LIGHT':
            if obj.name == 'MoonKey':
                obj.data.energy = 1.65
                obj.rotation_euler = Euler((math.radians(66), 0, math.radians(-20)), 'XYZ')
            else:
                obj.hide_render = True
    scene.view_settings.exposure = 0.42
    render_cam(cam_mehfil, os.path.join(OUT_DIR, "mehfil-lake.png"), 1440, 810, samples=MEHFIL_SAMPLES)

print("[DAASTAAN] All Blender plates rendered cleanly.", flush=True)
