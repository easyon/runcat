# 验证记录 · 酷跑小猫 MVP

- 日期：2026-12-22
- 分支：`feat/runner-mvp`（基线 `main` @ `38b0e14`）
- 环境：Windows 11，Node.js v24.14.1，npm 10.9.0
- 浏览器：无头 Chromium（Playwright 1.66.1 驱动本机缓存的 `chromium-1248/chrome-win64/chrome.exe`，软件 WebGL）

## 1. 安装与构建

```text
$ cd game && npm install --no-audit --no-fund
added 19 packages in 8s

$ npm run build
> runcat-game@0.1.0 build
> vite build

vite v8.4.5 building client environment for production...
transforming...
✓ 21 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   4.63 kB │ gzip:   1.66 kB
dist/assets/index-D8wZ57hl.css   11.28 kB │ gzip:   3.45 kB
dist/assets/index-Bzvtp1-O.js   709.18 kB │ gzip: 181.99 kB

✓ built in 134ms
```

开发服务器冒烟（`npm run dev -- --port 5188`）：

- `GET /` → HTTP 200
- `GET /running_kitten.glb` → HTTP 200，6,996,008 字节（与 `model/running_kitten.glb` 大小一致）

## 2. 自动化验收（`npm run verify`）

脚本 `game/scripts/verify.mjs` 自动启动 `vite preview`（端口 4179），用 Playwright 同时验证桌面端与移动端。
真实键盘事件（Space / ArrowDown）、鼠标点击、触屏 tap 与 PointerEvent 滑动都会真正走一遍输入层，游戏状态通过只读调试钩子 `window.__runcat.state()` 断言。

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
[PASS] 按空格能跳起来并落地 — 最高跳起=2.54
[PASS] 按提示动作越过「hurdle」不掉心 — hearts=3 score 72→266
[PASS] 能得分 / 吃到星星 — score=266 combo=7
[PASS] 按提示动作越过「gate」不掉心 — hearts=3 score=689 sliding=true
[PASS] 连续越过 3 组不同障碍 — cleared=3
[PASS] 吃到磁铁道具并显示倒计时
[PASS] 撞击障碍扣除一颗爱心 — hearts=2
[PASS] 爱心耗尽后结束 — score=2765
[PASS] 结束界面展示得分 — 显示=2765 实际=2765
[PASS] 一键重开恢复满血并重新奔跑 — elapsed 0.01→0.42
[PASS] 点击画面也能跳跃 — jumpHeight=0.54
[PASS] 窗口缩放后画布跟随且无横向溢出 — {"canvasW":960,"canvasH":600,"innerW":960,"innerH":600,"overflowX":false}
[PASS] 桌面端无控制台报错
[PASS] 移动端竖屏进入开始界面
[PASS] 竖屏无横向溢出 / 破版
[PASS] 触屏模式下显示跳跃 / 滑铲大按钮
[PASS] 点击触屏“跳跃”按钮能跳 — jumpHeight=0.81
[PASS] 画布上滑手势能触发跳跃
[PASS] 画布下滑手势能触发滑铲
[PASS] 移动端无控制台报错
[verify] 用时 21.2s

[verify] 共 24 项检查，通过 24 项，失败 0 项
```

说明：

- “连续越过 3 组不同障碍”对应固定教学顺序：积木路障（跳）→ 彩虹帘（滑铲）→ 水坑（跳），全程不掉心。
- 撞击扣心后继续不操作，直到 3 颗爱心耗尽进入结束界面，再点「再跑一次！」验证重开。
- 移动端用 `390×844`、`isMobile`、`hasTouch` 的模拟上下文验证竖屏与触屏交互。
- 另外手动探测了 `844×390` 手机横屏：开始卡片完整落在 390px 高度内（top 6px / bottom 201px），游戏画面与触屏按钮无重叠。
- 无头环境里 `npm run verify` 需要 `npx playwright install chromium`（或本机已有 Chromium 缓存）；脚本会优先用 Playwright 自带浏览器，找不到时回退到 `ms-playwright/chromium-*` 缓存。

## 3. 截图

| 文件 | 内容 | 来源 |
| --- | --- | --- |
| `screenshots/01-start-screen.png` | 开始界面（标题、一句话说明、唯一主按钮，背景小猫在跑） | verify 桌面端 1280×720 |
| `screenshots/02-gameplay.png` | 游戏进行中：跳过积木路障、星星弧线、HUD 爱心 / 连击 / 分数 | verify 桌面端 |
| `screenshots/02b-gate-slide.png` | 滑铲压扁小猫钻过彩虹帘，吃到帘下星星，+50 飘字 | verify 桌面端 |
| `screenshots/03-gameover.png` | 结束界面：本次得分、最高分、新纪录、再跑一次按钮 | verify 桌面端 |
| `screenshots/04-mobile-start.png` | 手机竖屏开始界面 | verify 移动端 390×844 |
| `screenshots/05-mobile-playing.png` | 手机竖屏游戏进行中：HUD、星星、彩虹帘、触屏跳跃 / 滑铲按钮 | verify 移动端 |

## 4. 人工验收清单（留给真人试玩）

自动化覆盖不到的部分，建议在真实设备上补一遍：

- [ ] 打开声音，确认跳跃 / 滑铲 / 吃星星 / 撞击 / 磁铁 / 结束音效音量合适、不刺耳；点右上角喇叭能静音。
- [ ] 真实手机横屏与竖屏各玩一局：触屏上滑 / 下滑手感、底部大按钮、刘海 / 安全区不遮挡。
- [ ] 连续玩到 60–90 秒，确认速度升高后仍可看清障碍与星星，难度可接受。
- [ ] 反复点「开始奔跑！」/「再跑一次！」、连续按空格，确认不会重复开局或卡死。
- [ ] 窗口从宽屏拖到窄屏再拖回，画面比例与 UI 正常。

## 5. 已知风险与未覆盖项

- 音效只验证了 WebAudio 代码路径不抛异常，无头环境无法验证实际听感与音量平衡。
- 触屏手势是用合成 PointerEvent 测试的，未在实体手机上测试真实触摸事件的浏览器差异（主要为 iOS Safari 的 `pointerdown` 行为）。
- 模型为静态奔跑姿态（无骨骼），动效是程序化变换；低端集成显卡上 24 万三角面 + 2048 阴影可能掉帧，当前未做画质分级开关。
- 无障碍：按钮、键盘可玩；未做完整屏幕阅读器 / 色弱模式支持。
