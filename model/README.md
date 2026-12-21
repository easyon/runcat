# 奔跑的小猫 · Running Kitten

用 Blender 5.3 程序化构建的橘猫幼崽模型：四脚腾空的「伸展式奔跑」姿态，虎斑花纹、白肚皮 / 白袜子 / 白尾尖，大眼睛、粉鼻头、胡须和粉色耳内，配一套可直接出图的影棚灯光与相机。

全部几何、花纹、材质、灯光都由 `build_cat.py` 生成，不依赖任何外部素材。

![overview](renders/overview.png)

## 成品文件

| 文件 | 说明 |
| --- | --- |
| `running_kitten.blend` | 完整 Blender 工程：`RunningCat` 集合（小猫）+ `Studio` 集合（无缝背景幕、4 盏面光、4 个机位） |
| `running_kitten.glb` | 仅小猫模型（glTF 2.0，Y-up，含顶点色 `COLOR_0`、材质与父子层级），可直接拖入 three.js / Unity / Unreal / Godot 等 |
| `renders/hero.png` | 3/4 前视主图（1600×1200） |
| `renders/side.png` | 正侧面轮廓图（1600×1200） |
| `renders/face.png` | 面部特写（1600×1200） |
| `renders/rear.png` | 3/4 后视（1600×1200） |
| `renders/turntable.gif` | 360° 转台预览（24 帧，720×540） |
| `renders/overview.png` | 四视图拼图 |
| `build_cat.py` | 建模 / 上色 / 打光 / 渲染 / 导出 一键脚本 |
| `render_turntable.py` | 打开 `.blend` 渲染 360° 转台序列并合成 GIF |

## 模型规格

- **姿态**：腾空伸展式奔跑——近侧前腿前探即将落地、远侧前腿收折于胸前、近侧后腿向后蹬伸、远侧后腿收拢于腹下，尾巴向后拖出并上卷成问号。
- **尺寸**（1 单位 = 1 米，可按需整体缩放）：长约 2.46 m（含尾巴），高约 1.64 m（耳尖），宽约 0.93 m（含胡须）。
- **朝向 / 原点**：面向 +X，Z 向上；原点位于躯干正下方的地面上（Z=0 为地面）。GLB 已按 glTF 规范转为 Y-up。
- **面数**：GLB 合计 242,120 三角面 / 121,706 顶点；其中 `Cat_Body` 107,218 顶点（约 21.4 万三角面），其余为眼睛、鼻子、嘴线、胡须、内耳等独立部件。
- **材质**：共 10 个 Principled 材质。毛发（`M_CatFur`）用逐顶点颜色属性 `Col` 驱动底色，并叠加 Sheen + 细微噪波凹凸；眼睛为多层几何（深色眼眶 → 金黄外虹膜 → 草绿内虹膜 → 竖瞳 → 高光）；鼻头、耳内带轻微次表面散射。
- **花纹**：全部烘焙在顶点色里——躯干 / 四肢 / 尾巴的环状虎斑、额头「M」纹、脸颊短纹、白色肚皮 / 胸兜 / 口鼻 / 四只白袜 / 白尾尖。

## 打开工程

用 Blender 5.3 打开 `running_kitten.blend`：

- `RunningCat` 集合里所有部件都挂在 `Cat_Body` 下，移动 / 旋转 / 缩放 `Cat_Body` 即可整体操作小猫。
- `Studio` 集合里有 4 个相机（`Cam_hero`、`Cam_side`、`Cam_rear`、`Cam_face`）、4 盏面光（暖主光、冷补光、轮廓光、顶光）和弧形无缝背景幕。切换场景相机后按 `F12` 即可复现对应渲染图（背景幕朝向已按 `Cam_hero` 摆好；换机位时可参考 `build_cat.py` 中的 `place_backdrop`）。
- 渲染器为 Cycles（OptiX GPU，不可用时自动回退 CPU），色彩管理 AgX / Medium High Contrast。

> 当前模型是**定格的奔跑姿态**，未绑定骨骼 / 未做奔跑循环动画。如果需要在引擎里播放 gallop 动画，可以在此基础上加骨架与蒙皮（或告诉我，我再补一版带走路 / 奔跑循环的绑定版本）。

## 重新生成 / 二次修改

### 一键重建

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup -P build_cat.py -- --samples 160 --res 1600x1200
```

常用参数（写在 `--` 之后）：

| 参数 | 作用 |
| --- | --- |
| `--preview` | 快速预览：960×720、40 采样，只存 `preview.blend` 不导出 GLB |
| `--views hero,side,rear,face` | 选择要渲染的机位 |
| `--tag v2` | 渲染文件名加后缀，如 `hero_v2.png`（不覆盖成品） |
| `--samples 160` / `--res 1600x1200` | 采样数 / 分辨率 |
| `--voxel 0.0085` | 体素重构精度（越小越精细、网格越密；默认 0.0085） |
| `--no-render` / `--no-export` | 跳过渲染 / 跳过导出 GLB |

在 4070 Laptop 上整套流程约 25 秒。

### 转台 GIF

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b running_kitten.blend -P render_turntable.py
```

帧会输出到 `renders/turntable_frames/`。合成 GIF 需要 Pillow：Blender 自带 Python 没有 Pillow 时脚本会保留 PNG 帧并给出提示，用系统 Python 合成即可：

```python
from PIL import Image
import glob
files = sorted(glob.glob('renders/turntable_frames/tt_*.png'))
frames = [Image.open(f).convert('RGB') for f in files]
pal = [f.quantize(colors=200, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG) for f in frames]
pal[0].save('renders/turntable.gif', save_all=True, append_images=pal[1:], duration=90, loop=0, optimize=True)
```

### 改造模型

`build_cat.py` 顶部是"参数化设计稿"，改数值后重跑即可：

- `TORSO_CHAIN` / `TORSO_BLOBS` / `NECK_CHAIN` / `HEAD_BLOBS`：躯干、胸腔、脖子、头部、腮帮、口鼻的体块位置与半径；
- `EARS`：耳根、耳尖、底宽、底厚、朝向；
- `LEGS`：四条腿的关节坐标与半径、脚掌朝向与大小（改这里就能换姿势，比如收腿、落地、扑跃）；`SOCK_START` 控制白袜起点；
- `TAIL_CHAIN`：尾巴折线与粗细；
- `C_*` 调色板 与 `paint_body()`：底色、虎斑、白斑的分布；
- `EYE_DIRS`：眼睛在头上的位置方向；`build_eyes` 里是各层尺寸；
- `build_studio()`：灯光、4 个机位参数与背景色。

### 实现流程（`build_cat.py`）

1. **体块拼装**：用一个 bmesh 累积椭球 / 锥形胶囊（躯干、头、耳、四肢、脚趾、尾巴），组成带自交的封闭壳体。
2. **体素融合**：Remesh 修改器 `VOXEL`（0.0085）+ Smooth 修改器，把体块融合成光滑连续、带黏土 / 手办质感的整体皮肤——约 3~4 秒。
3. **虎斑上色**：按世界坐标计算条纹 / 白斑遮罩写入 POINT 域顶点色，并沿网格边做两次轻度扩散消除锯齿。
4. **表情细节**：在最终网格上用 BVH 射线投射定位——多层椭球大眼、圆角三角形粉鼻、贴合口鼻曲面的「ω」嘴线、NURBS 曲线转网格的 6 根胡须、独立的内耳锥体。
5. **影棚与出图**：程序化弧形背景幕 + 4 盏面光 + Cycles OptiX 渲染；保存 `.blend` 并导出 `.glb`。
