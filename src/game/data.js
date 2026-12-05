// ===========================================================================
// EXO-FRONT — 종족·유닛·건물 데이터
// 연방 기동대(테란 기반 · 《스타쉽 트루퍼스》 오마주)
// 에리디안 공학단(프로토스 기반 · 《프로젝트 헤일메리》 로키 오마주)
// ===========================================================================

export const TILE = 32;

// 상성: 공격 형태 × 대상 크기
export const DAMAGE_TABLE = {
  normal: { small: 1, medium: 1, large: 1 },
  explosive: { small: 0.5, medium: 0.75, large: 1 },
  concussive: { small: 1, medium: 0.5, large: 0.25 },
};
export const DAMAGE_NAME = { normal: '일반형', explosive: '폭발형', concussive: '진동형' };
export const SIZE_NAME = { small: '소형', medium: '중형', large: '대형' };

export const FACTIONS = {
  terran: {
    id: 'terran',
    name: '연방 기동대',
    en: 'FEDERAL MOBILE INFANTRY',
    motto: '강하하라, 그리고 버텨라',
    color: '#4aa8ff',
    color2: '#9fe0ff',
    accent: '#ffb43a',
    desc: '공병 S-CV가 직접 짓고 고치며, 보병의 각성제와 공성 시즈탱크의 화력으로 밀어붙이는 기동 진영. 건물을 띄워 옮길 수 있습니다.',
    mechanic: '건설·수리 · 각성제 · 공성 모드 · 은폐 · 건물 이착륙',
    startBuilding: 'cc',
    worker: 'scv',
    supplyBuilding: 'depot',
    mainBuilding: 'cc',
    gasBuilding: 'refinery',
    detector: 'turret',
  },
  protoss: {
    id: 'protoss',
    name: '에리디안 공학단',
    en: 'ERIDIAN ENGINEERING CORPS',
    motto: '계산하고, 공명하고, 다시 일어나라',
    color: '#ffb43a',
    color2: '#ffe6a8',
    accent: '#67e8d0',
    desc: '제노 파일런 동력망 안에서 스스로 솟는 구조물, 자동 회복 외피 실드, 음파 폭풍. 적은 수로 정밀하게 싸우는 공학 진영.',
    mechanic: '자동 회복 실드 · 파일런 동력망 건설 · 즉시 이탈 소환 · 영구 은폐',
    startBuilding: 'nexus',
    worker: 'probe',
    supplyBuilding: 'pylon',
    mainBuilding: 'nexus',
    gasBuilding: 'assimilator',
    detector: 'cannon',
  },
};

const W = (o) => ({
  dmg: 0, shots: 1, cd: 1, range: 0, type: 'normal', targets: 'ground',
  projectile: 'bullet', splash: 0, minRange: 0, ...o,
});

export const UNITS = {
  // ── 연방 기동대 ─────────────────────────────────────────────────────────
  scv: {
    name: '공병 S-CV', en: 'S-CV ENGINEER', faction: 'terran', hotkey: 'S',
    cost: { m: 50, g: 0, s: 1 }, hp: 60, armor: 0, size: 'small', speed: 92, sight: 232,
    radius: 8, buildTime: 12, from: 'cc', role: '건설·수리·채집',
    weapon: W({ dmg: 5, cd: 1.0, range: 26, type: 'normal' }),
    desc: '직접 건물을 짓고 고치는 공병. 미네랄과 가스를 캐며, 위급하면 화염 절단기로 싸운다.',
  },
  marine: {
    name: '강하 마린', en: 'DROP MARINE', faction: 'terran', hotkey: 'A',
    cost: { m: 50, g: 0, s: 1 }, hp: 45, armor: 0, size: 'small', speed: 84, sight: 256,
    radius: 8, buildTime: 17, from: 'barracks', role: '주력 보병',
    weapon: W({ dmg: 6, cd: 0.62, range: 152, type: 'normal', projectile: 'bullet' }),
    ability: 'stim', desc: '궤도 강하로 투입되는 연방의 주력 보병. 각성제로 순간 화력을 끌어올린다.',
  },
  pyro: {
    name: '화염 파이로', en: 'PYRO TROOPER', faction: 'terran', hotkey: 'F',
    cost: { m: 50, g: 25, s: 1 }, hp: 50, armor: 1, size: 'small', speed: 82, sight: 224,
    radius: 9, buildTime: 19, from: 'barracks', role: '근접 화염',
    weapon: W({ dmg: 9, cd: 0.85, range: 62, type: 'explosive', projectile: 'flame', splash: 30 }),
    desc: '이중 화염 분사기로 뭉친 보병을 태운다. 짧은 사거리지만 광역 피해를 준다.',
  },
  medic: {
    name: '의무 메딕', en: 'FIELD MEDIC', faction: 'terran', hotkey: 'C',
    cost: { m: 50, g: 25, s: 1 }, hp: 60, armor: 0, size: 'small', speed: 90, sight: 256,
    radius: 8, buildTime: 20, from: 'barracks', role: '치유 지원',
    ability: 'heal', desc: '주변 생체 보병을 자동으로 치료한다. 전투가 길어질수록 가치가 커진다.',
    weapon: W({ dmg: 0, cd: 1, range: 0 }),
  },
  vulture: {
    name: '정찰 벌처', en: 'SCOUT VULTURE', faction: 'terran', hotkey: 'V',
    cost: { m: 75, g: 0, s: 2 }, hp: 80, armor: 0, size: 'medium', speed: 152, sight: 256,
    radius: 10, buildTime: 23, from: 'factory', role: '정찰·지뢰',
    weapon: W({ dmg: 12, cd: 1.25, range: 144, type: 'concussive', projectile: 'bullet' }),
    ability: 'mine', desc: '가장 빠른 지상 정찰병. 거미 지뢰를 매설해 길목을 막는다.',
  },
  tank: {
    name: '공성 시즈탱크', en: 'SIEGE TANK', faction: 'terran', hotkey: 'S',
    cost: { m: 150, g: 100, s: 3 }, hp: 160, armor: 1, size: 'large', speed: 64, sight: 288,
    radius: 14, buildTime: 32, from: 'factory', role: '공성 화력',
    weapon: W({ dmg: 30, cd: 1.5, range: 196, type: 'normal', projectile: 'shell' }),
    ability: 'siege', desc: '공성 모드로 전환하면 사거리와 광역 피해가 크게 늘지만 움직일 수 없다.',
  },
  goliath: {
    name: '대공 골리앗', en: 'AA GOLIATH', faction: 'terran', hotkey: 'G',
    cost: { m: 100, g: 50, s: 2 }, hp: 125, armor: 1, size: 'large', speed: 76, sight: 288,
    radius: 12, buildTime: 29, from: 'factory', role: '대공 워커',
    weapon: W({ dmg: 12, cd: 1.1, range: 152, type: 'normal', projectile: 'bullet' }),
    airWeapon: W({ dmg: 21, cd: 1.0, range: 232, type: 'explosive', targets: 'air', projectile: 'missile' }),
    desc: '두 다리로 걷는 대공 화기. 지상 화력도 무시할 수 없지만 진짜 값은 하늘을 막는 데 있다.',
  },
  wraith: {
    name: '은폐 레이스', en: 'STEALTH WRAITH', faction: 'terran', hotkey: 'W',
    cost: { m: 150, g: 100, s: 2 }, hp: 120, armor: 0, size: 'large', speed: 172, sight: 288,
    radius: 12, buildTime: 32, from: 'starport', role: '공중 은폐',
    air: true,
    weapon: W({ dmg: 20, cd: 1.15, range: 176, type: 'explosive', targets: 'both', projectile: 'laser' }),
    ability: 'cloak', desc: '은폐 장치로 레이더에 잡히지 않는다. 탐지기 앞에서는 모습이 드러난다.',
  },
  // ── 에리디안 공학단 ─────────────────────────────────────────────────────
  probe: {
    name: '탐사 프로브', en: 'SURVEY PROBE', faction: 'protoss', hotkey: 'S',
    cost: { m: 50, g: 0, s: 1 }, hp: 20, shield: 20, armor: 0, size: 'small', speed: 96, sight: 232,
    radius: 8, buildTime: 12, from: 'nexus', role: '소환·채집',
    weapon: W({ dmg: 5, cd: 1.0, range: 26 }),
    desc: '동력망에 구조물을 소환하고 즉시 빠져나온다. 구조물은 스스로 완성된다.',
  },
  zealot: {
    name: '수호 질럿', en: 'GUARDIAN ZEALOT', faction: 'protoss', hotkey: 'Z',
    cost: { m: 100, g: 0, s: 2 }, hp: 100, shield: 50, armor: 1, size: 'small', speed: 98, sight: 256,
    radius: 9, buildTime: 20, from: 'gateway', role: '주력 근접',
    weapon: W({ dmg: 8, shots: 2, cd: 0.9, range: 26, type: 'normal', projectile: 'melee' }),
    desc: '두 개의 정신 칼날로 두 번 베는 근접 전사. 실드가 회복되어 오래 버틴다.',
  },
  dragoon: {
    name: '공명 드라군', en: 'RESONANCE DRAGOON', faction: 'protoss', hotkey: 'D',
    cost: { m: 125, g: 50, s: 2 }, hp: 100, shield: 80, armor: 1, size: 'large', speed: 80, sight: 288,
    radius: 13, buildTime: 26, from: 'gateway', role: '원거리 화력',
    weapon: W({ dmg: 20, cd: 1.4, range: 192, type: 'explosive', projectile: 'arc' }),
    desc: '공명 포로 먼 곳을 두들기는 중형 워커. 폭발형 피해라 대형 목표에 강하다.',
  },
  templar: {
    name: '음파 하이템플러', en: 'PSI TEMPLAR', faction: 'protoss', hotkey: 'T',
    cost: { m: 50, g: 150, s: 2 }, hp: 40, shield: 40, armor: 0, size: 'small', speed: 72, sight: 288,
    radius: 8, buildTime: 28, from: 'gateway', role: '광역 주문',
    ability: 'storm', desc: '음파 폭풍으로 일정 지역을 삼킨다. 밀집한 보병에게 치명적이다.',
    weapon: W({ dmg: 0, cd: 1, range: 0 }),
  },
  dt: {
    name: '그림자 다크템플러', en: 'SHADOW TEMPLAR', faction: 'protoss', hotkey: 'K',
    cost: { m: 125, g: 125, s: 2 }, hp: 80, shield: 40, armor: 1, size: 'small', speed: 114, sight: 256,
    radius: 9, buildTime: 30, from: 'gateway', role: '은폐 암살',
    cloak: 'always',
    weapon: W({ dmg: 45, cd: 1.3, range: 28, type: 'normal', projectile: 'melee' }),
    desc: '영구 은폐 상태로 접근해 한 번에 베는 암살자. 탐지기 없이는 막을 수 없다.',
  },
  observer: {
    name: '관측 옵저버', en: 'OBSERVER DRONE', faction: 'protoss', hotkey: 'O',
    cost: { m: 25, g: 75, s: 1 }, hp: 40, shield: 20, armor: 0, size: 'small', speed: 144, sight: 352,
    radius: 8, buildTime: 24, from: 'robotics', role: '탐지 정찰',
    air: true, detector: true, cloak: 'always',
    desc: '은폐된 적까지 드러내는 정찰 드론. 스스로도 은폐 상태로 떠다닌다.',
  },
  carrier: {
    name: '모선 캐리어', en: 'MOTHERSHIP CARRIER', faction: 'protoss', hotkey: 'R',
    cost: { m: 350, g: 250, s: 6 }, hp: 300, shield: 150, armor: 2, size: 'large', speed: 96, sight: 320,
    radius: 20, buildTime: 55, from: 'stargate', role: '공중 주력',
    air: true, ability: 'carrier',
    weapon: W({ dmg: 0, cd: 1, range: 0 }),
    desc: '소형 드론을 사출해 꾸준히 갉아먹는 모선. 혼자서는 느리지만 무리 지으면 압도적이다.',
  },
};

// 건물
const B = (o) => ({
  cost: { m: 0, g: 0, s: 0 }, hp: 400, shield: 0, armor: 1, radius: 36, sight: 288,
  buildTime: 30, supply: 0, builds: [], requires: [], ...o,
});

export const BUILDINGS = {
  // ── 연방 ───────────────────────────────────────────────────────────────
  cc: {
    ...B({ name: '사령 센터', en: 'COMMAND CENTER', hotkey: 'C', faction: 'terran',
      cost: { m: 400, g: 0 }, hp: 500, armor: 2, radius: 42, sight: 320, buildTime: 55,
      supply: 10, builds: ['scv'], desc: '연방의 심장. 공병을 양성하고 미네랄을 수거한다.' }),
  },
  depot: {
    ...B({ name: '보급 디포', en: 'SUPPLY DEPOT', hotkey: 'D', faction: 'terran',
      cost: { m: 100, g: 0 }, hp: 400, armor: 1, radius: 24, sight: 224, buildTime: 14,
      supply: 8, liftable: true, desc: '보급 상한을 8 늘린다. 필요하면 띄워서 자리를 비켜 줄 수 있다.' }),
  },
  refinery: {
    ...B({ name: '정제소', en: 'REFINERY', hotkey: 'R', faction: 'terran',
      cost: { m: 75, g: 0 }, hp: 500, armor: 1, radius: 26, sight: 224, buildTime: 18,
      onGeyser: true, desc: '가스 간헐천 위에 지어 가스를 채취한다. 공병 3기가 최적.' }),
  },
  barracks: {
    ...B({ name: '강하 배럭', en: 'DROP BARRACKS', hotkey: 'B', faction: 'terran',
      cost: { m: 150, g: 0 }, hp: 900, armor: 1, radius: 38, sight: 288, buildTime: 28,
      builds: ['marine', 'pyro', 'medic'], requires: ['cc'], liftable: true,
      desc: '강하 마린·화염 파이로·의무 메딕을 양성한다. 띄워서 옮길 수 있다.' }),
  },
  factory: {
    ...B({ name: '팩토리', en: 'FACTORY', hotkey: 'F', faction: 'terran',
      cost: { m: 200, g: 100 }, hp: 1100, armor: 2, radius: 40, sight: 288, buildTime: 32,
      builds: ['vulture', 'tank', 'goliath'], requires: ['barracks'], liftable: true,
      desc: '벌처·시즈탱크·골리앗을 생산한다. 띄워서 옮길 수 있다.' }),
  },
  starport: {
    ...B({ name: '스타포트', en: 'STARPORT', hotkey: 'S', faction: 'terran',
      cost: { m: 150, g: 100 }, hp: 1100, armor: 2, radius: 42, sight: 320, buildTime: 32,
      builds: ['wraith'], requires: ['factory'], liftable: true,
      desc: '은폐 레이스를 생산한다. 띄워서 옮길 수 있다.' }),
  },
  turret: {
    ...B({ name: '미사일 터렛', en: 'MISSILE TURRET', hotkey: 'T', faction: 'terran',
      cost: { m: 75, g: 0 }, hp: 250, armor: 1, radius: 16, sight: 320, buildTime: 18,
      detector: true, requires: ['barracks'],
      weapon: W({ dmg: 20, cd: 0.9, range: 232, type: 'explosive', targets: 'air', projectile: 'missile' }),
      desc: '공중 목표를 요격하고 은폐된 적을 드러내는 탐지 건물.' }),
  },
  // ── 에리디안 ───────────────────────────────────────────────────────────
  nexus: {
    ...B({ name: '연결 넥서스', en: 'LINK NEXUS', hotkey: 'N', faction: 'protoss',
      cost: { m: 400, g: 0 }, hp: 500, shield: 500, armor: 1, radius: 44, sight: 320, buildTime: 55,
      supply: 10, builds: ['probe'], desc: '동력망의 중심. 프로브를 소환하고 자원을 수거한다.' }),
  },
  pylon: {
    ...B({ name: '제노 파일런', en: 'XENO PYLON', hotkey: 'P', faction: 'protoss',
      cost: { m: 100, g: 0 }, hp: 200, shield: 200, armor: 0, radius: 16, sight: 224, buildTime: 14,
      supply: 8, power: 6.5, desc: '보급을 8 늘리고 반경 6.5타일 동력망을 만든다. 구조물은 동력망 안에만 지을 수 있다.' }),
  },
  assimilator: {
    ...B({ name: '동화기', en: 'ASSIMILATOR', hotkey: 'A', faction: 'protoss',
      cost: { m: 75, g: 0 }, hp: 400, shield: 400, armor: 1, radius: 26, sight: 224, buildTime: 18,
      onGeyser: true, desc: '가스 간헐천을 동화해 가스를 뽑아낸다.' }),
  },
  gateway: {
    ...B({ name: '소환 게이트웨이', en: 'SUMMON GATEWAY', hotkey: 'G', faction: 'protoss',
      cost: { m: 150, g: 0 }, hp: 500, shield: 500, armor: 1, radius: 32, sight: 288, buildTime: 28,
      builds: ['zealot', 'dragoon', 'templar', 'dt'], requires: ['nexus'],
      desc: '질럿·드라군·하이템플러·다크템플러를 소환한다. 동력망이 필요하다.' }),
  },
  robotics: {
    ...B({ name: '로보틱스', en: 'ROBOTICS BAY', hotkey: 'R', faction: 'protoss',
      cost: { m: 200, g: 200 }, hp: 550, shield: 550, armor: 1, radius: 40, sight: 288, buildTime: 38,
      builds: ['observer'], requires: ['gateway'], desc: '관측 옵저버를 소환한다. 동력망이 필요하다.' }),
  },
  stargate: {
    ...B({ name: '스타게이트', en: 'STARGATE', hotkey: 'S', faction: 'protoss',
      cost: { m: 150, g: 150 }, hp: 600, shield: 600, armor: 1, radius: 40, sight: 320, buildTime: 38,
      builds: ['carrier'], requires: ['gateway'], desc: '모선 캐리어를 소환한다. 동력망이 필요하다.' }),
  },
  cannon: {
    ...B({ name: '포톤 캐논', en: 'PHOTON CANNON', hotkey: 'C', faction: 'protoss',
      cost: { m: 150, g: 0 }, hp: 200, shield: 200, armor: 0, radius: 16, sight: 320, buildTime: 18,
      detector: true, requires: ['pylon'],
      weapon: W({ dmg: 20, cd: 1.0, range: 232, type: 'normal', targets: 'both', projectile: 'laser' }),
      desc: '지상·공중을 함께 노리는 방어 포탑. 은폐된 적도 드러낸다.' }),
  },
};

export const ABILITIES = {
  stim: { name: '각성제', hotkey: 'T', desc: '체력 10을 대가로 10초 동안 이동 50%·공격 속도 40% 향상.', energy: 0, hp: 10 },
  siege: { name: '공성 모드', hotkey: 'E', desc: '2초 변신. 사거리 340·공격력 70 광역, 대신 이동 불가.', energy: 0 },
  cloak: { name: '은폐', hotkey: 'C', desc: '에너지를 소모해 레이더에서 사라진다. 탐지기에게는 보인다.', energy: 0, drain: 0.9 },
  mine: { name: '거미 지뢰', hotkey: 'E', desc: '미네랄 25로 지뢰를 매설한다. 적이 다가오면 폭발한다.', minerals: 25, cooldown: 6 },
  heal: { name: '치유', hotkey: '-', desc: '주변 생체 보병을 자동으로 치료한다.', energy: 0 },
  storm: { name: '음파 폭풍', hotkey: 'T', desc: '지정 지역에 4초간 음파 폭풍을 일으킨다. 총 112 피해.', energy: 75 },
  carrier: { name: '드론 사출', hotkey: '-', desc: '전투 드론을 자동으로 사출한다. 최대 8기.', energy: 0 },
};

// 건물이 짓는 유닛의 단축키 (커맨드 카드 표기용)
export const TRAIN_HOTKEY = {
  scv: 'S', marine: 'A', pyro: 'F', medic: 'C', vulture: 'V', tank: 'S', goliath: 'G', wraith: 'W',
  probe: 'S', zealot: 'Z', dragoon: 'D', templar: 'T', dt: 'K', observer: 'O', carrier: 'R',
};

export function unitStat(type) { return UNITS[type] || null; }
export function buildingStat(type) { return BUILDINGS[type] || null; }
export function costText(cost) {
  const p = [];
  if (cost.m) p.push(`미네랄 ${cost.m}`);
  if (cost.g) p.push(`가스 ${cost.g}`);
  if (cost.s) p.push(`보급 ${cost.s}`);
  return p.join(' · ');
}

// 진영별 건설 목록 (커맨드 카드 2페이지)
export const BUILD_LIST = {
  terran: ['cc', 'depot', 'refinery', 'barracks', 'factory', 'starport', 'turret'],
  protoss: ['nexus', 'pylon', 'assimilator', 'gateway', 'robotics', 'stargate', 'cannon'],
};

export const START = { minerals: 400, gas: 0, workers: 6, supplyCap: 10 };
