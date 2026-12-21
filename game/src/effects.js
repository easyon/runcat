import * as THREE from 'three';

/**
 * 轻量粒子池：奔跑尘土、吃星星的闪光、撞到障碍的彩色小碎片、磁铁拾取特效。
 */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.active = [];
    this.dustPool = [];
    this.sparkPool = [];
    this.dustGeo = new THREE.SphereGeometry(1, 8, 6);
    this.sparkGeo = new THREE.OctahedronGeometry(1, 0);
  }

  _acquire(kind, color, additive) {
    const pool = kind === 'dust' ? this.dustPool : this.sparkPool;
    let p = pool.pop();
    if (!p) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const mesh = new THREE.Mesh(kind === 'dust' ? this.dustGeo : this.sparkGeo, mat);
      mesh.frustumCulled = false;
      p = { mesh, mat };
    }
    p.mat.color.set(color);
    p.mat.opacity = 1;
    p.mesh.visible = true;
    p.mesh.rotation.set(0, 0, 0);
    this.scene.add(p.mesh);
    return p;
  }

  _release(particle) {
    this.scene.remove(particle.mesh);
    const pool = particle.kind === 'dust' ? this.dustPool : this.sparkPool;
    pool.push({ mesh: particle.mesh, mat: particle.mat });
  }

  /**
   * @param {{x:number,y:number,z:number}} p
   */
  dust(p) {
    const { mesh, mat } = this._acquire('dust', 0xfff3dd, false);
    mesh.position.set(p.x + (Math.random() - 0.5) * 0.5, p.y + Math.random() * 0.12, p.z + Math.random() * 0.25);
    const s0 = 0.1 + Math.random() * 0.06;
    mesh.scale.setScalar(s0);
    this.active.push({
      kind: 'dust',
      mesh,
      mat,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 1.1,
        0.7 + Math.random() * 0.8,
        1.0 + Math.random() * 1.6,
      ),
      life: 0,
      maxLife: 0.38 + Math.random() * 0.18,
      size0: s0,
      size1: 0.34 + Math.random() * 0.14,
      opacity: 0.62,
      gravity: -1.4,
      spin: 0,
    });
  }

  /**
   * 闪光碎片（星星收集 / 磁铁拾取 / 撞击）。
   */
  sparkle(p, colors, count = 8, power = 4.2) {
    for (let i = 0; i < count; i++) {
      const color = colors[i % colors.length];
      const { mesh, mat } = this._acquire('spark', color, true);
      mesh.position.set(p.x, p.y, p.z);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.25) * 2,
        (Math.random() - 0.5) * 2,
      ).normalize();
      const speed = power * (0.45 + Math.random() * 0.75);
      const s0 = 0.07 + Math.random() * 0.08;
      mesh.scale.setScalar(s0);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.active.push({
        kind: 'spark',
        mesh,
        mat,
        vel: dir.multiplyScalar(speed).add(new THREE.Vector3(0, 1.2, 0)),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.3,
        size0: s0,
        size1: 0.015,
        opacity: 1,
        gravity: 7,
        spin: 6 + Math.random() * 8,
      });
    }
  }

  starSparkle(p) {
    this.sparkle(p, [0xffd84a, 0xfff2a8, 0xffb020, 0xffffff], 8, 4.5);
  }

  magnetSparkle(p) {
    this.sparkle(p, [0x4fe3ff, 0x9af2ff, 0xffffff, 0x7f9bff], 14, 5.5);
  }

  hitBurst(p) {
    this.sparkle(p, [0xff8fb8, 0xffd23f, 0xffffff, 0x8fe3ff], 12, 5.5);
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const part = this.active[i];
      part.life += dt;
      const t = part.life / part.maxLife;
      if (t >= 1) {
        this.active.splice(i, 1);
        this._release(part);
        continue;
      }
      part.vel.y -= part.gravity * dt;
      part.mesh.position.addScaledVector(part.vel, dt);
      const size = part.size0 + (part.size1 - part.size0) * t;
      part.mesh.scale.setScalar(Math.max(0.001, size));
      part.mat.opacity = part.opacity * (1 - t * t);
      if (part.spin) {
        part.mesh.rotation.x += part.spin * dt;
        part.mesh.rotation.y += part.spin * 0.7 * dt;
      }
    }
  }

  clear() {
    for (const part of this.active) this._release(part);
    this.active.length = 0;
  }
}
