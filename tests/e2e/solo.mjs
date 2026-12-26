// المضيف بروحه مع 5 لاعبين تجريبيين لين تنتهي اللعبة: npm run e2e:solo
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright-core')); }

const BASE = process.env.BASE || 'http://localhost:8788';
const THEME = process.env.THEME || 'simple';
const SHOTS = process.env.SHOTS || new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const errors = [];
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) errors.push(msg); };
const t0 = Date.now();

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'ar' });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message));
let g = null;
page.on('websocket', (ws) => ws.on('framereceived', (f) => { if (f.payload !== 'pong') { const m = JSON.parse(f.payload); if (m.t === 'state') g = m; if (m.t === 'err') errors.push(m.msg); } }));
const btn = (t) => page.getByRole('button', { name: t, exact: true });
const until = async (f, what, ms = 70000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return; await page.waitForTimeout(60); } throw new Error(`انتظرنا وما صار: ${what}`); };
const shot = (n) => page.screenshot({ path: `${SHOTS}solo-${THEME}-${n}.png`, fullPage: n === 'lobby' });

try {
  await page.goto(`${BASE}/?q=lite`);
  await page.evaluate((t) => localStorage.setItem('mj:theme', JSON.stringify(t)), THEME);
  await page.reload();
  await btn('لعبة جديدة').click();
  await page.getByLabel('اسمك').fill('أبو فهد');
  await btn('افتح اللعبة').click();
  await btn('لاعب تجريبي').click();
  await until(() => g?.players.length === 2, 'انضاف واحد');
  await btn('5 مرة وحدة').click();
  await until(() => g.players.length === 7, 'انضافوا 5');
  await btn('شيل التجريبيين').click();
  await until(() => g.players.length === 1, 'انشالوا');
  await btn('5 مرة وحدة').click();
  await until(() => g.players.length === 6, 'رجعوا');
  await page.waitForTimeout(500);
  check(await page.locator('.roster em', { hasText: 'تجريبي' }).count() === 5, 'علامة «تجريبي» طالعة عليهم');
  await shot('lobby');
  await btn('ابدأ').click();
  await until(() => g.phase === 'reveal', 'كشف الكروت');
  await page.locator('.card-canvas.live').waitFor();
  await page.waitForTimeout(1300);
  await btn('اقلب').click(); await btn('عرفت كرتي').click();
  console.log(`دور المضيف: ${g.you.role.name}`);
  let nights = 0; let out = 0;
  while (g.phase !== 'end' && Date.now() - t0 < 240000) {
    const at = `${g.phase}${g.round}`;
    const alive = g.you.alive;
    if (g.phase === 'night') {
      nights++;
      if (alive) { await page.locator('.person').first().click(); await btn('أكّد').click(); }
    } else if (['morning', 'result'].includes(g.phase)) {
      if (g.phase === 'result' && g.result.out) out++;
      await btn('كمّل').click();
    } else if (g.phase === 'discussion') {
      await btn('ابدأ التصويت').click();
    } else if (g.phase === 'vote') {
      if (alive) await page.locator('.person').first().click();
      if (nights === 1) { await until(() => g.phase !== 'vote' || g.vote.done >= 4, 'أصوات البوتات'); if (g.phase === 'vote') await shot('vote'); }
    }
    await until(() => `${g.phase}${g.round}` !== at, `بعد ${at}`);
  }
  check(g.phase === 'end', `انتهت اللعبة وفاز ${g.winner === 'town' ? 'الأهالي' : 'المافيا'}، ليالي: ${nights}، طلعوا بالتصويت: ${out}`);
  await page.waitForTimeout(3000); await shot('end');
  await btn('لعبة جديدة بنفس اللاعبين').click();
  await until(() => g.phase === 'lobby', 'رجعنا للانتظار');
  check(g.players.length === 6, 'التجريبيين باقين للعبة الجاية');
} catch (e) { errors.push(e.message); console.error(e.stack, g?.phase, g?.round); await shot('FAIL').catch(() => {}); }
await browser.close();
console.log(errors.length ? `\nفشل:\n${errors.join('\n')}` : `\nنجحت خلال ${Math.round((Date.now() - t0) / 1000)} ثانية`);
process.exit(errors.length ? 1 : 0);
