// ===========================================================================
// EXO-FRONT — 2D 스프라이트 · 벡터 드로잉 (유닛 · 건물 · 아이콘)
// 스프라이트가 준비되면 이미지로, 아직이면 기존 벡터 아트로 그린다.
// ===========================================================================
import { FACTIONS } from './data.js';
import { sprite, bbox } from './assets.js';

const TAU = Math.PI * 2;

export function factionColor(fac) { return FACTIONS[fac]?.color || '#4aa8ff'; }
export function ownerColor(game, owner) { return game?.players?.[owner]?.color || '#4aa8ff'; }

function poly(ctx, pts, fill, stroke, lw = 1.4) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function circle(ctx, x, y, r, fill, stroke, lw = 1.4) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function rect(ctx, x, y, w, h, fill, stroke, lw = 1.4) {
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.strokeRect(x, y, w, h); }
}

// ── 그림자 · 팀 표식 ──────────────────────────────────────────────────────
let SHADOW_TEX = null;
function shadowTex() {
  if (SHADOW_TEX) return SHADOW_TEX;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 3, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.72)');
  gr.addColorStop(0.42, 'rgba(0,0,0,0.44)');
  gr.addColorStop(0.75, 'rgba(0,0,0,0.16)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
  SHADOW_TEX = c;
  return c;
}

/** 부드러운 바닥 그림자 */
export function drawShadow(ctx, x, y, rx, ry, alpha = 1) {
  if (rx <= 0 || ry <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(shadowTex(), x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}

const GLOW_CACHE = new Map();
function glowTex(color) {
  let c = GLOW_CACHE.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  gr.addColorStop(0, color);
  gr.addColorStop(0.55, color);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
  GLOW_CACHE.set(color, c);
  return c;
}
/** 유닛이 바닥과 분리돼 보이도록 아주 옅은 팀 컬러 광 */
function teamGlow(ctx, x, y, rx, ry, color, alpha = 0.16) {
  const t = glowTex(color);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(t, x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}

function teamRing(ctx, x, y, rx, ry, color, alpha = 0.55, lw = 1.7) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = lw;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.stroke();
  ctx.restore();
}

/** 스프라이트를 '발/바닥' 기준으로 그린다. flip=-1 이면 좌우 반전. */
function drawSpriteAt(ctx, im, name, x, groundY, size, o = {}) {
  const bb = bbox(name);
  const flip = o.flip ?? 1;
  const tilt = o.tilt || 0;
  const cx = (bb[0] + bb[2]) / 2;
  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.translate(x, groundY);
  if (flip < 0) ctx.scale(-1, 1);
  if (tilt) ctx.rotate(tilt);
  ctx.drawImage(im, -cx * size, -bb[3] * size, size, size);
  ctx.restore();
}

const UNIT_SPRITE_SCALE = { // radius 배수 (시각 크기)
  ultralisk: 3.6, carrier: 4.0, overlord: 4.2, tank: 3.6, goliath: 3.6,
  lurker: 3.5, hydralisk: 3.5, mutalisk: 3.8, wraith: 3.9, observer: 3.6,
  zergling: 3.4, vulture: 3.4, larva: 3.2,
};

function unitSpriteKey(e) {
  if (e.type === 'tank' && e.sieged) return 'tank_sieged';
  return e.type;
}

// ── 유닛 ─────────────────────────────────────────────────────────────────
export function drawUnit(ctx, e, t, opts = {}) {
  const st = e.st;
  const fac = opts.faction || (st?.faction) || 'terran';
  const col = opts.color || '#4aa8ff';
  const dark = '#0b1118';
  const x = e.x, y = e.y;
  const f = e.facing || 0;
  const sel = opts.selected;
  const team = opts.teamColor || col;
  const air = !!e.air;
  const key = unitSpriteKey(e);
  const im = sprite(key);
  const moving = !!(e.path && e.path.length);
  const bob = air ? Math.sin(t * 3 + (e.bob || 0)) * 1.8 : (moving ? -Math.abs(Math.sin(t * 11 + (e.id || 0))) * 1.5 : 0);
  const cloaked = (e.cloak === 'always' || e.cloakOn) && !opts.revealed;

  if (im) {
    const s = e.radius * (UNIT_SPRITE_SCALE[e.type] ?? (air ? 4.0 : 3.4));
    const gy = y + s * 0.045;
    const lift = air ? 12 + bob : bob;
    const flip = Math.cos(f) < -0.002 ? -1 : 1;
    const tilt = Math.sin(f) * 0.07 * flip;
    // 바닥 그림자 (공중 유닛은 더 멀고 옅게)
    drawShadow(ctx, x + (air ? 7 : 2), gy + (air ? 4 : 1), s * (air ? 0.30 : 0.36), s * (air ? 0.13 : 0.17), air ? 0.45 : 0.75);
    // 팀 광 + 링 (공중 유닛은 지면에)
    teamGlow(ctx, x, gy - s * 0.30, s * 0.34, s * 0.34, team, 0.13);
    teamRing(ctx, x, gy, s * 0.27, s * 0.105, team, air ? 0.35 : 0.42, 1.4);
    // 선택 링
    if (sel) {
      ctx.save();
      ctx.strokeStyle = '#5dffa8'; ctx.lineWidth = 1.8;
      ctx.shadowColor = 'rgba(93,255,168,0.6)'; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.ellipse(x, gy, s * 0.33, s * 0.135, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    drawSpriteAt(ctx, im, key, x, gy - lift, s, { flip, tilt, alpha: cloaked ? 0.45 : 1 });
    // 착지 그림 표시 (공중 유닛)
    if (air) {
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = team;
      ctx.beginPath(); ctx.ellipse(x, gy, s * 0.2, s * 0.085, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  } else {
    // ── 벡터 폴백(에셋 로딩 전) ──
    ctx.save();
    ctx.translate(x, y);
    if (sel) {
      ctx.save();
      ctx.strokeStyle = '#5dffa8'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(0, 5, e.radius + 7, (e.radius + 7) * 0.55, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    drawShadow(ctx, 3, 6 + (air ? 10 : 0), e.radius * 1.15, e.radius * 0.7, 0.8);
    ctx.translate(0, bob);
    ctx.rotate(f);
    ctx.scale(1, 0.92);
    const art = UNIT_ART[key] || UNIT_ART[e.type];
    if (art) art(ctx, e, t, dark, team, fac, opts);
    else circle(ctx, 0, 0, e.radius, team, dark, 1.2);
    ctx.restore();
  }

  // 은폐 shimmer
  if (cloaked) {
    ctx.save();
    ctx.globalAlpha = 0.14 + Math.sin(t * 4 + x) * 0.05;
    ctx.fillStyle = '#9fe8ff';
    ctx.beginPath(); ctx.ellipse(x, y, e.radius * 1.15, e.radius * 0.85, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // 각성제
  if (e.stimT > 0) {
    ctx.strokeStyle = 'rgba(255,90,80,0.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, e.radius + 5 + Math.sin(t * 12) * 2, 0, TAU); ctx.stroke();
  }
}

const UNIT_ART = {
  // ── 연방 기동대 ────────────────────────────────────────────────────────
  scv(ctx, e, t, dark, col) {
    // 노란 공병 슈트 + 집게 팔
    poly(ctx, [[-8, -7], [4, -7], [8, -3], [8, 4], [2, 7], [-8, 6]], '#e8b13a', dark);
    rect(ctx, -3, -5, 6, 5, '#2b3947');
    rect(ctx, 3, -4, 4, 3, '#7fe3ff');
    ctx.strokeStyle = '#0b1118'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(1, 1); ctx.lineTo(9, 3); ctx.lineTo(12, 0); ctx.stroke();
    circle(ctx, 12, 0, 1.8, '#ffd166', dark, 0.8);
    // 바퀴
    rect(ctx, -7, -9, 5, 2, '#39485a');
    rect(ctx, -7, 7, 5, 2, '#39485a');
  },
  marine(ctx, e, t, dark, col) {
    // 강하 보병: 둥근 헬멧 + 라이플
    poly(ctx, [[-7, -6], [3, -7], [7, -4], [7, 3], [3, 6], [-7, 5]], col, dark);
    circle(ctx, 1, 0, 4.2, '#dfefff', dark, 1.0);
    rect(ctx, 1, -1.6, 4, 3.2, '#2bd4ff');
    rect(ctx, 2, -6.5, 3, 2.4, '#1b2836');
    rect(ctx, 2, 4.2, 3, 2.4, '#1b2836');
    ctx.strokeStyle = '#e6f4ff'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(4, 1); ctx.lineTo(13, 1); ctx.stroke();
    circle(ctx, 5, 0, 1.2, '#ffe9a8');
  },
  pyro(ctx, e, t, dark) {
    poly(ctx, [[-8, -8], [3, -8], [8, -3], [8, 4], [2, 8], [-8, 7]], '#d9682e', dark);
    circle(ctx, 0, 0, 4, '#ffd9b0', dark, 1);
    // 연료 탱크
    circle(ctx, -4, -5, 2.6, '#ffb03a', dark, 1);
    circle(ctx, -4, 5, 2.6, '#ffb03a', dark, 1);
    // 분사구
    rect(ctx, 5, -3, 6, 2, '#39485a');
    rect(ctx, 5, 1.4, 6, 2, '#39485a');
    rect(ctx, 10, -2.4, 2, 1.4, '#ff7a2f');
    rect(ctx, 10, 2, 2, 1.4, '#ff7a2f');
  },
  medic(ctx, e, t, dark) {
    poly(ctx, [[-7, -6], [3, -7], [7, -3], [7, 4], [2, 7], [-7, 6]], '#eef4f8', dark);
    rect(ctx, -2, -1.4, 5, 2.8, '#ff5b5b');
    rect(ctx, 0.6, -3.6, 1.8, 7.2, '#ff5b5b');
    rect(ctx, 4, -5, 4, 1.8, '#9ad4ff');
    circle(ctx, 0, -7.5, 1.3, '#9ad4ff', dark, 0.7);
  },
  vulture(ctx, e, t, dark) {
    poly(ctx, [[-9, -5], [6, -6], [11, 0], [6, 6], [-9, 5]], '#3f5f80', dark);
    poly(ctx, [[-4, -4], [4, -3], [6, 0], [4, 3], [-4, 4]], '#9fe0ff', dark, 1);
    rect(ctx, -6, -8, 7, 2.4, '#2b3947');
    rect(ctx, -6, 6, 7, 2.4, '#2b3947');
    rect(ctx, 2, -1.2, 8, 2.4, '#c8e6ff');
    // 추진 잔광
    circle(ctx, -9, 0, 2.4, 'rgba(120,220,255,0.55)');
  },
  tank(ctx, e, t, dark, col, fac, opts) {
    const sieged = e.sieged;
    if (sieged) {
      poly(ctx, [[-10, -10], [6, -10], [11, -5], [11, 5], [6, 10], [-10, 10]], '#5a6b3f', dark);
      rect(ctx, -8, -6, 14, 12, '#7f9460', dark, 1);
      // 긴 포신
      rect(ctx, 4, -2, 18, 4, '#3d4a33', dark, 1);
      rect(ctx, 18, -3, 4, 6, '#2a3324', dark, 1);
      circle(ctx, -2, 0, 4.5, '#a9bd83', dark, 1);
    } else {
      poly(ctx, [[-10, -8], [7, -8], [11, -4], [11, 4], [7, 8], [-10, 8]], '#5a6b3f', dark);
      // 궤도
      rect(ctx, -9, -10, 18, 3, '#2a3324');
      rect(ctx, -9, 7, 18, 3, '#2a3324');
      // 포탑
      circle(ctx, -1, 0, 5.5, '#93a86c', dark, 1.2);
      rect(ctx, 1, -2, 14, 4, '#41502f', dark, 1);
      rect(ctx, 13, -2.8, 3, 5.6, '#2a3324');
      rect(ctx, -2, -1, 3, 2, '#c8e6ff');
    }
  },
  goliath(ctx, e, t, dark, col) {
    // 이족 워커
    rect(ctx, -6, -4, 5, 3, '#2b3947');
    rect(ctx, -6, 1, 5, 3, '#2b3947');
    poly(ctx, [[-6, -7], [4, -7], [8, -3], [8, 3], [4, 7], [-6, 7]], '#4d6b8a', dark);
    // 어깨 미사일 포드
    rect(ctx, -2, -10, 6, 4, '#39485a', dark, 1);
    rect(ctx, -2, 6, 6, 4, '#39485a', dark, 1);
    circle(ctx, 1, -8, 1.2, '#ffb03a');
    circle(ctx, 1, 8, 1.2, '#ffb03a');
    circle(ctx, 1, 0, 3.6, '#dfefff', dark, 1);
    rect(ctx, 4, -1.4, 8, 2.8, '#9ad4ff', dark, 0.9);
  },
  wraith(ctx, e, t, dark, col) {
    // 쐐기형 전투기
    poly(ctx, [[-10, 0], [-3, -9], [10, -3], [13, 0], [10, 3], [-3, 9]], '#4d6b8a', dark);
    poly(ctx, [[-3, -5], [6, -2], [6, 2], [-3, 5]], '#9fe0ff', dark, 1);
    rect(ctx, -2, -1.6, 9, 3.2, '#dfefff');
    circle(ctx, -8, 0, 2.6, 'rgba(120,220,255,0.5)');
    circle(ctx, 0, 0, 1.6, '#2bd4ff');
  },
  // ── 에리디안 공학단 ────────────────────────────────────────────────────
  probe(ctx, e, t, dark) {
    circle(ctx, 0, 0, 7, '#d9b25a', dark, 1.2);
    circle(ctx, 0, 0, 4.2, '#5ce8d0', dark, 1);
    circle(ctx, 0, 0, 1.8, '#f4ffe9');
    ctx.strokeStyle = '#d9b25a'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const a = t * 2 + (i / 3) * TAU;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 7, Math.sin(a) * 7); ctx.lineTo(Math.cos(a) * 10.5, Math.sin(a) * 10.5); ctx.stroke();
    }
  },
  zealot(ctx, e, t, dark) {
    // 황금 갑옷 + 두 개의 정신 칼날
    poly(ctx, [[-8, -7], [3, -8], [8, -3], [8, 3], [3, 8], [-8, 7]], '#d9b25a', dark);
    circle(ctx, -1, 0, 4.2, '#f6e3a8', dark, 1);
    rect(ctx, -1, -1.4, 4, 2.8, '#2bd4ff');
    // 칼날
    const glow = 0.6 + Math.sin(t * 8) * 0.2;
    ctx.strokeStyle = `rgba(120,255,225,${glow})`; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(5, -4); ctx.quadraticCurveTo(15, -7, 17, -1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(5, 4); ctx.quadraticCurveTo(15, 7, 17, 1); ctx.stroke();
    rect(ctx, -6, -9, 6, 2, '#b08c3e');
    rect(ctx, -6, 7, 6, 2, '#b08c3e');
  },
  dragoon(ctx, e, t, dark) {
    // 네 발 보행 + 공명 포
    poly(ctx, [[-9, -7], [3, -8], [9, -4], [9, 4], [3, 8], [-9, 7]], '#b08c3e', dark);
    circle(ctx, -1, 0, 5.4, '#d9b25a', dark, 1.2);
    rect(ctx, 2, -2.2, 12, 4.4, '#8f6f2c', dark, 1);
    circle(ctx, 14, 0, 2.6, '#5ce8d0', dark, 1);
    for (const s of [-1, 1]) {
      ctx.strokeStyle = '#6e551f'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-4, s * 5); ctx.lineTo(-9, s * 10); ctx.stroke();
    }
  },
  templar(ctx, e, t, dark) {
    // 로브 + 에너지 아치
    poly(ctx, [[-9, -6], [4, -7], [8, 0], [4, 7], [-9, 6]], '#6b5a9a', dark);
    circle(ctx, 1, 0, 3.4, '#f6e3a8', dark, 1);
    const g = 0.55 + Math.sin(t * 5 + e.id) * 0.2;
    ctx.strokeStyle = `rgba(140,255,230,${g})`; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(2, 0, 8 + Math.sin(t * 4) * 1.5, -1.1, 1.1); ctx.stroke();
    ctx.beginPath(); ctx.arc(2, 0, 11 + Math.cos(t * 4) * 1.5, -0.9, 0.9); ctx.stroke();
  },
  dt(ctx, e, t, dark) {
    // 어두운 망토 + 초록 칼날
    poly(ctx, [[-10, -7], [3, -8], [9, 0], [3, 8], [-10, 7]], '#28323f', dark);
    poly(ctx, [[-4, -5], [4, -3], [5, 0], [4, 3], [-4, 5]], '#101820', null);
    const glow = 0.55 + Math.sin(t * 6) * 0.2;
    ctx.strokeStyle = `rgba(120,255,140,${glow})`; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(4, 2); ctx.quadraticCurveTo(14, 8, 17, 2); ctx.stroke();
    circle(ctx, 5, -2, 1.4, '#b6ffc8');
  },
  observer(ctx, e, t, dark) {
    circle(ctx, 0, 0, 5.4, '#c9d6e0', dark, 1.2);
    circle(ctx, 1, 0, 2.6, '#5ce8d0', dark, 1);
    ctx.strokeStyle = '#8fa6b8'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.stroke();
  },
  carrier(ctx, e, t, dark) {
    poly(ctx, [[-16, -9], [4, -12], [16, -4], [18, 0], [16, 4], [4, 12], [-16, 9], [-10, 0]], '#b08c3e', dark);
    poly(ctx, [[-8, -4], [6, -5], [10, 0], [6, 5], [-8, 4]], '#d9b25a', dark, 1);
    circle(ctx, 0, 0, 3.4, '#5ce8d0');
    // 격납고
    rect(ctx, -12, -5, 5, 10, '#6e551f', dark, 1);
  },
  interceptor(ctx, e, t, dark) {
    poly(ctx, [[-5, 0], [4, -3.4], [6, 0], [4, 3.4]], '#f6e3a8', dark, 0.9);
  },
  mine(ctx, e, t, dark) {
    circle(ctx, 0, 0, 6, '#2b3947', dark, 1.2);
    circle(ctx, 0, 0, 3, '#ff5b46');
    ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const a = t * 2 + (i / 3) * TAU;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 5, Math.sin(a) * 5); ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.stroke();
    }
  },
  // ── 미믹 군체 ──────────────────────────────────────────────────────────
  larva(ctx, e, t, dark) {
    // 통통한 유충
    const w = 1 + Math.sin(t * 2 + (e.bob || 0)) * 0.05;
    ctx.save(); ctx.scale(w, 2 - w);
    poly(ctx, [[-8, -5], [2, -6], [8, -3], [8, 3], [2, 6], [-8, 5], [-10, 0]], '#c9a06a', '#4a3520', 1.1);
    ctx.strokeStyle = '#7a5c33'; ctx.lineWidth = 1;
    for (let i = -1; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 4, -5); ctx.lineTo(i * 4 + 1, 5); ctx.stroke(); }
    circle(ctx, -6, 0, 2.2, '#8fe6b0', dark, 0.8);
    ctx.restore();
  },
  drone(ctx, e, t, dark, team) {
    // 점막을 기는 갑각 일꾼
    poly(ctx, [[-9, -6], [2, -8], [8, -4], [9, 0], [8, 4], [2, 8], [-9, 6], [-5, 0]], '#8a4fa3', '#2a1236', 1.2);
    poly(ctx, [[-2, -4], [5, -3], [7, 0], [5, 3], [-2, 4]], '#b77bd0', null);
    circle(ctx, 4, 0, 2.4, team, dark, 0.8);
    // 집게 다리
    ctx.strokeStyle = '#4a2458'; ctx.lineWidth = 1.8;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(-1, s * 6); ctx.lineTo(6, s * 10); ctx.lineTo(9, s * 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, s * 5); ctx.lineTo(-10, s * 9); ctx.stroke();
    }
    ctx.strokeStyle = '#e0b6ff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(13, -4); ctx.moveTo(8, 2); ctx.lineTo(13, 4); ctx.stroke();
  },
  overlord(ctx, e, t, dark, team) {
    const pulse = 1 + Math.sin(t * 1.6 + (e.bob || 0)) * 0.05;
    // 부유 주머니
    ctx.save(); ctx.scale(pulse, 2 - pulse);
    poly(ctx, [[-16, 0], [-9, -11], [4, -13], [15, -6], [17, 0], [15, 6], [4, 13], [-9, 11]], '#6c4a74', '#241028', 1.4);
    poly(ctx, [[-9, 0], [-2, -7], [8, -6], [12, 0], [8, 6], [-2, 7]], '#a97ab4', null);
    circle(ctx, 2, 0, 3.2, team, dark, 1);
    ctx.strokeStyle = '#3a1c44'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a = 0.6 + i * 0.8 + Math.sin(t + i) * 0.12;
      ctx.beginPath(); ctx.moveTo(-6, Math.sin(a) * 8); ctx.lineTo(-16, Math.sin(a) * 15); ctx.stroke();
    }
    ctx.restore();
  },
  zergling(ctx, e, t, dark, team) {
    // 네 발로 달리는 촉수 링
    const run = Math.sin(t * 16 + (e.id || 0)) * 1.4;
    poly(ctx, [[-8, -4], [1, -6], [8, -3], [9, 1], [6, 4], [-6, 4], [-9, 0]], '#9a5ab5', '#2a1236', 1.1);
    poly(ctx, [[-2, -3], [5, -2], [6, 1], [3, 3], [-3, 2]], '#c98fdc', null);
    // 앞 촉수 낫
    const sw = 0.4 + Math.sin(t * 9 + (e.id || 0)) * 0.25;
    ctx.strokeStyle = '#f0d4ff'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(6, -2); ctx.quadraticCurveTo(14, -8 * sw - 2, 17, -1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, 2); ctx.quadraticCurveTo(14, 8 * sw + 2, 17, 1); ctx.stroke();
    ctx.strokeStyle = '#5a2c6b'; ctx.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(-2 + run * s, s * 4); ctx.lineTo(-6 - run * s, s * 8); ctx.stroke();
    }
    circle(ctx, 1, 0, 1.2, team);
  },
  hydralisk(ctx, e, t, dark, team) {
    // 코브라 후드 + 척추 발사관
    poly(ctx, [[-10, -5], [0, -9], [8, -6], [10, 0], [8, 6], [0, 9], [-10, 5]], '#8a4fa3', '#2a1236', 1.2);
    poly(ctx, [[-4, -8], [6, -10], [10, -4], [4, -2]], '#b77bd0', null);
    poly(ctx, [[-4, 8], [6, 10], [10, 4], [4, 2]], '#b77bd0', null);
    circle(ctx, 2, 0, 3.4, '#7dffb0', dark, 1);
    // 발사관
    ctx.strokeStyle = '#e0b6ff'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(15, 0); ctx.stroke();
    ctx.strokeStyle = '#5a2c6b'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(9, -2.4); ctx.lineTo(14, -1); ctx.moveTo(9, 2.4); ctx.lineTo(14, 1); ctx.stroke();
    ctx.fillStyle = '#f6e3ff'; circle(ctx, 15, 0, 1.4, '#f6e3ff');
  },
  lurker(ctx, e, t, dark, team) {
    if (e.burrowed) {
      // 땅속: 흙더미와 솟구칠 준비를 하는 가시
      circle(ctx, 0, 0, 11, '#3a2a22');
      circle(ctx, 0, 0, 7, '#241610');
      ctx.strokeStyle = '#d9b6e8'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = -0.7 + i * 0.45;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 4, Math.sin(a) * 4); ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); ctx.stroke();
      }
      circle(ctx, 0, 0, 14, null, 'rgba(180,101,255,0.35)', 1);
      return;
    }
    poly(ctx, [[-13, -4], [-2, -8], [9, -6], [13, 0], [9, 6], [-2, 8], [-13, 4], [-9, 0]], '#7d4694', '#2a1236', 1.2);
    // 등 가시
    ctx.fillStyle = '#e0b6ff';
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 4;
      poly(ctx, [[x, -6], [x + 2, -11], [x + 4, -6]], '#d9b6e8', null);
    }
    circle(ctx, 6, 0, 2.6, team, dark, 0.9);
    ctx.strokeStyle = '#9a5ab5'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(-15, -7); ctx.moveTo(-10, 4); ctx.lineTo(-15, 7); ctx.stroke();
  },
  mutalisk(ctx, e, t, dark, team) {
    const flap = Math.sin(t * 10 + (e.id || 0)) * 0.5;
    ctx.save();
    ctx.rotate(flap * 0.12);
    // 박쥐 같은 날개
    poly(ctx, [[-6, -2], [2, -14], [10, -6], [12, 0]], '#6c3a80', '#241028', 1);
    poly(ctx, [[-6, 2], [2, 14], [10, 6], [12, 0]], '#6c3a80', '#241028', 1);
    ctx.restore();
    poly(ctx, [[-12, 0], [-4, -5], [8, -4], [14, 0], [8, 4], [-4, 5]], '#a663bd', '#241028', 1.2);
    poly(ctx, [[-6, 0], [0, -3], [8, 0], [0, 3]], '#d9a8ea', null);
    circle(ctx, 4, 0, 2.4, team, dark, 0.9);
    // 꼬리
    ctx.strokeStyle = '#5a2c6b'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(-18, 2); ctx.lineTo(-16, 6); ctx.stroke();
  },
  ultralisk(ctx, e, t, dark, team) {
    // 거수: 두꺼운 갑각과 카이저 칼날
    poly(ctx, [[-16, -10], [0, -14], [14, -11], [19, -4], [19, 4], [14, 11], [0, 14], [-16, 10], [-12, 0]], '#6c3a80', '#1c0c24', 1.6);
    poly(ctx, [[-6, -8], [6, -9], [12, -4], [12, 4], [6, 9], [-6, 8]], '#9a5ab5', '#2a1236', 1.2);
    circle(ctx, 4, 0, 4, team, dark, 1);
    // 칼날
    const sw = Math.sin(t * 5 + (e.id || 0)) * 0.14;
    ctx.strokeStyle = '#f0e0ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, -8); ctx.quadraticCurveTo(22, -14 + sw * 10, 27, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, 8); ctx.quadraticCurveTo(22, 14 - sw * 10, 27, 4); ctx.stroke();
    ctx.strokeStyle = '#4a2458'; ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(-2, s * 9); ctx.lineTo(-6, s * 15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, s * 8); ctx.lineTo(-14, s * 13); ctx.stroke();
    }
  },
};

// ── 건물 ─────────────────────────────────────────────────────────────────
export function drawBuilding(ctx, b, t, opts = {}) {
  const team = opts.teamColor || '#4aa8ff';
  const x = b.x, y = b.y;
  const r = b.radius || 20;
  const prog = b.progress ?? 1;
  const lift = b.lifted ? (b.alt || 0) : 0;
  const key = b.type === 'hatchery'
    ? (b.tier === 3 ? 'hatchery3' : b.tier === 2 ? 'hatchery2' : 'hatchery')
    : b.type;
  const im = sprite(key);
  const s = Math.max(44, r * 2.65);
  const gy = y + r * 0.5 - lift;

  // 그림자 (이륙하면 더 멀리, 크게)
  drawShadow(ctx, x + 5 + lift * 0.3, y + r * 0.52 + lift * 0.35, r * 1.25, r * 0.6, lift ? 0.45 : 0.85);
  // 팀 컬러 바닥 링 — 아군/적군 즉시 식별
  teamRing(ctx, x, y + r * 0.5, r * 1.04, r * 0.55, team, 0.34, Math.max(1.5, r * 0.045));
  if (opts.selected) {
    ctx.save();
    ctx.strokeStyle = '#5dffa8'; ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(93,255,168,0.55)'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.5, r * 1.16, r * 0.63, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  if (im) {
    const a = prog < 1 ? 0.4 + 0.6 * prog : 1;
    drawSpriteAt(ctx, im, key, x, gy, s, { alpha: a });
    // 팀 뱃지 (지붕 위 작은 신호등) — 멀리서도 진영이 보인다
    const bb = bbox(key);
    const topY = gy - bb[3] * s + bb[1] * s * 0.18;
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = team;
    ctx.strokeStyle = 'rgba(4,10,16,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x + s * 0.30, topY + s * 0.05, Math.max(2.4, s * 0.028), 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  } else {
    // ── 벡터 폴백 ──
    const dark = '#0b1118';
    const fac = opts.faction || 'terran';
    ctx.save();
    ctx.translate(x, y - lift);
    const art = BUILDING_ART[b.type];
    if (prog < 1) ctx.globalAlpha = 0.45 + 0.55 * prog;
    if (art) art(ctx, b, t, dark, team, fac, opts);
    else circle(ctx, 0, 0, r, '#3a4a5c', dark, 1.5);
    ctx.restore();
  }

  // 건설 중 표시
  if (prog < 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120,220,255,0.8)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 20;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.5, r * 1.1, r * 0.6, 0, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(120,220,255,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.5, r * 1.1, r * 0.6, 0, -Math.PI / 2, -Math.PI / 2 + TAU * prog); ctx.stroke();
    ctx.restore();
  }
  // 생산 대기열 진행 링
  if (b.queue?.length) {
    const q = b.queue[0];
    const p = 1 - Math.max(0, q.left) / q.total;
    const ry = r * 0.5;
    ctx.strokeStyle = 'rgba(4,10,16,0.85)'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.ellipse(x, y + ry, r * 1.02, r * 0.55, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#5dffa8'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.ellipse(x, y + ry, r * 1.02, r * 0.55, 0, -Math.PI / 2, -Math.PI / 2 + TAU * p); ctx.stroke();
  }

  // 파일런 동력 범위
  if (b.type === 'pylon' && b.complete) {
    ctx.save();
    ctx.strokeStyle = `rgba(92,232,208,${0.12 + Math.sin(t * 1.5) * 0.035})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, 6.5 * 32, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

const BUILDING_ART = {
  cc(ctx, b, t, dark, team) {
    circle(ctx, 0, 0, 40, '#46586b', dark, 2);
    circle(ctx, 0, 0, 33, '#5a7288', dark, 1.4);
    circle(ctx, 0, 0, 20, '#7b95ab', dark, 1.2);
    // 회전 레이더
    ctx.save(); ctx.rotate(t * 0.4);
    rect(ctx, -2, -3, 26, 6, '#9ad4ff', dark, 1);
    circle(ctx, 0, 0, 5, '#2bd4ff', dark, 1);
    ctx.restore();
    rect(ctx, -34, -34, 10, 10, '#2b3947');
    rect(ctx, 24, 24, 10, 10, '#2b3947');
    // 착륙 패드 표식
    ctx.strokeStyle = team; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 27, 0.4, 1.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 27, Math.PI + 0.4, Math.PI + 1.2); ctx.stroke();
    ctx.globalAlpha = 1;
  },
  depot(ctx, b, t, dark) {
    rect(ctx, -22, -18, 44, 36, '#5a7288', dark, 2);
    rect(ctx, -18, -14, 36, 12, '#6f8ca4', dark, 1);
    rect(ctx, -18, 2, 16, 12, '#3a4a5c', dark, 1);
    rect(ctx, 2, 2, 16, 12, '#3a4a5c', dark, 1);
    ctx.fillStyle = '#ffb03a';
    rect(ctx, -4, -10, 8, 3, '#ffb03a');
    rect(ctx, 14, 14, 4, 4, '#ffb03a');
  },
  refinery(ctx, b, t, dark) {
    circle(ctx, 0, 0, 25, '#3a3a44', dark, 2);
    circle(ctx, 0, 0, 18, '#2a2a33', dark, 1);
    circle(ctx, 0, 0, 11, '#5a5a68', dark, 1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + t * 0.5;
      circle(ctx, Math.cos(a) * 16, Math.sin(a) * 16, 4.2, '#ffb03a', dark, 1);
    }
    ctx.fillStyle = `rgba(255,176,58,${0.35 + Math.sin(t * 3) * 0.15})`;
    circle(ctx, 0, 0, 6, `rgba(255,176,58,${0.35 + Math.sin(t * 3) * 0.15})`);
  },
  barracks(ctx, b, t, dark, team) {
    poly(ctx, [[-34, -24], [20, -24], [32, -12], [32, 18], [20, 26], [-34, 26]], '#5a7288', dark, 2);
    rect(ctx, -26, -16, 40, 32, '#3a4a5c', dark, 1.2);
    // 강하 포드 3기
    for (let i = 0; i < 3; i++) {
      const yy = -12 + i * 12;
      circle(ctx, -6, yy, 5, '#8fa6b8', dark, 1);
      circle(ctx, -6, yy, 2.4, team);
    }
    rect(ctx, 18, -4, 10, 8, '#9ad4ff', dark, 1);
    ctx.strokeStyle = '#2b3947'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(32, -12); ctx.lineTo(38, -20); ctx.stroke();
  },
  factory(ctx, b, t, dark, team) {
    poly(ctx, [[-36, -26], [26, -26], [38, -14], [38, 20], [26, 28], [-36, 28]], '#46545e', dark, 2);
    rect(ctx, -30, -18, 52, 36, '#37444e', dark, 1.2);
    // 크레인
    ctx.save(); ctx.rotate(Math.sin(t * 0.6) * 0.6);
    rect(ctx, -6, -4, 34, 8, '#8fa6b8', dark, 1);
    circle(ctx, 0, 0, 7, '#ffb03a', dark, 1);
    ctx.restore();
    rect(ctx, 24, 12, 12, 10, team);
    // 굴뚝
    circle(ctx, -22, -20, 4, '#2b3947', dark, 1);
    ctx.fillStyle = 'rgba(180,200,215,0.25)';
    circle(ctx, -22 + Math.sin(t) * 3, -26 - (t * 8 % 14), 5, 'rgba(180,200,215,0.22)');
  },
  starport(ctx, b, t, dark, team) {
    circle(ctx, 0, 0, 40, '#37444e', dark, 2);
    circle(ctx, 0, 0, 32, '#46545e', dark, 1.4);
    ctx.strokeStyle = '#9ad4ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke();
    ctx.strokeStyle = team; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(0, 16); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = t * 0.8 + (i / 3) * TAU;
      circle(ctx, Math.cos(a) * 30, Math.sin(a) * 30, 3, '#ffb03a', dark, 0.8);
    }
  },
  turret(ctx, b, t, dark, team) {
    circle(ctx, 0, 0, 15, '#3a4a5c', dark, 2);
    circle(ctx, 0, 0, 10, '#4b6076', dark, 1.2);
    ctx.save(); ctx.rotate(b.facing || 0);
    rect(ctx, 0, -3, 17, 6, '#8fa6b8', dark, 1.2);
    rect(ctx, 14, -4, 5, 8, '#ffb03a', dark, 1);
    ctx.restore();
    circle(ctx, 0, 0, 4, team);
  },
  nexus(ctx, b, t, dark, team) {
    // 육각 링 + 중앙 크리스탈
    ctx.save();
    for (let ring = 0; ring < 2; ring++) {
      const r = 40 - ring * 9;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.08 * (ring ? -1 : 1);
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = ring ? '#5ce8d0' : '#b08c3e'; ctx.lineWidth = ring ? 2 : 3.4; ctx.stroke();
    }
    ctx.restore();
    circle(ctx, 0, 0, 18, '#2a3340', dark, 1.6);
    // 크리스탈
    const pulse = 0.6 + Math.sin(t * 2) * 0.2;
    poly(ctx, [[0, -22], [10, 0], [0, 22], [-10, 0]], `rgba(92,232,208,${pulse})`, '#d9ffe9', 1);
    poly(ctx, [[0, -22], [4, 0], [0, 22], [-4, 0]], 'rgba(255,255,255,0.75)', null);
    circle(ctx, 0, 0, 4, '#ffffff');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 0.3;
      circle(ctx, Math.cos(a) * 30, Math.sin(a) * 30, 2.2, '#5ce8d0');
    }
  },
  pylon(ctx, b, t, dark) {
    circle(ctx, 0, 0, 15, '#3a3346', dark, 2);
    const pulse = 0.65 + Math.sin(t * 2.4) * 0.2;
    poly(ctx, [[0, -16], [7, -4], [4, 12], [-4, 12], [-7, -4]], `rgba(92,232,208,${pulse})`, '#e6fff8', 1.2);
    circle(ctx, 0, -2, 4, 'rgba(255,255,255,0.9)');
    circle(ctx, 0, 0, 20, null, `rgba(92,232,208,0.35)`, 1.2);
  },
  assimilator(ctx, b, t, dark) {
    circle(ctx, 0, 0, 25, '#3a3346', dark, 2);
    circle(ctx, 0, 0, 19, '#2b2536', dark, 1);
    const pulse = 0.4 + Math.sin(t * 3) * 0.2;
    poly(ctx, [[0, -14], [10, 0], [0, 14], [-10, 0]], `rgba(92,232,208,${pulse})`, '#5ce8d0', 1.2);
    for (let i = 0; i < 3; i++) {
      const a = t * 1.2 + (i / 3) * TAU;
      circle(ctx, Math.cos(a) * 17, Math.sin(a) * 17, 3.4, '#ffb03a', dark, 1);
    }
  },
  gateway(ctx, b, t, dark, team) {
    // 아치형 소환문
    poly(ctx, [[-28, 18], [-28, -8], [0, -26], [28, -8], [28, 18]], '#6b5a3a', dark, 2);
    poly(ctx, [[-18, 12], [-18, -4], [0, -16], [18, -4], [18, 12]], '#2a3340', dark, 1.2);
    const pulse = 0.5 + Math.sin(t * 2.2) * 0.2;
    circle(ctx, 0, 0, 13, `rgba(92,232,208,${pulse})`);
    circle(ctx, 0, 0, 13, null, '#5ce8d0', 1.6);
    circle(ctx, 0, 0, 7, `rgba(255,255,255,${pulse * 0.8})`);
    rect(ctx, -28, 14, 56, 6, '#b08c3e', dark, 1);
  },
  robotics(ctx, b, t, dark) {
    circle(ctx, 0, 0, 34, '#5a4a33', dark, 2);
    circle(ctx, 0, 0, 26, '#3a3346', dark, 1.4);
    ctx.save(); ctx.rotate(t * 0.5);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      rect(ctx, Math.cos(a) * 12 - 3, Math.sin(a) * 12 - 8, 6, 16, '#b08c3e', dark, 1);
    }
    ctx.restore();
    circle(ctx, 0, 0, 10, '#5ce8d0', dark, 1);
    circle(ctx, 0, 0, 4, '#ffffff');
  },
  stargate(ctx, b, t, dark, team) {
    circle(ctx, 0, 0, 38, null, '#b08c3e', 3);
    circle(ctx, 0, 0, 28, null, '#6b5a3a', 2);
    const pulse = 0.5 + Math.sin(t * 1.8) * 0.25;
    circle(ctx, 0, 0, 20, `rgba(92,232,208,${pulse * 0.5})`);
    for (let i = 0; i < 4; i++) {
      const a = t * 0.9 + (i / 4) * TAU;
      circle(ctx, Math.cos(a) * 33, Math.sin(a) * 33, 3.4, '#5ce8d0');
    }
    poly(ctx, [[0, -14], [10, 0], [0, 14], [-10, 0]], 'rgba(255,255,255,0.6)', '#e6fff8', 1);
  },
  cannon(ctx, b, t, dark) {
    circle(ctx, 0, 0, 15, '#4a3f33', dark, 2);
    circle(ctx, 0, 0, 10, '#2a3340', dark, 1);
    ctx.save(); ctx.rotate(b.facing || 0);
    rect(ctx, 2, -3, 15, 6, '#b08c3e', dark, 1);
    ctx.restore();
    const pulse = 0.6 + Math.sin(t * 3) * 0.25;
    circle(ctx, 0, 0, 6, `rgba(92,232,208,${pulse})`, '#e6fff8', 1);
  },
  // ── 미믹 군체 ──────────────────────────────────────────────────────────
  hatchery(ctx, b, t, dark, team) {
    const tier = b.tier || 1;
    const pulse = 0.5 + Math.sin(t * 1.4) * 0.12;
    // 살덩이 둥지
    circle(ctx, 0, 0, 42, '#4a2458', '#1c0c24', 2.4);
    circle(ctx, 0, 0, 34, '#6c3a80', '#2a1236', 1.6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * 0.05;
      circle(ctx, Math.cos(a) * 33, Math.sin(a) * 33, 6, '#8a4fa3', '#2a1236', 1);
    }
    // 중앙 아가리
    circle(ctx, 0, 0, 18, '#2a1236', '#1a0a22', 1.6);
    circle(ctx, 0, 0, 12, `rgba(255,120,170,${pulse})`);
    circle(ctx, 0, 0, 5, '#ffe0ee');
    // 진화 단계별 뿔
    ctx.strokeStyle = '#e0b6ff'; ctx.lineWidth = 2.4;
    const spikes = tier === 3 ? 9 : tier === 2 ? 6 : 4;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * TAU + 0.3;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20); ctx.lineTo(Math.cos(a) * (tier === 3 ? 44 : 36), Math.sin(a) * (tier === 3 ? 44 : 36)); ctx.stroke();
    }
    if (b.queue?.length || b.progress < 1) {
      ctx.strokeStyle = 'rgba(180,101,255,0.5)'; ctx.lineWidth = 1.4;
      circle(ctx, 0, 0, 40, null, `rgba(180,101,255,${pulse})`, 1.2);
    }
  },
  extractor(ctx, b, t, dark) {
    circle(ctx, 0, 0, 25, '#3a2444', dark, 2);
    circle(ctx, 0, 0, 18, '#22122a', dark, 1);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + t * 0.6;
      circle(ctx, Math.cos(a) * 15, Math.sin(a) * 15, 4.6, '#8a4fa3', dark, 1);
      ctx.strokeStyle = '#c98fdc'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15); ctx.lineTo(Math.cos(a) * 6, Math.sin(a) * 6); ctx.stroke();
    }
    circle(ctx, 0, 0, 6, `rgba(255,176,58,${0.5 + Math.sin(t * 3) * 0.2})`);
  },
  spawningPool(ctx, b, t, dark) {
    circle(ctx, 0, 0, 32, '#2f1e38', '#160a1c', 2);
    circle(ctx, 0, 0, 25, '#3f2650', null);
    const pulse = 0.5 + Math.sin(t * 2.2) * 0.2;
    circle(ctx, 0, 0, 20, `rgba(125,255,176,${pulse * 0.35})`);
    circle(ctx, 0, 0, 20, null, '#a9f0c8', 1.4);
    for (let i = 0; i < 5; i++) {
      const a = t * 0.9 + i * 1.3;
      const r = 8 + (i % 3) * 4;
      circle(ctx, Math.cos(a) * r, Math.sin(a) * r, 2 + (Math.sin(t * 3 + i) + 1) * 1.2, 'rgba(200,255,220,0.75)');
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      poly(ctx, [[Math.cos(a) * 26, Math.sin(a) * 26], [Math.cos(a + 0.2) * 34, Math.sin(a + 0.2) * 34], [Math.cos(a - 0.15) * 32, Math.sin(a - 0.15) * 32]], '#6c3a80', '#1c0c24', 1);
    }
  },
  hydraliskDen(ctx, b, t, dark) {
    circle(ctx, 0, 0, 34, '#3a2444', '#160a1c', 2);
    poly(ctx, [[-26, 10], [-18, -16], [0, -26], [18, -16], [26, 10], [10, 22], [-10, 22]], '#4a2458', '#1c0c24', 1.8);
    circle(ctx, 0, 4, 13, '#1c0c24');
    circle(ctx, 0, 4, 8, `rgba(255,120,170,${0.35 + Math.sin(t * 2) * 0.15})`);
    ctx.strokeStyle = '#c98fdc'; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = -0.9 + i * 0.36;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 20, 8 + Math.sin(a) * 12); ctx.lineTo(Math.cos(a) * 32, 8 + Math.sin(a) * 22); ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      circle(ctx, -14 + i * 14, -20, 4.5, '#8a4fa3', '#1c0c24', 1);
    }
  },
  spire(ctx, b, t, dark) {
    const pulse = 0.55 + Math.sin(t * 1.8) * 0.2;
    circle(ctx, 0, 0, 30, '#2f1e38', '#160a1c', 2);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + t * 0.08;
      ctx.strokeStyle = i % 2 ? '#8a4fa3' : '#c98fdc'; ctx.lineWidth = i % 2 ? 3 : 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); ctx.lineTo(Math.cos(a) * 34, Math.sin(a) * 34); ctx.stroke();
    }
    circle(ctx, 0, 0, 12, '#4a2458', '#160a1c', 1.4);
    circle(ctx, 0, 0, 6, `rgba(230,199,255,${pulse})`, '#f6e3ff', 1);
    circle(ctx, 0, 0, 3, '#ffffff');
    for (let i = 0; i < 4; i++) {
      const a = t * 0.7 + (i / 4) * TAU;
      circle(ctx, Math.cos(a) * 26, Math.sin(a) * 26, 2.4, '#e0b6ff');
    }
  },
  ultraliskCavern(ctx, b, t, dark) {
    circle(ctx, 0, 0, 38, '#30202a', '#12080e', 2.4);
    poly(ctx, [[-30, 18], [-24, -14], [0, -30], [24, -14], [30, 18]], '#4a2a34', '#1a0c12', 1.8);
    // 갈비뼈
    ctx.strokeStyle = '#d9c0a8'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = -0.75 + i * 0.5;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 10, 6 + Math.sin(a) * 10); ctx.lineTo(Math.cos(a) * 28, 12 + Math.sin(a) * 22); ctx.stroke();
    }
    circle(ctx, 0, 6, 12, '#12080e');
    circle(ctx, 0, 6, 7, `rgba(255,160,90,${0.3 + Math.sin(t * 1.6) * 0.12})`);
  },
  creepColony(ctx, b, t, dark) {
    const pulse = 0.6 + Math.sin(t * 2.4) * 0.18;
    circle(ctx, 0, 0, 22, '#4a2458', '#160a1c', 1.8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 0.2;
      const r = 14 + Math.sin(t * 2 + i) * 2;
      circle(ctx, Math.cos(a) * r, Math.sin(a) * r, 5.5, '#8a4fa3', '#2a1236', 1);
      ctx.strokeStyle = '#c98fdc'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * (r + 8), Math.sin(a) * (r + 8)); ctx.stroke();
    }
    circle(ctx, 0, 0, 8, `rgba(200,120,255,${pulse})`);
    circle(ctx, 0, 0, 4, '#f6e3ff');
  },
  sunkenColony(ctx, b, t, dark) {
    circle(ctx, 0, 0, 22, '#3a2440', '#160a1c', 1.8);
    circle(ctx, 0, 0, 14, '#5a2c6b', null);
    const sw = Math.sin(t * 1.8) * 0.06;
    ctx.strokeStyle = '#e6c7ff'; ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const a = -1.1 + i * 0.55 + sw;
      const len = 30 + (i % 2) * 6;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); ctx.stroke();
      ctx.strokeStyle = '#a97ab4'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12); ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); ctx.stroke();
      ctx.strokeStyle = '#e6c7ff'; ctx.lineWidth = 3;
    }
    circle(ctx, 0, 0, 5, '#2a1236');
  },
  sporeColony(ctx, b, t, dark) {
    circle(ctx, 0, 0, 22, '#3a2440', '#160a1c', 1.8);
    circle(ctx, 0, 0, 15, '#5a2c6b', null);
    const pulse = 0.6 + Math.sin(t * 2.6) * 0.2;
    circle(ctx, 0, 0, 10, `rgba(160,255,200,${pulse * 0.6})`, '#a9f0c8', 1.4);
    for (let i = 0; i < 4; i++) {
      const a = t * 0.8 + (i / 4) * TAU;
      circle(ctx, Math.cos(a) * (18 + Math.sin(t + i) * 3), Math.sin(a) * (18 + Math.cos(t + i) * 3), 2.6, 'rgba(190,255,215,0.75)');
    }
    circle(ctx, 0, 0, 4, '#ffffff');
  },
};

// ── 자원 ─────────────────────────────────────────────────────────────────
export function drawResource(ctx, e, t) {
  if (e.rtype === 'geyser') {
    const im = sprite('geyser');
    const s = 78;
    const gy = e.y + 15;
    drawShadow(ctx, e.x + 3, e.y + 12, s * 0.34, s * 0.16, 0.6);
    if (im) {
      drawSpriteAt(ctx, im, 'geyser', e.x, gy, s, { alpha: 1 });
    } else {
      circle(ctx, e.x, e.y, 22, '#2a2a33');
      circle(ctx, e.x, e.y, 16, '#14161c', '#3a3a44', 2);
      circle(ctx, e.x, e.y, 8, '#0c0e12');
    }
    // 가스 연기 · 발광 (건물이 덮기 전)
    if (!e.buildingId) {
      const k = 0.55 + Math.sin(t * 2.2) * 0.18;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(e.x, e.y + 2, 2, e.x, e.y + 2, 26);
      g.addColorStop(0, `rgba(255,190,90,${0.45 * k})`);
      g.addColorStop(1, 'rgba(255,150,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(e.x, e.y + 2, 26, 0, TAU); ctx.fill();
      ctx.restore();
      for (let i = 0; i < 3; i++) {
        const p = ((t * 0.5 + i / 3) % 1);
        const a = 0.22 * (1 - p);
        ctx.fillStyle = `rgba(190,255,210,${a})`;
        ctx.beginPath();
        ctx.ellipse(e.x + Math.sin(t * 1.4 + i * 2) * 5, e.y - 4 - p * 34, 6 + p * 12, 4 + p * 9, 0, 0, TAU);
        ctx.fill();
      }
    }
    return;
  }
  // 미네랄 크리스탈 군집
  const im = sprite('mineral');
  const big = e.amount > 1200 ? 1 : e.amount > 300 ? 0.82 : 0.64;
  const s = 64 * big;
  const gy = e.y + 12;
  drawShadow(ctx, e.x + 3, e.y + 10, s * 0.32, s * 0.14, 0.65);
  if (im) {
    drawSpriteAt(ctx, im, 'mineral', e.x, gy, s, {});
  } else {
    const shards = [[-7, 2, 0.9], [2, 0, 1.15], [9, 4, 0.8], [-2, 6, 0.7], [6, -6, 0.7]];
    ctx.save();
    ctx.translate(e.x, e.y);
    for (const [sx, sy, sc] of shards) {
      const h = 16 * sc * big, w = 6 * sc * big;
      poly(ctx, [[sx, sy - h], [sx + w, sy - h * 0.15], [sx + w * 0.5, sy + 5], [sx - w * 0.5, sy + 5], [sx - w, sy - h * 0.15]], '#5fd8ff', '#0e5b78', 1.2);
      poly(ctx, [[sx, sy - h], [sx + w * 0.35, sy - h * 0.2], [sx, sy + 3], [sx - w * 0.3, sy - h * 0.2]], 'rgba(220,250,255,0.85)', null);
    }
    ctx.restore();
  }
  // 크리스탈 발광
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.16 + Math.sin(t * 1.6 + e.id) * 0.05;
  const g = ctx.createRadialGradient(e.x, e.y - 4, 3, e.x, e.y - 4, s * 0.55);
  g.addColorStop(0, 'rgba(120,220,255,0.55)');
  g.addColorStop(1, 'rgba(70,160,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(e.x, e.y - 4, s * 0.55, s * 0.42, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

// ── 아이콘 (커맨드 카드) ──────────────────────────────────────────────────
export function drawIcon(ctx, key, size = 44) {
  const c = size / 2;
  const s = size / 44;
  ctx.save();
  ctx.translate(c, c);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const ink = '#0b1118';
  const light = '#dfefff';
  const gold = '#ffb03a';
  switch (key) {
    case 'attack':
      ctx.strokeStyle = light; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-9, 9); ctx.lineTo(9, -9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, -11); ctx.lineTo(11, -3); ctx.stroke();
      ctx.strokeStyle = gold; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-11, 11); ctx.lineTo(-4, 4); ctx.stroke();
      break;
    case 'stop':
      ctx.fillStyle = '#ff5b46'; ctx.strokeStyle = ink; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.rect(-9, -9, 18, 18); ctx.fill(); ctx.stroke();
      break;
    case 'hold':
      ctx.strokeStyle = light; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, -6); ctx.lineTo(8, 6); ctx.lineTo(0, 12); ctx.lineTo(-8, 6); ctx.lineTo(-10, -6); ctx.closePath(); ctx.stroke();
      break;
    case 'move':
      ctx.strokeStyle = light; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-11, 8); ctx.lineTo(0, -9); ctx.lineTo(11, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, 11); ctx.stroke();
      break;
    case 'build':
      ctx.strokeStyle = gold; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-11, 9); ctx.lineTo(-2, -10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(11, 9); ctx.lineTo(2, -10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6, -3); ctx.lineTo(6, -3); ctx.stroke();
      break;
    case 'back':
      ctx.strokeStyle = light; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(8, -9); ctx.lineTo(-6, 0); ctx.lineTo(8, 9); ctx.stroke();
      break;
    case 'stim':
      ctx.fillStyle = '#ff5b46';
      ctx.beginPath(); ctx.moveTo(1, -13); ctx.lineTo(-8, 2); ctx.lineTo(-1, 2); ctx.lineTo(-3, 13); ctx.lineTo(8, -3); ctx.lineTo(1, -3); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.stroke();
      break;
    case 'siege':
      ctx.strokeStyle = light; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 3, 9, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, 8); ctx.lineTo(13, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, 3); ctx.lineTo(13, -8); ctx.stroke();
      break;
    case 'cloak':
      ctx.strokeStyle = '#9fe8ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.arc(3, -2, 7, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    case 'mine':
      ctx.fillStyle = '#2b3947'; ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 2, 9, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ff5b46'; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6, 2 + Math.sin(a) * 6); ctx.lineTo(Math.cos(a) * 12, 2 + Math.sin(a) * 12); ctx.stroke(); }
      break;
    case 'storm':
      ctx.strokeStyle = '#7cf5d8'; ctx.lineWidth = 2.6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, 5 + i * 4, i * 1.2, i * 1.2 + 3.6);
        ctx.stroke();
      }
      break;
    case 'heal':
      ctx.fillStyle = '#ff5b5b';
      ctx.fillRect(-4, -11, 8, 22);
      ctx.fillRect(-11, -4, 22, 8);
      break;
    case 'cancel':
      ctx.strokeStyle = '#ff5b46'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(9, 9); ctx.moveTo(9, -9); ctx.lineTo(-9, 9); ctx.stroke();
      break;
    case 'rally':
      ctx.strokeStyle = gold; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-8, 11); ctx.lineTo(-8, -11); ctx.stroke();
      ctx.fillStyle = gold;
      ctx.beginPath(); ctx.moveTo(-8, -11); ctx.lineTo(10, -6); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill();
      break;
    case 'lift':
      ctx.strokeStyle = '#9fe8ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(0, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -10); ctx.lineTo(8, 0); ctx.stroke();
      break;
    case 'burrow':
      ctx.strokeStyle = '#e6c7ff'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(0, 7, 11, 4, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5, -3); ctx.lineTo(0, 4); ctx.lineTo(5, -3); ctx.stroke();
      break;
    case 'evolve':
      ctx.strokeStyle = '#c98fdc'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const y = 7 - i * 7;
        ctx.beginPath(); ctx.moveTo(-9, y); ctx.lineTo(0, y - 6); ctx.lineTo(9, y); ctx.stroke();
      }
      break;
    case 'sunken':
      ctx.strokeStyle = '#e6c7ff'; ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i++) {
        const a = -0.9 + i * 0.6;
        ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(Math.cos(a) * 15, 10 - Math.sin(a + 1.3) * 22); ctx.stroke();
      }
      break;
    case 'spore':
      ctx.strokeStyle = '#a9f0c8'; ctx.lineWidth = 2.4;
      circle(ctx, 0, 1, 7, 'rgba(169,240,200,0.5)', '#a9f0c8', 2);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        circle(ctx, Math.cos(a) * 12, 1 + Math.sin(a) * 12, 1.8, '#d9ffe9');
      }
      break;
    case 'strike':
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 2); ctx.stroke();
      ctx.strokeStyle = '#ff8a5c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(0, 11); ctx.lineTo(9, 5); ctx.stroke();
      circle(ctx, 0, 2, 5, null, '#ffd166', 2);
      break;
    default:
      ctx.strokeStyle = light; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 13); ctx.stroke();
  }
  ctx.restore();
}

// 미네랄/가스 아이콘
export function drawResIcon(ctx, kind, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (kind === 'm') {
    poly(ctx, [[0, -9], [8, -2], [5, 8], [-5, 8], [-8, -2]], '#5fd8ff', '#0e5b78', 1.2);
    poly(ctx, [[0, -9], [3, -2], [0, 7], [-2, -2]], 'rgba(255,255,255,0.7)', null);
  } else {
    circle(ctx, 0, 0, 8, 'rgba(255,176,58,0.2)', '#ffb03a', 1.4);
    circle(ctx, 0, 0, 4.6, '#ffd166');
  }
  ctx.restore();
}

export { poly, circle, rect };
