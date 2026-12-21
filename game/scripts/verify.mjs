#!/usr/bin/env node
/**
 * 无头浏览器验收脚本：
 *   npm run build && npm run verify
 *
 * 覆盖：开始界面 → 点击开始 → 键盘静音 / 空格跳跃 → 收集星星得分 → 越过三种障碍 →
 * 磁铁吸星 → 撞击扣心 → 爱心耗尽结束 → 分数一致性 → 一键重开 / 键盘重开 →
 * 点击画面跳跃 → 窗口缩放 → 移动端（触屏按钮 / 滑动 / 竖屏 / 画质降级）→
 * 窄屏 HUD 溢出探测；同时断言控制台 0 error / 0 warning。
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

function attachConsoleCollectors(page) {
  const errors = [];
  const warnings = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    else if (msg.type() === 'warning') warnings.push(`console.warn: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText || 'failed';
    if (failure !== 'net::ERR_ABORTED') errors.push(`requestfailed: ${req.url()} (${failure})`);
  });
  return { errors, warnings };
}

function checkConsole(label, { errors, warnings }) {
  const all = [...errors, ...warnings];
  check(`${label}控制台 0 error / 0 warning`, all.length === 0, all.slice(0, 3).join(' | '));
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

async function pollPeak(page, pick, done, timeoutMs = 8000, interval = 40) {
  let peak = 0;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await getState(page);
    if (!s) break;
    const v = pick(s);
    if (v > peak) peak = v;
    if (done(s, peak)) break;
    await page.waitForTimeout(interval);
  }
  return peak;
}

// ---------- 桌面端 ----------
async function runDesktop(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const consoleLog = attachConsoleCollectors(page);

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  const ready = await waitReady(page);
  check(
    '开始界面出现',
    ready.state === 'ready' && (await page.locator('#start-screen').isVisible()),
    `modelLoaded=${ready.modelLoaded}`,
  );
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

  // 无障碍 live region 初始文本
  const liveInit = await page.evaluate(() => ({
    hearts: document.getElementById('hearts-status')?.textContent,
    heartsLive: document.getElementById('hearts-status')?.getAttribute('aria-live'),
    scoreLive: document.getElementById('score-status')?.getAttribute('aria-live'),
  }));
  check(
    '分数 / 爱心有 aria-live 文本状态',
    liveInit.heartsLive === 'polite' &&
      liveInit.scoreLive === 'polite' &&
      liveInit.hearts === '剩余 3 颗爱心',
    JSON.stringify(liveInit),
  );

  // 键盘聚焦静音按钮：Enter / Space 走原生 click，不触发跳跃
  await page.locator('#btn-mute').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(180);
  const muteAfterEnter = await page.evaluate(() => ({
    text: document.getElementById('btn-mute').textContent.trim(),
    pressed: document.getElementById('btn-mute').getAttribute('aria-pressed'),
    stored: localStorage.getItem('runcat.muted'),
    active: document.activeElement?.id,
  }));
  const sMute1 = await getState(page);
  check(
    '聚焦静音按钮按 Enter 可静音且不触发跳跃',
    muteAfterEnter.text === '🔇' &&
      muteAfterEnter.pressed === 'true' &&
      muteAfterEnter.stored === '1' &&
      sMute1.jumpHeight < 0.05,
    `${JSON.stringify(muteAfterEnter)} jump=${sMute1.jumpHeight}`,
  );
  await page.keyboard.press('Space');
  await page.waitForTimeout(180);
  const muteAfterSpace = await page.evaluate(() => ({
    text: document.getElementById('btn-mute').textContent.trim(),
    pressed: document.getElementById('btn-mute').getAttribute('aria-pressed'),
    stored: localStorage.getItem('runcat.muted'),
    active: document.activeElement?.id,
  }));
  const sMute2 = await getState(page);
  check(
    '聚焦静音按钮按 Space 可取消静音且不触发跳跃',
    muteAfterSpace.text === '🔊' &&
      muteAfterSpace.pressed === 'false' &&
      muteAfterSpace.stored === '0' &&
      sMute2.jumpHeight < 0.05,
    `${JSON.stringify(muteAfterSpace)} jump=${sMute2.jumpHeight}`,
  );
  await page.locator('#btn-mute').blur();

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
  let magnetPullSeen = false;
  let hitState = null;
  const hitDeadline = Date.now() + 90000;
  while (Date.now() < hitDeadline) {
    const s = await getState(page);
    if (!s) break;
    if (s.magnetTime > 0) {
      if (!magnetSeen) {
        magnetSeen = true;
        magnetBadgeSeen = await page
          .locator('#magnet-badge')
          .evaluate((el) => el.classList.contains('show'))
          .catch(() => false);
      }
      if (s.pulledStars > 0) magnetPullSeen = true;
    }
    if (s.state !== 'playing' || s.hearts < 3) {
      hitState = s;
      break;
    }
    await page.waitForTimeout(40);
  }
  // 如果刚好在撞击前没采样到，再多看一小会儿磁铁是否仍在吸星
  if (magnetSeen && !magnetPullSeen) {
    const pullDeadline = Date.now() + 3000;
    while (Date.now() < pullDeadline && !magnetPullSeen) {
      const s = await getState(page);
      if (s.state !== 'playing' || s.magnetTime <= 0) break;
      if (s.pulledStars > 0) magnetPullSeen = true;
      await page.waitForTimeout(40);
    }
  }
  check('吃到磁铁道具并显示倒计时', magnetSeen && magnetBadgeSeen);
  check('磁铁能把附近的星星吸过来', magnetPullSeen);
  check(
    '撞击障碍扣除一颗爱心',
    !!hitState && hitState.hearts === 2 && hitState.state === 'playing',
    `hearts=${hitState?.hearts}`,
  );
  const heartsLiveAfterHit = await page.evaluate(() => document.getElementById('hearts-status')?.textContent);
  check('爱心扣减同步到无障碍文本', heartsLiveAfterHit === '剩余 2 颗爱心', `text=${heartsLiveAfterHit}`);

  // 继续不操作直到游戏结束
  const overState = await waitForState(page, (s) => s.state === 'gameover', { timeout: 120000, label: '爱心耗尽结束' });
  check('爱心耗尽后结束', overState.state === 'gameover' && overState.hearts === 0, `score=${overState.score}`);
  await page.waitForTimeout(500);
  const overVisible = await page.locator('#gameover-screen').isVisible();
  const finalScoreText = await page.locator('#final-score').textContent();
  check(
    '结束界面展示得分',
    overVisible && Number(finalScoreText) === overState.score,
    `显示=${finalScoreText} 实际=${overState.score}`,
  );
  const finalBestText = await page.locator('#final-best').textContent();
  const overExtra = await page.evaluate(() => ({
    storedBest: Number(localStorage.getItem('runcat.best') || 0),
    status: document.getElementById('gameover-status')?.textContent || '',
    heartsLive: document.getElementById('hearts-status')?.textContent || '',
  }));
  check(
    '结束得分、最高分、内部状态与 localStorage 完全一致',
    Number(finalBestText) === overState.best &&
      overState.best === Math.max(overState.score, overState.best) &&
      overExtra.storedBest === overState.best &&
      overExtra.status.includes(String(overState.score)) &&
      overExtra.heartsLive === '爱心用完了，游戏结束',
    `best 显示=${finalBestText} 状态=${overState.best} 存储=${overExtra.storedBest} status=${overExtra.status}`,
  );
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
  const clickJump = await pollPeak(
    page,
    (s) => s.jumpHeight,
    (s, peak) => peak > 0.5,
    8000,
  );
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
    Math.abs(resized.canvasW - resized.innerW) <= 2 &&
      Math.abs(resized.canvasH - resized.innerH) <= 2 &&
      !resized.overflowX,
    JSON.stringify(resized),
  );
  await page.setViewportSize({ width: 1280, height: 720 });

  // 第二次跑到结束，验证「聚焦按钮 + Enter」键盘重开（不再点鼠标）
  await waitForState(page, (s) => s.state === 'gameover', { timeout: 120000, label: '第二次结束（键盘重开）' });
  await page.waitForTimeout(300);
  await page.locator('#btn-restart').focus();
  const focusedId = await page.evaluate(() => document.activeElement?.id);
  await page.keyboard.press('Enter');
  const kbRestarted = await waitForState(page, (s) => s.state === 'playing' && s.hearts === 3, {
    timeout: 15000,
    label: '键盘重开',
  });
  check(
    '聚焦「再跑一次！」按 Enter 可键盘重开',
    focusedId === 'btn-restart' && kbRestarted.state === 'playing' && kbRestarted.hearts === 3,
    `focus=${focusedId} state=${kbRestarted.state}`,
  );
  // 键盘重开后焦点回到页面，空格仍可跳跃
  await page.keyboard.press('Space');
  const kbJump = await pollPeak(page, (s) => s.jumpHeight, (s, peak) => peak > 0.5, 8000);
  check('键盘重开后按空格仍能跳跃', kbJump > 0.5, `jumpHeight=${kbJump.toFixed(2)}`);

  checkConsole('桌面端', consoleLog);
  await context.close();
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
  const consoleLog = attachConsoleCollectors(page);

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  const ready = await waitReady(page);
  check('移动端竖屏进入开始界面', ready.state === 'ready' && (await page.locator('#btn-start').isVisible()));
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('竖屏无横向溢出 / 破版', noOverflow);

  const viewportMeta = await page.evaluate(() => ({
    content: document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '',
    maxScale: window.visualViewport ? Math.max(window.visualViewport.scale, 1) : 1,
  }));
  check(
    '允许用户缩放（未禁用 viewport 缩放）',
    !/user-scalable\s*=\s*no/i.test(viewportMeta.content) && !/maximum-scale/i.test(viewportMeta.content),
    viewportMeta.content,
  );
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(SHOT_DIR, '04-mobile-start.png') });

  await page.locator('#btn-start').tap({ force: true });
  const mobilePlaying = await waitForState(page, (s) => s.state === 'playing', {
    timeout: 15000,
    label: '移动端开始游戏',
  });
  check(
    '移动端自动降级画质（DPR 上限 / 阴影贴图缩小）',
    (mobilePlaying.quality === 'medium' || mobilePlaying.quality === 'low') &&
      mobilePlaying.pixelRatio <= 1.5 &&
      mobilePlaying.shadowMapSize <= 1024,
    `quality=${mobilePlaying.quality} dpr=${mobilePlaying.pixelRatio} shadow=${mobilePlaying.shadowMapSize}`,
  );
  const controlsVisible = await page.locator('#btn-jump').isVisible();
  check('触屏模式下显示跳跃 / 滑铲大按钮', controlsVisible);
  const touchSize = await page.evaluate(() => {
    const ids = ['btn-jump', 'btn-slide', 'btn-mute'];
    return Object.fromEntries(
      ids.map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return [id, { w: Math.round(r.width), h: Math.round(r.height) }];
      }),
    );
  });
  check(
    '移动端触控目标均 ≥ 44px',
    Object.values(touchSize).every((r) => r.w >= 44 && r.h >= 44),
    JSON.stringify(touchSize),
  );

  // 触屏按钮跳跃
  await page.locator('#btn-jump').tap({ force: true });
  const maxJump = await pollPeak(page, (s) => s.jumpHeight, (s, peak) => peak > 0.5, 10000);
  check('点击触屏“跳跃”按钮能跳', maxJump > 0.5, `jumpHeight=${maxJump.toFixed(2)}`);

  // 等落地，再测上滑手势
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

  checkConsole('移动端', consoleLog);
  await context.close();
}

// ---------- 窄屏 HUD 溢出探测（320 / 360 宽，连击 + 磁铁 + 5 位数分数同时出现） ----------
async function runNarrowHudProbe(browser) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const consoleLog = attachConsoleCollectors(page);

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  const ready = await waitReady(page);
  check(
    '窄屏自动切到低画质档（DPR / 阴影 / 抗锯齿降级）',
    ready.quality === 'low' && ready.pixelRatio <= 1.25 && ready.shadowMapSize <= 512,
    `quality=${ready.quality} dpr=${ready.pixelRatio} shadow=${ready.shadowMapSize}`,
  );
  await page.locator('#btn-start').click({ force: true });
  await waitForState(page, (s) => s.state === 'playing', { timeout: 15000, label: '窄屏开始游戏' });

  const injectWorstCase = () =>
    page.evaluate(() => {
      document.getElementById('combo-badge').classList.add('show');
      document.getElementById('magnet-badge').classList.add('show');
      document.getElementById('combo-text').textContent = '连击 ×5';
      document.getElementById('score-value').textContent = '99999';
    });

  // 注入最坏情况（连击 + 磁铁 + 5 位分数）后立刻在同一个 JS 任务里量尺寸，
  // 避免游戏下一帧把分数改回去导致测到的是 1 位数。
  const measure = () =>
    page.evaluate(() => {
      document.getElementById('combo-badge').classList.add('show');
      document.getElementById('magnet-badge').classList.add('show');
      document.getElementById('combo-text').textContent = '连击 ×5';
      document.getElementById('score-value').textContent = '99999';
      const rect = (el) => {
        const b = el.getBoundingClientRect();
        return {
          left: Math.round(b.left),
          right: Math.round(b.right),
          top: Math.round(b.top),
          bottom: Math.round(b.bottom),
          width: Math.round(b.width),
          height: Math.round(b.height),
        };
      };
      const mute = rect(document.getElementById('btn-mute'));
      const score = rect(document.querySelector('.score-box'));
      const best = rect(document.querySelector('.best-line'));
      const hearts = rect(document.getElementById('hearts'));
      const combo = rect(document.getElementById('combo-badge'));
      const magnet = rect(document.getElementById('magnet-badge'));
      return {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        mute,
        score,
        best,
        hearts,
        combo,
        magnet,
        scoreTextAtMeasure: document.getElementById('score-value').textContent,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });

  const judge = (m) => {
    const leftRight = Math.max(m.hearts.right, m.combo.right, m.magnet.right);
    const rightLeft = Math.min(m.score.left, m.best.left, m.mute.left);
    const safe = 8;
    return {
      ok:
        m.mute.right <= m.innerW - safe &&
        m.mute.left >= 0 &&
        m.mute.top >= 0 &&
        m.mute.width >= 44 &&
        m.mute.height >= 44 &&
        leftRight <= rightLeft - 2 &&
        m.score.right <= m.innerW - safe &&
        !m.overflowX,
      detail: `mute=[${m.mute.left},${m.mute.right}] vw=${m.innerW} leftMax=${leftRight} rightMin=${rightLeft} muteSize=${m.mute.width}x${m.mute.height} overflowX=${m.overflowX}`,
    };
  };

  await injectWorstCase();
  const m360 = await measure();
  const j360 = judge(m360);
  await page.screenshot({ path: path.join(SHOT_DIR, '06-narrow-hud-360.png') });
  check(
    '360 宽 HUD 连击 + 磁铁 + 5 位分数不裁切静音按钮',
    j360.ok && m360.scoreTextAtMeasure === '99999',
    j360.detail,
  );

  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(300);
  const m320 = await measure();
  const j320 = judge(m320);
  await page.screenshot({ path: path.join(SHOT_DIR, '06b-narrow-hud-320.png') });
  check(
    '320 宽 HUD 连击 + 磁铁 + 5 位分数不裁切静音按钮',
    j320.ok && m320.scoreTextAtMeasure === '99999',
    j320.detail,
  );

  // 手机横屏（844×390）：开始卡片不超出视口，主按钮触控高度 ≥ 44px
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
  await waitReady(page);
  await page.waitForTimeout(400);
  const landscape = await page.evaluate(() => {
    const card = document.querySelector('.start-card').getBoundingClientRect();
    const btn = document.getElementById('btn-start').getBoundingClientRect();
    return {
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      cardTop: Math.round(card.top),
      cardBottom: Math.round(card.bottom),
      btnW: Math.round(btn.width),
      btnH: Math.round(btn.height),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  await page.screenshot({ path: path.join(SHOT_DIR, '07-landscape-start.png') });
  check(
    '844×390 横屏开始卡片不超出视口且主按钮 ≥ 44px',
    landscape.cardTop >= 0 &&
      landscape.cardBottom <= landscape.innerH &&
      landscape.btnH >= 44 &&
      !landscape.overflowX,
    JSON.stringify(landscape),
  );

  checkConsole('窄屏 / 横屏探测页', consoleLog);
  await context.close();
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
  await runNarrowHudProbe(browser);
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
