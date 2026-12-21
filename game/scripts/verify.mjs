#!/usr/bin/env node
/**
 * 无头浏览器验收脚本：
 *   npm run build && npm run verify
 *
 * 覆盖：开始界面 → 点击开始 → 空格跳跃 → 收集星星得分 → 越过障碍不掉心 →
 * 撞击扣心 → 爱心耗尽结束 → 一键重开 → 画布点击跳跃 → 移动端（触屏按钮 / 滑动 / 竖屏）。
 * 截图输出到 game/docs/screenshots/。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SHOT_DIR = path.join(ROOT, 'docs', 'screenshots');
const PORT = Number(process.env.RUNCAT_PORT || 4179);
const BASE_URL = process.env.RUNCAT_BASE_URL || `http://127.0.0.1:${PORT}/`;
const DIST = path.join(ROOT, 'dist');

fs.mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function findChromiumExecutable() {
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return bundled;
  } catch {
    /* ignore */
  }
  const cacheRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright'),
    path.join(os.homedir(), '.cache', 'ms-playwright'),
  ].filter(Boolean);
  for (const root of cacheRoots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs
      .readdirSync(root)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      for (const rel of [
        ['chrome-win64', 'chrome.exe'],
        ['chrome-win', 'chrome.exe'],
        ['chrome-linux', 'chrome'],
        ['chrome-linux64', 'chrome'],
        ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
      ]) {
        const p = path.join(root, dir, ...rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`预览服务器没有在 ${timeoutMs}ms 内启动: ${url}`);
}

async function startPreviewServer() {
  if (process.env.RUNCAT_BASE_URL) return null;
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('未找到 dist/，请先执行 npm run build');
  }
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  child.stderr.on('data', (d) => process.stderr.write(`[preview] ${d}`));
  await waitForServer(BASE_URL);
  return child;
}

function attachErrorCollectors(page) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText || 'failed';
    if (failure !== 'net::ERR_ABORTED') errors.push(`requestfailed: ${req.url()} (${failure})`);
  });
  return errors;
}

const getState = (page) => page.evaluate(() => (window.__runcat ? window.__runcat.state() : null));

async function waitForState(page, predicate, { timeout = 60000, interval = 60, label = 'condition' } = {}) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    last = await getState(page);
    if (last && predicate(last)) return last;
    await page.waitForTimeout(interval);
  }
  throw new Error(`等待超时: ${label}; 最后状态=${JSON.stringify(last)}`);
}

async function waitReady(page) {
  return waitForState(page, (s) => s.state === 'ready', { timeout: 90000, label: '进入开始界面 (ready)' });
}

// ---------- 桌面端 ----------
async function runDesktop(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const errors = attachErrorCollectors(page);

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  const ready = await waitReady(page);
  check('开始界面出现', ready.state === 'ready' && (await page.locator('#start-screen').isVisible()), `modelLoaded=${ready.modelLoaded}`);
  check(
    '小猫模型加载且尺寸合理',
    ready.modelLoaded && ready.modelSize.y > 1.0 && ready.modelSize.y < 1.8,
    `size=${JSON.stringify(ready.modelSize)}`,
  );
  check('开始界面只有一个主按钮', (await page.locator('#start-screen button').count()) === 1);

  // 渲染几帧后截图
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(SHOT_DIR, '01-start-screen.png') });

  // 点击开始
  await page.locator('#btn-start').click({ force: true });
  const playing = await waitForState(page, (s) => s.state === 'playing', { timeout: 15000, label: '开始游戏' });
  check('点击开始进入游戏', playing.state === 'playing' && playing.hearts === 3, `hearts=${playing.hearts}`);

  // 空格跳跃
  await page.keyboard.press('Space');
  let maxJump = 0;
  let sawAir = false;
  const jumpDeadline = Date.now() + 15000;
  while (Date.now() < jumpDeadline) {
    const s = await getState(page);
    if (!s) break;
    if (s.jumpHeight > 0.05) {
      sawAir = true;
      maxJump = Math.max(maxJump, s.jumpHeight);
    }
    if (sawAir && s.grounded && s.jumpHeight === 0) break;
    await page.waitForTimeout(50);
  }
  check('按空格能跳起来并落地', sawAir && maxJump > 0.8, `最高跳起=${maxJump.toFixed(2)}`);

  // 连续处理前 3 组障碍（固定顺序：积木路障 = 跳、彩虹帘 = 滑、水坑 = 跳），
  // 验证两种动作都能安全通过、能吃到星星得分。
  let scoreBeforeFirst = null;
  let totalCleared = 0;
  let shotTaken = false;
  let slideShotTaken = false;
  for (let round = 0; round < 3; round++) {
    const target = await waitForState(
      page,
      (s) =>
        s.state === 'playing' &&
        s.nearestObstacle &&
        s.nearestObstacle.z > -7.2 &&
        s.nearestObstacle.z < -4.6,
      { timeout: 60000, label: `第 ${round + 1} 组障碍接近` },
    );
    const targetType = target.nearestObstacle.type;
    const targetZ = target.nearestObstacle.z;
    if (scoreBeforeFirst === null) scoreBeforeFirst = target.score;
    if (targetType === 'gate') {
      await page.keyboard.press('ArrowDown');
    } else {
      await page.keyboard.press('Space');
    }
    // 等到动作生效后截图（第一次跳跃 / 滑铲各截一张）
    try {
      if (targetType === 'gate') {
        await waitForState(
          page,
          (s) =>
            s.state === 'playing' &&
            s.sliding &&
            s.nearestObstacle &&
            s.nearestObstacle.z > -2.4,
          { timeout: 5000, interval: 25, label: '滑铲生效' },
        );
      } else {
        await waitForState(page, (s) => s.jumpHeight > 1.2 && s.state === 'playing', {
          timeout: 5000,
          interval: 25,
          label: '跳跃生效',
        });
      }
    } catch {
      /* 截图不阻塞主流程 */
    }
    if (!shotTaken && targetType !== 'gate') {
      shotTaken = true;
      await page.screenshot({ path: path.join(SHOT_DIR, '02-gameplay.png') });
    } else if (!slideShotTaken && targetType === 'gate') {
      slideShotTaken = true;
      await page.screenshot({ path: path.join(SHOT_DIR, '02b-gate-slide.png') });
    }

    // 等这组障碍过去：它被处理后会换成更远处的下一组障碍
    await waitForState(
      page,
      (s) =>
        s.state !== 'playing' ||
        s.hearts < 3 ||
        !s.nearestObstacle ||
        s.nearestObstacle.z < targetZ - 1.5,
      { timeout: 30000, label: `越过第 ${round + 1} 组障碍` },
    );
    const afterPass = await getState(page);
    if (afterPass.state === 'playing' && afterPass.hearts === 3) totalCleared++;
    else break;
    if (round === 0) {
      check(
        `按提示动作越过「${targetType}」不掉心`,
        afterPass.hearts === 3,
        `hearts=${afterPass.hearts} score ${scoreBeforeFirst}→${afterPass.score}`,
      );
      check(
        '能得分 / 吃到星星',
        afterPass.score > scoreBeforeFirst && afterPass.combo >= 1,
        `score=${afterPass.score} combo=${afterPass.combo}`,
      );
    } else if (round === 1) {
      check(
        `按提示动作越过「${targetType}」不掉心`,
        afterPass.hearts === 3,
        `hearts=${afterPass.hearts} score=${afterPass.score} sliding=${afterPass.sliding}`,
      );
    }
  }
  check('连续越过 3 组不同障碍', totalCleared === 3, `cleared=${totalCleared}`);

  // 撞障碍扣心 & 观察磁铁道具：不再操作，轮询等待下一次撞击
  let magnetSeen = false;
  let magnetBadgeSeen = false;
  let hitState = null;
  const hitDeadline = Date.now() + 90000;
  while (Date.now() < hitDeadline) {
    const s = await getState(page);
    if (!s) break;
    if (s.magnetTime > 0 && !magnetSeen) {
      magnetSeen = true;
      magnetBadgeSeen = await page
        .locator('#magnet-badge')
        .evaluate((el) => el.classList.contains('show'))
        .catch(() => false);
    }
    if (s.state !== 'playing' || s.hearts < 3) {
      hitState = s;
      break;
    }
    await page.waitForTimeout(40);
  }
  check('吃到磁铁道具并显示倒计时', magnetSeen && magnetBadgeSeen);
  check('撞击障碍扣除一颗爱心', !!hitState && hitState.hearts === 2 && hitState.state === 'playing', `hearts=${hitState?.hearts}`);

  // 继续不操作直到游戏结束
  const overState = await waitForState(page, (s) => s.state === 'gameover', { timeout: 120000, label: '爱心耗尽结束' });
  check('爱心耗尽后结束', overState.state === 'gameover' && overState.hearts === 0, `score=${overState.score}`);
  await page.waitForTimeout(500);
  const overVisible = await page.locator('#gameover-screen').isVisible();
  const finalScoreText = await page.locator('#final-score').textContent();
  check('结束界面展示得分', overVisible && Number(finalScoreText) === overState.score, `显示=${finalScoreText} 实际=${overState.score}`);
  await page.screenshot({ path: path.join(SHOT_DIR, '03-gameover.png') });

  // 一键重开
  await page.locator('#btn-restart').click({ force: true });
  const restarted = await waitForState(page, (s) => s.state === 'playing' && s.hearts === 3, {
    timeout: 15000,
    label: '重开游戏',
  });
  await page.waitForTimeout(400);
  const restartedLater = await getState(page);
  check(
    '一键重开恢复满血并重新奔跑',
    restarted.state === 'playing' && restarted.hearts === 3 && restartedLater.elapsed > restarted.elapsed,
    `elapsed ${restarted.elapsed}→${restartedLater.elapsed}`,
  );

  // 画布点击 = 跳跃
  await page.mouse.click(640, 560);
  let clickJump = 0;
  const clickDeadline = Date.now() + 8000;
  while (Date.now() < clickDeadline) {
    const s = await getState(page);
    if (s && s.jumpHeight > clickJump) clickJump = s.jumpHeight;
    if (clickJump > 0.5) break;
    await page.waitForTimeout(40);
  }
  check('点击画面也能跳跃', clickJump > 0.5, `jumpHeight=${clickJump.toFixed(2)}`);

  // 窗口缩放不破版
  await page.setViewportSize({ width: 960, height: 600 });
  await page.waitForTimeout(500);
  const resized = await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    return {
      canvasW: c.width,
      canvasH: c.height,
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  check(
    '窗口缩放后画布跟随且无横向溢出',
    Math.abs(resized.canvasW - resized.innerW) <= 2 && Math.abs(resized.canvasH - resized.innerH) <= 2 && !resized.overflowX,
    JSON.stringify(resized),
  );

  check('桌面端无控制台报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
  return errors;
}

// ---------- 移动端（触屏 / 竖屏） ----------
async function runMobile(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const errors = attachErrorCollectors(page);

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  const ready = await waitReady(page);
  check('移动端竖屏进入开始界面', ready.state === 'ready' && (await page.locator('#btn-start').isVisible()));
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('竖屏无横向溢出 / 破版', noOverflow);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(SHOT_DIR, '04-mobile-start.png') });

  await page.locator('#btn-start').tap({ force: true });
  await waitForState(page, (s) => s.state === 'playing', { timeout: 15000, label: '移动端开始游戏' });
  const controlsVisible = await page.locator('#btn-jump').isVisible();
  check('触屏模式下显示跳跃 / 滑铲大按钮', controlsVisible);

  // 触屏按钮跳跃
  await page.locator('#btn-jump').tap({ force: true });
  let maxJump = 0;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const s = await getState(page);
    if (s && s.jumpHeight > maxJump) maxJump = s.jumpHeight;
    if (maxJump > 0.5) break;
    await page.waitForTimeout(40);
  }
  check('点击触屏“跳跃”按钮能跳', maxJump > 0.5, `jumpHeight=${maxJump.toFixed(2)}`);

  // 等落地，再测下滑 / 上滑手势
  await waitForState(page, (s) => s.grounded, { timeout: 10000, label: '落地' });
  await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    const rect = c.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const make = (type, y) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        pointerType: 'touch',
        isPrimary: true,
        clientX: x,
        clientY: y,
      });
    c.dispatchEvent(make('pointerdown', 420));
    c.dispatchEvent(make('pointerup', 310));
  });
  let slidOrJumped = false;
  const swipeDeadline = Date.now() + 8000;
  while (Date.now() < swipeDeadline) {
    const s = await getState(page);
    if (s && (s.sliding || s.jumpHeight > 0.3)) {
      slidOrJumped = true;
      break;
    }
    await page.waitForTimeout(40);
  }
  check('画布上滑手势能触发跳跃', slidOrJumped);

  // 等落地再测下滑 = 滑铲
  await waitForState(page, (s) => s.grounded && !s.sliding, { timeout: 10000, label: '落地恢复' });
  await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    const rect = c.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const make = (type, y) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 8,
        pointerType: 'touch',
        isPrimary: true,
        clientX: x,
        clientY: y,
      });
    c.dispatchEvent(make('pointerdown', 300));
    c.dispatchEvent(make('pointerup', 420));
  });
  let slid = false;
  const slideDeadline = Date.now() + 6000;
  while (Date.now() < slideDeadline) {
    const s = await getState(page);
    if (s && s.sliding) {
      slid = true;
      break;
    }
    await page.waitForTimeout(40);
  }
  check('画布下滑手势能触发滑铲', slid);
  await page.screenshot({ path: path.join(SHOT_DIR, '05-mobile-playing.png') });

  check('移动端无控制台报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
  return errors;
}

// ---------- 入口 ----------
let server = null;
let browser = null;
let exitCode = 0;

try {
  console.log(`[verify] 启动预览服务 ${BASE_URL}`);
  server = await startPreviewServer();

  const executablePath = findChromiumExecutable();
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
  });
  console.log(`[verify] Chromium: ${executablePath || browser.version()}`);

  const t0 = Date.now();
  await runDesktop(browser);
  await runMobile(browser);
  console.log(`[verify] 用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
} catch (err) {
  console.error('[verify] 运行失败:', err);
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) {
    server.kill();
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[verify] 共 ${results.length} 项检查，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`);
if (failed.length) {
  exitCode = 1;
  for (const f of failed) console.log(`  ✗ ${f.name} ${f.detail}`);
}
process.exit(exitCode);
