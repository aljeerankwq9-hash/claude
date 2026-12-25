import { useLayoutEffect, useState } from 'preact/hooks';

/** تخزين يتحمل وضع التصفح الخاص */
export const disk = {
  get(k, d = null) { try { const v = localStorage.getItem(`mj:${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`mj:${k}`, JSON.stringify(v)); } catch { /* ممتلئ */ } },
  del(k) { try { localStorage.removeItem(`mj:${k}`); } catch { /* لا شي */ } },
};

const subs = new Set();
export const store = {
  code: null,        // رقم اللعبة
  conn: 'idle',      // idle | connecting | open | lost
  needJoin: false,
  game: null,        // آخر حالة من السيرفر
  offset: 0,         // فرق ساعة الجهاز عن السيرفر
  toast: null,
  card: null,        // عارض الكرت: null | 'mine'
  sheet: null,       // null | 'host' | 'sound' | 'card' | 'qr'
  editing: null,
  flips: 0,
  revealed: false,
};

export function patch(o) { Object.assign(store, o); subs.forEach((f) => f()); }
export function subscribe(f) { subs.add(f); return () => subs.delete(f); }
export function useStore() {
  const [, set] = useState(0);
  useLayoutEffect(() => subscribe(() => set((x) => x + 1)), []);
  return store;
}

export const serverNow = () => Date.now() + store.offset;

let toastTimer;
export function toast(msg) {
  clearTimeout(toastTimer);
  patch({ toast: msg });
  toastTimer = setTimeout(() => patch({ toast: null }), 3200);
}
