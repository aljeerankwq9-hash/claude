// الصوت كله من Web Audio: جمل الراوي ملفات mp3، والمؤثرات والجو تتولّد بالكود.
import { disk, patch } from './store.js';

export const sound = { on: disk.get('sound', null), volume: disk.get('volume', 0.85), ready: false };

let ctx; let master; let voiceBus; let ambBus; let fxBus; let noiseBuf;
let theme = null; let amb = null; let ambWanted = null;
const buffers = new Map();
let queue = []; let playing = null; let token = 0;

export const soundOn = () => sound.on === true;

/** المضيف صوته شغال افتراضياً، والباقين لا. اختيار اللاعب يغلب. */
export function defaultSound(isHost) {
  if (disk.get('sound', null) !== null) return;
  if (sound.on !== isHost) { sound.on = isHost; apply(); patch({}); }
}
export function setSound(on) { sound.on = on; disk.set('sound', on); unlock(); apply(); patch({}); }
export function setVolume(v) { sound.volume = v; disk.set('volume', v); apply(); patch({}); }

function apply() {
  if (!ctx) return;
  master.gain.setTargetAtTime(soundOn() ? sound.volume : 0, ctx.currentTime, 0.05);
  if (soundOn()) { preload(theme); startAmb(); } else { stopVoice(); stopAmb(); }
}

/** لازم أول مرة من ضغطة المستخدم */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // عشان يطلع الصوت بالآيفون حتى لو زر الصامت مفعّل
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* قديم */ }
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    voiceBus = ctx.createGain(); voiceBus.gain.value = 1.25; voiceBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.5; ambBus.connect(master);
    fxBus = ctx.createGain(); fxBus.gain.value = 0.6; fxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    sound.ready = true;
    apply();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const ev of ['pointerup', 'touchend', 'keydown']) addEventListener(ev, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) { stopVoice(); ctx.suspend().catch(() => {}); } else ctx.resume().catch(() => {});
});

// ---------- الراوي ----------
async function load(t, key) {
  const k = `${t}/${key}`;
  if (!buffers.has(k)) {
    buffers.set(k, fetch(`/voice/${k}.mp3`).then((r) => { if (!r.ok) throw new Error(k); return r.arrayBuffer(); })
      .then((b) => new Promise((ok, no) => { ctx.decodeAudioData(b, ok, no); }))
      .catch(() => { buffers.delete(k); return null; }));
  }
  return buffers.get(k);
}
const ALL = ['night_start', 'mafia_pick', 'doctor_pick', 'detective_ask', 'morning', 'nobody_died', 'someone_died', 'doctor_saved',
  'discussion_start', 'vote_start', 'ten_seconds', 'tie_none', 'vote_none', 'out_mafia', 'out_innocent', 'win_town', 'win_mafia'];
function preload(t) { if (ctx && t && soundOn()) ALL.forEach((k) => load(t, k)); }

export function stopVoice() {
  token++; queue = [];
  if (playing) { try { playing.stop(); } catch { /* خلص */ } playing = null; }
  duck(false);
}
function duck(on) { if (ctx) ambBus.gain.setTargetAtTime(on ? 0.16 : 0.5, ctx.currentTime, 0.25); }

/** يشغل جمل ورا بعض. cut يوقف اللي قبلها. */
export function say(keys, { cut = true, gap = 450 } = {}) {
  if (!ctx || !soundOn()) return;
  if (cut) stopVoice();
  queue.push(...keys);
  if (!playing) next(token, gap);
}
async function next(tk, gap) {
  const key = queue.shift();
  if (!key) { playing = null; duck(false); return; }
  playing = { stop() {} };
  const buf = await load(theme, key);
  if (tk !== token) return;
  if (!buf || !soundOn()) { next(tk, gap); return; }
  const s = ctx.createBufferSource(); s.buffer = buf; s.connect(voiceBus);
  playing = s; duck(true); s.start();
  s.onended = () => { if (tk === token) setTimeout(() => tk === token && next(tk, gap), gap); };
}

// ---------- مؤثرات ----------
function env(node, t, a, peak, d) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); node.connect(g); return g;
}
function noise(t, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.05, v = 0.4, to = fxBus, slide = null, rate = 1 }) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = rate;
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q;
  if (slide) b.frequency.exponentialRampToValueAtTime(slide, t + a + d);
  s.connect(b); env(b, t, a, v, d).connect(to); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
}
function tone(t, { f = 440, to = null, type = 'sine', a = 0.004, d = 0.2, v = 0.3, bus = fxBus }) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
  env(o, t, a, v, d).connect(bus); o.start(t); o.stop(t + a + d + 0.05);
}
const pluck = (t, f, v = 0.25) => { tone(t, { f, type: 'triangle', d: 0.55, v }); tone(t, { f: f * 2.01, d: 0.25, v: v * 0.35 }); noise(t, { f: f * 4, q: 3, d: 0.02, v: v * 0.6 }); };
const key = (t, v = 0.4) => { noise(t, { f: 2600 + Math.random() * 900, q: 1.4, d: 0.028, v }); noise(t + 0.018, { f: 420, q: 2, d: 0.05, v: v * 0.8 }); };

const FX = {
  camp: {
    tap: (t) => noise(t, { f: 520, q: 3, d: 0.05, v: 0.5 }),
    pick: (t) => pluck(t, 294, 0.24),
    lock: (t) => { pluck(t, 220); pluck(t + 0.09, 330); },
    flip: (t) => { noise(t, { f: 500, slide: 2400, q: 0.8, a: 0.09, d: 0.22, v: 0.3 }); noise(t + 0.3, { f: 300, q: 1, d: 0.07, v: 0.5 }); },
    tick: (t) => noise(t, { f: 900, q: 6, d: 0.04, v: 0.5 }),
    join: (t) => pluck(t, 392, 0.2),
    start: (t) => { [147, 196, 220, 294].forEach((f, i) => pluck(t + i * 0.13, f, 0.3)); },
    hit: (t) => { tone(t, { f: 110, to: 48, d: 0.7, v: 0.8 }); noise(t, { f: 180, q: 0.7, d: 0.25, v: 0.6 }); },
    win: (t) => [294, 330, 370, 440, 587].forEach((f, i) => pluck(t + i * 0.14, f, 0.28)),
    lose: (t) => [294, 277, 220, 147].forEach((f, i) => pluck(t + i * 0.26, f, 0.3)),
  },
  case: {
    tap: (t) => key(t, 0.45),
    pick: (t) => { noise(t, { f: 3400, slide: 2100, q: 1.6, a: 0.05, d: 0.16, v: 0.3 }); },
    lock: (t) => { tone(t, { f: 130, to: 70, d: 0.12, v: 0.9 }); noise(t, { f: 700, q: 0.7, d: 0.06, v: 0.8 }); },
    flip: (t) => { noise(t, { f: 2200, slide: 5200, q: 0.7, a: 0.12, d: 0.2, v: 0.3 }); noise(t + 0.28, { f: 1400, q: 0.7, d: 0.06, v: 0.45 }); },
    tick: (t) => key(t, 0.6),
    join: (t) => { key(t); key(t + 0.08); },
    start: (t) => { for (let i = 0; i < 7; i++) key(t + i * 0.075, 0.5); tone(t + 0.62, { f: 2100, type: 'triangle', d: 0.9, v: 0.2 }); },
    hit: (t) => { tone(t, { f: 150, to: 55, d: 0.25, v: 1 }); noise(t, { f: 500, q: 0.5, d: 0.1, v: 0.9 }); },
    win: (t) => { [0, 0.2].forEach((d) => tone(t + d, { f: 2100, type: 'triangle', d: 0.9, v: 0.2 })); },
    lose: (t) => { tone(t, { f: 98, type: 'sawtooth', d: 1.4, v: 0.16 }); tone(t, { f: 104, type: 'sawtooth', d: 1.4, v: 0.12 }); },
  },
  simple: {
    tap: (t) => tone(t, { f: 1150, to: 850, d: 0.035, v: 0.2 }),
    pick: (t) => tone(t, { f: 720, to: 920, d: 0.06, v: 0.24 }),
    lock: (t) => { tone(t, { f: 660, d: 0.08, v: 0.22 }); tone(t + 0.08, { f: 990, d: 0.14, v: 0.22 }); },
    flip: (t) => { noise(t, { f: 900, slide: 1800, q: 0.9, a: 0.1, d: 0.2, v: 0.16 }); tone(t + 0.3, { f: 500, d: 0.05, v: 0.2 }); },
    tick: (t) => tone(t, { f: 1000, d: 0.03, v: 0.24 }),
    join: (t) => tone(t, { f: 880, d: 0.1, v: 0.18 }),
    start: (t) => [440, 660, 880].forEach((f, i) => tone(t + i * 0.13, { f, d: 0.22, v: 0.22 })),
    hit: (t) => tone(t, { f: 90, to: 50, d: 0.5, v: 0.8 }),
    win: (t) => [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.12, { f, d: 0.4, v: 0.2 })),
    lose: (t) => [392, 330, 262].forEach((f, i) => tone(t + i * 0.24, { f, d: 0.5, v: 0.22 })),
  },
};
export function fx(name) {
  if (!ctx || !soundOn() || ctx.state !== 'running') return;
  FX[theme || 'camp'][name]?.(ctx.currentTime + 0.005);
}

// ---------- جو المكان ----------
function loopNoise(type, f, v) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; const g = ctx.createGain(); g.gain.value = v;
  s.connect(b); b.connect(g); g.connect(ambBus); s.start(); return { s, g };
}
const AMB = {
  camp() {
    const low = loopNoise('lowpass', 260, 0.32); const hiss = loopNoise('bandpass', 1500, 0.02);
    let dead = false;
    const crack = () => {
      if (dead) return;
      const t = ctx.currentTime; const n = Math.random() < 0.25 ? 4 : 1;
      for (let i = 0; i < n; i++) noise(t + i * 0.035 * Math.random() * 2, { f: 900 + Math.random() * 3400, q: 1.2, a: 0.001, d: 0.008 + Math.random() * 0.03, v: 0.15 + Math.random() * 0.75, to: ambBus });
      low.g.gain.setTargetAtTime(0.24 + Math.random() * 0.2, t, 0.3);
      setTimeout(crack, 40 + Math.random() ** 2 * 620);
    };
    const cricket = () => {
      if (dead) return;
      if (ambWanted?.night) { const t = ctx.currentTime; for (let i = 0; i < 4; i++) tone(t + i * 0.062, { f: 4300, d: 0.03, v: 0.035, bus: ambBus }); }
      setTimeout(cricket, 900 + Math.random() * 2600);
    };
    crack(); cricket();
    return () => { dead = true; low.s.stop(); hiss.s.stop(); };
  },
  case() {
    const hum = loopNoise('lowpass', 150, 0.24); let dead = false;
    const type = () => {
      if (dead) return;
      const n = 3 + Math.floor(Math.random() * 11); let t = ctx.currentTime;
      for (let i = 0; i < n; i++) { key(t, 0); noise(t, { f: 2500 + Math.random() * 700, q: 1.6, d: 0.025, v: 0.16, to: ambBus }); t += 0.09 + Math.random() * 0.13; }
      if (Math.random() < 0.35) tone(t + 0.1, { f: 2100, type: 'triangle', d: 0.7, v: 0.05, bus: ambBus });
      if (Math.random() < 0.4) noise(t + 0.6, { f: 3000, slide: 4600, q: 0.8, a: 0.15, d: 0.35, v: 0.1, to: ambBus });
      setTimeout(type, 3200 + Math.random() * 6000);
    };
    setTimeout(type, 1200);
    return () => { dead = true; hum.s.stop(); };
  },
  simple() { return () => {}; },
};
function startAmb() {
  if (!ctx || !soundOn() || !ambWanted) return;
  if (amb?.theme === ambWanted.theme) return;
  stopAmb(); amb = { theme: ambWanted.theme, stop: AMB[ambWanted.theme]() };
}
function stopAmb() { amb?.stop(); amb = null; }

export function setMood(t, night) {
  if (theme !== t) { theme = t; preload(t); }
  ambWanted = { theme: t, night };
  startAmb();
}
