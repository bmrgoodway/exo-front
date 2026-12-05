// ===========================================================================
// EXO-FRONT — 종족·유닛·건물 데이터
// 연방 기동대(테란 기반 · 《스타쉽 트루퍼스》 오마주)
// 에리디안 공학단(프로토스 기반 · 《프로젝트 헤일메리》 로키 오마주)
// 미믹 군체(저그 기반 · 《엣지 오브 투머로》 모티브)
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
  zerg: {
    id: 'zerg',
    name: '미믹 군체',
    en: 'MIMIC SWARM',
    motto: '기억하고, 적응하고, 다시 덮친다',
    color: '#b465ff',
    color2: '#e6c7ff',
    accent: '#7dffb0',
    desc: '부화장이 애벌레를 낳고, 애벌레가 병력으로 변태한다. 점막 위에서만 둥지를 틀고, 잠복한 러커가 땅을 찢어 적을 꿰뚫는다. 죽음에서 다시 살아나는 군체 진영.',
    mechanic: '애벌레 변태 · 점막 건설 · 생체 재생 · 잠복 매복 · 뮤탈 3연쇄',
    startBuilding: 'hatchery',
    worker: 'drone',
    supplyBuilding: 'overlord',
    mainBuilding: 'hatchery',
    gasBuilding: 'extractor',
    detector: 'sporeColony',
    creep: true,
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
  // ── 미믹 군체 ─────────────────────────────────────────────────────────
  larva: {
    name: '애벌레', en: 'LARVA', faction: 'zerg', hotkey: '',
    cost: { m: 0, g: 0, s: 0 }, hp: 40, armor: 0, size: 'small', speed: 0, sight: 128,
    radius: 9, buildTime: 0, from: 'hatchery', role: '변태 대기',
    larva: true,
    desc: '부화장이 낳는 살아 있는 씨앗. 선택해 원하는 군체 유닛으로 변태시킨다.',
  },
  drone: {
    name: '미믹 드론', en: 'M-DRONE', faction: 'zerg', hotkey: 'D',
    cost: { m: 50, g: 0, s: 1 }, hp: 45, armor: 0, size: 'small', speed: 96, sight: 232,
    radius: 8, buildTime: 12, from: 'hatchery', role: '채집·건물 변태',
    weapon: W({ dmg: 4, cd: 1.0, range: 24 }),
    desc: '점막을 훑고 미네랄을 물어 오는 일꾼. 건물을 지을 때는 자신의 몸을 구조물로 변태시켜 소모된다.',
  },
  overlord: {
    name: '오버로드', en: 'OVERLORD', faction: 'zerg', hotkey: 'O',
    cost: { m: 100, g: 0, s: 0 }, hp: 200, armor: 1, size: 'large', speed: 46, sight: 320,
    radius: 18, buildTime: 24, from: 'hatchery', role: '보급·정찰·탐지',
    air: true, detector: true, supply: 8,
    weapon: W({ dmg: 0, cd: 1, range: 0 }),
    desc: '보급 상한을 8 늘리는 부유 생체 수납고. 공중에서 군체의 눈이 되어 은폐된 적까지 드러낸다.',
  },
  zergling: {
    name: '촉수 링', en: 'TENDRIL LING', faction: 'zerg', hotkey: 'Z',
    cost: { m: 50, g: 0, s: 1 }, hp: 40, armor: 0, size: 'small', speed: 142, sight: 224,
    radius: 7, buildTime: 12, from: 'hatchery', role: '속도 근접', spawnCount: 2,
    requires: ['spawningPool'],
    weapon: W({ dmg: 5, cd: 0.42, range: 24, projectile: 'melee' }),
    desc: '애벌레 하나가 두 마리로 갈라져 나온다. 점막 위에서는 더 빠르게 달려 적의 측면을 물어뜯는다.',
  },
  hydralisk: {
    name: '히드라 스파인', en: 'HYDRA SPINE', faction: 'zerg', hotkey: 'H',
    cost: { m: 100, g: 50, s: 2 }, hp: 90, armor: 0, size: 'medium', speed: 84, sight: 264,
    radius: 10, buildTime: 20, from: 'hatchery', role: '원거리 지대공',
    requires: ['hydraliskDen'],
    weapon: W({ dmg: 12, cd: 0.9, range: 168, type: 'normal', targets: 'both', projectile: 'spine' }),
    desc: '등의 척추 발사관으로 지상과 공중을 함께 노린다. 값이 싸고 무리를 지으면 화력이 무섭다.',
  },
  lurker: {
    name: '러커', en: 'LURKER', faction: 'zerg', hotkey: 'L',
    cost: { m: 125, g: 100, s: 2 }, hp: 110, armor: 1, size: 'medium', speed: 96, sight: 256,
    radius: 11, buildTime: 24, from: 'hatchery', role: '잠복 매복',
    requires: ['hydraliskDen'],
    weapon: W({ dmg: 22, cd: 1.7, range: 210, type: 'normal', targets: 'ground', projectile: 'spike', line: 20 }),
    ability: 'burrow',
    desc: '잠복하면 땅속에서 일직선으로 가시를 솟구쳐 지상 병력을 꿰뚫는다. 이동 중에는 공격할 수 없다.',
  },
  mutalisk: {
    name: '뮤탈 윙', en: 'MUTAL WING', faction: 'zerg', hotkey: 'M',
    cost: { m: 100, g: 100, s: 2 }, hp: 100, armor: 0, size: 'small', speed: 152, sight: 288,
    radius: 10, buildTime: 22, from: 'hatchery', role: '공중 견제',
    requires: ['spire'], air: true,
    weapon: W({ dmg: 9, cd: 1.0, range: 132, type: 'normal', targets: 'both', projectile: 'glave', bounce: 2 }),
    desc: '날개에서 튕기는 글레이브를 뿌려 최대 세 대상에게 연쇄 피해를 준다. 빠른 공중 견제의 주역.',
  },
  ultralisk: {
    name: '울트라 알파', en: 'ULTRA ALPHA', faction: 'zerg', hotkey: 'U',
    cost: { m: 200, g: 150, s: 4 }, hp: 300, armor: 4, size: 'large', speed: 98, sight: 256,
    radius: 17, buildTime: 34, from: 'hatchery', role: '중장갑 돌격',
    requires: ['ultraliskCavern'],
    weapon: W({ dmg: 30, cd: 1.1, range: 40, type: 'normal', projectile: 'melee', splash: 26 }),
    desc: '카이저 칼날로 대지를 가르는 거수. 두꺼운 갑각으로 포화를 버티고 방어선을 찢어 버린다.',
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
  // ── 미믹 군체 ─────────────────────────────────────────────────────────
  hatchery: {
    ...B({ name: '군체 부화장', en: 'SWARM HATCHERY', hotkey: 'H', faction: 'zerg',
      cost: { m: 300, g: 0 }, hp: 900, armor: 1, radius: 44, sight: 320, buildTime: 50,
      supply: 10, creepRadius: 4.8, tier: 1,
      builds: ['drone', 'overlord', 'zergling', 'hydralisk', 'lurker', 'mutalisk', 'ultralisk'],
      desc: '군체의 심장. 애벌레를 낳고 자원을 수거한다. 레어·하이브로 진화하면 상위 테크가 열린다.' }),
  },
  extractor: {
    ...B({ name: '추출 구덩이', en: 'EXTRACTOR', hotkey: 'E', faction: 'zerg',
      cost: { m: 75, g: 0 }, hp: 500, armor: 1, radius: 26, sight: 224, buildTime: 18,
      onGeyser: true, desc: '가스 간헐천을 살아 있는 펌프로 감싸 가스를 빨아올린다.' }),
  },
  spawningPool: {
    ...B({ name: '산란 웅덩이', en: 'SPAWNING POOL', hotkey: 'P', faction: 'zerg',
      cost: { m: 150, g: 0 }, hp: 700, armor: 1, radius: 32, sight: 248, buildTime: 26,
      creep: true, requires: ['hatchery'],
      desc: '유전자를 끓이는 웅덩이. 촉수 링 변태가 열린다.' }),
  },
  hydraliskDen: {
    ...B({ name: '히드라 굴', en: 'HYDRA DEN', hotkey: 'D', faction: 'zerg',
      cost: { m: 150, g: 100 }, hp: 750, armor: 1, radius: 34, sight: 248, buildTime: 30,
      creep: true, requires: ['spawningPool'],
      desc: '히드라 스파인과 러커의 둥지. 원거리 군체 병력이 여기서 태어난다.' }),
  },
  spire: {
    ...B({ name: '첨탑', en: 'SPIRE', hotkey: 'S', faction: 'zerg',
      cost: { m: 200, g: 150 }, hp: 600, armor: 1, radius: 30, sight: 288, buildTime: 38,
      creep: true, requiresTier: 2,
      desc: '하늘을 찌르는 살아 있는 첨탑. 레어 이상 부화장에서 뮤탈 윙 변태가 열린다.' }),
  },
  ultraliskCavern: {
    ...B({ name: '거수 동굴', en: 'ULTRA CAVERN', hotkey: 'U', faction: 'zerg',
      cost: { m: 250, g: 200 }, hp: 800, armor: 2, radius: 38, sight: 256, buildTime: 44,
      creep: true, requiresTier: 3,
      desc: '거수 울트라 알파가 잠들어 있는 거대한 골갱이. 하이브에서만 열린다.' }),
  },
  creepColony: {
    ...B({ name: '점막 군락', en: 'CREEP COLONY', hotkey: 'C', faction: 'zerg',
      cost: { m: 75, g: 0 }, hp: 300, armor: 1, radius: 22, sight: 232, buildTime: 18,
      creep: true, creepRadius: 4.0, requires: ['hatchery'],
      desc: '점막을 넓히는 살덩이 둥지. 가시 촉수나 포자 촉수로 진화해 방어선을 만든다.' }),
  },
  sunkenColony: {
    ...B({ name: '가시 촉수', en: 'SUNKEN SPINE', hotkey: '', faction: 'zerg',
      cost: { m: 50, g: 0 }, hp: 400, armor: 2, radius: 22, sight: 288, buildTime: 0,
      creep: true, requires: ['creepColony'],
      weapon: W({ dmg: 26, cd: 0.95, range: 210, type: 'normal', targets: 'ground', projectile: 'spine' }),
      desc: '땅속에서 솟구친 긴 가시로 지상 병력을 찌른다. 점막 군락이 진화한 방어 건물.' }),
  },
  sporeColony: {
    ...B({ name: '포자 촉수', en: 'SPORE SPINE', hotkey: '', faction: 'zerg',
      cost: { m: 50, g: 0 }, hp: 350, armor: 1, radius: 22, sight: 352, buildTime: 0,
      creep: true, requires: ['creepColony'], detector: true,
      weapon: W({ dmg: 20, cd: 1.05, range: 232, type: 'explosive', targets: 'air', projectile: 'spore' }),
      desc: '포자 한 줌을 공중으로 터뜨려 비행 병력을 막고, 은폐된 적까지 드러낸다.' }),
  },
};

export const WORKER_TYPES = ['scv', 'probe', 'drone'];
export const isWorkerType = (t) => WORKER_TYPES.includes(t);
export const MAIN_TYPES = ['cc', 'nexus', 'hatchery'];
export const ZERG_NAME_BY_TIER = { 1: '군체 부화장', 2: '군체 레어', 3: '군체 하이브' };

export const ABILITIES = {
  stim: { name: '각성제', hotkey: 'T', desc: '체력 10을 대가로 10초 동안 이동 50%·공격 속도 40% 향상.', energy: 0, hp: 10 },
  siege: { name: '공성 모드', hotkey: 'E', desc: '2초 변신. 사거리 340·공격력 70 광역, 대신 이동 불가.', energy: 0 },
  cloak: { name: '은폐', hotkey: 'C', desc: '에너지를 소모해 레이더에서 사라진다. 탐지기에게는 보인다.', energy: 0, drain: 0.9 },
  mine: { name: '거미 지뢰', hotkey: 'E', desc: '미네랄 25로 지뢰를 매설한다. 적이 다가오면 폭발한다.', minerals: 25, cooldown: 6 },
  heal: { name: '치유', hotkey: '-', desc: '주변 생체 보병을 자동으로 치료한다.', energy: 0 },
  storm: { name: '음파 폭풍', hotkey: 'T', desc: '지정 지역에 4초간 음파 폭풍을 일으킨다. 총 112 피해.', energy: 75 },
  carrier: { name: '드론 사출', hotkey: '-', desc: '전투 드론을 자동으로 사출한다. 최대 8기.', energy: 0 },
  burrow: { name: '잠복', hotkey: 'B', desc: '땅속에 몸을 묻는다. 잠복 중에는 이동할 수 없지만, 원거리 직선 가시로 지상의 적을 꿰뚫는다.', energy: 0 },
};

// 건물이 짓는 유닛의 단축키 (커맨드 카드 표기용)
export const TRAIN_HOTKEY = {
  scv: 'S', marine: 'A', pyro: 'F', medic: 'C', vulture: 'V', tank: 'S', goliath: 'G', wraith: 'W',
  probe: 'S', zealot: 'Z', dragoon: 'D', templar: 'T', dt: 'K', observer: 'O', carrier: 'R',
  drone: 'D', overlord: 'O', zergling: 'Z', hydralisk: 'H', lurker: 'L', mutalisk: 'M', ultralisk: 'U',
};

// 건물 표시 이름 (부화장은 진화 단계에 따라 달라진다)
export function buildingName(type, ent) {
  if (type === 'hatchery') return ZERG_NAME_BY_TIER[ent?.tier || 1] || ZERG_NAME_BY_TIER[1];
  return BUILDINGS[type]?.name || type;
}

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
  zerg: ['hatchery', 'extractor', 'spawningPool', 'hydraliskDen', 'spire', 'ultraliskCavern', 'creepColony'],
};

export const START = { minerals: 400, gas: 0, workers: 6, supplyCap: 10 };
