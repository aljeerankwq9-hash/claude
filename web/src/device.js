import { disk } from './store.js';

const q = new URLSearchParams(location.search).get('q');

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

export const webgl = hasWebGL();

/** auto يقرر حسب الجهاز، والمستخدم يقدر يغيره من الإعدادات */
export function wantsScene() {
  if (!webgl) return false;
  if (q === 'high') return true;
  if (q === 'lite') return false;
  const pref = disk.get('scene', 'auto');
  if (pref !== 'auto') return pref === 'on';
  if (disk.get('weak', false)) return false;
  if ((navigator.deviceMemory || 8) <= 2 || (navigator.hardwareConcurrency || 8) <= 2) return false;
  return !navigator.connection?.saveData;
}
export const autoTune = () => q !== 'high' && disk.get('scene', 'auto') === 'auto';
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- إمالة التلفون ----
export const tilt = { x: 0, y: 0, on: false };
let base = null;

function onOrient(e) {
  if (e.beta == null) return;
  tilt.on = true;
  // نعتبر الوضعية اللي ماسك فيها التلفون هي الصفر، ونلحقها ببطء
  if (!base) base = { b: e.beta, g: e.gamma };
  let dg = e.gamma - base.g;
  if (Math.abs(dg) > 90) { base.g = e.gamma; dg = 0; }
  const db = e.beta - base.b;
  base.b += db * 0.004;
  base.g += dg * 0.004;
  tilt.x = Math.max(-1, Math.min(1, db / 28));
  tilt.y = Math.max(-1, Math.min(1, dg / 28));
}

let asked = false;
/** لازم تنادى من ضغطة: الآيفون يطلب إذن */
export async function askTilt() {
  if (asked || typeof DeviceOrientationEvent === 'undefined') return;
  asked = true;
  try {
    if (DeviceOrientationEvent.requestPermission) {
      if (await DeviceOrientationEvent.requestPermission() !== 'granted') return;
    }
    window.addEventListener('deviceorientation', onOrient);
  } catch { asked = false; }
}

window.addEventListener('pointermove', (e) => {
  if (tilt.on || e.pointerType !== 'mouse') return;
  tilt.y = (e.clientX / innerWidth) * 2 - 1;
  tilt.x = (e.clientY / innerHeight) * 2 - 1;
});

// ---- منع انطفاء الشاشة أثناء اللعب ----
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock?.request('screen');
      lock?.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}

export const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* ما يدعم */ } };
