// المخرج: يراقب تغير المراحل ويشغل الراوي والمؤثرات ويغيّر المشهد.
import { buzz, keepAwake } from './device.js';
import { defaultSound, fx, say, setMood } from './audio.js';
import { patch, serverNow, store } from './store.js';

const DAY = ['morning', 'discussion', 'vote', 'result'];

/** ليل أو نهار حسب الثيم والمرحلة */
export function isDay(theme, g) {
  if (!g || ['lobby', 'countdown', 'reveal'].includes(g.phase)) return theme === 'simple';
  if (g.phase === 'end') return g.winner === 'town';
  return DAY.includes(g.phase);
}

// متى يبان الوجه بالكشف، مضبوط على كلمة «مافيا/بريء» بصوت الراوي
export const REVEAL_AT = { camp: 3900, case: 4000, simple: 1900 };

let prev = null; let tenFor = null; let tickFor = null;

export function onState() {
  const g = store.game;
  if (!g) { if (prev) { prev = null; keepAwake(false); } return; }
  defaultSound(g.you.host);
  setMood(g.theme, !isDay(g.theme, g));
  const id = `${g.game}:${g.phase}:${g.round}`;
  if (prev && prev.players < g.players.length && g.phase === 'lobby') fx('join');
  if (!prev || prev.id !== id) {
    const first = !prev;
    const age = serverNow() - g.startedAt;
    prev = { id, players: g.players.length };
    patch({ revealed: false, card: null, flips: 0 });
    if (g.phase !== 'lobby') keepAwake(true);
    if (!(first && age > 3000)) enter(g);
  }
  prev.players = g.players.length;
}

function enter(g) {
  switch (g.phase) {
    case 'countdown': fx('start'); buzz([40, 60, 40]); break;
    case 'night': say(['night_start', 'mafia_pick', 'doctor_pick', 'detective_ask']); break;
    case 'morning': say(['morning', g.morning.killed ? 'someone_died' : g.morning.saved ? 'doctor_saved' : 'nobody_died']); break;
    case 'discussion': say(['discussion_start']); break;
    case 'vote': say(['vote_start']); buzz(60); break;
    case 'result': {
      const r = g.result;
      if (!r.out) say([r.reason === 'tie' ? 'tie_none' : 'vote_none']);
      else {
        const p = g.players.find((x) => x.id === r.out);
        say([p.role.team === 'mafia' ? 'out_mafia' : 'out_innocent']);
      }
      break;
    }
    case 'end': fx(g.winner === 'town' ? 'win' : 'lose'); setTimeout(() => say([g.winner === 'town' ? 'win_town' : 'win_mafia']), 900); buzz([80, 60, 160]); break;
    default:
  }
}

/** ينادى كل ربع ثانية: باقي 10 ثواني، ودقات آخر 5 */
export function onClock() {
  const g = store.game;
  if (!g?.endsAt || !['vote', 'discussion', 'countdown'].includes(g.phase)) return;
  const left = Math.ceil((g.endsAt - serverNow()) / 1000);
  const id = `${g.game}:${g.phase}:${g.round}`;
  if (g.phase !== 'countdown' && left === 10 && tenFor !== id) { tenFor = id; say(['ten_seconds']); }
  if (left > 0 && left <= (g.phase === 'countdown' ? 3 : 5) && tickFor !== `${id}:${left}`) { tickFor = `${id}:${left}`; fx('tick'); }
}
