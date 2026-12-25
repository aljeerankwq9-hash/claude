import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import LINES from '../../../shared/voice-lines.json';
import { patch, serverNow, store } from '../store.js';
import { fx } from '../audio.js';
import { buzz, calm, webgl } from '../device.js';
import { cardFace, fontsReady } from '../three/art.js';

export { html };

const ICON = {
  menu: 'M5 7h14M5 12h14M5 17h14', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5', flip: 'M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4',
  home: 'M12 4v4M12 16v4M4 12h4M16 12h4M12 12h.01', share: 'M12 15V4M8 8l4-4 4 4M5 13v6h14v-6',
  on: 'M4 10v4h4l5 4V6L8 10H4M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11', off: 'M4 10v4h4l5 4V6L8 10H4M16.5 9.5l5 5M21.5 9.5l-5 5',
  edit: 'M5 19l1-4L16 5l3 3L9 18l-4 1', trash: 'M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12', card: 'M7 4h10a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 17 20H7a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 7 4M12 9l2 3-2 3-2-3z',
};
export const Icon = ({ n }) => html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d=${ICON[n]} /></svg>`;

export function Btn({ kind = 'main', icon, children, onClick, sfx = 'tap', class: c = '', ...rest }) {
  return html`<button type="button" class=${`btn ${kind} ${c}`} onClick=${(e) => { fx(sfx); onClick?.(e); }} ...${rest}>
    ${icon && html`<${Icon} n=${icon} />`}${children && html`<span>${children}</span>`}</button>`;
}

/** يعيد الرسم كل ربع ثانية */
export function useTick(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

export const secondsLeft = (g) => Math.max(0, Math.ceil((g.endsAt - serverNow()) / 1000));
export const clock = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s));

export function Timer({ g, big = false }) {
  useTick();
  if (!g.endsAt) return null;
  const s = secondsLeft(g);
  const part = Math.max(0, Math.min(1, (g.endsAt - serverNow()) / (g.endsAt - g.startedAt)));
  return html`<div class=${`timer ${big ? 'big' : ''} ${s <= 10 ? 'hot' : ''}`} role="timer" aria-label=${`باقي ${s} ثانية`}>
    <b dir="ltr">${clock(s)}</b><i style=${`--p:${part}`}></i></div>`;
}

/** جملة الراوي مكتوبة. بملف القضية تنكتب حرف حرف. */
export function Story({ theme, line, text }) {
  const full = text || LINES[theme][line];
  const typed = theme === 'case' && !calm;
  const [n, setN] = useState(typed ? 0 : full.length);
  useEffect(() => {
    if (!typed) { setN(full.length); return undefined; }
    let i = 0; setN(0);
    const t = setInterval(() => { i += 1; setN(i); if (i >= full.length) clearInterval(t); }, 42);
    return () => clearInterval(t);
  }, [full]);
  return html`<p class="story" key=${full} aria-live="polite"><span>${full.slice(0, n)}</span><span class="ghost" aria-hidden="true">${full.slice(n)}</span></p>`;
}

/** جمل الليل ورا بعض بنفس توقيت الصوت تقريباً */
const NIGHT_AT = { camp: [0, 9, 16, 21.8], case: [0, 7.9, 14.3, 19.6], simple: [0, 3.5, 5.3, 7.1] };
export function NightStory({ g }) {
  useTick(400);
  const t = (serverNow() - g.startedAt) / 1000;
  const i = NIGHT_AT[g.theme].filter((x) => t >= x).length - 1;
  return html`<${Story} theme=${g.theme} line=${['night_start', 'mafia_pick', 'doctor_pick', 'detective_ask'][Math.max(0, i)]} />`;
}

const Ring = () => html`<svg class="ring" viewBox="0 0 120 120" preserveAspectRatio="none" aria-hidden="true">
  <path pathLength="1" d="M70 8C32 3 6 28 7 62c1 32 28 51 58 49 32-2 50-27 47-56C109 24 84 5 50 10c-9 1-18 6-24 11" /></svg>`;
const Person = ({ i }) => html`<svg viewBox="0 0 80 80" aria-hidden="true"><rect width="80" height="80" class="ph" />
  ${i % 2 ? html`<path class="man" d="M24 40Q40 8 56 40l7 26-13-3-10 6-10-6-13 3Z" />` : html`<ellipse class="man" cx="40" cy="36" rx="15" ry="18" />`}
  <ellipse class="man" cx="40" cy="84" rx="32" ry="25" /><text x="40" y="50" text-anchor="middle">؟</text></svg>`;

/** نفس الشبكة للتصويت والليل: كل ثيم يلبسها شكله */
export function People({ list, picked, onPick, tags = {}, disabled = false }) {
  return html`<div class="people" role="listbox">${list.map((p, i) => html`
    <button type="button" key=${p.id} role="option" aria-selected=${picked === p.id} disabled=${disabled}
      class=${`person ${picked === p.id ? 'on' : ''}`} style=${`--r:${((i * 37) % 7) - 3}deg`}
      onClick=${() => { fx('pick'); buzz(12); onPick(p.id); }}>
      <span class="pic"><${Person} i=${i} /></span>
      <span class="nm">${p.name}${p.me ? html`<small> (إنت)</small>` : ''}</span>
      ${tags[p.id] ? html`<span class="tag">${tags[p.id]}</span>` : ''}
      <span class="mark"></span><${Ring} />
    </button>`)}</div>`;
}

/** قائمة أسماء للعرض بس */
export function Roster({ players, roles = false, extra }) {
  return html`<ul class="roster">${players.map((p) => html`
    <li key=${p.id} class=${`${!p.alive && !p.waiting ? 'dead' : ''} ${p.online ? '' : 'away'}`}>
      <b>${p.name}</b>${roles && p.role ? html`<em class=${p.role.team}>${p.role.name}</em>` : ''}${extra?.(p) || ''}</li>`)}</ul>`;
}

export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  return html`<div class="sheet-wrap" onClick=${(e) => e.target === e.currentTarget && onClose()}>
    <section class="sheet" role="dialog" aria-modal="true" aria-label=${title}>
      <header><h2>${title}</h2><${Btn} kind="icon" icon="x" aria-label="سكّر" onClick=${onClose} /></header>
      <div class="sheet-body">${children}</div></section></div>`;
}

export function Seg({ value, options, onChange, label }) {
  return html`<div class="seg" role="radiogroup" aria-label=${label}>${options.map(([v, t]) => html`
    <button type="button" role="radio" aria-checked=${v === value} class=${v === value ? 'on' : ''}
      onClick=${() => { fx('tap'); onChange(v); }}>${t}</button>`)}</div>`;
}

/** وجه كرت كصورة ثابتة (للمعاينة) */
export function Face({ theme, side, role, scale = 0.3 }) {
  const ref = useRef();
  const key = JSON.stringify([theme, side, role?.key, role?.name, role?.desc, role?.team]);
  useEffect(() => {
    let live = true;
    fontsReady().then(() => { if (live && ref.current) ref.current.replaceChildren(cardFace(theme, side, role, { scale })); });
    return () => { live = false; };
  }, [key]);
  return html`<div class="face" ref=${ref} aria-hidden="true"></div>`;
}

// ---------- مكان الكرت 3D ----------
let roomMod = null;
const loadRoom = () => (roomMod ||= import('../three/cards.js')).then((m) => m.cardRoom());

export function CardSlot({ theme, role, name, reveal = false, delay = 0, top = false, onFront, onLand, controls = true }) {
  const ref = useRef(); const room = useRef(null); const [flat, setFlat] = useState(false);
  const cb = useRef({}); cb.current = { onFront, onLand };
  useEffect(() => {
    if (!webgl) return undefined;
    let live = true;
    loadRoom().then((r) => {
      if (!live) return;
      room.current = r;
      r.el.classList.add('live');
      (top ? ref.current.closest('.overlay') : document.body).append(r.el);
      r.solo(theme, role, {
        name, el: ref.current, reveal, delay,
        onFront: (f) => cb.current.onFront?.(f),
        onFlip: () => { fx('flip'); buzz(18); },
        onLand: () => { fx('hit'); buzz([30, 30, 120]); cb.current.onLand?.(); },
      });
    });
    return () => {
      live = false;
      const r = room.current; if (r) { r.clear(); r.el.classList.remove('live'); r.el.remove(); }
    };
  }, [theme, role.name, role.key, name]);
  useEffect(() => {
    if (webgl) return undefined;
    const t = reveal ? setTimeout(() => { setFlat(true); onLand?.(); onFront?.(true); }, delay) : null;
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (webgl || !flat || reveal) return undefined;
    const t = setTimeout(() => { setFlat(false); onFront?.(false); }, 5000); return () => clearTimeout(t);
  }, [flat]);
  const flip = () => { if (webgl) room.current?.flip(); else { setFlat(!flat); onFront?.(!flat); } };
  return html`<div class="slot">
    <div class="slot-box" ref=${ref}>${!webgl && html`<div class=${`css-card ${flat ? 'up' : ''}`} onClick=${flip}>
      <${Face} theme=${theme} side="back" scale=${0.5} /><${Face} theme=${theme} side="front" role=${role} scale=${0.5} /></div>`}</div>
    ${controls && html`<div class="slot-ctl">
      <${Btn} kind="soft" icon="flip" sfx=${null} onClick=${flip}>اقلب</${Btn}>
      ${webgl && html`<${Btn} kind="soft" icon="home" onClick=${() => room.current?.home0()}>رجّع الكرت لمكانه</${Btn}>`}</div>`}
  </div>`;
}

export function CardWall({ theme, players }) {
  const ref = useRef(); const room = useRef(null);
  useEffect(() => {
    if (!webgl) return undefined;
    let live = true;
    loadRoom().then((r) => {
      if (!live) return;
      room.current = r;
      r.el.classList.add('live', 'wall');
      document.body.append(r.el);
      r.wall(theme, players.map((p, i) => ({ el: ref.current.children[i], role: p.role, name: p.name })));
    });
    return () => { live = false; const r = room.current; if (r) { r.clear(); r.el.classList.remove('live', 'wall'); r.el.remove(); } };
  }, []);
  return html`<div class=${`wall-grid ${players.length > 15 ? 'many' : ''}`} ref=${ref}>${players.map((p, i) => html`
    <button type="button" key=${p.id} class=${`cell ${p.alive ? '' : 'out'}`} aria-label=${`${p.name}: ${p.role.name}`}
      onClick=${() => { fx('flip'); room.current?.spin(i); }}>${!webgl && html`<b>${p.name}</b><em class=${p.role.team}>${p.role.name}</em>`}</button>`)}</div>`;
}

export function ask(text, yes, run) { patch({ sheet: 'ask', ask: { text, yes, run, back: store.sheet === 'ask' ? null : store.sheet } }); }
