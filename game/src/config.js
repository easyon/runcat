/**
 * 全部可调玩法参数集中在这里，方便调难度 / 手感。
 * 坐标系：小猫位于原点附近，朝 -Z 方向奔跑；+Z 朝向相机。
 */
export const CONFIG = {
  model: {
    url: 'running_kitten.glb',
    scale: 0.8, // 模型原始高约 1.64 → 游戏内约 1.31
  },

  // 自动奔跑速度（单位/秒）
  speed: {
    start: 13,
    max: 24,
    ramp: 0.12, // 每秒增加
    idle: 5.5, // 开始界面背景慢跑
    gameOverDecel: 22,
  },

  // 跳跃 / 滑铲手感
  jump: {
    velocity: 12.5,
    gravity: 30,
    buffer: 0.14, // 落地前按跳的缓冲时间
  },
  slide: {
    duration: 0.8,
    heightScale: 0.55,
    fastFall: -16, // 空中按下滑铲时快速落地
  },

  // 生命与无敌
  hearts: 3,
  invincibleTime: 1.7,

  // 连击
  combo: {
    window: 2.8, // 超过这个时间没吃到星星，连击清零
    maxMultiplier: 5,
  },

  // 收集与计分
  scoring: {
    starBase: 10,
    distanceRate: 0.6, // 每前进 1 单位加的分
  },

  // 磁铁道具
  magnet: {
    duration: 7,
    radius: 7.5,
    pullSpeed: 12,
    everyEncounters: 4,
  },

  // 障碍物间距（按到达时间控制，保证反应时间）
  spawn: {
    firstObstacleZ: -27,
    spawnZ: -64,
    despawnZ: 11,
    intervalStart: 1.6,
    intervalMin: 1.15,
    intervalRamp: 0.005,
    introStarZ: [-6, -9, -12, -15],
  },

  // 碰撞判定（对小朋友宽容一些）
  hit: {
    catHalfLength: 0.85,
    obstacleHalfDepth: { hurdle: 0.38, puddle: 0.55, gate: 0.18 },
    hurdleClearY: 0.8,
    puddleClearY: 0.32,
    star: { z: 1.3, x: 1.6, y: 1.55 },
    magnet: { z: 1.4, x: 1.7, y: 1.65 },
    pulledStar: 1.2,
  },

  camera: {
    fov: 56,
    position: { x: 0, y: 3.9, z: 7.6 },
    lookAt: { x: 0, y: 1.35, z: -4.5 },
    followY: 0.2,
    smoothing: 8,
  },

  colors: {
    skyTop: 0x2f9cff,
    skyMid: 0x7fd4ff,
    skyHorizon: 0xffe8bd,
    fog: 0xffe8bd,
    grass: 0x7fd982,
    trackA: '#ffe1b5',
    trackB: '#ffd29f',
    star: 0xffd43b,
    starEmissive: 0xffa21f,
    magnet: 0x35c9ff,
    magnetTip: 0xff5d7a,
    pink: 0xff7fa8,
    yellow: 0xffd23f,
    cyan: 0x53d8ee,
    purple: 0xb79cff,
    coral: 0xff9f6b,
    blue: 0x4fc3f7,
    mint: 0x7fe3b0,
    cream: 0xfff4dd,
  },
};

export const STORAGE_KEYS = {
  best: 'runcat.best',
  muted: 'runcat.muted',
};
