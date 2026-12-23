// Весь звук синтезируется на лету: ни одного аудиофайла.
import { clamp, lerp, smooth, rng } from './util.js';
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export const STATIONS = [
  null,
  { name: 'FM 98.4', title: 'Радио Вестравия', bpm: 86, chords: [[45, 52, 57, 60, 64], [41, 48, 57, 60, 65], [48, 55, 60, 64, 67], [43, 50, 59, 62, 67]], style: 'synth' },
  { name: 'FM 101.7', title: 'Ночной джаз', bpm: 68, chords: [[38, 53, 57, 60, 64], [43, 53, 59, 64, 69], [36, 52, 55, 59, 62], [45, 55, 60, 61, 67]], style: 'jazz' },
  { name: 'FM 104.1', title: 'Ретро-волна', bpm: 118, chords: [[45, 57, 60, 64], [50, 57, 62, 65], [40, 56, 59, 64], [45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [40, 56, 59, 62], [45, 57, 60, 64]], style: 'retro' },
  { name: 'TAPE A', title: 'Кассета прошлого владельца', bpm: 72, chords: [[40, 55, 59, 62, 66], [36, 55, 59, 64, 67], [43, 54, 59, 62, 67], [38, 54, 57, 61, 66]], style: 'lofi' },
];

export class Sound {
  constructor() { this.vol = 0.8; this.music = 0.7; this.t = 0; this.r = rng(77); }
  init() {
    if (this.c) { this.c.resume(); return; }
    const c = (this.c = new (window.AudioContext || window.webkitAudioContext)());
    this.out = c.createGain(); this.out.gain.value = this.vol; const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const len = c.sampleRate * 3, nb = (this.noiseBuf = c.createBuffer(1, len, c.sampleRate)), d = nb.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.35 + b * 4; }
    const noise = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(0, Math.random() * 2); const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); return { fl, g }; };
    this.wind = noise('bandpass', 420, 0.6); this.gust = noise('bandpass', 900, 5); this.tire = noise('lowpass', 500, 0.5); this.fan = noise('bandpass', 700, 0.5); this.skid = noise('bandpass', 1500, 1.2); this.scr = noise('bandpass', 3200, 1.5); this.stat = noise('highpass', 1800, 0.4);
    // двигатель: одна волна на полный цикл, гармоника = число цилиндров
    this.eng = c.createOscillator(); this.eng2 = c.createOscillator(); this.eg = c.createGain(); this.eg.gain.value = 0; this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.Q.value = 0.8;
    const sh = c.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 1.8); sh.curve = cv;
    const g2 = c.createGain(); g2.gain.value = 0.35; this.eng2.connect(g2).connect(this.ef); this.eng.connect(this.ef).connect(sh).connect(this.eg).connect(this.out); this.eng.start(); this.eng2.start(); this.setEngine(6);
    this.belt = c.createOscillator(); this.belt.type = 'sawtooth'; this.belt.frequency.value = 1900; this.bg = c.createGain(); this.bg.gain.value = 0; this.belt.connect(this.bg).connect(this.out); this.belt.start();
    this.hornG = c.createGain(); this.hornG.gain.value = 0; for (const f of [405, 508]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1700; o.connect(fl).connect(this.hornG); o.start(); } this.hornG.connect(this.out);
    // магнитола: полоса как у штатных динамиков
    this.rad = c.createGain(); this.rad.gain.value = 0; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 130; this.rlp = c.createBiquadFilter(); this.rlp.type = 'lowpass'; this.rlp.frequency.value = 5200;
    const dl = c.createDelay(1), fb = c.createGain(), wet = c.createGain(); dl.delayTime.value = 0.31; fb.gain.value = 0.35; wet.gain.value = 0.22; this.bus = c.createGain(); this.bus.connect(hp); this.bus.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(hp); hp.connect(this.rlp).connect(this.rad).connect(this.out);
    this.amb = c.createGain(); this.amb.gain.value = 0; this.amb.connect(this.out);
  }
  setEngine(cyl) {
    if (!this.c) return; const n = 40, re = new Float32Array(n), im = new Float32Array(n), F = cyl / 2 * 1, r = rng(cyl);
    for (let i = 1; i < n; i++) { const main = i % cyl === 0 ? 1 / (i / cyl) ** 0.8 : i % F === 0 ? 0.34 / Math.sqrt(i / F) : 0.055; const a = r() * 6.28; re[i] = main * Math.cos(a); im[i] = main * Math.sin(a); }
    const w = this.c.createPeriodicWave(re, im); this.eng.setPeriodicWave(w); this.eng2.setPeriodicWave(w);
  }
  set(p, v, k = 0.05) { p.setTargetAtTime(v, this.c.currentTime, k); }
  update(o, dt) {
    if (!this.c) return; const S = (p, v, k) => this.set(p, v, k); this.t += dt; S(this.out.gain, o.paused ? 0 : this.vol, 0.1);
    const { car, inside, wind, storm, surf } = o, v = car ? car.kmh : 0, muf = inside ? 1 : 1.5;
    const gust = 0.6 + 0.4 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.31 + 1);
    S(this.wind.g.gain, (0.012 + wind * 0.011 * gust) * (inside ? 0.55 : 1.4) + (inside ? (v / 100) ** 2 * 0.11 : 0), 0.2); S(this.wind.fl.frequency, 260 + wind * 28 * gust + v * 3.5, 0.2); S(this.gust.g.gain, storm * 0.035 * gust ** 3 * (inside ? 0.7 : 1.5), 0.3); S(this.gust.fl.frequency, 600 + 500 * gust, 0.4);
    if (!car) { for (const n of [this.tire, this.fan, this.skid, this.scr]) S(n.g.gain, 0); S(this.eg.gain, 0); S(this.bg.gain, 0); S(this.rad.gain, 0); return; }
    const run = car.running, f = Math.max(4, car.rpm / 120), miss = car.faults.has('misfire') && run && car.rpm < 2200 ? (Math.sin(this.t * 41) > 0.4 ? 0.55 : 1) : 1;
    const cr = car.cranking; S(this.eng.frequency, cr ? 11 + Math.sin(this.t * 19) * 2.6 * (1.3 - car.battery) : f, 0.02); S(this.eng2.frequency, (cr ? 22 : f) * 1.004, 0.02);
    S(this.ef.frequency, cr ? 900 : (170 + car.rpm * 0.12 + car.load * 620) * muf, 0.04); S(this.eg.gain, cr ? (0.13 + 0.08 * Math.sin(this.t * 19)) : run ? (0.085 + car.load * 0.12 + car.rpm / 6500 * 0.07) * miss * (inside ? 1 : 1.2) : 0, 0.03);
    S(this.tire.g.gain, clamp(v / 90) * (surf.snow > 0.4 ? 0.2 : 0.13) * (inside ? 1 : 0.4) * (surf.off ? 1.8 : 1), 0.1); S(this.tire.fl.frequency, lerp(520, 260, surf.snow) + v * 2.4, 0.1);
    S(this.fan.g.gain, inside && car.power && car.ign ? [0, 0.022, 0.05, 0.095][car.fan] * clamp(car.battery * 4) : 0, 0.2); S(this.fan.fl.frequency, 480 + car.fan * 190, 0.2);
    S(this.skid.g.gain, clamp(car.slide * 0.7 + car.spin * 0.5) * (surf.snow > 0.3 ? 0.05 : 0.11), 0.06); S(this.skid.fl.frequency, surf.snow > 0.3 ? 620 : 1500);
    S(this.scr.g.gain, o.scrape ? 0.1 * (0.5 + 0.5 * Math.sin(this.t * 17)) : 0, 0.03); S(this.bg.gain, run && !car.beltBroken && car.faults.has('belt') ? 0.006 * smooth(0.2, 1, Math.sin(this.t * 0.9)) + (car.temp < 10 ? 0.006 : 0) : 0, 0.1); this.belt.frequency.value = 1500 + car.rpm * 0.3; S(this.hornG.gain, o.horn && car.power ? 0.13 : 0, 0.01);
    const on = car.radio && car.power && (car.ign || car.battery > 0.1), tape = car.radio === 4, bad = tape ? 0 : clamp(storm * 0.55 + 0.05 * Math.sin(this.t * 0.4)); S(this.rad.gain, on ? this.music * (inside ? 0.62 : 0.12) * (1 - bad * 0.45) : 0, 0.12); S(this.rlp.frequency, inside ? (tape ? 3400 : 5200) : 700, 0.1); S(this.stat.g.gain, on && inside ? this.music * (bad * 0.05 + (tape ? 0.006 : 0.003)) : 0, 0.2);
    if (on) this.play(STATIONS[car.radio]); else this.next = 0;
  }
  tone(t, m, dur, v, type = 'sine', o = {}) { const c = this.c, s = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); s.type = type; s.frequency.setValueAtTime(hz(m), t); if (o.vib) { s.detune.setValueAtTime(-5, t); s.detune.linearRampToValueAtTime(7, t + dur); } if (o.det) s.detune.value = o.det; f.type = 'lowpass'; f.frequency.setValueAtTime(o.cut || 2200, t); if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a || 0.01)); if (o.hold) g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0006, t + dur); s.connect(f).connect(g).connect(o.to || this.bus); s.start(t); s.stop(t + dur + 0.03); }
  hit(t, f, dur, v, type = 'highpass', to) { const c = this.c, s = c.createBufferSource(), g = c.createGain(), fl = c.createBiquadFilter(); s.buffer = this.noiseBuf; fl.type = type; fl.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0006, t + dur); s.connect(fl).connect(g).connect(to || this.bus); s.start(t, Math.random() * 2, dur + 0.02); }
  kick(t, v) { const c = this.c, s = c.createOscillator(), g = c.createGain(); s.frequency.setValueAtTime(120, t); s.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0006, t + 0.25); s.connect(g).connect(this.bus); s.start(t); s.stop(t + 0.28); }
  play(st) {
    const c = this.c; if (!this.next || this.st !== st || this.next < c.currentTime - 0.5) { this.st = st; this.next = c.currentTime + 0.06; this.step = 0; }
    const d = 60 / st.bpm / 4;
    while (this.next < c.currentTime + 0.25) {
      const t = this.next, i = this.step % 16, bar = Math.floor(this.step / 16), ch = st.chords[bar % st.chords.length], r = this.r, sec = Math.floor(bar / 8) % 4, scale = [0, 3, 5, 7, 10, 12, 15];
      if (st.style === 'synth') {
        if (i === 0) for (const n of ch.slice(1)) { this.tone(t, n, d * 16.5, 0.045, 'sawtooth', { cut: 700, sweep: 1500, a: 0.4, hold: 1 }); this.tone(t, n, d * 16.5, 0.035, 'sawtooth', { cut: 800, det: 9, a: 0.4, hold: 1 }); }
        if (i % 2 === 0) this.tone(t, ch[0] - (i % 4 ? 0 : 12), d * 1.7, 0.16, 'sawtooth', { cut: 420, sweep: 140 });
        if (sec > 0) { if (i % 8 === 0) this.kick(t, 0.42); if (i % 8 === 4) { this.hit(t, 1500, 0.2, 0.13, 'bandpass'); } if (i % 2 === 0) this.hit(t, 7000, 0.04, 0.04); }
        if (sec > 1 && i % 2 === 0) this.tone(t, ch[1 + ((i / 2) * 3 % 4)] + 12, d * 2.4, 0.05, 'square', { cut: 1500 }); if (sec === 3 && i % 4 === 0 && r() < 0.6) this.tone(t, 69 + scale[Math.floor(r() * 7)], d * 6, 0.06, 'triangle', { vib: 1, a: 0.04 });
      } else if (st.style === 'jazz') {
        const sw = i % 4 === 2 ? d * 0.5 : 0; if (i === 0 || (i === 10 && r() < 0.5)) for (const [k, n] of ch.slice(1).entries()) { this.tone(t + k * 0.015, n, d * 12, 0.07, 'sine', { a: 0.008 }); this.tone(t + k * 0.015, n + 12, d * 5, 0.014, 'triangle'); }
        if (i % 4 === 0) this.tone(t, ch[0] + [0, 7, 4, 11][i / 4] - 0, d * 3.6, 0.2, 'triangle', { cut: 500 }); if (i % 4 === 0 || i % 8 === 6) this.hit(t + sw, 6500, 0.16, 0.022); if (i % 8 === 4) this.hit(t, 2600, 0.24, 0.028, 'bandpass');
        if (sec && i % 2 === 0 && r() < 0.36) this.tone(t + sw, 62 + [0, 2, 3, 5, 7, 9, 10, 12, 14][Math.floor(r() * 9)], d * (3 + r() * 4), 0.085, 'triangle', { a: 0.02, vib: 1, cut: 1700 });
      } else if (st.style === 'retro') {
        if (i % 8 === 0) this.tone(t, ch[0] - (i ? 5 : 0), d * 4, 0.24, 'triangle', { cut: 600 }); if (i % 8 === 4) for (const n of ch.slice(1)) this.tone(t, n, d * 1.6, 0.05, 'sawtooth', { cut: 1600 }); if (i % 8 === 0) this.kick(t, 0.3); if (i % 8 === 4) this.hit(t, 2200, 0.1, 0.08, 'bandpass'); if (i % 4 === 2) this.hit(t, 8000, 0.03, 0.03);
        const mel = [76, 0, 74, 72, 71, 0, 69, 0, 72, 0, 71, 69, 68, 0, 64, 0], q = mel[(this.step / 2 + (bar % 4) * 2) % 16 | 0]; if (i % 2 === 0 && q && (sec !== 0)) for (const e of [0, 11]) this.tone(t, q, d * 2.6, 0.045, 'square', { cut: 2300, det: e, vib: 1, a: 0.02 });
      } else {
        if (i === 0) for (const [k, n] of ch.slice(1).entries()) this.tone(t + k * 0.03, n, d * 15, 0.065, 'triangle', { a: 0.02, vib: 1, cut: 1100 }); if (i === 0 || i === 10) { this.kick(t, 0.36); this.tone(t, ch[0], d * 7, 0.2, 'sine'); } if (i === 4 || i === 12) this.hit(t + 0.01, 1800, 0.14, 0.09, 'bandpass'); if (i % 2 === 0) this.hit(t + (i % 4 ? d * 0.25 : 0), 6000, 0.03, 0.022);
        if (r() < 0.16) this.tone(t, ch[1 + Math.floor(r() * 4)] + 12, d * 5, 0.05, 'sine', { vib: 1 }); if (r() < 0.05) this.hit(t, 4000, 0.01, 0.05);
      }
      this.next += d; this.step++;
    }
  }
  one(kind) {
    if (!this.c) return; const t = this.c.currentTime, o = this.out;
    if (kind === 'click') this.hit(t, 2600, 0.025, 0.1, 'bandpass', o); if (kind === 'tick') this.hit(t, 1900, 0.016, 0.13, 'bandpass', o); if (kind === 'tock') this.hit(t, 1200, 0.016, 0.11, 'bandpass', o);
    if (kind === 'step') { this.hit(t, 1100, 0.13, 0.09, 'bandpass', o); this.hit(t + 0.05, 2500, 0.08, 0.045, 'bandpass', o); } if (kind === 'thud') { this.hit(t, 240, 0.35, 0.9, 'lowpass', o); this.hit(t, 1400, 0.2, 0.25, 'bandpass', o); }
    if (kind === 'door') { this.hit(t, 210, 0.18, 0.8, 'lowpass', o); this.hit(t, 1800, 0.04, 0.12, 'bandpass', o); } if (kind === 'wiper') this.hit(t, 700, 0.14, 0.05, 'bandpass', o); if (kind === 'snap') { this.hit(t, 1500, 0.09, 0.5, 'bandpass', o); this.hit(t + 0.05, 600, 0.2, 0.3, 'bandpass', o); }
    if (kind === 'sms') { this.tone(t, 81, 0.12, 0.05, 'square', { to: o }); this.tone(t + 0.13, 86, 0.2, 0.05, 'square', { to: o }); } if (kind === 'coin') { this.tone(t, 88, 0.3, 0.05, 'sine', { to: o }); }
    if (kind === 'news') [72, 76, 79, 84].forEach((n, i) => this.tone(t + i * 0.13, n, 0.5, 0.06, 'triangle', { to: o }));
  }
}
