// ===========================================================================
// EXO-FRONT — 3부작 스토리 캠페인 (9미션)
// 제1부 연방 기동대 · 클렌다투 강하 작전 (스타쉽 트루퍼스)
// 제2부 에리디안 공학단 · 타우 세티의 공명 (프로젝트 헤일메리)
// 제3부 미믹 군체 · 시간 루프와 오메가의 역습 (엣지 오브 투머로)
// ===========================================================================
import { TILE } from './data.js';

const tile = (tx, ty) => ({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });

export const ACTS = [
  {
    id: 1, name: '연방 기동대 — 클렌다투 강하 작전', faction: 'terran',
    en: 'ACT I · OPERATION KLENDATHU DROP',
    line: '강하하라, 그리고 버텨라. 행성은 벌레들 것이다.',
  },
  {
    id: 2, name: '에리디안 공학단 — 타우 세티의 공명', faction: 'protoss',
    en: 'ACT II · RESONANCE OF TAU CETI',
    line: '계산하고, 공명하고, 다시 일어나라.',
  },
  {
    id: 3, name: '미믹 군체 — 시간 루프와 오메가의 역습', faction: 'zerg',
    en: 'ACT III · THE OMEGA LOOP',
    line: '기억하고, 적응하고, 다시 덮친다.',
  },
];

export const MISSIONS = [
  // ── 제1부 ────────────────────────────────────────────────────────────────
  {
    id: '1-1', act: 1, no: 1, title: '전진 기지 확보',
    faction: 'terran', enemy: 'zerg', mapId: 'ridge', ai: null, diff: 'easy',
    story: '클렌다투 상공. 강하 포드가 대기 중이다. 정찰 드론이 내려다본 행성 표면에는 미믹 군체의 정찰 둥지 두 곳이 봉긋하게 솟아 있다. 먼저 발판을 다지고, 병력을 세우고, 그 둥지를 부숴라. 살아 돌아오는 것이 이 작전의 유일한 규칙이다.',
    win: '정찰 둥지 두 곳이 무너지고 강하 회랑이 열렸다. 다음은 방어선이다.',
    lose: '기지가 무너졌다. 강하 포드는 궤도로 회수된다.',
    setup(c) {
      c.setRes(350, 0);
      c.addBuilding('barracks', 0, 25, 21, { complete: true });
      const nests = [];
      const nestSpots = [[44, 38], [52, 52]];
      for (const [tx, ty] of nestSpots) {
        const b = c.addBuilding('hatchery', 1, tx, ty, { complete: true });
        if (b) { b.hpMax = 1100; b.hp = 1100; nests.push(b.id); }
        c.marker(tx, ty, '미믹 정찰 둥지', 78);
        for (let i = 0; i < 3; i++) c.addUnit('zergling', 1, tx + (i % 2 ? 3 : -3), ty + (i > 1 ? 3 : -2), { hold: true });
        c.addUnit('hydralisk', 1, tx + 2, ty - 3, { hold: true });
      }
      c.targets = nests;
    },
    objectives: [
      { id: 'mined', text: '미네랄 500 채집', type: 'mined', count: 500 },
      { id: 'marine', text: '강하 마린 4기 생산', type: 'trained', unit: 'marine', count: 4 },
      { id: 'nests', text: '미믹 정찰 둥지 2곳 파괴', type: 'destroy' },
    ],
  },
  {
    id: '1-2', act: 1, no: 2, title: '방어선 사수',
    faction: 'terran', enemy: 'zerg', mapId: 'ridge', ai: null, diff: 'easy',
    story: '정찰 둥지를 부순 자리에 미믹들이 몰려오기 시작한다. 사령 센터를 내주면 강하 전 병력이 궤도에서 잘린다. 공성 시즈탱크의 사선을 세우고 6분을 버텨라. 버티는 자가 다음 행성을 받는다.',
    win: '6분. 미믹의 물결이 멎었다. 연방은 이 땅에 발을 붙였다.',
    lose: '사령 센터가 찢겼다. 방어선은 끝없이 무너진다.',
    setup(c) {
      c.setRes(500, 50);
      c.addBuilding('depot', 0, 13, 22, { complete: true });
      c.addBuilding('barracks', 0, 25, 21, { complete: true });
      c.addBuilding('factory', 0, 25, 15, { complete: true });
      const t1 = c.addBuilding('turret', 0, 27, 29, { complete: true });
      c.addBuilding('turret', 0, 21, 30, { complete: true });
      for (const [tx, ty] of [[24, 27], [28, 25]]) {
        const t = c.addUnit('tank', 0, tx, ty);
        if (t) { t.sieged = true; t.transformT = 0; }
      }
      for (let i = 0; i < 5; i++) c.addUnit('marine', 0, 22 + i, 28);
      c.addUnit('medic', 0, 24, 30);
      c.cc = c.mainOf(0)?.id;
      if (t1) t1.facing = 0.8;
    },
    triggers: [
      { at: 40, run: (c) => c.wave([['zergling', 7]], 45, 41, '방어선 앞으로 미믹 무리가 몰려옵니다') },
      { at: 100, run: (c) => c.wave([['zergling', 9], ['hydralisk', 3]], 48, 44, '두 번째 물결 — 히드라가 섞였습니다') },
      { at: 165, run: (c) => c.wave([['zergling', 11], ['hydralisk', 4]], 41, 48, '세 번째 물결이 좌측 협로로 우회합니다') },
      { at: 230, run: (c) => c.wave([['zergling', 12], ['hydralisk', 4], ['ultralisk', 1]], 50, 39, '거수 울트라가 방어선을 노립니다') },
      { at: 300, run: (c) => c.wave([['zergling', 14], ['hydralisk', 6], ['mutalisk', 3]], 46, 46, '최후의 물결 — 공중까지 올라왔습니다') },
    ],
    objectives: [
      { id: 'hold', text: '6분(360초) 동안 방어선 사수', type: 'survive', seconds: 360 },
      { id: 'cc', text: '사령 센터 사수', type: 'protect', target: 'cc' },
    ],
    loseCheck: (c) => c.alive(c.cc) ? null : '사령 센터가 파괴되었습니다',
  },
  {
    id: '1-3', act: 1, no: 3, title: '알파 둥지 타격',
    faction: 'terran', enemy: 'zerg', mapId: 'ridge', ai: 'normal', diff: 'normal',
    story: '미믹의 본진 부화장이 알파 둥지와 연결되어 있다는 정보다. 알파 둥지가 숨 쉬는 한 웨이브는 끝나지 않는다. 시즈탱크를 앞세워 두 부화장을 동시에 무너뜨려라. 이번에는 후퇴가 없다.',
    win: '알파 둥지가 꺼졌다. 군체의 지휘 신호가 흔들린다.',
    lose: '강하 부대가 알파 둥지 앞에서 전멸했다.',
    setup(c) {
      c.setRes(600, 100);
      c.addBuilding('barracks', 0, 25, 21, { complete: true });
      c.addBuilding('factory', 0, 25, 15, { complete: true });
      c.addBuilding('turret', 0, 27, 29, { complete: true });
      for (let i = 0; i < 4; i++) c.addUnit('marine', 0, 23 + i, 27);
      c.addUnit('tank', 0, 26, 26);
      const alpha = c.addBuilding('hatchery', 1, 58, 58, { complete: true });
      if (alpha) { alpha.hpMax = 1300; alpha.hp = 1300; c.marker(58, 58, '알파 둥지', 92); }
      c.alpha = alpha?.id || 0;
      // 적 본진 부화장도 목표
      const main = c.mainOf(1);
      c.targets = [main?.id, c.alpha].filter(Boolean);
    },
    objectives: [
      { id: 'alpha', text: '미믹 본진 부화장 파괴', type: 'destroy' },
      { id: 'army', text: '웨이브 방어 — 미믹 20기 처치', type: 'kill', count: 20 },
    ],
  },

  // ── 제2부 ────────────────────────────────────────────────────────────────
  {
    id: '2-1', act: 2, no: 4, title: '제노 파일런 복구',
    faction: 'protoss', enemy: 'zerg', mapId: 'ridge', ai: null, diff: 'easy',
    story: '타우 세티 외곽. 고립된 공학단의 신호가 세 지점에서 끊겼다. 동력망이 끊긴 자리에 파일런을 다시 세우면, 잠들었던 아군의 공명이 돌아온다. 먼저 빛을 잇고, 그 빛으로 어둠을 밀어내라.',
    win: '세 개의 파일런이 공명을 이었다. 잃어버린 좌표가 다시 빛난다.',
    lose: '동력망이 복구되기 전에 연락이 끊겼다.',
    setup(c) {
      c.setRes(450, 100);
      c.addBuilding('gateway', 0, 25, 22, { complete: true });
      for (let i = 0; i < 3; i++) c.addUnit('zealot', 0, 24 + i, 28);
      c.zones = [];
      const spots = [[30, 28], [38, 34], [32, 40]];
      spots.forEach(([tx, ty], i) => {
        const p = tile(tx, ty);
        c.zones.push({ x: p.x, y: p.y, label: `${i + 1}`, done: false });
        c.marker(tx, ty, `파일런 ${i + 1}`, 120);
        for (let k = 0; k < 3; k++) c.addUnit('zergling', 1, tx + (k % 2 ? 4 : -4), ty + (k > 1 ? 4 : -3), { hold: true });
        c.addUnit('hydralisk', 1, tx - 3, ty + 4, { hold: true });
      });
    },
    markers: true,
    objectives: [
      { id: 'pylons', text: '표식 지점에 제노 파일런 3기 건설', type: 'zones', building: 'pylon' },
      { id: 'clear', text: '미믹 10기 격멸', type: 'kill', count: 10 },
    ],
  },
  {
    id: '2-2', act: 2, no: 5, title: '오메가 변이 저지',
    faction: 'protoss', enemy: 'zerg', mapId: 'canyon', ai: null, diff: 'normal',
    story: '오메가 변이체. 군체가 수천 번의 루프 끝에 만들어 낸 정예 개체다. 놈이 다리를 건너오면 공학단의 방어선은 계산보다 먼저 무너진다. 음파 폭풍으로 길목을 태우고, 4분을 버틴 뒤 놈의 심장을 끊어라.',
    win: '오메가 변이체가 쓰러졌다. 루프가 한 번 끊겼다.',
    lose: '오메가 변이체가 방어선을 통과했습니다.',
    setup(c) {
      c.setRes(550, 200);
      c.addBuilding('gateway', 0, 20, 42, { complete: true });
      c.addBuilding('pylon', 0, 24, 38, { complete: true });
      c.addBuilding('cannon', 0, 22, 54, { complete: true });
      c.addBuilding('cannon', 0, 27, 52, { complete: true });
      for (let i = 0; i < 4; i++) {
        const u = c.addUnit('zealot', 0, 24 + i, 46);
        if (u) u.hp = u.hpMax;
      }
      for (const [tx, ty] of [[26, 44], [22, 41]]) {
        const t = c.addUnit('templar', 0, tx, ty);
        if (t) t.energy = 200;
      }
      c.omega = 0;
    },
    triggers: [
      { at: 40, run: (c) => c.wave([['zergling', 8], ['hydralisk', 2]], 72, 30, '미믹 선발대가 북쪽 다리를 건넙니다') },
      { at: 100, run: (c) => c.wave([['zergling', 10], ['hydralisk', 4]], 72, 64, '남쪽 다리로 두 번째 물결이 옵니다') },
      { at: 150, run: (c) => { c.omega = c.wave([['ultralisk', 1], ['zergling', 8], ['hydralisk', 3]], 74, 48, '오메가 변이체가 모습을 드러냈습니다!', { omega: true }); } },
      { at: 220, run: (c) => c.wave([['zergling', 10], ['hydralisk', 5], ['mutalisk', 2]], 70, 36, '마지막 물결이 하늘까지 덮습니다') },
    ],
    objectives: [
      { id: 'hold', text: '4분(240초) 동안 방어선 유지', type: 'survive', seconds: 240 },
      { id: 'omega', text: '오메가 변이체 처치', type: 'killUnit', target: 'omega' },
    ],
  },
  {
    id: '2-3', act: 2, no: 6, title: '궤도 폭격 유도',
    faction: 'protoss', enemy: 'zerg', mapId: 'canyon', ai: 'easy', diff: 'normal',
    story: '궤도 함대가 조준 좌표를 기다린다. 세 개의 전략 거점이 적의 점막 신경을 묶고 있다. 거점을 지우고 본진 넥서스를 무너뜨리면, 이 행성의 하늘은 다시 공학단의 것이 된다. 궤도 폭격은 한 번의 판단으로 쓰라.',
    win: '전략 거점과 본진이 무너졌다. 궤도 함대가 좌표를 지운다.',
    lose: '궤도 폭격 좌표를 잃었습니다.',
    setup(c) {
      c.setRes(700, 250);
      c.addBuilding('gateway', 0, 22, 42, { complete: true });
      c.addBuilding('pylon', 0, 26, 38, { complete: true });
      c.addBuilding('stargate', 0, 26, 54, { complete: true });
      for (let i = 0; i < 3; i++) c.addUnit('dragoon', 0, 22 + i, 46);
      c.targets = [];
      const points = [[82, 74], [80, 58], [72, 36]];
      for (const [tx, ty] of points) {
        for (const [type, ox, oy] of [['sunkenColony', -3, 0], ['sporeColony', 3, 0]]) {
          const b = c.addBuilding(type, 1, tx + ox, ty + oy, { complete: true });
          if (b) c.targets.push(b.id);
        }
        c.marker(tx, ty, '전략 거점', 86);
      }
      c.nexus = c.mainOf(1)?.id || 0;
      c.needNexus = true;
      c.strikeReady = true;
    },
    strike: true,
    objectives: [
      { id: 'points', text: '전략 거점 3곳 파괴', type: 'destroy' },
      { id: 'nexus', text: '적 본진 부화장 파괴', type: 'destroyNexus' },
    ],
  },

  // ── 제3부 ────────────────────────────────────────────────────────────────
  {
    id: '3-1', act: 3, no: 7, title: '첫 번째 각성',
    faction: 'zerg', enemy: 'terran', mapId: 'canyon', ai: 'easy', diff: 'normal',
    story: '기억이 돌아온다. 방금 전에도 이 강하를 막았고, 그 전에도 막았다. 연방 전초기지의 사령 센터가 또 같은 좌표에 내려앉았다. 이번 루프에서는 놈들이 땅을 딛기 전에 끝낸다. 촉수 링을 풀고, 히드라를 깨워라.',
    win: '연방 전초기지가 무너졌다. 기억이 한 겹 더 쌓인다.',
    lose: '군체가 꺼졌다. 기억은 다음 루프로 넘어간다.',
    setup(c) {
      c.setRes(500, 100);
      c.addBuilding('spawningPool', 0, 20, 44, { complete: true });
      c.addBuilding('hydraliskDen', 0, 12, 53, { complete: true });
      const hatch = c.mainOf(0);
      if (hatch) { for (let i = 0; i < 2; i++) c.g.spawnLarva(hatch); }
      // 연방 전초기지
      const cc = c.addBuilding('cc', 1, 82, 74, { complete: true });
      c.addBuilding('barracks', 1, 76, 72, { complete: true });
      c.addBuilding('turret', 1, 78, 78, { complete: true });
      c.addBuilding('turret', 1, 86, 70, { complete: true });
      for (let i = 0; i < 4; i++) c.addUnit('marine', 1, 80 + i, 70, { hold: true });
      c.cc = cc?.id || 0;
      c.targets = [c.cc].filter(Boolean);
      // 본진 사령 센터도 목표지만, 전초기지 cc만 있어도 승리
    },
    objectives: [
      { id: 'cc', text: '연방 전초기지 사령 센터 파괴', type: 'destroy' },
      { id: 'army', text: '촉수 링·히드라 편성 — 미믹 병력 10기 유지', type: 'countArmy', count: 10 },
    ],
  },
  {
    id: '3-2', act: 3, no: 8, title: '루프의 칼날',
    faction: 'zerg', enemy: 'terran', mapId: 'ridge', ai: 'easy', diff: 'normal',
    story: '이번에는 방어선이 먼저다. 포탑과 배럭이 길을 막고, 그 뒤에 사령 센터가 숨 쉰다. 러커를 땅에 묻고 뮤탈을 하늘로 올려라. 땅과 하늘에서 동시에 찢으면, 연방의 사선은 겹치지 않는다.',
    win: '방어선이 찢기고 사령 센터가 꺼졌다. 루프의 칼날이 남았다.',
    lose: '방어선 앞에서 군체가 말랐다.',
    setup(c) {
      c.setRes(650, 250);
      c.addBuilding('spawningPool', 0, 20, 44, { complete: true });
      c.addBuilding('hydraliskDen', 0, 12, 53, { complete: true });
      c.addBuilding('spire', 0, 24, 50, { complete: true });
      const h = c.mainOf(0);
      if (h) h.tier = 2;
      for (const [type, tx, ty] of [['lurker', 24, 30], ['lurker', 26, 33], ['mutalisk', 20, 28], ['mutalisk', 22, 25], ['hydralisk', 25, 27], ['hydralisk', 23, 24]]) {
        const u = c.addUnit(type, 0, tx, ty);
        if (u && type === 'lurker') { u.burrowed = true; }
      }
      // 연방 방어선
      c.line = [];
      for (const [type, tx, ty] of [['turret', 56, 56], ['turret', 60, 60], ['turret', 54, 62], ['barracks', 58, 54], ['factory', 62, 56]]) {
        const b = c.addBuilding(type, 1, tx, ty, { complete: true });
        if (b) c.line.push(b.id);
      }
      for (let i = 0; i < 6; i++) c.addUnit('marine', 1, 56 + (i % 3) * 2, 58 + Math.floor(i / 3) * 2, { hold: true });
      c.targets = [...c.line];
      c.cc = c.mainOf(1)?.id || 0;
    },
    objectives: [
      { id: 'line', text: '연방 방어선 5개 건물 파괴', type: 'destroy' },
      { id: 'cc', text: '연방 사령 센터 파괴', type: 'destroyCC' },
    ],
  },
  {
    id: '3-3', act: 3, no: 9, title: '최종 결전 — 행성 동화',
    faction: 'zerg', enemy: 'protoss', mapId: 'ridge', ai: 'normal', diff: 'hard',
    story: '마지막 루프. 연방과 에리디안이 손을 잡고 행성 한가운데에 두 개의 기지를 세웠다. 놈들이 이 행성을 동화하기 전에, 군체가 행성을 동화한다. 하이브가 열리고, 거수들이 깨어난다. 이번에는 기억을 남기지 않는다.',
    win: '연방 사령 센터와 에리디안 넥서스가 함께 꺼졌다. 행성이 군체가 된다.',
    lose: '군체의 마지막 기억이 끊겼다. 루프는 다시 시작된다.',
    setup(c) {
      c.setRes(800, 400);
      const h = c.mainOf(0);
      if (h) h.tier = 3;
      c.addBuilding('spawningPool', 0, 20, 44, { complete: true });
      c.addBuilding('hydraliskDen', 0, 12, 53, { complete: true });
      c.addBuilding('spire', 0, 24, 50, { complete: true });
      c.addBuilding('ultraliskCavern', 0, 10, 44, { complete: true });
      c.addBuilding('creepColony', 0, 26, 40, { complete: true });
      for (let i = 0; i < 12; i++) c.addUnit('drone', 0, 12 + (i % 4) * 2, 24 + Math.floor(i / 4) * 2);
      for (const [type, tx, ty] of [['hydralisk', 24, 30], ['hydralisk', 26, 33], ['hydralisk', 20, 28], ['mutalisk', 22, 25], ['mutalisk', 25, 24], ['ultralisk', 24, 36], ['ultralisk', 20, 34]]) {
        c.addUnit(type, 0, tx, ty);
      }
      const h2 = c.addBuilding('hatchery', 0, 30, 42, { complete: true });
      if (h2) { h2.hp = h2.hpMax; c.g.spawnLarva(h2); }
      // 연합 기지: 테란 구역 + 에리디안 구역
      const cc = c.addBuilding('cc', 1, 58, 58, { complete: true });
      if (cc) c.marker(58, 58, '연합 사령 센터', 86);
      c.addBuilding('turret', 1, 55, 54, { complete: true });
      c.addBuilding('turret', 1, 62, 54, { complete: true });
      c.addBuilding('barracks', 1, 55, 62, { complete: true });
      for (let i = 0; i < 4; i++) c.addUnit('marine', 1, 56 + i, 55, { hold: true });
      c.cc = cc?.id || 0;
      c.nexus = c.mainOf(1)?.id || 0;
      c.targets = [c.cc, c.nexus].filter(Boolean);
    },
    objectives: [
      { id: 'cc', text: '연방 사령 센터 파괴', type: 'destroyCC' },
      { id: 'nexus', text: '에리디안 넥서스 파괴', type: 'destroyNexus' },
    ],
  },
];

export function missionById(id) { return MISSIONS.find((m) => m.id === id) || null; }
export function nextMission(id) {
  const i = MISSIONS.findIndex((m) => m.id === id);
  return i >= 0 ? MISSIONS[i + 1] || null : null;
}

export class Campaign {
  constructor(game, mission, hooks = {}) {
    this.g = game;
    this.m = mission;
    this.hooks = hooks;
    this.t = 0;
    this.state = 'playing';
    this.eventsSeen = game.events.length;
    this.trained = {};
    this.lost = {};
    this.targets = [];
    this.cc = 0;
    this.nexus = 0;
    this.zones = [];
    this.markers = [];
    this.omega = 0;
    this.omegaDone = false;
    this.strikeCd = 0;
    this.waveCount = 0;
    this.objT = 0;
    this.objectives = (mission.objectives || []).map((o) => ({ ...o, done: false, progress: 0, note: '' }));
    this.triggers = (mission.triggers || []).map((x) => ({ ...x, fired: false }));
    mission.setup?.(this);
    this.g.markers = this.markers;
    this.evalObjectives(true);
  }

  // ── 편의 함수 ──────────────────────────────────────────────────────────
  setRes(m, gas) {
    this.g.players[0].minerals = m;
    this.g.players[0].gas = gas || 0;
  }

  addBuilding(type, owner, tx, ty, opts = {}) {
    const b = this.g.placeBuilding(type, owner, tx, ty, { complete: opts.complete !== false });
    if (b) {
      if (opts.hp) { b.hpMax = opts.hp; b.hp = opts.hp; }
      if (opts.tier) b.tier = opts.tier;
      b.rally = null;
    }
    return b;
  }

  addUnit(type, owner, tx, ty, opts = {}) {
    const p = tile(tx, ty);
    const u = this.g.spawnUnit(type, owner, p.x, p.y);
    if (u) {
      if (opts.hp) { u.hp = opts.hp; u.hpMax = opts.hp; }
      if (opts.energy) u.energy = opts.energy;
      if (opts.hold) u.order = { type: 'hold' };
    }
    return u;
  }

  mainOf(owner) {
    const fac = this.g.players[owner].faction;
    const t = fac === 'terran' ? 'cc' : fac === 'protoss' ? 'nexus' : 'hatchery';
    const list = [];
    for (const e of this.g.ents.values()) if (e.owner === owner && !e.dead && e.kind === 'building' && e.type === t) list.push(e);
    return list.sort((a, b) => a.id - b.id)[0] || null;
  }

  marker(tx, ty, label, r) {
    const p = tile(tx, ty);
    const mk = { x: p.x, y: p.y, label, r: r || 60, done: false };
    this.markers.push(mk);
    return mk;
  }

  alive(id) { const e = id && this.g.get(id); return !!(e && !e.dead); }

  msg(text, kind = '') {
    this.g.events.push({ t: this.g.time, type: 'mission', owner: 0, text, kind });
    this.hooks.onMsg?.(text, kind);
  }

  wave(list, tx, ty, text, opts) {
    const p = tile(tx, ty);
    const ids = [];
    let idx = 0;
    for (const [type, count] of list) {
      for (let i = 0; i < count; i++) {
        const a = (idx / 8) * Math.PI * 2;
        const r = 18 + (idx % 5) * 14;
        const u = this.g.spawnUnit(type, 1, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        if (!u) continue;
        if (opts?.omega && type === 'ultralisk') {
          u.hp = 900; u.hpMax = 900;
          u.speed = 66;
          u.name = '오메가 변이체';
          this.omega = u.id;
        }
        const target = this.g.map.starts[0];
        const t = tile(target.tx, target.ty);
        this.g.issueMove(1, [u.id], t.x, t.y, true);
        ids.push(u.id);
        idx++;
      }
    }
    this.waveCount++;
    if (text) this.msg(text, 'warn');
    return ids[0] || 0;
  }

  strike(x, y) {
    if (this.strikeCd > 0) return false;
    this.strikeCd = 60;
    this.g.addEffect({ type: 'evolve', x, y, t: 1.2, r: 80 });
    this.g.addEffect({ type: 'explosion', x, y, t: 1.0, r: 100 });
    for (const e of this.g.ents.values()) {
      if (e.dead || e.owner !== 1) continue;
      if (e.kind !== 'unit' && e.kind !== 'building') continue;
      if (Math.hypot(e.x - x, e.y - y) < 100 + e.radius) this.g.damage(e, 160, 'normal', { owner: 0 }, true);
    }
    this.msg('궤도 폭격이 좌표를 태웠습니다', 'good');
    return true;
  }

  // ── 진행 ───────────────────────────────────────────────────────────────
  update(dt) {
    if (this.state !== 'playing') return;
    this.t += dt;
    if (this.strikeCd > 0) this.strikeCd = Math.max(0, this.strikeCd - dt);
    // 이벤트 집계
    while (this.eventsSeen < this.g.events.length) {
      const e = this.g.events[this.eventsSeen++];
      if (e.owner !== 0) {
        if (e.type === 'buildingLost' && this.targets.includes(e.btype)) { /* id 없음 */ }
        continue;
      }
      if (e.type === 'trained') this.trained[e.unit] = (this.trained[e.unit] || 0) + 1;
      if (e.type === 'buildingLost') this.lost[e.btype] = (this.lost[e.btype] || 0) + 1;
    }
    // 트리거
    for (const tr of this.triggers) {
      if (tr.fired) continue;
      if (this.t >= tr.at) {
        tr.fired = true;
        try { tr.run(this); } catch { /* 트리거 실패는 미션을 막지 않는다 */ }
      }
    }
    // 오메가 처리
    if (this.omega) {
      const om = this.g.get(this.omega);
      if (!om || om.dead) this.omegaDone = true;
    }
    this.objT += dt;
    if (this.objT >= 0.2) {
      this.objT = 0;
      this.evalObjectives();
    }
    if (this.state !== 'playing') return;
    // 패배
    const flags = this.g.ents.size;
    if (flags) {
      const loseMsg = this.m.loseCheck?.(this);
      if (loseMsg) return this.lose(loseMsg);
      if (![...this.g.ents.values()].some((e) => e.owner === 0 && !e.dead && e.kind === 'building')) {
        return this.lose('기지가 모두 파괴되었습니다');
      }
      if (this.objectives.some((o) => o.type === 'protect') && this.m.loseCheck === undefined) {
        const p = this.objectives.find((o) => o.type === 'protect');
        if (p.target === 'cc' && !this.alive(this.cc)) return this.lose('사령 센터가 파괴되었습니다');
      }
    }
    // 승리
    if (this.objectives.every((o) => o.done)) this.win();
  }

  evalObjectives(force) {
    for (const o of this.objectives) {
      if (o.done && !force) continue;
      let done = false, progress = o.progress || 0, note = o.note || '';
      switch (o.type) {
        case 'destroy': {
          const ids = this.targets || [];
          const dead = ids.filter((id) => !this.alive(id)).length;
          progress = ids.length ? dead / ids.length : 0;
          done = ids.length > 0 && dead === ids.length;
          note = `${dead} / ${ids.length}`;
          break;
        }
        case 'destroyNexus': {
          done = !this.alive(this.nexus);
          progress = done ? 1 : 0;
          note = done ? '완료' : '에리디안 본진';
          break;
        }
        case 'destroyCC': {
          done = !this.alive(this.cc);
          progress = done ? 1 : 0;
          note = done ? '완료' : '연방 사령 센터';
          break;
        }
        case 'kill': {
          const n = this.g.players[0].kills || 0;
          progress = Math.min(1, n / o.count);
          done = n >= o.count;
          note = `${Math.min(n, o.count)} / ${o.count}`;
          break;
        }
        case 'mined': {
          const n = Math.floor(this.g.players[0].mined || 0);
          progress = Math.min(1, n / o.count);
          done = n >= o.count;
          note = `${Math.min(n, o.count)} / ${o.count}`;
          break;
        }
        case 'trained': {
          const n = this.trained[o.unit] || 0;
          progress = Math.min(1, n / o.count);
          done = n >= o.count;
          note = `${Math.min(n, o.count)} / ${o.count}`;
          break;
        }
        case 'survive': {
          progress = Math.min(1, this.t / o.seconds);
          done = this.t >= o.seconds;
          note = `${Math.floor(this.t)}초 / ${o.seconds}초`;
          break;
        }
        case 'protect': {
          done = true;
          progress = 1;
          note = '유지 중';
          break;
        }
        case 'zones': {
          let n = 0;
          for (const z of this.zones) {
            const ok = [...this.g.ents.values()].some((e) => e.owner === 0 && !e.dead && e.kind === 'building' && e.type === o.building && e.complete && Math.hypot(e.x - z.x, e.y - z.y) < 4.5 * TILE);
            z.done = ok;
            if (ok) n++;
          }
          progress = this.zones.length ? n / this.zones.length : 0;
          done = this.zones.length > 0 && n === this.zones.length;
          note = `${n} / ${this.zones.length}`;
          break;
        }
        case 'killUnit': {
          done = !!(this.omegaDone || (this.omega && !this.alive(this.omega)));
          progress = done ? 1 : 0;
          note = done ? '완료' : '오메가 변이체 생존';
          break;
        }
        case 'countArmy': {
          let n = 0;
          for (const e of this.g.ents.values()) {
            if (e.owner === 0 && !e.dead && e.kind === 'unit' && ['zergling', 'hydralisk', 'lurker', 'mutalisk', 'ultralisk'].includes(e.type)) n++;
          }
          progress = Math.min(1, n / o.count);
          done = n >= o.count;
          note = `${Math.min(n, o.count)} / ${o.count}`;
          break;
        }
        default: break;
      }
      o.done = done;
      o.progress = progress;
      o.note = note;
    }
    // 표식 완료 표시
    if (this.zones.length) this.markers.forEach((mk, i) => { if (this.zones[i]) mk.done = this.zones[i].done; });
    if (this.markers.length && this.objectives.some((o) => o.type === 'destroy')) {
      // 거점 표식은 파괴 여부로 갱신
      let k = 0;
      for (const mk of this.markers) {
        if (!mk.label.includes('거점')) continue;
        const near = (this.targets || []).filter((id) => {
          const e = this.g.get(id);
          return e && Math.hypot(e.x - mk.x, e.y - mk.y) < 5.5 * TILE;
        });
        if (near.length) mk.done = near.every((id) => !this.alive(id));
        k++;
      }
    }
  }

  win() {
    if (this.state !== 'playing') return;
    this.state = 'won';
    this.g.winner = 0;
    this.g.loser = 1;
    this.g.overFor = 0;
    this.msg(this.m.win || '작전 성공', 'good');
    this.hooks.onWin?.(this);
  }

  lose(reason) {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.g.winner = 1;
    this.g.loser = 0;
    this.g.overFor = 0;
    this.msg(reason || this.m.lose || '작전 실패', 'bad');
    this.hooks.onLose?.(this);
  }

  status() {
    return {
      title: this.m.title,
      act: this.m.act,
      no: this.m.no,
      state: this.state,
      time: this.t,
      strikeCd: this.strikeCd,
      strike: !!this.m.strike,
      objectives: this.objectives.map((o) => ({ id: o.id, text: o.text, done: o.done, progress: o.progress, note: o.note })),
    };
  }
}
