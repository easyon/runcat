import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG } from './config.js';

const C = CONFIG.colors;

const materialCache = new Map();
function std(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!materialCache.has(key)) {
    materialCache.set(
      key,
      new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.02, ...opts }),
    );
  }
  return materialCache.get(key);
}

const dotGeo = new THREE.CircleGeometry(0.085, 14);
const dotMat = new THREE.MeshBasicMaterial({ color: 0xfff8ec });

function addDots(parent, positions) {
  for (const [x, y, z = 0.365] of positions) {
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.set(x, y, z);
    parent.add(dot);
  }
}

// ---------- 障碍物 ----------

/** 彩色玩具积木路障：要跳过去 */
function createHurdle() {
  const group = new THREE.Group();
  const geo = new RoundedBoxGeometry(2.05, 0.86, 0.72, 4, 0.16);
  const colors = [C.pink, C.yellow, C.cyan];
  const xs = [-2.3, 0, 2.3];
  xs.forEach((x, i) => {
    const block = new THREE.Mesh(geo, std(colors[i], { roughness: 0.45 }));
    block.position.set(x, 0.43, 0);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);
    addDots(group, [
      [x - 0.55, 0.56],
      [x + 0.55, 0.56],
      [x, 0.3],
    ]);
  });
  // 两侧小底座，让路障更稳当可爱
  const baseGeo = new THREE.CylinderGeometry(0.3, 0.34, 0.14, 14);
  for (const x of [-3.5, -1.15, 1.15, 3.5]) {
    const base = new THREE.Mesh(baseGeo, std(C.cream, { roughness: 0.6 }));
    base.position.set(x, 0.07, 0);
    base.castShadow = true;
    group.add(base);
  }
  return { group, spin: null };
}

/** 亮晶晶的小水坑：要跳过去，踩到会溅一身水 */
function createPuddle() {
  const group = new THREE.Group();
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x4fc3f7,
    roughness: 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: 0.92,
  });

  const shape = new THREE.CircleGeometry(1, 36);
  shape.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(shape, waterMat);
  water.scale.set(2.7, 1, 0.98);
  water.position.y = 0.03;
  water.receiveShadow = true;
  group.add(water);

  const ringShape = new THREE.RingGeometry(0.58, 0.74, 32);
  ringShape.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xd9f7ff,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringShape, ringMat);
  ring.scale.set(2.7, 1, 0.98);
  ring.position.y = 0.045;
  group.add(ring);

  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.32, 24).rotateX(-Math.PI / 2), ringMat);
  ring2.scale.set(2.7, 1, 0.98);
  ring2.position.set(0.15, 0.05, 0.05);
  group.add(ring2);

  // 荷叶点缀
  const padGeo = new THREE.CircleGeometry(0.3, 16);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = std(0x7fe3a8, { roughness: 0.7 });
  for (const [x, z, s] of [[-1.75, 0.25, 1], [1.55, -0.22, 0.85], [1.95, 0.3, 0.6]]) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(x, 0.055, z);
    pad.scale.setScalar(s);
    group.add(pad);
  }
  return { group, spin: null };
}

/** 彩虹帘门：下面留空，要滑铲钻过去 */
function createGate() {
  const group = new THREE.Group();
  const poleMat = std(C.cream, { roughness: 0.5 });
  const poleGeo = new THREE.CylinderGeometry(0.13, 0.13, 3.3, 14);
  const baseGeo = new THREE.CylinderGeometry(0.26, 0.3, 0.18, 14);
  const ballGeo = new THREE.SphereGeometry(0.25, 16, 12);
  const bandGeo = new THREE.CylinderGeometry(0.148, 0.148, 0.32, 14);
  const bandColors = [C.pink, C.cyan, C.yellow];

  for (const side of [-1, 1]) {
    const x = side * 3.72;
    const base = new THREE.Mesh(baseGeo, std(C.purple, { roughness: 0.5 }));
    base.position.set(x, 0.09, 0);
    base.castShadow = true;
    group.add(base);

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 1.74, 0);
    pole.castShadow = true;
    group.add(pole);

    bandColors.forEach((color, i) => {
      const band = new THREE.Mesh(bandGeo, std(color, { roughness: 0.5 }));
      band.position.set(x, 0.85 + i * 0.95, 0);
      group.add(band);
    });

    const ball = new THREE.Mesh(ballGeo, std(side < 0 ? C.pink : C.yellow, { roughness: 0.4 }));
    ball.position.set(x, 3.48, 0);
    ball.castShadow = true;
    group.add(ball);
  }

  // 顶部横梁
  const beam = new THREE.Mesh(new RoundedBoxGeometry(7.6, 0.24, 0.34, 3, 0.1), poleMat);
  beam.position.set(0, 3.2, 0);
  beam.castShadow = true;
  group.add(beam);

  // 垂下来的彩虹帘（下沿离地 0.87）
  const panelColors = [0xff9ec2, 0xffe08a, 0x8fe6f4, 0xc9b4ff, 0xffb690];
  const panelGeo = new RoundedBoxGeometry(1.46, 2.25, 0.28, 4, 0.12);
  const panelXs = [-2.84, -1.42, 0, 1.42, 2.84];
  panelXs.forEach((x, i) => {
    const panel = new THREE.Mesh(panelGeo, std(panelColors[i], { roughness: 0.75 }));
    panel.position.set(x, 1.995, 0);
    panel.castShadow = true;
    panel.receiveShadow = true;
    group.add(panel);
  });

  // 帘子上的白云 / 小星星装饰
  const decoGeo = new THREE.CircleGeometry(0.15, 16);
  const decoMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const decos = [
    [-2.84, 2.62, 1], [-2.5, 2.62, 0.7], [-3.05, 2.55, 0.6],
    [-1.42, 1.45, 0.8], [-1.15, 1.45, 0.55],
    [0, 2.55, 0.9], [0.3, 2.55, 0.6],
    [1.42, 1.85, 0.85], [1.7, 1.85, 0.6],
    [2.84, 2.45, 0.8], [3.1, 2.45, 0.55],
  ];
  for (const [x, y, s] of decos) {
    const deco = new THREE.Mesh(decoGeo, decoMat);
    deco.position.set(x, y, 0.146);
    deco.scale.setScalar(s);
    group.add(deco);
  }

  return { group, spin: null };
}

function createObstacle(type) {
  if (type === 'hurdle') return createHurdle();
  if (type === 'puddle') return createPuddle();
  return createGate();
}

// ---------- 收集物与道具 ----------

function makeHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const haloTexture = makeHaloTexture();

function createStarGeometry() {
  const shape = new THREE.Shape();
  const outer = 0.48;
  const inner = 0.22;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.15,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

const starGeo = createStarGeometry();
const starMat = new THREE.MeshStandardMaterial({
  color: 0xffc22e,
  emissive: 0xff8c1a,
  emissiveIntensity: 0.32,
  roughness: 0.38,
  metalness: 0.12,
});
const starHaloMat = new THREE.SpriteMaterial({
  map: haloTexture,
  color: 0xffd24a,
  transparent: true,
  opacity: 0.26,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

function createStar() {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  const mesh = new THREE.Mesh(starGeo, starMat);
  mesh.castShadow = true;
  spin.add(mesh);
  const halo = new THREE.Sprite(starHaloMat);
  halo.scale.setScalar(1.55);
  group.add(spin, halo);
  return { group, spin, halo, haloBaseScale: 1.55 };
}

function createMagnet() {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: C.magnet,
    emissive: 0x0f6f9e,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.25,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: C.magnetTip,
    emissive: 0x9e2238,
    emissiveIntensity: 0.35,
    roughness: 0.4,
    metalness: 0.1,
  });

  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.1, 12, 22, Math.PI), bodyMat);
  spin.add(arc);
  const legGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.22, 14);
  const tipGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.13, 14);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(side * 0.28, -0.11, 0);
    spin.add(leg);
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(side * 0.28, -0.275, 0);
    spin.add(tip);
  }
  spin.scale.setScalar(1.5);
  spin.position.y = 0.1;
  spin.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTexture,
      color: 0x7fe9ff,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.setScalar(1.9);
  group.add(spin, halo);
  return { group, spin, halo, haloBaseScale: 1.9 };
}

/**
 * 实体池：障碍物按类型池化，星星与磁铁共享各自的对象池。
 */
export class Entities {
  constructor(scene) {
    this.scene = scene;
    this.obstaclePools = { hurdle: [], puddle: [], gate: [] };
    this.starPool = [];
    this.magnetPool = [];
  }

  _acquire(pool, factory) {
    let item = pool.find((i) => !i.active);
    if (!item) {
      const built = factory();
      item = { ...built, active: false, z: 0 };
      this.scene.add(item.group);
      pool.push(item);
    }
    item.active = true;
    item.group.visible = true;
    return item;
  }

  release(item) {
    if (!item.active) return;
    item.active = false;
    item.group.visible = false;
  }

  reset() {
    for (const type of Object.keys(this.obstaclePools)) {
      for (const item of this.obstaclePools[type]) {
        item.active = false;
        item.processed = false;
        item.group.visible = false;
      }
    }
    for (const item of this.starPool) {
      item.active = false;
      item.pulled = false;
      item.group.visible = false;
    }
    for (const item of this.magnetPool) {
      item.active = false;
      item.group.visible = false;
    }
  }

  spawnObstacle(type, z) {
    const item = this._acquire(this.obstaclePools[type], () => createObstacle(type));
    item.type = type;
    item.z = z;
    item.processed = false;
    item.group.position.set(0, 0, z);
    return item;
  }

  spawnStar(x, y, z) {
    const item = this._acquire(this.starPool, createStar);
    item.x = x;
    item.y = y;
    item.z = z;
    item.pulled = false;
    item.phase = Math.random() * Math.PI * 2;
    item.group.position.set(x, y, z);
    return item;
  }

  spawnMagnet(x, y, z) {
    const item = this._acquire(this.magnetPool, createMagnet);
    item.x = x;
    item.y = y;
    item.z = z;
    item.phase = Math.random() * Math.PI * 2;
    item.group.position.set(x, y, z);
    return item;
  }

  updateVisuals(dt, time) {
    for (const s of this.starPool) {
      if (!s.active) continue;
      // 星星基本面朝镜头，只做小幅摇摆，保证低龄玩家一眼看清
      s.spin.rotation.y = Math.sin(time * 2.2 + s.phase) * 0.5;
      s.spin.rotation.z = Math.sin(time * 3 + s.phase) * 0.14;
      const pulse = 1 + Math.sin(time * 4 + s.phase) * 0.08;
      s.halo.scale.setScalar(s.haloBaseScale * pulse);
    }
    for (const m of this.magnetPool) {
      if (!m.active) continue;
      m.spin.rotation.y = Math.sin(time * 2 + m.phase) * 0.5;
      const pulse = 1 + Math.sin(time * 5 + m.phase) * 0.1;
      m.halo.scale.setScalar(m.haloBaseScale * pulse);
    }
  }
}
