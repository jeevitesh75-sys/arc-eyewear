// Generative audio — no files.
let ctx, master, noiseBuf, eng, wind, started = false;
export const audio = { muted: false, on: false };

function noise() {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = (l + 0.02 * w) / 1.02; d[i] = (w * 0.5 + l * 3) * 0.6; }
  return b;
}
const src = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; };

export function unlock() {
  if (started) { if (ctx.state === 'suspended') ctx.resume(); return; }
  started = true;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = audio.muted ? 0 : 0.8; master.connect(ctx.destination);
  noiseBuf = noise();
  // engine
  const eg = ctx.createGain(); eg.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 2;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), o3 = ctx.createOscillator();
  o1.type = 'sawtooth'; o2.type = 'square'; o3.type = 'sawtooth';
  const g2 = ctx.createGain(); g2.gain.value = 0.35; const g3 = ctx.createGain(); g3.gain.value = 0.5;
  o1.connect(lp); o2.connect(g2).connect(lp); o3.connect(g3).connect(lp); lp.connect(eg).connect(master);
  const rum = src(), rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 160; const rg = ctx.createGain(); rg.gain.value = 0;
  rum.connect(rf).connect(rg).connect(master);
  [o1, o2, o3, rum].forEach((o) => o.start());
  // wind
  const ws = src(), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 600; bp.Q.value = 0.7; const wg = ctx.createGain(); wg.gain.value = 0;
  ws.connect(bp).connect(wg).connect(master); ws.start();
  eng = { eg, lp, o1, o2, o3, rg, rf }; wind = { bp, wg };
  audio.on = true;
}
export function setMuted(m) { audio.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }

// per-frame: speed 0..1, weight 0..1 (how much we're in the ride)
export function rideSound(speed, weight) {
  if (!eng) return; const t = ctx.currentTime;
  const f = 38 + speed * 130 + (speed > 0.55 ? (speed - 0.55) * 60 : 0);
  eng.o1.frequency.setTargetAtTime(f, t, 0.06); eng.o2.frequency.setTargetAtTime(f * 0.5, t, 0.06); eng.o3.frequency.setTargetAtTime(f * 1.5 + 2, t, 0.06);
  eng.lp.frequency.setTargetAtTime(260 + speed * 1500, t, 0.08);
  eng.eg.gain.setTargetAtTime(weight * (0.03 + speed * 0.1), t, 0.1);
  eng.rg.gain.setTargetAtTime(weight * (0.25 + speed * 0.5), t, 0.1);
  wind.bp.frequency.setTargetAtTime(350 + speed * 2600, t, 0.1);
  wind.wg.gain.setTargetAtTime(weight * (0.02 + speed * 0.5), t, 0.1);
}

const ok = () => started && ctx && !audio.muted;
function tone(type, f0, f1, dur, vol, delay = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function burst(dur, vol, f0, f1, q = 1, type = 'bandpass', delay = 0) {
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
export const sfx = {
  click() { if (!ok()) return; tone('square', 2400, 1500, 0.05, 0.05); tone('sine', 900, 600, 0.06, 0.05); },
  swatch() { if (!ok()) return; tone('triangle', 3200, 2200, 0.04, 0.07); burst(0.04, 0.12, 5000, 4000, 2, 'highpass'); },
  portal(into = true) { if (!ok()) return; burst(1.5, 0.5, into ? 300 : 4000, into ? 5000 : 260, 4, 'bandpass'); tone('sine', into ? 180 : 900, into ? 900 : 160, 1.3, 0.07); },
  explode(on) { if (!ok()) return; tone('sawtooth', on ? 90 : 220, on ? 220 : 90, 0.5, 0.045); burst(0.5, 0.12, on ? 500 : 2400, on ? 2400 : 500, 1.2); [0.12, 0.24, 0.36].forEach((d) => tone('square', 3000, 2200, 0.025, 0.04, d)); },
  laser() { if (!ok()) return; burst(0.09, 0.18, 9000, 7000, 6); tone('sine', 6200 + Math.random() * 900, 5200, 0.06, 0.03); },
  thud() { if (!ok()) return; tone('sine', 120, 40, 0.35, 0.5); burst(0.2, 0.25, 300, 90, 0.8, 'lowpass'); },
  latch() { if (!ok()) return; tone('square', 1800, 700, 0.05, 0.09); tone('square', 2600, 1200, 0.04, 0.07, 0.09); },
  chime() { if (!ok()) return; tone('sine', 880, 880, 0.6, 0.12); tone('sine', 1318.5, 1318.5, 0.9, 0.1, 0.12); },
  whoosh() { if (!ok()) return; burst(0.5, 0.18, 400, 3000, 1.5); },
};
