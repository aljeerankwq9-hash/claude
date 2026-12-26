// محرك الغرفة: يستقبل أوامر اللاعبين ويغيّر الحالة. ما يعرف شي عن WebSocket أو Cloudflare.
import {
  BASE_ROLES, MAX_PLAYERS, MIN_PLAYERS, THEMES, checkWin, cleanCard, cleanName,
  cryptoInt, dealRoles, resolveNight, tallyVotes,
} from './logic.js';
import { followKill, freeBotName, retryBots, runBots, scheduleBots } from './bots.js';

export const DURATIONS = {
  countdown: 4000,
  // مضبوطة على طول جمل الراوي بكل ثيم، وعشان ما ينعرف مين خلص بسرعة
  nightMin: { camp: 31000, case: 28000, simple: 16000 },
  morning: { camp: 19000, case: 16000, simple: 10000 },
  result: 14000,
  resultNone: 9000,
  voteGrace: 1500,
};
export const HOST_GRACE = 60_000;
export const ROOM_TTL = 4 * 3600_000;
export const MAX_CARDS = 12;

const LIMITS = { night: [20, 120], discussion: [30, 600], vote: [15, 120] };
export const DEFAULT_SETTINGS = { night: 45, discussion: 120, vote: 32 };
const IN_GAME = ['countdown', 'reveal', 'night', 'morning', 'discussion', 'vote', 'result'];

export class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

export function randomToken(bytes = 16) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function cleanSettings(raw = {}, base = DEFAULT_SETTINGS) {
  const out = { ...base };
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    const v = Math.round(Number(raw?.[k]));
    if (Number.isFinite(v) && raw?.[k] != null) out[k] = Math.min(hi, Math.max(lo, v));
  }
  return out;
}

export class Engine {
  constructor(state, { randInt = cryptoInt, durations = DURATIONS } = {}) {
    this.s = state;
    this.randInt = randInt;
    this.dur = durations;
  }

  static create({ code, now, theme, settings, cards }) {
    return {
      code, createdAt: now, touchedAt: now,
      ownerId: null, hostId: null, hostOfflineAt: null,
      theme: THEMES.includes(theme) ? theme : 'camp',
      settings: cleanSettings(settings),
      cards: (Array.isArray(cards) ? cards : []).slice(0, MAX_CARDS)
        .map((c) => cleanCard(c, randomToken(4))).filter(Boolean),
      players: [], phase: 'lobby', round: 0, game: 0,
      startedAt: now, endsAt: null,
      night: null, morning: null, votes: null, result: null, winner: null,
    };
  }

  // ---------- أدوات ----------
  byId(id) { return this.s.players.find((p) => p.id === id); }
  byToken(token) { return token ? this.s.players.find((p) => p.token === token) : undefined; }
  get inGame() { return IN_GAME.includes(this.s.phase); }
  get seated() { return this.s.players.filter((p) => p.role); }
  get alive() { return this.s.players.filter((p) => p.role && p.alive); }

  setPhase(phase, now, ms = null) {
    this.s.phase = phase;
    this.s.startedAt = now;
    this.s.endsAt = ms == null ? null : now + ms;
    scheduleBots(this, now);
  }

  // ---------- الدخول والخروج ----------
  join(name, now) {
    const s = this.s;
    name = cleanName(name);
    if (!name) fail('اكتب اسمك أول');
    // اللاعب الحقيقي أولى بالمكان وبالاسم من التجريبي
    if (s.phase === 'lobby' && s.players.length >= MAX_PLAYERS) this.dropBots(1);
    if (s.players.length >= MAX_PLAYERS) fail('اللعبة كاملة، الحد 40 لاعب');
    const same = s.players.find((p) => p.name === name);
    if (same?.bot) same.name = freeBotName(s.players);
    else if (same) fail('في لاعب بهالاسم، غيّر اسمك شوي');
    const p = this.seat(name);
    if (!s.hostId) { s.hostId = p.id; s.ownerId = p.id; }
    s.touchedAt = now;
    return p;
  }

  seat(name, bot = false) {
    const p = {
      id: randomToken(4), token: bot ? null : randomToken(16), name,
      online: true, alive: false, role: null, ready: false,
      selfHealUsed: false, notes: [], revealed: false, left: false,
    };
    if (bot) p.bot = true;
    this.s.players.push(p);
    return p;
  }

  addBots(n) {
    const s = this.s;
    const room = MAX_PLAYERS - s.players.length;
    if (room <= 0) fail('اللعبة كاملة، الحد 40 لاعب');
    for (let i = 0; i < Math.min(room, Math.max(1, Math.round(Number(n)) || 1)); i++) this.seat(freeBotName(s.players), true);
  }

  /** يشيل آخر n من اللاعبين التجريبيين */
  dropBots(n = Infinity) {
    const s = this.s;
    const out = new Set(s.players.filter((p) => p.bot).reverse().slice(0, n).map((p) => p.id));
    s.players = s.players.filter((p) => !out.has(p.id));
  }

  setOnline(id, online, now) {
    const s = this.s;
    const p = this.byId(id);
    if (!p || p.bot || p.online === online) return false;
    p.online = online;
    s.touchedAt = now;
    if (online && s.ownerId === id) { s.hostId = id; s.hostOfflineAt = null; }
    if (id === s.hostId) s.hostOfflineAt = online ? null : now;
    // لو كان المضيف طالع من زمان ودخل أي لاعب، ينتقل له الدور
    if (online) this.migrateHost(now);
    return true;
  }

  migrateHost(now) {
    const s = this.s;
    if (!s.hostOfflineAt || now < s.hostOfflineAt + HOST_GRACE) return false;
    const next = s.players.find((p) => p.online && !p.bot && p.id !== s.hostId);
    if (!next) return false;
    s.hostId = next.id;
    s.hostOfflineAt = null;
    return true;
  }

  removePlayer(id, now) {
    const s = this.s;
    const p = this.byId(id);
    if (!p) return;
    if (this.inGame && p.role) {
      // يبقى بالسجل عشان النهاية، بس يطلع من اللعب
      p.alive = false; p.left = true; p.ready = true; p.online = false; p.token = null;
      if (s.votes) {
        delete s.votes[id];
        for (const k of Object.keys(s.votes)) if (s.votes[k] === id) delete s.votes[k];
      }
      if (s.night) {
        delete s.night.picks[id];
        delete s.night.locked[id];
        for (const k of Object.keys(s.night.picks)) {
          if (s.night.picks[k] === id) { delete s.night.picks[k]; delete s.night.locked[k]; }
        }
      }
    } else {
      s.players = s.players.filter((x) => x.id !== id);
    }
    if (s.ownerId === id || s.hostId === id) {
      const people = s.players.filter((x) => !x.left && !x.bot);
      const next = people.find((x) => x.online) || people[0];
      s.hostId = next ? next.id : null;
      if (s.ownerId === id) s.ownerId = s.hostId;
      s.hostOfflineAt = next && !next.online ? now : null;
    }
    if (this.inGame) {
      const w = checkWin(this.seated);
      if (w && s.phase !== 'result') this.finish(w, now);
      else if (s.phase === 'reveal') this.maybeEndReveal(now);
      else if (s.phase === 'night') this.maybeEndNight(now);
      else if (s.phase === 'vote') this.maybeEndVote(now);
      retryBots(this, now);
    }
  }

  // ---------- أوامر اللاعبين ----------
  handle(pid, m, now) {
    const s = this.s;
    const p = this.byId(pid);
    if (!p || !m || typeof m !== 'object') fail('طلب غير معروف');
    s.touchedAt = now;
    const host = () => { if (s.hostId !== pid) fail('هذا للمضيف بس'); };
    const lobby = () => { if (s.phase !== 'lobby') fail('تقدر تغيّره من شاشة الانتظار بس'); };

    switch (m.t) {
      case 'theme':
        host(); lobby();
        if (!THEMES.includes(m.v)) fail('ثيم غير معروف');
        s.theme = m.v;
        return;
      case 'settings':
        host(); lobby();
        s.settings = cleanSettings(m.v, s.settings);
        return;
      case 'card_save': {
        host();
        const old = m.card?.id && s.cards.find((c) => c.id === m.card.id);
        const card = cleanCard(m.card, old ? old.id : randomToken(4));
        if (!card) fail('اكتب اسم الكرت ووصف قدرته');
        const dup = s.cards.some((c) => c !== old && c.name === card.name)
          || Object.values(BASE_ROLES).some((r) => r.name === card.name);
        if (dup) fail('في كرت بنفس الاسم');
        if (old) Object.assign(old, card);
        else {
          if (s.cards.length >= MAX_CARDS) fail(`الحد ${MAX_CARDS} كرت`);
          s.cards.push(card);
        }
        return;
      }
      case 'card_del':
        host();
        s.cards = s.cards.filter((c) => c.id !== m.id);
        return;
      case 'kick':
        host();
        if (m.id === pid) fail('ما تقدر تطلّع نفسك');
        this.removePlayer(m.id, now);
        return;
      case 'bots_add':
        host(); lobby();
        this.addBots(m.n);
        return;
      case 'bots_clear':
        host(); lobby();
        this.dropBots();
        return;
      case 'leave':
        this.removePlayer(pid, now);
        return;
      case 'start':
        host(); lobby();
        this.start(now);
        return;
      case 'again':
        host();
        if (s.phase !== 'end') fail('اللعبة ما خلصت');
        this.toLobby(now);
        return;
      case 'abort':
        host();
        if (!this.inGame) fail('ما في لعبة شغالة');
        this.toLobby(now);
        return;
      case 'ready':
        if (s.phase !== 'reveal' || !p.role) return;
        p.ready = true;
        this.maybeEndReveal(now);
        return;
      case 'skip_offline':
        host();
        if (s.phase !== 'reveal') return;
        for (const x of this.seated) if (!x.online) x.ready = true;
        this.maybeEndReveal(now);
        return;
      case 'next':
        host();
        if (!['morning', 'discussion', 'result'].includes(s.phase)) return;
        if (m.phase && m.phase !== s.phase) return; // ضغطة متأخرة على مرحلة خلصت
        this.advance(now);
        return;
      case 'pick': return this.pick(p, m.id, now);
      case 'confirm': return this.confirm(p, now);
      case 'vote': return this.vote(p, m.id, now);
      default: fail('طلب غير معروف');
    }
  }

  // ---------- مراحل اللعبة ----------
  start(now) {
    const s = this.s;
    const n = s.players.length;
    if (n < MIN_PLAYERS) fail(`نحتاج ${MIN_PLAYERS} لاعبين على الأقل`);
    const roles = dealRoles(s.players.map((p) => p.id), s.cards, this.randInt);
    for (const p of s.players) {
      Object.assign(p, {
        role: roles[p.id], alive: true, ready: false, revealed: false,
        selfHealUsed: false, notes: [], left: false,
      });
    }
    s.game += 1; s.round = 0; s.winner = null;
    s.night = s.morning = s.votes = s.result = null;
    this.setPhase('countdown', now, this.dur.countdown);
  }

  toLobby(now) {
    const s = this.s;
    s.players = s.players.filter((p) => !p.left);
    for (const p of s.players) {
      Object.assign(p, { role: null, alive: false, ready: false, revealed: false, notes: [], selfHealUsed: false });
    }
    s.night = s.morning = s.votes = s.result = s.winner = null;
    s.round = 0;
    this.setPhase('lobby', now);
  }

  maybeEndReveal(now) {
    if (this.seated.every((p) => p.ready)) this.beginNight(now);
  }

  beginNight(now) {
    const s = this.s;
    s.round += 1;
    s.votes = s.result = s.morning = null;
    const min = this.dur.nightMin[s.theme];
    s.night = { picks: {}, locked: {}, minEnd: now + min };
    this.setPhase('night', now, Math.max(s.settings.night * 1000, min));
  }

  /** نوع دور اللاعب بالليل: kill / heal / ask / custom / none */
  nightKind(p) {
    if (!p.role || !p.alive) return null;
    const r = p.role;
    if (r.team === 'mafia') {
      const isKiller = (x) => x.role.key === 'mafia' || !x.role.night;
      const anyKiller = this.alive.some((x) => x.role.team === 'mafia' && isKiller(x));
      return isKiller(p) || !anyKiller ? 'kill' : 'custom';
    }
    if (r.key === 'doctor') return 'heal';
    if (r.key === 'detective') return 'ask';
    return r.custom && r.night ? 'custom' : 'none';
  }

  nightTargets(p) {
    const kind = this.nightKind(p);
    if (!kind) return [];
    const alive = this.alive;
    if (kind === 'kill') return alive.filter((x) => x.role.team !== 'mafia').map((x) => x.id);
    if (kind === 'heal') return alive.filter((x) => x.id !== p.id || !p.selfHealUsed).map((x) => x.id);
    return alive.filter((x) => x.id !== p.id).map((x) => x.id);
  }

  killers() { return this.alive.filter((p) => this.nightKind(p) === 'kill'); }

  pick(p, target, now) {
    const s = this.s;
    if (s.phase !== 'night') return;
    const kind = this.nightKind(p);
    if (!kind) fail('المتفرج ما يختار');
    if (s.night.locked[p.id] && kind !== 'kill') return;
    if (!this.nightTargets(p).includes(target)) {
      fail(kind === 'heal' && target === p.id ? 'حميت نفسك قبل، ما تقدر مرة ثانية' : 'اختيار مو مسموح');
    }
    if (s.night.picks[p.id] === target) return;
    s.night.picks[p.id] = target;
    // أي تغيير برأي المافيا يفك تأكيد الكل عشان يتفقون من جديد
    if (kind === 'kill') {
      for (const k of this.killers()) delete s.night.locked[k.id];
      followKill(this, target, now);
    }
  }

  confirm(p, now) {
    const s = this.s;
    if (s.phase !== 'night') return;
    const kind = this.nightKind(p);
    if (!kind) fail('المتفرج ما يختار');
    if (s.night.locked[p.id]) return;
    const target = s.night.picks[p.id];
    if (!target) fail('اختار لاعب أول');
    if (kind === 'kill') {
      const mates = this.killers().filter((k) => k.online || k.id === p.id);
      if (mates.some((k) => s.night.picks[k.id] !== target)) fail('لازم تتفقون على نفس اللاعب');
    }
    s.night.locked[p.id] = true;
    if (kind === 'ask') {
      const t = this.byId(target);
      p.notes.push({ round: s.round, id: target, mafia: t.role.team === 'mafia' });
    }
    this.maybeEndNight(now);
  }

  maybeEndNight(now) {
    const s = this.s;
    const waiting = this.alive.some((p) => this.nightKind(p) !== 'none' && !s.night.locked[p.id]);
    if (waiting) return;
    const end = Math.max(s.night.minEnd, now + 2000 + this.randInt(2500));
    s.endsAt = Math.min(s.endsAt, end);
  }

  resolveNight(now) {
    const s = this.s;
    const killPicks = []; const healPicks = []; const extra = [];
    for (const p of this.alive) {
      const t = s.night.picks[p.id];
      if (!t) continue;
      const kind = this.nightKind(p);
      if (kind === 'kill') killPicks.push(t);
      if (kind === 'heal') { healPicks.push(t); if (t === p.id) p.selfHealUsed = true; }
      if (kind === 'custom' && p.role.announce) extra.push({ card: p.role.name, id: t });
    }
    const { killed, saved } = resolveNight({ killPicks, healPicks }, this.randInt);
    if (killed) this.byId(killed).alive = false;
    s.morning = { killed, saved, extra };
    s.night = null;
    this.setPhase('morning', now, this.dur.morning[s.theme]);
  }

  vote(p, target, now) {
    const s = this.s;
    if (s.phase !== 'vote') return;
    if (!p.role || !p.alive) fail('المتفرج ما يصوّت');
    const t = target === 'none' ? null : this.byId(target);
    if (target !== 'none' && (!t || !t.role || !t.alive)) fail('اختيار مو مسموح');
    if (target === p.id) fail('ما تقدر تصوّت على نفسك');
    s.votes[p.id] = target;
    this.maybeEndVote(now);
  }

  maybeEndVote(now) {
    const s = this.s;
    if (this.alive.every((p) => s.votes[p.id])) s.endsAt = Math.min(s.endsAt, now + this.dur.voteGrace);
  }

  resolveVote(now) {
    const s = this.s;
    const res = tallyVotes(s.votes);
    if (res.out) {
      const p = this.byId(res.out);
      p.alive = false;
      p.revealed = true;
    }
    s.result = res;
    s.votes = null;
    this.setPhase('result', now, res.out ? this.dur.result : this.dur.resultNone);
  }

  finish(winner, now) {
    this.s.winner = winner;
    this.s.night = this.s.votes = null;
    this.setPhase('end', now);
  }

  advance(now) {
    const s = this.s;
    switch (s.phase) {
      case 'countdown': this.setPhase('reveal', now); break;
      case 'night': this.resolveNight(now); break;
      case 'morning': {
        const w = checkWin(this.seated);
        if (w) this.finish(w, now);
        else this.setPhase('discussion', now, s.settings.discussion * 1000);
        break;
      }
      case 'discussion':
        s.votes = {};
        this.setPhase('vote', now, s.settings.vote * 1000);
        break;
      case 'vote': this.resolveVote(now); break;
      case 'result': {
        const w = checkWin(this.seated);
        if (w) this.finish(w, now);
        else this.beginNight(now);
        break;
      }
      default:
    }
  }

  /** ينادى من المنبه. يرجع true إذا تغيّر شي. */
  tick(now) {
    let changed = this.migrateHost(now);
    if (runBots(this, now)) changed = true;
    if (this.s.endsAt && now >= this.s.endsAt) { this.advance(now); changed = true; }
    return changed;
  }

  expired(now) { return now >= this.s.touchedAt + ROOM_TTL; }

  nextWake(now) {
    const s = this.s;
    const t = [s.touchedAt + ROOM_TTL];
    if (s.endsAt) t.push(s.endsAt);
    if (s.hostOfflineAt && s.players.some((p) => p.online && !p.bot && p.id !== s.hostId)) t.push(s.hostOfflineAt + HOST_GRACE);
    for (const p of s.players) if (p.act) t.push(p.act);
    return Math.max(now + 20, Math.min(...t));
  }

  // ---------- اللي يشوفه كل لاعب ----------
  /** أهم دالة للأمان: ترجع بس اللي يحق لهاللاعب يشوفه. */
  viewFor(pid, now) {
    const s = this.s;
    const me = this.byId(pid);
    if (!me) return null;
    const ended = s.phase === 'end';
    const dealt = s.phase !== 'lobby' && s.phase !== 'countdown';
    const ghost = dealt && !!me.role && !me.alive;
    const isBad = dealt && me.role?.team === 'mafia';
    const pub = (r) => r && {
      key: r.key, name: r.name, desc: r.desc, team: r.team, custom: !!r.custom, night: !!r.night,
    };

    const players = s.players.map((p) => {
      const o = {
        id: p.id, name: p.name, online: p.online, host: p.id === s.hostId,
        alive: p.alive, waiting: !p.role && s.phase !== 'lobby', left: p.left,
      };
      if (p.bot) o.bot = true;
      if (s.phase === 'reveal') o.ready = p.ready;
      const mate = isBad && p.role?.team === 'mafia';
      if (dealt && p.role && (p.id === pid || ended || ghost || mate || p.revealed)) o.role = pub(p.role);
      if (mate && p.id !== pid) o.mate = true;
      return o;
    });

    const v = {
      t: 'state', now, code: s.code, theme: s.theme, settings: s.settings, cards: s.cards,
      phase: s.phase, round: s.round, game: s.game, startedAt: s.startedAt, endsAt: s.endsAt,
      players,
      you: {
        id: me.id, name: me.name, host: me.id === s.hostId, alive: me.alive,
        ghost, waiting: !me.role && s.phase !== 'lobby', ready: me.ready,
        role: dealt ? pub(me.role) : null, notes: me.notes,
      },
    };

    if (s.phase === 'night' && me.role && me.alive) {
      const kind = this.nightKind(me);
      v.night = {
        kind, targets: this.nightTargets(me),
        pick: s.night.picks[pid] || null, locked: !!s.night.locked[pid],
      };
      if (kind === 'heal') v.night.selfUsed = me.selfHealUsed;
      if (kind === 'kill') {
        v.night.mates = this.killers().filter((k) => k.id !== pid)
          .map((k) => ({ id: k.id, pick: s.night.picks[k.id] || null, locked: !!s.night.locked[k.id] }));
      }
    }
    if (s.phase === 'morning') v.morning = s.morning;
    if (s.phase === 'vote') {
      v.vote = {
        mine: s.votes[pid] || null,
        done: Object.keys(s.votes).length, total: this.alive.length,
      };
    }
    if (s.phase === 'result') v.result = s.result;
    if (ended) v.winner = s.winner;
    return v;
  }
}
