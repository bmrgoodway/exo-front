// ===========================================================================
// EXO-FRONT — 1v1 온라인 (Supabase Realtime Broadcast · 호스트 권위)
// ===========================================================================
import { supabase } from '../supabase.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode() {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export class Net {
  constructor() {
    this.ch = null;
    this.code = '';
    this.role = '';
    this.myId = Math.random().toString(36).slice(2, 10);
    this.handlers = {};
    this.connected = false;
    this.peers = [];
  }

  async open(code, role, meta, handlers = {}) {
    this.close();
    this.code = code;
    this.role = role;
    this.handlers = handlers;
    const ch = supabase.channel(`exo-front:room:${code}`, {
      config: { broadcast: { self: false }, presence: { key: this.myId } },
    });
    this.ch = ch;
    ch.on('broadcast', { event: 'msg' }, (payload) => {
      const p = payload?.payload;
      if (!p || p.from === this.myId) return;
      handlers.onMsg?.(p.type, p);
    });
    ch.on('presence', { event: 'sync' }, () => {
      const st = ch.presenceState() || {};
      const peers = [];
      for (const [key, arr] of Object.entries(st)) {
        if (key === this.myId) continue;
        for (const p of arr) peers.push({ id: key, ...p });
      }
      this.peers = peers;
      handlers.onPresence?.(peers);
    });
    ch.on('presence', { event: 'leave' }, () => {
      handlers.onPresence?.(this.peers.filter((p) => p.id));
    });
    await new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('서버 연결 시간이 초과됐습니다')); } }, 12000);
      ch.subscribe((status, err) => {
        if (done) return;
        if (status === 'SUBSCRIBED') { done = true; clearTimeout(timer); resolve(); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          done = true; clearTimeout(timer);
          reject(new Error('실시간 서버에 연결하지 못했습니다' + (err?.message ? ` (${err.message})` : '')));
        }
      });
    });
    this.connected = true;
    await ch.track({ role, ...meta, at: Date.now() });
    return this;
  }

  send(type, data = {}) {
    if (!this.ch) return;
    try {
      this.ch.send({ type: 'broadcast', event: 'msg', payload: { type, from: this.myId, ...data } });
    } catch { /* 전송 실패는 다음 스냅샷에서 회복된다 */ }
  }

  close() {
    if (this.ch) { try { this.ch.unsubscribe(); } catch { /* noop */ } }
    this.ch = null;
    this.connected = false;
    this.peers = [];
  }
}

export async function checkRealtime() {
  const r = await supabase.channel('exo-front:ping-' + Math.random().toString(36).slice(2, 8))
    .subscribe((s) => {});
  setTimeout(() => { try { r.unsubscribe(); } catch { /* noop */ } }, 1500);
  return true;
}
