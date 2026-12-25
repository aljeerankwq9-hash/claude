import { describe, expect, it } from 'vitest';
import {
  buildDeck, checkWin, cleanCard, cleanName, dealRoles, detectiveCount, doctorCount,
  mafiaCount, mafiaTarget, resolveNight, tallyVotes,
} from '../shared/logic.js';

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const count = (deck, f) => deck.filter(f).length;
const card = (o) => ({ id: 'x', name: 'ساحر', desc: 'يسوي سحر', night: true, team: 'town', announce: true, ...o });

describe('عدد المافيا', () => {
  it('يطابق الجدول المطلوب', () => {
    const want = { 5: 1, 6: 1, 7: 2, 8: 2, 9: 2, 10: 3, 11: 3, 12: 3, 13: 3, 16: 4, 20: 5, 24: 6, 32: 8, 40: 10 };
    for (const [n, m] of Object.entries(want)) expect(mafiaCount(+n), `n=${n}`).toBe(m);
  });
  it('ما ينقص مع زيادة اللاعبين ويبقى أقل من النص', () => {
    for (let n = 5; n <= 40; n++) {
      expect(mafiaCount(n)).toBeGreaterThanOrEqual(mafiaCount(Math.max(5, n - 1)));
      expect(mafiaCount(n)).toBeLessThan(n / 2);
    }
  });
});

describe('توزيع الأدوار', () => {
  it('لكل عدد من 5 إلى 40 المجموع صحيح', () => {
    for (let n = 5; n <= 40; n++) {
      const deck = buildDeck(n);
      expect(deck).toHaveLength(n);
      expect(count(deck, (r) => r.key === 'mafia')).toBe(mafiaCount(n));
      expect(count(deck, (r) => r.key === 'doctor')).toBe(n >= 12 ? 2 : 1);
      expect(count(deck, (r) => r.key === 'detective')).toBe(n >= 12 ? 2 : 1);
    }
  });
  it('دكتور ومحقق ثاني من 12 لاعب', () => {
    expect([doctorCount(11), doctorCount(12)]).toEqual([1, 2]);
    expect([detectiveCount(11), detectiveCount(12)]).toEqual([1, 2]);
  });
  it('يرفض أقل من 5 وأكثر من 40', () => {
    expect(() => buildDeck(4)).toThrow();
    expect(() => buildDeck(41)).toThrow();
  });
  it('كل لاعب له دور واحد، والتوزيع عشوائي', () => {
    const who = new Set();
    for (let i = 0; i < 200; i++) {
      const roles = dealRoles(ids(6));
      expect(Object.keys(roles)).toHaveLength(6);
      who.add(Object.keys(roles).find((id) => roles[id].key === 'mafia'));
    }
    expect(who.size).toBe(6);
  });
});

describe('الكروت المضافة', () => {
  it('كرت الأهالي ياخذ مكان مواطن', () => {
    const deck = buildDeck(6, [card()]);
    expect(count(deck, (r) => r.custom)).toBe(1);
    expect(count(deck, (r) => r.key === 'citizen')).toBe(2);
    expect(count(deck, (r) => r.team === 'mafia')).toBe(1);
  });
  it('كرت المافيا ما يزيد عدد فريق المافيا', () => {
    for (let n = 5; n <= 40; n++) {
      const deck = buildDeck(n, [card({ team: 'mafia' })]);
      expect(count(deck, (r) => r.team === 'mafia')).toBe(mafiaCount(n));
      expect(count(deck, (r) => r.custom)).toBe(1);
    }
  });
  it('لو الكروت أكثر من الأماكن ما يخرب العدد', () => {
    const many = Array.from({ length: 12 }, (_, i) => card({ id: `c${i}`, team: i % 2 ? 'mafia' : 'town' }));
    const deck = buildDeck(5, many);
    expect(deck).toHaveLength(5);
    expect(count(deck, (r) => r.key === 'doctor')).toBe(1);
    expect(count(deck, (r) => r.key === 'detective')).toBe(1);
  });
  it('ينظف المدخلات ويرفض الناقص', () => {
    expect(cleanCard({ name: ' ', desc: 'x' }, 'a')).toBeNull();
    expect(cleanCard({ name: 'عمدة', desc: '' }, 'a')).toBeNull();
    const c = cleanCard({ name: 'ع'.repeat(99), desc: 'وصف', night: 1, team: 'zzz' }, 'a');
    expect(c).toMatchObject({ id: 'a', night: true, team: 'town', announce: true });
    expect(c.name).toHaveLength(18);
    expect(cleanName('  أبو\u202e   فهد\n')).toBe('أبو فهد');
  });
});

describe('حساب الفوز', () => {
  const mk = (bad, good) => [
    ...Array(bad).fill({ alive: true, role: { team: 'mafia' } }),
    ...Array(good).fill({ alive: true, role: { team: 'town' } }),
    { alive: false, role: { team: 'mafia' } }, { alive: false, role: { team: 'town' } },
  ];
  it('الأهالي يفوزون لما المافيا كلهم يطلعون', () => expect(checkWin(mk(0, 3))).toBe('town'));
  it('المافيا يفوزون لما يتساوون أو يزيدون', () => {
    expect(checkWin(mk(2, 2))).toBe('mafia');
    expect(checkWin(mk(1, 1))).toBe('mafia');
    expect(checkWin(mk(2, 1))).toBe('mafia');
  });
  it('اللعبة تكمل غير كذا', () => expect(checkWin(mk(1, 2))).toBeNull());
});

describe('التصويت', () => {
  it('الأكثر أصوات يطلع', () => {
    const r = tallyVotes({ a: 'x', b: 'x', c: 'y', d: 'none' });
    expect(r.out).toBe('x');
    expect(r.rows[0]).toEqual({ id: 'x', count: 2, voters: ['a', 'b'] });
  });
  it('التعادل = محد يطلع', () => expect(tallyVotes({ a: 'x', b: 'y' })).toMatchObject({ out: null, reason: 'tie' }));
  it('التعادل مع «محد يطلع» = محد يطلع', () => expect(tallyVotes({ a: 'x', b: 'none' }).out).toBeNull());
  it('أغلبية «محد يطلع»', () => expect(tallyVotes({ a: 'none', b: 'none', c: 'x' })).toMatchObject({ out: null, reason: 'none' }));
  it('محد صوّت', () => expect(tallyVotes({})).toMatchObject({ out: null, reason: 'none' }));
});

describe('الليل', () => {
  it('الدكتور ينقذ الهدف', () => {
    expect(resolveNight({ killPicks: ['x', 'x'], healPicks: ['x'] })).toEqual({ killed: null, saved: true });
    expect(resolveNight({ killPicks: ['x'], healPicks: ['y'] })).toEqual({ killed: 'x', saved: false });
    expect(resolveNight({ killPicks: [], healPicks: ['y'] })).toEqual({ killed: null, saved: false });
  });
  it('تعادل المافيا ينحسم بين المتعادلين بس', () => {
    expect(mafiaTarget(['x', 'y', 'y'])).toBe('y');
    for (let i = 0; i < 30; i++) expect(['x', 'y']).toContain(mafiaTarget(['x', 'y']));
  });
});
