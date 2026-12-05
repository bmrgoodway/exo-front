// ===========================================================================
// EXO-FRONT — Web Audio 효과음 (외부 파일 없이 합성)
// ===========================================================================
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.last = {};
    this.volume = 0.5;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this.makeNoise();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  makeNoise() {
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; }

  play(name, opts = {}) {
    if (this.muted) return;
    const c = this.ensure();
    if (!c) return;
    const now = c.currentTime;
    // 같은 소리 폭주 방지
    if (this.last[name] && now - this.last[name] < 0.035) return;
    this.last[name] = now;
    const vol = opts.vol ?? 1;
    const sp = opts.pitch ?? 1;
    const g = c.createGain();
    g.connect(this.master);
    const env = (t0, a, d, peak) => { g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); };
    const osc = (type, f0, f1, dur, peak, t0 = now) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      const gg = c.createGain();
      gg.gain.setValueAtTime(0.0001, t0);
      gg.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
      gg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(gg); gg.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.02);
      return o;
    };
    const noise = (dur, peak, f, q = 1, t0 = now) => {
      const s = c.createBufferSource();
      s.buffer = this.noiseBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = c.createGain();
      gg.gain.setValueAtTime(peak, t0);
      gg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      s.connect(bp); bp.connect(gg); gg.connect(this.master);
      s.start(t0); s.stop(t0 + dur + 0.02);
    };
    switch (name) {
      case 'select': osc('square', 880 * sp, 1120 * sp, 0.07, 0.05 * vol); break;
      case 'ack': osc('triangle', 520 * sp, 660 * sp, 0.09, 0.08 * vol); osc('triangle', 780 * sp, 940 * sp, 0.08, 0.05 * vol, now + 0.05); break;
      case 'attack': osc('sawtooth', 320 * sp, 220 * sp, 0.12, 0.07 * vol); break;
      case 'shot': noise(0.06, 0.10 * vol, 1900, 0.8); osc('square', 260 * sp, 140 * sp, 0.05, 0.05 * vol); break;
      case 'laser': osc('sawtooth', 1500 * sp, 380 * sp, 0.14, 0.05 * vol); noise(0.08, 0.04 * vol, 2400, 1.2); break;
      case 'cannon': noise(0.22, 0.18 * vol, 240, 0.7); osc('sine', 120 * sp, 44 * sp, 0.24, 0.20 * vol); break;
      case 'missile': noise(0.20, 0.07 * vol, 900, 1.5); osc('sawtooth', 700 * sp, 280 * sp, 0.2, 0.04 * vol); break;
      case 'flame': noise(0.24, 0.07 * vol, 700, 0.6); break;
      case 'explosion': noise(0.5, 0.25 * vol, 160, 0.5); osc('sine', 90, 30, 0.6, 0.22 * vol); break;
      case 'storm': osc('sine', 700, 120, 0.7, 0.10 * vol); noise(0.7, 0.08 * vol, 500, 0.6); break;
      case 'build': osc('triangle', 300, 460, 0.1, 0.07 * vol); osc('triangle', 460, 620, 0.1, 0.06 * vol, now + 0.09); break;
      case 'train': osc('square', 620, 760, 0.08, 0.05 * vol); break;
      case 'morph': osc('sine', 180, 520, 0.28, 0.08 * vol); noise(0.26, 0.05 * vol, 380, 0.7); break;
      case 'spike': noise(0.18, 0.12 * vol, 1500, 1.4); osc('sawtooth', 820, 240, 0.16, 0.06 * vol); break;
      case 'glave': osc('triangle', 980, 520, 0.12, 0.05 * vol); osc('triangle', 720, 360, 0.1, 0.04 * vol, now + 0.06); break;
      case 'cancel': osc('square', 420, 240, 0.12, 0.06 * vol); break;
      case 'error': osc('square', 180, 120, 0.16, 0.08 * vol); break;
      case 'ready': osc('sine', 720, 720, 0.10, 0.06 * vol); osc('sine', 960, 960, 0.14, 0.05 * vol, now + 0.1); break;
      case 'lift': osc('sine', 240, 620, 0.5, 0.08 * vol); break;
      case 'land': noise(0.3, 0.14 * vol, 200, 0.6); break;
      case 'alert': osc('square', 880, 880, 0.09, 0.07 * vol); osc('square', 660, 660, 0.12, 0.06 * vol, now + 0.14); break;
      case 'click': osc('square', 1200, 1200, 0.03, 0.04 * vol); break;
      case 'victory': [523, 659, 784, 1046].forEach((f, i) => osc('triangle', f, f, 0.22, 0.10 * vol, now + i * 0.13)); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => osc('sawtooth', f, f * 0.96, 0.3, 0.09 * vol, now + i * 0.16)); break;
      default: osc('sine', 600, 600, 0.05, 0.03 * vol);
    }
  }
}
