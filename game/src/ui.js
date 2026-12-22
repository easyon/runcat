import { CONFIG, STORAGE_KEYS } from './config.js';

const HEART_PATH =
  'M12 21.2s-7.4-4.6-9.6-9.1C.9 8.7 2.6 4.9 6.1 4.2c2.2-.4 4.4.6 5.9 2.5 1.5-1.9 3.7-2.9 5.9-2.5 3.5.7 5.2 4.5 3.7 7.9-2.2 4.5-9.6 9.1-9.6 9.1z';

export class UI {
  constructor() {
    this.app = document.getElementById('app');
    this.hud = document.getElementById('hud');
    this.heartsEl = document.getElementById('hearts');
    this.heartsStatus = document.getElementById('hearts-status');
    this.scoreStatus = document.getElementById('score-status');
    this.gameoverStatus = document.getElementById('gameover-status');
    this.scoreValue = document.getElementById('score-value');
    this.bestValue = document.getElementById('best-value');
    this.comboBadge = document.getElementById('combo-badge');
    this.comboText = document.getElementById('combo-text');
    this.magnetBadge = document.getElementById('magnet-badge');
    this.magnetFill = document.getElementById('magnet-bar-fill');
    this.popups = document.getElementById('popups');
    this.btnMute = document.getElementById('btn-mute');

    this.startScreen = document.getElementById('start-screen');
    this.gameoverScreen = document.getElementById('gameover-screen');
    this.loadingScreen = document.getElementById('loading-screen');
    this.loadingText = document.getElementById('loading-text');
    this.loadingFill = document.getElementById('loading-fill');
    this.finalScore = document.getElementById('final-score');
    this.finalBest = document.getElementById('final-best');
    this.newBest = document.getElementById('new-best');
    this.startBest = document.getElementById('start-best');
    this.fatalError = document.getElementById('fatal-error');

    this.heartEls = [];
    for (let i = 0; i < CONFIG.hearts; i++) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.classList.add('heart');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', HEART_PATH);
      svg.appendChild(path);
      this.heartsEl.appendChild(svg);
      this.heartEls.push(svg);
    }

    // 只在内容变化时写 DOM，避免每帧无谓重排
    this._cache = {
      score: -1,
      hearts: -1,
      combo: -1,
      comboMult: -1,
      magnetShown: false,
      magnetPct: -1,
      best: -1,
    };
    this._lastScoreAnnounce = 0;
  }

  bindHandlers({ onStart, onRestart, onMute }) {
    const start = document.getElementById('btn-start');
    const restart = document.getElementById('btn-restart');

    start.addEventListener('click', () => {
      start.blur();
      onStart();
    });
    restart.addEventListener('click', () => {
      restart.blur();
      onRestart();
    });
    this.btnMute.addEventListener('click', (e) => {
      const muted = onMute();
      this.setMuted(muted);
      // 鼠标 / 触摸点完把焦点还给页面，之后按空格仍是跳跃；
      // 键盘（Enter / Space 触发 click，detail 为 0）保留焦点，方便连续切换。
      if (e.detail > 0) this.btnMute.blur();
    });
  }

  setMuted(muted) {
    this.btnMute.textContent = muted ? '🔇' : '🔊';
    this.btnMute.setAttribute('aria-label', muted ? '打开声音' : '关闭声音');
    this.btnMute.setAttribute('aria-pressed', String(muted));
    this.btnMute.title = muted ? '打开声音' : '关闭声音';
  }

  setState(state) {
    this.app.dataset.state = state;
    const hasTouch = isTouchDevice();
    this.app.classList.toggle('has-touch', hasTouch);
    this.startScreen.classList.toggle('hidden', state !== 'ready');
    this.gameoverScreen.classList.toggle('hidden', state !== 'gameover');
    this.loadingScreen.classList.toggle('hidden', state !== 'loading');
  }

  setLoadingProgress(pct) {
    this.loadingFill.style.width = `${Math.round(Math.min(100, Math.max(0, pct)))}%`;
  }

  showFatal(message) {
    this.loadingText.textContent = message;
    this.loadingFill.style.width = '100%';
    this.fatalError.textContent = message;
    this.fatalError.classList.remove('hidden');
  }

  setStartBest(best) {
    this.startBest.textContent = String(best);
  }

  showGameOver({ score, best, newBest }) {
    this.finalScore.textContent = String(score);
    this.finalBest.textContent = String(best);
    this.newBest.classList.toggle('hidden', !newBest);
    this.gameoverStatus.textContent = `游戏结束，本次得分 ${score}，最高分 ${best}${newBest ? '，是新纪录' : ''}`;
    this.setState('gameover');
  }

  resetHud(best) {
    this._cache.score = -1;
    this._cache.hearts = -1;
    this._cache.combo = -1;
    this._cache.comboMult = -1;
    this._cache.magnetShown = false;
    this._cache.magnetPct = -1;
    this._cache.best = -1;
    this._lastScoreAnnounce = 0;
    this.heartsEl.classList.remove('shake');
    this.comboBadge.classList.remove('show');
    this.magnetBadge.classList.remove('show');
    this.heartsStatus.textContent = `剩余 ${CONFIG.hearts} 颗爱心`;
    this.scoreStatus.textContent = '当前得分 0';
    this.gameoverStatus.textContent = '';
    this.updateHud({ score: 0, hearts: CONFIG.hearts, combo: 0, comboMult: 1, magnetTime: 0, best });
  }

  updateHud({ score, hearts, combo, comboMult, magnetTime, best }) {
    const c = this._cache;
    if (score !== c.score) {
      this.scoreValue.textContent = String(score);
      c.score = score;
      // 分数每帧都在涨，live region 做节流，避免刷屏
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (score > 0 && now - this._lastScoreAnnounce >= 1200) {
        this.scoreStatus.textContent = `当前得分 ${score}`;
        this._lastScoreAnnounce = now;
      }
    }
    if (best !== c.best) {
      this.bestValue.textContent = String(best);
      c.best = best;
    }
    if (hearts !== c.hearts) {
      if (c.hearts !== -1 && hearts < c.hearts) {
        this.heartsEl.classList.remove('shake');
        // force reflow to restart animation
        void this.heartsEl.offsetWidth;
        this.heartsEl.classList.add('shake');
      }
      this.heartEls.forEach((el, i) => el.classList.toggle('lost', i >= hearts));
      this.heartsStatus.textContent = hearts > 0 ? `剩余 ${hearts} 颗爱心` : '爱心用完了，游戏结束';
      c.hearts = hearts;
    }
    if (combo !== c.combo) {
      const show = combo >= 2;
      if (show) {
        this.comboText.textContent = `连击 ×${comboMult}`;
        if (c.combo >= 0 && combo > c.combo) {
          this.comboBadge.classList.remove('bump');
          void this.comboBadge.offsetWidth;
          this.comboBadge.classList.add('bump');
        }
      }
      this.comboBadge.classList.toggle('show', show);
      c.combo = combo;
      c.comboMult = comboMult;
    }
    const magnetOn = magnetTime > 0;
    if (magnetOn !== c.magnetShown) {
      this.magnetBadge.classList.toggle('show', magnetOn);
      c.magnetShown = magnetOn;
      c.magnetPct = -1;
    }
    if (magnetOn) {
      const pct = Math.round((magnetTime / CONFIG.magnet.duration) * 100);
      if (pct !== c.magnetPct) {
        this.magnetFill.style.width = `${pct}%`;
        c.magnetPct = pct;
      }
    }
  }

  popup(text, variant = 'star') {
    const el = document.createElement('div');
    el.className = `popup popup-${variant}`;
    el.textContent = text;
    el.style.setProperty('--drift', `${(Math.random() - 0.5) * 70}px`);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    this.popups.appendChild(el);
  }
}

export function readBest() {
  try {
    return Number(localStorage.getItem(STORAGE_KEYS.best)) || 0;
  } catch {
    return 0;
  }
}

export function writeBest(value) {
  try {
    localStorage.setItem(STORAGE_KEYS.best, String(value));
  } catch {
    /* ignore */
  }
}

export function isTouchDevice() {
  return (
    (typeof window !== 'undefined' && 'ontouchstart' in window) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );
}
