import { STORAGE_KEYS } from './config.js';

/**
 * 全部音效都用 WebAudio 现场合成，不依赖任何外部音频文件。
 * 第一次用户交互后 unlock() 创建 / 恢复 AudioContext。
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = readMuted();
  }

  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    try {
      localStorage.setItem(STORAGE_KEYS.muted, muted ? '1' : '0');
    } catch {
      /* 隐私模式下写不了 localStorage，忽略即可 */
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ---------- 合成基础 ----------
  _tone({ freq, to = null, type = 'sine', at = 0, dur = 0.16, gain = 0.15, attack = 0.012 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  _noise({ at = 0, dur = 0.18, gain = 0.14, type = 'bandpass', freqFrom = 1200, freqTo = 400, q = 0.9 }) {
    if (!this.ctx || this.muted) return;
    if (!this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    const t0 = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqFrom, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  // ---------- 游戏音效 ----------
  jump() {
    this._tone({ freq: 330, to: 700, type: 'sine', dur: 0.18, gain: 0.18 });
    this._tone({ freq: 660, to: 1180, type: 'triangle', at: 0.02, dur: 0.12, gain: 0.06 });
  }

  slide() {
    this._noise({ dur: 0.24, gain: 0.15, freqFrom: 1600, freqTo: 320, q: 1.2 });
    this._tone({ freq: 300, to: 170, type: 'sine', dur: 0.2, gain: 0.05 });
  }

  collect(combo = 1) {
    // 五声音阶，连击越高音越亮
    const steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
    const semis = steps[Math.min(Math.max(combo - 1, 0), steps.length - 1)];
    const base = 523.25 * Math.pow(2, semis / 12);
    this._tone({ freq: base, type: 'triangle', dur: 0.2, gain: 0.16 });
    this._tone({ freq: base * 1.5, type: 'sine', at: 0.045, dur: 0.2, gain: 0.1 });
  }

  powerup() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', at: i * 0.07, dur: 0.18, gain: 0.13 });
      this._tone({ freq: f * 2, type: 'sine', at: i * 0.07, dur: 0.14, gain: 0.04 });
    });
  }

  hit() {
    // 柔和的“啵”一声，不吓人
    this._tone({ freq: 240, to: 120, type: 'triangle', dur: 0.28, gain: 0.2 });
    this._tone({ freq: 180, to: 90, type: 'sine', at: 0.03, dur: 0.26, gain: 0.12 });
    this._noise({ dur: 0.12, gain: 0.1, type: 'lowpass', freqFrom: 700, freqTo: 200 });
  }

  gameOver() {
    [392, 329.63, 261.63, 329.63].forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', at: i * 0.16, dur: 0.3, gain: 0.12 });
    });
  }

  start() {
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', at: i * 0.08, dur: 0.2, gain: 0.13 });
    });
  }

  click() {
    this._tone({ freq: 620, to: 780, type: 'sine', dur: 0.09, gain: 0.1 });
  }
}

function readMuted() {
  try {
    return localStorage.getItem(STORAGE_KEYS.muted) === '1';
  } catch {
    return false;
  }
}
