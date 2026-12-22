import * as THREE from 'three';
import { CONFIG } from './config.js';
import { AudioManager } from './audio.js';
import { createInput } from './input.js';
import { UI, readBest, writeBest } from './ui.js';
import { World } from './world.js';
import { Cat } from './cat.js';
import { Effects } from './effects.js';
import { Level } from './level.js';
import { detectQuality } from './quality.js';

/**
 * 游戏状态机：loading → ready → playing → gameover → (restart) playing。
 * 负责渲染、主循环、计分、爱心、连击、道具、镜头与 UI 协调。
 */
export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ui = new UI();
    this.audio = new AudioManager();
    this.ui.setMuted(this.audio.muted);

    this.state = 'loading';
    this.best = readBest();
    this.ui.setStartBest(this.best);

    // ---- 画质分级与渲染器 ----
    this.quality = detectQuality();
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dprCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // ---- 场景 ----
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 16 / 9, 0.1, 420);
    this.scene.add(this.camera);
    this.cameraBase = { x: 0, y: CONFIG.camera.position.y, z: CONFIG.camera.position.z };

    this.world = new World(this.scene, {
      shadowMapSize: this.quality.shadowMapSize,
      sceneryShadows: this.quality.sceneryShadows,
    });
    this.cat = new Cat(this.scene);
    this.effects = new Effects(this.scene);
    this.level = new Level(this.scene, {
      onStar: (star) => this._collectStar(star),
      onMagnet: (magnet) => this._collectMagnet(magnet),
      onHit: (obs) => this._handleHit(obs),
    });

    // ---- 玩法状态 ----
    this.scoreFloat = 0;
    this.hearts = CONFIG.hearts;
    this.combo = 0;
    this.comboTimer = 0;
    this.elapsed = 0;
    this.distance = 0;
    this.speed = CONFIG.speed.idle;
    this.invincible = 0;
    this.magnetTime = 0;
    this.gameOverAge = 0;
    this.shake = 0;
    this.dustTimer = 0;

    this.timer = new THREE.Timer();
    this.timer.connect(document);

    // ---- UI 与输入 ----
    this.ui.bindHandlers({
      onStart: () => {
        this.audio.unlock();
        this.audio.click();
        this.startRun();
      },
      onRestart: () => {
        this.audio.unlock();
        this.startRun();
      },
      onMute: () => {
        this.audio.unlock();
        return this.audio.toggleMuted();
      },
    });

    createInput({
      canvas,
      onAction: (action) => this.handleAction(action),
      onFirstGesture: () => this.audio.unlock(),
    });

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this._snapCamera();
    this.ui.setState('loading');
  }

  async init() {
    try {
      await this.cat.load((p) => this.ui.setLoadingProgress(p * 100));
      this.ui.setLoadingProgress(100);
      this._enterReady();
      this.timer.update();
      this.renderer.setAnimationLoop((timestamp) => this._frame(timestamp));
    } catch (err) {
      console.error('[runcat] 初始化失败:', err);
      this.ui.showFatal('小猫暂时跑不起来，请刷新页面再试一次～');
    }
  }

  _enterReady() {
    this.state = 'ready';
    this.speed = CONFIG.speed.idle;
    this.cat.reset();
    this.effects.clear();
    this.ui.setStartBest(this.best);
    this.ui.setState('ready');
    this._snapCamera();
  }

  startRun() {
    if (this.state === 'loading') return;
    if (this.state === 'playing') return;
    this.audio.unlock();
    this.state = 'playing';
    this.level.reset();
    this.cat.reset();
    this.effects.clear();
    this.scoreFloat = 0;
    this.hearts = CONFIG.hearts;
    this.combo = 0;
    this.comboTimer = 0;
    this.elapsed = 0;
    this.distance = 0;
    this.speed = CONFIG.speed.start;
    this.invincible = 0;
    this.magnetTime = 0;
    this.gameOverAge = 0;
    this.shake = 0;
    this.dustTimer = 0;
    this.ui.resetHud(this.best);
    this.ui.setState('playing');
    this._snapCamera();
    this.audio.start();
  }

  handleAction(action) {
    if (action === 'primary') {
      if (this.state === 'ready') {
        this.startRun();
        return;
      }
      if (this.state === 'gameover') {
        // 刚结束时防误触，稍等一下再允许空格重开
        if (this.gameOverAge > 0.55) this.startRun();
        return;
      }
      if (this.state === 'playing') {
        if (this.cat.requestJump()) this.audio.jump();
      }
      return;
    }
    if (action === 'slide') {
      if (this.state === 'playing' && this.cat.requestSlide()) {
        this.audio.slide();
      }
    }
  }

  // ---------- 主循环 ----------
  _frame(timestamp) {
    this.timer.update(timestamp);
    const dt = Math.min(this.timer.getDelta(), 0.05);

    if (this.state === 'playing') this._updatePlaying(dt);
    else if (this.state === 'ready') this._updateReady(dt);
    else if (this.state === 'gameover') this._updateGameOver(dt);
    else this.world.update(dt, 0);

    this._updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _updateReady(dt) {
    this.speed = CONFIG.speed.idle;
    this.world.update(dt, this.speed);
    this.cat.update(dt, { speed: this.speed, idle: true });
    this.effects.update(dt);
    this._emitDust(dt, true);
  }

  _updatePlaying(dt) {
    this.elapsed += dt;
    this.speed = Math.min(CONFIG.speed.max, CONFIG.speed.start + this.elapsed * CONFIG.speed.ramp);
    this.invincible = Math.max(0, this.invincible - dt);
    this.magnetTime = Math.max(0, this.magnetTime - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.cat.update(dt, {
      speed: this.speed,
      invincible: this.invincible > 0,
      magnet: this.magnetTime > 0,
    });
    this.world.update(dt, this.speed);
    // 先累加本帧距离分，再让 level.update 触发碰撞结算；
    // 这样死亡帧的结束界面分数、最高分、内部状态与 HUD 完全一致。
    this.distance += this.speed * dt;
    this.scoreFloat += this.speed * dt * CONFIG.scoring.distanceRate;
    this.level.update(dt, this.speed, this.cat, this.elapsed, this.magnetTime > 0);
    this.effects.update(dt);
    this._emitDust(dt, false);
    if (this.state === 'playing') this.ui.updateHud(this._hudState());
  }

  _updateGameOver(dt) {
    this.gameOverAge += dt;
    this.speed = Math.max(0, this.speed - CONFIG.speed.gameOverDecel * dt);
    this.world.update(dt, this.speed);
    this.cat.updateGameOver(dt);
    this.level.update(dt, this.speed, this.cat, this.elapsed, false);
    this.effects.update(dt);
  }

  _emitDust(dt, idle) {
    if (!this.cat.grounded) {
      this.dustTimer = 0.04;
      return;
    }
    this.dustTimer -= dt;
    if (this.dustTimer > 0) return;
    const sliding = this.cat.isSliding();
    this.dustTimer = sliding ? 0.045 : idle ? 0.12 : 0.085;
    this.effects.dust({
      x: (Math.random() - 0.5) * 0.45,
      y: 0.05,
      z: sliding ? 0.15 : 0.6,
    });
    if (sliding) {
      this.effects.dust({
        x: (Math.random() - 0.5) * 0.35,
        y: 0.1,
        z: 0.35,
      });
    }
  }

  // ---------- 事件回调 ----------
  _collectStar(star) {
    if (this.state !== 'playing') return;
    this.combo += 1;
    this.comboTimer = CONFIG.combo.window;
    const mult = Math.min(this.combo, CONFIG.combo.maxMultiplier);
    const points = CONFIG.scoring.starBase * mult;
    this.scoreFloat += points;
    this.effects.starSparkle({
      x: star.x,
      y: star.y,
      z: Math.max(-0.8, Math.min(0.5, star.z)),
    });
    this.audio.collect(this.combo);
    this.ui.popup(`+${points}`, mult >= 3 ? 'hot' : 'star');
    this.ui.updateHud(this._hudState());
  }

  _collectMagnet() {
    if (this.state !== 'playing') return;
    this.magnetTime = CONFIG.magnet.duration;
    this.effects.magnetSparkle({ x: 0, y: this.cat.centerY() + 0.2, z: 0 });
    this.audio.powerup();
    this.ui.popup('磁铁来啦！', 'magnet');
    this.ui.updateHud(this._hudState());
  }

  _handleHit(obs) {
    if (this.state !== 'playing' || this.invincible > 0) return;
    this.hearts = Math.max(0, this.hearts - 1);
    this.combo = 0;
    this.comboTimer = 0;
    this.invincible = CONFIG.invincibleTime;
    this.shake = 1;
    this.audio.hit();
    this.effects.hitBurst({ x: 0, y: 0.9, z: Math.max(-0.6, Math.min(0.6, obs.z)) });
    this.ui.popup('哎呀，小心！', 'hit');
    this.ui.updateHud(this._hudState());
    if (this.hearts <= 0) this._endRun();
  }

  _endRun() {
    if (this.state !== 'playing') return;
    this.state = 'gameover';
    this.gameOverAge = 0;
    this.magnetTime = 0;
    this.invincible = 0;

    const score = Math.floor(this.scoreFloat);
    const newBest = score > this.best;
    if (newBest) {
      this.best = score;
      writeBest(score);
    }
    this.audio.gameOver();
    this.ui.setStartBest(this.best);
    this.ui.showGameOver({ score, best: this.best, newBest });
  }

  _hudState() {
    const score = Math.floor(this.scoreFloat);
    return {
      score,
      hearts: this.hearts,
      combo: this.combo,
      comboMult: Math.min(Math.max(this.combo, 1), CONFIG.combo.maxMultiplier),
      magnetTime: this.magnetTime,
      best: Math.max(this.best, score),
    };
  }

  // ---------- 相机 ----------
  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dprCap));
    this.renderer.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // 竖屏 / 窄屏时把相机拉远抬高，保证跑道两侧都在画面内
    const scale = aspect < 1 ? 1 + (1 - aspect) * 1.05 : 1;
    this.cameraBase = {
      x: CONFIG.camera.position.x,
      y: CONFIG.camera.position.y * scale,
      z: CONFIG.camera.position.z * scale,
    };
  }

  _snapCamera() {
    this.camera.position.set(this.cameraBase.x, this.cameraBase.y, this.cameraBase.z);
    this.camera.fov = CONFIG.camera.fov;
    this.camera.updateProjectionMatrix();
    const look = CONFIG.camera.lookAt;
    this.camera.lookAt(look.x, look.y, look.z);
  }

  _updateCamera(dt) {
    const followY = this.cat.y * CONFIG.camera.followY;
    const slidingDip = this.state === 'playing' && this.cat.isSliding() ? -0.28 : 0;
    const k = 1 - Math.exp(-dt * CONFIG.camera.smoothing);

    this.camera.position.x += (this.cameraBase.x - this.camera.position.x) * k;
    this.camera.position.y += (this.cameraBase.y + followY + slidingDip - this.camera.position.y) * k;
    this.camera.position.z += (this.cameraBase.z - this.camera.position.z) * k;

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.4);
      const amp = this.shake * this.shake * 0.3;
      this.camera.position.x += (Math.random() - 0.5) * amp * 2;
      this.camera.position.y += (Math.random() - 0.5) * amp * 2;
    }

    // 速度越快视野越开阔一点
    const speedT = this.state === 'playing'
      ? Math.min(1, Math.max(0, (this.speed - CONFIG.speed.start) / (CONFIG.speed.max - CONFIG.speed.start)))
      : 0;
    const targetFov = CONFIG.camera.fov + speedT * 5;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 3));
      this.camera.updateProjectionMatrix();
    }

    const look = CONFIG.camera.lookAt;
    this.camera.lookAt(look.x, look.y + followY * 0.8 + slidingDip * 0.5, look.z);
  }

  // ---------- 自动化验证钩子 ----------
  debugApi() {
    return {
      state: () => this.getDebugState(),
    };
  }

  getDebugState() {
    const ms = this.cat.modelSize;
    return {
      state: this.state,
      score: Math.floor(this.scoreFloat),
      hearts: this.hearts,
      combo: this.combo,
      comboMult: Math.min(Math.max(this.combo, 1), CONFIG.combo.maxMultiplier),
      distance: Math.floor(this.distance),
      speed: Number(this.speed.toFixed(2)),
      elapsed: Number(this.elapsed.toFixed(2)),
      jumpHeight: Number(this.cat.y.toFixed(3)),
      grounded: this.cat.grounded,
      sliding: this.cat.isSliding(),
      invincible: this.invincible > 0,
      magnetTime: Number(this.magnetTime.toFixed(2)),
      best: this.best,
      quality: this.quality.tier,
      pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
      shadowMapSize: this.quality.shadowMapSize,
      pulledStars: this.level.pulledStarCount(),
      modelLoaded: this.cat.ready,
      modelSize: {
        x: Number(ms.x.toFixed(2)),
        y: Number(ms.y.toFixed(2)),
        z: Number(ms.z.toFixed(2)),
      },
      nearestObstacle: this.level.nextObstacle(),
      nearestStar: this.level.nextStar(),
    };
  }
}
