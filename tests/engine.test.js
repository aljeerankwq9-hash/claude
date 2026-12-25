import { beforeEach, describe, expect, it } from 'vitest';
import { DURATIONS, Engine, HOST_GRACE } from '../shared/engine.js';

let now;
const make = (n, opts = {}) => {
  now = 1_000_000;
  const e = new Engine(Engine.create({ code: '1234', now, ...opts }));
  for (let i = 0; i < n; i++) e.join(`لاعب ${i + 1}`, now);
  return e;
};
const host = (e) => e.s.hostId;
const step = (e) => { now = e.s.endsAt; e.tick(now); };
const by = (e, key) => e.alive.filter((p) => p.role.key === key);
const toNight = (e) => {
  e.handle(host(e), { t: 'start' }, now);
  step(e);
  for (const p of e.seated) e.handle(p.id, { t: 'ready' }, now);
};
/** يرتب الأدوار يدوياً عشان الاختبار يكون ثابت */
const rig = (e, roles) => {
  const deck = Object.fromEntries(e.seated.map((p) => [p.role.key, p.role]));
  const base = {
    mafia: { key: 'mafia', name: 'مافيا', team: 'mafia', night: true },
    doctor: { key: 'doctor', name: 'دكتور', team: 'town', night: true },
    detective: { key: 'detective', name: 'محقق', team: 'town', night: true },
    citizen: { key: 'citizen', name: 'مواطن', team: 'town', night: false },
  };
  e.s.players.forEach((p, i) => { p.role = typeof roles[i] === 'string' ? base[roles[i]] : roles[i]; });
  return deck && e.s.players;
};
const act = (e, p, id) => { e.handle(p.id, { t: 'pick', id }, now); e.handle(p.id, { t: 'confirm' }, now); };
const skipTo = (e, phase) => { let i = 0; while (e.s.phase !== phase && i++ < 10) step(e); expect(e.s.phase).toBe(phase); };

describe('الانتظار', () => {
  it('أول لاعب هو المضيف، والأسماء ما تتكرر', () => {
    const e = make(2);
    expect(e.s.hostId).toBe(e.s.players[0].id);
    expect(() => e.join('لاعب 1', now)).toThrow('في لاعب بهالاسم');
  });
  it('ما تبدأ بأقل من 5، وغير المضيف ما يقدر يبدأ', () => {
    const e = make(4);
    expect(() => e.handle(host(e), { t: 'start' }, now)).toThrow();
    e.join('خامس', now);
    expect(() => e.handle(e.s.players[1].id, { t: 'start' }, now)).toThrow('للمضيف');
    e.handle(host(e), { t: 'start' }, now);
    expect(e.s.phase).toBe('countdown');
  });
  it('الحد 40 لاعب', () => {
    const e = make(40);
    expect(() => e.join('زايد', now)).toThrow('40');
  });
  it('الثيم والمؤقتات تتغير من المضيف وتنضبط ضمن الحدود', () => {
    const e = make(5);
    e.handle(host(e), { t: 'theme', v: 'case' }, now);
    e.handle(host(e), { t: 'settings', v: { discussion: 99999, vote: 1 } }, now);
    expect(e.s.theme).toBe('case');
    expect(e.s.settings).toEqual({ night: 45, discussion: 600, vote: 15 });
    expect(() => e.handle(host(e), { t: 'theme', v: 'zz' }, now)).toThrow();
  });
});

describe('السرية: المتصفح ما يوصله إلا اللي يحق له', () => {
  it('أثناء العد التنازلي محد يعرف أي دور', () => {
    const e = make(8);
    e.handle(host(e), { t: 'start' }, now);
    for (const p of e.s.players) expect(JSON.stringify(e.viewFor(p.id, now))).not.toMatch(/"role":\{/);
  });
  it('كل لاعب يشوف دوره بس، والمافيا يشوفون بعض', () => {
    const e = make(8);
    toNight(e);
    const bad = by(e, 'mafia');
    for (const p of e.s.players) {
      const v = e.viewFor(p.id, now);
      const seen = v.players.filter((x) => x.role).map((x) => x.id).sort();
      const want = p.role.team === 'mafia' ? bad.map((x) => x.id).sort() : [p.id];
      expect(seen).toEqual(want);
      expect(JSON.stringify(v)).not.toContain(p.token);
      for (const o of e.s.players) expect(JSON.stringify(v)).not.toContain(o.token);
    }
  });
  it('المضيف ما له أي معلومة زيادة', () => {
    const e = make(6);
    toNight(e);
    rig(e, ['citizen', 'mafia', 'doctor', 'detective', 'citizen', 'citizen']);
    const v = e.viewFor(host(e), now);
    expect(v.players.filter((x) => x.role)).toHaveLength(1);
    expect(v.night).toEqual({ kind: 'none', targets: e.alive.slice(1).map((p) => p.id), pick: null, locked: false });
  });
  it('الميت يشوف كل الأدوار بس ما يصوّت، والمنتظر ما يشوف شي', () => {
    const e = make(6);
    toNight(e);
    rig(e, ['citizen', 'mafia', 'doctor', 'detective', 'citizen', 'citizen']);
    const late = e.join('متأخر', now);
    act(e, e.s.players[1], e.s.players[4].id);
    skipTo(e, 'vote');
    const dead = e.s.players[4];
    expect(dead.alive).toBe(false);
    expect(e.viewFor(dead.id, now).players.filter((x) => x.role)).toHaveLength(6);
    expect(() => e.handle(dead.id, { t: 'vote', id: 'none' }, now)).toThrow('المتفرج');
    expect(e.viewFor(late.id, now).players.filter((x) => x.role)).toHaveLength(0);
    expect(() => e.handle(late.id, { t: 'vote', id: 'none' }, now)).toThrow();
  });
});

describe('الليل', () => {
  let e; let P;
  beforeEach(() => {
    e = make(8);
    toNight(e);
    P = rig(e, ['mafia', 'mafia', 'doctor', 'detective', 'citizen', 'citizen', 'citizen', 'citizen']);
  });
  it('المافيا لازم يتفقون عشان يأكدون', () => {
    e.handle(P[0].id, { t: 'pick', id: P[4].id }, now);
    e.handle(P[1].id, { t: 'pick', id: P[5].id }, now);
    expect(() => e.handle(P[0].id, { t: 'confirm' }, now)).toThrow('تتفقون');
    e.handle(P[1].id, { t: 'pick', id: P[4].id }, now);
    e.handle(P[0].id, { t: 'confirm' }, now);
    expect(e.viewFor(P[1].id, now).night.mates[0]).toEqual({ id: P[0].id, pick: P[4].id, locked: true });
    e.handle(P[1].id, { t: 'pick', id: P[5].id }, now); // غيّر رايه: ينفك التأكيد
    expect(e.s.night.locked[P[0].id]).toBeUndefined();
  });
  it('المافيا ما تقتل مافيا', () => {
    expect(() => e.handle(P[0].id, { t: 'pick', id: P[1].id }, now)).toThrow('مو مسموح');
  });
  it('الدكتور ينقذ، وينعلن بدون اسم', () => {
    act(e, P[2], P[4].id);
    e.handle(P[0].id, { t: 'pick', id: P[4].id }, now);
    skipTo(e, 'morning');
    expect(e.s.morning).toEqual({ killed: null, saved: true, extra: [] });
    expect(P[4].alive).toBe(true);
  });
  it('الدكتور يحمي نفسه مرة وحدة بس', () => {
    act(e, P[2], P[2].id);
    e.handle(P[0].id, { t: 'pick', id: P[2].id }, now);
    skipTo(e, 'morning');
    expect(P[2].alive).toBe(true);
    skipTo(e, 'night');
    expect(e.viewFor(P[2].id, now).night.targets).not.toContain(P[2].id);
    expect(() => e.handle(P[2].id, { t: 'pick', id: P[2].id }, now)).toThrow('مرة ثانية');
    act(e, P[2], P[4].id);
  });
  it('المحقق يعرف الجواب مرة وحدة بالليلة', () => {
    act(e, P[3], P[0].id);
    expect(e.viewFor(P[3].id, now).you.notes).toEqual([{ round: 1, id: P[0].id, mafia: true }]);
    act(e, P[3], P[1].id);
    expect(P[3].notes).toHaveLength(1);
    expect(e.viewFor(P[4].id, now).you.notes).toEqual([]);
  });
  it('الليل ينتهي بدري لما الكل يخلص، بس مو قبل الحد الأدنى', () => {
    const end = e.s.endsAt; const start = e.s.startedAt;
    act(e, P[2], P[4].id); act(e, P[3], P[0].id);
    e.handle(P[0].id, { t: 'pick', id: P[5].id }, now);
    e.handle(P[1].id, { t: 'pick', id: P[5].id }, now);
    e.handle(P[0].id, { t: 'confirm' }, now);
    expect(e.s.endsAt).toBe(end);
    e.handle(P[1].id, { t: 'confirm' }, now);
    expect(e.s.endsAt).toBeLessThan(end);
    expect(e.s.endsAt).toBeGreaterThanOrEqual(start + DURATIONS.nightMin.camp);
  });
  it('المواطن له شاشة نفس الشكل وما تأثر على شي', () => {
    const v = e.viewFor(P[4].id, now);
    expect(v.night.targets).toHaveLength(7);
    act(e, P[4], P[0].id);
    skipTo(e, 'morning');
    expect(e.s.morning).toEqual({ killed: null, saved: false, extra: [] });
  });
});

describe('الكروت المضافة داخل اللعبة', () => {
  const card = { name: 'الساحر', desc: 'يسكّت لاعب يوم كامل', night: true, team: 'town' };
  it('المضيف يضيف ويعدّل ويحذف، وغيره لا', () => {
    const e = make(6);
    expect(() => e.handle(e.s.players[1].id, { t: 'card_save', card }, now)).toThrow();
    e.handle(host(e), { t: 'card_save', card }, now);
    const { id } = e.s.cards[0];
    e.handle(host(e), { t: 'card_save', card: { ...card, id, name: 'ساحر الفريج' } }, now);
    expect(e.s.cards).toHaveLength(1);
    expect(e.s.cards[0].name).toBe('ساحر الفريج');
    e.handle(host(e), { t: 'card_del', id }, now);
    expect(e.s.cards).toHaveLength(0);
  });
  it('كرت مضاف خلال اللعبة ينزل من الجولة الجاية', () => {
    const e = make(6);
    toNight(e);
    e.handle(host(e), { t: 'card_save', card }, now);
    expect(e.seated.some((p) => p.role.custom)).toBe(false);
    e.handle(host(e), { t: 'abort' }, now);
    toNight(e);
    expect(e.seated.filter((p) => p.role.custom)).toHaveLength(1);
  });
  it('اختيار الكرت ينعلن الصبح', () => {
    const e = make(6);
    e.handle(host(e), { t: 'card_save', card }, now);
    toNight(e);
    const wiz = e.seated.find((p) => p.role.custom);
    const target = e.alive.find((p) => p.id !== wiz.id);
    expect(e.nightKind(wiz)).toBe('custom');
    act(e, wiz, target.id);
    skipTo(e, 'morning');
    expect(e.s.morning.extra).toEqual([{ card: 'الساحر', id: target.id }]);
  });
  it('لو كرت المافيا المضاف هو المافيا الوحيد، يقدر يقتل', () => {
    const e = make(5);
    e.handle(host(e), { t: 'card_save', card: { ...card, name: 'الزعيم', team: 'mafia' } }, now);
    toNight(e);
    const boss = e.seated.find((p) => p.role.team === 'mafia');
    expect(boss.role.name).toBe('الزعيم');
    expect(e.nightKind(boss)).toBe('kill');
  });
});

describe('التصويت والنهاية', () => {
  const setup = () => {
    const e = make(6);
    toNight(e);
    const P = rig(e, ['mafia', 'doctor', 'detective', 'citizen', 'citizen', 'citizen']);
    skipTo(e, 'vote');
    return { e, P };
  };
  it('العداد يمشي وينتهي بدري لما الكل يصوّت، والمافيا تطلع = فوز الأهالي', () => {
    const { e, P } = setup();
    for (let i = 1; i < 5; i++) e.handle(P[i].id, { t: 'vote', id: P[0].id }, now);
    expect(e.viewFor(P[5].id, now).vote).toEqual({ mine: null, done: 4, total: 6 });
    e.handle(P[5].id, { t: 'vote', id: 'none' }, now);
    e.handle(P[0].id, { t: 'vote', id: P[5].id }, now);
    expect(e.s.endsAt).toBe(now + DURATIONS.voteGrace);
    step(e);
    expect(e.s.result.out).toBe(P[0].id);
    expect(e.viewFor(P[3].id, now).players[0].role.key).toBe('mafia');
    step(e);
    expect(e.s).toMatchObject({ phase: 'end', winner: 'town' });
    expect(e.viewFor(P[3].id, now).players.every((p) => p.role)).toBe(true);
  });
  it('التعادل ما يطلّع أحد وتكمل اللعبة', () => {
    const { e, P } = setup();
    e.handle(P[1].id, { t: 'vote', id: P[0].id }, now);
    e.handle(P[0].id, { t: 'vote', id: P[1].id }, now);
    step(e);
    expect(e.s.result).toMatchObject({ out: null, reason: 'tie' });
    step(e);
    expect(e.s).toMatchObject({ phase: 'night', round: 2 });
  });
  it('ما يصوّت على نفسه ولا على ميت', () => {
    const { e, P } = setup();
    P[5].alive = false;
    expect(() => e.handle(P[1].id, { t: 'vote', id: P[1].id }, now)).toThrow();
    expect(() => e.handle(P[1].id, { t: 'vote', id: P[5].id }, now)).toThrow();
  });
  it('المافيا يفوزون لما يتساوون، ولعبة جديدة بنفس اللاعبين', () => {
    const { e, P } = setup();
    P[4].alive = P[5].alive = P[3].alive = false;
    step(e); step(e); // محد صوّت → ليل
    e.handle(P[0].id, { t: 'pick', id: P[1].id }, now);
    skipTo(e, 'morning');
    step(e);
    expect(e.s).toMatchObject({ phase: 'end', winner: 'mafia' });
    e.handle(host(e), { t: 'again' }, now);
    expect(e.s.phase).toBe('lobby');
    expect(e.s.players).toHaveLength(6);
    expect(e.s.players.every((p) => !p.role)).toBe(true);
  });
});

describe('الانقطاع', () => {
  it('يرجع لنفس مكانه ودوره بالرمز', () => {
    const e = make(6);
    toNight(e);
    const p = e.s.players[2]; const role = p.role;
    e.setOnline(p.id, false, now);
    const again = new Engine(JSON.parse(JSON.stringify(e.s))).byToken(p.token);
    expect(again.role).toEqual(role);
  });
  it('كشف الأدوار ينتظر الكل، والمضيف يقدر يكمل بدون المنقطعين بس', () => {
    const e = make(5);
    e.handle(host(e), { t: 'start' }, now); step(e);
    const [a, b, c, d, f] = e.s.players;
    for (const p of [a, b, c]) e.handle(p.id, { t: 'ready' }, now);
    e.setOnline(f.id, false, now);
    e.handle(host(e), { t: 'skip_offline' }, now);
    expect(e.s.phase).toBe('reveal');
    e.handle(d.id, { t: 'ready' }, now);
    expect(e.s.phase).toBe('night');
  });
  it('لو المضيف انقطع ينتقل الدور، ولو رجع ياخذه', () => {
    const e = make(5);
    const owner = host(e);
    e.setOnline(owner, false, now);
    expect(e.nextWake(now)).toBe(now + HOST_GRACE);
    now += HOST_GRACE; e.tick(now);
    expect(host(e)).toBe(e.s.players[1].id);
    e.setOnline(owner, true, now);
    expect(host(e)).toBe(owner);
  });
  it('اللي يطلع نهائياً وسط اللعبة ينحسب طالع ويتحسب الفوز', () => {
    const e = make(5);
    toNight(e);
    rig(e, ['citizen', 'mafia', 'doctor', 'detective', 'citizen']);
    e.handle(e.s.players[1].id, { t: 'leave' }, now);
    expect(e.s).toMatchObject({ phase: 'end', winner: 'town' });
  });
});

describe('محاكاة', () => {
  it('300 لعبة كاملة بأعداد مختلفة تخلص دايماً بفايز صحيح', () => {
    for (let g = 0; g < 300; g++) {
      const n = 5 + (g % 36);
      const e = make(n);
      if (g % 3 === 0) {
        e.handle(host(e), { t: 'card_save', card: { name: 'خال', desc: 'x', night: g % 2 === 0, team: 'mafia' } }, now);
        e.handle(host(e), { t: 'card_save', card: { name: 'عم', desc: 'y', night: true, team: 'town' } }, now);
      }
      toNight(e);
      let guard = 0;
      while (e.s.phase !== 'end' && guard++ < 1000) {
        if (e.s.phase === 'night') {
          for (const p of e.alive) {
            const t = e.nightTargets(p);
            if (t.length) e.handle(p.id, { t: 'pick', id: t[Math.floor(Math.random() * t.length)] }, now);
          }
        }
        if (e.s.phase === 'vote') {
          const t = e.alive[Math.floor(Math.random() * e.alive.length)].id;
          for (const p of e.alive) e.handle(p.id, { t: 'vote', id: p.id === t ? 'none' : t }, now);
        }
        step(e);
      }
      expect(e.s.phase).toBe('end');
      const bad = e.alive.filter((p) => p.role.team === 'mafia').length;
      expect(e.s.winner).toBe(bad ? 'mafia' : 'town');
    }
  });
});
