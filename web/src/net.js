import { disk, patch, store, toast } from './store.js';

let ws = null;
let retry = 0;
let timer = null;
let lastSeen = 0;
let wanted = null;
let pendingName = null;
let quiet = false; // رجوع تلقائي: لو اللعبة خلصت نرجع للبداية بدون إزعاج

const sessions = () => disk.get('sessions', {});
export function tokenFor(code) { return sessions()[code]?.token || null; }
function saveToken(code, token) {
  const all = sessions();
  all[code] = { token, at: Date.now() };
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 5);
  disk.set('sessions', Object.fromEntries(keep));
  disk.set('last', code);
}
function dropToken(code) {
  const all = sessions();
  delete all[code];
  disk.set('sessions', all);
  if (disk.get('last') === code) disk.del('last');
}

export async function createGame(opts) {
  const r = await fetch('/api/new', { method: 'POST', body: JSON.stringify(opts) });
  if (!r.ok) throw new Error('ما قدرنا نفتح لعبة، جرّب مرة ثانية');
  return (await r.json()).code;
}

export async function gameExists(code) {
  const r = await fetch(`/api/room/${code}`);
  if (!r.ok) throw new Error('ما في اتصال');
  return (await r.json()).exists;
}

export function send(msg) {
  if (ws?.readyState === 1 && store.conn === 'open') { ws.send(JSON.stringify(msg)); return true; }
  toast('الاتصال مقطوع، نحاول نرجعك');
  return false;
}

/** يدخل اللعبة. لو عندنا رمز محفوظ يرجع لنفس المكان، وإلا يسجل بالاسم. */
export function enter(code, name = null, { quiet: q = false } = {}) {
  wanted = code;
  quiet = q;
  pendingName = name;
  retry = 0;
  patch({ code, needJoin: false });
  open();
}

function open() {
  clearTimeout(timer);
  if (!wanted) return;
  if (ws) { ws.onclose = null; ws.onmessage = null; ws.onerror = null; try { ws.close(); } catch { /* لا شي */ } }
  const code = wanted;
  patch({ conn: store.game ? 'lost' : 'connecting' });
  const sock = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/room/${code}/ws`);
  ws = sock;
  lastSeen = Date.now();
  sock.onopen = () => { sock.send(JSON.stringify({ t: 'hello', token: tokenFor(code) })); };
  sock.onmessage = (e) => {
    lastSeen = Date.now();
    if (e.data === 'pong') return;
    const m = JSON.parse(e.data);
    if (m.t === 'state') {
      retry = 0;
      const offset = m.now - Date.now();
      // نحتفظ بأدق قياس: أقل تأخير يعطي أكبر فرق
      patch({
        game: m, conn: 'open', needJoin: false,
        offset: store.game ? Math.max(store.offset - 5, offset) : offset,
      });
    } else if (m.t === 'joined') {
      saveToken(code, m.token);
      pendingName = null;
    } else if (m.t === 'need_join') {
      dropToken(code);
      if (quiet) { giveUp(); return; }
      if (pendingName) sock.send(JSON.stringify({ t: 'join', name: pendingName }));
      else patch({ needJoin: true, conn: 'open', game: null });
    } else if (m.t === 'err') {
      if (!store.game) patch({ needJoin: true, conn: 'open' });
      pendingName = null;
      toast(m.msg);
    } else if (m.t === 'gone' || m.t === 'no_room') {
      dropToken(code);
      if (quiet && !store.game) { giveUp(); return; }
      leaveLocal();
      toast(m.t === 'gone' ? 'طلعت من اللعبة' : 'ما في لعبة بهالرقم');
    }
  };
  sock.onclose = () => { if (ws === sock) again(); };
}

function again() {
  if (!wanted) return;
  patch({ conn: 'lost' });
  clearTimeout(timer);
  timer = setTimeout(open, Math.min(8000, 400 * 2 ** retry++) + Math.random() * 300);
}

/** يسجل الاسم على اتصال مفتوح */
export function join(name) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'join', name }));
  else enter(store.code, name);
}

function giveUp() {
  wanted = null; quiet = false;
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  patch({ code: null, game: null, conn: 'idle', needJoin: false });
}

export function leaveLocal() {
  wanted = null;
  clearTimeout(timer);
  if (ws) { ws.onclose = null; try { ws.close(); } catch { /* لا شي */ } ws = null; }
  if (location.search) history.replaceState(null, '', '/');
  patch({ code: null, game: null, conn: 'idle', needJoin: false, card: null, sheet: null });
}

export function leave() {
  const code = store.code;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'leave' }));
  dropToken(code);
  setTimeout(leaveLocal, 60);
}

setInterval(() => {
  if (!wanted || !ws) return;
  if (Date.now() - lastSeen > 26000) { open(); return; }
  if (ws.readyState === 1) ws.send('ping');
}, 10000);

// الآيفون يقطع الاتصال لما تنطفي الشاشة: نرجع فوراً أول ما يفتحها
const wake = () => {
  if (document.visibilityState !== 'visible' || !wanted) return;
  if (!ws || ws.readyState > 1 || Date.now() - lastSeen > 12000) { retry = 0; open(); } else if (ws.readyState === 1) ws.send('ping');
};
document.addEventListener('visibilitychange', wake);
window.addEventListener('pageshow', wake);
window.addEventListener('online', wake);
