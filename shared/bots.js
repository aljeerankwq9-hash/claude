// لاعبين تجريبيين يلعبون لحالهم بالسيرفر، عشان المضيف يجرّب اللعبة بروحه.
// يستعملون نفس أوامر اللاعب العادي، وما يعرفون إلا اللي يحق لدورهم.

const NAMES = [
  'جاسم', 'أم سالم', 'بو راشد', 'حمد', 'لولوة', 'ناصر', 'أم علي', 'مشعل', 'شيخة', 'بو يوسف',
  'سعود', 'هيا', 'طلال', 'أم ناصر', 'فواز', 'مريم', 'بو جاسم', 'عبدالله', 'دانة', 'مبارك',
  'أم حمد', 'صالح', 'غنيمة', 'بو علي', 'راشد', 'موضي', 'عيسى', 'أم مشعل', 'وليد', 'فاطمة',
  'بو ناصر', 'سالم', 'عائشة', 'ضاري', 'أم بدر', 'يعقوب', 'سبيكة', 'بو طلال', 'علي', 'أم وليد',
];

/** متى يتحرك البوت بعد بداية المرحلة: [أقل، أكثر] */
const DELAY = { reveal: [900, 3500], night: [3500, 11000], vote: [2500, 9000] };
/** آخر وقت ينطر فيه البوت ربعه اللاعبين الحقيقيين بالمافيا */
const LAST_CALL = 4000;

const oneOf = (list, randInt) => list[randInt(list.length)];

export function freeBotName(players) {
  const used = new Set(players.map((p) => p.name));
  return NAMES.find((n) => !used.has(n)) || `لاعب ${players.length + 1}`;
}

/** يحدد وقت حركة كل بوت أول ما تبدأ المرحلة */
export function scheduleBots(e, now) {
  const span = DELAY[e.s.phase];
  for (const p of e.s.players) {
    if (!p.bot) continue;
    p.act = null;
    if (!span || !p.role || !p.alive || (e.s.phase === 'night' && e.nightKind(p) === 'none')) continue;
    const at = now + span[0] + e.randInt(span[1] - span[0]);
    p.act = e.s.endsAt ? Math.min(at, Math.max(now, e.s.endsAt - 1000)) : at;
  }
}

/** البوت اللي راح هدفه (طلع من اللعبة) يختار من جديد */
export function retryBots(e, now) {
  const { night, votes, phase } = e.s;
  for (const p of e.alive) {
    if (!p.bot || p.act) continue;
    const idle = phase === 'night' ? e.nightKind(p) !== 'none' && !night.picks[p.id] : phase === 'vote' && !votes[p.id];
    if (idle) p.act = now + 1000;
  }
}

export function runBots(e, now) {
  let moved = false;
  for (const p of [...e.s.players]) {
    if (!p.bot || !p.act || p.act > now) continue;
    p.act = null;
    if (!p.role || !p.alive) continue;
    moved = true;
    if (e.s.phase === 'reveal') { p.ready = true; e.maybeEndReveal(now); }
    else if (e.s.phase === 'night') night(e, p, now);
    else if (e.s.phase === 'vote') e.vote(p, ballot(e, p), now);
  }
  return moved;
}

function night(e, p, now) {
  const targets = e.nightTargets(p);
  if (!targets.length || e.s.night.locked[p.id]) return;
  if (e.nightKind(p) !== 'kill') {
    e.pick(p, oneOf(targets, e.randInt), now);
    e.confirm(p, now);
    return;
  }
  // المافيا الحقيقيين هم اللي يقررون، والبوت يوافقهم (followKill). لو ما اختاروا يختار هو بآخر الوقت
  const late = e.s.endsAt - LAST_CALL;
  if (now < late && e.killers().some((k) => !k.bot && k.online)) { p.act = late; return; }
  const asked = e.killers().map((k) => e.s.night.picks[k.id]).find(Boolean);
  followKill(e, asked || oneOf(targets, e.randInt), now);
}

/** كل بوتات المافيا توافق على نفس اللاعب وتأكد */
export function followKill(e, target, now) {
  const bots = e.killers().filter((k) => k.bot);
  if (!bots.length) return;
  for (const b of bots) {
    e.s.night.picks[b.id] = target;
    e.s.night.locked[b.id] = true;
    b.act = null;
  }
  e.maybeEndNight(now);
}

/** المحقق يصوّت على اللي كشفه، والمافيا ما تصوّت على ربعها، والباقي غالباً يمشون مع الأكثرية */
function ballot(e, p) {
  const bad = p.role.team === 'mafia';
  const others = e.alive.filter((x) => x.id !== p.id && !(bad && x.role.team === 'mafia')).map((x) => x.id);
  if (!others.length) return 'none';
  const known = p.notes.find((n) => n.mafia && others.includes(n.id));
  if (known) return known.id;
  const cleared = new Set(p.notes.filter((n) => !n.mafia).map((n) => n.id));
  const suspects = others.filter((id) => !cleared.has(id));
  const counts = {};
  for (const v of Object.values(e.s.votes)) if (suspects.includes(v)) counts[v] = (counts[v] || 0) + 1;
  const lead = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  if (lead && e.randInt(100) < 70) return lead;
  return suspects.length && e.randInt(100) < 90 ? oneOf(suspects, e.randInt) : 'none';
}

