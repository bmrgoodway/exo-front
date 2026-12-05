// ===========================================================================
// EXO-FRONT — 시뮬레이션 엔진 (렌더링과 분리된 순수 로직)
// 20틱/초 고정 스텝. 호스트 권위 방식의 온라인 동기화에 쓰인다.
// ===========================================================================
import { TILE, UNITS, BUILDINGS, DAMAGE_TABLE, START, BUILD_LIST, isWorkerType, MAIN_TYPES, ZERG_NAME_BY_TIER } from './data.js';
import { buildMap, heightAt, heightAtTile, tileCenter, terrainBuildable } from './map.js';

export const TICK = 1 / 20;
const MAX_SUPPLY = 100;
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
const MAIN_OF = { terran: 'cc', protoss: 'nexus', zerg: 'hatchery' };
const WORKER_OF = { terran: 'scv', protoss: 'probe', zerg: 'drone' };
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
};

const INTERCEPTOR = {
  name: '전투 드론', hp: 40, shield: 20, armor: 0, size: 'small', speed: 210, sight: 260, radius: 5,
  weapon: { dmg: 6, shots: 1, cd: 1.1, range: 220, type: 'normal', projectile: 'laser', targets: 'both' },
  cost: { m: 0, g: 0, s: 0 }, buildTime: 1,
};

export class Game {
  constructor(opts = {}) {
    this.opts = opts;
    this.map = buildMap(opts.mapId || 'ridge');
    this.ents = new Map();
    this.nextId = 1;
    this.time = 0;
    this.tick = 0;
    this.effects = [];
    this.projectiles = [];
    this.storms = [];
    this.events = [];
    this.winner = null;
    this.loser = null;
    this.overFor = 0;
    this.started = true;
    this.speed = 1;
    this.missionMode = false;
    this.markers = [];
    this.creep = new Uint8Array(this.map.w * this.map.h);
    this.creepVersion = 0;
    this.creepT = 0;
    this.players = [0, 1].map((i) => ({
      id: i,
      faction: i === 0 ? (opts.p0 || 'terran') : (opts.p1 || 'protoss'),
      minerals: START.minerals, gas: 0, mined: 0,
      supplyUsed: 0, supplyCap: 0, kills: 0, losses: 0,
      name: i === 0 ? '나' : (opts.mode === 'online' ? '상대' : '적 AI'),
      color: i === 0 ? '#3fa9ff' : '#ff5b46',
      color2: i === 0 ? '#b7e6ff' : '#ffc0b4',
      ai: i === 1 && opts.ai ? (opts.aiLevel || 'normal') : null,
      defeated: false,
      storedMinerals: 0,
    }));
    this.occ = new Int32Array(this.map.w * this.map.h).fill(0);
    this.vis = [new Uint8Array(this.map.w * this.map.h), new Uint8Array(this.map.w * this.map.h)];
    this.visDirty = [true, true];
    this.visT = 0;
    this.pathBudget = 0;
    this.hash = new Map();
    this.alerts = [0, 0];
    this.fxQueue = [];
    this.netHost = false;
    if (!opts.guest) this.setup();
  }

  // ── 초기 배치 ──────────────────────────────────────────────────────────
  setup() {
    const m = this.map;
    for (const res of m.resources) {
      const c = tileCenter(res.tx, res.ty);
      this.addEntity({
        kind: 'resource', rtype: res.kind, type: res.kind, owner: -1,
        x: c.x, y: c.y, tx: res.tx, ty: res.ty,
        amount: res.amount, amountMax: res.amount, radius: 20,
      });
    }
    for (let i = 0; i < 2; i++) {
      const st = m.starts[i];
      const c = tileCenter(st.tx, st.ty);
      const fac = this.players[i].faction;
      const main = MAIN_OF[fac] || 'cc';
      const worker = WORKER_OF[fac] || 'scv';
      const b = this.placeBuilding(main, i, st.tx, st.ty, { complete: true });
      if (b) b.rally = null;
      for (let k = 0; k < START.workers; k++) {
        const a = (k / START.workers) * TAU;
        const u = this.spawnUnit(worker, i, c.x + Math.cos(a) * 62, c.y + Math.sin(a) * 62);
        if (u) {
          const node = this.nearestResource(u.x, u.y, 'mineral');
          if (node) this.issueGather(i, [u.id], node.id);
        }
      }
      if (fac === 'zerg' && b) {
        // 첫 애벌레 한 마리는 바로 준다
        this.spawnLarva(b);
        b.larvaT = 9;
      }
    }
    this.recalcSupply();
    this.rebuildOcc();
    this.updateCreep(true);
    this.updateVision(0, true);
    this.updateVision(1, true);
  }

  addEntity(e) {
    e.id = this.nextId++;
    e.hpMax = e.hpMax ?? e.hp;
    this.ents.set(e.id, e);
    return e;
  }

  get(id) { return this.ents.get(id); }

  spawnUnit(type, owner, x, y, opts = {}) {
    const st = type === 'interceptor' ? INTERCEPTOR : UNITS[type];
    if (!st) return null;
    const b = BUILDINGS[type];
    const e = {
      kind: 'unit', type, owner, x, y,
      hp: opts.hp ?? st.hp, hpMax: st.hp,
      shield: st.shield || 0, shieldMax: st.shield || 0,
      energy: st.ability ? (st.ability === 'storm' ? 50 : 60) : 0, energyMax: 200,
      facing: opts.facing ?? (owner === 0 ? -Math.PI / 4 : Math.PI * 0.75),
      cd: 0, order: { type: 'idle' }, path: null, pathI: 0, dest: null,
      target: 0, carry: 0, carryKind: null, mineT: 0, repath: 0,
      stimT: 0, cloakOn: false, sieged: false, siegeT: 0, transformT: 0,
      radius: st.radius, size: st.size, speed: st.speed, sight: st.sight,
      armor: st.armor || 0, air: !!st.air, detector: !!st.detector,
      cloak: st.cloak === 'always' ? 'always' : null, kills: 0,
      burrowed: false, morph: null, morphT: 0, reserved: false,
      lastHurt: -99, mineCd: 0, drones: 0, droneT: 0, homeId: opts.homeId || 0,
      life: opts.life || 0, bob: Math.random() * TAU, born: this.time,
    };
    this.ents.set(e.id = this.nextId++, e);
    return e;
  }

  footprintTiles(type) {
    const st = BUILDINGS[type];
    const t = Math.max(2, Math.round((st.radius * 2) / TILE));
    return t;
  }

  placeBuilding(type, owner, tx, ty, opts = {}) {
    const st = BUILDINGS[type];
    if (!st) return null;
    const c = tileCenter(tx, ty);
    const b = {
      kind: 'building', type, owner, tx, ty, x: c.x, y: c.y,
      hp: opts.complete ? st.hp : Math.max(20, st.hp * 0.12), hpMax: st.hp,
      shield: opts.complete ? (st.shield || 0) : 0, shieldMax: st.shield || 0,
      armor: st.armor || 0, size: 'large', radius: st.radius, sight: st.sight,
      complete: !!opts.complete, progress: opts.complete ? 1 : 0.001,
      queue: [], rally: null, builderId: opts.builderId || 0, powered: true,
      lifted: false, liftT: 0, cd: 0, facing: owner === 0 ? -2.35 : 0.78,
      detector: !!st.detector, kills: 0, lastHurt: -99, air: false,
      sizeT: this.footprintTiles(type), tier: 1, larvaT: 8, evolvedT: 0,
    };
    b.powered = this.isPowered(owner, tx, ty, type);
    this.ents.set(b.id = this.nextId++, b);
    this.rebuildOcc();
    this.recalcSupply();
    if (BUILDINGS[type]?.creepRadius) { this.updateCreep(true); }
    return b;
  }

  // ── 점유 격자 ──────────────────────────────────────────────────────────
  rebuildOcc() {
    this.occ.fill(0);
    for (const e of this.ents.values()) {
      if (e.kind === 'resource') { this.occ[e.ty * this.map.w + e.tx] = -1; continue; }
      if (e.kind !== 'building' || e.lifted || e.dead) continue;
      const n = e.sizeT || this.footprintTiles(e.type);
      const h = Math.floor(n / 2);
      for (let y = e.ty - h; y < e.ty - h + n; y++)
        for (let x = e.tx - h; x < e.tx - h + n; x++) {
          if (x < 0 || y < 0 || x >= this.map.w || y >= this.map.h) continue;
          this.occ[y * this.map.w + x] = e.id;
        }
    }
  }

  occupied(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return true;
    return this.occ[ty * this.map.w + tx] !== 0;
  }

  // ── 지형 · 건설 가능 ──────────────────────────────────────────────────
  blockedTile(tx, ty, air) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return true;
    if (air) return false;
    if (!terrainBuildable(this.map, tx, ty)) return true;
    return this.occ[ty * this.map.w + tx] !== 0;
  }

  canPlace(type, owner, tx, ty, ignoreGas) {
    const st = BUILDINGS[type];
    if (!st) return false;
    const n = this.footprintTiles(type);
    const h = Math.floor(n / 2);
    // 가스 건물은 간헐천 위에만
    if (st.onGeyser) {
      const g = this.resourceAt(tx, ty);
      if (!g || g.rtype !== 'geyser') return false;
      if (g.buildingId) return false;
      return true;
    }
    for (let y = ty - h; y < ty - h + n; y++) {
      for (let x = tx - h; x < tx - h + n; x++) {
        if (x < 1 || y < 1 || x >= this.map.w - 1 || y >= this.map.h - 1) return false;
        if (!terrainBuildable(this.map, x, y)) return false;
        if (this.occ[y * this.map.w + x] !== 0) {
          // 자원 타일 위에는 지을 수 없음
          return false;
        }
        const g = this.resourceAt(x, y);
        if (g) return false;
      }
    }
    if (owner === 1 && false) return false;
    const fac = this.players[owner].faction;
    // 프로토스는 동력망 안에만 (파일런·넥서스 제외)
    if (fac === 'protoss' && !['pylon', 'nexus'].includes(type)) {
      if (!this.isPowered(owner, tx, ty, type)) return false;
    }
    // 미믹 군체의 방어·테크 건물은 점막 위에만
    if (fac === 'zerg') {
      if (!this.techTierOk(owner, type)) return false;
      if (st.creep && !this.creepAtTile(tx, ty)) return false;
    }
    return true;
  }

  resourceAt(tx, ty) {
    for (const e of this.ents.values()) if (e.kind === 'resource' && e.tx === tx && e.ty === ty) return e;
    return null;
  }

  isPowered(owner, tx, ty, type) {
    if (this.players[owner].faction !== 'protoss') return true;
    if (type && ['pylon', 'nexus'].includes(type)) return true;
    for (const e of this.ents.values()) {
      if (e.kind !== 'building' || e.owner !== owner || e.type !== 'pylon' || !e.complete) continue;
      const r = BUILDINGS.pylon.power * TILE;
      if (dist(e.x, e.y, tileCenter(tx, ty).x, tileCenter(tx, ty).y) <= r) return true;
    }
    return false;
  }

  // ── 자원 · 보급 ────────────────────────────────────────────────────────
  recalcSupply() {
    for (const p of this.players) {
      let cap = 0, used = 0;
      for (const e of this.ents.values()) {
        if (e.owner !== p.id || e.dead) continue;
        if (e.kind === 'building' && e.complete && !e.lifted) cap += BUILDINGS[e.type]?.supply || 0;
        if (e.kind === 'unit') {
          const us = UNITS[e.type];
          if (!us) continue;
          used += us.cost.s || 0;
          if (us.supply) cap += us.supply;
        }
      }
      p.supplyCap = Math.min(200, cap);
      p.supplyUsed = used;
    }
  }

  canAfford(owner, cost) {
    const p = this.players[owner];
    return p.minerals >= cost.m && p.gas >= (cost.g || 0) && (p.supplyUsed + (cost.s || 0) <= Math.min(MAX_SUPPLY, p.supplyCap));
  }

  pay(owner, cost) {
    const p = this.players[owner];
    p.minerals -= cost.m;
    p.gas -= cost.g || 0;
    this.visDirty[owner] = true;
  }

  // ── 명령 API ──────────────────────────────────────────────────────────
  issueMove(owner, ids, x, y, attackMove = false) {
    const list = this.filterIds(owner, ids, 'unit');
    const pts = formationPoints(x, y, list.length, 26);
    list.forEach((u, i) => {
      if (u.sieged) { u.pendingMove = { x: pts[i].x, y: pts[i].y, attackMove }; return; }
      const same = u.dest && dist(u.dest.x, u.dest.y, pts[i].x, pts[i].y) < 48;
      if (same && (u.order?.type === 'move' || u.order?.type === 'attackmove')) {
        u.order.type = attackMove ? 'attackmove' : 'move';
        return;
      }
      this.setOrder(u, { type: attackMove ? 'attackmove' : 'move', x: pts[i].x, y: pts[i].y });
    });
    if (list.length) this.sfx('ack');
    return list.length;
  }

  issueAttack(owner, ids, targetId) {
    const t = this.get(targetId);
    const list = this.filterIds(owner, ids, 'unit');
    if (!t || t.owner === owner || t.owner < 0) return 0;
    list.forEach((u) => {
      if (!u.sieged) this.setOrder(u, { type: 'attack', target: t.id });
    });
    this.sfx('attack');
    return list.length;
  }

  issueGather(owner, ids, nodeId) {
    const node = this.get(nodeId);
    const list = this.filterIds(owner, ids, 'unit');
    if (!node) return 0;
    let k = 0;
    for (const u of list) {
      if (!UNITS[u.type]?.from || !isWorkerType(u.type)) continue;
      if (u.reserved || u.morph) continue;
      const n = node.kind === 'resource' ? this.pickNode(node, k++) : node;
      if (!n) continue;
      this.setOrder(u, { type: 'gather', node: n.id });
    }
    if (list.length) this.sfx('ack');
    return list.length;
  }

  pickNode(node, i) {
    if (i === 0 || !node.near) return node;
    const pool = [];
    for (const e of this.ents.values()) {
      if (e.kind === 'resource' && e.rtype === node.rtype && !e.dead && e.amount > 0) pool.push(e);
    }
    pool.sort((a, b) => dist2(a.x, a.y, node.x, node.y) - dist2(b.x, b.y, node.x, node.y));
    return pool[Math.min(i, pool.length - 1)] || node;
  }

  issueBuild(owner, ids, type, tx, ty) {
    const st = BUILDINGS[type];
    if (!st) return { ok: false, why: '알 수 없는 건물' };
    const fac = this.players[owner].faction;
    const u = this.filterIds(owner, ids, 'unit').find((x) => isWorkerType(x.type) && !x.reserved);
    if (!u) return { ok: false, why: '일꾼을 선택하세요' };
    if (!this.canPlace(type, owner, tx, ty)) return { ok: false, why: this.placeWhy(type, owner, tx, ty) };
    if (!this.canAfford(owner, st.cost)) return { ok: false, why: '자원이 부족합니다' };
    this.pay(owner, st.cost);
    const b = this.placeBuilding(type, owner, tx, ty, {
      complete: false, builderId: fac === 'terran' ? u.id : 0,
    });
    if (!b) return { ok: false, why: '건설할 수 없습니다' };
    if (st.onGeyser) {
      const g = this.resourceAt(tx, ty);
      if (g) { g.buildingId = b.id; b.geyserId = g.id; }
    }
    this.rebuildOcc();
    this.recalcSupply();
    if (fac === 'terran') {
      this.setOrder(u, { type: 'construct', target: b.id });
    } else if (fac === 'zerg') {
      // 드론이 건물로 변태하며 자신을 소모한다
      u.dead = true;
      u.order = { type: 'idle' };
      b.progress = 0.08;
      b.hp = b.hpMax * 0.14;
      this.addEffect({ type: 'morph', x: b.x, y: b.y, t: 1.0, r: st.radius });
      this.sfx('morph');
    } else {
      this.addEffect({ type: 'warp', x: b.x, y: b.y, t: 0.8, r: st.radius });
    }
    this.sfx('build');
    return { ok: true, id: b.id };
  }

  placeWhy(type, owner, tx, ty) {
    const n = this.footprintTiles(type);
    const h = Math.floor(n / 2);
    for (let y = ty - h; y < ty - h + n; y++)
      for (let x = tx - h; x < tx - h + n; x++) {
        if (!terrainBuildable(this.map, x, y)) return '지형이 평평하지 않습니다';
        if (this.occ[y * this.map.w + x] !== 0 || this.resourceAt(x, y)) return '다른 구조물과 겹칩니다';
      }
    if (this.players[owner].faction === 'protoss' && !['pylon', 'nexus'].includes(type) && !this.isPowered(owner, tx, ty, type)) return '제노 파일런 동력망 밖입니다';
    if (this.players[owner].faction === 'zerg') {
      if (!this.techTierOk(owner, type)) return '부화장을 레어·하이브로 진화시켜야 합니다';
      if (BUILDINGS[type]?.creep && !this.creepAtTile(tx, ty)) return '점막 위에만 지을 수 있습니다 — 부화장이나 점막 군락 근처로 옮기세요';
    }
    return '이곳에는 지을 수 없습니다';
  }

  issueTrain(owner, buildingId, unitType) {
    const b = this.get(buildingId);
    if (!b) return { ok: false, why: '생산할 수 없습니다' };
    if (this.players[owner].faction === 'zerg') return this.issueMorph(owner, buildingId, unitType);
    if (b.kind !== 'building' || b.owner !== owner || !b.complete || b.lifted) return { ok: false, why: '생산할 수 없습니다' };
    const st = BUILDINGS[b.type];
    if (!st.builds.includes(unitType)) return { ok: false, why: '이 건물에서 생산할 수 없습니다' };
    if (b.queue.length >= 5) return { ok: false, why: '생산 대기열이 가득 찼습니다' };
    const us = UNITS[unitType];
    if (!this.canAfford(owner, us.cost)) return { ok: false, why: this.players[owner].supplyUsed + us.cost.s > Math.min(MAX_SUPPLY, this.players[owner].supplyCap) ? '보급이 부족합니다' : '자원이 부족합니다' };
    this.pay(owner, us.cost);
    b.queue.push({ type: unitType, left: us.buildTime, total: us.buildTime });
    this.sfx('train');
    return { ok: true };
  }

  // ── 미믹 군체: 애벌레 변태 ────────────────────────────────────────────
  larvaNear(x, y, radius = 7 * TILE) {
    let best = null, bd = 1e9;
    for (const e of this.ents.values()) {
      if (e.dead || e.kind !== 'unit' || e.type !== 'larva' || e.reserved || e.morph) continue;
      const d = dist(x, y, e.x, e.y);
      if (d <= radius && d < bd) { bd = d; best = e; }
    }
    return best;
  }

  techTierOk(owner, type) {
    const st = BUILDINGS[type];
    if (!st || !st.requiresTier) return true;
    let tier = 1;
    for (const e of this.ents.values()) {
      if (e.owner !== owner || e.dead || e.kind !== 'building' || e.type !== 'hatchery') continue;
      tier = Math.max(tier, e.tier || 1);
    }
    return tier >= st.requiresTier;
  }

  techBlock(owner, unitType) {
    const us = UNITS[unitType];
    if (!us) return '알 수 없는 유닛';
    for (const r of us.requires || []) {
      const found = [...this.ents.values()].some((e) => e.owner === owner && !e.dead && e.kind === 'building' && e.type === r);
      if (!found) return `${BUILDINGS[r]?.name || r}이(가) 필요합니다`;
    }
    if (us.requiresTier) {
      let tier = 1;
      for (const e of this.ents.values()) if (e.owner === owner && !e.dead && e.kind === 'building' && e.type === 'hatchery') tier = Math.max(tier, e.tier || 1);
      if (tier < us.requiresTier) return '부화장을 진화시켜야 합니다';
    }
    return null;
  }

  issueMorph(owner, sourceId, unitType) {
    const src = this.get(sourceId);
    const us = UNITS[unitType];
    if (!src || src.owner !== owner || src.dead) return { ok: false, why: '변태할 수 없습니다' };
    if (!us || us.faction !== 'zerg' || unitType === 'larva') return { ok: false, why: '변태할 수 없는 유닛' };
    const fac = this.players[owner].faction;
    if (fac !== 'zerg') return { ok: false, why: '미믹 군체만 변태할 수 있습니다' };
    let larva = null;
    if (src.kind === 'unit' && src.type === 'larva') {
      if (src.reserved || src.morph) return { ok: false, why: '이미 변태 중인 애벌레입니다' };
      larva = src;
    } else {
      if (src.kind !== 'building' || !src.complete || src.lifted) return { ok: false, why: '변태할 수 없습니다' };
      const bs = BUILDINGS[src.type];
      if (!bs?.builds?.includes(unitType)) return { ok: false, why: '이 건물에서 변태할 수 없습니다' };
      if (src.queue.length >= 3) return { ok: false, why: '변태 대기열이 가득 찼습니다' };
      // 같은 건물 / 가장 가까운 애벌레
      larva = this.larvaNear(src.x, src.y, 8 * TILE);
      if (!larva) return { ok: false, why: '애벌레가 없습니다 — 부화장이 낳을 때까지 기다리세요' };
    }
    const block = this.techBlock(owner, unitType);
    if (block) return { ok: false, why: block };
    const count = us.spawnCount || 1;
    const p = this.players[owner];
    const supplyNeed = (us.cost.s || 0) * count;
    if (p.supplyUsed + supplyNeed > Math.min(MAX_SUPPLY, p.supplyCap)) return { ok: false, why: '보급이 부족합니다' };
    if (!this.canAfford(owner, us.cost)) return { ok: false, why: '자원이 부족합니다' };
    this.pay(owner, us.cost);
    larva.reserved = true;
    if (src.kind === 'unit') {
      src.morph = { type: unitType, left: us.buildTime, total: us.buildTime };
      src.order = { type: 'idle' };
      src.path = null;
    } else {
      src.queue.push({ type: unitType, left: us.buildTime, total: us.buildTime, morph: true, larvaId: larva.id });
    }
    this.sfx('train');
    return { ok: true };
  }

  morphLarva(u) {
    const m = u.morph;
    if (!m) return;
    const us = UNITS[m.type];
    if (!us) { u.morph = null; return; }
    const count = us.spawnCount || 1;
    const p = this.players[u.owner];
    if (p.supplyUsed + (us.cost.s || 0) * count > Math.min(MAX_SUPPLY, p.supplyCap)) { u.morph.left = 0.6; return; }
    const spots = formationPoints(u.x, u.y, count, 18);
    for (let i = 0; i < count; i++) {
      const s = this.spawnUnit(m.type, u.owner, spots[i].x, spots[i].y);
      if (s) {
        s.born = this.time;
        if (s.type === 'lurker') s.burrowed = false;
      }
    }
    this.addEffect({ type: 'morph', x: u.x, y: u.y, t: 0.7, r: 22 });
    u.dead = true;
    this.recalcSupply();
    this.sfx('ready');
  }

  spawnLarva(hatchery) {
    const sp = this.spawnPoint(hatchery, 'larva');
    const u = this.spawnUnit('larva', hatchery.owner, sp.x, sp.y);
    if (u) {
      u.order = { type: 'idle' };
      u.facing = Math.random() * TAU;
      this.addEffect({ type: 'spawn', x: sp.x, y: sp.y, t: 0.5, owner: hatchery.owner });
    }
    return u;
  }

  issueEvolve(owner, buildingId) {
    const b = this.get(buildingId);
    if (!b || b.owner !== owner || b.kind !== 'building' || b.type !== 'hatchery' || !b.complete) return { ok: false, why: '진화할 수 없습니다' };
    const tier = b.tier || 1;
    if (tier >= 3) return { ok: false, why: '이미 하이브입니다' };
    if (tier === 1) {
      const ok = [...this.ents.values()].some((e) => e.owner === owner && !e.dead && e.kind === 'building' && e.type === 'spawningPool');
      if (!ok) return { ok: false, why: '산란 웅덩이가 필요합니다' };
    } else {
      const ok = [...this.ents.values()].some((e) => e.owner === owner && !e.dead && e.kind === 'building' && e.type === 'spire');
      if (!ok) return { ok: false, why: '첨탑이 필요합니다' };
    }
    const cost = tier === 1 ? { m: 150, g: 100 } : { m: 200, g: 150 };
    if (!this.canAfford(owner, cost)) return { ok: false, why: '자원이 부족합니다' };
    this.pay(owner, cost);
    b.tier = tier + 1;
    b.evolvedT = 1.6;
    this.addEffect({ type: 'evolve', x: b.x, y: b.y, t: 1.2, r: b.radius });
    this.events.push({ t: this.time, type: 'evolve', owner, btype: 'hatchery', tier: b.tier });
    this.updateCreep(true);
    this.sfx('ready');
    return { ok: true, tier: b.tier };
  }

  issueMorphColony(owner, buildingId, into) {
    const b = this.get(buildingId);
    if (!b || b.owner !== owner || b.kind !== 'building' || b.type !== 'creepColony' || !b.complete) return { ok: false, why: '진화할 수 없습니다' };
    if (!['sunkenColony', 'sporeColony'].includes(into)) return { ok: false, why: '알 수 없는 진화' };
    const cost = BUILDINGS[into].cost;
    if (!this.canAfford(owner, cost)) return { ok: false, why: '자원이 부족합니다' };
    this.pay(owner, cost);
    const tx = b.tx, ty = b.ty;
    b.dead = true;
    this.ents.delete(b.id);
    this.rebuildOcc();
    const nb = this.placeBuilding(into, owner, tx, ty, { complete: true });
    if (nb) {
      nb.hp = nb.hpMax; nb.complete = true; nb.progress = 1;
      this.addEffect({ type: 'morph', x: nb.x, y: nb.y, t: 0.9, r: nb.radius });
    }
    this.rebuildOcc();
    this.recalcSupply();
    this.updateCreep(true);
    this.sfx('ready');
    return { ok: true };
  }

  // ── 점막 ─────────────────────────────────────────────────────────────
  updateCreep(force) {
    const m = this.map, W = m.w, H = m.h;
    const next = new Uint8Array(W * H);
    const sources = [];
    for (const e of this.ents.values()) {
      if (e.dead || e.kind !== 'building' || !e.complete && (e.progress || 0) < 0.35) continue;
      const bs = BUILDINGS[e.type];
      const r = bs?.creepRadius;
      if (!r) continue;
      const grow = e.complete ? 1 : 0.6;
      sources.push({ x: e.x, y: e.y, r: r * grow, seed: e.id * 7.13 });
    }
    for (const s of sources) {
      const r = s.r * TILE;
      const tr = Math.ceil(r / TILE);
      const cx = Math.floor(s.x / TILE), cy = Math.floor(s.y / TILE);
      for (let y = Math.max(0, cy - tr); y <= Math.min(H - 1, cy + tr); y++) {
        for (let x = Math.max(0, cx - tr); x <= Math.min(W - 1, cx + tr); x++) {
          const d = Math.hypot((x - cx) * TILE + TILE / 2, (y - cy) * TILE + TILE / 2);
          if (d > r) continue;
          // 가장자리를 들쭉날쭉하게
          const n = (Math.sin(x * 12.9898 + y * 78.233 + s.seed) * 43758.5453) % 1;
          const edge = Math.abs(n) * 0.22 * r;
          if (d > r - edge && Math.abs(n) > 0.55) continue;
          next[y * W + x] = 1;
        }
      }
    }
    let changed = false;
    for (let i = 0; i < next.length; i++) if (next[i] !== this.creep[i]) { changed = true; break; }
    if (changed || force) {
      this.creep = next;
      this.creepVersion++;
    }
  }

  creepAt(x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    return this.creepAtTile(tx, ty);
  }

  creepAtTile(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return false;
    return this.creep[ty * this.map.w + tx] === 1;
  }

  issueCancel(owner, buildingId, index = 0) {
    const b = this.get(buildingId);
    if (!b || b.owner !== owner || !b.queue.length) return;
    const q = b.queue.splice(index, 1)[0];
    if (!q) return;
    const us = UNITS[q.type];
    this.players[owner].minerals += us.cost.m;
    this.players[owner].gas += us.cost.g || 0;
    this.sfx('cancel');
  }

  issueRally(owner, ids, x, y, targetId) {
    for (const b of this.filterIds(owner, ids, 'building')) {
      b.rally = { x, y, target: targetId || 0 };
    }
  }

  issueStop(owner, ids) {
    for (const u of this.filterIds(owner, ids, 'unit')) {
      u.path = null; u.target = 0; u.order = { type: 'idle' };
    }
  }

  issueHold(owner, ids) {
    for (const u of this.filterIds(owner, ids, 'unit')) {
      u.path = null; u.order = { type: 'hold' }; u.holdPos = { x: u.x, y: u.y };
    }
  }

  issueLift(owner, buildingId) {
    const b = this.get(buildingId);
    if (!b || b.kind !== 'building' || b.owner !== owner || !b.complete) return { ok: false };
    if (!BUILDINGS[b.type]?.liftable) return { ok: false, why: '이 건물은 띄울 수 없습니다' };
    if (b.queue.length) return { ok: false, why: '생산 중에는 띄울 수 없습니다' };
    b.lifted = !b.lifted;
    if (b.lifted) { b.alt = 60; this.rebuildOcc(); this.recalcSupply(); }
    else { b.alt = 0; this.rebuildOcc(); this.recalcSupply(); }
    this.sfx('lift');
    return { ok: true };
  }

  issueLand(owner, buildingId, tx, ty) {
    const b = this.get(buildingId);
    if (!b || b.owner !== owner || !b.lifted) return { ok: false };
    const c = tileCenter(tx, ty);
    b.landAt = { tx, ty };
    b.order = { type: 'fly', x: c.x, y: c.y };
    return { ok: true };
  }

  issueAbility(owner, ids, ability, x, y) {
    const list = this.filterIds(owner, ids, 'unit');
    let used = 0;
    for (const u of list) {
      if (UNITS[u.type]?.ability !== ability) continue;
      if (ability === 'stim') {
        if (u.hp <= 12 || u.stimT > 0) continue;
        u.hp -= 10; u.stimT = 10; this.addEffect({ type: 'stim', x: u.x, y: u.y, t: 0.5, id: u.id });
        used++;
      } else if (ability === 'siege') {
        if (u.transformT > 0) continue;
        u.transformT = 1.6; u.siegeTarget = !u.sieged; used++;
      } else if (ability === 'cloak') {
        u.cloakOn = !u.cloakOn; used++;
      } else if (ability === 'mine') {
        if (u.mineCd > 0 || this.players[owner].minerals < 25) continue;
        this.players[owner].minerals -= 25;
        const m = this.addEntity({
          kind: 'mine', type: 'mine', owner, x: u.x, y: u.y, hp: 1, hpMax: 1,
          radius: 7, armed: 1.2, sight: 0, cloak: 'always',
        });
        m.mineCd = 0; u.mineCd = 6; used++;
        this.addEffect({ type: 'mine', x: u.x, y: u.y, t: 0.6 });
      } else if (ability === 'storm') {
        if (u.energy < 75) continue;
        u.energy -= 75;
        this.storms.push({ x, y, t: 4, radius: 92, owner });
        this.addEffect({ type: 'stormStart', x, y, t: 0.5 });
        used++;
      } else if (ability === 'burrow') {
        if (u.burrowed) {
          u.burrowed = false;
          this.addEffect({ type: 'burrow', x: u.x, y: u.y, t: 0.6, up: true });
        } else {
          u.burrowed = true;
          u.path = null; u.target = 0; u.order = { type: 'idle' };
          this.addEffect({ type: 'burrow', x: u.x, y: u.y, t: 0.8 });
        }
        used++;
      }
    }
    if (used) this.sfx(ability === 'storm' ? 'storm' : 'ack');
    return used;
  }

  issueSmart(owner, ids, target, x, y) {
    const units = this.filterIds(owner, ids, 'unit');
    if (!units.length) {
      // 건물만 선택: 랠리 지정
      this.issueRally(owner, ids, x, y, target?.id);
      return;
    }
    if (target) {
      if (target.kind === 'resource') {
        if (this.issueGather(owner, ids, target.id)) return;
      }
      if (target.owner !== undefined && target.owner >= 0 && target.owner !== owner) {
        this.issueAttack(owner, ids, target.id);
        return;
      }
      if (target.owner === owner && target.kind === 'building' && target.hp < target.hpMax) {
        const w = units.find((u) => u.type === 'scv');
        if (w) { this.setOrder(w, { type: 'repair', target: target.id }); this.sfx('ack'); return; }
      }
      if (target.owner === owner && target.kind === 'building' && units.every((u) => isWorkerType(u.type))) {
        this.issueGather(owner, ids, this.nearestResource(target.x, target.y, 'mineral')?.id);
        return;
      }
    }
    this.issueMove(owner, ids, x, y);
  }

  filterIds(owner, ids, kind) {
    const out = [];
    for (const id of ids || []) {
      const e = this.ents.get(id);
      if (!e || e.dead || e.owner !== owner) continue;
      if (kind && e.kind !== kind) continue;
      out.push(e);
    }
    return out;
  }

  nearestResource(x, y, kind) {
    let best = null, bd = 1e9;
    for (const e of this.ents.values()) {
      if (e.kind !== 'resource' || e.dead || e.amount <= 0) continue;
      if (kind && e.rtype !== kind) continue;
      if (e.rtype === 'geyser' && !e.buildingId) continue;
      const d = dist2(x, y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ── 주문 설정 · 경로 ──────────────────────────────────────────────────
  setOrder(u, order) {
    u.order = order;
    u.target = order.target || 0;
    u.path = null; u.pathI = 0;
    u.repath = 0;
    if (order.x !== undefined) u.dest = { x: order.x, y: order.y };
  }

  findPath(sx, sy, gx, gy, air) {
    const m = this.map, W = m.w, H = m.h;
    const s = { x: clamp(Math.floor(sx / TILE), 0, W - 1), y: clamp(Math.floor(sy / TILE), 0, H - 1) };
    let g = { x: clamp(Math.floor(gx / TILE), 0, W - 1), y: clamp(Math.floor(gy / TILE), 0, H - 1) };
    const walk = (tx, ty, fromH) => {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
      const h = heightAtTile(m, tx, ty);
      if (h > 2) return false;
      if (air) return true;
      if (fromH !== undefined && Math.abs(h - fromH) > 1) return false;
      if (this.occ[ty * W + tx] !== 0) return false;
      return true;
    };
    if (!walk(g.x, g.y)) {
      let found = null, bd = 1e9;
      for (let r = 1; r <= 6 && !found; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const tx = g.x + dx, ty = g.y + dy;
          if (walk(tx, ty)) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; found = { x: tx, y: ty }; } }
        }
      }
      if (!found) return null;
      g = found;
    }
    if (!walk(s.x, s.y)) {
      let found = null, bd = 1e9;
      for (let r = 1; r <= 6 && !found; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const tx = s.x + dx, ty = s.y + dy;
          if (walk(tx, ty)) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; found = { x: tx, y: ty }; } }
        }
      }
      if (!found) return null;
      s.x = found.x; s.y = found.y;
    }
    if (s.x === g.x && s.y === g.y) return [{ x: gx, y: gy }];
    const key = (x, y) => y * W + x;
    const gScore = new Float32Array(W * H).fill(1e9);
    const came = new Int32Array(W * H).fill(-1);
    const closed = new Uint8Array(W * H);
    const sk = key(s.x, s.y), gk = key(g.x, g.y);
    gScore[sk] = 0;
    const heap = new PathHeap();
    heap.push({ k: sk, x: s.x, y: s.y, f: 0 });
    let iter = 0;
    while (heap.n) {
      const cur = heap.pop();
      if (closed[cur.k]) continue;
      closed[cur.k] = 1;
      if (cur.k === gk) {
        const pts = [];
        let k = gk, guard = 0;
        while (k !== -1 && guard++ < 20000) {
          pts.push({ x: (k % W) * TILE + TILE / 2, y: Math.floor(k / W) * TILE + TILE / 2 });
          k = came[k];
        }
        pts.reverse();
        pts[pts.length - 1] = { x: gx, y: gy };
        return pts.length > 2 ? smoothPath(this, pts, air) : pts;
      }
      if (++iter > 3200) break;
      const cx = cur.x, cy = cur.y;
      const ch = heightAtTile(m, cx, cy);
      const cg = gScore[cur.k];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (!walk(nx, ny, ch)) continue;
        if (dx && dy) {
          if (!walk(cx + dx, cy, ch) || !walk(cx, cy + dy, ch)) continue;
        }
        const nk = key(nx, ny);
        if (closed[nk]) continue;
        const ng = cg + (dx && dy ? 1.414 : 1);
        if (ng < gScore[nk]) {
          gScore[nk] = ng;
          came[nk] = cur.k;
          const adx = Math.abs(nx - g.x), ady = Math.abs(ny - g.y);
          const hh = (adx + ady) * 0.95 + (adx < ady ? 0.41 * adx : 0.41 * ady);
          heap.push({ k: nk, x: nx, y: ny, f: ng + hh });
        }
      }
    }
    return null;
  }

  canWalkLine(x0, y0, x1, y1, air) {
    const d = dist(x0, y0, x1, y1);
    const steps = Math.max(1, Math.ceil(d / 4));
    let ph = heightAt(this.map, x0, y0);
    const R = 5;
    const okAt = (x, y) =>
      this.isWalk(x, y) && this.isWalk(x + R, y) && this.isWalk(x - R, y) && this.isWalk(x, y + R) && this.isWalk(x, y - R);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      if (!air && !okAt(x, y)) return false;
      const h = heightAt(this.map, x, y);
      if (!air && Math.abs(h - ph) > 1) return false;
      ph = h;
    }
    return true;
  }

  isWalk(x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return false;
    if (heightAtTile(this.map, tx, ty) > 2) return false;
    return this.occ[ty * this.map.w + tx] === 0;
  }

  // ── 업데이트 ──────────────────────────────────────────────────────────
  update(dt) {
    if (this.winner !== null) { this.overFor += dt; }
    this.time += dt;
    this.tick++;
    this.pathBudget = 30;
    this.buildHash();
    for (const e of this.ents.values()) {
      if (e.dead) continue;
      if (e.kind === 'unit') this.updateUnit(e, dt);
      else if (e.kind === 'building') this.updateBuilding(e, dt);
      else if (e.kind === 'mine') this.updateMine(e, dt);
    }
    this.updateProjectiles(dt);
    this.updateStorms(dt);
    this.updateEffects(dt);
    this.resolveCollisions();
    // 정리
    let removed = false;
    for (const e of [...this.ents.values()]) {
      if (e.dead) { this.ents.delete(e.id); removed = true; }
    }
    if (removed) { this.rebuildOcc(); this.recalcSupply(); }
    this.visT += dt;
    if (this.visT >= 0.25 || this.visDirty[0] || this.visDirty[1]) {
      this.visT = 0;
      this.updateVision(0);
      this.updateVision(1);
      this.visDirty[0] = this.visDirty[1] = false;
    }
    this.creepT += dt;
    if (this.creepT >= 1) { this.creepT = 0; this.updateCreep(); }
    this.checkVictory();
  }

  checkVictory() {
    if (this.missionMode) return;
    if (this.winner !== null) return;
    for (const p of this.players) {
      if (p.defeated) continue;
      let has = false;
      for (const e of this.ents.values()) {
        if (e.owner === p.id && e.kind === 'building' && !e.dead) { has = true; break; }
      }
      if (!has) {
        p.defeated = true;
        this.winner = 1 - p.id;
        this.loser = p.id;
        this.events.push({ t: this.time, type: 'defeat', owner: p.id });
        this.overFor = 0;
        return;
      }
    }
  }

  buildHash() {
    this.hash.clear();
    const cs = 56;
    for (const e of this.ents.values()) {
      if (e.kind !== 'unit' || e.dead || e.air) continue;
      const cx = Math.floor(e.x / cs), cy = Math.floor(e.y / cs);
      const k = cy * 4096 + cx;
      let a = this.hash.get(k);
      if (!a) this.hash.set(k, (a = []));
      a.push(e);
    }
  }

  nearbyUnits(x, y, r) {
    const cs = 56, out = [];
    const x0 = Math.floor((x - r) / cs), x1 = Math.floor((x + r) / cs);
    const y0 = Math.floor((y - r) / cs), y1 = Math.floor((y + r) / cs);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const arr = this.hash.get(cy * 4096 + cx);
      if (arr) for (const e of arr) out.push(e);
    }
    return out;
  }

  // ── 유닛 ──────────────────────────────────────────────────────────────
  updateUnit(u, dt) {
    if (u.born === undefined) u.born = this.time;
    u.cd = Math.max(0, u.cd - dt);
    u.mineCd = Math.max(0, u.mineCd - dt);
    u.repath -= dt;
    if (u.shield < u.shieldMax && this.time - u.lastHurt > 4) u.shield = Math.min(u.shieldMax, u.shield + 3.2 * dt);
    if (u.energy < u.energyMax) u.energy = Math.min(u.energyMax, u.energy + 0.9 * dt);
    if (this.players[u.owner]?.faction === 'zerg' && u.hp < u.hpMax && this.time - u.lastHurt > 2.5) {
      u.hp = Math.min(u.hpMax, u.hp + (u.type === 'ultralisk' ? 3 : 1.6) * dt);
    }
    if (u.stimT > 0) { u.stimT -= dt; if (u.stimT <= 0) u.stimT = 0; }
    if (u.cloakOn) {
      u.energy -= 0.9 * dt;
      if (u.energy <= 0) { u.energy = 0; u.cloakOn = false; }
    }
    if (u.transformT > 0) {
      u.transformT -= dt;
      if (u.transformT <= 0) {
        u.sieged = u.siegeTarget;
        u.transformT = 0;
        this.addEffect({ type: 'siege', x: u.x, y: u.y, t: 0.5 });
        if (!u.sieged && u.pendingMove) { const pm = u.pendingMove; u.pendingMove = null; this.issueMove(u.owner, [u.id], pm.x, pm.y, pm.attackMove); }
      }
      return;
    }
    // 캐리어 드론 사출
    if (u.type === 'carrier') this.updateCarrier(u, dt);
    if (u.type === 'interceptor') {
      u.life -= dt;
      if (u.life <= 0) { u.dead = true; return; }
      const home = this.get(u.homeId);
      if (!home || home.dead) { u.dead = true; return; }
      const t = this.acquireTarget(u, 240);
      if (t) this.engage(u, t, dt);
      else {
        u.bob += dt * 1.6;
        const ox = home.x + Math.cos(u.bob) * 34, oy = home.y + Math.sin(u.bob) * 34;
        u.x += (ox - u.x) * Math.min(1, dt * 6);
        u.y += (oy - u.y) * Math.min(1, dt * 6);
        u.facing = Math.atan2(oy - u.y, ox - u.x);
      }
      return;
    }
    // 애벌레: 변태 카운트다운
    if (u.type === 'larva') {
      if (u.morph) {
        u.morph.left -= dt;
        if (u.morph.left <= 0) this.morphLarva(u);
      }
      return;
    }
    // 잠복한 러커: 이동 불가, 직선 가시 공격만
    if (u.burrowed) {
      u.path = null;
      if (u.order && !['idle', 'hold', 'attack'].includes(u.order.type)) u.order = { type: 'idle' };
      const bst = UNITS[u.type];
      if (bst?.weapon && u.cd <= 0) {
        const t = this.acquireTarget(u, bst.weapon.range + 24);
        if (t) { u.facing = angleTo(u.x, u.y, t.x, t.y); this.fire(u, t, bst.weapon); }
      }
      if (u.hp <= 0) this.killUnit(u);
      return;
    }
    // 메딕 자동 치유
    if (u.type === 'medic') this.updateMedic(u, dt);

    const o = u.order || { type: 'idle' };
    switch (o.type) {
      case 'move': this.followPath(u, dt, true); break;
      case 'attackmove': this.doAttackMove(u, dt); break;
      case 'attack': this.doAttack(u, dt); break;
      case 'gather': this.doGather(u, dt); break;
      case 'construct': this.doConstruct(u, dt); break;
      case 'repair': this.doRepair(u, dt); break;
      case 'hold': this.doAutoAcquire(u, dt); break;
      case 'idle': this.doAutoAcquire(u, dt); break;
      default: break;
    }
    if (u.hp <= 0) this.killUnit(u);
  }

  followPath(u, dt, stopAtEnd = true) {
    if (!u.path || u.pathI >= u.path.length) {
      if (u.dest && dist(u.x, u.y, u.dest.x, u.dest.y) > 14 && u.repath <= 0) this.repathTo(u, u.dest.x, u.dest.y);
      else { if (stopAtEnd) { u.order = { type: 'idle' }; u.path = null; } return; }
    }
    if (!u.path) return;
    const wp = u.path[u.pathI];
    const d = dist(u.x, u.y, wp.x, wp.y);
    if (d < 10) { u.pathI++; if (u.pathI >= u.path.length) { u.path = null; if (stopAtEnd && (!u.dest || dist(u.x, u.y, u.dest.x, u.dest.y) < 20)) u.order = { type: 'idle' }; } return; }
    const sp = this.unitSpeed(u);
    const step = Math.min(d, sp * dt);
    const nx = u.x + ((wp.x - u.x) / d) * step;
    const ny = u.y + ((wp.y - u.y) / d) * step;
    const inWall = !u.air && !this.isWalk(u.x, u.y);
    if (!u.air && !this.isWalk(nx, ny) && !inWall) {
      if (u.repath <= 0) this.repathTo(u, wp.x, wp.y);
      u.repath = 0.6;
      return;
    }
    u.x = clamp(nx, 8, this.map.w * TILE - 8);
    u.y = clamp(ny, 8, this.map.h * TILE - 8);
    u.facing = angleTo(u.x, u.y, wp.x, wp.y);
  }

  unitSpeed(u) {
    let s = u.speed * (u.stimT > 0 ? 1.5 : 1);
    if (!u.air && this.players[u.owner]?.faction === 'zerg' && this.creepAt(u.x, u.y)) s *= 1.3;
    return s;
  }

  repathTo(u, x, y) {
    if (this.pathBudget <= 0) { u.repath = 0.25 + Math.random() * 0.5; return; }
    if (u.air || this.canWalkLine(u.x, u.y, x, y, u.air)) {
      u.path = [{ x, y }]; u.pathI = 0; u.repath = 3; u.dest = { x, y };
      return;
    }
    this.pathBudget--;
    const p = this.findPath(u.x, u.y, x, y, u.air);
    if (p && p.length) { u.path = p; u.pathI = 0; u.repath = 3; u.dest = { x, y }; }
    else u.repath = 1.0;
  }

  doAttackMove(u, dt) {
    const t = this.acquireTarget(u, u.sight * 0.92);
    if (t) { this.engage(u, t, dt); return; }
    if (!u.path) {
      if (u.dest && dist(u.x, u.y, u.dest.x, u.dest.y) > 18) {
        if (u.repath <= 0) this.repathTo(u, u.dest.x, u.dest.y);
        if (!u.path) return;
      } else { u.order = { type: 'idle' }; return; }
    }
    this.followPath(u, dt);
    if (u.order.type === 'idle' && u.dest) { u.order = { type: 'attackmove', x: u.dest.x, y: u.dest.y }; }
  }

  doAttack(u, dt) {
    const t = this.get(u.target);
    if (!t || t.dead || t.owner === u.owner) {
      // 대상이 사라지면 주변 적 탐색
      const nt = this.acquireTarget(u, u.sight * 0.9);
      if (nt) { u.target = nt.id; } else { u.order = { type: 'idle' }; u.path = null; return; }
    }
    this.engage(u, this.get(u.target), dt);
  }

  engage(u, t, dt) {
    if (!t || t.dead) return;
    const st = UNITS[u.type];
    const wep = this.weaponOf(u, t);
    if (!wep) { u.order = { type: 'idle' }; return; }
    const reach = wep.range + t.radius + u.radius * 0.5;
    const d = dist(u.x, u.y, t.x, t.y);
    if (d > reach) {
      if (u.sieged || u.burrowed) { u.order = { type: 'idle' }; return; }
      if (!u.path || (u.pathDest && dist(u.pathDest.x, u.pathDest.y, t.x, t.y) > 40) || u.repath <= 0) {
        u.pathDest = { x: t.x, y: t.y };
        this.repathTo(u, t.x, t.y);
      }
      this.followPath(u, dt);
      return;
    }
    u.path = null;
    u.facing = angleTo(u.x, u.y, t.x, t.y);
    if (u.cd <= 0) this.fire(u, t, wep);
  }

  weaponOf(u, t) {
    if (u.type === 'interceptor') return INTERCEPTOR.weapon;
    const st = UNITS[u.type];
    if (!st || !st.weapon) return null;
    if (u.type === 'lurker' && !u.burrowed) return null;
    if (u.sieged && st.ability === 'siege') return { ...st.weapon, dmg: 70, range: 344, cd: 2.6, type: 'explosive', projectile: 'shell', splash: 52, minRange: 56 };
    if (t.air) return st.airWeapon || ((st.weapon.targets || 'ground') === 'both' ? st.weapon : null);
    return st.weapon.dmg > 0 ? st.weapon : null;
  }

  fire(u, t, wep) {
    const baseCd = wep.cd * (u.stimT > 0 ? 0.6 : 1);
    u.cd = baseCd;
    // 러커 직선 가시: 대상 방향으로 뻗은 선 위의 지상 적 모두 피해
    if (wep.line) {
      const a = angleTo(u.x, u.y, t.x, t.y);
      const ex = u.x + Math.cos(a) * wep.range;
      const ey = u.y + Math.sin(a) * wep.range;
      this.addEffect({ type: 'spike', x: u.x, y: u.y, x2: ex, y2: ey, t: 0.45, owner: u.owner });
      for (const e of this.ents.values()) {
        if (e.dead || e.owner === u.owner || e.owner < 0 || e.air) continue;
        if (e.kind !== 'unit' && e.kind !== 'building') continue;
        if (segDist(e.x, e.y, u.x, u.y, ex, ey) <= wep.line + e.radius) this.damage(e, wep.dmg, wep.type, u);
      }
      this.sfx('spike');
      return;
    }
    // 고지대 명중률: 낮은 곳에서 높은 곳을 쏘면 50% 빗나감
    if (!t.air && heightAt(this.map, u.x, u.y) < heightAt(this.map, t.x, t.y) && wep.range > 40) {
      if (Math.random() < 0.5) {
        this.addEffect({ type: 'miss', x: t.x + rand(-10, 10), y: t.y - 10, t: 0.6 });
        this.projectile(u, t, wep, true);
        return;
      }
    }
    this.projectile(u, t, wep, false);
    this.sfx(wep.projectile === 'shell' ? 'cannon' : wep.projectile === 'laser' ? 'laser' : wep.projectile === 'flame' ? 'flame' : wep.projectile === 'missile' ? 'missile' : wep.projectile === 'spine' ? 'spine' : 'shot', u);
  }

  projectile(u, t, wep, miss) {
    const kind = wep.projectile;
    if (kind === 'melee' || kind === 'bullet' && wep.range < 40) {
      this.hit(u, t, wep, miss);
      this.addEffect({ type: 'melee', x: (u.x + t.x) / 2, y: (u.y + t.y) / 2, t: 0.18, a: angleTo(u.x, u.y, t.x, t.y) });
      return;
    }
    if (kind === 'laser' || kind === 'arc') {
      const aa = angleTo(u.x, u.y, t.x, t.y);
      this.addEffect({ type: 'muzzle', x: u.x + Math.cos(aa) * (u.radius + 4), y: u.y + Math.sin(aa) * (u.radius + 4), a: aa, t: 0.12, life: 0.12 });
      this.addEffect({ type: kind === 'laser' ? 'laser' : 'arc', x: u.x, y: u.y, x2: t.x, y2: t.y, t: 0.14, owner: u.owner });
      if (!miss) this.hit(u, t, wep, false);
      return;
    }
    const speed = kind === 'missile' ? 520 : kind === 'shell' ? 600 : kind === 'flame' ? 420 : 900;
    // 머즐 플래시 (총구 섬광)
    {
      const a = angleTo(u.x, u.y, t.x, t.y);
      this.addEffect({ type: 'muzzle', x: u.x + Math.cos(a) * (u.radius + 5), y: u.y + Math.sin(a) * (u.radius + 5), a, t: 0.12, life: 0.12, big: kind === 'shell' });
    }
    this.projectiles.push({
      x: u.x, y: u.y, tx: t.x, ty: t.y, targetId: t.id, owner: u.owner, sourceId: u.id,
      speed, kind, wep, miss, life: 2.5,
      splash: wep.splash || 0, type: wep.type, dmg: wep.dmg,
    });
  }

  hit(source, target, wep, miss) {
    if (miss) { this.addEffect({ type: 'miss', x: target.x + rand(-8, 8), y: target.y - 8, t: 0.6 }); return; }
    const dmg = wep.dmg;
    if (wep.splash) {
      for (const e of this.ents.values()) {
        if (e.dead || e.owner === source.owner || e.owner < 0) continue;
        if (e.kind !== 'unit' && e.kind !== 'building') continue;
        if (e.air !== target.air) continue;
        const d = dist(e.x, e.y, target.x, target.y);
        if (d <= target.radius + wep.splash) {
          const fall = d <= 12 ? 1 : 0.65;
          this.damage(e, dmg * fall, wep.type, source);
        }
      }
    } else {
      this.damage(target, dmg, wep.type, source);
    }
    // 뮤탈 윙: 주변 적에게 연쇄 튕김
    if (wep.bounce && !miss) {
      let prev = target;
      const hit = new Set([target.id]);
      for (let i = 0; i < wep.bounce; i++) {
        let next = null, bd = 1e9;
        for (const e of this.ents.values()) {
          if (e.dead || e.id === prev.id || hit.has(e.id) || e.owner === source.owner || e.owner < 0) continue;
          if (e.kind !== 'unit' && e.kind !== 'building') continue;
          const d = dist(e.x, e.y, prev.x, prev.y);
          if (d <= 132 + e.radius && d < bd) { bd = d; next = e; }
        }
        if (!next) break;
        hit.add(next.id);
        this.addEffect({ type: 'glave', x: prev.x, y: prev.y, x2: next.x, y2: next.y, t: 0.3, owner: source.owner });
        this.damage(next, dmg * Math.pow(0.33, i + 1), wep.type, source);
        prev = next;
      }
    }
    if (target.kind === 'unit' && target.hp > 0) {
      if (target.order?.type === 'idle' && target.owner >= 0 && target.owner !== source.owner) {
        const st = UNITS[target.type];
        const d = dist(target.x, target.y, source.x ?? target.x, source.y ?? target.y);
        if (st && st.weapon?.dmg > 0 && d < st.sight) this.setOrder(target, { type: 'attack', target: source.id });
      }
    }
  }

  damage(t, dmg, type, source, ignoreArmor = false) {
    if (t.dead || t.owner < 0) return;
    const mult = DAMAGE_TABLE[type]?.[t.size] ?? 1;
    let d = dmg * mult;
    if (!ignoreArmor) d = Math.max(0.5, d - (t.armor || 0));
    t.lastHurt = this.time;
    if (t.shield > 0) {
      const s = Math.min(t.shield, d);
      t.shield -= s; d -= s;
      if (t.shield <= 0) this.addEffect({ type: 'shieldBreak', x: t.x, y: t.y, t: 0.4 });
    }
    if (d > 0) t.hp -= d;
    if (t.hp <= 0) {
      if (t.kind === 'unit') this.killUnit(t, source);
      else if (t.kind === 'building') this.killBuilding(t, source);
    } else {
      this.addEffect({ type: 'hit', x: t.x + rand(-6, 6), y: t.y + rand(-6, 6), t: 0.25, owner: t.owner });
    }
    if (t.owner >= 0 && t.owner !== source?.owner && this.time - this.alerts[t.owner] > 12) {
      this.alerts[t.owner] = this.time;
      this.events.push({ t: this.time, type: 'alert', owner: t.owner });
    }
  }

  killUnit(u, source) {
    if (u.dead) return;
    u.dead = true;
    this.addEffect({ type: 'death', x: u.x, y: u.y, t: 0.7, big: u.size === 'large', owner: u.owner });
    this.addEffect({ type: 'scorch', x: u.x, y: u.y, t: 6 });
    if (source && source.owner !== undefined && source.owner >= 0) {
      this.players[source.owner].kills++;
      if (source.owner !== u.owner) source.kills = (source.kills || 0) + 1;
    }
    if (u.type === 'interceptor') {
      const home = this.get(u.homeId);
      if (home && home.drones > 0) home.drones--;
    }
    this.visDirty[0] = this.visDirty[1] = true;
  }

  killBuilding(b, source) {
    if (b.dead) return;
    b.dead = true;
    this.addEffect({ type: 'death', x: b.x, y: b.y, t: 1.2, big: true, owner: b.owner });
    this.addEffect({ type: 'scorch', x: b.x, y: b.y, t: 12, big: true });
    if (source && source.owner >= 0) this.players[source.owner].kills++;
    if (b.geyserId) {
      const g = this.get(b.geyserId);
      if (g) g.buildingId = 0;
    }
    this.rebuildOcc();
    this.recalcSupply();
    if (BUILDINGS[b.type]?.creepRadius) this.updateCreep(true);
    this.visDirty[0] = this.visDirty[1] = true;
    this.events.push({ t: this.time, type: 'buildingLost', owner: b.owner, btype: b.type });
  }

  // ── 건물 ──────────────────────────────────────────────────────────────
  updateBuilding(b, dt) {
    if (b.dead) return;
    if (b.hp <= 0) { this.killBuilding(b); return; }
    b.cd = Math.max(0, b.cd - dt);
    if (b.shield < b.shieldMax && this.time - (b.lastHurt || -99) > 4) b.shield = Math.min(b.shieldMax, b.shield + 3.2 * dt);
    if (this.players[b.owner]?.faction === 'zerg' && b.complete && b.hp < b.hpMax && this.time - (b.lastHurt || -99) > 3) {
      b.hp = Math.min(b.hpMax, b.hp + 2.4 * dt);
    }
    if (b.lifted) {
      b.alt = Math.min(60, (b.alt || 0) + dt * 90);
      const o = b.order;
      if (o && o.type === 'fly') {
        const d = dist(b.x, b.y, o.x, o.y);
        if (d > 6) {
          const step = Math.min(d, 52 * dt);
          b.x += ((o.x - b.x) / d) * step;
          b.y += ((o.y - b.y) / d) * step;
          b.facing = angleTo(b.x, b.y, o.x, o.y);
        } else {
          const la = b.landAt;
          if (la) {
            const c = tileCenter(la.tx, la.ty);
            b.x = c.x; b.y = c.y;
            b.tx = la.tx; b.ty = la.ty;
          }
          b.lifted = false; b.alt = 0; b.order = null;
          this.rebuildOcc(); this.recalcSupply();
          this.addEffect({ type: 'land', x: b.x, y: b.y, t: 0.8, r: b.radius });
          this.sfx('land');
        }
      }
      return;
    }
    if (!b.complete) {
      const fac = this.players[b.owner].faction;
      if (fac === 'terran') {
        const w = this.get(b.builderId);
        if (w && !w.dead && w.order?.type === 'construct' && w.order.target === b.id && dist(w.x, w.y, b.x, b.y) < b.radius + 44) {
          b.progress = Math.min(1, b.progress + dt / BUILDINGS[b.type].buildTime);
          b.hp = Math.max(b.hp, b.hpMax * (0.12 + 0.88 * b.progress));
          w.buildingNow = b.id;
        }
      } else {
        const rate = fac === 'zerg' ? 1 : (this.isPowered(b.owner, b.tx, b.ty, b.type) ? 1 : 0.35);
        b.progress = Math.min(1, b.progress + (dt / BUILDINGS[b.type].buildTime) * rate);
        b.hp = Math.max(b.hp, b.hpMax * (0.12 + 0.88 * b.progress));
      }
      if (b.progress >= 1) {
        b.complete = true;
        b.progress = 1;
        b.hp = b.hpMax;
        b.shield = b.shieldMax;
        b.powered = this.isPowered(b.owner, b.tx, b.ty, b.type);
        this.recalcSupply();
        this.addEffect({ type: 'ready', x: b.x, y: b.y, t: 0.9, r: b.radius, owner: b.owner });
        if (b.rally === null && BUILDINGS[b.type].builds.length) {
          const n = this.nearestResource(b.x, b.y, 'mineral');
          b.rally = n ? { x: n.x, y: n.y, target: n.id } : null;
        }
        if (b.type === 'hatchery') { this.spawnLarva(b); b.larvaT = 7; }
        if (BUILDINGS[b.type].creepRadius) this.updateCreep(true);
        this.visDirty[0] = this.visDirty[1] = true;
        this.events.push({ t: this.time, type: 'ready', owner: b.owner, btype: b.type });
        if (b.builderId) { const w = this.get(b.builderId); if (w && w.order?.type === 'construct') w.order = { type: 'idle' }; }
      }
      return;
    }
    // 가동 중
    if (this.players[b.owner].faction === 'protoss') b.powered = this.isPowered(b.owner, b.tx, b.ty, b.type) || ['pylon', 'nexus'].includes(b.type);
    const bs = BUILDINGS[b.type];
    if (b.type === 'hatchery') {
      b.larvaT = (b.larvaT ?? 8) - dt;
      if (b.larvaT <= 0) {
        let n = 0;
        for (const e of this.ents.values()) {
          if (!e.dead && e.kind === 'unit' && e.type === 'larva' && e.owner === b.owner && dist(e.x, e.y, b.x, b.y) < 7 * TILE) n++;
        }
        if (n < 3) { this.spawnLarva(b); b.larvaT = 8.5; }
        else b.larvaT = 2.5;
      }
      if (b.evolvedT > 0) b.evolvedT = Math.max(0, b.evolvedT - dt);
    }
    if (bs.weapon && bs.weapon.dmg > 0) {
      this.updateBuildingAttack(b, dt);
    }
    if (b.queue.length) {
      const q = b.queue[0];
      q.left -= dt;
      if (q.left <= 0) {
        const p = this.players[b.owner];
        const us = UNITS[q.type];
        const need = (us.cost.s || 0) * (us.spawnCount || 1);
        if (p.supplyUsed + need > Math.min(MAX_SUPPLY, p.supplyCap)) {
          q.left = 0; // 보급이 날 때까지 대기
        } else {
          let sx = null, sy = null;
          if (q.morph && q.larvaId) {
            const larva = this.get(q.larvaId);
            if (larva && !larva.dead) { sx = larva.x; sy = larva.y; larva.dead = true; }
          }
          if (sx === null) { const sp = this.spawnPoint(b, q.type); sx = sp.x; sy = sp.y; }
          const count = us.spawnCount || 1;
          const pts = formationPoints(sx, sy, count, 16);
          let made = 0;
          for (let i = 0; i < count; i++) {
            const u = this.spawnUnit(q.type, b.owner, pts[i].x, pts[i].y);
            if (!u) continue;
            made++;
            u.facing = b.facing;
            const rally = b.rally;
            if (rally) {
              if (rally.target && isWorkerType(q.type)) {
                const node = this.get(rally.target);
                if (node && node.kind === 'resource') this.setOrder(u, { type: 'gather', node: node.id });
                else this.setOrder(u, { type: 'move', x: rally.x, y: rally.y });
              } else {
                this.setOrder(u, { type: 'move', x: rally.x + rand(-16, 16), y: rally.y + rand(-16, 16) });
              }
            }
          }
          if (made) {
            this.recalcSupply();
            b.queue.shift();
            this.addEffect({ type: 'spawn', x: sx, y: sy, t: 0.5, owner: b.owner });
            this.events.push({ t: this.time, type: 'trained', owner: b.owner, unit: q.type });
          }
        }
      }
    }
    if (b.hp <= 0) this.killBuilding(b);
  }

  spawnPoint(b, type) {
    const r = b.radius + (UNITS[type]?.radius || 8) + 6;
    let ang = Math.atan2(this.map.h * TILE / 2 - b.y, this.map.w * TILE / 2 - b.x);
    for (let i = 0; i < 10; i++) {
      const a = ang + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.6;
      const x = b.x + Math.cos(a) * r, y = b.y + Math.sin(a) * r;
      if (this.isWalk(x, y)) return { x, y };
    }
    return { x: b.x + Math.cos(ang) * r, y: b.y + Math.sin(ang) * r };
  }

  updateBuildingAttack(b, dt) {
    const bs = BUILDINGS[b.type];
    if (b.cd > 0) return;
    const wep = bs.weapon;
    let best = null, bd = 1e9;
    for (const e of this.ents.values()) {
      if (e.dead || e.owner === b.owner || e.owner < 0 || e.kind !== 'unit') continue;
      if (e.air && wep.targets === 'ground') continue;
      if (!e.air && wep.targets === 'air') continue;
      if (!this.visibleTo(b.owner, e.x, e.y)) continue;
      if (e.cloak && !this.detectedBy(b.owner, e)) continue;
      const d = dist(b.x, b.y, e.x, e.y);
      if (d <= wep.range + e.radius) { if (d < bd) { bd = d; best = e; } }
    }
    for (const e of this.ents.values()) {
      if (e.dead || e.owner === b.owner || e.owner < 0 || e.kind !== 'building') continue;
      const d = dist(b.x, b.y, e.x, e.y);
      if (d <= wep.range + e.radius) { if (d < bd) { bd = d; best = e; } }
    }
    if (best) {
      b.cd = wep.cd;
      b.facing = angleTo(b.x, b.y, best.x, best.y);
      this.projectile({ x: b.x, y: b.y, owner: b.owner, id: b.id }, best, wep, false);
      this.sfx(wep.projectile === 'missile' ? 'missile' : 'laser', b);
    }
  }

  // ── 채집 · 건설 · 수리 ───────────────────────────────────────────────
  doGather(u, dt) {
    const o = u.order;
    if (u.carry > 0) {
      const drop = this.dropoffFor(u);
      if (!drop) { u.carry = 0; return; }
      const d = dist(u.x, u.y, drop.x, drop.y);
      if (d <= drop.radius + u.radius + 16) {
        const p = this.players[u.owner];
        if (u.carryKind === 'gas') p.gas += u.carry; else { p.minerals += u.carry; p.mined += u.carry; }
        u.carry = 0; u.dropKind = u.carryKind; u.carryKind = null;
        this.addEffect({ type: 'deposit', x: drop.x, y: drop.y, t: 0.35, kind: u.dropKind });
        const node = this.get(o.node);
        if (node && !node.dead) this.setOrder(u, { type: 'gather', node: node.id });
        else {
          const n = this.nearestResource(drop.x, drop.y, 'mineral');
          if (n) this.setOrder(u, { type: 'gather', node: n.id }); else u.order = { type: 'idle' };
        }
        return;
      }
      this.moveTo(u, drop.x, drop.y, dt);
      return;
    }
    let node = this.get(o.node);
    if (!node || node.dead || node.amount <= 0) {
      node = this.nearestResource(u.x, u.y, 'mineral');
      if (node) { o.node = node.id; u.path = null; }
      else { u.order = { type: 'idle' }; return; }
    }
    if (node.rtype === 'geyser' && !node.buildingId) {
      const n2 = this.nearestResource(u.x, u.y, 'mineral');
      if (n2) { o.node = n2.id; node = n2; } else { u.order = { type: 'idle' }; return; }
    }
    const d = dist(u.x, u.y, node.x, node.y);
    if (d <= node.radius + u.radius + 12) {
      u.path = null;
      u.facing = angleTo(u.x, u.y, node.x, node.y);
      u.mineT += dt;
      if (u.mineT >= (node.rtype === 'geyser' ? 1.1 : 0.8)) {
        u.mineT = 0;
        u.carry = node.rtype === 'geyser' ? 6 : 8;
        u.carryKind = node.rtype === 'geyser' ? 'gas' : 'mineral';
        node.amount -= u.carry;
        if (node.amount <= 0) {
          node.amount = 0; node.dead = true;
          this.rebuildOcc(); this.visDirty[0] = this.visDirty[1] = true;
        }
        this.addEffect({ type: 'mine', x: node.x, y: node.y, t: 0.4, kind: u.carryKind });
      }
      return;
    }
    this.moveTo(u, node.x, node.y, dt);
  }

  dropoffFor(u) {
    const want = u.carryKind === 'gas' ? 'gas' : 'main';
    let best = null, bd = 1e9;
    for (const e of this.ents.values()) {
      if (e.kind !== 'building' || e.owner !== u.owner || !e.complete || e.dead || e.lifted) continue;
      const bs = BUILDINGS[e.type];
      const ok = want === 'gas' ? bs.onGeyser : MAIN_TYPES.includes(e.type);
      if (!ok) continue;
      const d = dist2(u.x, u.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  doConstruct(u, dt) {
    const b = this.get(u.order.target);
    if (!b || b.dead || b.complete) { u.order = { type: 'idle' }; return; }
    const d = dist(u.x, u.y, b.x, b.y);
    if (d > b.radius + 34) { this.moveTo(u, b.x, b.y, dt); return; }
    u.path = null;
    u.facing = angleTo(u.x, u.y, b.x, b.y);
    u.buildingNow = b.id;
  }

  doRepair(u, dt) {
    const t = this.get(u.order.target);
    if (!t || t.dead || t.hp >= t.hpMax) { u.order = { type: 'idle' }; return; }
    const d = dist(u.x, u.y, t.x, t.y);
    if (d > t.radius + 34) { this.moveTo(u, t.x, t.y, dt); return; }
    u.path = null;
    u.facing = angleTo(u.x, u.y, t.x, t.y);
    const p = this.players[u.owner];
    const heal = Math.min(t.hpMax - t.hp, 16 * dt);
    if (p.minerals < 0.2) return;
    t.hp += heal;
    p.minerals = Math.max(0, p.minerals - heal * 0.25);
    this.addEffect({ type: 'repair', x: t.x, y: t.y, t: 0.2 });
  }

  moveTo(u, x, y, dt) {
    const d = dist(u.x, u.y, x, y);
    if (d < 1) return;
    if (u.air || this.canWalkLine(u.x, u.y, x, y, u.air)) {
      const sp = u.speed * (u.stimT > 0 ? 1.5 : 1);
      const step = Math.min(d, sp * dt);
      const nx = u.x + ((x - u.x) / d) * step, ny = u.y + ((y - u.y) / d) * step;
      if (u.air || this.isWalk(nx, ny)) { u.x = nx; u.y = ny; u.facing = angleTo(u.x, u.y, x, y); u.path = null; return; }
    }
    if (!u.path || u.repath <= 0) { u.dest = { x, y }; this.repathTo(u, x, y); }
    this.followPath(u, dt, false);
  }

  updateMedic(u, dt) {
    if (u.hp <= 0) return;
    let best = null, bd = 1e9;
    const healer = ['scv', 'marine', 'pyro', 'medic'];
    for (const e of this.ents.values()) {
      if (e.kind !== 'unit' || e.owner !== u.owner || e.dead) continue;
      if (!healer.includes(e.type)) continue;
      if (e.hp >= e.hpMax) continue;
      const d = dist2(u.x, u.y, e.x, e.y);
      if (d < 76 * 76 && d < bd) { bd = d; best = e; }
    }
    if (best) {
      best.hp = Math.min(best.hpMax, best.hp + 3.2 * dt);
      u.healing = best.id;
      if (Math.random() < 0.06) this.addEffect({ type: 'heal', x: best.x, y: best.y, t: 0.4 });
    } else u.healing = 0;
  }

  updateCarrier(u, dt) {
    u.droneT -= dt;
    if (u.drones < 8 && u.droneT <= 0) {
      u.droneT = 1.4;
      const a = Math.random() * TAU;
      const d = this.spawnUnit('interceptor', u.owner, u.x + Math.cos(a) * 30, u.y + Math.sin(a) * 30, { homeId: u.id, life: 30 });
      if (d) { d.air = true; u.drones++; d.bob = a; }
    }
  }

  updateMine(m, dt) {
    m.armed -= dt;
    if (m.armed > 0) return;
    for (const e of this.ents.values()) {
      if (e.kind !== 'unit' || e.dead || e.air || e.owner === m.owner) continue;
      if (dist(e.x, e.y, m.x, m.y) < 46) {
        this.addEffect({ type: 'explosion', x: m.x, y: m.y, t: 0.6, r: 60 });
        this.sfx('explosion');
        for (const t of this.ents.values()) {
          if (t.kind !== 'unit' || t.dead || t.owner === m.owner || t.air) continue;
          const d = dist(t.x, t.y, m.x, m.y);
          if (d < 70) this.damage(t, 80, 'explosive', { owner: m.owner });
        }
        m.dead = true;
        return;
      }
    }
  }

  // ── 타겟 탐색 ─────────────────────────────────────────────────────────
  acquireTarget(u, range) {
    let best = null, bs = 1e9;
    const st = UNITS[u.type] || INTERCEPTOR;
    const cx = u.type === 'interceptor' ? (this.get(u.homeId)?.x ?? u.x) : u.x;
    const cy = u.type === 'interceptor' ? (this.get(u.homeId)?.y ?? u.y) : u.y;
    for (const e of this.ents.values()) {
      if (e.dead || e.owner === u.owner || e.owner < 0) continue;
      if (e.kind !== 'unit' && e.kind !== 'building') continue;
      if (e.kind === 'mine') continue;
      if (e.cloak && !this.detectedBy(u.owner, e)) continue;
      if (!this.visibleTo(u.owner, e.x, e.y)) continue;
      if (e.air && !st.airWeapon && st.weapon?.targets !== 'both') continue;
      if (!e.air && st.weapon && st.weapon.dmg <= 0 && !(u.sieged)) continue;
      const d = dist(cx, cy, e.x, e.y);
      if (d > range + e.radius) continue;
      // 우선순위: 공격형 유닛 > 건물
      const score = d + (e.kind === 'building' ? 120 : 0);
      if (score < bs) { bs = score; best = e; }
    }
    return best;
  }

  doAutoAcquire(u, dt) {
    const st = UNITS[u.type] || (u.type === 'interceptor' ? INTERCEPTOR : null);
    if (!st || !st.weapon || (st.weapon.dmg <= 0 && !st.airWeapon)) return;
    if (u.type === 'lurker' && !u.burrowed) return;
    u.scanT = (u.scanT || 0) - dt;
    if (u.scanT > 0) return;
    u.scanT = 0.4;
    const t = this.acquireTarget(u, st.sight * 0.85);
    if (t) { u.order = { type: 'attack', target: t.id }; this.engage(u, t, dt); }
  }

  // ── 투사체 · 효과 ────────────────────────────────────────────────────
  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      p.life -= dt;
      const t = this.get(p.targetId);
      if (t && !t.dead && (p.kind === 'missile' || p.kind === 'shell')) { p.tx = t.x; p.ty = t.y; }
      const d = dist(p.x, p.y, p.tx, p.ty);
      const step = p.speed * dt;
      if (d <= step || p.life <= 0) {
        p.done = true;
        const src = this.get(p.sourceId) || { owner: p.owner, x: p.tx, y: p.ty };
        if (p.miss) this.addEffect({ type: 'miss', x: p.tx, y: p.ty - 6, t: 0.5 });
        else if (t && !t.dead && t.owner !== p.owner) this.hit(src, t, p.wep, false);
        else if (p.splash) {
          this.addEffect({ type: 'explosion', x: p.tx, y: p.ty, t: 0.4, r: p.splash });
        }
        if (p.kind === 'flame') this.addEffect({ type: 'flame', x: p.tx, y: p.ty, t: 0.3 });
        if (p.kind === 'shell' || p.kind === 'missile') this.addEffect({ type: 'explosion', x: p.tx, y: p.ty, t: 0.4, r: p.splash || 18 });
      } else {
        p.x += ((p.tx - p.x) / d) * step;
        p.y += ((p.ty - p.y) / d) * step;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  updateStorms(dt) {
    for (const s of this.storms) {
      s.t -= dt;
      for (const e of this.ents.values()) {
        if (e.dead || e.owner === s.owner || e.owner < 0) continue;
        if (e.kind !== 'unit' && e.kind !== 'building') continue;
        if (dist(e.x, e.y, s.x, s.y) < s.radius + e.radius * 0.5) this.damage(e, 30 * dt, 'normal', { owner: s.owner }, true);
      }
    }
    this.storms = this.storms.filter((s) => s.t > 0);
  }

  addEffect(e) {
    e.life = e.t;
    this.effects.push(e);
    if (this.netHost) this.fxQueue.push([e.type, Math.round(e.x), Math.round(e.y), e.x2 !== undefined ? Math.round(e.x2) : 0, e.y2 !== undefined ? Math.round(e.y2) : 0, e.t]);
    if (this.effects.length > 400) this.effects.splice(0, this.effects.length - 400);
  }

  updateEffects(dt) {
    for (const e of this.effects) e.t -= dt;
    this.effects = this.effects.filter((e) => e.t > 0);
  }

  sfx(name, ent) {
    if (this.onSfx) this.onSfx(name, ent);
  }

  // ── 충돌 ──────────────────────────────────────────────────────────────
  resolveCollisions() {
    const seen = new Set();
    for (const u of this.ents.values()) {
      if (u.kind !== 'unit' || u.dead || u.air) continue;
      const near = this.nearbyUnits(u.x, u.y, 40);
      for (const v of near) {
        if (v.id <= u.id || v.dead || v.air) continue;
        const dx = v.x - u.x, dy = v.y - u.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const rr = u.radius + v.radius;
        if (d < rr) {
          const push = (rr - d) * 0.5;
          const nx = dx / d, ny = dy / d;
          const ux = u.x - nx * push, uy = u.y - ny * push;
          const vx = v.x + nx * push, vy = v.y + ny * push;
          if (this.isWalk(ux, uy)) { u.x = ux; u.y = uy; }
          if (this.isWalk(vx, vy)) { v.x = vx; v.y = vy; }
        }
      }
      // 건물 안으로 밀려들어간 경우 밀어내기
      if (!this.isWalk(u.x, u.y) && u.type !== 'larva') {
        let done = false;
        for (let rad = 14; rad <= 64 && !done; rad += 12) {
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            const nx = u.x + Math.cos(a) * rad, ny = u.y + Math.sin(a) * rad;
            if (this.isWalk(nx, ny)) { u.x = nx; u.y = ny; done = true; break; }
          }
        }
        if (!done && !u.air) { u.x += rand(-20, 20); u.y += rand(-20, 20); }
      }
    }
  }

  // ── 시야 ──────────────────────────────────────────────────────────────
  updateVision(owner, force) {
    const v = this.vis[owner], m = this.map, W = m.w, H = m.h;
    for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
    for (const e of this.ents.values()) {
      if (e.owner !== owner || e.dead) continue;
      const sight = e.kind === 'building' ? e.sight : e.sight;
      const r = Math.ceil(sight / TILE);
      const cx = Math.floor(e.x / TILE), cy = Math.floor(e.y / TILE);
      for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) {
        for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) v[y * W + x] = 2;
        }
      }
    }
  }

  visibleTo(owner, x, y) {
    if (owner < 0) return true;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) return false;
    return this.vis[owner][ty * this.map.w + tx] === 2;
  }

  detectedBy(owner, e) {
    for (const d of this.ents.values()) {
      if (d.owner !== owner || !d.detector || d.dead) continue;
      if (d.kind === 'building' && !d.complete) continue;
      if (dist(d.x, d.y, e.x, e.y) < d.sight) return true;
    }
    return false;
  }

  canSeeUnit(owner, e) {
    if (e.owner === owner) return true;
    if (!this.visibleTo(owner, e.x, e.y)) return false;
    if (e.cloak && !this.detectedBy(owner, e)) return false;
    if (e.cloakOn && !this.detectedBy(owner, e)) return false;
    return true;
  }

  // ── 스냅샷 (온라인) ───────────────────────────────────────────────────
  snapshot(resources = false) {
    const out = { t: this.time, tick: this.tick, w: this.winner, p: [], e: [], fx: [] };
    for (const p of this.players) out.p.push([Math.round(p.minerals), Math.round(p.gas), p.supplyUsed, p.supplyCap, p.kills, p.defeated ? 1 : 0]);
    for (const e of this.ents.values()) {
      if (e.dead) continue;
      if (e.kind === 'resource') continue;
      const flags = (e.sieged ? 1 : 0) | (e.cloakOn || e.cloak === 'always' ? 2 : 0) | (e.lifted ? 4 : 0) | (e.stimT > 0 ? 8 : 0) | (e.complete ? 16 : 0) | (e.air ? 32 : 0) | (e.burrowed ? 64 : 0) | (((e.tier || 1) - 1) << 7);
      if (e.kind === 'unit') {
        out.e.push([0, e.id, e.type, e.owner, Math.round(e.x), Math.round(e.y), Math.round(e.hp), Math.round(e.shield), +e.facing.toFixed(2), flags, e.kills || 0]);
      } else if (e.kind === 'building') {
        out.e.push([1, e.id, e.type, e.owner, Math.round(e.x), Math.round(e.y), Math.round(e.hp), Math.round(e.shield), Math.round(e.progress * 100), flags, e.queue[0] ? e.queue[0].type : '', e.queue[0] ? Math.max(0, Math.ceil(e.queue[0].left)) : 0, e.tx, e.ty, e.queue.length]);
      } else if (e.kind === 'mine') {
        out.e.push([2, e.id, e.type, e.owner, Math.round(e.x), Math.round(e.y), 1, 0, 0, flags]);
      }
    }
    if (resources) {
      out.res = [];
      for (const e of this.ents.values()) if (e.kind === 'resource') out.res.push([e.rtype, e.tx, e.ty, Math.round(e.amount), e.buildingId || 0]);
      out.creep = [];
      for (let i = 0; i < this.creep.length; i++) if (this.creep[i]) out.creep.push(i);
    }
    for (const f of this.fxQueue || []) out.fx.push(f);
    this.fxQueue = [];
    return out;
  }

  applySnapshot(d) {
    this.time = d.t;
    this.tick = d.tick;
    if (d.w !== null && d.w !== undefined) this.winner = d.w;
    this.players.forEach((p, i) => {
      const a = d.p[i];
      if (!a) return;
      p.minerals = a[0]; p.gas = a[1]; p.supplyUsed = a[2]; p.supplyCap = a[3]; p.kills = a[4]; p.defeated = !!a[5];
    });
    const keep = new Set();
    for (const a of d.e) {
      keep.add(a[1]);
      let e = this.ents.get(a[1]);
      if (!e) { e = { id: a[1] }; this.ents.set(a[1], e); }
      e.kind = a[0] === 0 ? 'unit' : a[0] === 1 ? 'building' : 'mine';
      e.type = a[2]; e.owner = a[3]; e.x = a[4]; e.y = a[5]; e.hp = a[6]; e.shield = a[7];
      if (e.kind === 'unit') { e.facing = a[8]; e.flags = a[9]; e.kills = a[10] || 0; }
      else if (e.kind === 'building') { e.progress = a[8] / 100; e.flags = a[9]; e.qType = a[10]; e.qLeft = a[11]; e.tx = a[12]; e.ty = a[13]; e.qLen = a[14]; }
      else e.flags = a[9];
      const st = this.kindStats(e);
      if (st) {
        e.radius = st.radius; e.size = st.size; e.armor = st.armor || 0; e.sight = st.sight || 256; e.air = !!st.air; e.detector = !!st.detector;
        e.hpMax = e.kind === 'building' ? st.hp : st.hp;
        e.shieldMax = st.shield || 0;
      }
      e.sieged = !!(a[9] & 1); e.cloak = (a[9] & 2) ? 'always' : null; e.lifted = !!(a[9] & 4); e.complete = !!(a[9] & 16) || e.kind === 'unit';
      e.burrowed = !!(a[9] & 64);
      if (e.kind === 'building' && e.type === 'hatchery') e.tier = ((a[9] >> 7) & 3) + 1;
      e.dead = false;
    }
    for (const [id, e] of this.ents) if (e.kind !== 'resource' && !keep.has(id)) this.ents.delete(id);
    if (d.res) {
      for (const [k, tx, ty, amount, bid] of d.res) {
        const key = ty * this.map.w + tx;
        let r = this.resByTile?.get(key);
        if (!r) {
          r = { id: -(key + 1), kind: 'resource', rtype: k, type: k, owner: -1, tx, ty, x: tx * TILE + 16, y: ty * TILE + 16, radius: 20, amount, buildingId: bid, dead: false };
          this.ents.set(r.id, r);
          (this.resByTile ||= new Map()).set(key, r);
        }
        r.amount = amount; r.buildingId = bid;
      }
    }
    if (d.creep) {
      this.creep.fill(0);
      for (const i of d.creep) if (i >= 0 && i < this.creep.length) this.creep[i] = 1;
      this.creepVersion++;
    }
    this.updateVision(this.myOwner ?? 0);
  }

  kindStats(e) {
    if (e.kind === 'building') return BUILDINGS[e.type];
    if (e.kind === 'unit') return UNITS[e.type] || (e.type === 'interceptor' ? INTERCEPTOR : null);
    return null;
  }
}

// ── 경로 보조 ──────────────────────────────────────────────────────────────
class PathHeap {
  constructor() { this.a = []; this.n = 0; }
  push(node) {
    const a = this.a; let i = this.n++;
    a[i] = node;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      const t = a[p]; a[p] = a[i]; a[i] = t; i = p;
    }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a[--this.n];
    if (this.n > 0) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.n && a[l].f < a[m].f) m = l;
        if (r < this.n && a[r].f < a[m].f) m = r;
        if (m === i) break;
        const t = a[m]; a[m] = a[i]; a[i] = t; i = m;
      }
    }
    return top;
  }
}

function smoothPath(game, pts, air) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    for (; j > i + 1; j--) {
      if (game.canWalkLine(pts[i].x, pts[i].y, pts[j].x, pts[j].y, air)) break;
    }
    out.push(pts[j]);
    i = j;
  }
  return out;
}

export function formationPoints(x, y, n, spacing = 26) {
  if (n <= 1) return [{ x, y }];
  const out = [{ x, y }];
  let ring = 1;
  while (out.length < n) {
    const count = Math.min(6 * ring, n - out.length + (out.length === 0 ? 0 : 0));
    const total = Math.min(n - 1, 6 * ring);
    const start = out.length - 1;
    for (let k = 0; k < total && out.length < n; k++) {
      const a = (k / total) * Math.PI * 2 + ring * 0.7;
      out.push({ x: x + Math.cos(a) * spacing * ring, y: y + Math.sin(a) * spacing * ring });
    }
    ring++;
    if (ring > 12) break;
  }
  return out;
}

export { dist, dist2, angleTo, clamp };

