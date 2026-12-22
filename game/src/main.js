import './styles.css';
import { Game } from './game.js';

const canvas = document.getElementById('game-canvas');
const fatalEl = document.getElementById('fatal-error');

function showFatal(message) {
  if (fatalEl) {
    fatalEl.textContent = message;
    fatalEl.classList.remove('hidden');
  }
}

try {
  const game = new Game(canvas);
  window.__runcat = game.debugApi();
  game.init();
} catch (err) {
  console.error('[runcat] 启动失败:', err);
  showFatal('这个浏览器好像跑不动 3D 画面，换一个浏览器试试吧～');
}
