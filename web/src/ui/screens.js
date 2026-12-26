import { useEffect, useRef, useState } from 'preact/hooks';
import QRCode from 'qrcode';
import {
  BASE_ROLES, MAX_PLAYERS, MIN_PLAYERS, cleanCard, cleanName, detectiveCount, doctorCount, mafiaCount,
} from '../../../shared/logic.js';
import { disk, patch, serverNow, store, toast, useStore } from '../store.js';
import { createGame, enter, gameExists, join, leave, leaveLocal, send } from '../net.js';
import { fx, setSound, setVolume, sound, soundOn, unlock } from '../audio.js';
import { askTilt, webgl } from '../device.js';
import { REVEAL_AT } from '../director.js';
import {
  Btn, CardSlot, CardWall, Face, Icon, NightStory, People, Roster, Seg, Sheet, Story, Timer, ask, html, secondsLeft, useTick,
} from './parts.js';

const THEME_NAMES = { camp: 'المخيم', case: 'ملف القضية', simple: 'أبيض وبسيط' };
const joinUrl = (code) => `${location.origin}/?g=${code}`;
/** عدد + معدود بالعربي */
const count = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : many}`);
const playersWord = (n) => count(n, 'لاعب واحد', 'لاعبين', 'لاعبين', 'لاعب');

// ---------- البداية ----------
export function Home({ theme }) {
  const [mode, setMode] = useState(new URLSearchParams(location.search).get('g') ? 'join' : 'start');
  const [name, setName] = useState(disk.get('name', ''));
  const [code, setCode] = useState((new URLSearchParams(location.search).get('g') || '').replace(/\D/g, '').slice(0, 4));
  const [busy, setBusy] = useState(false);
  const linked = useRef(code.length === 4).current;

  const go = async (e) => {
    e.preventDefault();
    unlock(); askTilt(); document.activeElement?.blur();
    const n = cleanName(name);
    if (mode === 'join' && code.length !== 4) return toast('رقم اللعبة 4 أرقام');
    if (!n) return toast('اكتب اسمك أول');
    disk.set('name', n); setBusy(true);
    try {
      if (mode === 'host') {
        const c = await createGame({ theme: disk.get('theme', 'camp'), settings: disk.get('settings', null), cards: disk.get('cards', []) });
        enter(c, n);
      } else if (await gameExists(code)) enter(code, n);
      else toast('ما في لعبة بهالرقم، تأكد منه');
    } catch (err) { toast(navigator.onLine ? err.message : 'ما في اتصال بالنت'); }
    setBusy(false);
    return undefined;
  };

  return html`<main class="home">
    <header class="title"><h1><span>مافيا</span> <span>الجيران</span></h1><i class="strip"></i></header>
    ${mode === 'start' ? html`<div class="dock">
      <${Btn} onClick=${() => setMode('host')}>لعبة جديدة</${Btn}>
      <${Btn} kind="alt" onClick=${() => setMode('join')}>ادخل برقم اللعبة</${Btn}></div>`
    : html`<form class="dock panel" onSubmit=${go}>
      ${mode === 'join' && (linked ? html`<p class="lead">بتدخل لعبة رقم <b dir="ltr">${code}</b></p>` : html`<label>رقم اللعبة
        <input class="code-in" dir="ltr" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="0000" value=${code}
          onInput=${(e) => { const v = e.target.value.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '').slice(0, 4); e.target.value = v; setCode(v); }} /></label>`)}
      <label>اسمك<input value=${name} maxlength="16" autocomplete="nickname" enterkeyhint="go" placeholder="مثلاً: أبو فهد" onInput=${(e) => setName(e.target.value)} /></label>
      <button class="btn main" disabled=${busy}><span>${busy ? 'لحظة…' : mode === 'host' ? 'افتح اللعبة' : 'ادخل'}</span></button>
      <${Btn} kind="text" onClick=${() => { if (linked) history.replaceState(null, '', '/'); setMode('start'); }}>رجوع</${Btn}>
    </form>`}
  </main>`;
}

/** رمزنا مو معروف بالغرفة: نطلب الاسم */
export function JoinName() {
  const [name, setName] = useState(disk.get('name', ''));
  const go = (e) => {
    e.preventDefault(); unlock(); askTilt();
    const n = cleanName(name); if (!n) { toast('اكتب اسمك أول'); return; }
    disk.set('name', n); join(n);
  };
  return html`<main class="home"><header class="title"><h1><span>مافيا</span> <span>الجيران</span></h1><i class="strip"></i></header>
    <form class="dock panel" onSubmit=${go}><p class="lead">لعبة رقم <b dir="ltr">${store.code}</b></p>
      <label>اسمك<input value=${name} maxlength="16" enterkeyhint="go" onInput=${(e) => setName(e.target.value)} /></label>
      <button class="btn main"><span>ادخل</span></button><${Btn} kind="text" onClick=${leaveLocal}>رجوع</${Btn}></form></main>`;
}

// ---------- الانتظار ----------
function QR({ code }) {
  const [svg, setSvg] = useState('');
  useEffect(() => { QRCode.toString(joinUrl(code), { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }).then(setSvg); }, [code]);
  return html`<div class="qr" role="img" aria-label=${`امسح عشان تدخل لعبة ${code}`} dangerouslySetInnerHTML=${{ __html: svg }}></div>`;
}

async function share(code) {
  const data = { title: 'مافيا الجيران', text: `ادخل لعبتنا، رقمها ${code}`, url: joinUrl(code) };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); toast('انسخ الرابط، أرسله لهم'); }
  } catch { /* سكّر المشاركة */ }
}

function Deal({ n, cards }) {
  if (n < MIN_PLAYERS) return null;
  const parts = [[mafiaCount(n), 'مافيا'], [doctorCount(n), 'دكتور'], [detectiveCount(n), 'محقق']];
  parts.push([n - parts.reduce((a, [c]) => a + c, 0), 'أهالي']);
  return html`<p class="deal">${parts.map(([c, t]) => html`<span><b>${c}</b> ${t}</span>`)}${cards.length ? html`<span><b>+${cards.length}</b> مضاف</span>` : ''}</p>`;
}

/** لاعبين يلعبون لحالهم، عشان المضيف يجرّب بروحه */
function Bots({ n, bots }) {
  const add = (k) => { fx('pick'); send({ t: 'bots_add', n: k }); };
  return html`<div class="bots"><p>تبي تجرّب بروحك؟ ضيف لاعبين يلعبون لحالهم.</p>
    <div><${Btn} kind="soft" icon="plus" sfx=${null} disabled=${n >= MAX_PLAYERS} onClick=${() => add(1)}>لاعب تجريبي</${Btn}>
      <${Btn} kind="soft" icon="plus" sfx=${null} disabled=${n >= MAX_PLAYERS} onClick=${() => add(5)}>5 مرة وحدة</${Btn}>
      ${bots > 0 && html`<${Btn} kind="soft" icon="trash" onClick=${() => send({ t: 'bots_clear' })}>شيل التجريبيين</${Btn}>`}</div></div>`;
}

const TIMES = {
  discussion: ['النقاش', [[60, 'دقيقة'], [120, 'دقيقتين'], [180, '3 د'], [300, '5 د']]],
  vote: ['التصويت', [[20, '20 ث'], [32, '32 ث'], [45, '45 ث'], [60, '60 ث']]],
  night: ['الليل', [[30, '30 ث'], [45, '45 ث'], [60, '60 ث'], [90, '90 ث']]],
};

export function Lobby({ g }) {
  const host = g.you.host; const n = g.players.length; const need = MIN_PLAYERS - n;
  return html`<main class="lobby">
    <section class="ticket">
      <button type="button" class="qr-btn" aria-label="كبّر الرمز" onClick=${() => patch({ sheet: 'qr' })}><${QR} code=${g.code} /></button>
      <div><p>رقم اللعبة</p><b class="code" dir="ltr">${g.code}</b><${Btn} kind="soft" icon="share" onClick=${() => share(g.code)}>أرسل الرابط</${Btn}></div>
    </section>
    <section class="block"><h2>اللاعبين <b>${n}</b></h2>
      <${Roster} players=${g.players.map((p) => ({ ...p, alive: true }))} extra=${(p) => html`${p.host ? html`<em>المضيف</em>` : ''}${p.bot ? html`<em>تجريبي</em>` : ''}${host && p.id !== g.you.id
        ? html`<button type="button" class="kick" aria-label=${`طلّع ${p.name}`} onClick=${() => (p.bot ? send({ t: 'kick', id: p.id }) : ask(`تطلّع ${p.name} من اللعبة؟`, 'طلّعه', () => send({ t: 'kick', id: p.id })))}><${Icon} n="x" /></button>` : ''}`} />
      <${Deal} n=${n} cards=${g.cards} />
      ${host && html`<${Bots} n=${n} bots=${g.players.filter((p) => p.bot).length} />`}</section>
    <section class="block"><h2>الثيم</h2>
      <div class="themes">${Object.entries(THEME_NAMES).map(([k, t]) => html`
        <button type="button" key=${k} disabled=${!host} aria-pressed=${g.theme === k} class=${g.theme === k ? 'on' : ''}
          onClick=${() => { fx('pick'); disk.set('theme', k); send({ t: 'theme', v: k }); }}><${Face} theme=${k} side="back" scale=${0.22} /><span>${t}</span></button>`)}</div></section>
    <section class="block"><h2>الوقت</h2>${Object.entries(TIMES).map(([k, [t, opts]]) => html`
      <div class="row" key=${k}><span>${t}</span>${host ? html`<${Seg} label=${t} value=${g.settings[k]} options=${opts}
        onChange=${(v) => { disk.set('settings', { ...g.settings, [k]: v }); send({ t: 'settings', v: { [k]: v } }); }} />`
        : html`<b>${opts.find(([v]) => v === g.settings[k])?.[1] || `${g.settings[k]} ث`}</b>`}</div>`)}</section>
    ${(host || g.cards.length > 0) && html`<section class="block"><h2>كروت مضافة</h2><${Cards} g=${g} /></section>`}
    <div class="dock sticky">${host
      ? html`<${Btn} disabled=${need > 0} onClick=${() => { askTilt(); send({ t: 'start' }); }}>${need > 0 ? `ننطر ${count(need, 'لاعب واحد', 'لاعبين', 'لاعبين', 'لاعب')} زيادة` : 'ابدأ'}</${Btn}>`
      : html`<p class="wait">${need > 0 ? `باقي ${playersWord(need)} ونقدر نبدأ` : 'ننطر المضيف يبدأ'}</p>`}</div>
  </main>`;
}

export function Cards({ g }) {
  const host = g.you.host;
  return html`<div class="cards">
    ${g.cards.map((c) => html`<div class="mini" key=${c.id}><div><b>${c.name}</b><em class=${c.team}>${c.team === 'mafia' ? 'مافيا' : 'أهالي'}</em><p>${c.desc}</p></div>
      ${host && html`<${Btn} kind="icon" icon="edit" aria-label=${`عدّل ${c.name}`} onClick=${() => patch({ sheet: 'card', editing: c })} />
      <${Btn} kind="icon" icon="trash" aria-label=${`احذف ${c.name}`} onClick=${() => ask(`تحذف كرت «${c.name}»؟`, 'احذفه', () => { keepCards(); send({ t: 'card_del', id: c.id }); })} />`}</div>`)}
    ${host && html`<${Btn} kind="alt" icon="plus" onClick=${() => patch({ sheet: 'card', editing: null })}>أضف كرت</${Btn}>`}
    ${host && g.phase !== 'lobby' && html`<p class="hint">الكرت الجديد ينزل بالتوزيع من الجولة الجاية.</p>`}</div>`;
}

// الكروت المضافة تنحفظ بتلفون المضيف للعب الجاية
let keep = false;
const keepCards = () => { keep = true; };
export function syncCards(g) { if (keep && g?.you.host) { keep = false; disk.set('cards', g.cards); } }

function CardForm() {
  const g = store.game; const old = store.editing;
  const [c, set] = useState(old || { name: '', desc: '', night: false, team: 'town', announce: true });
  const up = (o) => set({ ...c, ...o });
  const role = { key: 'custom', name: c.name || 'اسم الكرت', desc: c.desc || 'وصف قدرته يطلع هني', team: c.team };
  const save = () => {
    if (!cleanCard(c, 'x')) { toast('اكتب اسم الكرت ووصف قدرته'); return; }
    if ([...g.cards.filter((x) => x.id !== old?.id), ...Object.values(BASE_ROLES)].some((x) => x.name === c.name.trim())) { toast('في كرت بنفس الاسم'); return; }
    keepCards();
    if (send({ t: 'card_save', card: c })) patch({ sheet: g.phase === 'lobby' ? null : 'menu', editing: null });
  };
  return html`<${Sheet} title=${old ? 'عدّل الكرت' : 'أضف كرت'} onClose=${() => patch({ sheet: null, editing: null })}>
    <div class="form-card"><${Face} theme=${g.theme} side="front" role=${role} scale=${0.36} />
      <div><label>اسم الكرت<input maxlength="18" value=${c.name} placeholder="مثلاً: العمدة" onInput=${(e) => up({ name: e.target.value })} /></label>
      <label>وصف قدرته<textarea maxlength="120" rows="3" placeholder="مثلاً: صوته ينحسب صوتين" value=${c.desc} onInput=${(e) => up({ desc: e.target.value })}></textarea></label></div></div>
    <div class="row"><span>مع منو؟</span><${Seg} label="الفريق" value=${c.team} options=${[['town', 'الأهالي'], ['mafia', 'المافيا']]} onChange=${(team) => up({ team })} /></div>
    <div class="row"><span>له دور بالليل؟</span><${Seg} label="دور بالليل" value=${c.night} options=${[[false, 'لا'], [true, 'يختار لاعب']]} onChange=${(night) => up({ night })} /></div>
    ${c.night && html`<div class="row"><span>نعلن اختياره الصبح؟</span><${Seg} label="إعلان الاختيار" value=${c.announce} options=${[[true, 'إي'], [false, 'لا']]} onChange=${(announce) => up({ announce })} /></div>`}
    <p class="hint">${c.team === 'mafia' ? 'ياخذ مكان واحد من المافيا، ويعرف ربعه.' : 'ياخذ مكان واحد من المواطنين.'} القدرة نفسها تطبقونها بينكم.</p>
    <${Btn} sfx="lock" onClick=${save}>${old ? 'احفظ التعديل' : 'احفظ الكرت'}</${Btn}></${Sheet}>`;
}

// ---------- الشريط اللي فوق ----------
const PHASE = { reveal: 'كشف الكروت', night: 'الليلة', morning: 'الصباح', discussion: 'النقاش', vote: 'التصويت', result: 'النتيجة' };
export function Bar({ g }) {
  const lobby = g.phase === 'lobby'; const end = g.phase === 'end';
  return html`<nav class="bar">
    <div>${!lobby && !end && g.phase !== 'countdown' && g.phase !== 'reveal' && g.you.role && html`<${Btn} kind="pill" icon="card" onClick=${() => { askTilt(); patch({ card: 'mine' }); }}>كرتي</${Btn}>`}
      ${(lobby || end) && html`<${Btn} kind="pill" icon=${soundOn() ? 'on' : 'off'} aria-pressed=${soundOn()} onClick=${() => setSound(!soundOn())}>${soundOn() ? 'الصوت شغال' : 'الصوت مطفي'}</${Btn}>`}</div>
    ${PHASE[g.phase] && html`<p>${PHASE[g.phase]}${g.phase === 'night' ? ` ${g.round}` : ''}</p>`}
    <div>${g.you.host && !lobby && html`<${Btn} kind="pill" icon="plus" aria-label="أضف كرت" onClick=${() => patch({ sheet: 'card', editing: null })}>أضف كرت</${Btn}>`}
      <${Btn} kind="icon" icon="menu" aria-label="القائمة" onClick=${() => patch({ sheet: 'menu' })} /></div></nav>`;
}

function Menu({ g }) {
  const host = g.you.host; const lobby = g.phase === 'lobby'; const running = !lobby && g.phase !== 'end';
  const close = () => patch({ sheet: null });
  return html`<${Sheet} title="الإعدادات" onClose=${close}>
    <div class="row"><span>الصوت من هالتلفون</span><${Seg} label="الصوت" value=${soundOn()} options=${[[true, 'شغال'], [false, 'مطفي']]} onChange=${setSound} /></div>
    <label class="row"><span>مستوى الصوت</span><input type="range" min="0" max="1" step="0.05" value=${sound.volume} onInput=${(e) => setVolume(+e.target.value)} /></label>
    ${webgl && html`<div class="row"><span>خلفية 3D</span><${Seg} label="خلفية 3D" value=${disk.get('scene', 'auto')} options=${[['auto', 'تلقائي'], ['on', 'شغالة'], ['off', 'مطفية']]}
      onChange=${(v) => { disk.set('scene', v); disk.del('weak'); patch({ scene: v }); }} /></div>`}
    ${host && !lobby && html`<h3>كروت مضافة</h3><${Cards} g=${g} />`}
    ${host && running && html`<h3>اللاعبين</h3><${Roster} players=${g.players.filter((p) => !p.left)} extra=${(p) => (p.id === g.you.id ? ''
      : html`<button type="button" class="kick" aria-label=${`طلّع ${p.name}`} onClick=${() => ask(`تطلّع ${p.name} من اللعبة نهائياً؟`, 'طلّعه', () => send({ t: 'kick', id: p.id }))}><${Icon} n="x" /></button>`)} />
      <${Btn} kind="alt" onClick=${() => ask('توقف اللعبة وترجعون كلكم للانتظار؟', 'وقّفها', () => send({ t: 'abort' }))}>وقّف اللعبة</${Btn}>`}
    <${Btn} kind="text danger" onClick=${() => ask(running && g.you.alive ? 'لو طلعت ما تقدر ترجع لهاللعبة. تطلع؟' : 'تطلع من اللعبة؟', 'اطلع', leave)}>اطلع من اللعبة</${Btn}>
  </${Sheet}>`;
}

function Ask() {
  const { text, yes, run, back } = store.ask;
  return html`<${Sheet} title="متأكد؟" onClose=${() => patch({ sheet: back })}><p class="lead">${text}</p>
    <${Btn} onClick=${() => { patch({ sheet: null }); run(); }}>${yes}</${Btn}><${Btn} kind="text" onClick=${() => patch({ sheet: back })}>لا، رجوع</${Btn}></${Sheet}>`;
}

export function Sheets({ g }) {
  if (store.sheet === 'ask') return html`<${Ask} />`;
  if (!g) return null;
  if (store.sheet === 'menu') return html`<${Menu} g=${g} />`;
  if (store.sheet === 'card' && g.you.host) return html`<${CardForm} key=${store.editing?.id || 'new'} />`;
  if (store.sheet === 'qr') return html`<${Sheet} title="امسح وادخل" onClose=${() => patch({ sheet: null })}><${QR} code=${g.code} /><b class="code huge" dir="ltr">${g.code}</b></${Sheet}>`;
  return null;
}

// ---------- مراحل اللعب ----------
export function Countdown({ g }) {
  useTick(100);
  const s = Math.max(1, Math.min(3, secondsLeft(g)));
  return html`<main class="center"><p class="lead">نوزع الكروت</p><b class="boom" key=${s}>${s}</b></main>`;
}

export function Reveal({ g }) {
  const [seen, setSeen] = useState(false);
  const wait = g.players.filter((p) => !p.waiting && !p.ready);
  const total = g.players.filter((p) => !p.waiting).length;
  const stuck = wait.length > 0 && wait.every((p) => !p.online);
  return html`<main class="reveal">
    <${CardSlot} theme=${g.theme} role=${g.you.role} onFront=${(f) => f && setSeen(true)} />
    <div class="dock">${g.you.ready
      ? html`<p class="wait">جاهزين ${total - wait.length} من ${total}</p><p class="hint">ننطر: ${wait.slice(0, 6).map((p) => p.name).join('، ')}${wait.length > 6 ? ' وغيرهم' : ''}</p>
        ${g.you.host && stuck && html`<${Btn} kind="alt" onClick=${() => send({ t: 'skip_offline' })}>كمّل بدون المقطوعين</${Btn}>`}`
      : html`<${Btn} sfx="lock" disabled=${!seen} onClick=${() => send({ t: 'ready' })}>${seen ? 'عرفت كرتي' : 'اقلب كرتك أول'}</${Btn}>`}</div></main>`;
}

const NIGHT = {
  kill: ['منو تطلعون الليلة؟', 'اتفق مع ربعك على نفس اللاعب.'],
  heal: ['منو تحمي الليلة؟', 'اللي تختاره ما ينقتل الليلة.'],
  ask: ['عن منو تسأل؟', 'تعرف إذا هو مافيا أو لا.'],
  none: ['منو تشك فيه؟', 'ظنك يبقى عندك، وما يأثر على اللعبة.'],
};

export function Night({ g }) {
  const nt = g.night; const me = g.you;
  const [local, setLocal] = useState(nt.pick);
  useEffect(() => setLocal(nt.pick), [nt.pick]);
  const [h, sub] = nt.kind === 'custom' ? [`${me.role.name}: اختار لاعب`, me.role.desc] : NIGHT[nt.kind];
  const list = g.players.filter((p) => nt.targets.includes(p.id)).map((p) => ({ ...p, me: p.id === me.id }));
  const nameOf = (id) => g.players.find((p) => p.id === id)?.name;
  const tags = {};
  for (const m of nt.mates || []) if (m.pick) tags[m.pick] = [tags[m.pick], nameOf(m.id)].filter(Boolean).join('، ');
  const note = me.notes.at(-1)?.round === g.round ? me.notes.at(-1) : null;
  let done = 'انحفظ اختيارك';
  if (nt.kind === 'ask' && note) done = `${nameOf(note.id)} ${note.mafia ? 'مافيا' : 'مو مافيا'}`;
  if (nt.kind === 'kill') done = 'أكدت اختيارك';
  const agree = nt.kind !== 'kill' || (nt.mates || []).every((m) => m.pick === local || !g.players.find((p) => p.id === m.id)?.online);
  return html`<main class="play"><${NightStory} g=${g} />
    <div class="ask"><h2>${h}</h2><p>${sub}</p>${nt.kind === 'heal' && nt.selfUsed ? html`<p>حميت نفسك قبل، ما تقدر مرة ثانية.</p>` : ''}
      ${nt.mates?.length ? html`<p>ربعك: ${nt.mates.map((m) => nameOf(m.id)).join('، ')}</p>` : ''}</div>
    <${People} list=${list} picked=${local} tags=${tags} disabled=${nt.locked && nt.kind !== 'kill'}
      onPick=${(id) => { setLocal(id); send({ t: 'pick', id }); }} />
    <div class="dock sticky">${nt.locked ? html`<p class=${`wait ${note ? (note.mafia ? 'bad' : 'good') : ''}`}>${done}</p>`
      : html`<${Btn} sfx="lock" disabled=${!local || !agree} onClick=${() => send({ t: 'confirm' })}>${!agree && local ? 'لازم تتفقون' : 'أكّد'}</${Btn}>`}</div></main>`;
}

const MORNING_AT = { camp: 8.2, case: 5.7, simple: 1.8 };
export function Morning({ g }) {
  useTick(200);
  const m = g.morning; const shown = (serverNow() - g.startedAt) / 1000 > MORNING_AT[g.theme];
  const nameOf = (id) => g.players.find((p) => p.id === id)?.name;
  const line = m.killed ? 'someone_died' : m.saved ? 'doctor_saved' : 'nobody_died';
  return html`<main class="center news">${!shown ? html`<div class="paper"><${Story} theme=${g.theme} line="morning" /></div>` : html`<div class="paper">
    <${Story} theme=${g.theme} line=${line} />
    <strong class=${`headline ${m.killed ? 'bad' : ''}`}>${m.killed ? nameOf(m.killed) : 'الكل بخير'}</strong>
    ${m.killed === g.you.id && html`<p class="lead">انقتلت الليلة. تقدر تتفرج وتشوف كل الأدوار، بس لا تقول شي.</p>`}
    ${m.extra.map((x) => html`<p class="lead">«${x.card}» اختار <b>${nameOf(x.id)}</b></p>`)}</div>
    ${g.you.host && html`<div class="dock"><${Btn} kind="alt" onClick=${() => send({ t: 'next', phase: 'morning' })}>كمّل</${Btn}></div>`}`}</main>`;
}

export function Discussion({ g }) {
  const seated = g.players.filter((p) => !p.waiting);
  return html`<main class="play talk"><${Story} theme=${g.theme} line="discussion_start" /><${Timer} g=${g} big />
    <${Roster} players=${[...seated].sort((a, b) => b.alive - a.alive)} roles=${g.you.ghost} />
    ${g.you.host && html`<div class="dock sticky"><${Btn} onClick=${() => send({ t: 'next', phase: 'discussion' })}>ابدأ التصويت</${Btn}></div>`}</main>`;
}

export function Vote({ g }) {
  const v = g.vote; const can = g.you.alive;
  const [local, setLocal] = useState(v.mine);
  useEffect(() => { if (v.mine) setLocal(v.mine); }, [v.mine]);
  const cast = (id) => { setLocal(id); send({ t: 'vote', id }); };
  const list = g.players.filter((p) => p.alive && p.id !== g.you.id);
  return html`<main class="play vote"><div class="ask"><h2>${can ? 'منو يطلع؟' : 'التصويت شغال'}</h2><${Timer} g=${g} big /></div>
    ${can ? html`<${People} list=${list} picked=${local} onPick=${cast} />
      <button type="button" class=${`none ${local === 'none' ? 'on' : ''}`} aria-pressed=${local === 'none'} onClick=${() => { fx('pick'); cast('none'); }}>محد يطلع</button>`
    : html`<${Roster} players=${g.players.filter((p) => !p.waiting)} roles=${g.you.ghost} />`}
    <div class="dock sticky"><p class="wait">صوّتوا ${v.done} من ${v.total}</p><i class="prog" style=${`--p:${v.done / v.total}`}></i></div></main>`;
}

export function Result({ g }) {
  const r = g.result; const out = g.players.find((p) => p.id === r.out);
  const el = useRef(serverNow() - g.startedAt).current;
  const [open, setOpen] = useState(false);
  const nameOf = (id) => (id === 'none' ? 'محد يطلع' : g.players.find((p) => p.id === id)?.name);
  return html`<main class="reveal result">
    ${out ? html`<h2 class="headline">${out.name}</h2>
      <${CardSlot} theme=${g.theme} role=${out.role} name=${out.name} reveal delay=${Math.max(0, REVEAL_AT[g.theme] - el)} controls=${false} onLand=${() => setOpen(true)} />
      <p class=${`verdict ${open ? 'in' : ''} ${out.role.team}`}>${open ? (out.role.team === 'mafia' ? 'كان مافيا' : 'كان بريء') : ' '}</p>`
    : html`<div class="center news"><div class="paper"><${Story} theme=${g.theme} line=${r.reason === 'tie' ? 'tie_none' : 'vote_none'} />
      <strong class="headline">${r.reason === 'tie' ? 'تعادل' : 'محد يطلع'}</strong></div></div>`}
    <ul class="tally">${r.rows.slice(0, 5).map((x) => html`<li><b>${nameOf(x.id)}</b><span>${count(x.count, 'صوت', 'صوتين', 'أصوات', 'صوت')}</span></li>`)}</ul>
    ${g.you.host && (open || !out) && html`<div class="dock"><${Btn} kind="alt" onClick=${() => send({ t: 'next', phase: 'result' })}>كمّل</${Btn}></div>`}</main>`;
}

export function End({ g }) {
  const all = g.players.filter((p) => p.role).sort((a, b) => (a.role.team === b.role.team ? 0 : a.role.team === 'mafia' ? -1 : 1));
  const town = g.winner === 'town';
  return html`<main class=${`end ${g.winner}`}><header><h1>${town ? 'فاز الأهالي' : 'فازت المافيا'}</h1><${Story} theme=${g.theme} line=${town ? 'win_town' : 'win_mafia'} /></header>
    <${CardWall} theme=${g.theme} players=${all} />
    <div class="dock sticky">${g.you.host ? html`<${Btn} onClick=${() => send({ t: 'again' })}>لعبة جديدة بنفس اللاعبين</${Btn}>` : html`<p class="wait">ننطر المضيف يبدأ لعبة جديدة</p>`}</div></main>`;
}

export function Spectator({ g }) {
  return html`<main class="play talk">${g.phase === 'night' ? html`<${NightStory} g=${g} />` : ''}
    <div class="ask"><h2>${g.you.ghost ? 'إنت متفرج الحين' : 'اللعبة شغالة'}</h2><p>${g.you.ghost ? 'تشوف كل الأدوار، بس لا تقول شي.' : 'تدخل معهم اللعبة الجاية.'}</p></div>
    <${Roster} players=${g.players.filter((p) => !p.waiting)} roles=${g.you.ghost} /></main>`;
}

export function CardOverlay({ g }) {
  const [front, setFront] = useState(false);
  const nameOf = (id) => g.players.find((p) => p.id === id)?.name;
  return html`<div class="overlay"><${CardSlot} top theme=${g.theme} role=${g.you.role} onFront=${setFront} />
    ${g.you.notes.length > 0 && html`<p class=${`notes ${front ? 'in' : ''}`}>${front ? g.you.notes.map((n) => `${nameOf(n.id)}: ${n.mafia ? 'مافيا' : 'مو مافيا'}`).join('، ') : ' '}</p>`}
    <div class="dock"><${Btn} onClick=${() => patch({ card: null })}>سكّر</${Btn}></div></div>`;
}

export { MAX_PLAYERS, useStore };
