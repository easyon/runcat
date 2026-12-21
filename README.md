# runcat · 酷跑小猫

一款适合 6–10 岁小朋友玩的浏览器 3D 跑酷游戏，主角是用 Blender 程序化建模的橘猫幼崽 **Running Kitten**。
小猫会自动向前奔跑，小朋友只需要 **跳** 和 **滑铲** 两个动作，就能收集小星星、躲开可爱的小障碍，跑得越远越棒！

- `model/` — 小猫模型工程与导出资产（**只读**，详见 `model/README.md`）
- `game/` — 跑酷游戏源码（Vite + three.js）
- `game/docs/` — 截图与自动化验收记录

## 截图

| 开始界面 | 游戏进行中（跳过积木路障） |
| --- | --- |
| ![开始界面](game/docs/screenshots/01-start-screen.png) | ![游戏进行中](game/docs/screenshots/02-gameplay.png) |

| 滑铲钻过彩虹帘 | 结束界面 |
| --- | --- |
| ![滑铲过彩虹帘](game/docs/screenshots/02b-gate-slide.png) | ![结束界面](game/docs/screenshots/03-gameover.png) |

手机竖屏与横屏也已适配：`04-mobile-start.png`、`05-mobile-playing.png`（都在 `game/docs/screenshots/`）。

## 怎么玩

- **跳跃**：`空格` / `↑` / `W` / 鼠标点击画面 / 触屏轻点或上滑 / 右下角「跳跃」按钮
  - 跳过彩色积木路障和小水坑
- **滑铲**：`↓` / `S` / 触屏下滑 / 左下角「滑铲」按钮
  - 从彩虹帘下面钻过去
- **爱心**：一共 3 颗。撞到障碍会扣 1 颗并短暂无敌（小猫会闪一闪），爱心用完才结束。
- **收集与连击**：吃小星星加分，连续吃到会叠加连击倍率（最高 ×5）；一段时间没吃到或撞到障碍，连击会清零。
- **磁铁道具**：吃到磁铁后 7 秒内，附近的小星星会被吸过来。
- **分数**：跑得越远、吃得越多分越高；最高分会记在本机浏览器里。
- **重开**：结束界面点「再跑一次！」（或稍等片刻后按空格 / ↑），立刻满血重开。

界面文字和反馈都按小朋友的阅读习惯做了放大与高对比，失败提示是鼓励式的（“跑得真棒！”），没有恐怖或暴力内容。

## 本地运行

需要 Node.js 20.19+（已用 Node v24.14.1 / npm 10.9.0 验证）。

```bash
cd game
npm install
npm run dev      # 本地开发，默认 http://localhost:5173
npm run build    # 生产构建，输出到 game/dist
npm run preview  # 预览生产构建
```

> 游戏是纯静态站点，`game/dist/` 可以直接丢到任意静态服务器 / GitHub Pages（已配置 `base: './'` 相对路径）。
> 小猫模型从 `model/running_kitten.glb` 原样复制到 `game/public/running_kitten.glb`，原文件未改动。

## 自动化验收

`game/scripts/verify.mjs` 用 Playwright 无头 Chromium 跑完整流程并截图：

```bash
cd game
npx playwright install chromium   # 首次需要；本机已有 Chromium 时会自动复用缓存
npm run build
npm run verify                    # 启动 preview 服务 → 桌面端 + 移动端检查
```

最近一次结果：**24 项检查全部通过**，详见 [`game/docs/verification.md`](game/docs/verification.md)。
覆盖：开始界面、点击开始、空格跳跃、跳跃 / 滑铲越过三种障碍、吃星星与连击、磁铁道具、撞击扣心、爱心耗尽结束、得分展示、一键重开、点击画面跳跃、窗口缩放、触屏按钮与上下滑手势、竖屏布局、控制台零报错。

## 目录结构

```
runcat/
├─ AGENTS.md
├─ README.md
├─ model/                     # 只读模型资产
└─ game/
   ├─ index.html              # 页面骨架 + UI 覆盖层
   ├─ public/
   │  └─ running_kitten.glb   # 模型副本（与 model/ 下原文件一致）
   ├─ src/
   │  ├─ main.js              # 入口
   │  ├─ game.js              # 状态机、主循环、计分、相机、调试钩子
   │  ├─ config.js            # 速度 / 跳跃 / 间距 / 碰撞等可调参数
   │  ├─ world.js             # 天空、云、跑道、路沿、树、远山
   │  ├─ cat.js               # 加载 GLB、跳跃 / 滑铲物理、程序化奔跑动效
   │  ├─ entities.js          # 障碍物 / 星星 / 磁铁模型与对象池
   │  ├─ level.js             # 关卡生成、间距控制、碰撞判定
   │  ├─ effects.js           # 尘土与闪光粒子池
   │  ├─ input.js             # 键盘 / 点击 / 滑动 / 触屏按钮输入
   │  ├─ audio.js             # WebAudio 合成音效（无外部音频文件）
   │  ├─ ui.js                # HUD、开始 / 结束 / 加载界面
   │  └─ styles.css           # 糖果色 UI 与响应式布局
   ├─ scripts/verify.mjs      # Playwright 自动化验收
   └─ docs/
      ├─ verification.md      # 验证记录与人工验收清单
      └─ screenshots/         # 验收截图
```

## 实现说明

- **技术栈**：Vite 8 + three.js 0.188（ES modules），纯前端静态构建，无后端、无账号、无网络请求（除加载本地模型）。
- **主角**：`running_kitten.glb` 是静态奔跑姿态、无骨骼。游戏里用程序化动效让它“活”起来：奔跑起伏、侧倾、俯仰、起跳拉伸、落地压扁、滑铲压缩、无敌闪烁、磁铁光环，再加脚后跟尘土粒子。
- **障碍与收集物**：全部用 three.js 基础几何体（圆角盒、圆柱、球、圆环、挤出星形）现场拼出，配色明亮圆润；对象池复用，不反复创建释放几何体。
- **难度**：速度从 13 缓慢升到 24（约 90 秒），障碍到达间隔从 1.6s 降到 1.15s；碰撞窗口刻意做宽（跳跃有 0.14s 落地前缓冲、空中按滑铲会快速下坠并在落地后接滑铲）。
- **音频**：所有音效由 WebAudio 实时合成（跳跃、滑铲、吃星星音高随连击升高、磁铁、碰撞“啵”、结束与开始提示音），首次交互后才创建 / 恢复 AudioContext；右上角可静音。
- **调试钩子**：`window.__runcat.state()` 返回当前只读状态快照，供自动化验收脚本读取；不影响正常游玩。

## 已知限制

- `model/` 中的小猫没有骨骼动画，奔跑感完全来自程序化变换与粒子；不是逐帧腿部动画。
- 自动化验收在无头 Chromium（软件 WebGL）里完成，音效只验证了不报错，未做真实听感验收；触屏手势用 PointerEvent 模拟，未在实体手机上人工试玩。
- 竖屏下为了把整条跑道装进画面，镜头会拉远，小猫会比横屏略小。
