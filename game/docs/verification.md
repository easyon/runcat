# 验证记录 · 酷跑小猫 MVP（第 1 轮审查修复后）

- 日期：2026-12-22
- 分支：`feat/runner-mvp`（基线 `main` @ `38b0e14`；首版提交 `78ebe48`，本轮修复提交见 `git log`）
- 环境：Windows 11，Node.js v24.14.1，npm 10.9.0
- 浏览器：无头 Chromium（Playwright 1.66.1 驱动本机缓存的 `chromium-1248/chrome-win64/chrome.exe`，软件 WebGL）

## 1. 安装与构建

`package-lock.json` 的 45 条 `resolved` 已全部改为官方 `https://registry.npmjs.org`（与首版相比仅替换 URL，版本与 integrity 不变），并用 `npm ci` 从官方源重新安装验证：

```text
$ cd game && npm ci --no-audit --no-fund
added 19 packages in 2s

$ npm run build
> runcat-game@0.1.0 build
> vite build

vite v8.4.5 building client environment for production...
transforming...
✓ 22 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   5.42 kB │ gzip:   1.82 kB
dist/assets/index-DgcEwdmh.css   12.22 kB │ gzip:   3.70 kB
dist/assets/index-DblsoKua.js   712.31 kB │ gzip:  183.06 kB

✓ built in 149ms
```

开发服务器冒烟（首版记录，命令未变）：`npm run dev -- --port 5188` 下 `GET /` 与 `GET /running_kitten.glb` 均返回 HTTP 200（GLB 6,996,008 字节）。

## 2. 自动化验收（`npm run verify`）

脚本 `game/scripts/verify.mjs` 自动启动 `vite preview`（端口 4179），用 Playwright 同时验证桌面端、移动端与窄屏 / 横屏探测页。
真实键盘事件（Space / ArrowDown / Enter）、鼠标点击、触屏 tap 与 PointerEvent 滑动都会走一遍输入层，游戏状态通过只读调试钩子 `window.__runcat.state()` 断言。
控制台监听器现在同时收集 `error` 与 `warning`，并要求两者都为 0。

```text
$ npm run verify
> runcat-game@0.1.0 verify
> node scripts/verify.mjs

[verify] 启动预览服务 http://127.0.0.1:4179/
[verify] Chromium: C:\Users\xcc\AppData\Local\ms-playwright\chromium-1248\chrome-win64\chrome.exe
[PASS] 开始界面出现 — modelLoaded=true
[PASS] 小猫模型加载且尺寸合理 — size={"x":0.75,"y":1.29,"z":1.97}
[PASS] 开始界面只有一个主按钮
[PASS] 点击开始进入游戏 — hearts=3
[PASS] 分数 / 爱心有 aria-live 文本状态 — {"hearts":"剩余 3 颗爱心","heartsLive":"polite","scoreLive":"polite"}
[PASS] 聚焦静音按钮按 Enter 可静音且不触发跳跃 — {"text":"🔇","pressed":"true","stored":"1","active":"btn-mute"} jump=0
[PASS] 聚焦静音按钮按 Space 可取消静音且不触发跳跃 — {"text":"🔊","pressed":"false","stored":"0","active":"btn-mute"} jump=0
[PASS] 按空格能跳起来并落地 — 最高跳起=2.54
[PASS] 按提示动作越过「hurdle」不掉心 — hearts=3 score 72→267
[PASS] 能得分 / 吃到星星 — score=267 combo=7
[PASS] 按提示动作越过「gate」不掉心 — hearts=3 score=689 sliding=true
[PASS] 连续越过 3 组不同障碍 — cleared=3
[PASS] 吃到磁铁道具并显示倒计时
[PASS] 磁铁能把附近的星星吸过来
[PASS] 撞击障碍扣除一颗爱心 — hearts=2
[PASS] 爱心扣减同步到无障碍文本 — text=剩余 2 颗爱心
[PASS] 爱心耗尽后结束 — score=2465
[PASS] 结束界面展示得分 — 显示=2465 实际=2465
[PASS] 结束得分、最高分、内部状态与 localStorage 完全一致 — best 显示=2465 状态=2465 存储=2465 status=游戏结束，本次得分 2465，最高分 2465，是新纪录
[PASS] 一键重开恢复满血并重新奔跑 — elapsed 0→0.41
[PASS] 点击画面也能跳跃 — jumpHeight=0.53
[PASS] 窗口缩放后画布跟随且无横向溢出 — {"canvasW":960,"canvasH":600,"innerW":960,"innerH":600,"overflowX":false}
[PASS] 聚焦「再跑一次！」按 Enter 可键盘重开 — focus=btn-restart state=playing
[PASS] 键盘重开后按空格仍能跳跃 — jumpHeight=0.62
[PASS] 桌面端控制台 0 error / 0 warning
[PASS] 移动端竖屏进入开始界面
[PASS] 竖屏无横向溢出 / 破版
[PASS] 允许用户缩放（未禁用 viewport 缩放） — width=device-width, initial-scale=1.0, viewport-fit=cover
[PASS] 移动端自动降级画质（DPR 上限 / 阴影贴图缩小） — quality=medium dpr=1.5 shadow=1024
[PASS] 触屏模式下显示跳跃 / 滑铲大按钮
[PASS] 移动端触控目标均 ≥ 44px — {"btn-jump":{"w":76,"h":76},"btn-slide":{"w":76,"h":76},"btn-mute":{"w":44,"h":44}}
[PASS] 点击触屏“跳跃”按钮能跳 — jumpHeight=0.63
[PASS] 画布上滑手势能触发跳跃
[PASS] 画布下滑手势能触发滑铲
[PASS] 移动端控制台 0 error / 0 warning
[PASS] 窄屏自动切到低画质档（DPR / 阴影 / 抗锯齿降级） — quality=low dpr=1.25 shadow=512
[PASS] 360 宽 HUD 连击 + 磁铁 + 5 位分数不裁切静音按钮 — mute=[306,350] vw=360 leftMax=111 rightMin=199 muteSize=44x44 overflowX=false
[PASS] 320 宽 HUD 连击 + 磁铁 + 5 位分数不裁切静音按钮 — mute=[266,310] vw=320 leftMax=111 rightMin=164 muteSize=44x44 overflowX=false
[PASS] 844×390 横屏开始卡片不超出视口且主按钮 ≥ 44px — {"innerW":844,"innerH":390,"cardTop":6,"cardBottom":213,"btnW":206,"btnH":49,"overflowX":false}
[PASS] 窄屏 / 横屏探测页控制台 0 error / 0 warning
[verify] 用时 30.0s

[verify] 共 40 项检查，通过 40 项，失败 0 项
```

各探测项的说明：

- **键盘静音（Minor 2）**：桌面端先 `focus #btn-mute`，再按 `Enter` / `Space`，验证图标切到 🔇 / 恢复 🔊, `aria-pressed` 与 `localStorage['runcat.muted']` 同步、`activeElement` 仍是静音按钮，且两次 `jumpHeight` 都为 0（不再误触发跳跃）；随后 `blur()`，按空格正常起跳（最高 2.54）。
- **键盘重开（Minor 2）**：第二次跑到结束时不再点鼠标，`focus #btn-restart` 后按 `Enter`，断言状态回到 `playing` 且 3 颗爱心；重开后按钮已失焦，按空格仍能跳。
- **分数一致性（Minor 1）**：结束帧先在 `_updatePlaying` 累加 `distance` / `scoreFloat` 再调用 `level.update()`；断言结束界面「本次得分 / 最高分」、内部 `state.score / state.best`、`localStorage['runcat.best']` 与 `#gameover-status` 文本完全相等。
- **磁铁吸星**：调试状态新增 `pulledStars`，磁铁生效期间断言至少有一颗星星进入被吸附状态（`pulledStarCount() > 0`）。
- **窄屏 HUD（Minor 3）**：在 360×640 与 320×568 下强制显示连击 + 磁铁徽章并把分数设为 `99999`，在同一个 JS 任务里立即读取 `getBoundingClientRect`：
  - 360 宽：静音按钮 `[306, 350]`，距右缘 10px；左侧徽章最右 111px，右侧栏最左 199px，间距 88px。
  - 320 宽：静音按钮 `[266, 310]`，距右缘 10px；左侧最右 111px，右侧栏最左 164px，间距 53px。
  - 两种宽度均无横向溢出，静音按钮 44×44。
- **横屏（Minor 4）**：844×390 下开始卡片 top=6 / bottom=213（完整在视口内），主按钮高 49px（≥44px），无横向溢出。
- **画质分级（Minor 6）**：移动端上下文（390×844，hasTouch）自动落到 `medium`（DPR 1.5、阴影 1024、关装饰阴影）；360 宽探测页自动落到 `low`（DPR 1.25、阴影 512、关抗锯齿）；桌面 1280×720 为 `high`。
- **控制台（Minor 7）**：`THREE.Timer` 替换 `Clock`、`PCFShadowMap` 替换已移除的 `PCFSoftShadowMap` 后，桌面、移动端、窄屏 / 横屏三个页面均 0 error / 0 warning。

## 3. 对比度实测（Minor 4）

按 WCAG 2.x 相对亮度公式对最终色值计算（渐变取两端；大号粗体文字阈值 3:1，普通文字 4.5:1，图形界面元素 3:1）：

| 元素 | 前景 / 背景 | 对比度 | 达标情况 |
| --- | --- | --- | --- |
| 主按钮 `.btn`（22–36px 粗体） | `#fff` / `#f2558c` → `#e03a72` → `#cf2f66` | 3.25 / 4.19 / 4.94 | ≥ 3:1 ✓（大字） |
| 触屏跳跃按钮（22–28px 粗体） | `#fff` / `#f2558c` → `#cf2f66` | 3.25 / 4.94 | ≥ 3:1 ✓ |
| 触屏滑铲按钮（22–28px 粗体） | `#fff` / `#128fbb` → `#0a6f96` | 3.70 / 5.63 | ≥ 3:1 ✓ |
| 连击徽章 `.combo-badge`（15–22px 粗体） | `#fff` / `#cf3f18` → `#a82c0c` | 4.80 / 6.93 | ≥ 4.5:1 ✓ |
| 最高分胶囊 `.best-line` | `#4f3a24` / `#fff3cf` | 9.66 | ✓ |
| 新纪录 `.new-best` | `#b8390e` / 奶油底 `#fffbf2` | 5.60 | ✓ |
| 操作提示强调词 `.howto-chip b` | `#b3204f` / `#fff6e2` | 6.04 | ✓ |
| 操作提示正文 `.howto-chip` | `#5a3d24` / `#fff6e2` | 9.18 | ✓ |
| 飘字 `.popup-star` / `-hot` / `-magnet` / `-hit`（24–44px 粗体） | `#8a4300` / `#a82a0a` / `#075e7c` / `#a82358` 对天空 `#7fd4ff` | 4.43 / 4.25 / 4.40 / 4.19 | ≥ 3:1 ✓（大字） |
| 爱心图标（图形元素，对天空 `#7fd4ff` / 浅天空 `#a8e2ff`） | `#d2134c` | 3.24 / 3.81 | ≥ 3:1 ✓ |
| 开始标题 `.game-title`（38–84px） | `#f23a6e` / `#fffbf2` | 3.63 | ≥ 3:1 ✓（大字） |
| 结束标题 `.over-title`（28–48px） | `#dd2f68` / `#fffbf2` | 4.34 | ≥ 3:1 ✓（大字） |
| 副标题 `.tagline` / `.over-sub` | `#4c3b5c` / `#fffbf2` | 9.74 | ✓ |
| 结果标签 `.result-label` | `#6b4a2e` / `#fff4dc` | 7.27 | ✓ |
| 最高分文字 `.start-score` | `#6b4a2e` / `#fffbf2` | 7.69 | ✓ |
| 英文小标 `.subtitle` | `#8a5f3c` / `#fffbf2` | 5.38 | ✓ |
| 磁铁徽章文字 | `#075873` / `#b8f0ff` | 6.39 | ✓ |
| 分数数字 | `#3a2a4d` / `#ffffff` | 12.98 | ✓ |

字号下限：`.howto-chip`、`.start-score`、`.result-label`、`.best-line`、`.subtitle` 均 ≥ 14px；触屏按钮副标题为 0.64em（最小 14.1px）；`max-height: 520px` 横屏下 `.tagline` 最小 14px。触控目标：静音按钮 ≥ 44×44（移动端实测 44×44），横屏主按钮 49px 高，触屏按钮 76×76。

## 4. 截图

| 文件 | 内容 | 来源 |
| --- | --- | --- |
| `screenshots/01-start-screen.png` | 开始界面（含“小水坑”与 W/S 提示，新对比度配色） | verify 桌面端 1280×720 |
| `screenshots/02-gameplay.png` | 游戏进行中：跳过积木路障、星星弧线、HUD 爱心 / 连击 / 分数 | verify 桌面端 |
| `screenshots/02b-gate-slide.png` | 滑铲压扁小猫钻过彩虹帘，吃到帘下星星，+50 飘字 | verify 桌面端 |
| `screenshots/03-gameover.png` | 结束界面：本次得分、最高分、新纪录、再跑一次按钮 | verify 桌面端 |
| `screenshots/04-mobile-start.png` | 手机竖屏开始界面（操作提示换行正常） | verify 移动端 390×844 |
| `screenshots/05-mobile-playing.png` | 手机竖屏游戏进行中：HUD、星星、彩虹帘、触屏按钮 | verify 移动端 |
| `screenshots/06-narrow-hud-360.png` | 360 宽下连击 + 磁铁徽章 + 分数 + 静音按钮的紧凑 HUD | 窄屏探测页 |
| `screenshots/06b-narrow-hud-320.png` | 320 宽下注入 5 位分数 99999 + 连击 + 磁铁的极限 HUD | 窄屏探测页 |
| `screenshots/07-landscape-start.png` | 844×390 手机横屏开始界面（卡片完整、主按钮 49px 高） | 窄屏 / 横屏探测页 |

## 5. 第 1 轮审查问题修复对照

| 编号 | 问题 | 修复要点 | 涉及文件 |
| --- | --- | --- | --- |
| Minor 1 | 死亡帧结算顺序 | 先累加 `distance` / `scoreFloat` 再 `level.update()`；结束后仅当仍在 `playing` 才刷新 HUD | `game/src/game.js` |
| Minor 2 | 键盘输入抢占按钮 | `input.js` 在焦点位于 `button / a / input / …` 时直接放行，不 `preventDefault`；鼠标点静音后 `blur()` 归还焦点，键盘激活保留焦点便于连续切换 | `game/src/input.js`、`game/src/ui.js` |
| Minor 3 | 窄屏 HUD 溢出 | 新增 `@media (max-width: 430px)`：隐藏「磁力时间」文字、缩短磁力条、缩小分数 / 心形 / 徽章，静音按钮固定 44px | `game/src/styles.css`、`game/index.html` |
| Minor 4 | 儿童可读性 | 加深按钮 / 徽章 / 飘字 / 标题 / 爱心配色并加描边阴影，字号下限提到 14px，静音与横屏主按钮 ≥ 44px；README 同步描述 | `game/src/styles.css`、`game/index.html`、`README.md` |
| Minor 5 | 屏幕阅读器与缩放 | 移除 `user-scalable=no` / `maximum-scale=1`；新增 `#hearts-status` / `#score-status` / `#gameover-status` 的 `aria-live="polite"` 文本状态（分数 1.2s 节流）、`aria-pressed`、对话框语义与 `.sr-only` | `game/index.html`、`game/src/ui.js`、`game/src/styles.css` |
| Minor 6 | 移动端性能 | 新增 `quality.js` 三档（DPR 上限 2 / 1.5 / 1.25、阴影贴图 2048 / 1024 / 512、装饰物阴影、抗锯齿），支持 `?quality=` 强制；README 已知限制同步 | `game/src/quality.js`、`game/src/game.js`、`game/src/world.js`、`README.md` |
| Minor 7 | 控制台警告 | `THREE.Clock` → `THREE.Timer`（`connect(document)` + 每帧 `update(timestamp)`）；`PCFSoftShadowMap` → `PCFShadowMap`；验收脚本断言 0 warning | `game/src/game.js`、`game/scripts/verify.mjs` |
| Nit 1 | 引导文案不一致 | 标语补“小水坑”，操作提示补 `W` / `S` | `game/index.html`、`README.md` |
| Nit 2 | lockfile 走第三方镜像 | 用官方 `registry.npmjs.org` 重新生成 `package-lock.json`（45 条 resolved 全为官方源），`npm ci` 验证 | `game/package-lock.json` |
| Nit 3 | 文档与覆盖缺口 | 更新 `verification.md`、README 已知限制；验收从 24 项扩到 40 项（静音键盘、键盘重开、磁铁吸星、窄屏 / 横屏、画质、无障碍、0 warning） | `game/docs/verification.md`、`README.md`、`game/scripts/verify.mjs` |

## 6. 人工验收清单（留给真人试玩）

自动化覆盖不到的部分，建议在真实设备上补一遍：

- [ ] 打开声音，确认跳跃 / 滑铲 / 吃星星 / 撞击 / 磁铁 / 结束音效音量合适、不刺耳；点右上角喇叭与 Tab + Enter 都能静音。
- [ ] 真实手机横屏与竖屏各玩一局：触屏上滑 / 下滑手感、底部大按钮、刘海 / 安全区不遮挡；观察中等 / 低画质档的帧率与观感。
- [ ] 连续玩到 60–90 秒，确认速度升高后仍可看清障碍与星星，难度可接受。
- [ ] 反复点「开始奔跑！」/「再跑一次！」、连续按空格，确认不会重复开局或卡死。
- [ ] 窗口从宽屏拖到窄屏再拖回，画面比例与 UI 正常。
- [ ] 打开系统 / 浏览器“减少动态效果”与屏幕阅读器，粗测按钮朗读与分数 / 爱心播报。

## 7. 已知风险与未覆盖项

- 音效只验证了 WebAudio 代码路径不抛异常，无头环境无法验证实际听感与音量平衡。
- 触屏手势是用合成 PointerEvent 测试的，未在实体手机上测试真实触摸事件的浏览器差异（主要为 iOS Safari 的 `pointerdown` 行为）。
- 画质分级只验证了参数生效（DPR / 阴影贴图 / 抗锯齿 / 装饰阴影），未在实体低端手机或核显上实测帧率；模型本体 24.2 万三角面未减面。
- 无障碍已补充 aria-live、键盘操作与页面缩放，但未做完整屏幕阅读器 / 色弱 / 高对比模式的专项走查。
- 对比度为静态色值计算，半透明背景、渐变中段与实际屏幕未逐像素采样。
