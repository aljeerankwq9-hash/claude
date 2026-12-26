import { describe, expect, it } from 'vitest';
import { Engine } from '../shared/engine.js';
import { BASE_ROLES, checkWin } from '../shared/logic.js';

let now;
const make = (humans, bots, opts = {}) => {
  now = 1_000_000;
  const e = new Engine(Engine.create({ code: '1234', now, theme: 'simple', ...opts }));
  for (let i = 0; i < humans; i++) e.join(`لاعب ${i + 1}`, now);
  if (bots) e.handle(e.s.hostId, { t: 'bots_add', n: bots }, now);
  return e;
};
/** يمشي الوقت للمنبه الجاي، نفس ما يسوي السيرفر */
const wake = (e) => { now = e.nextWake(now); e.tick(now); };
const until = (e, f, max = 3000) => { let i = 0; while (!f() && i++ < max) wake(e); expect(f()).toBeTruthy(); };
const role = (k) => ({ key: k, night: k !== 'citizen', ...BASE_ROLES[k] });
const rig = (e, keys) => e.s.players.forEach((p, i) => { p.role = role(keys[i]); });
const start = (e, keys) => {
  e.handle(e.s.hostId, { t: 'start' }, now);
  if (keys) rig(e, keys);
  until(e, () => e.s.phase === 'reveal');
  for (const p of e.s.players) if (!p.bot) e.handle(p.id, { t: 'ready' }, now);
  until(e, () => e.s.phase === 'night');
};

describe('اللاعبين التجريبيين', () => {
  it('المضيف بس يضيفهم ويشيلهم، وبالانتظار بس، وما يتعدون 40', () => {
    const e = make(2, 0);
    const [h, other] = e.s.players;
    expect(() => e.handle(other.id, { t: 'bots_add', n: 1 }, now)).toThrow('للمضيف');
    e.handle(h.id, { t: 'bots_add', n: 5 }, now);
    expect(e.s.players).toHaveLength(7);
    e.handle(h.id, { t: 'bots_add', n: 999 }, now);
    expect(e.s.players).toHaveLength(40);
    expect(new Set(e.s.players.map((p) => p.name)).size).toBe(40);
    expect(() => e.handle(h.id, { t: 'bots_add', n: 1 }, now)).toThrow('40');
    e.handle(h.id, { t: 'bots_clear' }, now);
    expect(e.s.players.map((p) => p.id)).toEqual([h.id, other.id]);
    e.handle(h.id, { t: 'bots_add', n: 4 }, now);
    e.handle(h.id, { t: 'start' }, now);
    expect(() => e.handle(h.id, { t: 'bots_add', n: 1 }, now)).toThrow();
  });

  it('اللاعب الحقيقي أولى بالمكان وبالاسم', () => {
    const e = make(1, 39);
    const taken = e.s.players[1].name;
    const p = e.join(taken, now);
    expect(e.s.players).toHaveLength(40);
    expect(e.s.players.filter((x) => x.name === taken)).toEqual([p]);
  });

  it('ما ياخذون دور المضيف أبداً، واللي يدخل بعد ما يطلع المضيف يصير هو', () => {
    const e = make(1, 5);
    e.setOnline(e.s.hostId, false, now);
    e.tick(now + 10 * 60_000);
    expect(e.byId(e.s.hostId).bot).toBeFalsy();
    e.handle(e.s.hostId, { t: 'leave' }, now);
    expect(e.s.hostId).toBe(null);
    const p = e.join('جديد', now);
    expect(e.s.hostId).toBe(p.id);
  });

  it('يبان إنه تجريبي، وما يتسرب دوره ولا رمزه', () => {
    const e = make(1, 5);
    start(e, ['citizen', 'mafia', 'doctor', 'detective', 'citizen', 'citizen']);
    const v = e.viewFor(e.s.hostId, now);
    expect(v.players.filter((p) => p.bot)).toHaveLength(5);
    expect(v.players.filter((p) => p.role).map((p) => p.id)).toEqual([e.s.hostId]);
    expect(JSON.stringify(v)).not.toContain('"act"');
  });

  it('مافيا حقيقي: البوت ينطره، ويوافقه أول ما يختار ولو غيّر رايه', () => {
    const e = make(1, 7);
    start(e, ['mafia', 'mafia', 'doctor', 'detective', 'citizen', 'citizen', 'citizen', 'citizen']);
    const [me, mate, , , a, b] = e.s.players;
    now += 12_000; e.tick(now);
    expect(e.s.night.picks[mate.id]).toBeUndefined();
    e.handle(me.id, { t: 'pick', id: a.id }, now);
    e.handle(me.id, { t: 'pick', id: b.id }, now);
    expect(e.s.night.picks[mate.id]).toBe(b.id);
    e.handle(me.id, { t: 'confirm' }, now);
    expect(e.s.night.locked).toMatchObject({ [me.id]: true, [mate.id]: true });
  });

  it('لو المافيا الحقيقي ما اختار، البوت يختار قبل ما يخلص الليل', () => {
    const e = make(1, 7);
    start(e, ['mafia', 'mafia', 'citizen', 'detective', 'citizen', 'citizen', 'citizen', 'citizen']);
    until(e, () => e.s.phase === 'morning');
    expect(e.s.morning.killed).toBeTruthy();
  });

  it('لو طلع بوت وسط الليل أو التصويت، اللعبة ما تعلق', () => {
    const e = make(1, 9);
    start(e);
    const kick = () => { const b = e.alive.find((p) => p.bot); if (b) e.handle(e.s.hostId, { t: 'kick', id: b.id }, now); };
    kick();
    if (e.s.phase !== 'end') until(e, () => ['vote', 'end'].includes(e.s.phase));
    kick();
    until(e, () => ['result', 'end'].includes(e.s.phase));
  });

  it('300 لعبة: مضيف ما يسوي شي غير الاستعداد، والبوتات تكملها لين يفوز أحد', () => {
    let out = 0; let killed = 0;
    for (let g = 0; g < 300; g++) {
      const e = make(1 + (g % 2), 4 + (g % 30), g % 3 ? {} : {
        cards: [{ name: 'خال', desc: 'x', night: true, team: 'mafia' }, { name: 'عم', desc: 'y', night: true, team: 'town', announce: true }],
      });
      start(e);
      until(e, () => {
        if (e.s.phase === 'result' && e.s.result.out) out++;
        if (e.s.phase === 'morning' && e.s.morning.killed) killed++;
        return e.s.phase === 'end';
      });
      expect(checkWin(e.seated)).toBe(e.s.winner);
      e.handle(e.s.hostId, { t: 'again' }, now);
      expect(e.s.players.filter((p) => p.bot)).toHaveLength(4 + (g % 30));
    }
    expect(killed).toBeGreaterThan(300);
    expect(out).toBeGreaterThan(300);
  });
});
