/**
 * 输入统一转成语义动作：'primary'（跳跃 / 确认）、'slide'。
 * - 键盘：空格 / ↑ / W / Enter = primary，↓ / S = slide
 * - 画布：点击 / 轻触 / 上滑 = primary，下滑 = slide
 * - 触屏按钮：跳跃 / 滑铲
 */
export function createInput({ canvas, onAction, onFirstGesture }) {
  let gestureSeen = false;
  const fire = (action) => {
    if (!gestureSeen) {
      gestureSeen = true;
      if (onFirstGesture) onFirstGesture();
    }
    onAction(action);
  };

  window.addEventListener('keydown', (e) => {
    switch (e.code) {
      case 'Space':
      case 'ArrowUp':
      case 'KeyW':
      case 'Enter':
        e.preventDefault();
        if (!e.repeat) fire('primary');
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        if (!e.repeat) fire('slide');
        break;
      default:
        break;
    }
  });

  // ---- 画布上的点击 / 轻触 / 滑动 ----
  const pointer = { id: null, x: 0, y: 0, time: 0 };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointer.id = e.pointerId;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.time = performance.now();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* 某些浏览器不支持 capture，忽略 */
    }
  });

  const finishPointer = (e, cancelled) => {
    if (pointer.id !== e.pointerId) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    const dt = performance.now() - pointer.time;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    pointer.id = null;
    if (cancelled) return;

    if (ay >= 30 && ay > ax) {
      fire(dy < 0 ? 'primary' : 'slide');
    } else if (ax < 28 && ay < 28 && dt < 650) {
      fire('primary');
    }
  };
  canvas.addEventListener('pointerup', (e) => finishPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => finishPointer(e, true));

  // ---- 触屏专用大按钮 ----
  const bindHold = (el, action) => {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fire(action);
    });
  };
  bindHold(document.getElementById('btn-jump'), 'primary');
  bindHold(document.getElementById('btn-slide'), 'slide');
}
