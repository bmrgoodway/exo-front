// ===========================================================================
// EXO-FRONT — 전장 렌더러 (지형 베이크 · 시야 안개 · 미니맵 · 이펙트)
// ===========================================================================
import { TILE, UNITS, BUILDINGS } from './data.js';
import { heightAtTile } from './map.js';
import { drawUnit, drawBuilding, drawResource, drawIcon, poly, circle, drawShadow } from './draw.js';
import { tex, sprite, bbox, onAssetsReady, state as assetState } from './assets.js';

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
    // 텍스처가 늦게 도착하면 지형을 다시 굽는다
    onAssetsReady(() => { this._rebake = true; });
  }

  bakeTerrain(map) {
    const W = map.w * TILE, H = map.h * TILE;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#080c10'; g.fillRect(0, 0, W, H);

    const dirt = tex('dirt'), metal = tex('metal'), rock = tex('rock');
    const P = {
      dirt: dirt ? g.createPattern(dirt, 'repeat') : null,
      metal: metal ? g.createPattern(metal, 'repeat') : null,
      rock: rock ? g.createPattern(rock, 'repeat') : null,
    };
    const rid = (x, y, s = 1) => hash(x * s, y * s);
    const tile = (x, y) => heightAtTile(map, x, y);

    // ── 1. 높이별 바닥: 텍스처 타일을 영역 전체에 깔고 톤을 입힌다 ──────────
    const regionPath = (heights) => {
      g.beginPath();
      for (let y = 0; y < map.h; y++) {
        for (let x = 0; x < map.w; x++) {
          const h = tile(x, y);
          if (!heights(h)) continue;
          // 타일 사이 1px 이음새(격자감)가 남지 않도록 살짝 겹쳐 칠한다
          g.rect(x * TILE - 0.7, y * TILE - 0.7, TILE + 1.4, TILE + 1.4);
        }
      }
    };
    const paint = (heights, pattern, base, tint, alpha = 1) => {
      if (!pattern) { // 텍스처 로딩 전: 단색 베이스
        regionPath(heights);
        g.fillStyle = base; g.fill();
        return;
      }
      g.save();
      regionPath(heights);
      g.clip();
      g.fillStyle = pattern;
      g.globalAlpha = alpha;
      g.fill();
      g.globalAlpha = 1;
      if (tint) {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = tint;
        g.fill();
        g.globalCompositeOperation = 'source-over';
      }
      g.restore();
    };

    // 저지대(0) — 마른 흙 · 아스팔트 (따뜻한 톤)
    paint((h) => h === 0, P.dirt, '#4a3d2c', 'rgba(120,104,82,1)');
    // 경사로(1) — 금속 그레이팅 (가장 밝게, 걸을 수 있는 곳)
    paint((h) => h === 1, P.metal, '#6a5c46', 'rgba(196,172,132,1)');
    // 고지대(2) — 강판 데크 (차가운 청회색)
    paint((h) => h === 2, P.metal, '#35434f', 'rgba(96,116,140,1)');
    // 바위(9)
    paint((h) => h === 9, P.rock, '#1b2028', 'rgba(80,86,98,1)');

    // 저지대 따뜻한 기운 · 고지대 차가운 기운
    g.save();
    regionPath((h) => h === 0); g.clip();
    g.globalCompositeOperation = 'overlay';
    g.fillStyle = 'rgba(150,92,42,0.22)'; g.fill();
    g.restore();
    g.save();
    regionPath((h) => h === 2); g.clip();
    g.globalCompositeOperation = 'overlay';
    g.fillStyle = 'rgba(56,120,180,0.14)'; g.fill();
    g.restore();
    g.globalCompositeOperation = 'source-over';

    // ── 2. 큰 덩어리 명암 (타일 격자감 제거) ────────────────────────────────
    for (let i = 0; i < 90; i++) {
      const bx = rid(i, 3, 3.7) * W, by = rid(i, 7, 2.9) * H;
      const r = 120 + rid(i, 11, 5.1) * 330;
      const dark = rid(i, 13, 1.7) > 0.45;
      const gg = g.createRadialGradient(bx, by, 0, bx, by, r);
      gg.addColorStop(0, dark ? 'rgba(0,0,0,0.16)' : 'rgba(150,180,210,0.055)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gg;
      g.fillRect(bx - r, by - r, r * 2, r * 2);
    }

    // ── 3. 바닥 데칼 · 디테일 ──────────────────────────────────────────────
    // (a) 균열
    for (let i = 0; i < 160; i++) {
      let x = rid(i, 21, 6.3) * W, y = rid(i, 23, 4.7) * H;
      if (tile(Math.floor(x / TILE), Math.floor(y / TILE)) === 9) continue;
      const steps = 3 + Math.floor(rid(i, 25, 3.1) * 4);
      let a = rid(i, 27, 1.3) * Math.PI * 2;
      const seg = 8 + rid(i, 29, 2.2) * 16;
      g.strokeStyle = 'rgba(0,0,0,0.30)'; g.lineWidth = 1 + rid(i, 31, 1.1) * 1.6;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < steps; s++) {
        a += (rid(i * 7 + s, 33, 3.3) - 0.5) * 1.1;
        x += Math.cos(a) * seg; y += Math.sin(a) * seg;
        g.lineTo(x, y);
      }
      g.stroke();
      g.strokeStyle = 'rgba(190,215,235,0.045)'; g.lineWidth = 0.8;
      g.stroke();
    }
    // (b) 자갈 · 작은 돌
    for (let i = 0; i < 420; i++) {
      const x = rid(i, 41, 7.7) * W, y = rid(i, 43, 5.9) * H;
      if (tile(Math.floor(x / TILE), Math.floor(y / TILE)) === 9) continue;
      const r = 1.4 + rid(i, 45, 2.3) * 3.4;
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.ellipse(x + 1, y + 1.2, r, r * 0.6, 0, 0, TAU); g.fill();
      g.fillStyle = `rgba(${120 + rid(i, 47, 1.9) * 60 | 0},${112 + rid(i, 49, 2.7) * 50 | 0},${98 + rid(i, 51, 1.1) * 46 | 0},0.7)`;
      g.beginPath(); g.ellipse(x, y, r, r * 0.62, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath(); g.ellipse(x - r * 0.25, y - r * 0.3, r * 0.5, r * 0.3, 0, 0, TAU); g.fill();
    }
    // (c) 고지대 강판 이음새 · 리벳
    for (let i = 0; i < 70; i++) {
      const x = rid(i, 61, 4.1) * W, y = rid(i, 63, 3.7) * H;
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (tile(tx, ty) !== 2) continue;
      const horiz = rid(i, 65, 1.3) > 0.5;
      const len = 40 + rid(i, 67, 2.9) * 140;
      g.strokeStyle = 'rgba(6,12,18,0.42)'; g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y); g.lineTo(horiz ? x + len : x, horiz ? y : y + len);
      g.stroke();
      g.strokeStyle = 'rgba(190,220,245,0.10)'; g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y + 1.6); g.lineTo(horiz ? x + len : x, horiz ? y + 1.6 : y + len + 1.6);
      g.stroke();
      for (let k = 0; k < 4; k++) {
        const px = horiz ? x + 8 + k * (len - 16) / 3 : x + 5;
        const py = horiz ? y + 5 : y + 8 + k * (len - 16) / 3;
        g.fillStyle = 'rgba(10,16,22,0.5)';
        g.beginPath(); g.arc(px, py, 1.7, 0, TAU); g.fill();
        g.fillStyle = 'rgba(200,225,245,0.18)';
        g.beginPath(); g.arc(px - 0.4, py - 0.5, 1.1, 0, TAU); g.fill();
      }
    }
    // (d) 경사로 셰브런 — 높은 쪽을 향해
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        if (tile(x, y) !== 1) continue;
        if ((x + y) % 2) continue;
        const px = x * TILE + 16, py = y * TILE + 16;
        let gx = 0, gy = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const dh = tile(x + dx, y + dy) - 1;
          if (dh > 0) { gx += dx * dh; gy += dy * dh; }
        }
        const a = (gx || gy) ? Math.atan2(gy, gx) : -Math.PI / 2;
        g.save();
        g.translate(px, py);
        g.rotate(a + Math.PI / 2);
        g.strokeStyle = 'rgba(255,214,140,0.10)'; g.lineWidth = 2.6;
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.moveTo(-11, -6 + k * 7);
          g.lineTo(0, -12 + k * 7);
          g.lineTo(11, -6 + k * 7);
          g.stroke();
        }
        g.restore();
      }
    }
    // (e) 마른 풀 · 잡초
    for (let i = 0; i < 260; i++) {
      const x = rid(i, 71, 5.3) * W, y = rid(i, 73, 4.3) * H;
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (tile(tx, ty) !== 0) continue;
      const n = 3 + Math.floor(rid(i, 75, 2.1) * 4);
      g.strokeStyle = rid(i, 77, 1.9) > 0.5 ? 'rgba(96,104,64,0.55)' : 'rgba(120,104,68,0.45)';
      g.lineWidth = 1.2;
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (rid(i * 3 + k, 79, 3.1) - 0.5) * 1.5;
        const len = 4 + rid(i * 5 + k, 81, 1.7) * 7;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
      }
    }

    // (f) 타이어 자국 · 그을린 자리
    for (let i = 0; i < 26; i++) {
      let x = rid(i, 91, 3.9) * W, y = rid(i, 93, 4.9) * H;
      if (tile(Math.floor(x / TILE), Math.floor(y / TILE)) > 2) continue;
      const a = rid(i, 95, 1.3) * Math.PI * 2;
      const len = 60 + rid(i, 97, 3.1) * 120;
      g.save();
      g.translate(x, y); g.rotate(a);
      for (const o of [-5, 5]) {
        g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 2.6;
        g.beginPath(); g.moveTo(-len / 2, o); g.lineTo(len / 2, o); g.stroke();
        g.strokeStyle = 'rgba(200,210,220,0.05)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(-len / 2, o + 1.6); g.lineTo(len / 2, o + 1.6); g.stroke();
      }
      g.restore();
    }
    for (let i = 0; i < 22; i++) {
      const x = rid(i, 101, 5.7) * W, y = rid(i, 103, 6.1) * H;
      if (tile(Math.floor(x / TILE), Math.floor(y / TILE)) > 2) continue;
      const r = 14 + rid(i, 105, 2.1) * 26;
      const gg = g.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, 'rgba(8,6,4,0.42)');
      gg.addColorStop(0.6, 'rgba(10,8,6,0.20)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gg;
      g.beginPath(); g.ellipse(x, y, r, r * 0.74, rid(i, 107, 1.9) * 3, 0, TAU); g.fill();
    }

    // ── 4. 절벽면 · 그림자 ─────────────────────────────────────────────────
    const clif = (x, y, px, py, dir, lvl) => {
      const th = lvl >= 2 ? 34 : 20;           // 높이 차만큼 벽이 두껍게 보인다
      // 벽은 낮은 쪽 바닥에 그린다 (고지대를 깎지 않는다)
      const strip = dir === 'e'
        ? { x: px + TILE - 1, y: py - 3, w: th, h: TILE + 6 }
        : { x: px - 3, y: py + TILE - 1, w: TILE + 6, h: th };
      g.save();
      g.beginPath(); g.rect(strip.x, strip.y, strip.w, strip.h); g.clip();
      if (P.rock) {
        g.fillStyle = P.rock;
        g.fillRect(strip.x - 70, strip.y - 70, strip.w + 140, strip.h + 140);
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = 'rgba(112,120,134,1)';
        g.fillRect(strip.x - 70, strip.y - 70, strip.w + 140, strip.h + 140);
        g.globalCompositeOperation = 'source-over';
      } else {
        g.fillStyle = '#3b444e'; g.fillRect(strip.x, strip.y, strip.w, strip.h);
      }
      // 돌 층리 (벽을 가로지르는 선)
      g.strokeStyle = 'rgba(10,14,20,0.32)'; g.lineWidth = 1.3;
      for (let k = 1; k < 4; k++) {
        if (dir === 'e') {
          const gy2 = strip.y + (strip.h * k) / 4;
          g.beginPath(); g.moveTo(strip.x, gy2); g.lineTo(strip.x + strip.w, gy2); g.stroke();
        } else {
          const gx2 = strip.x + (strip.w * k) / 4;
          g.beginPath(); g.moveTo(gx2, strip.y); g.lineTo(gx2, strip.y + strip.h); g.stroke();
        }
      }
      // 위쪽(고지대 쪽)은 밝게, 아래로 갈수록 어둡게
      const grad = dir === 'e'
        ? g.createLinearGradient(strip.x, 0, strip.x + strip.w, 0)
        : g.createLinearGradient(0, strip.y, 0, strip.y + strip.h);
      grad.addColorStop(0, 'rgba(255,255,255,0.24)');
      grad.addColorStop(0.28, 'rgba(0,0,0,0.08)');
      grad.addColorStop(1, 'rgba(0,0,0,0.78)');
      g.fillStyle = grad;
      g.fillRect(strip.x, strip.y, strip.w, strip.h);
      g.restore();
      // 고지대 쪽 밝은 모서리 (벽 위 턱)
      g.fillStyle = 'rgba(212,238,255,0.40)';
      if (dir === 'e') g.fillRect(px + TILE - 2.5, py, 3, TILE);
      else g.fillRect(px, py + TILE - 2.5, TILE, 3);
      // 벽이 끝나는 자리에 떨어지는 그림자
      const sh = dir === 'e'
        ? g.createLinearGradient(px + TILE + th, 0, px + TILE + th + 26, 0)
        : g.createLinearGradient(0, py + TILE + th, 0, py + TILE + th + 26);
      sh.addColorStop(0, 'rgba(0,0,0,0.42)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sh;
      if (dir === 'e') g.fillRect(px + TILE + th, py - 3, 28, TILE + 6);
      else g.fillRect(px - 3, py + TILE + th, TILE + 6, 28);
    };

    // 이웃 고지대의 그늘 (벽보다 먼저)
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const h = tile(x, y);
        if (h > 8) continue;
        const px = x * TILE, py = y * TILE;
        const wN = tile(x - 1, y), nN = tile(x, y - 1);
        if (wN > h + 1 && wN <= 8) {
          const sh = g.createLinearGradient(px, 0, px + 14, 0);
          sh.addColorStop(0, 'rgba(0,0,0,0.34)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = sh; g.fillRect(px, py, 14, TILE);
        }
        if (nN > h + 1 && nN <= 8) {
          const sh = g.createLinearGradient(0, py, 0, py + 14);
          sh.addColorStop(0, 'rgba(0,0,0,0.30)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = sh; g.fillRect(px, py, TILE, 14);
        }
      }
    }
    // 절벽면
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const h = tile(x, y);
        if (h > 8) continue;
        const px = x * TILE, py = y * TILE;
        const e = tile(x + 1, y), s = tile(x, y + 1);
        // 높이 차 1은 걸어 내려갈 수 있는 경사 → 벽을 세우지 않고 부드러운 턱만
        if (e < h - 1) clif(x, y, px, py, 'e', h - e);
        else if (e === h - 1) {
          g.fillStyle = 'rgba(212,238,255,0.16)';
          g.fillRect(px + TILE - 1.5, py, 2, TILE);
        }
        if (s < h - 1) clif(x, y, px, py, 's', h - s);
        else if (s === h - 1) {
          g.fillStyle = 'rgba(212,238,255,0.16)';
          g.fillRect(px, py + TILE - 1.5, TILE, 2);
        }
      }
    }

    // ── 5. 바위(통행 불가) ────────────────────────────────────────────────
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        if (tile(x, y) !== 9) continue;
        const px = x * TILE, py = y * TILE;
        const n = hash(x * 3.1 + 1, y * 5.7 + 2);
        const ox = (hash(x * 1.7, y * 2.3) - 0.5) * 8;
        const oy = (hash(x * 4.3, y * 1.9) - 0.5) * 8;
        const r = 13 + n * 7;
        g.save();
        g.translate(px + 16 + ox, py + 17 + oy);
        g.rotate((n - 0.5) * 1.1);
        // 그림자
        g.fillStyle = 'rgba(0,0,0,0.42)';
        g.beginPath(); g.ellipse(3, 6, r * 1.05, r * 0.62, 0, 0, TAU); g.fill();
        // 돌덩이
        g.beginPath();
        const pts = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          const rr = r * (0.82 + hash(x * 7 + i, y * 11) * 0.35);
          pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.86]);
        }
        pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.closePath();
        g.fillStyle = '#39434e'; g.fill();
        g.strokeStyle = 'rgba(6,10,14,0.9)'; g.lineWidth = 1.3; g.stroke();
        // 윗면 밝은 면
        g.fillStyle = 'rgba(150,175,200,0.28)';
        g.beginPath(); g.ellipse(-r * 0.22, -r * 0.34, r * 0.52, r * 0.3, 0.4, 0, TAU); g.fill();
        g.fillStyle = 'rgba(10,16,22,0.35)';
        g.beginPath(); g.ellipse(r * 0.3, r * 0.22, r * 0.4, r * 0.2, 0.3, 0, TAU); g.fill();
        g.restore();
      }
    }

    // ── 6. 진영 표식 ───────────────────────────────────────────────────────
    for (const st of map.starts) {
      const cx = st.tx * TILE + 16, cy = st.ty * TILE + 16;
      g.save();
      g.strokeStyle = 'rgba(130,205,255,0.20)'; g.lineWidth = 2;
      g.setLineDash([10, 12]);
      g.beginPath(); g.arc(cx, cy, 5.2 * TILE, 0, TAU); g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(130,205,255,0.28)';
      g.beginPath(); g.arc(cx, cy, 1.7 * TILE, 0, TAU); g.stroke();
      g.restore();
    }

    // ── 7. 전장 조명 (비네트 · 따뜻한 하이라이트) ───────────────────────────
    const vig = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.62);
    vig.addColorStop(0, 'rgba(120,160,200,0.02)');
    vig.addColorStop(1, 'rgba(0,0,0,0.20)');
    g.fillStyle = vig; g.fillRect(0, 0, W, H);

    this.terrain = c;
  }

  bakeMinimap(map) {
    const c = document.createElement('canvas');
    c.width = map.w; c.height = map.h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    if (this.terrain) {
      g.drawImage(this.terrain, 0, 0, map.w, map.h);
      g.fillStyle = 'rgba(6,12,18,0.28)';
      g.fillRect(0, 0, map.w, map.h);
    } else {
      for (let y = 0; y < map.h; y++) {
        for (let x = 0; x < map.w; x++) {
          const h = heightAtTile(map, x, y);
          g.fillStyle = h === 0 ? '#3b3226' : h === 1 ? '#5a5344' : h === 2 ? '#33414e' : '#11161c';
          g.fillRect(x, y, 1, 1);
        }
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
    if (this._rebake) {
      this._rebake = false;
      this.bakeTerrain(game.map);
      this.bakeMinimap(game.map);
      this.creepVersion = -1;
    }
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

    // 발사체 (+ 잔광 트레일)
    for (const p of game.projectiles) {
      const ang = Math.atan2(p.y - p.ty, p.x - p.tx);
      if (p.kind === 'shell') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 11);
        gg.addColorStop(0, 'rgba(255,235,170,0.9)');
        gg.addColorStop(1, 'rgba(255,150,40,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, TAU); ctx.fill();
        ctx.restore();
        circle(ctx, p.x, p.y, 3, '#fff2c0', '#8a6210', 1);
      } else if (p.kind === 'missile') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang - Math.PI);
        ctx.strokeStyle = 'rgba(255,190,110,0.35)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-16, 0); ctx.stroke();
        rect(ctx, -5, -1.5, 10, 3, '#e9eef5', '#3a4450', 0.8);
        rect(ctx, 3, -1.5, 3, 3, '#ff8a3a');
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        circle(ctx, p.x - Math.cos(ang) * 6, p.y - Math.sin(ang) * 6, 4, 'rgba(255,190,90,0.55)');
        ctx.restore();
      } else if (p.kind === 'flame') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        circle(ctx, p.x, p.y, 8, 'rgba(255,120,40,0.45)');
        circle(ctx, p.x, p.y, 4.5, 'rgba(255,200,90,0.7)');
        circle(ctx, p.x, p.y, 2, 'rgba(255,255,220,0.9)');
        ctx.restore();
      } else if (p.kind === 'laser' || p.kind === 'arc' || p.kind === 'spine' || p.kind === 'glave' || p.kind === 'spore') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const col = p.kind === 'glave' ? '180,120,255' : p.kind === 'spine' ? '235,200,255' : p.kind === 'spore' ? '170,255,205' : '120,235,255';
        const gg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 12);
        gg.addColorStop(0, `rgba(${col},0.85)`);
        gg.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, TAU); ctx.fill();
        ctx.restore();
        circle(ctx, p.x, p.y, 2.6, '#ffffff');
      } else {
        // 총알 트레이서
        ctx.save();
        ctx.strokeStyle = 'rgba(255,236,170,0.85)'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(ang) * 9, p.y - Math.sin(ang) * 9);
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        circle(ctx, p.x, p.y, 4.5, 'rgba(255,220,140,0.55)');
        circle(ctx, p.x, p.y, 1.8, '#fffbe8');
        ctx.restore();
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
    const S = 24;
    if (this.creepVersion !== game.creepVersion || !this.creepCanvas) {
      this.creepVersion = game.creepVersion;
      const m = game.map;
      // 1) 타일 점막 마스크
      const mask = document.createElement('canvas');
      mask.width = m.w; mask.height = m.h;
      const mg = mask.getContext('2d');
      const data = mg.createImageData(m.w, m.h);
      for (let i = 0; i < m.w * m.h; i++) {
        const o = i * 4;
        data.data[o] = 255; data.data[o + 1] = 255; data.data[o + 2] = 255;
        data.data[o + 3] = game.creep[i] ? 255 : 0;
      }
      mg.putImageData(data, 0, 0);
      // 2) 부드러운 가장자리
      const soft = document.createElement('canvas');
      soft.width = m.w * S; soft.height = m.h * S;
      const sg = soft.getContext('2d');
      sg.imageSmoothingEnabled = true;
      sg.filter = 'blur(7px)';
      sg.drawImage(mask, 0, 0, soft.width, soft.height);
      sg.filter = 'none';

      // 3) 점막 텍스처
      const c = document.createElement('canvas');
      c.width = soft.width; c.height = soft.height;
      const g = c.getContext('2d');
      const img = tex('creep');
      if (img) {
        const pat = g.createPattern(img, 'repeat');
        g.fillStyle = pat;
        g.fillRect(0, 0, c.width, c.height);
        g.globalCompositeOperation = 'overlay';
        g.fillStyle = 'rgba(150,90,190,0.55)';
        g.fillRect(0, 0, c.width, c.height);
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = 'rgba(180,140,210,1)';
        g.fillRect(0, 0, c.width, c.height);
        g.globalCompositeOperation = 'source-over';
      } else {
        g.fillStyle = '#6a3a7e';
        g.fillRect(0, 0, c.width, c.height);
      }
      // 4) 점막 살덩이 결 · 테두리
      for (let y = 0; y < m.h; y++) {
        for (let x = 0; x < m.w; x++) {
          if (!game.creep[y * m.w + x]) continue;
          const n = Math.sin(x * 12.9898 + y * 78.233) * 0.5 + 0.5;
          if (n > 0.82) {
            g.strokeStyle = 'rgba(226,180,255,0.26)';
            g.lineWidth = 2.2;
            g.beginPath();
            g.arc(x * S + S / 2, y * S + S / 2, 5 + n * 6, n * 3, n * 3 + 2.2);
            g.stroke();
          }
        }
      }
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(soft, 0, 0);
      g.globalCompositeOperation = 'source-over';
      this.creepCanvas = c;
      this.creepSoft = soft;
    }
    ctx.save();
    // 바깥 보랏빛 번짐 (아주 약하게)
    ctx.globalAlpha = 0.12;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.creepSoft, 0, 0, game.map.w * TILE, game.map.h * TILE);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.97;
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
      const a = s === 2 ? 0 : s === 1 ? 96 : 244;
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
        case 'muzzle': {
          ctx.save();
          ctx.translate(e.x, e.y);
          ctx.rotate(e.a || 0);
          ctx.globalCompositeOperation = 'lighter';
          const L = (e.big ? 20 : 12) * (0.6 + (1 - k));
          const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, L);
          gr.addColorStop(0, `rgba(255,250,220,${0.95 * (1 - k)})`);
          gr.addColorStop(0.45, `rgba(255,190,90,${0.6 * (1 - k)})`);
          gr.addColorStop(1, 'rgba(255,120,30,0)');
          ctx.fillStyle = gr;
          ctx.beginPath(); ctx.moveTo(0, -(e.big ? 7 : 4)); ctx.lineTo(L, 0); ctx.lineTo(0, (e.big ? 7 : 4)); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.arc(0, 0, (e.big ? 6 : 3.5), 0, TAU); ctx.fill();
          ctx.restore();
          break;
        }
        case 'hit':
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          circle(ctx, e.x, e.y, 3 + k * 7, `rgba(255,210,120,${0.35 * (1 - k)})`);
          circle(ctx, e.x, e.y, 1.6 + k * 3, `rgba(255,250,220,${0.9 * (1 - k)})`);
          ctx.restore();
          break;
        case 'melee':
          ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.a || 0);
          ctx.strokeStyle = `rgba(220,250,255,${1 - k})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, 10 + k * 8, -0.9, 0.9); ctx.stroke();
          ctx.restore();
          break;
        case 'laser':
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = `rgba(60,170,255,${0.32 * (1 - k)})`; ctx.lineWidth = 9 * (1 - k) + 2;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          ctx.strokeStyle = `rgba(150,235,255,${0.95 * (1 - k)})`; ctx.lineWidth = 3.4;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - k)})`; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          circle(ctx, e.x2, e.y2, 5 * (1 - k) + 1.5, `rgba(190,245,255,${0.7 * (1 - k)})`);
          ctx.restore();
          break;
        case 'arc':
          ctx.strokeStyle = `rgba(120,255,220,${0.9 * (1 - k)})`; ctx.lineWidth = 3.4;
          ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
          circle(ctx, e.x2, e.y2, 4 + k * 5, `rgba(120,255,220,${0.6 * (1 - k)})`);
          break;
        case 'explosion': {
          const R = e.r || 26;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const gl = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, R * (1.2 + k));
          gl.addColorStop(0, `rgba(255,240,200,${0.85 * (1 - k)})`);
          gl.addColorStop(0.35, `rgba(255,160,60,${0.55 * (1 - k)})`);
          gl.addColorStop(1, 'rgba(255,90,20,0)');
          ctx.fillStyle = gl;
          ctx.beginPath(); ctx.arc(e.x, e.y, R * (1.2 + k), 0, TAU); ctx.fill();
          ctx.restore();
          circle(ctx, e.x, e.y, R * (0.42 + k * 0.9), `rgba(255,150,50,${0.5 * (1 - k)})`);
          circle(ctx, e.x, e.y, R * (0.24 + k * 0.6), `rgba(255,240,190,${0.75 * (1 - k)})`);
          // 파편
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * TAU + e.x * 0.02;
            const d = R * (0.3 + k * 1.5);
            circle(ctx, e.x + Math.cos(a) * d, e.y + Math.sin(a) * d * 0.7, Math.max(0.7, 2.6 * (1 - k)), `rgba(255,210,140,${0.8 * (1 - k)})`);
          }
          // 연기
          ctx.fillStyle = `rgba(30,28,30,${0.22 * (1 - k)})`;
          ctx.beginPath(); ctx.ellipse(e.x, e.y - R * 0.28 * k, R * (0.55 + k * 0.7), R * (0.4 + k * 0.5), 0, 0, TAU); ctx.fill();
          break;
        }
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
      ctx.globalAlpha = 0.7;
      const gl = ctx.createRadialGradient(s.x, s.y, s.radius * 0.15, s.x, s.y, s.radius);
      gl.addColorStop(0, 'rgba(90,255,235,0.30)');
      gl.addColorStop(0.6, 'rgba(40,120,180,0.22)');
      gl.addColorStop(1, 'rgba(20,50,90,0.05)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.radius, 0, TAU); ctx.fill();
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
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#16222e');
    bg.addColorStop(1, '#080e14');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // 진영 색 후광
    const gl = ctx.createRadialGradient(w / 2, h * 0.62, 2, w / 2, h * 0.62, w * 0.62);
    gl.addColorStop(0, `${ownerColorHex}44`);
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, w, h);
    // 격자
    ctx.strokeStyle = 'rgba(120,180,220,0.07)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(w * i / 4, 0); ctx.lineTo(w * i / 4, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, h * i / 4); ctx.lineTo(w, h * i / 4); ctx.stroke();
    }
    const key = type;
    const im = sprite(key);
    if (im) {
      const bb = bbox(key);
      const pad = w * 0.10;
      const availW = w - pad * 2, availH = h - pad * 2;
      const cw = Math.max(0.08, bb[2] - bb[0]), ch = Math.max(0.08, bb[3] - bb[1]);
      const size = Math.min(availW / cw, availH / ch);
      const cx = (bb[0] + bb[2]) / 2, bottom = bb[3];
      ctx.drawImage(im, w / 2 - cx * size, h - pad * 0.6 - bottom * size, size, size);
    } else if (kind === 'building') {
      ctx.translate(w / 2, h * 0.58);
      const scale = w / 70;
      ctx.scale(scale, scale);
      const b = { x: 0, y: 0, type, radius: BUILDINGS[type]?.radius || 20, progress: 1, facing: 0, queue: [] };
      ctx.translate(0, 6);
      drawBuilding(ctx, b, t, { teamColor: ownerColorHex, faction });
    } else {
      ctx.translate(w / 2, h * 0.58);
      const scale = w / 70;
      ctx.scale(scale, scale);
      const e = { x: 0, y: 0, type, radius: 12, facing: -0.6, bob: 0 };
      drawUnit(ctx, e, t, { color: ownerColorHex, teamColor: ownerColorHex, faction });
    }
    ctx.restore();
  }

  drawUnitIcon(ctx, type, faction, colorHex) {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const im = sprite(type);
    if (im) {
      const bb = bbox(type);
      const pad = w * 0.06;
      const availW = w - pad * 2, availH = h - pad * 2;
      const cw = Math.max(0.08, bb[2] - bb[0]), ch = Math.max(0.08, bb[3] - bb[1]);
      const size = Math.min(availW / cw, availH / ch);
      const cx = (bb[0] + bb[2]) / 2, bottom = bb[3];
      ctx.drawImage(im, w / 2 - cx * size, h - pad - bottom * size, size, size);
      return;
    }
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
  const im = sprite(e.kind === 'building' && e.type === 'hatchery' ? (e.tier === 3 ? 'hatchery3' : e.tier === 2 ? 'hatchery2' : 'hatchery') : e.type);
  let y;
  if (im) {
    const bb = bbox(e.type === 'hatchery' ? 'hatchery' : e.type);
    const s = e.kind === 'building' ? Math.max(44, e.radius * 2.65) : e.radius * (e.air ? 4.0 : 3.4);
    const top = e.kind === 'building' ? e.y + e.radius * 0.5 - bb[3] * s + bb[1] * s : e.y - bb[3] * s + bb[1] * s + (e.air ? -12 : 0);
    y = top - 9;
  } else {
    y = e.y - (e.kind === 'building' ? e.radius + 12 : e.radius + 12);
  }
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
