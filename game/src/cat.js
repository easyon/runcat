import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONFIG } from './config.js';

/**
 * 主角小猫：加载 GLB，负责跳跃 / 滑铲物理，以及无骨骼情况下的程序化奔跑动效
 * （上下起伏、俯仰侧倾、挤压拉伸、无敌闪烁、磁铁光环）。
 *
 * 模型在 glTF 中面向 +X，这里旋转 +90° 让它面向 -Z（跑酷前进方向）。
 */
export class Cat {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group(); // 逻辑位置：y = 离地高度
    this.tilt = new THREE.Group(); // 俯仰 / 侧倾 / 挤压拉伸
    this.modelHolder = new THREE.Group(); // 负责朝向与统一缩放
    this.root.add(this.tilt);
    this.tilt.add(this.modelHolder);
    this.modelHolder.rotation.y = Math.PI / 2;
    scene.add(this.root);

    this.ready = false;
    this.modelSize = new THREE.Vector3();

    // 物理状态
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.slideT = 0;
    this.slideQueued = false;
    this.jumpBuffer = 0;

    // 视觉状态
    this.phase = 0;
    this.runTime = 0;
    this.sy = 1;
    this.syVel = 0;
    this.sxz = 1;
    this.sliding = false;

    // 磁铁光环
    const ringGeo = new THREE.TorusGeometry(1.18, 0.055, 10, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x4fe3ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.magnetRing = new THREE.Mesh(ringGeo, ringMat);
    this.magnetRing.rotation.x = Math.PI / 2;
    this.magnetRing.position.y = 0.6;
    this.magnetRing.visible = false;
    this.root.add(this.magnetRing);
  }

  load(onProgress) {
    const loader = new GLTFLoader();
    const url = `${import.meta.env.BASE_URL}${CONFIG.model.url}`;
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          model.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = false;
              if (obj.material) obj.material.envMapIntensity = 0.6;
            }
          });
          this.modelHolder.add(model);
          this.modelHolder.scale.setScalar(CONFIG.model.scale);
          const box = new THREE.Box3().setFromObject(this.modelHolder);
          box.getSize(this.modelSize);
          const center = box.getCenter(new THREE.Vector3());
          // 让模型在横向 / 纵向居中于原点（原点本就在躯干下方地面）
          this.modelHolder.position.set(-center.x, 0, -center.z);
          this.ready = true;
          resolve(this.modelSize);
        },
        (evt) => {
          if (onProgress && evt && evt.total) onProgress(evt.loaded / evt.total);
        },
        reject,
      );
    });
  }

  reset() {
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.slideT = 0;
    this.slideQueued = false;
    this.jumpBuffer = 0;
    this.phase = 0;
    this.runTime = 0;
    this.sy = 1;
    this.syVel = 0;
    this.sxz = 1;
    this.sliding = false;
    if (this.modelHolder) this.modelHolder.visible = true;
    this.magnetRing.visible = false;
    this.tilt.rotation.set(0, 0, 0);
    this.tilt.scale.set(1, 1, 1);
    this.root.position.set(0, 0, 0);
  }

  isSliding() {
    return this.grounded && this.slideT > 0;
  }

  /** 碰撞用的小猫身体中心高度 */
  centerY() {
    return this.y + 0.7 * (this.isSliding() ? 0.6 : 1);
  }

  requestJump() {
    if (this.grounded) {
      this._launch();
    } else {
      // 空中按跳：缓冲到落地瞬间再起跳
      this.jumpBuffer = CONFIG.jump.buffer;
    }
    return true;
  }

  _launch() {
    this.vy = CONFIG.jump.velocity;
    this.grounded = false;
    this.slideT = 0;
    this.slideQueued = false;
    this.jumpBuffer = 0;
    this.syVel = 2.6; // 起跳瞬间拉长
  }

  requestSlide() {
    if (this.grounded) {
      const isNew = this.slideT <= 0.12;
      this.slideT = CONFIG.slide.duration;
      this.slideQueued = false;
      return isNew;
    }
    // 空中按滑铲：快速下坠，落地后接滑铲
    this.vy = Math.min(this.vy, CONFIG.slide.fastFall);
    this.slideQueued = true;
    return true;
  }

  /** 结束界面：不再奔跑，只做一点余速缓冲 */
  updateGameOver(dt) {
    this.runTime += dt;
    if (!this.grounded) {
      this.vy -= CONFIG.jump.gravity * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.grounded = true;
      }
    }
    this.slideT = 0;
    this.sliding = false;
    const k = Math.min(1, dt * 8);
    this.sy += (1 - this.sy) * k;
    this.sxz += (1 - this.sxz) * k;
    this.root.position.set(0, this.y + Math.abs(Math.sin(this.runTime * 6)) * 0.03, 0);
    this.tilt.rotation.x += (-0.04 - this.tilt.rotation.x) * k;
    this.tilt.rotation.z += (Math.sin(this.runTime * 7) * 0.05 - this.tilt.rotation.z) * k;
    this.tilt.scale.set(this.sxz, this.sy, this.sxz);
    this.modelHolder.visible = true;
    this.magnetRing.visible = false;
  }

  /**
   * @param {number} dt
   * @param {{ speed:number, idle?:boolean, invincible?:boolean, magnet?:boolean }} opts
   */
  update(dt, { speed, idle = false, invincible = false, magnet = false }) {
    this.runTime += dt;
    const J = CONFIG.jump;
    const S = CONFIG.slide;

    if (!idle) {
      if (this.jumpBuffer > 0) this.jumpBuffer -= dt;
      if (this.slideT > 0) this.slideT = Math.max(0, this.slideT - dt);

      if (this.grounded && this.jumpBuffer > 0) this._launch();

      if (!this.grounded) {
        this.vy -= J.gravity * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.y = 0;
          this.vy = 0;
          this.grounded = true;
          this.syVel = -3.2; // 落地压扁再弹回
          if (this.slideQueued) {
            this.slideQueued = false;
            this.slideT = S.duration;
          }
        }
      }
    }

    this.sliding = this.isSliding();

    let targetSy = 1;
    let targetSxz = 1;
    let pitch = 0;
    let roll = 0;
    let bob = 0;

    if (this.sliding) {
      targetSy = S.heightScale;
      targetSxz = 1.06;
      pitch = -0.05;
      this.phase += dt * 4;
    } else if (!this.grounded && !idle) {
      targetSy = this.vy > 0 ? 1.07 : 1.02;
      targetSxz = 0.97;
      pitch = THREE.MathUtils.clamp(this.vy * 0.012, -0.14, 0.14);
    } else {
      this.phase += dt * (idle ? 8.5 : 10 + speed * 0.55);
      bob = Math.abs(Math.sin(this.phase)) * (idle ? 0.11 : 0.12);
      pitch = Math.sin(this.phase * 2) * 0.04;
      roll = Math.sin(this.phase) * 0.045;
    }

    // 滑铲时快速压扁（不能拖泥带水）；起跳 / 落地用阻尼弹簧做弹性质感
    if (this.sliding) {
      this.sy += (targetSy - this.sy) * Math.min(1, dt * 18);
      this.syVel = 0;
      this.sxz += (targetSxz - this.sxz) * Math.min(1, dt * 16);
    } else {
      const spring = 240;
      const damp = 22;
      this.syVel += ((targetSy - this.sy) * spring - this.syVel * damp) * dt;
      this.sy += this.syVel * dt;
      this.sxz += (targetSxz - this.sxz) * Math.min(1, dt * 14);
    }
    if (this.sy < 0.45) {
      this.sy = 0.45;
      this.syVel = 0;
    } else if (this.sy > 1.18) {
      this.sy = 1.18;
      this.syVel = 0;
    }

    this.root.position.set(0, this.y + bob, 0);
    this.tilt.rotation.x = pitch;
    this.tilt.rotation.z = roll;
    this.tilt.scale.set(this.sxz, this.sy, this.sxz);

    // 无敌期间闪烁
    const blink = invincible && Math.floor(this.runTime * 14) % 2 === 0;
    this.modelHolder.visible = !blink;

    // 磁铁光环
    this.magnetRing.visible = magnet && !idle;
    if (magnet && !idle) {
      const t = this.runTime;
      this.magnetRing.rotation.z += dt * 3;
      const s = 1 + Math.sin(t * 9) * 0.06;
      this.magnetRing.scale.set(s, s, 1);
      this.magnetRing.position.y = 0.6 + Math.sin(t * 6) * 0.05;
    }
  }
}
