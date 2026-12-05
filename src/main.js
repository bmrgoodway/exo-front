// ===========================================================================
// EXO-FRONT — 화면 · 조작 · HUD · 온라인
// ===========================================================================
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { applyAppInfo } from './app-info.js';
import { local } from './store.js';
import { Game, TICK } from './game/engine.js';
import { AI } from './game/ai.js';
import { Renderer, View } from './game/render.js';
import { Sfx } from './game/audio.js';
import { Net, makeRoomCode } from './game/net.js';
import {
  UNITS, BUILDINGS, FACTIONS, BUILD_LIST, TRAIN_HOTKEY, ABILITIES,
  costText, DAMAGE_NAME, SIZE_NAME, TILE, isWorkerType, buildingName,
} from './game/data.js';
import { MAPS, buildMap } from './game/map.js';
import { drawIcon, drawUnit, drawBuilding, drawResIcon, factionColor } from './game/draw.js';
import { MISSIONS, ACTS, Campaign, missionById, nextMission } from './game/campaign.js';
import { initAssets, onAssetsReady } from './game/assets.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

applyAppInfo(' · 스타풍 2D RTS');

// 스프라이트 · 지형 텍스처를 미리 불러온다 (준비 전에는 벡터 아트로 그린다)
initAssets();

// ── 상태 ─────────────────────────────────────────────────────────────────
const S = {
  screen: 'menu',
  faction: local.get('faction', 'terran'),
  enemyFac: local.get('enemyFac', 'protoss'),
  mapId: local.get('mapId', 'ridge'),
  diff: local.get('diff', 'normal'),
  speed: local.get('speed', 1),
  muted: local.get('muted', false),
  game: null,
  renderer: null,
  view: null,
  ai: null,
  net: new Net(),
  role: 'solo',          // solo | host | guest
  myOwner: 0,
  selection: [],
  groups: {},
  hover: 0,
  box: null,
  dragStart: null,
  attackMode: false,
  buildMenu: false,
  placing: null,
  paused: false,
  running: false,
  over: false,
  lastT: 0,
  acc: 0,
  mouse: { x: 0, y: 0, inside: false },
  keys: new Set(),
  lastGroupKey: { k: 0, t: 0 },
  cameraKeys: { w: 0, a: 0, s: 0, d: 0 },
  alertT: 0,
  centerTarget: null,
  cmds: [],
  apm: [],
  netState: { code: '', hostFaction: 'terran', guestFaction: 'protoss', peerReady: false, mapId: 'ridge' },
  snapT: 0,
  resT: 0,
  lastCardSig: '',
  lastMini: 0,
  lastHud: 0,
  overShown: false,
  eventsSeen: 0,
  buildMeta: null,
  campaign: null,
  campaignMission: null,
  nextMission: null,
  freeCampaign: local.get('campaignFree', false),
  strikeMode: false,
  objT: 0,
};

const sfx = new Sfx();
sfx.setMuted(S.muted);

const canvas = $('#battle');
const renderer = new Renderer(canvas);
S.renderer = renderer;

// ── 메뉴 ─────────────────────────────────────────────────────────────────
function initMenu() {
  // 진영
  $$('#factionPick .faction').forEach((el) => {
    el.classList.toggle('selected', el.dataset.fac === S.faction);
    el.addEventListener('click', () => {
      S.faction = el.dataset.fac;
      local.set('faction', S.faction);
      $$('#factionPick .faction').forEach((x) => x.classList.toggle('selected', x !== el ? false : true));
      sfx.play('click');
    });
    const c = el.querySelector('canvas');
    drawFactionArt(c, el.dataset.fac);
  });
  // 전장
  const wrap = $('#mapPick');
  wrap.innerHTML = '';
  for (const m of MAPS) {
    const btn = document.createElement('button');
    btn.className = 'mapcard' + (m.id === S.mapId ? ' selected' : '');
    btn.dataset.map = m.id;
    btn.innerHTML = `<canvas width="108" height="88"></canvas>
      <div><b>${m.name}</b><small>${m.w}×${m.h} · 1v1</small>
      <p>${m.desc}</p><div class="tagrow">${m.tags.map((t) => `<span class="tag">${t}</span>`).join('')}</div></div>`;
    btn.addEventListener('click', () => {
      S.mapId = m.id;
      local.set('mapId', m.id);
      $$('#mapPick .mapcard').forEach((x) => x.classList.toggle('selected', x === btn));
      sfx.play('click');
    });
    wrap.appendChild(btn);
    drawMapPreview(btn.querySelector('canvas'), m.id);
  }
  // 난이도 / 적 / 속도
  bindSeg('#diffPick', 'diff', (v) => { S.diff = v; local.set('diff', v); });
  bindSeg('#enemyPick', 'enemy', (v) => { S.enemyFac = v; local.set('enemyFac', v); });
  bindSeg('#speedPick', 'speed', (v) => { S.speed = Number(v); local.set('speed', S.speed); });
  // 시작
  $('#btnStart').addEventListener('click', () => startSolo());
  $('#btnStart2').addEventListener('click', () => startSolo());
  $('#btnCampaign').addEventListener('click', () => openCampaign());
  $('#btnCampaignClose').addEventListener('click', () => { $('#campaignModal').hidden = true; });
  $('#btnBriefClose').addEventListener('click', () => { $('#briefModal').hidden = true; });
  $('#btnMissionStart').addEventListener('click', () => { if (S.briefMission) startCampaignMission(S.briefMission); });
  $('#btnMissionBack').addEventListener('click', () => { $('#briefModal').hidden = true; openCampaign(); });
  $('#btnHelp').addEventListener('click', () => { $('#helpModal').hidden = false; });
  $('#btnHelpClose').addEventListener('click', () => { $('#helpModal').hidden = true; });
  $('#btnOnline').addEventListener('click', () => openOnline());
  $('#btnSound').addEventListener('click', toggleSound);
  $('#btnSound2').addEventListener('click', toggleSound);
  $('#btnPause').addEventListener('click', () => setPaused(true));
  $('#btnResume').addEventListener('click', () => setPaused(false));
  $('#btnQuit').addEventListener('click', () => { if (S.game && !S.over) { S.game.winner = 1 - S.myOwner; } });
  $('#btnAgain').addEventListener('click', () => {
    if (S.campaignMission) {
      if (S.campaign?.state === 'won' && S.nextMission) { startCampaignMission(S.nextMission.id); return; }
      startCampaignMission(S.campaignMission.id);
      return;
    }
    if (S.role === 'guest') { showMenu(); } else startSolo();
  });
  $('#btnStrike').addEventListener('click', () => {
    if (!S.campaign) return;
    if (S.campaign.strikeCd > 0) { toast('아직 재충전 중입니다', 'warn'); return; }
    S.strikeMode = true;
    toast('궤도 폭격 좌표를 좌클릭하세요', 'warn');
    sfx.play('click');
  });
  $('#btnMenu').addEventListener('click', () => {
    const wasCampaign = !!S.campaignMission;
    showMenu();
    if (wasCampaign) openCampaign();
  });
  $('#heroCanvas');
  drawHero($('#heroCanvas'));
  syncSoundBtn();
  handleRoomLink();
}

function bindSeg(sel, key, cb) {
  const el = $(sel);
  if (!el) return;
  const cur = String(S[key === 'enemy' ? 'enemyFac' : key]);
  $$('button', el).forEach((b) => {
    const v = b.dataset[key] ?? b.dataset.enemy ?? b.dataset.diff ?? b.dataset.speed ?? b.dataset.fac;
    b.classList.toggle('on', v === cur);
    b.addEventListener('click', () => {
      cb(v);
      $$('button', el).forEach((x) => x.classList.toggle('on', x === b));
      sfx.play('click');
    });
  });
}

function drawFactionArt(cv, fac) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  const grd = ctx.createRadialGradient(w * 0.5, h * 0.65, 4, w * 0.5, h * 0.5, w * 0.7);
  grd.addColorStop(0, fac === 'terran' ? '#1b3a52' : fac === 'protoss' ? '#3a2f1b' : '#2e1a3a');
  grd.addColorStop(1, '#070d13');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
  const small = fac === 'terran' ? 'marine' : fac === 'protoss' ? 'zealot' : 'zergling';
  const big = fac === 'terran' ? 'tank' : fac === 'protoss' ? 'dragoon' : 'ultralisk';
  ctx.save();
  ctx.translate(w * 0.3, h * 0.62);
  ctx.scale(2.2, 2.2);
  drawUnit(ctx, { x: 0, y: 0, type: small, radius: 10, facing: -0.4, bob: 0 }, 0.6, { faction: fac, color: FAC(fac) });
  ctx.restore();
  ctx.save();
  ctx.translate(w * 0.68, h * 0.5);
  ctx.scale(1.25, 1.25);
  drawUnit(ctx, { x: 0, y: 0, type: big, radius: 14, facing: 0.5, bob: 0 }, 0.9, { faction: fac, color: FAC(fac) });
  ctx.restore();
}
function FAC(fac) { return FACTIONS[fac]?.color2 || '#9fe0ff'; }

function drawMapPreview(cv, id) {
  const m = buildMap(id);
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#070d13'; ctx.fillRect(0, 0, w, h);
  const sx = w / m.w, sy = h / m.h;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const hgt = m.height[y * m.w + x];
    ctx.fillStyle = hgt === 0 ? '#16232f' : hgt === 1 ? '#355064' : hgt === 2 ? '#4a6a85' : '#0c141c';
    ctx.fillRect(x * sx, y * sy, sx + 0.5, sy + 0.5);
  }
  for (const r of m.resources) {
    ctx.fillStyle = r.kind === 'geyser' ? '#ffb03a' : '#5fd8ff';
    ctx.fillRect(r.tx * sx - 1, r.ty * sy - 1, 2.6, 2.6);
  }
  for (const s0 of m.starts) {
    ctx.strokeStyle = '#5dffa8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(s0.tx * sx, s0.ty * sy, 5, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawHero(cv) {
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  // 배경 전장
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0a1826'); g.addColorStop(1, '#050a0f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(18, 24, w - 36, h - 48); ctx.clip();
  // 지형
  ctx.fillStyle = '#1a2c3c'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#243d51';
  ctx.beginPath(); ctx.moveTo(0, h * 0.62); ctx.lineTo(w * 0.35, h * 0.5); ctx.lineTo(w * 0.62, h * 0.66); ctx.lineTo(w, h * 0.52); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2f4e66';
  ctx.beginPath(); ctx.moveTo(0, h * 0.62); ctx.lineTo(w * 0.35, h * 0.5); ctx.lineTo(w * 0.62, h * 0.66); ctx.lineTo(0, h * 0.8); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(120,190,230,${0.03 + (i % 4) * 0.012})`;
    ctx.fillRect((i * 97) % w, (i * 53) % h, 30, 2);
  }
  // 안개
  const fog = ctx.createRadialGradient(w * 0.55, h * 0.5, 40, w * 0.55, h * 0.5, w * 0.6);
  fog.addColorStop(0, 'rgba(4,10,16,0)'); fog.addColorStop(1, 'rgba(4,10,16,0.85)');
  ctx.fillStyle = fog; ctx.fillRect(0, 0, w, h);
  // 기지
  ctx.save(); ctx.translate(w * 0.2, h * 0.22); ctx.scale(0.9, 0.9);
  drawBuilding(ctx, { x: 0, y: 0, type: 'cc', radius: 42, progress: 1, facing: 0, queue: [] }, 0.4, { teamColor: '#3fa9ff', faction: 'terran' });
  ctx.restore();
  ctx.save(); ctx.translate(w * 0.82, h * 0.78); ctx.scale(0.85, 0.85);
  drawBuilding(ctx, { x: 0, y: 0, type: 'nexus', radius: 44, progress: 1, facing: 0, queue: [] }, 1.2, { teamColor: '#ffb03a', faction: 'protoss' });
  ctx.restore();
  // 병력
  const units = [
    ['marine', 0.3, 0.62, -0.5], ['marine', 0.36, 0.68, -0.4], ['pyro', 0.24, 0.72, -0.3],
    ['tank', 0.4, 0.55, -0.5], ['medic', 0.3, 0.78, -0.2], ['wraith', 0.22, 0.42, -0.9],
    ['zealot', 0.7, 0.42, 2.4], ['zealot', 0.76, 0.5, 2.5], ['dragoon', 0.64, 0.34, 2.3],
    ['templar', 0.8, 0.36, 2.6], ['dt', 0.86, 0.52, 2.4], ['carrier', 0.72, 0.2, 2.5],
    ['zergling', 0.52, 0.8, -0.2], ['zergling', 0.57, 0.84, -0.1], ['hydralisk', 0.47, 0.72, -0.3],
    ['lurker', 0.6, 0.74, 0.2], ['mutalisk', 0.5, 0.34, -0.8], ['ultralisk', 0.56, 0.56, -0.4],
  ];
  for (const [type, px, py, f] of units) {
    const fac = ['zealot', 'dragoon', 'templar', 'dt', 'carrier'].includes(type) ? 'protoss'
      : ['zergling', 'hydralisk', 'lurker', 'mutalisk', 'ultralisk'].includes(type) ? 'zerg' : 'terran';
    ctx.save(); ctx.translate(w * px, h * py); ctx.scale(1.35, 1.35);
    drawUnit(ctx, { x: 0, y: 0, type, radius: UNITS[type].radius, facing: f, bob: 0, id: 2 }, 0.7 + px,
      { faction: fac, color: FACTIONS[fac].color2, teamColor: FACTIONS[fac].color });
    ctx.restore();
  }
  // 이펙트
  ctx.strokeStyle = 'rgba(150,235,255,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(w * 0.5, h * 0.55); ctx.lineTo(w * 0.57, h * 0.44); ctx.stroke();
  ctx.fillStyle = 'rgba(255,170,90,0.5)';
  ctx.beginPath(); ctx.arc(w * 0.57, h * 0.44, 12, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,255,225,0.55)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(w * 0.68, h * 0.55, 22 + i * 12, 0.4 + i, 2.4 + i); ctx.stroke();
  }
  // 스캔라인
  ctx.fillStyle = 'rgba(4,10,16,0.16)';
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
  ctx.restore();
  // 프레임
  ctx.strokeStyle = '#2a4258'; ctx.lineWidth = 1;
  ctx.strokeRect(18.5, 24.5, w - 37, h - 49);
  ctx.strokeStyle = 'rgba(95,216,255,0.5)';
  ctx.beginPath(); ctx.moveTo(18, 24); ctx.lineTo(48, 24); ctx.moveTo(18, 24); ctx.lineTo(18, 54); ctx.stroke();
}

// 에셋 준비 완료 → 메뉴 그림 · 아이콘 다시 그리기
onAssetsReady(() => {
  try {
    drawHero($('#heroCanvas'));
    drawResIcons();
    S.lastCardSig = '';
  } catch (err) { console.warn(err); }
});

function toggleSound() {
  S.muted = !S.muted;
  local.set('muted', S.muted);
  sfx.setMuted(S.muted);
  syncSoundBtn();
  if (!S.muted) sfx.play('click');
}
function syncSoundBtn() {
  $$('#btnSound, #btnSound2').forEach((b) => { b.textContent = S.muted ? '사운드 꺼짐' : '사운드 켜짐'; });
}

// ── 화면 전환 ─────────────────────────────────────────────────────────────
function showGame() {
  $('#scrMenu').hidden = true;
  $('#scrGame').hidden = false;
  document.body.classList.add('playing');
  S.screen = 'game';
  requestAnimationFrame(() => {
    renderer.resize();
    if (S.view) { S.view.setViewport(renderer.w, renderer.h); S.view.clamp(); }
  });
}
function showMenu() {
  if (S.role !== 'solo' || S.net.connected) endNet();
  S.screen = 'menu';
  S.running = false;
  S.game = null;
  S.over = false;
  S.overShown = false;
  S.ai = null;
  S.campaign = null;
  S.campaignMission = null;
  S.nextMission = null;
  S.strikeMode = false;
  S.selection = [];
  $('#scrGame').hidden = true;
  $('#scrMenu').hidden = false;
  $('#overOverlay').hidden = true;
  $('#pauseOverlay').hidden = true;
  $('#objPanel').hidden = true;
  document.body.classList.remove('playing');
  S.muted = local.get('muted', false);
  sfx.setMuted(S.muted);
  syncSoundBtn();
}

// ── 게임 시작 ─────────────────────────────────────────────────────────────
function pickEnemyFaction() {
  if (S.enemyFac === 'random') {
    const pool = ['terran', 'protoss', 'zerg'];
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return S.enemyFac;
}

function startSolo(cfg = {}) {
  const p0 = S.faction;
  const p1 = cfg.p1 || pickEnemyFaction();
  const mapId = cfg.mapId || S.mapId;
  const diff = cfg.diff || S.diff;
  const game = new Game({ mapId, p0, p1, ai: true, aiLevel: diff, mode: 'solo' });
  game.onSfx = (name) => sfx.play(name);
  S.game = game;
  S.ai = new AI(game, 1, diff);
  S.campaign = null;
  S.campaignMission = null;
  S.nextMission = null;
  S.role = 'solo';
  S.myOwner = 0;
  S.speed = cfg.speed || S.speed;
  setupGameCommon();
  bootGame();
  toast(`전투 개시 — ${FACTIONS[p0].name} vs ${FACTIONS[p1].name}`, 'good');
}

function setupGameCommon() {
  const g = S.game;
  S.view = new View(g);
  renderer.prepare(g);
  S.view.setViewport(renderer.w, renderer.h);
  const st = g.map.starts[S.myOwner];
  const cxm = g.map.w * TILE / 2, cym = g.map.h * TILE / 2;
  const ax = st.tx * TILE + 16, ay = st.ty * TILE + 16;
  const d = Math.hypot(cxm - ax, cym - ay) || 1;
  S.view.centerOn(ax + ((cxm - ax) / d) * 5 * TILE, ay + ((cym - ay) / d) * 5 * TILE);
  S.selection = [];
  S.groups = {};
  S.placing = null;
  S.buildMenu = false;
  S.attackMode = false;
  S.box = null;
  S.paused = false;
  S.over = false;
  S.overShown = false;
  S.acc = 0;
  S.lastT = performance.now();
  S.eventsSeen = 0;
  S.lastCardSig = '';
  S.apm = [];
  S.strikeMode = false;
  $('#miniTag').textContent = g.map.name;
  $('#myFac').textContent = FACTIONS[S.role === 'guest' ? g.players[1].faction : g.players[S.myOwner].faction].name;
  const myFacObj = FACTIONS[S.role === 'guest' ? g.players[1].faction : g.players[S.myOwner].faction];
  const dot = $('.res .rtag .dot');
  if (dot && myFacObj) { dot.style.background = myFacObj.color; dot.style.boxShadow = `0 0 10px ${myFacObj.color}`; }
  $('#overOverlay').hidden = true;
  $('#pauseOverlay').hidden = true;
  $('#alertBar').hidden = true;
  const again = $('#btnAgain');
  if (again) again.textContent = '한 번 더';
  const menuBtn = $('#btnMenu');
  if (menuBtn) menuBtn.textContent = '메뉴로';
  $('#objPanel').hidden = !S.campaign;
  if (S.campaign) updateObjPanel(true);
  drawResIcons();
  if (S.role === 'guest') {
    // 게스트는 스냅샷을 받아 그린다
  }
}

// ── 캠페인 ───────────────────────────────────────────────────────────────
function campaignSave() {
  const s = local.get('campaign', { cleared: [] });
  if (!s || !Array.isArray(s.cleared)) return { cleared: [] };
  return s;
}
function isCleared(id) { return campaignSave().cleared.includes(id); }
function markCleared(id) {
  const s = campaignSave();
  if (!s.cleared.includes(id)) { s.cleared.push(id); local.set('campaign', s); }
}
function campaignUnlocked(m) {
  if (S.freeCampaign) return true;
  const i = MISSIONS.findIndex((x) => x.id === m.id);
  if (i <= 0) return true;
  return isCleared(MISSIONS[i - 1].id);
}

function openCampaign() {
  renderCampaign();
  $('#campaignModal').hidden = false;
  sfx.play('click');
}

function renderCampaign() {
  const body = $('#campaignBody');
  if (!body) return;
  body.innerHTML = '';
  for (const act of ACTS) {
    const sec = document.createElement('section');
    sec.className = `act act-${act.id}`;
    sec.innerHTML = `<header><span>ACT ${act.id}</span><b>${act.name}</b><small>${act.en}</small><em>“${act.line}”</em></header>`;
    const grid = document.createElement('div');
    grid.className = 'mission-grid';
    for (const m of MISSIONS.filter((x) => x.act === act.id)) {
      const unlocked = campaignUnlocked(m);
      const cleared = isCleared(m.id);
      const card = document.createElement('button');
      card.className = `mission fac-${m.faction}${cleared ? ' cleared' : ''}${unlocked ? '' : ' locked'}`;
      card.disabled = !unlocked;
      card.innerHTML = `<span class="mno">${String(m.no).padStart(2, '0')}</span><b>${m.title}</b><small>${FACTIONS[m.faction].name} · ${MAPS.find((x) => x.id === m.mapId)?.name || ''}</small><i>${cleared ? '✓ 클리어' : unlocked ? '작전 개시 →' : '잠김'}</i>`;
      card.addEventListener('click', () => { $('#campaignModal').hidden = true; openBrief(m.id); });
      grid.appendChild(card);
    }
    sec.appendChild(grid);
    body.appendChild(sec);
  }
  const t = $('#freeToggle');
  t.checked = !!S.freeCampaign;
  t.onchange = () => { S.freeCampaign = t.checked; local.set('campaignFree', t.checked); renderCampaign(); };
}

function openBrief(id) {
  const m = missionById(id);
  if (!m) return;
  S.briefMission = id;
  $('#briefAct').textContent = `ACT ${m.act} · MISSION ${m.no} · ${FACTIONS[m.faction].name}`;
  $('#briefTitle').textContent = m.title;
  $('#briefStory').textContent = m.story;
  $('#briefObjs').innerHTML = m.objectives.map((o, i) => `<li><b>${i + 1}</b><span>${o.text}</span></li>`).join('');
  $('#briefCond').innerHTML = `<div><b>승리 조건</b>${m.win}</div><div><b>패배 조건</b>${m.lose}</div>`;
  $('#briefModal').hidden = false;
  sfx.play('click');
}

function startCampaignMission(id) {
  const m = missionById(id);
  if (!m) return;
  $('#briefModal').hidden = true;
  $('#campaignModal').hidden = true;
  const game = new Game({
    mapId: m.mapId, p0: m.faction, p1: m.enemy,
    ai: !!m.ai, aiLevel: m.diff || 'normal', mode: 'campaign',
  });
  game.missionMode = true;
  game.onSfx = (name) => sfx.play(name);
  S.game = game;
  S.role = 'solo';
  S.myOwner = 0;
  S.speed = 1;
  S.ai = m.ai ? new AI(game, 1, m.diff || 'normal') : null;
  S.campaignMission = m;
  S.nextMission = nextMission(m.id);
  S.campaign = new Campaign(game, m, {
    onMsg: (text, kind) => toast(text, kind === 'warn' ? 'warn' : kind === 'bad' ? 'bad' : kind === 'good' ? 'good' : ''),
    onWin: () => { markCleared(m.id); },
  });
  setupGameCommon();
  bootGame();
  toast(`ACT ${m.act} · ${m.no}장 — ${m.title}`, 'good');
}

function updateObjPanel(force) {
  const el = $('#objPanel');
  if (!S.campaign) { if (el) el.hidden = true; return; }
  const st = S.campaign.status();
  if (el) el.hidden = false;
  $('#objAct').textContent = `ACT ${st.act} · MISSION ${st.no}`;
  $('#objTitle').textContent = st.title;
  const list = $('#objList');
  const html = st.objectives.map((o) => `<li class="${o.done ? 'done' : ''}"><i>${o.done ? '✓' : '●'}</i><span>${o.text}</span><em>${o.note || ''}</em><b style="width:${Math.round((o.progress || 0) * 100)}%"></b></li>`).join('');
  if (list.dataset.sig !== html) { list.innerHTML = html; list.dataset.sig = html; }
  const sb = $('#btnStrike');
  if (sb) {
    sb.hidden = !st.strike;
    if (st.strike) {
      sb.disabled = st.strikeCd > 0;
      sb.innerHTML = `<canvas width="22" height="22"></canvas><span>궤도 폭격</span><small>${st.strikeCd > 0 ? `${Math.ceil(st.strikeCd)}초` : '준비'}</small>`;
      const cv = sb.querySelector('canvas');
      if (cv) drawIcon(cv.getContext('2d'), 'strike', 22);
    }
  }
}

function startSoloClearCampaign() {
  S.campaign = null;
  S.campaignMission = null;
  S.nextMission = null;
}

function bootGame() {
  showGame();
  S.running = true;
  requestAnimationFrame(loop);
  if (S.role === 'host' || S.role === 'guest') {
    // 온라인도 동일 루프
  }
}

// ── 메인 루프 ─────────────────────────────────────────────────────────────
function loop(ts) {
  if (S.screen !== 'game') return;
  requestAnimationFrame(loop);
  const dt = clamp((ts - (S.lastT || ts)) / 1000, 0, 0.12);
  S.lastT = ts;
  const g = S.game;
  if (!g) return;

  if (S.running && !S.paused && !S.over) {
    if (S.role !== 'guest') {
      S.acc += dt * S.speed;
      let steps = 0;
      while (S.acc >= TICK && steps < 8) {
        S.acc -= TICK;
        if (S.role === 'solo') S.ai?.update(TICK);
        g.update(TICK);
        if (S.campaign) S.campaign.update(TICK);
        steps++;
        if (g.winner !== null) break;
      }
      if (S.role === 'host') sendSnapshots(dt);
    }
  }
  updateCamera(dt);
  renderFrame(dt);
  handleEvents();
  updateHud(ts);
  checkOver();
}

function updateCamera(dt) {
  const v = S.view;
  if (!v) return;
  const sp = 980 * dt;
  let dx = 0, dy = 0;
  const cmdKeys = selectedEnts().some((e) => e.kind === 'unit');
  if (S.keys.has('ArrowLeft') || (!cmdKeys && S.keys.has('KeyA'))) dx -= 1;
  if (S.keys.has('ArrowRight') || S.keys.has('KeyD')) dx += 1;
  if (S.keys.has('ArrowUp') || S.keys.has('KeyW')) dy -= 1;
  if (S.keys.has('ArrowDown') || (!cmdKeys && S.keys.has('KeyS'))) dy += 1;
  if (dx || dy) { const l = Math.hypot(dx, dy); v.pan((dx / l) * sp, (dy / l) * sp); }
  // 가장자리 스크롤
  if (S.mouse.inside && !S.box) {
    const m = 6;
    if (S.mouse.x < m) v.pan(-sp, 0);
    if (S.mouse.x > renderer.w - m) v.pan(sp, 0);
    if (S.mouse.y < m) v.pan(0, -sp);
    if (S.mouse.y > renderer.h - m) v.pan(0, sp);
  }
  if (S.centerTarget) {
    v.centerOn(S.centerTarget.x, S.centerTarget.y);
    S.centerTarget = null;
  }
}

function renderFrame(dt) {
  const g = S.game;
  if (!g) return;
  const sel = S.selection.filter((id) => { const e = g.get(id); return e && !e.dead; });
  if (sel.length !== S.selection.length) S.selection = sel;
  renderer.render(g, S.view, dt, {
    selection: S.selection,
    myOwner: S.myOwner,
    ghost: S.placing ? { type: S.placing.type, tx: S.placing.tx, ty: S.placing.ty, valid: S.placing.valid, faction: g.players[S.myOwner].faction } : null,
    box: S.box ? { x0: Math.min(S.box.x0, S.box.x1), y0: Math.min(S.box.y0, S.box.y1), x1: Math.max(S.box.x0, S.box.x1), y1: Math.max(S.box.y0, S.box.y1) } : null,
  });
  // 미니맵 12fps
  const now = performance.now();
  if (now - S.lastMini > 80) {
    S.lastMini = now;
    const mc = $('#minimap');
    const ctx = mc.getContext('2d');
    renderer.drawMinimap(ctx, g, S.view, mc.width, mc.height, S.myOwner);
  }
}

// ── 이벤트 · 알림 ─────────────────────────────────────────────────────────
function handleEvents() {
  const g = S.game;
  if (!g) return;
  while (S.eventsSeen < g.events.length) {
    const e = g.events[S.eventsSeen++];
    if (e.owner !== S.myOwner) {
      if (e.type === 'aiAttack') toast('적 병력이 움직이고 있습니다', 'warn');
      continue;
    }
    if (e.type === 'alert') {
      $('#alertBar').hidden = false;
      $('#alertBar').textContent = '⚠ 기지가 공격받고 있습니다';
      S.alertT = 3.2;
      S.centerOnAlert = true;
      sfx.play('alarm' in {} ? 'alert' : 'alert');
    } else if (e.type === 'mission') {
      toast(e.text, e.kind || '');
      if (e.kind === 'bad') sfx.play('defeat');
    } else if (e.type === 'ready') {
      const nm = BUILDINGS[e.btype]?.name || '건물';
      toast(`${nm} 완성`, 'good');
      sfx.play('ready');
    } else if (e.type === 'buildingLost') {
      toast(`${BUILDINGS[e.btype]?.name || '건물'} 파괴됨`, 'bad');
    }
  }
  if (S.alertT > 0) {
    S.alertT -= 1 / 60;
    if (S.alertT <= 0) $('#alertBar').hidden = true;
  }
}

// ── HUD ──────────────────────────────────────────────────────────────────
function updateHud(ts) {
  if (ts - S.lastHud < 90) return;
  S.lastHud = ts;
  const g = S.game;
  if (!g) return;
  const p = g.players[S.myOwner];
  $('#resM').textContent = fmt(p.minerals);
  $('#resG').textContent = fmt(p.gas);
  $('#resS').textContent = `${p.supplyUsed}/${Math.min(100, p.supplyCap)}`;
  $('#clock').textContent = mmss(g.time);
  $('#apm').textContent = 'APM ' + S.apm.filter((t) => g.time - t < 60).length;
  if (S.campaign && ts - (S.lastObj || 0) > 260) { S.lastObj = ts; updateObjPanel(); }
  syncSelectionPanel();
  syncCard();
  drawPortraitNow();
}

function selectedEnts() {
  const g = S.game;
  if (!g) return [];
  return S.selection.map((id) => g.get(id)).filter((e) => e && !e.dead);
}

function syncSelectionPanel() {
  const g = S.game;
  const ents = selectedEnts();
  const name = $('#selName'), role = $('#selRole'), count = $('#selCount');
  if (!ents.length) {
    name.textContent = '선택 없음';
    count.textContent = '';
    role.textContent = '유닛이나 건물을 선택하세요';
    $('#hpBar').style.width = '0%';
    $('#shWrap').style.display = 'none';
    $('#enWrap').style.display = 'none';
    $('#hpTxt').textContent = '—';
    $('#selStats').innerHTML = '';
    $('#queue').innerHTML = '';
    return;
  }
  const first = ents[0];
  if (ents.length === 1) {
    const st = first.kind === 'building' ? BUILDINGS[first.type] : UNITS[first.type];
    name.textContent = first.kind === 'building' ? buildingName(first.type, first) : (st?.name || first.type);
    count.textContent = '';
    role.textContent = first.kind === 'building'
      ? (first.complete ? (BUILDINGS[first.type]?.desc || '') : `건설 중 ${Math.round(first.progress * 100)}%`)
      : (first.type === 'larva' && first.morph)
        ? `${UNITS[first.morph.type]?.name || ''}으로 변태 중 ${Math.round((1 - first.morph.left / first.morph.total) * 100)}%`
        : (st ? `${costText(st.cost)} · ${first.kills || 0}킬` : '');
  } else {
    const types = {};
    for (const e of ents) types[e.type] = (types[e.type] || 0) + 1;
    const main = Object.entries(types).sort((a, b) => b[1] - a[1])[0];
    name.textContent = (UNITS[main[0]] || BUILDINGS[main[0]])?.name || '부대';
    count.textContent = `${ents.length}개 선택`;
    role.textContent = Object.entries(types).slice(0, 4).map(([t, n]) => `${(UNITS[t] || BUILDINGS[t])?.name || t} ${n}`).join(' · ');
  }
  const hp = first.hp / first.hpMax;
  $('#hpBar').style.width = `${Math.max(0, Math.min(1, hp)) * 100}%`;
  $('#hpTxt').textContent = `${Math.ceil(first.hp)} / ${first.hpMax}`;
  const shMax = first.shieldMax || 0;
  $('#shWrap').style.display = shMax ? '' : 'none';
  if (shMax) {
    $('#shBar').style.width = `${Math.max(0, first.shield / shMax) * 100}%`;
    $('#shTxt').textContent = `실드 ${Math.ceil(first.shield)} / ${shMax}`;
  }
  const enMax = first.energyMax || 0;
  const showEn = first.kind === 'unit' && ['templar', 'medic', 'wraith'].includes(first.type) || (first.kind === 'unit' && (first.energy || 0) > 0 && UNITS[first.type]?.ability);
  $('#enWrap').style.display = showEn ? '' : 'none';
  if (showEn) $('#enBar').style.width = `${Math.max(0, Math.min(1, (first.energy || 0) / 200)) * 100}%`;

  // 상세 스탯
  const stats = [];
  const st = first.kind === 'building' ? BUILDINGS[first.type] : UNITS[first.type];
  if (first.kind === 'unit' && st) {
    if (first.type === 'larva') {
      stats.push('<span style="color:#c98fdc">애벌레 — 변태 대기</span>');
    } else {
      stats.push(`<span>공격 <b>${st.weapon?.dmg ? st.weapon.dmg * (st.weapon.shots || 1) : '—'}</b></span>`);
      if (st.weapon?.dmg) stats.push(`<span>${DAMAGE_NAME[st.weapon.type] || ''} · ${SIZE_NAME[first.size] || ''}</span>`);
      stats.push(`<span>방어 <b>${first.armor}</b></span>`);
      stats.push(`<span>사거리 <b>${st.weapon?.range || 0}</b></span>`);
      if (first.kills) stats.push(`<span>킬 <b>${first.kills}</b></span>`);
      if (st.supply) stats.push(`<span style="color:#9fe8ff">보급 +${st.supply}</span>`);
      if (first.sieged) stats.push('<span style="color:#ffb03a">공성 모드</span>');
      if (first.burrowed) stats.push('<span style="color:#c98fdc">잠복</span>');
      if (first.cloakOn || first.cloak === 'always') stats.push('<span style="color:#9fe8ff">은폐</span>');
    }
  } else if (first.kind === 'building') {
    stats.push(`<span>방어 <b>${first.armor}</b></span>`);
    stats.push(`<span>시야 <b>${Math.round((st?.sight || 0) / TILE)}타일</b></span>`);
    if (st?.detector) stats.push('<span style="color:#9fe8ff">탐지</span>');
    if (first.lifted) stats.push('<span style="color:#9fe8ff">이륙</span>');
    if (first.powered === false) stats.push('<span style="color:#ffb03a">동력 없음</span>');
    if (first.type === 'hatchery') stats.push(`<span style="color:#c98fdc">진화 ${['', '1단계', '레어', '하이브'][first.tier || 1]}</span>`);
    if (st?.creepRadius) stats.push('<span style="color:#c98fdc">점막 생성</span>');
  }
  $('#selStats').innerHTML = stats.join('');

  // 생산 대기열
  const q = $('#queue');
  q.innerHTML = '';
  if (first.kind === 'building' && first.queue?.length) {
    for (const item of first.queue) {
      const d = document.createElement('div');
      d.className = 'qslot';
      const c = document.createElement('canvas');
      c.width = 30; c.height = 30;
      renderer.drawUnitIcon(c.getContext('2d'), item.type, g.players[first.owner].faction, g.players[first.owner].color2);
      d.appendChild(c);
      const bar = document.createElement('i');
      bar.style.width = `${(1 - Math.max(0, item.left) / item.total) * 100}%`;
      d.appendChild(bar);
      q.appendChild(d);
    }
  }
}

let portraitT = 0;
function drawPortraitNow() {
  const now = performance.now();
  if (now - portraitT < 260) return;
  portraitT = now;
  const ents = selectedEnts();
  const cv = $('#portrait');
  const ctx = cv.getContext('2d');
  if (!ents.length) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#0a131b'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#22384a';
    ctx.beginPath(); ctx.arc(56, 60, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(40, 74); ctx.lineTo(72, 42); ctx.stroke();
    return;
  }
  const e = ents[0];
  const g = S.game;
  renderer.drawPortrait(ctx, e.type, e.kind, g.players[e.owner].faction, g.players[e.owner].color2, now / 1000);
}

// ── 커맨드 카드 ──────────────────────────────────────────────────────────
function cardSignature() {
  const ents = selectedEnts();
  const q = ents.map((e) => `${e.id}:${e.queue?.length || 0}:${e.complete ? 1 : 0}:${e.tier || 0}:${e.morph ? e.morph.type + Math.ceil(e.morph.left) : ''}:${e.burrowed ? 1 : 0}`).join(',');
  return `${ents.map((e) => e.id).join(',')}|${S.buildMenu ? 1 : 0}|${q}|${S.placing ? S.placing.type : ''}`;
}

function syncCard() {
  const sig = cardSignature();
  if (sig === S.lastCardSig) return;
  S.lastCardSig = sig;
  buildCard();
}

function buildCard() {
  const g = S.game;
  const grid = $('#cmdGrid');
  grid.innerHTML = '';
  if (!g) return;
  const ents = selectedEnts();
  const slots = new Array(9).fill(null);
  const myFac = g.players[S.myOwner].faction;
  const has = (k) => ents.some((e) => e.kind === k);

  const add = (i, entry) => { slots[i] = entry; };

  if (S.buildMenu && ents.some((e) => isWorkerType(e.type))) {
    const list = BUILD_LIST[myFac];
    list.forEach((type, i) => {
      const st = BUILDINGS[type];
      add(i, {
        kind: 'icon', icon: 'build', label: st.name, hotkey: st.hotkey,
        tip: { name: st.name, cost: costText(st.cost), desc: st.desc + (st.requires?.length ? ` (필요: ${st.requires.map((r) => BUILDINGS[r].name).join(', ')})` : '') },
        action: () => beginPlacement(type),
      });
    });
    add(8, { kind: 'icon', icon: 'back', label: '뒤로', hotkey: 'ESC', action: () => { S.buildMenu = false; S.lastCardSig = ''; buildCard(); } });
  } else if (ents.length === 1 && ents[0].kind === 'unit' && ents[0].type === 'larva') {
    const larva = ents[0];
    let li = 0;
    for (const u of BUILDINGS.hatchery.builds) {
      const us = UNITS[u];
      const block = g.techBlock(S.myOwner, u);
      add(li++, {
        kind: 'unit', type: u, label: us.name, hotkey: TRAIN_HOTKEY[u] || '',
        tip: { name: us.name, cost: costText(us.cost), desc: us.desc + (block ? ` (필요: ${block})` : '') },
        action: () => act('train', { b: larva.id, u }),
        disabled: !!block || !!larva.morph,
      });
    }
    add(8, { kind: 'icon', icon: 'cancel', label: '변태', hotkey: '', tip: { name: larva.morph ? '변태 중' : '변태 대기', cost: '', desc: larva.morph ? `${UNITS[larva.morph.type]?.name || ''}으로 변태 중입니다.` : '부화장의 애벌레를 선택해도 변태할 수 있습니다.' }, action: () => {}, disabled: true });
  } else if (ents.length === 1 && ents[0].kind === 'building' && ents[0].complete) {
    const b = ents[0];
    const st = BUILDINGS[b.type];
    let i = 0;
    for (const u of st.builds) {
      const us = UNITS[u];
      const block = g.techBlock(S.myOwner, u);
      add(i++, {
        kind: 'unit', type: u, label: us.name, hotkey: TRAIN_HOTKEY[u] || '',
        tip: { name: us.name, cost: costText(us.cost), desc: us.desc + (block ? ` (필요: ${block})` : '') },
        action: () => act('train', { b: b.id, u }),
        disabled: !!block,
      });
    }
    if (b.type === 'creepColony') {
      add(0, { kind: 'icon', icon: 'sunken', label: '가시 촉수', hotkey: 'G', tip: { name: '가시 촉수로 진화', cost: costText(BUILDINGS.sunkenColony.cost), desc: BUILDINGS.sunkenColony.desc }, action: () => act('morphColony', { b: b.id, into: 'sunkenColony' }) });
      add(1, { kind: 'icon', icon: 'spore', label: '포자 촉수', hotkey: 'P', tip: { name: '포자 촉수로 진화', cost: costText(BUILDINGS.sporeColony.cost), desc: BUILDINGS.sporeColony.desc }, action: () => act('morphColony', { b: b.id, into: 'sporeColony' }) });
    }
    if (b.type === 'hatchery') {
      const tier = b.tier || 1;
      add(7, {
        kind: 'icon', icon: 'evolve', label: tier < 2 ? '레어' : tier < 3 ? '하이브' : '완료', hotkey: 'V',
        tip: { name: tier < 2 ? '군체 레어로 진화' : '군체 하이브로 진화', cost: tier < 2 ? '미네랄 150 · 가스 100' : '미네랄 200 · 가스 150', desc: tier < 2 ? '산란 웅덩이가 필요합니다. 상위 테크와 더 넓은 점막이 열립니다.' : tier < 3 ? '첨탑이 필요합니다. 거수 동굴이 열립니다.' : '이미 최종 단계입니다.' },
        action: () => act('evolve', { b: b.id }),
        disabled: tier >= 3,
      });
    } else if (b.type === 'cc' || b.type === 'nexus' || st.builds.length) {
      add(6, { kind: 'icon', icon: 'rally', label: '집결지', hotkey: 'R', tip: { name: '집결지 지정', cost: '', desc: '새로 생산한 유닛이 모일 지점을 지정합니다. 우클릭으로도 지정할 수 있습니다.' }, action: () => { S.rallyMode = true; toast('집결지를 지정할 곳을 우클릭하세요'); } });
    }
    if (st.liftable) {
      add(7, { kind: 'icon', icon: 'lift', label: b.lifted ? '착륙' : '이륙', hotkey: 'L', tip: { name: b.lifted ? '착륙' : '건물 이륙', cost: '', desc: '건물을 띄워 이동한 뒤 다시 내릴 수 있습니다. 생산이 멈춥니다.' }, action: () => act('lift', { b: b.id }) });
    }
    add(8, { kind: 'icon', icon: 'cancel', label: '생산 취소', hotkey: 'X', tip: { name: '생산 취소', cost: '', desc: '대기열 맨 앞의 생산을 취소하고 자원을 돌려받습니다.' }, action: () => act('cancel', { b: b.id }), disabled: !b.queue?.length });
    // 생산 건물 랠리
  } else if (ents.some((e) => e.kind === 'unit')) {
    add(0, { kind: 'icon', icon: 'attack', label: '공격', hotkey: 'A', tip: { name: '어택땅', cost: '', desc: '지점으로 이동하며 적을 만나면 교전합니다. A + 좌클릭.' }, action: () => { S.attackMode = true; toast('공격할 지점을 좌클릭하세요'); } });
    add(1, { kind: 'icon', icon: 'stop', label: '정지', hotkey: 'S', tip: { name: '정지', cost: '', desc: '명령을 취소하고 제자리에 섭니다.' }, action: () => act('stop', {}) });
    add(2, { kind: 'icon', icon: 'hold', label: '홀드', hotkey: 'H', tip: { name: '홀드', cost: '', desc: '제자리를 지키며 사거리 안의 적을 공격합니다.' }, action: () => act('hold', {}) });
    add(3, { kind: 'icon', icon: 'move', label: '이동', hotkey: 'M', tip: { name: '이동', cost: '', desc: '적을 무시하고 이동합니다.' }, action: () => { S.moveMode = true; toast('이동할 지점을 좌클릭하세요'); } });
    const abilities = new Set(ents.filter((e) => e.kind === 'unit').map((e) => UNITS[e.type]?.ability).filter(Boolean));
    let slot = 4;
    for (const ab of abilities) {
      if (ab === 'heal' || ab === 'carrier') continue;
      const meta = ABILITIES[ab];
      add(slot++, {
        kind: 'icon', icon: ab, label: meta.name, hotkey: meta.hotkey,
        tip: { name: meta.name, cost: meta.energy ? `에너지 ${meta.energy}` : meta.minerals ? `미네랄 ${meta.minerals}` : '', desc: meta.desc },
        action: () => act('ability', { ability: ab, mouse: ab === 'storm' }),
        active: (ab === 'siege' && ents.some((e) => e.sieged)) || (ab === 'burrow' && ents.some((e) => e.burrowed)),
      });
    }
    if (ents.some((e) => isWorkerType(e.type))) {
      add(5, { kind: 'icon', icon: 'build', label: '건설', hotkey: 'B', tip: { name: '건설', cost: '', desc: '건물을 지을 위치를 고릅니다.' }, action: () => { S.buildMenu = true; S.lastCardSig = ''; buildCard(); } });
    }
  } else if (ents.length && ents[0].kind === 'building') {
    add(0, { kind: 'icon', icon: 'cancel', label: '건설 취소', hotkey: 'X', tip: { name: '건설 취소', cost: '', desc: '짓다 만 건물을 취소합니다.' }, action: () => act('cancelBuild', { b: ents[0].id }) });
  }

  for (let i = 0; i < 9; i++) {
    const e = slots[i];
    const btn = document.createElement('button');
    btn.className = 'cbtn' + (e ? '' : ' empty') + (e?.disabled ? ' off' : '') + (e?.active ? ' active' : '');
    if (e) {
      const c = document.createElement('canvas');
      c.width = 44; c.height = 44;
      const ctx = c.getContext('2d');
      if (e.kind === 'unit') renderer.drawUnitIcon(ctx, e.type, myFac, FACTIONS[myFac].color2);
      else drawIcon(ctx, e.icon, 44);
      btn.appendChild(c);
      if (e.label) { const l = document.createElement('span'); l.className = 'cl'; l.textContent = e.label; btn.appendChild(l); }
      if (e.hotkey) { const k = document.createElement('span'); k.className = 'hk'; k.textContent = e.hotkey; btn.appendChild(k); }
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (e.disabled) { sfx.play('error'); return; }
        e.action();
        sfx.play('click');
        S.lastCardSig = '';
      });
      btn.addEventListener('mouseenter', (ev) => showTooltip(ev, e.tip));
      btn.addEventListener('mouseleave', hideTooltip);
      btn.dataset.key = e.hotkey;
      btn.dataset.icon = e.icon || e.type;
    } else {
      btn.disabled = true;
    }
    grid.appendChild(btn);
  }
  const hint = ents.length === 1 && ents[0].kind === 'building' && !ents[0].complete
    ? '건설 중입니다. 공병을 붙여 두세요'
    : S.placing ? '좌클릭으로 건설 · 우클릭 취소' : S.attackMode ? '공격할 지점을 좌클릭' : ents.length ? '우클릭 스마트 명령 · A 어택땅' : '좌클릭 선택 · 드래그 박스';
  $('#cmdHint').textContent = hint;
  $('#cmdTop').textContent = S.buildMenu ? '건설' : ents.length === 1 && ents[0].kind === 'building' ? '생산' : '명령';
}

function showTooltip(ev, tip) {
  if (!tip) return;
  const el = $('#tooltip');
  el.innerHTML = `<b>${tip.name}</b>${tip.cost ? `<div class="cost">${tip.cost}</div>` : ''}${tip.desc ? `<div class="desc">${tip.desc}</div>` : ''}`;
  el.hidden = false;
  const r = ev.currentTarget.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8)}px`;
  el.style.top = `${Math.max(8, r.top - h - 8)}px`;
}
function hideTooltip() { $('#tooltip').hidden = true; }

// ── 명령 (호스트/솔로=직접, 게스트=전송) ────────────────────────────────
function act(kind, a = {}) {
  const g = S.game;
  if (!g) return;
  const payload = { ids: S.selection, ...a };
  if (S.role === 'guest') {
    S.net.send('cmd', { a: kind, ...payload });
    recordApm();
    return;
  }
  engineCmd(g, S.myOwner, kind, payload);
  recordApm();
}

function engineCmd(g, owner, kind, a) {
  const src = Array.isArray(a.ids) && a.ids.length ? a.ids : S.selection;
  const ids = src.filter((id) => { const e = g.get(id); return e && !e.dead && e.owner === owner; });
  switch (kind) {
    case 'move': g.issueMove(owner, ids, a.x, a.y, !!a.am); break;
    case 'attack': g.issueAttack(owner, ids, a.target); break;
    case 'gather': g.issueGather(owner, ids, a.node); break;
    case 'smart': {
      const t = a.target ? g.get(a.target) : null;
      g.issueSmart(owner, ids, t, a.x, a.y);
      break;
    }
    case 'stop': g.issueStop(owner, ids); break;
    case 'hold': g.issueHold(owner, ids); break;
    case 'build': {
      const r = g.issueBuild(owner, ids, a.type, a.tx, a.ty);
      if (!r.ok) deny(r.why);
      break;
    }
    case 'train': {
      const r = g.issueTrain(owner, a.b, a.u);
      if (!r.ok) deny(r.why);
      break;
    }
    case 'evolve': {
      const r = g.issueEvolve(owner, a.b);
      if (!r.ok) deny(r.why);
      break;
    }
    case 'morphColony': {
      const r = g.issueMorphColony(owner, a.b, a.into);
      if (!r.ok) deny(r.why);
      break;
    }
    case 'cancel': g.issueCancel(owner, a.b, 0); break;
    case 'cancelBuild': {
      const b = g.get(a.b);
      if (b && !b.complete) {
        const st = BUILDINGS[b.type];
        g.players[owner].minerals += Math.round(st.cost.m * (1 - b.progress));
        g.players[owner].gas += Math.round((st.cost.g || 0) * (1 - b.progress));
        b.dead = true;
        g.rebuildOcc();
        g.recalcSupply();
      }
      break;
    }
    case 'rally': g.issueRally(owner, ids, a.x, a.y, a.target); break;
    case 'lift': {
      const r = g.issueLift(owner, a.b);
      if (r && r.why) deny(r.why);
      break;
    }
    case 'land': g.issueLand(owner, a.b, a.tx, a.ty); break;
    case 'ability': {
      if (a.mouse) { S.pendingAbility = a.ability; toast('음파 폭풍을 내릴 지점을 좌클릭하세요'); break; }
      g.issueAbility(owner, ids, a.ability, a.x, a.y);
      break;
    }
    case 'abilityAt': g.issueAbility(owner, ids.filter((id) => g.get(id)?.type === 'templar'), a.ability, a.x, a.y); break;
    default: break;
  }
}

function deny(why) {
  if (why) toast(why, 'warn');
  sfx.play('error');
}

function recordApm() { S.apm.push(S.game?.time || 0); }

// ── 온라인 ───────────────────────────────────────────────────────────────
function openOnline() {
  $('#onlineModal').hidden = false;
  const mapSel = $('#hostMap');
  mapSel.innerHTML = MAPS.map((m, i) => `<button data-map="${m.id}" class="${m.id === S.mapId ? 'on' : ''}">${m.name}</button>`).join('');
  $$('#hostMap button').forEach((b) => b.addEventListener('click', () => {
    $$('#hostMap button').forEach((x) => x.classList.toggle('on', x === b));
    S.netState.mapId = b.dataset.map;
  }));
  S.netState.mapId = S.mapId;
  bindSeg('#hostFac', 'fac', (v) => { S.netState.hostFaction = v; });
  bindSeg('#joinFac', 'fac', (v) => { S.netState.guestFaction = v; });
  $$('#hostFac button').forEach((b) => b.classList.toggle('on', b.dataset.fac === S.netState.hostFaction));
  const jc = $('#joinCode');
  jc.addEventListener('input', () => { jc.value = jc.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });
  $('#btnHost').onclick = hostRoom;
  $('#btnJoin').onclick = joinRoom;
  $('#btnHostStart').onclick = hostStart;
  $('#btnCopy').onclick = () => {
    const inp = $('#roomLink');
    inp.select();
    try { navigator.clipboard.writeText(inp.value); toast('초대 링크를 복사했습니다', 'good'); } catch { toast('링크를 직접 복사해 주세요', 'warn'); }
  };
  $('#btnOnlineClose').onclick = () => { $('#onlineModal').hidden = true; };
  netStatus('');
}

function netStatus(msg, kind = '') {
  const el = $('#netStatus');
  el.textContent = msg;
  el.className = 'net-status ' + kind;
}

function handleRoomLink() {
  const u = new URL(location.href);
  const room = (u.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (room) {
    S.pendingRoom = room;
    setTimeout(() => {
      openOnline();
      $('#joinCode').value = room;
      netStatus(`초대 코드 ${room} — 진영을 고르고 참가하세요`);
    }, 400);
  }
}

async function hostRoom() {
  const code = makeRoomCode();
  const fac = S.netState.hostFaction;
  netStatus('방을 만드는 중…');
  try {
    await S.net.open(code, 'host', { faction: fac, mapId: S.netState.mapId }, {
      onPresence: (peers) => {
        const guest = peers.find((p) => p.role === 'guest');
        S.netState.peerReady = !!guest;
        if (guest) {
          S.netState.guestFaction = guest.faction || 'protoss';
          $('#lobbyState').textContent = `상대 입장 완료 — ${FACTIONS[S.netState.guestFaction].name}`;
          $('#btnHostStart').disabled = false;
          S.netState.mapId = guest.mapId || S.netState.mapId;
          netStatus('상대가 입장했습니다. 전투를 시작하세요.', 'ok');
          sfx.play('ready');
        } else {
          $('#lobbyState').textContent = '상대를 기다리는 중…';
          $('#btnHostStart').disabled = true;
        }
      },
      onMsg: (type, p) => {
        if (type === 'hello') netStatus(`상대 연결됨 (${FACTIONS[p.faction]?.name || p.faction})`, 'ok');
        if (type === 'cmd' && S.game && S.role === 'host') {
          try { engineCmd(S.game, 1, p.a, p); } catch { /* 잘못된 명령은 무시 */ }
        }
      },
    });
    S.role = 'host';
    S.netState.code = code;
    S.netState.hostFaction = fac;
    $('#hostRoom').hidden = false;
    $('#roomCode').textContent = code;
    const link = `${location.origin}${location.pathname}?room=${code}`;
    $('#roomLink').value = link;
    netStatus('방이 열렸습니다. 초대 링크를 보내세요.', 'ok');
  } catch (e) {
    netStatus(String(e.message || e), 'err');
    S.net.close();
  }
}

async function joinRoom() {
  const code = $('#joinCode').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) { netStatus('6자리 방 코드를 입력하세요', 'err'); return; }
  const fac = S.netState.guestFaction;
  netStatus('방에 접속하는 중…');
  try {
    await S.net.open(code, 'guest', { faction: fac, mapId: S.netState.mapId }, {
      onPresence: (peers) => {
        const host = peers.find((p) => p.role === 'host');
        if (host) {
          S.netState.hostSeen = true;
          S.netState.mapId = host.mapId || S.netState.mapId;
          S.netState.hostFaction = host.faction || 'terran';
          netStatus(`호스트 접속됨 — ${FACTIONS[host.faction]?.name || ''} · 전장 ${MAPS.find((m) => m.id === S.netState.mapId)?.name || ''}`, 'ok');
          S.net.send('hello', { faction: fac, mapId: S.netState.mapId });
        } else {
          netStatus('호스트를 찾는 중… (코드를 다시 확인하세요)', 'warn');
        }
      },
      onMsg: (type, p) => {
        if (type === 'start') startOnlineGuest(p);
        if (type === 'deny') deny(p.why);
        if (type === 'snap') {
          if (!S.game) return;
          try { S.game.applySnapshot(p.s); } catch { /* 다음 스냅샷에서 회복 */ }
        }
      },
    });
    S.role = 'guest';
    S.netState.code = code;
    S.netState.guestFaction = fac;
    if (!S.netState.hostSeen) netStatus('호스트를 기다리는 중…', 'warn');
  } catch (e) {
    netStatus(String(e.message || e), 'err');
    S.net.close();
  }
}

function hostStart() {
  if (S.role !== 'host') { netStatus('먼저 방을 만드세요', 'warn'); return; }
  const cfg = {
    mapId: S.netState.mapId,
    p0: S.netState.hostFaction,
    p1: S.netState.guestFaction,
    t: Date.now(),
  };
  S.net.send('start', cfg);
  setTimeout(() => S.net.send('start', cfg), 250);
  $('#onlineModal').hidden = true;
  toast('1v1 온라인 전투를 시작합니다', 'good');
  const game = new Game({ mapId: cfg.mapId, p0: cfg.p0, p1: cfg.p1, ai: false, mode: 'online' });
  game.onSfx = (name) => sfx.play(name);
  game.netHost = true;
  S.game = game;
  S.role = 'host';
  S.myOwner = 0;
  S.ai = null;
  setupGameCommon();
  bootGame();
}

function startOnlineGuest(cfg) {
  if (S.game) return;
  S.netState.mapId = cfg.mapId;
  const game = new Game({ mapId: cfg.mapId, p0: cfg.p0, p1: cfg.p1, guest: true, mode: 'online' });
  game.myOwner = 1;
  game.onSfx = (name) => sfx.play(name);
  S.game = game;
  S.role = 'guest';
  S.myOwner = 1;
  S.ai = null;
  setupGameCommon();
  bootGame();
  $('#onlineModal').hidden = true;
  toast('온라인 전투에 참가했습니다', 'good');
}

function sendSnapshots(dt) {
  const g = S.game;
  S.snapT += dt;
  S.resT += dt;
  if (S.snapT < 0.12) return;
  S.snapT = 0;
  const withRes = S.resT > 2;
  if (withRes) S.resT = 0;
  try { S.net.send('snap', { s: g.snapshot(withRes) }); } catch { /* noop */ }
}

function endNet() {
  try { S.net.send('bye', {}); } catch { /* noop */ }
  S.net.close();
  S.role = 'solo';
}

// ── 입력 ─────────────────────────────────────────────────────────────────
function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: ev.clientX - r.left, y: ev.clientY - r.top };
}
function worldPos(ev) {
  const p = canvasPos(ev);
  return S.view.screenToWorld(p.x, p.y);
}

function initInput() {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousemove', (ev) => {
    const p = canvasPos(ev);
    S.mouse.x = p.x; S.mouse.y = p.y; S.mouse.inside = true;
    const w = worldPos(ev);
    S.mouse.w = w;
    if (S.placing) updateGhost(w);
    if (S.box) { S.box.x1 = w.x; S.box.y1 = w.y; }
  });
  canvas.addEventListener('mouseleave', () => { S.mouse.inside = false; });
  canvas.addEventListener('mousedown', (ev) => {
    if (S.over) return;
    if (ev.button === 0) onLeftDown(ev);
    else if (ev.button === 2) onRightDown(ev);
  });
  window.addEventListener('mouseup', (ev) => onMouseUp(ev));
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const before = worldPos(ev);
    const z = clamp(S.view.zoom * (ev.deltaY > 0 ? 0.9 : 1.1), 0.55, 1.9);
    S.view.zoom = z;
    S.view.setViewport(renderer.w, renderer.h);
    const after = worldPos(ev);
    S.view.pan((before.x - after.x) * z, (before.y - after.y) * z);
    S.view.clamp();
  }, { passive: false });

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (e) => { S.keys.delete(e.code); });
  window.addEventListener('blur', () => S.keys.clear());

  // 미니맵
  const mini = $('#minimap');
  let miniDrag = false;
  const miniMove = (ev) => {
    const r = mini.getBoundingClientRect();
    const mx = (ev.clientX - r.left) / r.width;
    const my = (ev.clientY - r.top) / r.height;
    const g = S.game;
    if (!g) return;
    S.view.centerOn(clamp(mx, 0, 1) * g.map.w * TILE, clamp(my, 0, 1) * g.map.h * TILE);
  };
  mini.addEventListener('mousedown', (ev) => { miniDrag = true; miniMove(ev); ev.preventDefault(); });
  window.addEventListener('mousemove', (ev) => { if (miniDrag) miniMove(ev); });
  window.addEventListener('mouseup', () => { miniDrag = false; });

  window.addEventListener('resize', () => {
    renderer.resize();
    if (S.view) { S.view.setViewport(renderer.w, renderer.h); S.view.clamp(); }
  });
}

function updateGhost(w) {
  const type = S.placing.type;
  const n = buildFootprint(type);
  const h = Math.floor(n / 2);
  const tx = Math.floor(w.x / TILE), ty = Math.floor(w.y / TILE);
  S.placing.tx = tx; S.placing.ty = ty;
  const g = S.game;
  S.placing.valid = g.canPlace(type, S.myOwner, tx, ty);
}

function buildFootprint(type) {
  const r = BUILDINGS[type]?.radius || 20;
  return Math.max(2, Math.round((r * 2) / TILE));
}

function onLeftDown(ev) {
  const g = S.game;
  if (!g) return;
  const w = worldPos(ev);
  if (S.strikeMode) {
    const ok = S.campaign?.strike(w.x, w.y);
    S.strikeMode = false;
    if (ok) sfx.play('explosion');
    return;
  }
  if (S.pendingAbility) {
    act('abilityAt', { ability: S.pendingAbility, x: w.x, y: w.y });
    S.pendingAbility = null;
    return;
  }
  if (S.attackMode) {
    const t = entityAt(w.x, w.y, true);
    if (t && t.owner >= 0 && t.owner !== S.myOwner) act('attack', { target: t.id });
    else act('move', { ids: S.selection, x: w.x, y: w.y, am: true });
    S.attackMode = false;
    return;
  }
  if (S.moveMode) {
    act('move', { x: w.x, y: w.y });
    S.moveMode = false;
    return;
  }
  if (S.placing) {
    const { type, tx, ty } = S.placing;
    act('build', { ids: S.selection, type, tx, ty });
    if (!ev.shiftKey) { S.placing = null; S.buildMenu = false; S.lastCardSig = ''; }
    return;
  }
  if (S.rallyMode) {
    act('rally', { x: w.x, y: w.y });
    S.rallyMode = false;
    sfx.play('ack');
    return;
  }
  // 선택 시작
  S.dragStart = { x: w.x, y: w.y, sx: ev.clientX, sy: ev.clientY };
  S.box = { x0: w.x, y0: w.y, x1: w.x, y1: w.y };
  S.pendingSelect = true;
}

function onMouseUp(ev) {
  const g = S.game;
  if (!g || S.screen !== 'game') return;
  if (!S.pendingSelect) return;
  S.pendingSelect = false;
  const box = S.box;
  S.box = null;
  if (!S.dragStart) return;
  const w = worldPos(ev);
  const moved = Math.abs(ev.clientX - S.dragStart.sx) + Math.abs(ev.clientY - S.dragStart.sy);
  if (moved < 8) {
    // 클릭 선택
    const t = entityAt(w.x, w.y, false);
    if (t && t.owner === S.myOwner) {
      const now = performance.now();
      const dbl = S.lastClick && now - S.lastClick.t < 320 && S.lastClick.id === t.id;
      S.lastClick = { id: t.id, t: now };
      if (dbl && t.kind === 'unit') {
        const same = [];
        for (const e of g.ents.values()) if (e.owner === S.myOwner && e.kind === 'unit' && e.type === t.type && onScreen(e)) same.push(e.id);
        S.selection = same;
      } else if (ev.shiftKey) {
        if (!S.selection.includes(t.id)) S.selection.push(t.id);
      } else {
        S.selection = [t.id];
      }
      sfx.play('select');
    } else if (!ev.shiftKey) {
      S.selection = [];
    }
  } else {
    const list = [];
    for (const e of g.ents.values()) {
      if (e.owner !== S.myOwner || e.dead) continue;
      if (e.x >= box.x0 && e.x <= box.x1 && e.y >= box.y0 && e.y <= box.y1) list.push(e);
    }
    const units = list.filter((e) => e.kind === 'unit');
    const pick = units.length ? units : list;
    S.selection = ev.shiftKey ? [...new Set([...S.selection, ...pick.map((e) => e.id)])] : pick.map((e) => e.id);
    if (S.selection.length) sfx.play('select');
  }
  S.lastCardSig = '';
  S.dragStart = null;
}

function onScreen(e) {
  const vr = S.view.visibleRect();
  return e.x >= vr.x0 && e.x <= vr.x1 && e.y >= vr.y0 && e.y <= vr.y1;
}

function entityAt(x, y, forAttack = false) {
  const g = S.game;
  if (!g) return null;
  let best = null, bd = 1e9;
  for (const e of g.ents.values()) {
    if (e.dead || e.kind === 'resource' && !forAttack) continue;
    if (e.kind !== 'unit' && e.kind !== 'building' && e.kind !== 'resource') continue;
    if (e.owner !== S.myOwner && !g.canSeeUnit(S.myOwner, e)) continue;
    const r = (e.radius || 12) + 8;
    const d = dist(x, y, e.x, e.y);
    if (d < r && d < bd) { bd = d; best = e; }
  }
  return best;
}

function onRightDown(ev) {
  const g = S.game;
  if (!g) return;
  ev.preventDefault();
  if (S.placing) { S.placing = null; S.buildMenu = false; S.lastCardSig = ''; return; }
  if (S.rallyMode) {
    const w0 = worldPos(ev);
    act('rally', { x: w0.x, y: w0.y });
    S.rallyMode = false;
    sfx.play('ack');
    return;
  }
  S.rallyMode = false;
  S.attackMode = false;
  S.moveMode = false;
  S.pendingAbility = null;
  const w = worldPos(ev);
  const t = entityAt(w.x, w.y, true);
  if (t) act('smart', { target: t.id, x: w.x, y: w.y });
  else act('move', { x: w.x, y: w.y });
  sfx.play('ack');
}

function onKeyDown(e) {
  if (S.screen !== 'game') return;
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  S.keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.key === 'Escape') {
    if (S.placing) { S.placing = null; S.buildMenu = false; }
    else if (S.pendingAbility) S.pendingAbility = null;
    else if (S.buildMenu) { S.buildMenu = false; }
    else { S.buildMenu = false; }
    S.lastCardSig = '';
    return;
  }
  const g = S.game;
  if (!g) return;
  const k = e.key.toUpperCase();
  const ents = selectedEnts();
  const myFac = g.players[S.myOwner].faction;

  // 부대 지정/호출
  if (/^[1-9]$/.test(e.key)) {
    const n = Number(e.key);
    if (e.ctrlKey || e.metaKey) {
      S.groups[n] = [...S.selection];
      toast(`부대 ${n} 지정 (${S.selection.length})`);
    } else {
      const now = performance.now();
      const same = S.lastGroupKey.k === n && now - S.lastGroupKey.t < 400;
      S.lastGroupKey = { k: n, t: now };
      const ids = (S.groups[n] || []).filter((id) => g.get(id) && !g.get(id).dead);
      if (ids.length) {
        S.selection = ids;
        S.lastCardSig = '';
        if (same) {
          const es = ids.map((id) => g.get(id)).filter(Boolean);
          if (es.length) S.view.centerOn(es[0].x, es[0].y);
        }
        sfx.play('select');
      }
    }
    return;
  }

  if (e.code === 'Space') {
    const alertEnt = ents[0] || null;
    if (S.lastAlertPos) S.view.centerOn(S.lastAlertPos.x, S.lastAlertPos.y);
    return;
  }

  const hotkey = k;
  // 건설 메뉴
  if (hotkey === 'B' && ents.some((x) => isWorkerType(x.type))) {
    S.buildMenu = !S.buildMenu;
    S.lastCardSig = '';
    return;
  }
  if (S.buildMenu && ents.some((x) => isWorkerType(x.type))) {
    const list = BUILD_LIST[myFac];
    const found = list.find((t) => (BUILDINGS[t].hotkey || '') === hotkey);
    if (found) { beginPlacement(found); return; }
  }
  // 애벌레 변태 단축키
  if (ents.length === 1 && ents[0].type === 'larva') {
    const u = BUILDINGS.hatchery.builds.find((x) => (TRAIN_HOTKEY[x] || '') === hotkey);
    if (u) { act('train', { b: ents[0].id, u }); return; }
  }
  // 생산 단축키
  if (ents.length === 1 && ents[0].kind === 'building' && ents[0].complete) {
    const st = BUILDINGS[ents[0].type];
    const u = st.builds.find((x) => (TRAIN_HOTKEY[x] || '') === hotkey);
    if (u) { act('train', { b: ents[0].id, u }); return; }
    if (hotkey === 'V' && ents[0].type === 'hatchery') { act('evolve', { b: ents[0].id }); return; }
    if (ents[0].type === 'creepColony' && hotkey === 'G') { act('morphColony', { b: ents[0].id, into: 'sunkenColony' }); return; }
    if (ents[0].type === 'creepColony' && hotkey === 'P') { act('morphColony', { b: ents[0].id, into: 'sporeColony' }); return; }
    if (hotkey === 'L' && st.liftable) { act('lift', { b: ents[0].id }); return; }
    if (hotkey === 'R') { S.rallyMode = true; toast('집결지를 지정할 곳을 우클릭하세요'); return; }
    if (hotkey === 'X') { act('cancel', { b: ents[0].id }); return; }
  }
  // 유닛 명령
  if (ents.some((x) => x.kind === 'unit')) {
    switch (hotkey) {
      case 'A': S.attackMode = true; toast('공격할 지점을 좌클릭하세요'); return;
      case 'S': act('stop', {}); return;
      case 'H': act('hold', {}); return;
      case 'M': S.moveMode = true; toast('이동할 지점을 좌클릭하세요'); return;
      default: break;
    }
    const abilities = new Set(ents.filter((x) => x.kind === 'unit').map((x) => UNITS[x.type]?.ability).filter(Boolean));
    for (const ab of abilities) {
      const meta = ABILITIES[ab];
      if (meta.hotkey === hotkey) {
        if (ab === 'storm') { S.pendingAbility = 'storm'; toast('음파 폭풍을 내릴 지점을 좌클릭하세요'); sfx.play('click'); return; }
        act('ability', { ability: ab });
        return;
      }
    }
  }
}

function beginPlacement(type) {
  const st = BUILDINGS[type];
  const c = myFacCost(type);
  const g = S.game, p = g.players[S.myOwner];
  if (p.minerals < st.cost.m || p.gas < (st.cost.g || 0)) { deny('자원이 부족합니다'); return; }
  S.placing = { type, tx: 0, ty: 0, valid: false };
  S.buildMenu = false;
  S.lastCardSig = '';
  if (S.mouse.w) updateGhost(S.mouse.w);
  toast(`${st.name} — 놓을 위치를 좌클릭 (우클릭 취소)`);
  sfx.play('click');
}
function myFacCost(type) { return BUILDINGS[type]?.cost; }

// ── HUD 아이콘 ───────────────────────────────────────────────────────────
function drawResIcons() {
  $$('.ric').forEach((c) => {
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    drawResIcon(ctx, c.dataset.res, c.width / 2, c.height / 2, 1.1);
  });
}

// ── 토스트 ───────────────────────────────────────────────────────────────
function toast(msg, kind = '') {
  const wrap = $('#toasts');
  if (!wrap) return;
  const d = document.createElement('div');
  d.className = 'toast ' + kind;
  d.textContent = msg;
  wrap.appendChild(d);
  setTimeout(() => { d.style.opacity = '0'; d.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => d.remove(), 2600);
  while (wrap.children.length > 5) wrap.firstChild.remove();
}

// ── 일시정지 ─────────────────────────────────────────────────────────────
function setPaused(v) {
  if (!S.game || S.over) return;
  S.paused = !!v;
  const ov = $('#pauseOverlay');
  if (ov) ov.hidden = !S.paused;
  const btn = $('#btnPause');
  if (btn) btn.textContent = S.paused ? '계속하기' : '일시정지';
  if (S.paused) sfx.play('click');
}

// ── 종료 ────────────────────────────────────────────────────────────────
function checkOver() {
  const g = S.game;
  if (!g || g.winner === null || S.overShown) return;
  S.overShown = true;
  S.over = true;
  const win = g.winner === S.myOwner;
  $('#overTitle').textContent = win ? '승리' : '패배';
  $('#overTitle').style.color = win ? '#5dffa8' : '#ff7a68';
  const me = g.players[S.myOwner];
  if (S.campaignMission) {
    const m = S.campaignMission;
    $('#overTag').textContent = `ACT ${m.act} · MISSION ${m.no}`;
    $('#overDesc').textContent = win ? m.win : m.lose;
    const done = S.campaign?.objectives.filter((o) => o.done).length || 0;
    const total = S.campaign?.objectives.length || 0;
    $('#overStats').innerHTML = `
      <div><b>${mmss(g.time)}</b><span>작전 시간</span></div>
      <div><b>${done} / ${total}</b><span>목표 달성</span></div>
      <div><b>${me.kills || 0}</b><span>적 처치</span></div>`;
    const again = $('#btnAgain');
    const menuBtn = $('#btnMenu');
    if (again) again.textContent = win && S.nextMission ? '다음 미션 →' : '다시 도전';
    if (menuBtn) menuBtn.textContent = '캠페인 목록';
    setTimeout(() => { $('#overOverlay').hidden = false; }, 900);
    sfx.play(win ? 'victory' : 'defeat');
    return;
  }
  $('#overTag').textContent = S.role === 'guest' ? '1v1 ONLINE' : '전투 종료';
  const foe = g.players[1 - S.myOwner];
  $('#overDesc').textContent = win
    ? `${FACTIONS[foe?.faction]?.name || '적'}의 모든 건물을 파괴했습니다.`
    : `${FACTIONS[foe?.faction]?.name || '적'}에게 기지를 내줬습니다. 다시 도전해 보세요.`;
  const lost = foe?.kills || 0;
  $('#overStats').innerHTML = `
    <div><b>${mmss(g.time)}</b><span>전투 시간</span></div>
    <div><b>${me.kills || 0}</b><span>적 처치</span></div>
    <div><b>${Math.max(0, me.kills - lost)}</b><span>전투 점수</span></div>`;
  setTimeout(() => { $('#overOverlay').hidden = false; }, 900);
  sfx.play(win ? 'victory' : 'defeat');
  if (S.role !== 'solo') { try { S.net.send('over', { winner: g.winner }); } catch { /* noop */ } }
}

// ── 시작 ─────────────────────────────────────────────────────────────────
initMenu();
initInput();
renderer.resize();
window.addEventListener('load', () => { renderer.resize(); });

// URL ?room= 로 들어오면 온라인 모달
if (new URL(location.href).searchParams.get('room')) handleRoomLink();

// 디버그/검증용
window.__EXO = { S, renderer, startSolo, showMenu, Game, AI, act, engineCmd, startMission: startCampaignMission, openCampaign, openBrief, updateObjPanel };
