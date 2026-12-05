// ===========================================================================
// EXO-FRONT — 전장 생성 (대칭형 1v1 맵 2종)
// 지형 높이: 0 저지대 · 1 램프/다리 · 2 고지대 · 9 바위(통행 불가)
// 높이 차이가 1을 넘으면 유닛이 지나갈 수 없어 절벽이 된다.
// ===========================================================================
import { TILE } from './data.js';

export const MAPS = [
  {
    id: 'ridge', name: '아르디스 능선', w: 96, h: 96,
    desc: '고지대 본진 → 램프 → 앞마당 고지 → 중앙 저지대. 두 개의 좁은 초크포인트를 누가 먼저 잡는가.',
    tags: ['고지대', '초크포인트', '앞마당'],
  },
  {
    id: 'canyon', name: '카이로스 협곡', w: 104, h: 96,
    desc: '깊은 협곡을 가로지르는 두 개의 다리. 측면 우회가 없어 병력 조합과 정찰이 승부를 가른다.',
    tags: ['협곡', '다리 2개', '측면 없음'],
  },
];

const idx = (m, x, y) => y * m.w + x;
export const heightAtTile = (m, tx, ty) => (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h ? 9 : m.height[idx(m, tx, ty)]);
export const heightAt = (m, x, y) => heightAtTile(m, Math.floor(x / TILE), Math.floor(y / TILE));
export const isWalkableTile = (m, tx, ty) => heightAtTile(m, tx, ty) < 9;
export const isWalkable = (m, x, y) => isWalkableTile(m, Math.floor(x / TILE), Math.floor(y / TILE));

function makeGrid(w, h) {
  const m = { w, h, height: new Int8Array(w * h), resources: [], starts: [], rocks: [] };
  m.height.fill(0);
  m.set = (x, y, v) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    m.height[idx(m, x, y)] = v;
    const mx = w - 1 - x, my = h - 1 - y;
    m.height[idx(m, mx, my)] = v;
  };
  // 양쪽에 동시에 칠한다 (점대칭 180°)
  m.disc = (cx, cy, r, v) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) m.set(x, y, v);
  };
  m.rect = (x0, y0, x1, y1, v) => {
    for (let y = Math.round(y0); y <= Math.round(y1); y++)
      for (let x = Math.round(x0); x <= Math.round(x1); x++) m.set(x, y, v);
  };
  m.capsule = (ax, ay, bx, by, half, v, only) => {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    for (let y = Math.floor(Math.min(ay, by) - half); y <= Math.ceil(Math.max(ay, by) + half); y++) {
      for (let x = Math.floor(Math.min(ax, bx) - half); x <= Math.ceil(Math.max(ax, bx) + half); x++) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len)));
        const px = ax + dx * t, py = ay + dy * t;
        if (Math.hypot(x - px, y - py) <= half) {
          if (only && !only(x, y)) continue;
          m.set(x, y, v);
        }
      }
    }
  };
  return m;
}

function findSpot(m, cx, cy, r0, r1, want = (x, y) => true) {
  for (let r = r0; r <= r1; r += 0.5) {
    const steps = Math.max(8, Math.round(r * 7));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
      if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1) continue;
      if (heightAtTile(m, x, y) !== 2) continue;
      if (!want(x, y)) continue;
      return { x, y };
    }
  }
  return null;
}

// 한 진영의 기지: 사령부 자리 + 미네랄 8 / 가스 2 (앞마당은 6 / 2)
function addBase(m, cx, cy, angle, minerals, geysers, isMain = false) {
  const add = (kind, tx, ty, amount) => {
    m.resources.push({ kind, tx, ty, amount });
    const mx = m.w - 1 - tx, my = m.h - 1 - ty;
    if (mx !== tx || my !== ty) m.resources.push({ kind, tx: mx, ty: my, amount });
  };
  const taken = (x, y) => m.resources.some((r) => r.tx === x && r.ty === y) || Math.hypot(x - cx, y - cy) < 1.6;
  // 미네랄 부채꼴
  for (let i = 0; i < minerals; i++) {
    const a = angle + (i / Math.max(1, minerals - 1) - 0.5) * 2.0;
    const r = 3.85 + (i % 2 === 0 ? 0 : 0.55);
    let x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    if (taken(x, y) || heightAtTile(m, x, y) !== 2) {
      const s = findSpot(m, cx, cy, 3.2, 6.5, (px, py) => !taken(px, py));
      if (s) { x = s.x; y = s.y; }
    }
    add('mineral', x, y, 2400);
  }
  // 가스 간헐천
  for (let i = 0; i < geysers; i++) {
    const a = angle + (i === 0 ? -1.55 : 1.55);
    const x = Math.round(cx + Math.cos(a) * 4.5), y = Math.round(cy + Math.sin(a) * 4.5);
    add('geyser', x, y, 3000);
  }
  if (isMain) {
    m.starts.push({ tx: cx, ty: cy });
    const mx = m.w - 1 - cx, my = m.h - 1 - cy;
    if (mx !== cx || my !== cy) m.starts.push({ tx: mx, ty: my });
  }
  return { tx: cx, ty: cy };
}

function ridge() {
  const m = makeGrid(96, 96);
  // 본진 고지
  m.disc(18, 18, 12.6, 2);
  // 앞마당 고지
  m.disc(38, 38, 8.4, 2);
  // 본진 ↔ 앞마당 램프
  m.capsule(25, 25, 32, 32, 3.4, 1);
  // 앞마당 ↔ 중앙 램프
  m.capsule(42.6, 42.6, 50.5, 50.5, 3.4, 1);
  // 앞마당 옆 통로 (측면 우회)
  m.capsule(45.5, 30.5, 41.5, 33.6, 2.6, 1);
  // 중앙 바위지대 (엄폐물)
  m.disc(49, 28, 2.2, 9);
  m.disc(28, 49, 2.2, 9);
  m.disc(55, 49, 1.6, 9);
  m.disc(49, 55, 1.6, 9);
  m.disc(63, 36, 2.0, 9);
  m.disc(36, 63, 2.0, 9);
  m.disc(33, 17, 1.8, 9);
  m.disc(17, 33, 1.8, 9);
  // 본진 뒤쪽 움푹한 지형
  m.disc(7, 7, 4.5, 2);
  addBase(m, 18, 18, Math.PI * 1.25, 8, 2, true);
  addBase(m, 38, 38, Math.PI * 0.75, 8, 2);
  return m;
}

function canyon() {
  const m = makeGrid(104, 96);
  m.height.fill(2);
  // 협곡 (저지대)
  m.rect(40, 0, 63, 95, 0);
  // 다리 2개 (협곡을 가로지르는 램프)
  m.rect(38, 27, 65, 34, 1);
  m.rect(38, 61, 65, 68, 1);
  // 다리 입구를 부드럽게
  m.rect(37, 27, 37, 34, 1);
  m.rect(66, 27, 66, 34, 1);
  m.rect(37, 61, 37, 68, 1);
  m.rect(66, 61, 66, 68, 1);
  // 앞마당 포켓 (본진 위쪽) — 한쪽 램프로만 들어간다
  m.disc(22, 22, 7.4, 2);
  m.capsule(26, 30, 26, 36, 3.0, 1);
  // 본진 고지
  m.disc(16, 48, 12.4, 2);
  // 두 기지 사이 능선
  m.disc(26, 48, 8.0, 2);
  // 바위
  m.disc(52, 48, 2.6, 9);
  m.disc(48, 48, 1.4, 9);
  m.disc(58, 20, 2.0, 9);
  m.disc(20, 86, 2.0, 9);
  m.disc(58, 76, 2.0, 9);
  m.disc(20, 10, 2.0, 9);
  addBase(m, 16, 48, Math.PI, 8, 2, true);
  addBase(m, 22, 22, Math.PI * 1.5, 8, 2);
  return m;
}

export function buildMap(id) {
  const meta = MAPS.find((x) => x.id === id) || MAPS[0];
  const m = meta.id === 'canyon' ? canyon() : ridge();
  m.id = meta.id; m.name = meta.name; m.desc = meta.desc;
  // 미네랄·가스 타일은 건설 불가 표시용 집합
  m.blocked = new Set();
  for (const r of m.resources) m.blocked.add(r.ty * m.w + r.tx);
  return m;
}

export function tileCenter(tx, ty) { return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 }; }

// 건설 가능 여부 (지형만)
export function terrainBuildable(m, tx, ty) {
  const h = heightAtTile(m, tx, ty);
  if (h > 2) return false;
  return true;
}
