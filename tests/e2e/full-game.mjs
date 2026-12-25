// لعبة كاملة بـ 6 لاعبين وهميين على السيرفر الحقيقي (workerd): npm run e2e
// THEME=camp|case|simple  BROWSERS=كم لاعب بمتصفح حقيقي (الباقي WebSocket)  BASE=رابط الموقع
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import WebSocket from 'ws';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright-core')); }

const BASE = process.env.BASE || 'http://localhost:8788';
const THEME = process.env.THEME || 'simple';
const BROWSERS = Math.min(6, +(process.env.BROWSERS || 6));
const SHOTS = process.env.SHOTS || new URL('./shots/', import.meta.url).pathname;
const Q = process.env.Q || 'lite';
const HI = Q === 'high';
const NAMES = ['أبو فهد', 'سارة', 'خالد', 'نورة', 'بدر', 'منيرة'];
mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) errors.push(msg); };
async function until(f, what, ms = 60000) {
  const t = Date.now();
  while (Date.now() - t < ms) { const v = await f(); if (v) return v; await sleep(60); }
  throw new Error(`انتظرنا وما صار: ${what}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

/** كل لاعب: آخر حالة وصلته + كل الرسايل اللي شافها متصفحه */
class Player {
  constructor(name) { this.name = name; this.state = null; this.log = []; this.errs = []; }
  see(raw) {
    if (raw === 'pong') return;
    const m = JSON.parse(raw); this.log.push(m);
    if (m.t === 'state') this.state = m;
    if (m.t === 'err') this.errs.push(m.msg);
  }
  get role() { return this.state?.you.role; }
  get id() { return this.state?.you.id; }
}

class Bot extends Player {
  async open(code) {
    this.ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/api/room/${code}/ws`);
    this.ws.on('message', (d) => this.see(d.toString()));
    await new Promise((r, j) => { this.ws.on('open', r); this.ws.on('error', j); });
    this.do({ t: 'join', name: this.name });
  }
  do(m) { this.ws.send(JSON.stringify(m)); }
  async ready() { this.do({ t: 'ready' }); }
  async night(target) { this.do({ t: 'pick', id: target.id }); this.do({ t: 'confirm' }); }
  async vote(t) { this.do({ t: 'vote', id: t === 'none' ? t : t.id }); }
}

class Human extends Player {
  async start() {
    this.ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ar' });
    this.page = await this.ctx.newPage();
    this.page.setDefaultTimeout(20000);
    this.page.on('pageerror', (e) => { errors.push(`${this.name}: ${e.message}`); console.log('PAGE ERROR', e.stack); });
    this.page.on('websocket', (ws) => ws.on('framereceived', (f) => this.see(f.payload)));
  }
  btn(t) { return this.page.getByRole('button', { name: t, exact: true }); }
  person(t) { return this.page.locator('.person').filter({ hasText: t.name }); }
  async shot(n) { await this.page.screenshot({ path: `${SHOTS}${THEME}-${n}.png` }); }
  async host() {
    await this.page.goto(`${BASE}/?q=${Q}`);
    await this.page.evaluate((t) => localStorage.setItem('mj:theme', JSON.stringify(t)), THEME);
    await this.page.reload();
    await sleep(HI ? 4000 : 700);
    await this.shot('00-home');
    await this.btn('لعبة جديدة').click();
    await this.page.getByLabel('اسمك').fill(this.name);
    await this.btn('افتح اللعبة').click();
  }
  async open(code) {
    await this.page.goto(`${BASE}/?g=${code}&q=${Q}`);
    await this.page.getByLabel('اسمك').fill(this.name);
    await this.btn('ادخل').click();
  }
  async ready() {
    const b = this.page.locator('.dock .btn.main');
    await b.waitFor();
    await this.page.locator('.card-canvas.live').waitFor();
    if (await b.isDisabled()) { await sleep(1300); await this.btn('اقلب').click(); }
    await this.btn('عرفت كرتي').click();
  }
  async night(t) { await this.person(t).click(); await this.btn('أكّد').click(); }
  async vote(t) { if (t === 'none') await this.btn('محد يطلع').click(); else await this.person(t).click(); }
}

const P = NAMES.map((n, i) => (i < BROWSERS ? new Human(n) : new Bot(n)));
const humans = P.filter((p) => p instanceof Human);
const host = P[0];
const phase = (ph, round) => until(() => P.every((p) => p.state?.phase === ph && (!round || p.state.round === round)), `${ph} ${round || ''}`);
const t0 = Date.now();

try {
  await Promise.all(humans.map((p) => p.start()));
  await host.host();
  const { code } = await until(() => host.state, 'المضيف دخل');
  console.log(`لعبة ${code}، ثيم ${THEME}، ${BROWSERS} متصفح`);
  for (const p of P.slice(1)) await p.open(code);
  await until(() => host.state.players.length === 6, 'الكل دخل');
  check(host.state.players.map((p) => p.name).sort().join() === [...NAMES].sort().join(), 'كل الأسماء طلعت عند المضيف');

  const tb = (t) => host.page.locator('.themes button').nth(['camp', 'case', 'simple'].indexOf(t));
  const other = THEME === 'camp' ? 'case' : 'camp';
  await tb(other).click();
  await until(() => P.every((p) => p.state.theme === other), 'الثيم تغير عند الكل');
  await tb(THEME).click();
  await until(() => P.every((p) => p.state.theme === THEME), 'الثيم رجع');
  check(true, 'تغيير الثيم وصل للكل مباشرة');

  await host.btn('أضف كرت').click();
  await host.page.getByLabel('اسم الكرت').fill('العمدة');
  await host.page.getByLabel('وصف قدرته').fill('كل ليلة يختار لاعب، وما يقدر يتكلم بالنقاش اليوم الثاني.');
  await host.page.getByRole('radio', { name: 'يختار لاعب' }).click();
  await sleep(400);
  await host.shot('01-card-form');
  await host.btn('احفظ الكرت').click();
  await until(() => host.state.cards.length === 1, 'الكرت انحفظ');
  await sleep(500);
  check(await host.page.evaluate(() => JSON.parse(localStorage.getItem('mj:cards')).length === 1), 'الكرت المضاف انحفظ للعب الجاية');
  await host.shot('02-lobby');
  await host.page.evaluate(() => scrollTo(0, 9999)); await sleep(200);
  await host.shot('02-lobby-b');

  await host.btn('ابدأ').click();
  await phase('countdown');
  check(P.every((p) => p.state.players.every((x) => !x.role) && !p.role), 'العد التنازلي ما فيه أي دور');
  await phase('reveal');
  check(new Set(P.map((p) => p.state.startedAt)).size === 1, 'بدت عند الكل بنفس اللحظة');
  const roles = P.map((p) => p.role.key).sort().join();
  check(roles === 'citizen,citizen,custom,detective,doctor,mafia', `التوزيع صحيح (${roles})`);

  await sleep(HI ? 3200 : 1800);
  await host.shot('03-card-back');
  check(await host.page.locator('.dock .btn.main').isDisabled(), 'ما يقدر يأكد قبل ما يقلب كرته');
  await host.btn('اقلب').click(); await sleep(HI ? 2800 : 1700);
  await host.shot('04-card-front');
  await sleep(6500);
  await host.shot('05-card-auto-back');
  await Promise.all(P.map((p) => p.ready()));
  await phase('night', 1);

  const [maf, doc, det, may] = ['mafia', 'doctor', 'detective', 'custom'].map((k) => P.find((p) => p.role.key === k));
  const cits = P.filter((p) => p.role.key === 'citizen');
  const leak = P.filter((p) => p.log.some((m) => m.players?.some((x) => x.role && x.id !== p.id)));
  check(!leak.length, 'محد وصل متصفحه دور غيره');

  await sleep(500);
  await host.shot(`06-night-${host.role.key}`);
  const citH = cits.find((p) => p.page);
  if (citH && maf.page) {
    const shape = (p) => p.page.evaluate(() => [...document.querySelectorAll('main > *')].map((e) => e.className).join('|'));
    check(await shape(citH) === await shape(maf), 'شاشة المواطن نفس شكل شاشة المافيا');
  }
  const back = humans.at(-1); const before = `${back.id}${back.role.key}`; back.state = null;
  await back.page.reload();
  await until(() => back.state?.night, 'رجع بعد التحديث');
  check(before === `${back.id}${back.role.key}`, 'رجع لنفس مكانه ودوره بعد تحديث الصفحة');

  const [victim, wrong] = cits;
  await Promise.all([maf.night(victim), doc.night(det), det.night(maf), may.night(doc), victim.night(maf), wrong.night(maf)]);
  await until(() => det.state.you.notes.length, 'جواب المحقق');
  check(det.state.you.notes[0].mafia === true, 'المحقق عرف المافيا');
  await sleep(500);
  if (det.page) await det.shot('07-night-detective');
  if (maf.page) await maf.shot('07-night-mafia');
  await phase('morning', 1);
  check(host.state.morning.killed === victim.id, 'المافيا قتلت اللي اختارته');
  check(host.state.morning.extra[0]?.id === doc.id, 'اختيار الكرت المضاف انعلن');
  await sleep(1200); await host.shot('08-morning');
  await host.page.locator('.headline').waitFor(); await sleep(2200); await host.shot('09-killed');
  check(victim.state.players.filter((x) => x.role).length === 6, 'الميت يشوف كل الأدوار');
  await host.btn('كمّل').click();
  await phase('discussion', 1); await sleep(1200); await host.shot('10-discussion');
  await host.btn('ابدأ التصويت').click();
  await phase('vote', 1); await sleep(500);
  const alive = P.filter((p) => p !== victim);
  const voters = alive.filter((p) => p !== wrong);
  for (const p of voters.slice(0, 3)) await p.vote(wrong);
  await until(() => host.state.vote.done === 3, 'العداد');
  await sleep(700);
  const viewer = voters.slice(0, 3).find((p) => p.page) || host;
  await viewer.shot('11-vote');
  check(await viewer.page.getByText('صوّتوا 3 من 5').isVisible(), 'عداد التصويت يطلع');
  await voters[3].vote(wrong); await wrong.vote('none');
  await phase('result', 1);
  check(host.state.result.out === wrong.id, 'الأكثر أصوات طلع');
  await sleep(1500); await host.shot('12-result-spin');
  await host.page.locator('.verdict.in').waitFor(); await sleep(900); await host.shot('13-result');
  check(await host.page.locator('.verdict').innerText() === 'كان بريء', 'انكشف كرته: بريء');
  await host.btn('كمّل').click();

  await phase('night', 2); await sleep(700);
  const ghost = [victim, wrong].find((p) => p.page); if (ghost) await ghost.shot('14-ghost');
  await Promise.all([maf.night(det), doc.night(det), det.night(doc), may.night(maf)]);
  await phase('morning', 2);
  check(host.state.morning.saved && !host.state.morning.killed, 'الدكتور أنقذ');
  await host.page.locator('.headline').waitFor(); await sleep(500); await host.shot('15-saved');
  await host.btn('كمّل').click(); await phase('discussion', 2);
  await host.btn('ابدأ التصويت').click(); await phase('vote', 2);
  await Promise.all([doc, det, may].map((p) => p.vote(maf))); await maf.vote('none');
  await phase('result', 2);
  await host.page.locator('.verdict.in').waitFor(); await host.btn('كمّل').click();
  await phase('end');
  check(host.state.winner === 'town', 'فاز الأهالي');
  await sleep(HI ? 8000 : 5200); await host.shot('16-end');
  await host.btn('لعبة جديدة بنفس اللاعبين').click();
  await phase('lobby');
  check(host.state.players.length === 6 && host.state.players.every((x) => !x.role), 'لعبة جديدة بنفس اللاعبين');
} catch (e) {
  errors.push(e.message); console.error(e.stack);
  for (const p of P) {
    console.log(p.name, p.state?.phase, p.state?.round, p.role?.key, p.errs);
    if (p.page) await p.shot(`FAIL-${NAMES.indexOf(p.name)}`).catch(() => {});
  }
}
await browser.close();
P.forEach((p) => p.ws?.close());
console.log(errors.length ? `\nفشل:\n${errors.join('\n')}` : `\nنجحت اللعبة كاملة خلال ${Math.round((Date.now() - t0) / 1000)} ثانية`);
process.exit(errors.length ? 1 : 0);
