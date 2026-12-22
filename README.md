# runcat · 酷跑小猫

一款适合 6–10 岁小朋友玩的浏览器 3D 跑酷游戏，主角是用 Blender 程序化建模的橘猫幼崽 **Running Kitten**。
小猫会自动向前奔跑，小朋友只需要 **跳** 和 **滑铲** 两个动作，就能收集小星星、躲开可爱的小障碍，跑得越远越棒！

- `model/` — 小猫模型工程与导出资产（**只读**，详见 `model/README.md`）
- `game/` — 跑酷游戏源码（Vite + three.js）
- `game/docs/` — 截图与自动化验收记录

## 在线试玩

**https://easyon.github.io/runcat/**

每次推送到 `main` 时，GitHub Actions（`.github/workflows/deploy-pages.yml`）会自动安装依赖、构建 `game/` 并部署到 GitHub Pages。

## 截图

| 开始界面 | 游戏进行中（跳过积木路障） |
| --- | --- |
| ![开始界面](game/docs/screenshots/01-start-screen.png) | ![游戏进行中](game/docs/screenshots/02-gameplay.png) |

| 滑铲钻过彩虹帘 | 结束界面 |
| --- | --- |
| ![滑铲过彩虹帘](game/docs/screenshots/02b-gate-slide.png) | ![结束界面](game/docs/screenshots/03-gameover.png) |

更多验收截图（都在 `game/docs/screenshots/`）：

- 手机竖屏：`04-mobile-start.png`、`05-mobile-playing.png`
- 窄屏 HUD 极限场景（连击 + 磁铁 + 5 位数分数）：`06-narrow-hud-360.png`、`06b-narrow-hud-320.png`
- 手机横屏开始界面：`07-landscape-start.png`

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

界面文字和反馈按小朋友的阅读习惯做了放大与高对比：主要文字 / 按钮对比度按 WCAG AA 调整（渐变按钮等大号粗体文字 ≥ 3:1，普通文字 ≥ 4.5:1，详见 `game/docs/verification.md` 的实测表），辅助文字最小 14px，静音按钮、主按钮与触屏按钮等触控目标 ≥ 44px。失败提示是鼓励式的（“跑得真棒！”），没有恐怖或暴力内容。

**无障碍与键盘**：分数、爱心与结束结果带 `aria-live="polite"` 文本状态，允许双指缩放页面；键盘 `Tab` 聚焦静音按钮后可正常用 `Enter` / `Space` 切换（不会误触发跳跃），结束界面聚焦「再跑一次！」后也可用 `Enter` / `Space` 重开。鼠标 / 触摸点完静音按钮会把焦点还给页面，之后按空格仍是跳跃。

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
> `game/package-lock.json` 的 `resolved` 地址指向官方 `https://registry.npmjs.org`（已用 `npm ci` 重新安装验证）。

## 自动化验收

`game/scripts/verify.mjs` 用 Playwright 无头 Chromium 跑完整流程并截图：

```bash
cd game
npx playwright install chromium   # 首次需要；本机已有 Chromium 时会自动复用缓存
npm run build
npm run verify                    # 启动 preview 服务 → 桌面端 + 移动端 + 窄屏/横屏探测
```

最近一次结果：**40 项检查全部通过，控制台 0 error / 0 warning**，详见 [`game/docs/verification.md`](game/docs/verification.md)。
覆盖：开始界面、点击开始、键盘静音（焦点在按钮上不误触发跳跃）、空格跳跃、跳跃 / 滑铲越过三种障碍、吃星星与连击、磁铁道具与吸星、撞击扣心与爱心无障碍文本、爱心耗尽结束、结束分数 / 最高分 / localStorage 一致性、一键重开、键盘聚焦按钮 Enter 重开、点击画面跳跃、窗口缩放、触屏按钮与上下滑手势、竖屏布局、viewport 允许缩放、移动端画质降级、触控目标尺寸、360 / 320 宽 HUD 极限场景不裁切、844×390 横屏卡片与主按钮高度。

## 画质分级

`game/src/quality.js` 按设备能力自动选择档位（也可用 `?quality=high|medium|low` 强制，用于验证）：

| 档位 | 触发条件（自动） | DPR 上限 | 阴影贴图 | 装饰物阴影 | 抗锯齿 |
| --- | --- | --- | --- | --- | --- |
| high | 桌面且非小屏 | 2 | 2048 | 开 | 开 |
| medium | 触屏 / 窗口宽 ≤ 820px | 1.5 | 1024 | 关 | 开 |
| low | 窄屏（短边 ≤ 360px）或移动端 ≤ 4 核 / ≤ 4GB 内存 | 1.25 | 512 | 关 | 关 |

小猫、障碍物与星星的关键阴影在任何档位都保留。

## 目录结构

```
runcat/
├─ AGENTS.md
├─ README.md
├─ model/                     # 只读模型资产
└─ game/
   ├─ index.html              # 页面骨架 + UI 覆盖层 + 无障碍语义
   ├─ public/
   │  └─ running_kitten.glb   # 模型副本（与 model/ 下原文件一致）
   ├─ src/
   │  ├─ main.js              # 入口
   │  ├─ game.js              # 状态机、主循环、计分、相机、调试钩子
   │  ├─ config.js            # 速度 / 跳跃 / 间距 / 碰撞等可调参数
   │  ├─ quality.js           # 画质分级（DPR / 阴影 / 抗锯齿）
   │  ├─ world.js             # 天空、云、跑道、路沿、树、远山
   │  ├─ cat.js               # 加载 GLB、跳跃 / 滑铲物理、程序化奔跑动效
   │  ├─ entities.js          # 障碍物 / 星星 / 磁铁模型与对象池
   │  ├─ level.js             # 关卡生成、间距控制、碰撞判定
   │  ├─ effects.js           # 尘土与闪光粒子池
   │  ├─ input.js             # 键盘 / 点击 / 滑动 / 触屏按钮输入
   │  ├─ audio.js             # WebAudio 合成音效（无外部音频文件）
   │  ├─ ui.js                # HUD、开始 / 结束 / 加载界面、aria-live 状态
   │  └─ styles.css           # 糖果色 UI、高对比文字与响应式布局
   ├─ scripts/verify.mjs      # Playwright 自动化验收
   └─ docs/
      ├─ verification.md      # 验证记录、对比度实测与人工验收清单
      └─ screenshots/         # 验收截图
```

## 实现说明

- **技术栈**：Vite 8 + three.js 0.188（ES modules），纯前端静态构建，无后端、无账号、无网络请求（除加载本地模型）。
- **主角**：`running_kitten.glb` 是静态奔跑姿态、无骨骼。游戏里用程序化动效让它“活”起来：奔跑起伏、侧倾、俯仰、起跳拉伸、落地压扁、滑铲压缩、无敌闪烁、磁铁光环，再加脚后跟尘土粒子。
- **障碍与收集物**：全部用 three.js 基础几何体（圆角盒、圆柱、球、圆环、挤出星形）现场拼出，配色明亮圆润；对象池复用，不反复创建释放几何体。
- **难度**：速度从 13 缓慢升到 24（约 90 秒），障碍到达间隔从 1.6s 降到 1.15s；碰撞窗口刻意做宽（跳跃有 0.14s 落地前缓冲、空中按滑铲会快速下坠并在落地后接滑铲）。
- **计时与渲染**：主循环使用 `THREE.Timer`（含页面可见性处理），阴影类型用当前 three.js 支持的 `PCFShadowMap`，控制台无弃用 / 移除警告。
- **音频**：所有音效由 WebAudio 实时合成（跳跃、滑铲、吃星星音高随连击升高、磁铁、碰撞“啵”、结束与开始提示音），首次交互后才创建 / 恢复 AudioContext；右上角可静音。
- **计分一致性**：每帧先累加距离分，再做碰撞结算；结束界面的得分、最高分、内部状态、HUD 与 `localStorage` 使用同一个取整结果。
- **调试钩子**：`window.__runcat.state()` 返回当前只读状态快照（含画质档位、DPR、磁铁吸星数等），供自动化验收脚本读取；不影响正常游玩。

## 已知限制

- `model/` 中的小猫没有骨骼动画，奔跑感完全来自程序化变换与粒子；不是逐帧腿部动画。
- 移动端 / 小屏已自动降画质（见上表），但**未在实体低端手机 / 核显上实测帧率**，只验证了画质参数确实生效；如仍卡顿可用 `?quality=low` 强制最低档。模型本体（`model/` 只读，副本 24.2 万三角面）未做减面。
- 自动化验收在无头 Chromium（软件 WebGL）里完成，音效只验证了代码路径不报错，未做真机听感验收；触屏手势用 PointerEvent 模拟，未在实体手机上人工试玩（iOS Safari 的真实触摸行为未覆盖）。
- 竖屏下为了把整条跑道装进画面，镜头会拉远，小猫会比横屏略小。
- 无障碍已补充 aria-live 文本状态、键盘按钮操作与页面缩放；尚未做完整屏幕阅读器流程、色弱模式或系统“减少动态效果”之外的专项适配。
