/**
 * 简单画质分级：按设备能力（触屏 / 小屏 / 核心数 / 内存）选择 DPR 上限、
 * 阴影贴图尺寸与装饰物阴影，避免手机端硬扛 24 万三角面 + 2048 阴影。
 *
 * 可用 URL 参数强制档位便于验收：?quality=high|medium|low
 */
const PRESETS = {
  high: { tier: 'high', dprCap: 2, shadowMapSize: 2048, sceneryShadows: true, antialias: true },
  medium: { tier: 'medium', dprCap: 1.5, shadowMapSize: 1024, sceneryShadows: false, antialias: true },
  low: { tier: 'low', dprCap: 1.25, shadowMapSize: 512, sceneryShadows: false, antialias: false },
};

export function detectQuality() {
  if (typeof window === 'undefined') return { ...PRESETS.high, reason: 'ssr' };

  try {
    const forced = new URLSearchParams(window.location.search).get('quality');
    if (forced && PRESETS[forced]) return { ...PRESETS[forced], reason: 'url' };
  } catch {
    /* 忽略 URL 解析失败 */
  }

  const nav = window.navigator || {};
  const coarse =
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
    (nav.maxTouchPoints || 0) > 0;
  const cores = nav.hardwareConcurrency || 8;
  const memory = nav.deviceMemory || 8;
  const width = window.innerWidth || 1280;
  const height = window.innerHeight || 720;
  const minSide = Math.min(width, height);

  // 触屏设备或窄窗口按移动端处理
  const mobileOrSmall = coarse || width <= 820;
  const lowEnd = cores <= 4 || memory <= 4;

  let tier = 'high';
  if (minSide <= 360 || (mobileOrSmall && lowEnd)) tier = 'low';
  else if (mobileOrSmall || cores <= 2) tier = 'medium';

  return { ...PRESETS[tier], reason: 'auto' };
}
