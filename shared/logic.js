// منطق اللعبة الصافي: بدون شبكة وبدون وقت، كل شي قابل للاختبار.

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 40;
export const THEMES = ['camp', 'case', 'simple'];

export const BASE_ROLES = {
  mafia: {
    key: 'mafia', name: 'مافيا', team: 'mafia', night: true,
    desc: 'كل ليلة تتفق مع ربعك على واحد تطلعونه من اللعبة. وبالنهار سوّ نفسك بريء.',
  },
  doctor: {
    key: 'doctor', name: 'دكتور', team: 'town', night: true,
    desc: 'كل ليلة تحمي واحد من القتل. وتقدر تحمي نفسك مرة وحدة بس.',
  },
  detective: {
    key: 'detective', name: 'محقق', team: 'town', night: true,
    desc: 'كل ليلة تسأل عن واحد، وتعرف إذا هو مافيا أو لا.',
  },
  citizen: {
    key: 'citizen', name: 'مواطن', team: 'town', night: false,
    desc: 'ما عندك دور بالليل. بالنهار ناقش، وراقب، وصوّت صح.',
  },
};

/** عدد المافيا حسب عدد اللاعبين. */
export function mafiaCount(n) {
  if (n < MIN_PLAYERS) return 0;
  if (n <= 6) return 1;
  if (n <= 9) return 2;
  if (n <= 13) return 3;
  return Math.floor(n / 4);
}

export const doctorCount = (n) => (n >= 12 ? 2 : 1);
export const detectiveCount = (n) => (n >= 12 ? 2 : 1);

/** عدد عشوائي صحيح من 0 إلى n-1 بدون انحياز. */
export function cryptoInt(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
}

export function shuffle(list, randInt = cryptoInt) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function customToRole(card) {
  return {
    key: 'custom', customId: card.id, name: card.name, desc: card.desc,
    team: card.team, night: card.night, announce: card.announce, custom: true,
  };
}

/**
 * يجهز مجموعة الكروت لعدد اللاعبين. الكروت المضافة تاخذ مكان مافيا عادي أو مواطن،
 * عشان يبقى عدد فريق المافيا مضبوط دايماً.
 */
export function buildDeck(n, customCards = [], randInt = cryptoInt) {
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error('عدد اللاعبين لازم يكون من 5 إلى 40');
  const bad = mafiaCount(n);
  const docs = doctorCount(n);
  const dets = detectiveCount(n);
  const plain = n - bad - docs - dets;

  const custom = shuffle(customCards, randInt);
  const customBad = custom.filter((c) => c.team === 'mafia').slice(0, bad).map(customToRole);
  const customGood = custom.filter((c) => c.team !== 'mafia').slice(0, plain).map(customToRole);

  const copies = (role, count) => Array.from({ length: count }, () => ({ ...role }));
  return [
    ...copies(BASE_ROLES.mafia, bad - customBad.length), ...customBad,
    ...copies(BASE_ROLES.doctor, docs),
    ...copies(BASE_ROLES.detective, dets),
    ...copies(BASE_ROLES.citizen, plain - customGood.length), ...customGood,
  ];
}

/** يوزع الأدوار عشوائياً: يرجع خريطة { معرف اللاعب: الدور }. */
export function dealRoles(playerIds, customCards = [], randInt = cryptoInt) {
  const deck = shuffle(buildDeck(playerIds.length, customCards, randInt), randInt);
  return Object.fromEntries(playerIds.map((id, i) => [id, deck[i]]));
}

/** players: [{alive, role:{team}}]  يرجع 'town' أو 'mafia' أو null. */
export function checkWin(players) {
  const alive = players.filter((p) => p.alive);
  const bad = alive.filter((p) => p.role.team === 'mafia').length;
  if (bad === 0) return 'town';
  if (bad >= alive.length - bad) return 'mafia';
  return null;
}

/** votes: { voterId: targetId | 'none' } */
export function tallyVotes(votes) {
  const map = new Map();
  for (const [voter, target] of Object.entries(votes)) {
    if (!map.has(target)) map.set(target, []);
    map.get(target).push(voter);
  }
  const rows = [...map].map(([id, voters]) => ({ id, count: voters.length, voters }))
    .sort((a, b) => b.count - a.count);
  if (!rows.length) return { out: null, reason: 'none', rows };
  if (rows.length > 1 && rows[0].count === rows[1].count) return { out: null, reason: 'tie', rows };
  if (rows[0].id === 'none') return { out: null, reason: 'none', rows };
  return { out: rows[0].id, reason: null, rows };
}

/** اختيار المافيا: الأكثر، ولو تعادلوا عشوائي بين المتعادلين. */
export function mafiaTarget(picks, randInt = cryptoInt) {
  const counts = {};
  for (const t of picks) if (t) counts[t] = (counts[t] || 0) + 1;
  const ids = Object.keys(counts);
  if (!ids.length) return null;
  const top = Math.max(...Object.values(counts));
  const best = ids.filter((id) => counts[id] === top);
  return best.length === 1 ? best[0] : best[randInt(best.length)];
}

export function resolveNight({ killPicks, healPicks }, randInt = cryptoInt) {
  const target = mafiaTarget(killPicks, randInt);
  if (!target) return { killed: null, saved: false };
  if (healPicks.includes(target)) return { killed: null, saved: true };
  return { killed: target, saved: false };
}

const clean = (v, max) => String(v ?? '')
  .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max).trim();

export const cleanName = (v) => clean(v, 16);

export function cleanCard(raw, id) {
  if (!raw || typeof raw !== 'object') return null;
  const name = clean(raw.name, 18);
  const desc = clean(raw.desc, 120);
  if (!name || !desc) return null;
  return {
    id, name, desc,
    night: !!raw.night,
    announce: raw.announce !== false,
    team: raw.team === 'mafia' ? 'mafia' : 'town',
  };
}
