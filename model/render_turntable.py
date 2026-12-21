"""
Running Kitten — 360° 转台序列
打开已生成的 running_kitten.blend, 让整间影棚 (相机+灯光+背景幕) 绕小猫旋转,
渲染 24 帧 PNG 到 renders/turntable_frames/, 再合成 renders/turntable.gif。

用法:
    blender -b running_kitten.blend -P render_turntable.py
"""

import bpy
import math
import os
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.abspath(__file__))
FRAME_DIR = os.path.join(ROOT, "renders", "turntable_frames")
OUT_GIF = os.path.join(ROOT, "renders", "turntable.gif")
N_FRAMES = 24
RES = (720, 540)
SAMPLES = 40
PIVOT = Vector((-0.08, 0.0, 0.0))
TARGET = Vector((-0.08, 0.0, 0.85))


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def main():
    scene = bpy.context.scene
    studio = bpy.data.collections["Studio"]
    cat_coll = bpy.data.collections["RunningCat"]

    # 新的转台相机
    cd = bpy.data.cameras.new("Cam_Turntable")
    cd.lens = 62
    cd.sensor_width = 36
    cam = bpy.data.objects.new("Cam_Turntable", cd)
    studio.objects.link(cam)
    cam.location = PIVOT + Vector((4.95, -3.55, 2.05))
    look_at(cam, TARGET)
    scene.camera = cam
    bpy.context.view_layer.update()

    # 记录影棚物体的初始矩阵 (小猫保持不动)
    moving = [o for o in studio.objects if o.type in {'LIGHT', 'CAMERA'} or o == bpy.data.objects.get("Studio_Backdrop")]
    initial = {o.name: o.matrix_world.copy() for o in moving}

    # 渲染设置
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = RES
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.film_transparent = False
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == 'OPTIX')
        scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
    except Exception:
        scene.cycles.device = 'CPU'

    # 隐藏其它相机, 避免多余对象影响 (无实际影响, 仅整洁)
    os.makedirs(FRAME_DIR, exist_ok=True)
    for i in range(N_FRAMES):
        ang = 2.0 * math.pi * i / N_FRAMES
        R = Matrix.Translation(PIVOT) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Translation(-PIVOT)
        for o in moving:
            o.matrix_world = R @ initial[o.name]
        scene.render.filepath = os.path.join(FRAME_DIR, f"tt_{i:03d}.png")
        bpy.ops.render.render(write_still=True)
        print(f"[turntable] frame {i + 1}/{N_FRAMES}")

    # 合成 GIF 并清理帧
    try:
        from PIL import Image
        frames = [Image.open(os.path.join(FRAME_DIR, f"tt_{i:03d}.png")).convert("RGB") for i in range(N_FRAMES)]
        # 统一调色板, 避免每帧色彩抖动
        pal_frames = [f.quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG) for f in frames]
        pal_frames[0].save(OUT_GIF, save_all=True, append_images=pal_frames[1:], duration=90, loop=0, optimize=True)
        print("[turntable] GIF ->", OUT_GIF, f"({os.path.getsize(OUT_GIF) / 1024:.0f} KB)")
    except Exception as e:
        print("[turntable] GIF compose skipped (no PIL in Blender python):", e)
        print("[turntable] frames kept in", FRAME_DIR)

    print("[turntable] done")


if __name__ == "__main__":
    main()
