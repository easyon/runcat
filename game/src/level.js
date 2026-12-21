import { CONFIG } from './config.js';
import { Entities } from './entities.js';

const OBSTACLE_TYPES = ['hurdle', 'gate', 'puddle'];

/**
 * 关卡导演：生成障碍物编队、星星与磁铁，推进世界并做碰撞判定。
 * 所有障碍物都横跨跑道，所以小朋友只需要“跳”或“滑”两个动作。
 */
export class Level {
  constructor(scene, callbacks) {
    this.callbacks = callbacks;
    this.entities = new Entities(scene);
    this.obstacleList = [];
    this.lastEncounter = null;
    this.lastTypes = [];
    this.encounterIndex = 0;
    this.time = 0;
  }

  reset() {
    this.entities.reset();
    this.obstacleList.length = 0;
    this.lastEncounter = null;
    this.lastTypes = [];
    this.encounterIndex = 0;
    this.time = 0;

    const sp = CONFIG.spawn;
    // 开场第一串低处星星：小朋友一开跑就能吃到，立刻有正反馈
    const introX = [-1.2, 1.2, -1.2, 1.2];
    sp.introStarZ.forEach((z, i) => {
      this.entities.spawnStar(introX[i], 0.95, z);
    });

    // 第一个障碍固定为积木路障（教跳跃），稍远一点给足反应时间
    const first = this._spawnEncounter('hurdle', sp.firstObstacleZ);
    this.lastEncounter = first;
  }

  _nextType() {
    // 前三个障碍固定顺序：路障（跳）→ 彩虹帘（滑）→ 水坑（跳）
    if (this.encounterIndex === 1) return 'gate';
    if (this.encounterIndex === 2) return 'puddle';
    const r = Math.random();
    let type = r < 0.4 ? 'hurdle' : r < 0.72 ? 'gate' : 'puddle';
    const [a, b] = this.lastTypes;
    if (a === type && b === type) {
      const others = OBSTACLE_TYPES.filter((t) => t !== type);
      type = others[Math.floor(Math.random() * others.length)];
    }
    return type;
  }

  _spawnEncounter(type, z) {
    const obs = this.entities.spawnObstacle(type, z);
    this.obstacleList.push(obs);
    this.encounterIndex++;
    this.lastTypes.push(type);
    if (this.lastTypes.length > 2) this.lastTypes.shift();

    // 配套星星：跳跃障碍上方摆弧线，彩虹帘下方摆低位星星
    if (type === 'hurdle') {
      const offsets = [-3.3, -1.65, 0, 1.65, 3.3];
      const ys = [2.35, 2.85, 3.05, 2.85, 2.35];
      offsets.forEach((dz, i) => this.entities.spawnStar(0, ys[i], z + dz));
    } else if (type === 'puddle') {
      const offsets = [-2.3, 0, 2.3];
      const ys = [2.6, 3.05, 2.6];
      offsets.forEach((dz, i) => this.entities.spawnStar(0, ys[i], z + dz));
    } else {
      const offsets = [-2.3, 0, 2.3];
      offsets.forEach((dz) => this.entities.spawnStar(0, 0.55, z + dz));
    }
    return obs;
  }

  _spawnGapRewards(gapMid, withMagnet) {
    if (withMagnet) {
      this.entities.spawnMagnet(0, 1.25, gapMid);
      this.entities.spawnStar(-1.2, 0.95, gapMid - 2.1);
      this.entities.spawnStar(1.2, 0.95, gapMid + 2.1);
    } else {
      const zs = [-2.55, -0.85, 0.85, 2.55];
      const xs = [-1.25, 1.25, -1.25, 1.25];
      zs.forEach((dz, i) => this.entities.spawnStar(xs[i], 0.95, gapMid + dz));
    }
  }

  /**
   * @param {number} dt
   * @param {number} speed 当前前进速度
   * @param {import('./cat.js').Cat} cat
   * @param {number} elapsed 本局已运行时间
   * @param {boolean} magnetOn
   */
  update(dt, speed, cat, elapsed, magnetOn) {
    this.time += dt;
    const sp = CONFIG.spawn;
    const hit = CONFIG.hit;

    // ---- 生成下一组障碍 ----
    const interval = Math.max(sp.intervalMin, sp.intervalStart - elapsed * sp.intervalRamp);
    const gapDist = Math.max(14, speed * interval);
    if (!this.lastEncounter || this.lastEncounter.z >= sp.spawnZ + gapDist) {
      const type = this._nextType();
      const obs = this._spawnEncounter(type, sp.spawnZ);
      this.lastEncounter = obs;
      const gapMid = sp.spawnZ + gapDist * 0.5;
      const withMagnet = this.encounterIndex % CONFIG.magnet.everyEncounters === 0;
      this._spawnGapRewards(gapMid, withMagnet);
    }

    // ---- 障碍物移动与碰撞 ----
    for (let i = this.obstacleList.length - 1; i >= 0; i--) {
      const obs = this.obstacleList[i];
      if (!obs.active) {
        this.obstacleList.splice(i, 1);
        continue;
      }
      obs.z += speed * dt;
      obs.group.position.z = obs.z;

      const win = hit.catHalfLength + hit.obstacleHalfDepth[obs.type];
      if (!obs.processed && Math.abs(obs.z) < win) {
        let collides;
        if (obs.type === 'gate') {
          collides = !cat.isSliding();
        } else if (obs.type === 'hurdle') {
          collides = cat.y < hit.hurdleClearY;
        } else {
          collides = cat.y < hit.puddleClearY;
        }
        if (collides) {
          obs.processed = true;
          this.callbacks.onHit(obs);
        }
      }
      if (obs.z > win) obs.processed = true;

      if (obs.z > sp.despawnZ) {
        obs.processed = true;
        this.entities.release(obs);
        this.obstacleList.splice(i, 1);
      }
    }

    // ---- 星星 ----
    const catCenterY = cat.centerY();
    const starHit = hit.star;
    const magnetRadiusSq = CONFIG.magnet.radius * CONFIG.magnet.radius;

    for (const s of this.entities.starPool) {
      if (!s.active) continue;

      if (s.pulled) {
        const k = Math.min(1, dt * 10);
        s.x += (0 - s.x) * k;
        s.y += (catCenterY - s.y) * k;
        s.z += (0 - s.z) * k;
        s.group.position.set(s.x, s.y, s.z);
        const d2 = s.x * s.x + (s.y - catCenterY) ** 2 + s.z * s.z;
        if (d2 < hit.pulledStar * hit.pulledStar) {
          this.entities.release(s);
          this.callbacks.onStar(s);
        }
        continue;
      }

      s.z += speed * dt;
      const bob = Math.sin(this.time * 3.2 + s.phase) * 0.1;
      s.group.position.set(s.x, s.y + bob, s.z);

      if (magnetOn) {
        const dx = s.x;
        const dy = s.y - catCenterY;
        const dz = s.z;
        if (dx * dx + dy * dy + dz * dz < magnetRadiusSq) {
          s.pulled = true;
          continue;
        }
      }

      if (
        Math.abs(s.z) < starHit.z &&
        Math.abs(s.x) < starHit.x &&
        Math.abs(s.y - catCenterY) < starHit.y
      ) {
        this.callbacks.onStar(s);
        this.entities.release(s);
      } else if (s.z > sp.despawnZ) {
        this.entities.release(s);
      }
    }

    // ---- 磁铁道具 ----
    const mh = hit.magnet;
    for (const m of this.entities.magnetPool) {
      if (!m.active) continue;
      m.z += speed * dt;
      const bob = Math.sin(this.time * 2.8 + m.phase) * 0.14;
      m.group.position.set(m.x, m.y + bob, m.z);
      if (
        Math.abs(m.z) < mh.z &&
        Math.abs(m.x) < mh.x &&
        Math.abs(m.y - catCenterY) < mh.y
      ) {
        this.callbacks.onMagnet(m);
        this.entities.release(m);
      } else if (m.z > sp.despawnZ) {
        this.entities.release(m);
      }
    }

    this.entities.updateVisuals(dt, this.time);
  }

  /** 调试 / 自动化验证用：下一组即将到达的障碍 */
  nextObstacle() {
    let best = null;
    for (const o of this.obstacleList) {
      if (!o.active || o.processed || o.z > 1.5) continue;
      if (!best || o.z > best.z) best = o;
    }
    return best ? { type: best.type, z: Number(best.z.toFixed(2)) } : null;
  }

  nextStar() {
    let best = null;
    for (const s of this.entities.starPool) {
      if (!s.active || s.pulled || s.z > 1.3) continue;
      if (!best || s.z > best.z) best = s;
    }
    return best ? { x: Number(best.x.toFixed(2)), y: Number(best.y.toFixed(2)), z: Number(best.z.toFixed(2)) } : null;
  }

  /** 调试 / 自动化验证用：当前正被磁铁吸过来的星星数量 */
  pulledStarCount() {
    let count = 0;
    for (const s of this.entities.starPool) {
      if (s.active && s.pulled) count++;
    }
    return count;
  }
}
