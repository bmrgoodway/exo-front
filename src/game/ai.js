// ===========================================================================
// EXO-FRONT — AI 지휘관 (쉬움 · 보통 · 어려움)
// 일꾼 분배 → 보급 → 테크 → 병력 조합 → 확장 → 웨이브 공격
// ===========================================================================
import { UNITS, BUILDINGS } from './data.js';
import { TILE } from './data.js';
import { heightAtTile, tileCenter } from './map.js';

const LEVEL = {
  easy: { interval: 1.4, workers: 12, wave: 9, waveTime: 330, tech: 0.55, gasWorkers: 2, expand: 999 },
  normal: { interval: 0.9, workers: 18, wave: 15, waveTime: 240, tech: 1, gasWorkers: 3, expand: 420 },
  hard: { interval: 0.55, workers: 24, wave: 22, waveTime: 170, tech: 1.25, gasWorkers: 3, expand: 360 },
};

const PLAN = {
  terran: [
    { b: 'depot', when: () => true },
    { b: 'barracks', when: () => true },
    { b: 'refinery', when: () => true },
    { b: 'depot', when: () => true },
    { b: 'factory', when: () => true },
    { b: 'turret', when: () => true },
    { b: 'starport', when: () => true },
    { b: 'barracks', when: () => true },
    { b: 'factory', when: () => true },
    { b: 'depot', when: () => true },
  ],
  protoss: [
    { b: 'pylon', when: () => true },
    { b: 'gateway', when: () => true },
    { b: 'assimilator', when: () => true },
    { b: 'pylon', when: () => true },
    { b: 'robotics', when: () => true },
    { b: 'cannon', when: () => true },
    { b: 'stargate', when: () => true },
    { b: 'gateway', when: () => true },
    { b: 'pylon', when: () => true },
    { b: 'gateway', when: () => true },
  ],
  zerg: [
    { b: 'spawningPool', when: () => true },
    { b: 'hatchery', when: () => true },
    { b: 'extractor', when: () => true },
    { b: 'hydraliskDen', when: () => true },
    { b: 'creepColony', when: () => true },
    { evolve: true, when: () => true },
    { b: 'spire', when: () => true },
    { b: 'ultraliskCavern', when: () => true },
    { b: 'creepColony', when: () => true },
  ],
};

const MAIN_TYPE = { terran: 'cc', protoss: 'nexus', zerg: 'hatchery' };
const WORKER_TYPE = { terran: 'scv', protoss: 'probe', zerg: 'drone' };
const SUPPLY_TYPE = { terran: 'depot', protoss: 'pylon', zerg: 'overlord' };

export class AI {
  constructor(game, owner, level = 'normal') {
    this.g = game;
    this.o = owner;
    this.level = level in LEVEL ? level : 'normal';
    this.cfg = LEVEL[this.level];
    this.t = 0;
    this.planI = 0;
    this.army = new Set();
    this.attacking = false;
    this.attackIds = [];
    this.lastAttackCheck = 0;
    this.expanded = 0;
    this.buildBusyT = 0;
    this.scoutT = 120;
    this.firstWave = this.cfg.waveTime;
    this.faction = game.players[owner].faction;
    this.enemy = 1 - owner;
    this.notBefore = 0;
  }

  update(dt) {
    this.t += dt;
    if (this.t < this.cfg.interval) return;
    this.t = 0;
    try { this.think(); } catch (e) { this.lastError = e; }
  }

  get p() { return this.g.players[this.o]; }
  get ep() { return this.g.players[this.enemy]; }

  mine(kind = 'unit', type) {
    const out = [];
    for (const e of this.g.ents.values()) {
      if (e.dead || e.owner !== this.o || e.kind !== kind) continue;
      if (type && e.type !== type) continue;
      out.push(e);
    }
    return out;
  }

  count(kind, type) { return this.mine(kind, type).length; }
  units() { return this.mine('unit').filter((u) => !['scv', 'probe', 'drone', 'larva', 'overlord', 'interceptor'].includes(u.type)); }
  workers() { return this.mine('unit').filter((u) => ['scv', 'probe', 'drone'].includes(u.type)); }
  buildings(type) { return this.mine('building', type).filter((b) => b.complete || b.progress > 0.02); }
  hasBuilding(type) { return this.mine('building', type).some((b) => !b.dead); }
  main() {
    const t = MAIN_TYPE[this.faction] || 'cc';
    return this.mine('building', t).filter((b) => !b.lifted).sort((a, b) => a.id - b.id)[0] || null;
  }

  larvae() { return this.mine('unit', 'larva').filter((u) => !u.reserved && !u.morph); }

  think() {
    if (this.g.winner !== null) return;
    this.manageWorkers();
    this.manageSupply();
    this.manageTech();
    this.resumeBuilds();
    this.manageArmy();
    this.manageUpgrades();
    this.manageExpansion();
    this.manageAttack();
    this.manageDefense();
    this.manageBurrow();
  }

  // ── 일꾼 ──────────────────────────────────────────────────────────────
  manageWorkers() {
    const g = this.g, p = this.p;
    const ws = this.workers();
    const main = this.main();
    if (!main) return;
    const workerType = WORKER_TYPE[this.faction] || 'scv';
    // 일꾼 양성
    const inQ = main.queue.filter((q) => q.type === workerType).length;
    if (this.faction === 'zerg') {
      // 애벌레가 있을 때만, 병력 변태를 굶기지 않도록 한 기씩만 예약한다
      if (ws.length + inQ < this.cfg.workers) {
        const larvae = this.larvae().length;
        const hs = this.mine('building', 'hatchery').filter((b) => b.complete && !b.lifted && b.queue.length < 3).sort((a, b) => a.queue.length - b.queue.length);
        const target = hs[0];
        if (target && larvae >= (ws.length < 8 ? 1 : 2) && p.minerals >= 50) g.issueTrain(this.o, target.id, workerType);
      }
    } else if (main.complete && !main.lifted && ws.length + inQ < this.cfg.workers && main.queue.length < 2) {
      if (p.minerals >= 50 && p.supplyUsed + 1 <= Math.min(100, p.supplyCap)) g.issueTrain(this.o, main.id, workerType);
    }
    // 유휴 일꾼 → 채집
    for (const w of ws) {
      if (!w.order || w.order.type === 'idle') {
        const n = g.nearestResource(w.x, w.y, 'mineral');
        if (n) g.issueGather(this.o, [w.id], n.id);
      }
    }
    // 가스 간헐천에 일꾼 배치 (건설 중인 일꾼은 건드리지 않는다)
    const gasB = this.mine('building').filter((b) => BUILDINGS[b.type]?.onGeyser && b.complete && !b.dead);
    if (!gasB.length) return;
    const gasTarget = Math.min(this.cfg.gasWorkers, 3 * gasB.length, Math.max(0, ws.length - 6));
    let onGas = 0;
    for (const w of ws) {
      const n = g.get(w.order?.node);
      if (n && n.rtype === 'geyser') onGas++;
    }
    if (onGas < gasTarget) {
      for (const w of ws) {
        if (onGas >= gasTarget) break;
        if (w.order?.type === 'construct') continue;
        const n = g.get(w.order?.node);
        if (n && n.rtype === 'geyser') continue;
        const gey = g.nearestResource(gasB[0].x, gasB[0].y, 'geyser');
        if (gey) { g.issueGather(this.o, [w.id], gey.id); onGas++; }
      }
    }
  }

  // ── 보급 ──────────────────────────────────────────────────────────────
  manageSupply() {
    const g = this.g, p = this.p;
    const need = Math.min(100, p.supplyCap) - p.supplyUsed;
    if (this.faction === 'zerg') {
      if (p.supplyCap >= 200) return;
      const making = this.unitsRaw().some((u) => u.type === 'overlord');
      const h = this.main();
      if (!h) return;
      const inQue = h.queue.some((q) => q.type === 'overlord');
      if (need > 8 || inQue || (making && need > 2)) return;
      if (this.larvae().length && p.minerals >= 100) g.issueTrain(this.o, h.id, 'overlord');
      return;
    }
    const supplyType = SUPPLY_TYPE[this.faction] || 'depot';
    const building = this.mine('building').some((b) => b.type === supplyType && !b.complete);
    if (need > 6 || building) return;
    if (p.supplyCap >= 100) return;
    // 너무 많이 지었으면 생략
    const have = this.count('building', supplyType);
    if (have * 8 > p.supplyCap + 16) return;
    this.tryBuild(supplyType);
  }

  unitsRaw() { return this.mine('unit'); }

  // ── 테크 ──────────────────────────────────────────────────────────────
  manageTech() {
    const g = this.g, p = this.p;
    const plan = PLAN[this.faction];
    if (this.planI >= plan.length) return;
    const step = plan[this.planI];
    if (step.evolve) {
      const h = this.main();
      if (!h) return;
      if ((h.tier || 1) >= 2) { this.planI++; return; }
      if (this.workers().length < 9) return;
      if (p.minerals >= 150 && p.gas >= 100 && this.hasBuilding('spawningPool')) {
        const r = g.issueEvolve(this.o, h.id);
        if (r.ok) this.planI++;
      }
      return;
    }
    const st = BUILDINGS[step.b];
    if (!st) { this.planI++; return; }
    // 미믹은 테크보다 일꾼이 먼저다
    if (this.faction === 'zerg' && this.workers().length < 8 && p.supplyCap - p.supplyUsed > 4 && !['spawningPool', 'extractor', 'hatchery'].includes(step.b)) return;
    // 비싼 상위 테크는 병력이 어느 정도 모인 뒤에
    if (this.faction === 'zerg' && ['spire', 'ultraliskCavern'].includes(step.b) && this.units().length < 6) return;
    if (this.hasBuilding(step.b) && step.b !== 'depot' && step.b !== 'pylon' && step.b !== 'cannon') {
      // 이미 있으면 다음 단계로
      const dup = { barracks: 2, factory: 2, gateway: 2, hatchery: 2, creepColony: 2 };
      const want = dup[step.b] || 1;
      if (this.count('building', step.b) >= want) { this.planI++; return; }
    }
    if (this.faction === 'zerg' && st.requiresTier) {
      const h = this.main();
      if (h && (h.tier || 1) < st.requiresTier) {
        if (p.minerals >= 150 && p.gas >= 100) g.issueEvolve(this.o, h.id);
        return;
      }
    }
    if (this.faction === 'protoss') {
      // 파일런이 없으면 먼저
      if (step.b !== 'pylon' && step.b !== 'nexus' && !this.hasBuilding('pylon')) { this.tryBuild('pylon'); return; }
    }
    // 선행 건물
    for (const r of st.requires) if (!this.hasBuilding(r)) {
      if (this.hasBuilding('pylon') || this.faction !== 'protoss') this.tryBuild(r);
      return;
    }
    // 파일런 동력망이 부족하면 파일런부터
    if (this.faction === 'protoss' && step.b !== 'pylon' && step.b !== 'nexus') {
      if (!this.poweredSpots()) { this.tryBuild('pylon'); return; }
    }
    if (p.minerals < st.cost.m || p.gas < (st.cost.g || 0)) return;
    if (step.b === 'refinery' || step.b === 'assimilator' || step.b === 'extractor') {
      if (this.mine('building').some((b) => BUILDINGS[b.type]?.onGeyser && !b.dead)) { this.planI++; return; }
      // 가스 간헐천 위에 짓기
      if (this.tryBuildGas(step.b)) this.planI++;
      return;
    }
    if (this.tryBuild(step.b)) this.planI++;
    else this.buildBusyT += this.cfg.interval;
  }

  manageUpgrades() { /* 1단계에는 업그레이드 없음 */ }

  // ── 병력 생산 ─────────────────────────────────────────────────────────
  manageArmy() {
    const g = this.g, p = this.p;
    // 미믹: 보급이 막히면 오버로드를 먼저 뽑을 수 있게 병력 생산을 잠시 멈춘다
    if (this.faction === 'zerg' && Math.min(100, p.supplyCap) - p.supplyUsed <= 4) return;
    // 미믹: 일꾼이 적으면 애벌레 하나는 일꾼 몫으로 남긴다
    if (this.faction === 'zerg' && this.workers().length < 8 && this.larvae().length < 2) return;
    const prods = this.mine('building').filter((b) => b.complete && !b.lifted && BUILDINGS[b.type].builds.length && !['cc', 'nexus'].includes(b.type));
    if (!prods.length) return;
    // 생산 건물 랠리는 적 방향 집결지로
    const main = this.main();
    const enemyB = this.enemyBuildings();
    if (main && enemyB.length && g.time - (this.rallyT || 0) > 15) {
      this.rallyT = g.time;
      const tgt = enemyB[0];
      const a = Math.atan2(tgt.y - main.y, tgt.x - main.x);
      const sx = main.x + Math.cos(a) * 7 * TILE, sy = main.y + Math.sin(a) * 7 * TILE;
      const bad = prods.filter((b) => !b.rally || b.rally.target || Math.hypot(b.rally.x - sx, b.rally.y - sy) > 4 * TILE);
      if (bad.length) g.issueRally(this.o, bad.map((b) => b.id), sx, sy);
    }
    const armyCount = this.units().length;
    const target = this.cfg.wave + 14;
    if (armyCount >= target + 10) return;
    const reserve = this.expandReserve();
    const fac = this.faction;
    const wantAir = this.enemyAir() && (fac === 'terran' ? this.hasBuilding('factory') : this.hasBuilding('gateway'));
    for (const b of prods) {
      if (b.queue.length >= (this.faction === 'zerg' ? 3 : 2)) continue;
      const options = this.pickUnits(b, wantAir);
      for (const type of options) {
        const us = UNITS[type];
        if (!us) continue;
        if (!this.wantMore(type)) continue;
        if (p.minerals - reserve < us.cost.m || p.gas < (us.cost.g || 0)) continue;
        if (p.supplyUsed + us.cost.s > Math.min(100, p.supplyCap)) break;
        const r = g.issueTrain(this.o, b.id, type);
        if (r.ok) break;
      }
    }
  }

  expandReserve() {
    if (this.expanded >= 2) return 0;
    if (this.g.time < this.cfg.expand) return 0;
    if (this.workers().length < 12) return 0;
    return 400;
  }

  enemyAir() {
    for (const e of this.g.ents.values()) if (e.owner === this.enemy && e.kind === 'unit' && e.air && !e.dead) return true;
    return false;
  }

  pickUnits(b, wantAir) {
    const t = b.type;
    if (this.faction === 'terran') {
      if (t === 'barracks') return ['marine', 'marine', 'pyro', 'medic', 'marine'];
      if (t === 'factory') return wantAir ? ['goliath', 'goliath', 'tank'] : ['tank', 'vulture', 'goliath'];
      if (t === 'starport') return ['wraith'];
    } else if (this.faction === 'protoss') {
      if (t === 'gateway') return ['zealot', 'dragoon', 'zealot', 'dragoon', 'templar', 'dt'];
      if (t === 'robotics') return ['observer'];
      if (t === 'stargate') return ['carrier'];
    } else if (this.faction === 'zerg') {
      if (t === 'hatchery') {
        if (this.hasBuilding('hydraliskDen')) {
          const opts = ['hydralisk', 'hydralisk', 'zergling', 'hydralisk'];
          if (this.hasBuilding('spire')) opts.push('mutalisk');
          if (this.hasBuilding('ultraliskCavern')) opts.push('ultralisk');
          if (this.hasBuilding('hydraliskDen')) opts.push('lurker');
          return opts;
        }
        return ['zergling', 'zergling'];
      }
    }
    return [];
  }

  // 특정 유닛을 더 만들 가치가 있는지
  wantMore(type) {
    const n = this.count('unit', type);
    if (type === 'observer') return n < (this.enemyCloak() ? 2 : 1);
    if (type === 'carrier') return n < 4;
    if (type === 'templar') return n < Math.max(2, Math.floor(this.units().length * 0.3));
    if (type === 'medic') return n < Math.max(1, Math.floor(this.count('unit', 'marine') * 0.25));
    if (type === 'dt') return n < 4;
    if (type === 'wraith') return n < 6;
    if (type === 'zergling') return n < Math.max(6, Math.round(this.cfg.wave * 0.4));
    if (type === 'hydralisk') return n < Math.max(10, this.cfg.wave);
    if (type === 'lurker') return n < 6;
    if (type === 'mutalisk') return n < 8;
    if (type === 'ultralisk') return n < 4;
    if (type === 'overlord') return false;
    return true;
  }

  enemyCloak() {
    for (const e of this.g.ents.values()) if (e.owner === this.enemy && !e.dead && (e.cloak === 'always' || e.cloakOn)) return true;
    return false;
  }

  // ── 확장 ──────────────────────────────────────────────────────────────
  manageExpansion() {
    const g = this.g, p = this.p;
    if (this.expanded >= 2) return;
    if (this.g.time < this.cfg.expand + this.expanded * 300) return;
    if (p.minerals < 400) return;
    if (this.workers().length < 12) return;
    const main = this.main();
    if (!main) return;
    // 본진과 떨어진 미네랄 무리 찾기
    const res = [...g.ents.values()].filter((e) => e.kind === 'resource' && e.rtype === 'mineral' && e.amount > 0);
    if (!res.length) return;
    const groups = [];
    for (const r of res) {
      let grp = groups.find((x) => Math.hypot(x.cx - r.x, x.cy - r.y) < 7 * TILE);
      if (!grp) { grp = { cx: r.x, cy: r.y, n: 0 }; groups.push(grp); }
      grp.cx = (grp.cx * grp.n + r.x) / (grp.n + 1);
      grp.cy = (grp.cy * grp.n + r.y) / (grp.n + 1);
      grp.n++;
    }
    groups.sort((a, b) => Math.hypot(a.cx - main.x, a.cy - main.y) - Math.hypot(b.cx - main.x, b.cy - main.y));
    const mt0 = MAIN_TYPE[this.faction] || 'cc';
    const g2 = groups.find((x) => {
      const d = Math.hypot(x.cx - main.x, x.cy - main.y);
      if (d <= 8 * TILE || d >= 46 * TILE) return false;
      if (this.enemyNear(x.cx, x.cy, 9)) return false;
      if (this.mine('building', mt0).some((b) => !b.dead && Math.hypot(b.x - x.cx, b.y - x.cy) < 9 * TILE)) return false;
      return true;
    });
    if (!g2) return;
    const type = MAIN_TYPE[this.faction] || 'cc';
    const st = BUILDINGS[type];
    if (p.minerals < st.cost.m) return;
    const spot = this.findSpot(type, g2.cx / TILE, g2.cy / TILE, 9);
    if (!spot) return;
    const w = this.workers().find((x) => x.order?.type !== 'construct');
    if (!w) return;
    if (g.issueBuild(this.o, [w.id], type, spot.tx, spot.ty).ok) this.expanded = (this.expanded || 0) + 1;
  }

  enemyNear(x, y, r) {
    for (const e of this.g.ents.values()) if (e.owner === this.enemy && !e.dead && Math.hypot(e.x - x, e.y - y) < r * TILE) return true;
    return false;
  }

  // ── 공격 ──────────────────────────────────────────────────────────────
  manageAttack() {
    const g = this.g;
    const army = this.units();
    if (!army.length) return;
    const enemyB = this.enemyBuildings();
    if (!enemyB.length) return;
    const enemyArmy = this.unitsOf(this.enemy);
    const finish = army.length >= 8 && enemyArmy.length <= 3 && enemyB.length <= 5;
    const threshold = this.cfg.wave;
    if (!this.attacking) {
      const stronger = army.length >= 6 && army.length >= (enemyArmy.length + 1) * 1.5;
      if (!(finish || army.length >= threshold || (g.time > this.firstWave && army.length >= Math.max(5, threshold * 0.45)) || (g.time > 200 && stronger))) return;
      this.attacking = true;
      this.attackIds = army.map((u) => u.id);
      this.attackT = g.time;
      g.events.push({ t: g.time, type: 'aiAttack', owner: this.o });
    }
    const alive = new Set(army.map((u) => u.id));
    this.attackIds = this.attackIds.filter((id) => alive.has(id));
    const group = this.attacking ? army : this.attackIds.map((id) => g.get(id)).filter((u) => u && !u.dead);
    if (!finish && group.length < Math.max(3, Math.round(threshold * 0.3))) {
      this.attacking = false;
      this.attackIds = [];
      return;
    }
    const cx = group.reduce((s, u) => s + u.x, 0) / group.length;
    const cy = group.reduce((s, u) => s + u.y, 0) / group.length;
    const target = enemyB.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
    if (finish) {
      // 마무리 단계: 각 유닛에게 가장 가까운 적 건물을 직접 지정
      if (g.time - (this.lastMoveT || 0) > 2) {
        this.lastMoveT = g.time;
        for (const u of group) {
          if (u.order && u.order.type === 'attack' && u.order.target) {
            const cur = g.get(u.order.target);
            if (cur && !cur.dead) continue;
          }
          let best = null, bd = 1e9;
          for (const b of enemyB) { const d = Math.hypot(b.x - u.x, b.y - u.y); if (d < bd) { bd = d; best = b; } }
          if (best) g.issueAttack(this.o, [u.id], best.id);
        }
      }
      return;
    }
    const tx = target.x + (target.radius || 30) + 20, ty = target.y + 20;
    // 이미 향하고 있는 유닛은 건드리지 않고, 놀고 있거나 목적지가 바뀐 유닛만 다시 보낸다
    const need = group.filter((u) => !u.order || ['idle', 'hold', 'attack'].includes(u.order.type) || !u.dest || Math.hypot(u.dest.x - tx, u.dest.y - ty) > 5 * TILE);
    if (need.length && g.time - (this.lastMoveT || 0) > 2.5) {
      this.lastMoveT = g.time;
      g.issueMove(this.o, need.map((u) => u.id), tx, ty, true);
    }
    if (!finish && g.time - this.attackT > 90) {
      this.attacking = false;
      this.attackIds = [];
    }
  }

  unitsOf(o) {
    const out = [];
    for (const e of this.g.ents.values()) if (e.owner === o && e.kind === 'unit' && !e.dead && !['scv', 'probe', 'drone', 'larva', 'overlord', 'interceptor'].includes(e.type)) out.push(e);
    return out;
  }

  manageDefense() {
    const g = this.g;
    const main = this.main();
    if (!main) return;
    let threat = null;
    for (const e of g.ents.values()) {
      if (e.owner !== this.enemy || e.dead || e.kind !== 'unit' || e.air) continue;
      if (Math.hypot(e.x - main.x, e.y - main.y) < 11 * TILE) { threat = e; break; }
    }
    if (!threat) return;
    const army = this.units();
    const home = army.filter((u) => Math.hypot(u.x - main.x, u.y - main.y) < 16 * TILE);
    if (home.length && g.time - (this.defT || 0) > 5) {
      this.defT = g.time;
      const need = home.filter((u) => !u.order || ['idle', 'hold', 'attack'].includes(u.order.type));
      if (need.length) g.issueMove(this.o, need.map((u) => u.id), threat.x, threat.y, true);
    }
    // 미믹: 위협이 있으면 점막 군락을 가시 촉수로 바꿔 방어진을 만든다
    if (this.faction === 'zerg' && this.count('building', 'sunkenColony') < 3 && this.count('building', 'sporeColony') < 1) {
      const colony = this.mine('building', 'creepColony').find((b) => b.complete);
      if (colony && this.p.minerals >= 120) {
        const into = this.enemyAir() && this.count('building', 'sporeColony') < 1 ? 'sporeColony' : 'sunkenColony';
        g.issueMorphColony(this.o, colony.id, into);
      }
    }
  }

  // 러커는 적이 가까워지면 잠복하고, 적이 없으면 다시 일어난다
  manageBurrow() {
    if (this.faction !== 'zerg') return;
    for (const u of this.mine('unit', 'lurker')) {
      if (u.burrowed) {
        let near = false;
        for (const e of this.g.ents.values()) {
          if (e.owner !== this.enemy || e.dead) continue;
          if (Math.hypot(e.x - u.x, e.y - u.y) < 9 * TILE) { near = true; break; }
        }
        if (!near && this.g.time - (u.burrowT || 0) > 6) { this.g.issueAbility(this.o, [u.id], 'burrow'); u.burrowT = this.g.time; }
      } else {
        let near = false;
        for (const e of this.g.ents.values()) {
          if (e.owner !== this.enemy || e.dead || e.air) continue;
          if (Math.hypot(e.x - u.x, e.y - u.y) < 8 * TILE) { near = true; break; }
        }
        if (near) { this.g.issueAbility(this.o, [u.id], 'burrow'); u.burrowT = this.g.time; }
      }
    }
  }

  enemyBuildings() {
    const out = [];
    for (const e of this.g.ents.values()) if (e.owner === this.enemy && e.kind === 'building' && !e.dead) out.push(e);
    return out;
  }

  // ── 건설 위치 ─────────────────────────────────────────────────────────
  tryBuild(type, near) {
    const g = this.g, p = this.p;
    const st = BUILDINGS[type];
    if (!st) return false;
    if (p.minerals < st.cost.m || p.gas < (st.cost.g || 0)) return false;
    if (st.onGeyser) return this.tryBuildGas(type);
    // 같은 건물을 짓는 중이면 또 짓지 않는다
    if (this.mine('building', type).some((b) => !b.complete && !b.dead)) return false;
    const builders = this.workers().filter((w) => w.order?.type === 'construct').length;
    if (builders >= (this.level === 'hard' ? 3 : 2)) return false;
    const main = this.main();
    const base = near || (main ? { x: main.x, y: main.y } : { x: this.g.map.w * TILE / 2, y: this.g.map.h * TILE / 2 });
    const spot = this.findSpot(type, base.x / TILE, base.y / TILE, 13);
    if (!spot) return false;
    const ws = this.workers().filter((w) => w.order?.type !== 'construct')
      .sort((a, b) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(b.x - spot.x, b.y - spot.y));
    const w = ws[0];
    if (!w) return false;
    const r = g.issueBuild(this.o, [w.id], type, spot.tx, spot.ty);
    return r.ok;
  }

  // 짓다 만 건물에 일꾼을 다시 붙인다
  resumeBuilds() {
    if (this.faction === 'zerg') return; // 미믹 구조물은 스스로 자란다
    const g = this.g;
    const builders = this.workers().filter((w) => w.order?.type === 'construct').length;
    if (builders >= (this.level === 'hard' ? 3 : 2)) return;
    for (const b of this.mine('building')) {
      if (b.complete || b.dead || BUILDINGS[b.type]?.onGeyser && false) continue;
      if (b.progress > 0.999) continue;
      const working = this.workers().some((w) => w.order?.type === 'construct' && w.order.target === b.id);
      if (working) continue;
      const w = this.workers().find((x) => x.order?.type !== 'construct' && !x.order?.target);
      if (!w) continue;
      g.setOrder(w, { type: 'construct', target: b.id });
      return;
    }
  }

  tryBuildGas(type) {
    const g = this.g, p = this.p;
    const st = BUILDINGS[type];
    if (p.minerals < st.cost.m) return false;
    const main = this.main();
    if (!main) return false;
    const geysers = [...g.ents.values()].filter((e) => e.kind === 'resource' && e.rtype === 'geyser' && !e.buildingId && !e.dead);
    if (!geysers.length) return false;
    geysers.sort((a, b) => Math.hypot(a.x - main.x, a.y - main.y) - Math.hypot(b.x - main.x, b.y - main.y));
    const gey = geysers[0];
    if (Math.hypot(gey.x - main.x, gey.y - main.y) > 16 * TILE) return false;
    const w = this.workers().find((w) => w.order?.type !== 'construct');
    if (!w) return false;
    const r = g.issueBuild(this.o, [w.id], type, gey.tx, gey.ty);
    return r.ok;
  }

  findSpot(type, cx, cy, maxR = 12) {
    const g = this.g;
    const st = BUILDINGS[type];
    const baseAngle = Math.atan2(g.map.h / 2 - cy, g.map.w / 2 - cx);
    for (let r = 3; r <= maxR; r++) {
      const steps = Math.max(10, Math.round(r * 8));
      for (let k = 0; k < steps; k++) {
        const a = baseAngle + (k / steps) * Math.PI * 2;
        const tx = Math.round(cx + Math.cos(a) * r), ty = Math.round(cy + Math.sin(a) * r);
        if (g.canPlace(type, this.o, tx, ty)) {
          // 본진과 가까운 쪽 선호. 이미 지어진 곳과 너무 붙지 않게
          return { tx, ty, x: tx * TILE, y: ty * TILE };
        }
      }
    }
    return null;
  }

  poweredSpots() {
    for (const p of this.mine('building', 'pylon')) {
      if (!p.complete) continue;
      for (let a = 0; a < 6; a++) {
        const tx = p.tx + Math.round(Math.cos(a) * 3), ty = p.ty + Math.round(Math.sin(a) * 3);
        if (this.g.canPlace('gateway', this.o, tx, ty)) return true;
      }
    }
    return false;
  }
}
