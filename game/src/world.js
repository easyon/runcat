import * as THREE from 'three';
import { CONFIG } from './config.js';

const C = CONFIG.colors;
const TRACK_LENGTH = 180;
const TRACK_WIDTH = 8.3;
const TRACK_CENTER_Z = -70;

/**
 * 场景与背景：渐变天空、太阳、云朵、糖果色草地、滚动跑道、
 * 路沿、车道虚线、行道树、灌木和远山。
 */
export class World {
  constructor(scene, { shadowMapSize = 2048, sceneryShadows = true } = {}) {
    this.scene = scene;
    this.shadowMapSize = shadowMapSize;
    this.sceneryShadows = sceneryShadows;
    this.scrollables = []; // 每个元素 {obj, wrapAt, wrapBy}
    this.clouds = [];
    this.trees = [];
    this.bushes = [];

    scene.fog = new THREE.Fog(C.fog, 46, 140);

    this._buildSky();
    this._buildLights();
    this._buildGround();
    this._buildTrack();
    this._buildScenery();
    this._buildClouds();
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(190, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(C.skyTop) },
        midColor: { value: new THREE.Color(C.skyMid) },
        horizonColor: { value: new THREE.Color(C.skyHorizon) },
        sunDir: { value: new THREE.Vector3(-0.32, 0.34, -0.88).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.22, d.y));
          col = mix(col, topColor, smoothstep(0.22, 0.72, d.y));
          float glow = pow(max(dot(d, sunDir), 0.0), 24.0);
          col = mix(col, vec3(1.0, 0.96, 0.78), glow * 0.55);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const dome = new THREE.Mesh(geo, mat);
    dome.renderOrder = -10;
    this.scene.add(dome);

    // 太阳
    const sunPos = new THREE.Vector3(-0.32, 0.34, -0.88).normalize().multiplyScalar(165);
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(11, 32),
      new THREE.MeshBasicMaterial({ color: 0xfff6c8, fog: false, depthWrite: false }),
    );
    sun.position.copy(sunPos);
    sun.lookAt(0, 4, 8);
    sun.renderOrder = -9;
    this.scene.add(sun);

    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(20, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfff2b0,
        fog: false,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    halo.position.copy(sunPos).add(new THREE.Vector3(0.5, -0.5, 1));
    halo.lookAt(0, 4, 8);
    halo.renderOrder = -9.5;
    this.scene.add(halo);
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xd6f2ff, 0xffd7a8, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff3dd, 2.4);
    sun.position.set(-16, 28, 4);
    sun.target.position.set(0, 0, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    sun.shadow.radius = 2;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 34;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);

    const fill = new THREE.DirectionalLight(0xbfe6ff, 0.55);
    fill.position.set(12, 10, 14);
    this.scene.add(fill);
  }

  _buildGround() {
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: C.grass, roughness: 0.95, metalness: 0 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(0, -0.05, -100);
    grass.receiveShadow = true;
    this.scene.add(grass);

    // 远处圆滚滚的糖果山丘
    const hillColors = [0x8fdd9b, 0xa6e8b4, 0x99e0cf, 0xb8e9a8];
    const hillGeo = new THREE.SphereGeometry(1, 20, 12);
    const hills = [
      [-34, -78, 22, 8], [34, -86, 26, 9], [-52, -104, 32, 12], [56, -112, 34, 13],
      [-24, -62, 14, 5], [26, -68, 16, 6], [-46, -60, 20, 7], [48, -64, 20, 7],
    ];
    hills.forEach(([x, z, rx, ry], i) => {
      const m = new THREE.Mesh(
        hillGeo,
        new THREE.MeshStandardMaterial({ color: hillColors[i % hillColors.length], roughness: 1 }),
      );
      m.position.set(x, -1.2, z);
      m.scale.set(rx, ry, rx * 0.9);
      this.scene.add(m);
    });
  }

  _buildTrack() {
    // 跑道底色：浅奶油格子，通过纹理偏移制造滚动
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = C.trackA;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = C.trackB;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillRect(64, 64, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 44);
    tex.anisotropy = 4;
    this.trackTexture = tex;
    this.trackTileLength = TRACK_LENGTH / 44;

    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(TRACK_WIDTH, TRACK_LENGTH),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }),
    );
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0, TRACK_CENTER_Z);
    track.receiveShadow = true;
    this.scene.add(track);

    // 车道虚线（两条分隔线，把跑道分成三条车道）
    const dashGeo = new THREE.BoxGeometry(0.11, 0.025, 1.9);
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.8 });
    const dashCount = 26;
    const dashSpacing = 4.2;
    const dashTotal = dashCount * dashSpacing;
    for (const x of [-1.12, 1.12]) {
      for (let i = 0; i < dashCount; i++) {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.position.set(x, 0.02, 12 - i * dashSpacing);
        dash.receiveShadow = true;
        this.scene.add(dash);
        this.scrollables.push({ obj: dash, wrapAt: 14, wrapBy: dashTotal });
      }
    }

    // 两侧糖果色路沿
    const curbGeo = new THREE.BoxGeometry(0.55, 0.3, 3.4);
    const curbMats = [
      new THREE.MeshStandardMaterial({ color: C.pink, roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: C.cyan, roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: C.yellow, roughness: 0.6 }),
    ];
    const curbCount = 30;
    const curbSpacing = 3.6;
    const curbTotal = curbCount * curbSpacing;
    for (const side of [-1, 1]) {
      for (let i = 0; i < curbCount; i++) {
        const curb = new THREE.Mesh(curbGeo, curbMats[(i + (side > 0 ? 1 : 0)) % curbMats.length]);
        curb.position.set(side * 4.08, 0.16, 12 - i * curbSpacing);
        curb.castShadow = this.sceneryShadows;
        curb.receiveShadow = true;
        this.scene.add(curb);
        this.scrollables.push({ obj: curb, wrapAt: 15, wrapBy: curbTotal });
      }
    }
  }

  _buildScenery() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xc98f5f, roughness: 0.85 });
    const foliageMats = [
      new THREE.MeshStandardMaterial({ color: 0x5fce72, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x7fe08a, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xffa8cb, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xffc2dc, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xffd86b, roughness: 0.8 }),
    ];
    const blobGeo = new THREE.SphereGeometry(1, 12, 9);
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.3, 1.6, 9);
    const treeSpan = 100;

    const makeTree = (side, z) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.8;
      trunk.castShadow = this.sceneryShadows;
      g.add(trunk);

      const pink = Math.random() < 0.4;
      const mats = pink ? [foliageMats[2], foliageMats[3]] : [foliageMats[0], foliageMats[1]];
      const blobs = [
        [0, 2.0, 0, 1.05, mats[0]],
        [0.6, 2.55, 0.15, 0.78, mats[1]],
        [-0.55, 2.45, -0.1, 0.72, mats[1]],
        [0.05, 2.95, 0, 0.58, mats[0]],
      ];
      for (const [bx, by, bz, r, m] of blobs) {
        const b = new THREE.Mesh(blobGeo, m);
        b.position.set(bx, by, bz);
        b.scale.set(r, r * 0.92, r);
        b.castShadow = this.sceneryShadows;
        g.add(b);
      }
      g.position.set(side * (6.0 + Math.random() * 5.5), 0, z);
      g.scale.setScalar(0.95 + Math.random() * 0.55);
      g.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(g);
      this.trees.push({ obj: g, side, span: treeSpan });
    };

    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        makeTree(side, 10 - i * 11 - Math.random() * 4);
      }
    }

    // 路边小灌木 / 花团
    const bushColors = [0x6fd57d, 0xff9fc4, 0xffd86b, 0x8fe6a8, 0xb79cff];
    const bushMats = bushColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
    const bushSpan = 94;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const bush = new THREE.Mesh(blobGeo, bushMats[Math.floor(Math.random() * bushMats.length)]);
        const s = 0.35 + Math.random() * 0.4;
        bush.scale.set(s, s * 0.72, s);
        bush.position.set(side * (5.25 + Math.random() * 2.6), 0.18, 12 - i * 8 - Math.random() * 3);
        bush.castShadow = this.sceneryShadows;
        this.scene.add(bush);
        this.bushes.push({ obj: bush, side, span: bushSpan });
      }
    }
  }

  _buildClouds() {
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0xbfd8f2,
      emissiveIntensity: 0.5,
      fog: true,
    });
    const puffGeo = new THREE.SphereGeometry(1, 10, 8);
    const cloudDefs = [
      [-22, 17, -60, 2.6], [16, 21, -80, 3.2], [-8, 24, -95, 3.0], [28, 15, -45, 2.2],
      [-34, 13, -35, 2.0], [6, 14, -28, 1.8], [-14, 19, -10, 2.2], [34, 22, -100, 3.4],
      [12, 12, -70, 2.0],
    ];
    const offsets = [
      [-0.95, 0.05, 0, 0.75], [0, 0.25, 0, 1.0], [0.95, 0.05, 0.1, 0.8], [0.35, -0.15, 0.2, 0.72],
      [-0.4, -0.1, -0.1, 0.66],
    ];
    for (const [x, y, z, s] of cloudDefs) {
      const g = new THREE.Group();
      for (const [ox, oy, oz, r] of offsets) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(ox * 1.6, oy * 1.4, oz);
        puff.scale.set(r * 1.5, r, r * 1.2);
        g.add(puff);
      }
      g.position.set(x, y, z);
      g.scale.setScalar(s);
      this.scene.add(g);
      this.clouds.push(g);
    }
  }

  update(dt, speed) {
    const dz = speed * dt;

    // 跑道格子纹理
    if (this.trackTexture && dz > 0) {
      this.trackTexture.offset.y += dz / this.trackTileLength;
    }

    for (const item of this.scrollables) {
      item.obj.position.z += dz;
      if (item.obj.position.z > item.wrapAt) item.obj.position.z -= item.wrapBy;
    }

    for (const t of this.trees) {
      t.obj.position.z += dz;
      if (t.obj.position.z > 16) {
        t.obj.position.z -= t.span;
        t.obj.position.x = t.side * (6.0 + Math.random() * 5.5);
        t.obj.scale.setScalar(0.95 + Math.random() * 0.55);
      }
    }

    for (const b of this.bushes) {
      b.obj.position.z += dz;
      if (b.obj.position.z > 15) {
        b.obj.position.z -= b.span;
        b.obj.position.x = b.side * (5.25 + Math.random() * 2.6);
      }
    }

    // 云朵比地面慢，制造景深
    const cloudDz = dz * 0.22 + dt * 0.3;
    for (const c of this.clouds) {
      c.position.z += cloudDz;
      if (c.position.z > 26) {
        c.position.z -= 135;
        c.position.x = (Math.random() - 0.5) * 74;
      }
    }
  }
}
