// ===========================================================================
// EXO-FRONT — 전장 렌더러 (지형 베이크 · 시야 안개 · 미니맵 · 이펙트)
// ===========================================================================
import { TILE, UNITS, BUILDINGS } from './data.js';
import { heightAtTile } from './map.js';
import { drawUnit, drawBuilding, drawResource, drawIcon, poly, circle } from './draw.js';

const TAU = Math.PI * 2;

const HEIGHT_COLOR = {
  0: ['#111c26', '#131f2a', '#15222d'],
  1: ['#2b3b4a', '#2e3f4f', '#314353'],
  2: ['#3b5167', '#3f566c', '#445c73'],
  9: ['#1a222c', '#1d2630', '#202a35'],
};

function hash(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export class View {
  constructor(game) {
    this.game = game;
    this.x = game.map.w * TILE / 2;
    this.y = game.map.h * TILE / 2;
    this.zoom = 1.5;
    this.vw = 1280;
    this.vh = 720;
  }
  setViewport(w, h) { this.vw = w; this.vh = h; this.clamp(); }
  clamp() {
    const W = this.game.map.w * TILE, H = this.game.map.h * TILE;
    const hw = this.vw / 2 / this.zoom, hh = this.vh / 2 / this.zoom;
    if (W <= hw * 2) this.x = W / 2; else this.x = Math.max(hw, Math.min(W - hw, this.x));
    if (H <= hh * 2) this.y = H / 2; else this.y = Math.max(hh, Math.min(H - hh, this.y));
  }
  centerOn(x, y) { this.x = x; this.y = y; this.clamp(); }
  pan(dx, dy) { this.x += dx / this.zoom; this.y += dy / this.zoom; this.clamp(); }
  screenToWorld(sx, sy) {
    return { x: this.x + (sx - this.vw / 2) / this.zoom, y: this.y + (sy - this.vh / 2) / this.zoom };
  }
  worldToScreen(wx, wy) {
    return { x: (wx - this.x) * this.zoom + this.vw / 2, y: (wy - this.y) * this.zoom + this.vh / 2 };
  }
  visibleRect() {
    const hw = this.vw / 2 / this.zoom, hh = this.vh / 2 / this.zoom;
    return { x0: this.x - hw, y0: this.y - hh, x1: this.x + hw, y1: this.y + hh };
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.game = null;
    this.terrain = null;
    this.mini = null;
    this.t = 0;
  }

  prepare(game) {
    this.game = game;
    this.bakeTerrain(game.map);
    this.bakeMinimap(game.map);
    this.creepCanvas = null;
    this.creepVersion = -1;
    this.fogScale = 4;
    this.fog = document.createElement('canvas');
    this.fog.width = game.map.w * this.fogScale;
    this.fog.height = game.map.h * this.fogScale;
    this.fogCtx = this.fog.getContext('2d');
    this.fogImg = this.fogCtx.createImageData(this.fog.width, this.fog.height);
  }

  bakeTerrain(map) {
    const W = map.w * TILE, H = map.h * TILE;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0a1118'; g.fillRect(0, 0, W, H);

    const BASE = {
      0: [30, 43, 56],
      1: [56, 74, 90],
      2: [74, 99, 122],
      9: [26, 33, 41],
    };
    // 큰 덩어리 명암 (8×8 타일 단위)
    const patch = (x, y) => {
      const n = hash(Math.floor(x / 9), Math.floor(y / 9));
      return (n - 0.5) * 0.012;
    };
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const h = heightAtTile(map, x, y);
        const base = BASE[h] || BASE[0];
        const k = 1 + patch(x, y) + (hash(x, y) - 0.5) * 0.05;
        g.fillStyle = `rgb(${Math.round(base[0] * k)},${Math.round(base[1] * k)},${Math.round(base[2] * k)})`;
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    // 텍스처 디테일
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const h = heightAtTile(map, x, y);
        const n = hash(x * 7 + 3, y * 13 + 5);
        const px = x * TILE, py = y * TILE;
        if (h === 0) {
          if (n > 0.90) { g.fillStyle = 'rgba(120,170,200,0.09)'; g.fillRect(px + 7, py + 9, 4, 3); }
          if (n < 0.07) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.beginPath(); g.ellipse(px + 16, py + 16, 10, 6, 0, 0, TAU); g.fill(); }
        } else if (h === 1) {
          // 램프: 대각선 패널 홈
          if (n > 0.45) { g.strokeStyle = 'rgba(160,200,230,0.06)'; g.lineWidth = 1; g.beginPath(); g.moveTo(px + 4, py + TILE - 6); g.lineTo(px + TILE - 6, py + 4); g.stroke(); }
          if (n > 0.8) { g.fillStyle = 'rgba(255,220,140,0.10)'; g.fillRect(px + 4, py + 20, 12, 2); }
        } else if (h === 2) {
          // 고지대: 격자 홈 + 작은 장비 흔적
          if ((x + y) % 2 === 0) { g.strokeStyle = 'rgba(190,225,250,0.035)'; g.lineWidth = 1; g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1); }
          if (n > 0.93) { g.fillStyle = 'rgba(200,235,255,0.10)'; g.fillRect(px + 8, py + 6, 2, 7); g.fillRect(px + 8, py + 15, 2, 4); }
          if (n < 0.04) { g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(px + 4, py + 12, 18, 10); }
        }
        if (h === 9) {
          if (!isRockNear(map, x - 1, y) || !isRockNear(map, x, y - 1)) {
            g.fillStyle = 'rgba(0,0,0,0.30)';
            g.beginPath(); g.ellipse(px + 18, py + 22, 15, 9, 0, 0, TAU); g.fill();
          }
          const sc = 0.82 + n * 0.36;
          const ox = (hash(x * 3, y * 7) - 0.5) * 6, oy = (hash(x * 5, y * 3) - 0.5) * 6;
          const rot = (n - 0.5) * 0.8;
          g.save();
          g.translate(px + 16 + ox, py + 16 + oy);
          g.rotate(rot);
          g.scale(sc, sc);
          g.fillStyle = '#333f4c';
          g.beginPath();
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * TAU;
            const rr = 13 + (hash(x + i, y * 2) - 0.5) * 5;
            const px2 = Math.cos(a) * rr, py2 = Math.sin(a) * rr * 0.92;
            i ? g.lineTo(px2, py2) : g.moveTo(px2, py2);
          }
          g.closePath(); g.fill();
          g.strokeStyle = '#0a0f14'; g.lineWidth = 1.2; g.stroke();
          g.fillStyle = '#46545f';
          g.beginPath(); g.ellipse(-3, -4, 7, 5, 0.3, 0, TAU); g.fill();
          g.fillStyle = 'rgba(150,190,220,0.12)';
          g.fillRect(-8, -8, 7, 2);
          g.restore();
        }
      }
    }
    // 절벽면 · 그림자
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const h = heightAtTile(map, x, y);
        if (h > 8) continue;
        const px = x * TILE, py = y * TILE;
        const below = heightAtTile(map, x + 1, y);
        const under = heightAtTile(map, x, y + 1);
        const above = heightAtTile(map, x - 1, y);
        const over = heightAtTile(map, x, y - 1);
        if (below < h) {
          const d = h - below;
          g.fillStyle = d >= 2 ? 'rgba(4,8,12,0.92)' : 'rgba(6,12,18,0.62)';
          g.fillRect(px + TILE - 4, py, 6, TILE);
          g.fillStyle = 'rgba(150,205,235,0.30)';
          g.fillRect(px + TILE - 4, py, 2, TILE);
          if (d >= 2) {
            g.fillStyle = 'rgba(2,5,8,0.35)';
            g.fillRect(px + TILE + 2, py + 4, 10, TILE);
          }
        }
        if (under < h) {
          const d = h - under;
          g.fillStyle = d >= 2 ? 'rgba(4,8,12,0.92)' : 'rgba(6,12,18,0.62)';
          g.fillRect(px, py + TILE - 4, TILE, 6);
          g.fillStyle = 'rgba(150,205,235,0.26)';
          g.fillRect(px, py + TILE - 4, TILE, 2);
          if (d >= 2) {
            g.fillStyle = 'rgba(2,5,8,0.30)';
            g.fillRect(px + 2, py + TILE + 2, TILE, 10);
          }
        }
        if (above > h && above <= 8) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(px, py, 5, TILE); }
        if (over > h && over <= 8) { g.fillStyle = 'rgba(0,0,0,0.24)'; g.fillRect(px, py, TILE, 5); }
      }
    }
    // 진영 표식
    for (const st of map.starts) {
      const cx = st.tx * TILE + 16, cy = st.ty * TILE + 16;
      g.strokeStyle = 'rgba(120,200,255,0.16)'; g.lineWidth = 2;
      g.setLineDash([8, 10]);
      g.beginPath(); g.arc(cx, cy, 5.2 * TILE, 0, TAU); g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(120,200,255,0.22)';
      g.beginPath(); g.arc(cx, cy, 1.6 * TILE, 0, TAU); g.stroke();
    }
    this.terrain = c;
  }

  bakeMinimap(map) {
    const c = document.createElement('canvas');
    c.width = map.w; c.height = map.h;
    const g = c.getContext('2d');
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const h = heightAtTile(map, x, y);
        g.fillStyle = h === 0 ? '#1d2b38' : h === 1 ? '#3d5468' : h === 2 ? '#55708a' : '#0e151d';
        g.fillRect(x, y, 1, 1);
      }
    }
    this.mini = c;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(320, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(240, Math.round(rect.height * dpr));
    this.dpr = dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = rect.width; this.h = rect.height;
    if (this.view) this.view.setViewport(this.w, this.h);
  }

  // ── 본 화면 ───────────────────────────────────────────────────────────
  render(game, view, dt, opts = {}) {
    const ctx = this.ctx;
    this.t += dt;
    const t = this.t;
    const w = this.w || this.canvas.clientWidth, h = this.h || this.canvas.clientHeight;
    ctx.save();
    ctx.fillStyle = '#060b10';
    ctx.fillRect(0, 0, w, h);

    const z = view.zoom;
    const ox = w / 2 - view.x * z;
    const oy = h / 2 - view.y * z;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(z, z);

    const vr = {
      x0: (-ox) / z - 64, y0: (-oy) / z - 64,
      x1: (w - ox) / z + 64, y1: (h - oy) / z + 64,
    };
    // 지형
    const sx = Math.max(0, Math.floor(vr.x0)), sy = Math.max(0, Math.floor(vr.y0));
    const sw = Math.min(this.terrain.width, Math.ceil(vr.x1)) - sx;
    const sh = Math.min(this.terrain.height, Math.ceil(vr.y1)) - sy;
    if (sw > 0 && sh > 0) ctx.drawImage(this.terrain, sx, sy, sw, sh, sx, sy, sw, sh);

    // 점막
    if (game.creep) this.drawCreep(ctx, game, vr);

    const owner = opts.myOwner ?? 0;
    const sel = opts.selection || [];
    const selSet = new Set(sel);

    // 자원
    for (const e of game.ents.values()) {
      if (e.kind !== 'resource' || e.dead) continue;
      if (e.x < vr.x0 || e.x > vr.x1 || e.y < vr.y0 || e.y > vr.y1) continue;
      if (!game.visibleTo(owner, e.x, e.y)) {
        const v = game.vis[owner];
        const ti = Math.floor(e.y / TILE) * game.map.w + Math.floor(e.x / TILE);
        if (!v[ti]) continue;
      }
      drawResource(ctx, e, t);
    }

    // 지면 효과 (스코치)
    for (const e of game.effects) {
      if (e.type === 'scorch') {
        ctx.fillStyle = `rgba(10,10,12,${Math.min(0.5, e.t / 4) * 0.5})`;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, e.big ? 34 : 12, e.big ? 20 : 7, 0, 0, TAU);
        ctx.fill();
      }
    }

    const drawables = [];
    for (const e of game.ents.values()) {
      if (e.dead || e.kind === 'resource') continue;
      if (e.x < vr.x0 - 80 || e.x > vr.x1 + 80 || e.y < vr.y0 - 80 || e.y > vr.y1 + 80) continue;
      if (e.owner !== owner) {
        if (!game.canSeeUnit(owner, e)) continue;
      }
      drawables.push(e);
    }
    drawables.sort((a, b) => (a.kind === 'building' ? a.y + 40 : a.y) - (b.kind === 'building' ? b.y + 40 : b.y));

    for (const e of drawables) {
      if (e.kind === 'building') {
        drawBuilding(ctx, e, t, {
          selected: selSet.has(e.id),
          teamColor: game.players[e.owner]?.color,
          faction: game.players[e.owner]?.faction,
        });
      } else if (e.kind === 'mine') {
        const revealed = e.owner === owner || game.detectedBy(owner, e);
        if (revealed) drawUnit(ctx, { ...e, st: { faction: 'terran' } }, t, { color: '#ff8a5c', teamColor: '#ff8a5c', revealed: true, selected: selSet.has(e.id) });
      }
    }
    for (const e of drawables) {
      if (e.kind !== 'unit') continue;
      const st = UNITS[e.type] || (e.type === 'interceptor' ? { faction: 'protoss' } : {});
      const fac = game.players[e.owner]?.faction || st.faction || 'terran';
      const cloaked = (e.cloak === 'always' || e.cloakOn) && !game.detectedBy(owner, e) && e.owner !== owner;
      drawUnit(ctx, { ...e, st }, t, {
        color: game.players[e.owner]?.color,
        teamColor: game.players[e.owner]?.color,
        faction: fac,
        selected: selSet.has(e.id),
        revealed: !cloaked,
      });
    }

    // 생산 대기열 진행 링은 drawBuilding에서 그림

    // 발사체
    for (const p of game.projectiles) {
      if (p.kind === 'shell') { circle(ctx, p.x, p.y, 3.2, '#ffd166', '#7a5a10', 1); }
      else if (p.kind === 'missile') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.ty - p.y, p.tx - p.x));
        rect(ctx, -5, -1.4, 10, 2.8, '#ffd166', '#7a5a10', 0.8);
        ctx.fillStyle = 'rgba(255,180,90,0.5)'; ctx.beginPath(); ctx.arc(-7, 0, 3, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.kind === 'flame') {
        circle(ctx, p.x, p.y, 5.5, 'rgba(255,140,60,0.8)');
        circle(ctx, p.x, p.y, 3, 'rgba(255,230,140,0.9)');
      } else {
        circle(ctx, p.x, p.y, 2.2, '#e9f6ff');
      }
    }

    // 이펙트
    this.renderEffects(ctx, game.effects, game.storms, t);

    // 선택 · 체력 · 명령 표시
    for (const e of drawables) {
      if (e.kind !== 'unit' && e.kind !== 'building') continue;
      const selected = selSet.has(e.id);
      const hurt = e.hp < e.hpMax;
      if (selected || (hurt && e.kind === 'building') || (selected && e.kind === 'unit')) {
        drawHealthBar(ctx, e, selected);
      }
      if (selected && e.kind === 'unit' && e.dest && (e.order?.type === 'move' || e.order?.type === 'attackmove')) {
        const d = Math.hypot(e.dest.x - e.x, e.dest.y - e.y);
        const len = Math.min(26, d);
        const ux = (e.dest.x - e.x) / (d || 1), uy = (e.dest.y - e.y) / (d || 1);
        ctx.strokeStyle = 'rgba(93,255,168,0.5)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(e.x + ux * (e.radius + 4), e.y + uy * (e.radius + 4));
        ctx.lineTo(e.x + ux * (e.radius + 4 + len), e.y + uy * (e.radius + 4 + len)); ctx.stroke();
        circle(ctx, e.dest.x, e.dest.y, 3, 'rgba(93,255,168,0.45)');
      }
    }

    // 건설 고스트
    if (opts.ghost) {
      const { type, tx, ty, valid } = opts.ghost;
      const c = { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
      const radius = BUILDINGS[type]?.radius || 20;
      ctx.globalAlpha = 0.55;
      drawBuilding(ctx, { x: c.x, y: c.y, type, radius, progress: 1, facing: 0, queue: [] }, t, { teamColor: valid ? '#5dffa8' : '#ff5b46', faction: opts.faction });
      ctx.globalAlpha = 1;
      ctx.strokeStyle = valid ? '#5dffa8' : '#ff5b46';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(c.x, c.y, radius + 6, 0, TAU); ctx.stroke();
      if (BUILDINGS[type]?.creep) {
        const ok = !!game.creepAtTile(tx, ty);
        ctx.strokeStyle = ok ? 'rgba(180,101,255,0.8)' : 'rgba(255,91,70,0.9)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.arc(c.x, c.y, radius + 12, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        if (!ok) {
          ctx.fillStyle = 'rgba(255,120,100,0.95)';
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('점막 위에만 건설 가능', c.x, c.y - radius - 20);
        }
      }
    }

    // 선택 상자
    if (opts.box) {
      const b = opts.box;
      ctx.strokeStyle = 'rgba(93,255,168,0.9)'; ctx.lineWidth = 1.4 / z;
      ctx.fillStyle = 'rgba(93,255,168,0.10)';
      ctx.beginPath(); ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      ctx.fill(); ctx.stroke();
    }

    // 시야 안개
    this.renderFog(ctx, game, owner, vr);

    // 캠페인 표식 (안개 위에 그려 목표 지점을 항상 보이게)
    for (const mk of game.markers || []) {
      ctx.save();
      ctx.strokeStyle = mk.done ? 'rgba(93,255,168,0.75)' : 'rgba(255,209,102,0.85)';
      ctx.lineWidth = 2 / z;
      ctx.setLineDash([7 / z, 7 / z]);
      ctx.lineDashOffset = -t * 14;
      ctx.beginPath(); ctx.arc(mk.x, mk.y, mk.r || 56, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(6,10,15,0.72)';
      const label = mk.label || '';
      ctx.font = 'bold 12px system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillRect(mk.x - tw / 2 - 6, mk.y - (mk.r || 56) - 22, tw + 12, 17);
      ctx.fillStyle = mk.done ? 'rgba(120,255,180,0.95)' : 'rgba(255,228,160,0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(label, mk.x, mk.y - (mk.r || 56) - 9);
      ctx.restore();
    }
    ctx.restore();

    // 화면 가장자리 비네트
    ctx.restore();
  }

  drawCreep(ctx, game, vr) {
    if (this.creepVersion !== game.creepVersion || !this.creepCanvas) {
      this.creepVersion = game.creepVersion;
      const m = game.map, S = 8;
      // 1) 타일 단위 점막 마스크
      const small = document.createElement('canvas');
      small.width = m.w; small.height = m.h;
      const sg = small.getContext('2d');
      for (let y = 0; y < m.h; y++) {
        for (let x = 0; x < m.w; x++) {
          if (!game.creep[y * m.w + x]) continue;
          const n = Math.sin(x * 12.9898 + y * 78.233) * 0.5 + 0.5;
          sg.fillStyle = `rgba(${Math.round(110 + n * 40)},${Math.round(48 + n * 20)},${Math.round(138 + n * 44)},0.62)`;
          sg.fillRect(x, y, 1, 1);
        }
      }
      // 2) 늘려서 부드럽게 칠하기 (유기적인 번짐)
      const c = document.createElement('canvas');
      c.width = m.w * S; c.height = m.h * S;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.filter = 'blur(6px)';
      g.drawImage(small, 0, 0, m.w * S, m.h * S);
      g.filter = 'none';
      // 3) 살덩이 결·가장자리
      for (let y = 0; y < m.h; y++) {
        for (let x = 0; x < m.w; x++) {
          if (!game.creep[y * m.w + x]) continue;
          const n = Math.sin(x * 12.9898 + y * 78.233) * 0.5 + 0.5;
          if (n > 0.86) {
            g.strokeStyle = 'rgba(214,166,255,0.30)';
            g.lineWidth = 1.6;
            g.beginPath();
            g.arc(x * S + S / 2, y * S + S / 2, 3 + n * 3, n * 3, n * 3 + 2.2);
            g.stroke();
          }
          const edge = (xx, yy) => xx < 0 || yy < 0 || xx >= m.w || yy >= m.h || !game.creep[yy * m.w + xx];
          if (edge(x + 1, y) || edge(x - 1, y) || edge(x, y + 1) || edge(x, y - 1)) {
            g.fillStyle = 'rgba(198,130,240,0.22)';
            g.fillRect(x * S + 2, y * S + 2, S - 4, S - 4);
          }
        }
      }
      this.creepCanvas = c;
    }
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(this.creepCanvas, 0, 0, game.map.w * TILE, game.map.h * TILE);
    ctx.restore();
  }

  renderFog(ctx, game, owner, vr) {
    const m = game.map;
    const v = game.vis[owner];
    const f = this.fogCtx;
    const img = this.fogImg;
    const d = img.data;
    const S = this.fogScale, FW = this.fog.width;
    for (let i = 0; i < v.length; i++) {
      const s = v[i];
      const a = s === 2 ? 0 : s === 1 ? 108 : 246;
      const tx = (i % m.w) * S, ty = Math.floor(i / m.w) * S;
      for (let yy = 0; yy < S; yy++) {
        let o = ((ty + yy) * FW + tx) * 4;
        for (let xx = 0; xx < S; xx++) {
          d[o] = 4; d[o + 1] = 8; d[o + 2] = 12; d[o + 3] = a;
          o += 4;
        }
      }
    }
    f.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.fog, 0, 0, m.w * TILE, m.h * TILE);
    ctx.restore();
  }

  renderEffects(ctx, effects, storms, t) {
    for (const e of effects) {
      const k = 1 - Math.max(0, e.t) / (e.life || 0.5);
      switch (e.type) {
        case 'scorch': break;
        case 'hit':
          circle(ctx, e.x, e.y, 2 + k * 4, `rgba(255,230,160,${0.8 * (1 - k)})`);
          break;
        case 'melee':
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.a || 0);
          ctx.strokeStyle = `rgba(220,250,255,${1 - k})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, 10 + k * 8, -0.9, 0.9); ctx.stroke();
          ctx.restore();
          break;
        case 'laser':
          ctx.strokeStyle = `rgba(150,235,255,${0.9 * (1 - k)})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - k)})`; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          break;
        case 'arc':
          ctx.strokeStyle = `rgba(120,255,220,${0.9 * (1 - k)})`; ctx.lineWidth = 3.4;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          circle(ctx, e.x2, e.y2, 4 + k * 5, `rgba(120,255,220,${0.6 * (1 - k)})`);
          break;
        case 'explosion':
          circle(ctx, e.x, e.y, (e.r || 26) * (0.4 + k), `rgba(255,150,60,${0.55 * (1 - k)})`);
          circle(ctx, e.x, e.y, (e.r || 26) * (0.25 + k * 0.7), `rgba(255,230,160,${0.7 * (1 - k)})`);
          break;
        case 'death':
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * TAU + e.x * 0.01;
            const r = (e.big ? 30 : 14) * k;
            circle(ctx, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, (e.big ? 5 : 3) * (1 - k), `rgba(255,170,90,${0.5 * (1 - k)})`);
          }
          circle(ctx, e.x, e.y, (e.big ? 20 : 8) * (1 - k * 0.5), `rgba(60,50,45,${0.35 * (1 - k)})`);
          break;
        case 'flame':
          circle(ctx, e.x, e.y, 8 * (1 - k) + 3, `rgba(255,140,50,${0.55 * (1 - k)})`);
          break;
        case 'miss':
          ctx.fillStyle = `rgba(210,230,245,${0.85 * (1 - k)})`;
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('빗나감', e.x, e.y - 12 * k);
          break;
        case 'shieldBreak':
          circle(ctx, e.x, e.y, 14 + k * 10, null, `rgba(140,235,255,${0.7 * (1 - k)})`, 2);
          break;
        case 'stim':
          circle(ctx, e.x, e.y, 28 * k, null, `rgba(255,90,80,${0.6 * (1 - k)})`, 2);
          break;
        case 'warp':
          circle(ctx, e.x, e.y, (e.r || 30) * (0.3 + k), null, `rgba(120,255,225,${0.8 * (1 - k)})`, 2.4);
          circle(ctx, e.x, e.y, (e.r || 30) * (0.1 + k * 0.6), null, `rgba(255,255,255,${0.5 * (1 - k)})`, 1.2);
          break;
        case 'ready':
          circle(ctx, e.x, e.y, (e.r || 30) + k * 14, null, `rgba(93,255,168,${0.65 * (1 - k)})`, 2);
          break;
        case 'deposit':
          ctx.fillStyle = `rgba(255,230,140,${0.8 * (1 - k)})`;
          ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('+', e.x, e.y - 18 * k);
          break;
        case 'mine':
          circle(ctx, e.x, e.y, 10 + k * 6, `rgba(140,235,255,${0.5 * (1 - k)})`);
          break;
        case 'repair':
        case 'heal':
          ctx.strokeStyle = `rgba(120,255,170,${0.7 * (1 - k)})`; ctx.lineWidth = 2;
          const a2 = t * 6 + e.x;
          ctx.beginPath(); ctx.moveTo(e.x - 4, e.y + Math.sin(a2) * 3); ctx.lineTo(e.x, e.y - 8); ctx.lineTo(e.x + 4, e.y - 2); ctx.stroke();
          break;
        case 'siege':
          circle(ctx, e.x, e.y, 26 * k, null, `rgba(255,210,120,${0.6 * (1 - k)})`, 2);
          break;
        case 'spawn':
          circle(ctx, e.x, e.y, 12 * (1 - k) + 4, null, `rgba(200,235,255,${0.6 * (1 - k)})`, 1.6);
          break;
        case 'land':
          circle(ctx, e.x, e.y, (e.r || 30) + 20 * k, `rgba(180,200,220,${0.2 * (1 - k)})`);
          break;
        case 'spike':
          ctx.strokeStyle = `rgba(240,220,255,${0.95 * (1 - k)})`;
          ctx.lineWidth = 4 * (1 - k) + 1;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          ctx.strokeStyle = `rgba(180,101,255,${0.6 * (1 - k)})`;
          ctx.lineWidth = 9 * (1 - k);
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          for (let i = 1; i <= 5; i++) {
            const f = i / 5;
            const px = e.x + (e.x2 - e.x) * f, py = e.y + (e.y2 - e.y) * f;
            const nx = -(e.y2 - e.y) / (Math.hypot(e.x2 - e.x, e.y2 - e.y) || 1);
            const ny = (e.x2 - e.x) / (Math.hypot(e.x2 - e.x, e.y2 - e.y) || 1);
            ctx.strokeStyle = `rgba(255,240,255,${0.8 * (1 - k)})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.moveTo(px - nx * 6 * (1 - k), py - ny * 6 * (1 - k)); ctx.lineTo(px + nx * 6 * (1 - k), py + ny * 6 * (1 - k)); ctx.stroke();
          }
          break;
        case 'glave':
          ctx.strokeStyle = `rgba(220,160,255,${0.9 * (1 - k)})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          const mx = (e.x + e.x2) / 2, my = (e.y + e.y2) / 2 - 16;
          ctx.moveTo(e.x, e.y); ctx.quadraticCurveTo(mx, my, e.x2, e.y2); ctx.stroke();
          circle(ctx, e.x2, e.y2, 3 + k * 3, `rgba(230,199,255,${0.6 * (1 - k)})`);
          break;
        case 'burrow':
          circle(ctx, e.x, e.y, 12 + (e.up ? 6 : 14) * k, `rgba(90,60,40,${0.45 * (1 - k)})`);
          circle(ctx, e.x, e.y, 18, null, `rgba(180,101,255,${0.6 * (1 - k)})`, 1.6);
          break;
        case 'morph':
          circle(ctx, e.x, e.y, (e.r || 20) * (0.4 + k * 0.7), `rgba(180,101,255,${0.35 * (1 - k)})`);
          circle(ctx, e.x, e.y, (e.r || 20) * (0.6 + k * 0.5), null, `rgba(230,199,255,${0.8 * (1 - k)})`, 2);
          break;
        case 'evolve':
          circle(ctx, e.x, e.y, (e.r || 40) * (0.5 + k), `rgba(255,140,200,${0.25 * (1 - k)})`);
          circle(ctx, e.x, e.y, (e.r || 40) + 16 * k, null, `rgba(255,200,240,${0.8 * (1 - k)})`, 2.4);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU + t;
            circle(ctx, e.x + Math.cos(a) * (e.r || 40) * (0.4 + k * 0.5), e.y + Math.sin(a) * (e.r || 40) * (0.4 + k * 0.5), 3, `rgba(255,220,250,${0.7 * (1 - k)})`);
          }
          break;
        default: break;
      }
    }
    // 음파 폭풍
    for (const s of storms) {
      const k = 1 - s.t / 4;
      ctx.save();
      ctx.globalAlpha = 0.6;
      circle(ctx, s.x, s.y, s.radius, 'rgba(30,60,90,0.35)');
      for (let i = 0; i < 5; i++) {
        const a = t * 3 + i * 1.4;
        ctx.strokeStyle = `rgba(140,255,235,${0.45 + Math.sin(t * 8 + i) * 0.25})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * 14, s.y + Math.sin(a) * 14, 10 + (i % 3) * 9, a, a + 2.2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ── 미니맵 ────────────────────────────────────────────────────────────
  drawMinimap(ctx, game, view, w, h, owner = 0) {
    const m = game.map;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.mini, 0, 0, w, h);
    const S = w / m.w;
    // 자원
    for (const e of game.ents.values()) {
      if (e.kind !== 'resource' || e.dead) continue;
      ctx.fillStyle = e.rtype === 'geyser' ? '#ffb03a' : '#5fd8ff';
      ctx.fillRect(e.tx * S - 1, e.ty * S - 1, 2.4, 2.4);
    }
    // 시야 안개
    const v = game.vis[owner];
    ctx.globalAlpha = 0.85;
    const cr = game.creep;
    for (let y = 0; y < m.h; y++) {
      for (let x = 0; x < m.w; x++) {
        const s = v[y * m.w + x];
        if (s === 2) {
          if (cr && cr[y * m.w + x]) {
            ctx.globalAlpha = 0.55;
            ctx.fillStyle = 'rgba(160,80,200,0.75)';
            ctx.fillRect(x * S, y * S, S + 0.4, S + 0.4);
            ctx.globalAlpha = 0.85;
          }
          continue;
        }
        ctx.fillStyle = s === 1 ? 'rgba(4,8,12,0.45)' : 'rgba(2,5,8,0.92)';
        ctx.fillRect(x * S, y * S, S + 0.4, S + 0.4);
      }
    }
    ctx.globalAlpha = 1;
    // 유닛
    for (const e of game.ents.values()) {
      if (e.dead || e.kind === 'resource') continue;
      if (e.owner !== owner && !game.canSeeUnit(owner, e)) continue;
      const col = game.players[e.owner]?.color || '#fff';
      const isB = e.kind === 'building';
      ctx.fillStyle = col;
      const s = isB ? 3.4 : 2.2;
      ctx.fillRect((e.x / TILE) * S - s / 2, (e.y / TILE) * S - s / 2, s, s);
    }
    // 카메라 사각형
    const vr = view.visibleRect();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
    ctx.strokeRect((vr.x0 / TILE) * S, (vr.y0 / TILE) * S, ((vr.x1 - vr.x0) / TILE) * S, ((vr.y1 - vr.y0) / TILE) * S);
    ctx.restore();
  }

  // 초상화
  drawPortrait(ctx, type, kind, faction, ownerColorHex, t = 0) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const g = (ctx.__portraitDpr = 1);
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#16222e');
    bg.addColorStop(1, '#0a121a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h * 0.58);
    const scale = w / 70;
    ctx.scale(scale, scale);
    if (kind === 'building') {
      const b = { x: 0, y: 0, type, radius: BUILDINGS[type]?.radius || 20, progress: 1, facing: 0, queue: [] };
      ctx.translate(0, 6);
      drawBuilding(ctx, b, t, { teamColor: ownerColorHex, faction });
    } else {
      const e = { x: 0, y: 0, type, radius: 12, facing: -0.6, bob: 0 };
      drawUnit(ctx, e, t, { color: ownerColorHex, teamColor: ownerColorHex, faction });
    }
    ctx.restore();
  }

  drawUnitIcon(ctx, type, faction, colorHex) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2 + h * 0.08);
    const s = w / 52;
    ctx.scale(s, s);
    if (BUILDINGS[type]) {
      drawBuilding(ctx, { x: 0, y: 0, type, radius: BUILDINGS[type].radius || 20, progress: 1, facing: 0, queue: [] }, 0, { teamColor: colorHex, faction });
    } else {
      drawUnit(ctx, { x: 0, y: 0, type, radius: 10, facing: -0.6, bob: 0 }, 0, { color: colorHex, teamColor: colorHex, faction });
    }
    ctx.restore();
  }
}

function isRockNear(map, x, y) {
  return heightAtTile(map, x, y) === 9;
}

function drawHealthBar(ctx, e, selected) {
  const w = Math.max(22, e.radius * 1.7);
  const x = e.x - w / 2;
  const y = e.y - (e.kind === 'building' ? e.radius + 12 : e.radius + 12);
  const hp = Math.max(0, e.hp / e.hpMax);
  ctx.fillStyle = 'rgba(6,10,14,0.8)';
  ctx.fillRect(x - 1, y - 1, w + 2, 6);
  ctx.fillStyle = e.owner === 0 ? '#4bdc7a' : e.owner === 1 ? '#ff6152' : '#ffd166';
  ctx.fillRect(x, y, w * hp, 4);
  if (e.shieldMax > 0) {
    const sh = Math.max(0, e.shield / e.shieldMax);
    ctx.fillStyle = '#63d5ff';
    ctx.fillRect(x, y - 4, w * sh, 2.4);
  }
  if (selected) {
    ctx.fillStyle = 'rgba(230,245,255,0.9)';
    ctx.font = '9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(e.hp)}`, e.x, y - 5);
  }
}

function rect(ctx, x, y, w, h, fill, stroke, lw = 1) {
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.strokeRect(x, y, w, h); }
}
