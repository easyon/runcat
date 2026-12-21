"""
Running Kitten — procedural Blender model (Blender 5.x)

用法:
    blender -b --factory-startup -P build_cat.py -- [options]

生成内容:
    running_kitten.blend   完整工程 (模型 + 材质 + 灯光 + 相机)
    running_kitten.glb     仅小猫模型 (glTF 2.0 二进制, 含顶点色)
    renders/*.png          多角度成品渲染图

所有几何体、姿态、花纹都由本脚本程序化生成, 无外部资源依赖。
"""

import bpy
import bmesh
import math
import os
import sys
import argparse
import time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.abspath(__file__))


# =============================================================================
# 0. 颜色工具
# =============================================================================

def _hex_to_srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float64)


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hex_lin(h):
    r, g, b = srgb_to_lin(_hex_to_srgb(h))
    return (float(r), float(g), float(b), 1.0)


# 调色板 (sRGB)
C_GINGER = _hex_to_srgb('#F0872B')        # 橘猫主色
C_GINGER_LIGHT = _hex_to_srgb('#F8B166')  # 浅橘 (腹部/体侧过渡)
C_STRIPE = _hex_to_srgb('#B34E1A')        # 虎斑深色
C_WHITE = _hex_to_srgb('#FFF6EA')         # 暖白 (肚皮/爪子/口鼻/尾尖)
C_PINK = '#F29DA2'                        # 鼻头 / 耳内
C_IRIS_OUT = '#E2C64A'                    # 虹膜外圈 (金黄)
C_IRIS_IN = '#7FB746'                     # 虹膜内圈 (草绿)
C_DARK = '#241610'                        # 眼眶描边
C_PUPIL = '#0B0908'                       # 瞳孔
C_MOUTH = '#6E3E2C'                       # 嘴线
C_WHISKER = '#FFF9F0'                     # 胡须
C_BACKDROP = '#AECBD2'                    # 影棚背景 (雾蓝)


# =============================================================================
# 1. 姿态定义  (单位: 米; 猫面向 +X, Z 向上, 地面 Z=0)
#    -Y 为靠近英雄机位的一侧
# =============================================================================

# 躯干脊柱链: (位置, 横向半宽 ru(沿Y), 纵向半高 rv(沿Z))
TORSO_CHAIN = [
    ((0.33, 0.0, 0.700), 0.200, 0.225),
    ((0.16, 0.0, 0.705), 0.238, 0.268),
    ((-0.05, 0.0, 0.710), 0.222, 0.245),
    ((-0.24, 0.0, 0.705), 0.195, 0.212),
    ((-0.41, 0.0, 0.685), 0.215, 0.232),
]
# 躯干附加体块: (中心, 半径(x,y,z))
TORSO_BLOBS = [
    ((0.360, 0.0, 0.690), (0.200, 0.225, 0.235)),   # 胸腔
    ((0.470, 0.0, 0.715), (0.165, 0.190, 0.185)),   # 前胸蓬毛
    ((-0.460, 0.0, 0.685), (0.210, 0.225, 0.225)),  # 臀部
]
# 颈部链: (位置, 半宽, 半高)
NECK_CHAIN = [
    ((0.40, 0.0, 0.800), 0.190, 0.190),
    ((0.53, 0.0, 0.900), 0.170, 0.170),
    ((0.63, 0.0, 0.970), 0.180, 0.180),
]

HEAD_C = (0.735, 0.0, 1.055)
HEAD_BLOBS = [
    ((0.735, 0.0, 1.055), (0.285, 0.295, 0.265)),        # 颅骨
    ((0.790, 0.215, 0.975), (0.115, 0.115, 0.105)),      # 腮帮 L
    ((0.790, -0.215, 0.975), (0.115, 0.115, 0.105)),     # 腮帮 R
    ((0.760, 0.255, 0.955), (0.080, 0.075, 0.080)),      # 腮毛 L
    ((0.760, -0.255, 0.955), (0.080, 0.075, 0.080)),     # 腮毛 R
    ((0.925, 0.068, 0.975), (0.095, 0.090, 0.076)),      # 胡须垫 L
    ((0.925, -0.068, 0.975), (0.095, 0.090, 0.076)),     # 胡须垫 R
    ((0.925, 0.0, 0.915), (0.082, 0.066, 0.052)),        # 下巴
    ((0.920, 0.0, 1.035), (0.095, 0.068, 0.078)),        # 鼻梁
]

# 耳朵: 底心, 耳尖, 底宽(横向), 底厚(前后), 朝前法线提示
EARS = [
    {"base": (0.665, 0.170, 1.195), "tip": (0.625, 0.268, 1.650), "breadth": 0.152, "thick": 0.098, "normal": (0.95, 0.34, 0.08)},
    {"base": (0.665, -0.170, 1.195), "tip": (0.548, -0.268, 1.650), "breadth": 0.152, "thick": 0.098, "normal": (0.95, -0.34, 0.08)},
]

# 四肢: joints = [(位置, 半径)...]  (肩/髋 -> 肘/膝 -> 腕/跗 -> 掌根)
LEGS = {
    # 近侧前腿: 向前伸展, 即将落地
    "front_near": {
        "joints": [((0.330, -0.120, 0.630), 0.125),
                   ((0.530, -0.160, 0.490), 0.105),
                   ((0.770, -0.175, 0.330), 0.084),
                   ((0.885, -0.175, 0.200), 0.074)],
        "paw": {"center": (0.945, -0.175, 0.118), "toe_dir": (0.86, -0.03, -0.50), "size": (0.096, 0.080, 0.125)},
    },
    # 远侧前腿: 收起折叠, 爪子抬在胸前
    "front_far": {
        "joints": [((0.330, 0.120, 0.630), 0.125),
                   ((0.475, 0.160, 0.475), 0.102),
                   ((0.665, 0.180, 0.450), 0.082),
                   ((0.755, 0.180, 0.415), 0.070)],
        "paw": {"center": (0.815, 0.180, 0.385), "toe_dir": (0.42, 0.01, -0.91), "size": (0.092, 0.076, 0.112)},
    },
    # 近侧后腿: 向后蹬伸
    "hind_near": {
        "joints": [((-0.410, -0.135, 0.645), 0.165),
                   ((-0.600, -0.175, 0.485), 0.112),
                   ((-0.835, -0.190, 0.325), 0.082),
                   ((-0.950, -0.190, 0.220), 0.072)],
        "paw": {"center": (-1.035, -0.190, 0.130), "toe_dir": (-0.80, -0.03, -0.60), "size": (0.092, 0.076, 0.120)},
        "thigh": {"center": (-0.515, -0.155, 0.585), "size": (0.140, 0.180, 0.200)},
    },
    # 远侧后腿: 向前收拢到腹下
    "hind_far": {
        "joints": [((-0.410, 0.135, 0.645), 0.162),
                   ((-0.275, 0.175, 0.450), 0.110),
                   ((-0.440, 0.190, 0.305), 0.082),
                   ((-0.375, 0.190, 0.225), 0.070)],
        "paw": {"center": (-0.295, 0.190, 0.180), "toe_dir": (0.92, 0.02, -0.38), "size": (0.092, 0.076, 0.112)},
        "thigh": {"center": (-0.340, 0.155, 0.580), "size": (0.135, 0.170, 0.185)},
    },
}

# 尾巴: 向后拖出并向上卷起的大问号
TAIL_CHAIN = [
    ((-0.540, 0.000, 0.725), 0.088),
    ((-0.760, 0.020, 0.715), 0.084),
    ((-0.980, 0.040, 0.765), 0.081),
    ((-1.170, 0.055, 0.885), 0.079),
    ((-1.290, 0.065, 1.055), 0.079),
    ((-1.325, 0.070, 1.240), 0.081),
    ((-1.285, 0.065, 1.410), 0.082),
    ((-1.195, 0.055, 1.515), 0.076),
    ((-1.095, 0.045, 1.550), 0.058),
]

# 眼、鼻、嘴、胡须 在头部上的方向/位置参数
EYE_DIRS = [(0.84, 0.40, 0.26), (0.84, -0.40, 0.26)]     # 从头部中心指向眼位 (左/右)
SOCK_START = {"front_near": 0.80, "front_far": 0.80, "hind_near": 0.80, "hind_far": 0.80}
TAIL_SOCK_START = 0.86


# =============================================================================
# 2. 基础几何辅助
# =============================================================================

def frame_axis(ez, up=None, lateral=None):
    """由主轴 ez 构造右手正交基 (ex, ey, ez)。"""
    ez = Vector(ez).normalized()
    if lateral is not None:
        ex = Vector(lateral)
        ex = ex - ez * ex.dot(ez)
        if ex.length < 1e-6:
            ex = ez.orthogonal()
        ex.normalize()
        ey = ez.cross(ex).normalized()
        return ex, ey, ez
    upv = Vector(up if up is not None else (0, 0, 1))
    ey = upv - ez * upv.dot(ez)
    if ey.length < 1e-6:
        ey = ez.orthogonal()
    ey.normalize()
    ex = ey.cross(ez).normalized()
    return ex, ey, ez


def add_ellipsoid(bm, center, radii, axis=None, up=None, lateral=None, useg=28, vseg=16):
    """向 bmesh 追加一个封闭椭球壳。axis 给定时, 局部 z 沿 axis, 半径按 (ex, ey, ez) 解释。"""
    res = bmesh.ops.create_uvsphere(bm, u_segments=useg, v_segments=vseg, radius=1.0)
    verts = res["verts"]
    if axis is None:
        R = Matrix.Identity(3)
    else:
        ex, ey, ez = frame_axis(axis, up=up, lateral=lateral)
        R = Matrix((ex, ey, ez)).transposed()
    M = (Matrix.Translation(Vector(center)) @ R.to_4x4()
         @ Matrix.Diagonal((radii[0], radii[1], radii[2], 1.0)))
    bmesh.ops.transform(bm, matrix=M, verts=verts)


def add_capsule(bm, p1, p2, r1, r2, seg=24, cap_steps=4, body_steps=3):
    """向 bmesh 追加一段两端带半球帽的锥形胶囊。r 可为标量或 (半宽Y方向, 半高Z方向)。"""
    p1 = Vector(p1)
    p2 = Vector(p2)
    d = p2 - p1
    L = d.length
    if L < 1e-7:
        return
    ez = d / L
    u = Vector((0, 1, 0))
    u = u - ez * u.dot(ez)
    if u.length < 1e-4:
        u = Vector((1, 0, 0)) - ez * ez.x
    u.normalize()
    v = ez.cross(u).normalized()

    ru1, rv1 = (r1 if isinstance(r1, (tuple, list)) else (r1, r1))
    ru2, rv2 = (r2 if isinstance(r2, (tuple, list)) else (r2, r2))
    m1 = 0.5 * (ru1 + rv1)
    m2 = 0.5 * (ru2 + rv2)

    rings = []
    for i in range(1, cap_steps + 1):                       # 后端球帽
        a = -math.pi / 2 + (math.pi / 2) * i / (cap_steps + 1)
        rings.append((m1 * math.sin(a), ru1 * math.cos(a), rv1 * math.cos(a)))
    for i in range(body_steps + 1):                         # 直筒段
        t = i / body_steps
        rings.append((L * t, ru1 + (ru2 - ru1) * t, rv1 + (rv2 - rv1) * t))
    for i in range(1, cap_steps + 1):                       # 前端球帽
        a = (math.pi / 2) * i / (cap_steps + 1)
        rings.append((L + m2 * math.sin(a), ru2 * math.cos(a), rv2 * math.cos(a)))

    thetas = [2 * math.pi * k / seg for k in range(seg)]
    ring_verts = []
    for (h, ru, rv) in rings:
        row = []
        for th in thetas:
            co = p1 + ez * h + u * (math.cos(th) * ru) + v * (math.sin(th) * rv)
            row.append(bm.verts.new(co))
        ring_verts.append(row)
    pole1 = bm.verts.new(p1 - ez * m1)
    pole2 = bm.verts.new(p2 + ez * m2)

    for k in range(seg):
        k2 = (k + 1) % seg
        bm.faces.new((pole1, ring_verts[0][k2], ring_verts[0][k]))
        for i in range(len(ring_verts) - 1):
            a, b = ring_verts[i], ring_verts[i + 1]
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
        bm.faces.new((ring_verts[-1][k], ring_verts[-1][k2], pole2))


def add_cone(bm, base, tip, breadth, thickness, normal_hint, seg=32):
    """向 bmesh 追加一个扁椭圆锥 (耳朵)。返回 (ex, ey, ez) 基。"""
    base = Vector(base)
    tip = Vector(tip)
    ez = tip - base
    ez.normalize()
    ey = Vector(normal_hint)
    ey = ey - ez * ey.dot(ez)
    ey.normalize()
    ex = ey.cross(ez).normalized()
    ring = []
    for i in range(seg):
        th = 2 * math.pi * i / seg
        co = base + ex * (math.cos(th) * breadth) + ey * (math.sin(th) * thickness)
        ring.append(bm.verts.new(co))
    apex = bm.verts.new(tip)
    c = bm.verts.new(base)
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((ring[i], ring[j], apex))
        bm.faces.new((c, ring[j], ring[i]))
    return ex, ey, ez


def paws_and_toes(bm, leg):
    """追加脚掌椭球与三个脚趾肉垫。"""
    paw = leg["paw"]
    c = Vector(paw["center"])
    toe = Vector(paw["toe_dir"]).normalized()
    w, h, l = paw["size"]
    add_ellipsoid(bm, c, (w, h, l), axis=toe, up=(0, 0, 1), useg=28, vseg=16)
    ex, ey, ez = frame_axis(toe, up=(0, 0, 1))
    for off in (-0.043, 0.0, 0.043):
        tc = c + ez * (l * 0.76) + ex * off - ey * (h * 0.08)
        add_ellipsoid(bm, tc, (0.030, 0.031, 0.037), axis=toe, up=(0, 0, 1), useg=20, vseg=12)


def build_skin_bmesh():
    """把所有'肉身'体块合并进一个 bmesh, 之后交给体素重构融合成整体。"""
    bm = bmesh.new()

    # ---- 躯干 / 颈 ----
    for i in range(len(TORSO_CHAIN) - 1):
        (a, ru_a, rv_a), (b, ru_b, rv_b) = TORSO_CHAIN[i], TORSO_CHAIN[i + 1]
        add_capsule(bm, a, b, (ru_a, rv_a), (ru_b, rv_b), seg=32, body_steps=4)
    for c, r in TORSO_BLOBS:
        add_ellipsoid(bm, c, r, useg=32, vseg=18)
    for i in range(len(NECK_CHAIN) - 1):
        (a, ru_a, rv_a), (b, ru_b, rv_b) = NECK_CHAIN[i], NECK_CHAIN[i + 1]
        add_capsule(bm, a, b, (ru_a, rv_a), (ru_b, rv_b), seg=28, body_steps=2)

    # ---- 头部 ----
    for c, r in HEAD_BLOBS:
        add_ellipsoid(bm, c, r, useg=32, vseg=18)

    # ---- 耳朵 (外耳) ----
    for e in EARS:
        add_cone(bm, e["base"], e["tip"], e["breadth"], e["thick"], e["normal"], seg=32)

    # ---- 四肢 ----
    for name, leg in LEGS.items():
        joints = leg["joints"]
        for i in range(len(joints) - 1):
            (a, ra), (b, rb) = joints[i], joints[i + 1]
            add_capsule(bm, a, b, ra, rb, seg=24, body_steps=3)
        # 脚踝 -> 脚掌 的连接
        (last_p, last_r) = joints[-1]
        paw_c = leg["paw"]["center"]
        add_capsule(bm, last_p, paw_c, last_r * 0.96, 0.056, seg=22, body_steps=2)
        # 大腿肌肉
        if "thigh" in leg:
            th = leg["thigh"]
            (h, _), (k, _) = joints[0], joints[1]
            add_ellipsoid(bm, th["center"], th["size"], axis=Vector(k) - Vector(h),
                          lateral=(0, 1, 0), useg=28, vseg=16)
        paws_and_toes(bm, leg)

    # ---- 尾巴 ----
    for i in range(len(TAIL_CHAIN) - 1):
        (a, ra), (b, rb) = TAIL_CHAIN[i], TAIL_CHAIN[i + 1]
        add_capsule(bm, a, b, ra, rb, seg=22, body_steps=3)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def new_mesh_object(name, bm, coll):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    return obj


def set_active(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_mod(obj, mod):
    set_active(obj)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def shade_smooth(mesh):
    n = len(mesh.polygons)
    if n:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    mesh.update()


# =============================================================================
# 3. 虎斑上色 (顶点色)
# =============================================================================

def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def band(v, c, w, edge=1.8):
    return 1.0 - sstep(w, w * edge, np.abs(v - c))


def ellip_mask(P, c, r, inner=0.72, outer=1.08):
    d = np.sqrt((((P - np.asarray(c, float)) / np.asarray(r, float)) ** 2).sum(axis=1))
    return 1.0 - sstep(inner, outer, d)


def sample_polyline(pts, radii, n=56):
    pts = np.asarray(pts, float)
    radii = np.asarray(radii, float)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    s = np.linspace(0.0, cum[-1], n)
    q = np.stack([np.interp(s, cum, pts[:, k]) for k in range(3)], axis=1)
    r = np.interp(s, cum, radii)
    t = s / cum[-1]
    return q, r, t


def limb_paint_masks(P, leg, n_rings, phase, sock_start):
    """返回 (条纹遮罩, 白袜遮罩)。t 为沿肢体折线的弧长参数。"""
    pts = [j[0] for j in leg["joints"]] + [leg["paw"]["center"]]
    rad = [j[1] for j in leg["joints"]] + [0.058]
    Q, R, T = sample_polyline(pts, rad, n=56)
    d2 = ((P[:, None, :] - Q[None, :, :]) ** 2).sum(axis=-1)
    idx = d2.argmin(axis=1)
    ar = np.arange(len(P))
    dist = np.sqrt(d2[ar, idx])
    r = R[idx]
    t = T[idx]
    inside = 1.0 - sstep(r * 1.10, r * 1.55, dist)
    stripe = sstep(0.22, 0.62, np.cos(2 * np.pi * (t * n_rings + phase)))
    stripe *= sstep(0.05, 0.16, t) * (1.0 - sstep(0.70, 0.80, t)) * inside
    sock = sstep(sock_start, sock_start + 0.075, t) * (1.0 - sstep(r * 1.30, r * 1.80, dist))
    return stripe, sock


def paint_body(mesh):
    n = len(mesh.vertices)
    P = np.empty(n * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", P)
    P = P.reshape(-1, 3).astype(np.float64)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ay = np.abs(y)

    # ---- 基础橘色: 体侧下方略浅 ----
    low = 1.0 - sstep(0.52, 0.86, z)
    col = C_GINGER[None, :] * (1.0 - 0.28 * low[:, None]) + C_GINGER_LIGHT[None, :] * (0.28 * low[:, None])

    # ---- 虎斑条纹 ----
    # 1) 躯干: 横跨背部的竖条纹
    ph = 2 * np.pi * (x - 0.02 + 0.022 * np.sin(y * 9.0 + 0.6)) / 0.135
    torso_band = sstep(0.18, 0.62, np.cos(ph))
    torso_win = (sstep(-0.65, -0.55, x) * (1.0 - sstep(0.32, 0.46, x))
                 * sstep(0.545, 0.665, z))
    stripe_mask = torso_band * torso_win * 0.92

    # 2) 四肢环纹 + 白袜
    leg_specs = [("front_near", 4.6, 0.10), ("front_far", 4.2, 0.55),
                 ("hind_near", 5.4, 0.35), ("hind_far", 4.8, 0.80)]
    sock_mask = np.zeros(n)
    for name, nr, phase in leg_specs:
        s_m, k_m = limb_paint_masks(P, LEGS[name], nr, phase, SOCK_START[name])
        stripe_mask = np.maximum(stripe_mask, s_m * 0.88)
        sock_mask = np.maximum(sock_mask, k_m)

    # 3) 尾巴环纹 + 白尾尖
    tq, tr, tt = sample_polyline([p for p, _ in TAIL_CHAIN], [r for _, r in TAIL_CHAIN], n=80)
    d2 = ((P[:, None, :] - tq[None, :, :]) ** 2).sum(axis=-1)
    ti = d2.argmin(axis=1)
    td = np.sqrt(d2[np.arange(n), ti])
    trr = tr[ti]
    tpar = tt[ti]
    t_inside = 1.0 - sstep(trr * 1.10, trr * 1.55, td)
    t_band = sstep(0.18, 0.60, np.cos(2 * np.pi * (tpar * 5.6 + 0.20)))
    stripe_mask = np.maximum(stripe_mask, t_band * t_inside * 0.90)
    tail_tip = sstep(TAIL_SOCK_START, TAIL_SOCK_START + 0.055, tpar) * (1.0 - sstep(trr * 1.35, trr * 1.9, td))
    sock_mask = np.maximum(sock_mask, tail_tip)

    # 4) 额头 "M" 纹
    m_reg = sstep(1.130, 1.195, z) * sstep(0.50, 0.62, x) * (1.0 - sstep(0.975, 1.015, x))
    m_band = np.maximum(band(ay, 0.0, 0.016), band(ay, 0.072, 0.018))
    stripe_mask = np.maximum(stripe_mask, m_reg * m_band * 0.92)

    # 5) 脸颊两道短纹
    c_reg = (sstep(0.175, 0.230, ay) * sstep(0.545, 0.625, x)
             * (1.0 - sstep(0.780, 0.855, x)) * sstep(0.915, 0.970, z)
             * (1.0 - sstep(1.150, 1.205, z)))
    c_band = np.maximum(band(z, 1.080, 0.016), band(z, 1.012, 0.016))
    stripe_mask = np.maximum(stripe_mask, c_reg * c_band * 0.82)

    # 叠加条纹色
    sm = np.clip(stripe_mask, 0.0, 1.0)[:, None] * 0.88
    col = col * (1.0 - sm) + C_STRIPE[None, :] * sm

    # ---- 白色区域 ----
    white = ellip_mask(P, (0.00, 0.0, 0.480), (0.43, 0.220, 0.170), 0.66, 1.08)   # 肚皮
    white = np.maximum(white, ellip_mask(P, (0.480, 0.0, 0.685), (0.185, 0.205, 0.225), 0.72, 1.08))  # 前胸围兜
    white = np.maximum(white, ellip_mask(P, (0.560, 0.0, 0.845), (0.130, 0.150, 0.165), 0.72, 1.08))  # 喉部
    white = np.maximum(white, ellip_mask(P, (0.975, 0.0, 0.955), (0.135, 0.160, 0.078), 0.74, 1.09))  # 口鼻/下巴
    white = np.maximum(white, sock_mask)
    wm = np.clip(white, 0.0, 1.0)[:, None]
    col = col * (1.0 - wm) + C_WHITE[None, :] * wm

    # 轻微大尺度明暗变化, 避免纯色塑料感
    var = 1.0 + 0.035 * np.sin(x * 5.3 + 1.1) * np.cos(y * 4.1 - 0.4 + z * 3.0)
    col = np.clip(col * var[:, None], 0.0, 1.0)

    # 沿网格边做两次轻度颜色扩散, 消除体素网格带来的条纹锯齿
    ne = len(mesh.edges)
    ev = np.empty(ne * 2, dtype=np.int32)
    mesh.edges.foreach_get("vertices", ev)
    e0, e1 = ev[0::2], ev[1::2]
    for _ in range(2):
        acc = np.zeros_like(col)
        cnt = np.zeros(n)
        np.add.at(acc, e0, col[e1])
        np.add.at(acc, e1, col[e0])
        np.add.at(cnt, e0, 1.0)
        np.add.at(cnt, e1, 1.0)
        col = 0.5 * col + 0.5 * acc / np.maximum(cnt, 1.0)[:, None]

    lin = srgb_to_lin(col)
    rgba = np.concatenate([lin, np.ones((n, 1))], axis=1).astype(np.float32)

    attr = mesh.color_attributes.new(name="Col", type='BYTE_COLOR', domain='POINT')
    attr.data.foreach_set("color", rgba.ravel())
    mesh.color_attributes.active_color = attr
    try:
        mesh.color_attributes.render_color_index = list(mesh.color_attributes).index(attr)
    except Exception:
        pass
    mesh.update()


# =============================================================================
# 4. 材质
# =============================================================================

def principled_of(mat):
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            return n
    raise RuntimeError("No Principled BSDF in " + mat.name)


def make_mat(name, color=None, rough=0.5, spec=0.5, metallic=0.0, sheen=0.0,
             sheen_rough=0.4, coat=0.0, coat_rough=0.1, sss=0.0, sss_scale=0.02,
             emission=None, emission_strength=0.0, vcol=None):
    """创建 Principled 材质。color 为 sRGB 十六进制。vcol 给定时用顶点色属性名驱动底色。"""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = principled_of(mat)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Specular IOR Level"].default_value = spec
    bsdf.inputs["Sheen Weight"].default_value = sheen
    bsdf.inputs["Sheen Roughness"].default_value = sheen_rough
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = coat_rough
    bsdf.inputs["Subsurface Weight"].default_value = sss
    bsdf.inputs["Subsurface Scale"].default_value = sss_scale
    if color is not None:
        bsdf.inputs["Base Color"].default_value = hex_lin(color)
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = hex_lin(emission)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if vcol is not None:
        attr = nt.nodes.new("ShaderNodeAttribute")
        attr.attribute_name = vcol
        attr.location = (-420, 260)
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    mat.diffuse_color = hex_lin(color if color else C_PINK)
    return mat


def add_fur_micro_bump(mat, strength=0.10, scale=160.0):
    """在毛发材质上叠加非常细的噪波凹凸, 增加一点绒感。"""
    nt = mat.node_tree
    bsdf = principled_of(mat)
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.location = (-640, -220)
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = 2.5
    tex.inputs["Roughness"].default_value = 0.55
    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-380, -220)
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def build_materials():
    mats = {}
    mats["fur"] = make_mat("M_CatFur", rough=0.74, spec=0.28, sheen=0.35, sheen_rough=0.45, vcol="Col")
    add_fur_micro_bump(mats["fur"], strength=0.09, scale=170.0)

    mats["inner_ear"] = make_mat("M_InnerEar", color=C_PINK, rough=0.62, spec=0.35, sheen=0.25)
    mats["nose"] = make_mat("M_Nose", color='#EE8E96', rough=0.30, spec=0.5, coat=0.25, sss=0.15, sss_scale=0.01)
    mats["eye_outline"] = make_mat("M_EyeOutline", color=C_DARK, rough=0.34, spec=0.5)
    mats["iris_out"] = make_mat("M_IrisOuter", color=C_IRIS_OUT, rough=0.16, spec=0.6, coat=0.5, coat_rough=0.05)
    mats["iris_in"] = make_mat("M_IrisInner", color=C_IRIS_IN, rough=0.16, spec=0.6, coat=0.5, coat_rough=0.05)
    mats["pupil"] = make_mat("M_Pupil", color=C_PUPIL, rough=0.10, spec=0.7, coat=0.6, coat_rough=0.03)
    mats["highlight"] = make_mat("M_EyeHighlight", color='#FFFFFF', rough=0.15, spec=0.4,
                                 emission='#FFFFFF', emission_strength=1.0)
    mats["whisker"] = make_mat("M_Whisker", color=C_WHISKER, rough=0.55, spec=0.3,
                               emission='#FFF3E3', emission_strength=0.12)
    mats["mouth"] = make_mat("M_Mouth", color=C_MOUTH, rough=0.6, spec=0.25)
    mats["backdrop"] = make_mat("M_Backdrop", color=C_BACKDROP, rough=0.92, spec=0.15)
    return mats


# =============================================================================
# 5. 表情细节: 眼睛 / 鼻子 / 嘴线 / 胡须 / 耳内
# =============================================================================

def make_bvh(mesh):
    return BVHTree.FromPolygons([v.co.copy() for v in mesh.vertices],
                                [tuple(p.vertices) for p in mesh.polygons])


def surface_point_x(bvh, y, z, from_x=4.0):
    """从 +X 方向向头部/口鼻投射, 返回表面上的点。"""
    loc, nor, idx, dist = bvh.ray_cast(Vector((from_x, y, z)), Vector((-1, 0, 0)))
    return (loc, nor) if loc is not None else (Vector((from_x, y, z)), Vector((1, 0, 0)))


def make_pair_object(name, mat, prims, coll, useg=32, vseg=20):
    """prims: [(center, radii, ex, ey, ez)] -> 一个含多个椭球的物体。"""
    bm = bmesh.new()
    for (c, r, ex, ey, ez) in prims:
        res = bmesh.ops.create_uvsphere(bm, u_segments=useg, v_segments=vseg, radius=1.0)
        R = Matrix((ex, ey, ez)).transposed()
        M = Matrix.Translation(Vector(c)) @ R.to_4x4() @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
        bmesh.ops.transform(bm, matrix=M, verts=res["verts"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = new_mesh_object(name, bm, coll)
    shade_smooth(obj.data)
    obj.data.materials.append(mat)
    return obj


def build_eyes(bvh, mats, coll):
    """大眼睛: 眼眶 -> 金色外虹膜 -> 绿色内虹膜 -> 竖瞳 -> 两道高光。"""
    layers = {"outline": ([], mats["eye_outline"]), "iris_out": ([], mats["iris_out"]),
              "iris_in": ([], mats["iris_in"]), "pupil": ([], mats["pupil"]),
              "highlight": ([], mats["highlight"])}
    frames = []
    for dv in EYE_DIRS:
        dv = Vector(dv).normalized()
        start = Vector(HEAD_C) + dv * 1.0
        loc, nor, _, _ = bvh.ray_cast(start, -dv)
        if loc is None:
            loc, nor = Vector(HEAD_C) + dv * 0.24, dv
        f = nor.normalized()
        if f.dot(dv) < 0.5:           # 保证朝向与视线一致
            f = (f * 0.3 + dv * 0.7).normalized()
        ex, ey, ez = frame_axis(f, up=(0, 0, 1))            # ez = 眼球朝外方向
        C = loc - f * 0.038
        frames.append((C, ex, ey, ez))
        # 尺寸: (横向半径, 纵向半径, 厚度)
        seq = [
            ("outline", 0.004, (0.0805, 0.0905, 0.032)),
            ("iris_out", 0.017, (0.0720, 0.0810, 0.029)),
            ("iris_in", 0.027, (0.0600, 0.0680, 0.027)),
            ("pupil", 0.037, (0.0235, 0.0530, 0.025)),
        ]
        for key, off, r in seq:
            layers[key][0].append((C + ez * off, r, ex, ey, ez))
        # 高光: 大 + 小, 薄片状并嵌在瞳孔弧面上 (偏移按瞳孔椭球表面解析计算)
        hx, hy = 0.008, 0.030
        hz = 0.037 + 0.025 * math.sqrt(1.0 - (hx / 0.0235) ** 2 - (hy / 0.0530) ** 2) - 0.0010
        layers["highlight"][0].append((C + ez * hz + ex * hx + ey * hy, (0.0105, 0.0135, 0.0048), ex, ey, ez))
        hx, hy = -0.014, -0.024
        hz = 0.037 + 0.025 * math.sqrt(1.0 - (hx / 0.0235) ** 2 - (hy / 0.0530) ** 2) - 0.0010
        layers["highlight"][0].append((C + ez * hz + ex * hx + ey * hy, (0.0052, 0.0062, 0.0038), ex, ey, ez))

    objs = []
    for key, (prims, mat) in layers.items():
        objs.append(make_pair_object("Cat_Eye_" + key, mat, prims, coll, useg=36, vseg=22))
    return objs, frames


def rounded_polygon(pts, radius, seg=8):
    """把 2D 多边形 (CCW) 的每个角倒成圆弧。"""
    n = len(pts)
    out = []
    for i in range(n):
        p_prev, p, p_next = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n])
        v1 = (p_prev - p).normalized()
        v2 = (p_next - p).normalized()
        ang = v1.angle(v2)
        d = radius / math.tan(ang / 2.0)
        a = p + v1 * d
        b = p + v2 * d
        bis = (v1 + v2).normalized()
        c = p + bis * (radius / math.sin(ang / 2.0))
        a0 = math.atan2(a.y - c.y, a.x - c.x)
        a1 = math.atan2(b.y - c.y, b.x - c.x)
        delta = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(seg + 1):
            t = a0 + delta * k / seg
            out.append((c.x + radius * math.cos(t), c.y + radius * math.sin(t)))
    return out


def build_nose(bvh, mats, coll):
    nz = 1.012
    loc, _ = surface_point_x(bvh, 0.0, nz)
    x0 = loc.x
    w, h, rad = 0.108, 0.078, 0.022
    # CCW: 左上 -> 下尖 -> 右上
    tri = [(-w / 2, h * 0.36), (0.0, -h * 0.64), (w / 2, h * 0.36)]
    outline = rounded_polygon(tri, rad, seg=8)
    bm = bmesh.new()
    vs = [bm.verts.new((px, py, 0.0)) for px, py in outline]
    bm.faces.new(vs)
    obj = new_mesh_object("Cat_Nose", bm, coll)
    sol = obj.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.040
    sol.offset = 0.0
    apply_mod(obj, sol)
    bev = obj.modifiers.new("Bevel", 'BEVEL')
    bev.width = 0.010
    bev.segments = 4
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(50)
    apply_mod(obj, bev)
    # 局部 (x=右, y=上, z=前) -> 世界 (x=前, y=右, z=上)
    R = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0)))
    obj.matrix_world = Matrix.Translation(Vector((x0 - 0.012, 0.0, nz + 0.002))) @ R.to_4x4()
    obj.data.materials.append(mats["nose"])
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix.Identity(4)
    # 倒角和实体化后再平滑
    shade_smooth(obj.data)
    return obj


def make_curve_mesh(name, splines, bevel, mat, coll, resolution=10):
    """splines: [(points, radii_multipliers)] -> NURBS 曲线转网格。"""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = bevel
    cu.bevel_resolution = 3
    cu.resolution_u = 4
    cu.use_fill_caps = True
    for pts, radii in splines:
        sp = cu.splines.new('NURBS')
        sp.points.add(len(pts) - 1)
        for i, (p, r) in enumerate(zip(pts, radii)):
            sp.points[i].co = (p[0], p[1], p[2], 1.0)
            sp.points[i].radius = r
        sp.use_endpoint_u = True
        sp.order_u = min(4, len(pts))
        sp.resolution_u = resolution
    obj = bpy.data.objects.new(name, cu)
    coll.objects.link(obj)
    cu.materials.append(mat)
    set_active(obj)
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    shade_smooth(obj.data)
    return obj


def bezier_q(p0, p1, p2, n):
    out = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 2
        b = 2 * (1 - t) * t
        c = t * t
        out.append(tuple(a * p0[k] + b * p1[k] + c * p2[k] for k in range(3)))
    return out


def build_mouth(bvh, mats, coll):
    """鼻子下方的竖线 + 两侧上扬的 'ω' 形微笑。"""
    splines = []
    zs_top, zs_bot = 0.968, 0.932
    # 人中 (竖线)
    pts = []
    for i in range(6):
        z = zs_top + (zs_bot - zs_top) * i / 5
        p, _ = surface_point_x(bvh, 0.0, z)
        pts.append((p.x + 0.001, 0.0, z))
    splines.append((pts, [1.0] * len(pts)))
    # 左右嘴角弧线
    for s in (1.0, -1.0):
        ctrl_yz = [(0.0, zs_bot), (0.022, 0.915), (0.055, 0.909), (0.085, 0.915), (0.108, 0.931)]
        arc = []
        for (yy, zz) in ctrl_yz:
            arc.append((yy * s, zz))
        pts = []
        for i in range(15):
            t = i / 14
            # Catmull-Rom 风格: 用二次插值过控制点 (简单起见逐段线性后 NURBS 平滑)
            f = t * (len(arc) - 1)
            k = min(int(f), len(arc) - 2)
            u = f - k
            yy = arc[k][0] * (1 - u) + arc[k + 1][0] * u
            zz = arc[k][1] * (1 - u) + arc[k + 1][1] * u
            p, _ = surface_point_x(bvh, yy, zz)
            pts.append((p.x + 0.001, yy, zz))
        radii = [1.0 - 0.35 * (i / 14) for i in range(15)]
        splines.append((pts, radii))
    return make_curve_mesh("Cat_Mouth", splines, 0.0034, mats["mouth"], coll, resolution=6)


def build_whiskers(bvh, mats, coll):
    splines = []
    rows = [(0.992, 0.100, 0.060, 0.330, 0.030),
            (0.968, 0.106, 0.012, 0.360, 0.045),
            (0.944, 0.102, -0.040, 0.315, 0.060)]
    for s in (1.0, -1.0):
        for (z0, y0, dz, length, sweep_z) in rows:
            p, _ = surface_point_x(bvh, y0 * s, z0)
            root = Vector((p.x + 0.002, y0 * s, z0))
            end = Vector((root.x - 0.085, s * (y0 + length), z0 + dz))
            ctrl = Vector((root.x - 0.010, s * (y0 + length * 0.50), z0 + dz * 0.35 + sweep_z * 0.25))
            pts = bezier_q(root, ctrl, end, 12)
            radii = [1.0 - 0.78 * (i / 12) ** 1.3 for i in range(13)]
            splines.append((pts, radii))
    return make_curve_mesh("Cat_Whiskers", splines, 0.0046, mats["whisker"], coll, resolution=3)


def build_inner_ears(mats, coll):
    bm = bmesh.new()
    for e in EARS:
        base = Vector(e["base"])
        tip = Vector(e["tip"])
        ez = (tip - base).normalized()
        L = (tip - base).length
        ey = Vector(e["normal"])
        ey = (ey - ez * ey.dot(ez)).normalized()
        b_in = base + ez * (L * 0.20) + ey * (e["thick"] * 0.70)
        t_in = tip - ez * (L * 0.075) + ey * (e["thick"] * 0.30)
        add_cone(bm, b_in, t_in, e["breadth"] * 0.62, 0.024, e["normal"], seg=32)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = new_mesh_object("Cat_InnerEars", bm, coll)
    shade_smooth(obj.data)
    obj.data.materials.append(mats["inner_ear"])
    # 细分一次让耳内轮廓更圆润
    sub = obj.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_mod(obj, sub)
    shade_smooth(obj.data)
    return obj


# =============================================================================
# 6. 主体构建
# =============================================================================

def build_cat(mats, coll, voxel=0.0085, smooth_iter=9, smooth_factor=0.6):
    t0 = time.time()
    bm = build_skin_bmesh()
    body = new_mesh_object("Cat_Body", bm, coll)

    rem = body.modifiers.new("VoxelRemesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = voxel
    rem.adaptivity = 0.0
    rem.use_smooth_shade = True
    apply_mod(body, rem)

    smo = body.modifiers.new("Smooth", 'SMOOTH')
    smo.factor = smooth_factor
    smo.iterations = smooth_iter
    apply_mod(body, smo)
    shade_smooth(body.data)
    body.data.materials.append(mats["fur"])
    paint_body(body.data)
    print(f"[cat] body: {len(body.data.vertices)} verts, {len(body.data.polygons)} faces "
          f"({time.time() - t0:.1f}s)")

    bvh = make_bvh(body.data)
    details = []
    eyes, frames = build_eyes(bvh, mats, coll)
    details += eyes
    details.append(build_nose(bvh, mats, coll))
    details.append(build_mouth(bvh, mats, coll))
    details.append(build_whiskers(bvh, mats, coll))
    details.append(build_inner_ears(mats, coll))
    # 所有细节物体挂到身体上, 移动/旋转 Cat_Body 即可整体操作小猫
    for o in details:
        o.parent = body
    return body, details


# =============================================================================
# 7. 影棚: 背景幕 / 灯光 / 相机
# =============================================================================

def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def build_backdrop(coll, mats):
    """无缝弧形背景幕。局部坐标: 地面朝向 -Y, 弧面在 +Y 侧向上升起, 原点位于猫正下方。"""
    s0, R, width = 1.9, 2.4, 34.0
    stations = []
    for s in np.linspace(-12.0, 0.0, 6):
        stations.append((float(s), 0.0))
    for t in np.linspace(0.0, math.radians(86), 16)[1:]:
        stations.append((s0 + R * math.sin(t), R * (1.0 - math.cos(t))))
    s_wall = s0 + R * math.sin(math.radians(86))
    z_wall = R * (1.0 - math.cos(math.radians(86)))
    stations.append((s_wall, z_wall + 1.5))
    stations.append((s_wall, z_wall + 6.0))

    cols = np.linspace(-width / 2, width / 2, 9)
    bm = bmesh.new()
    grid = []
    for (s, z) in stations:
        row = [bm.verts.new((float(c), float(s), float(z))) for c in cols]
        grid.append(row)
    for i in range(len(grid) - 1):
        for j in range(len(cols) - 1):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = new_mesh_object("Studio_Backdrop", bm, coll)
    shade_smooth(obj.data)
    obj.data.materials.append(mats["backdrop"])
    return obj


def place_backdrop(obj, cam_loc, target):
    """让背景幕的弧面始终位于相机看向猫的水平方向之后。"""
    v = Vector((target[0] - cam_loc[0], target[1] - cam_loc[1], 0.0))
    ang = math.atan2(v.y, v.x) - math.pi / 2      # 局部 +Y -> v 方向
    obj.matrix_world = Matrix.Translation(Vector((target[0], target[1], 0.0))) @ Matrix.Rotation(ang, 4, 'Z')


def add_area_light(coll, name, loc, target, power, size, color=(1, 1, 1), size_y=None):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = power
    ld.color = color
    if size_y is None:
        ld.shape = 'DISK'
        ld.size = size
    else:
        ld.shape = 'RECTANGLE'
        ld.size = size
        ld.size_y = size_y
    obj = bpy.data.objects.new(name, ld)
    coll.objects.link(obj)
    obj.location = loc
    look_at(obj, target)
    return obj


def build_studio(coll, mats):
    scene = bpy.context.scene

    # 世界环境 (淡蓝灰)
    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = hex_lin('#B7D2D9')
    bg.inputs["Strength"].default_value = 0.40
    scene.world = world

    backdrop = build_backdrop(coll, mats)

    tgt = (0.0, 0.0, 0.85)
    add_area_light(coll, "Key_Warm", (3.6, -3.4, 4.4), tgt, power=410, size=2.6, color=(1.0, 0.92, 0.83))
    add_area_light(coll, "Fill_Cool", (1.2, -5.0, 1.9), tgt, power=90, size=4.5, color=(0.80, 0.90, 1.0))
    add_area_light(coll, "Rim_Back", (-3.4, 2.6, 3.8), (-0.2, 0.0, 1.0), power=420, size=1.8, color=(1.0, 0.95, 0.88))
    add_area_light(coll, "Top_Soft", (-0.2, -0.4, 5.5), tgt, power=110, size=3.5, color=(1.0, 0.98, 0.95))

    # 相机
    cams = {}
    cam_specs = {
        "hero": {"loc": (5.05, -3.55, 1.95), "target": (-0.06, 0.0, 0.80), "lens": 73},
        "side": {"loc": (-0.12, -8.30, 1.02), "target": (-0.12, 0.0, 0.84), "lens": 80},
        "rear": {"loc": (-4.50, -4.50, 2.45), "target": (-0.15, 0.0, 0.86), "lens": 68},
        "face": {"loc": (4.30, -2.45, 1.45), "target": (0.55, 0.0, 1.04), "lens": 85},
    }
    for key, spec in cam_specs.items():
        cd = bpy.data.cameras.new("Cam_" + key)
        cd.lens = spec["lens"]
        cd.sensor_width = 36.0
        cd.dof.use_dof = False
        cam = bpy.data.objects.new("Cam_" + key, cd)
        coll.objects.link(cam)
        cam.location = spec["loc"]
        look_at(cam, spec["target"])
        cams[key] = cam

    scene.camera = cams["hero"]
    return backdrop, cams, cam_specs


def configure_render(samples, res):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = 'OPENIMAGEDENOISE'
        scene.cycles.denoising_use_gpu = True
    except Exception:
        pass
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    # GPU (OptiX, 失败时回退 CPU)
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        ok = False
        for d in prefs.devices:
            d.use = (d.type == 'OPTIX')
            ok = ok or d.use
        scene.cycles.device = 'GPU' if ok else 'CPU'
    except Exception as e:
        print("[render] GPU setup failed, CPU fallback:", e)
        scene.cycles.device = 'CPU'
    # 色彩管理
    vs = scene.view_settings
    vs.view_transform = 'AgX'
    for look in ('AgX - Medium High Contrast', 'AgX - Punchy', 'Medium High Contrast'):
        try:
            vs.look = look
            break
        except Exception:
            continue
    vs.exposure = 0.0
    print("[render] view:", vs.view_transform, "| look:", vs.look, "| exposure:", vs.exposure)


# =============================================================================
# 8. 导出与入口
# =============================================================================

def export_glb(cat_objs, filepath):
    bpy.ops.object.select_all(action='DESELECT')
    for o in cat_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = cat_objs[0]
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    kwargs = dict(filepath=filepath, export_format='GLB', use_selection=True,
                  export_apply=True, export_yup=True)
    if 'export_vertex_color' in props:
        kwargs['export_vertex_color'] = 'MATERIAL'
    if 'export_all_vertex_colors' in props:
        kwargs['export_all_vertex_colors'] = True
    if 'export_active_vertex_color_when_no_material' in props:
        kwargs['export_active_vertex_color_when_no_material'] = True
    bpy.ops.export_scene.gltf(**kwargs)
    print("[export] GLB ->", filepath, f"({os.path.getsize(filepath) / 1024:.0f} KB)")


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--preview", action="store_true", help="快速低质量预览")
    p.add_argument("--views", default="hero,side,rear,face")
    p.add_argument("--samples", type=int, default=None)
    p.add_argument("--res", default=None, help="WxH")
    p.add_argument("--tag", default="")
    p.add_argument("--voxel", type=float, default=0.0085)
    p.add_argument("--no-export", action="store_true")
    p.add_argument("--no-render", action="store_true")
    return p.parse_args(argv)


def main():
    args = parse_args()
    t_start = time.time()

    # 清空默认场景
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "RunningKitten"

    cat_coll = bpy.data.collections.new("RunningCat")
    studio_coll = bpy.data.collections.new("Studio")
    scene.collection.children.link(cat_coll)
    scene.collection.children.link(studio_coll)

    mats = build_materials()
    body, details = build_cat(mats, cat_coll, voxel=args.voxel)
    backdrop, cams, cam_specs = build_studio(studio_coll, mats)

    cat_objs = [body] + details

    # ---- 渲染 ----
    if not args.no_render:
        if args.preview:
            samples, res = 40, (960, 720)
        else:
            samples = args.samples or 160
            res = tuple(int(v) for v in (args.res or "1600x1200").split("x"))
        configure_render(samples, res)
        outdir = os.path.join(ROOT, "renders")
        os.makedirs(outdir, exist_ok=True)
        views = [v.strip() for v in args.views.split(",") if v.strip()]
        for view in views:
            cam = cams[view]
            spec = cam_specs[view]
            place_backdrop(backdrop, spec["loc"], spec["target"])
            scene.camera = cam
            suffix = ("_" + args.tag) if args.tag else ""
            path = os.path.join(outdir, f"{view}{suffix}.png")
            scene.render.filepath = path
            t0 = time.time()
            bpy.ops.render.render(write_still=True)
            print(f"[render] {view} -> {path} ({time.time() - t0:.1f}s)")

    # ---- 保存工程 ----
    scene.camera = cams["hero"]
    place_backdrop(backdrop, cam_specs["hero"]["loc"], cam_specs["hero"]["target"])
    if args.preview:
        blend_path = os.path.join(ROOT, "preview.blend")
    else:
        blend_path = os.path.join(ROOT, "running_kitten.blend")
        configure_render(args.samples or 160, (1600, 1200))
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
        print("[save] BLEND ->", blend_path)
        if not args.no_export:
            export_glb(cat_objs, os.path.join(ROOT, "running_kitten.glb"))

    print(f"[done] total {time.time() - t_start:.1f}s")


if __name__ == "__main__":
    main()
