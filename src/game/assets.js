// ===========================================================================
// EXO-FRONT — 스프라이트 · 지형 텍스처 로딩
// Vite base('/exo-front/') 환경에서도 404 가 나지 않도록 BASE_URL 을 붙인다.
// 에셋이 준비되기 전에는 렌더러가 기존 벡터 드로잉을 그대로 사용한다.
// ===========================================================================
const BASE = import.meta.env.BASE_URL || '/';
const SPRITE_DIR = `${BASE}assets/sprites/`;
const TERRAIN_DIR = `${BASE}assets/terrain/`;

// 유닛 · 건물 · 자원 스프라이트 목록 (파일 이름 = 키)
export const SPRITE_LIST = [
  // 연방 기동대
  'scv', 'marine', 'pyro', 'medic', 'vulture', 'tank', 'tank_sieged', 'goliath', 'wraith', 'mine',
  // 에리디안 공학단
  'probe', 'zealot', 'dragoon', 'templar', 'dt', 'observer', 'carrier', 'interceptor',
  // 미믹 군체
  'larva', 'drone', 'overlord', 'zergling', 'hydralisk', 'lurker', 'mutalisk', 'ultralisk',
  // 건물
  'cc', 'depot', 'refinery', 'barracks', 'factory', 'starport', 'turret',
  'nexus', 'pylon', 'assimilator', 'gateway', 'robotics', 'stargate', 'cannon',
  'hatchery', 'hatchery2', 'hatchery3', 'extractor', 'spawningPool', 'hydraliskDen',
  'spire', 'ultraliskCavern', 'creepColony', 'sunkenColony', 'sporeColony',
  // 자원
  'mineral', 'geyser',
];

export const TERRAIN_LIST = ['dirt', 'metal', 'rock', 'creep'];

export const IMG = Object.create(null);
export const TEX = Object.create(null);
export const BB = Object.create(null); // 스프라이트별 내용 경계(0~1 비율)
export const state = { total: 0, loaded: 0, failed: [], started: false, ready: false };
const readyFns = [];
let resolveReady = null;
export const readyPromise = new Promise((res) => { resolveReady = res; });

function done() {
  if (state.ready) return;
  state.ready = true;
  while (readyFns.length) { try { readyFns.shift()(); } catch (err) { console.warn(err); } }
  resolveReady?.(state);
}

/** 에셋이 모두 준비되면(또는 이미 준비됐으면) 콜백 실행 */
export function onAssetsReady(fn) {
  if (state.ready) { fn(); return; }
  readyFns.push(fn);
}

function loadImage(src) {
  return new Promise((resolve) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => resolve(im.naturalWidth ? im : null);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

export async function initAssets() {
  if (state.started) return readyPromise;
  state.started = true;
  const jobs = [];
  for (const name of SPRITE_LIST) {
    jobs.push(loadImage(`${SPRITE_DIR}${name}.png`).then((im) => {
      if (im) IMG[name] = im; else state.failed.push(`sprites/${name}.png`);
    }));
  }
  for (const name of TERRAIN_LIST) {
    jobs.push(loadImage(`${TERRAIN_DIR}${name}.jpg`).then((im) => {
      if (im) TEX[name] = im; else state.failed.push(`terrain/${name}.jpg`);
    }));
  }
  // 스프라이트 내용 경계(바닥 정렬용)
  jobs.push(fetch(`${SPRITE_DIR}index.json`).then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (j) for (const [k, v] of Object.entries(j)) BB[k] = v.bb || [0, 0, 1, 1];
  }).catch(() => {}));
  state.total = jobs.length;
  await Promise.all(jobs.map((p) => p.then(() => { state.loaded++; })));
  if (state.failed.length) console.warn('[exo-front] 에셋 누락:', state.failed);
  done();
  return readyPromise;
}

/** 로딩된 스프라이트(없으면 null → 벡터 드로잉 폴백) */
export function sprite(name) {
  const im = IMG[name];
  return im && im.naturalWidth ? im : null;
}
export function hasSprite(name) { return !!sprite(name); }
export function bbox(name) { return BB[name] || [0.02, 0.02, 0.98, 0.98]; }

export function tex(name) {
  const im = TEX[name];
  return im && im.naturalWidth ? im : null;
}
