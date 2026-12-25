import '@fontsource-variable/cairo/wght.css';
import './styles/base.css';
import './styles/themes.css';
import { render } from 'preact';
import { disk, patch, store, subscribe } from './store.js';
import { enter, tokenFor } from './net.js';
import { askTilt, wantsScene } from './device.js';
import { isDay, onClock, onState } from './director.js';
import { saduTile } from './three/art.js';
import { html } from './ui/parts.js';
import {
  Bar, CardOverlay, Countdown, Discussion, End, Home, JoinName, Lobby, Morning, Night, Result, Reveal, Sheets, Spectator, Vote, syncCards, useStore,
} from './ui/screens.js';

const root = document.documentElement;
root.style.setProperty('--sadu', `url(${saduTile(28, 28, 6).toDataURL()})`);

// ---------- خلفية 3D ----------
let stage = null; let loading = false;
async function syncStage(theme) {
  const want = wantsScene();
  root.dataset.scene = want ? 'on' : 'off';
  if (!want) {
    if (stage) {
      stage.destroy(); stage = null;
      const old = document.getElementById('stage'); old.replaceWith(Object.assign(document.createElement('canvas'), { id: 'stage' }));
    }
    return;
  }
  if (!stage && !loading) {
    loading = true;
    try {
      const { Stage } = await import('./three/stage.js');
      stage = new Stage(document.getElementById('stage'), () => { disk.set('weak', true); patch({}); });
    } catch { disk.set('weak', true); root.dataset.scene = 'off'; }
    loading = false;
    draw();
    return;
  }
  if (!stage) return;
  const g = store.game;
  stage.set({
    day: isDay(theme, g) ? 1 : 0,
    home: !g,
    presence: !g ? 1 : { countdown: 1, morning: 0.16, end: 0 }[g.phase] ?? 0,
  });
  stage.setTheme(theme);
  stage.paused = !!store.card || g?.phase === 'end' && g.players.length > 16;
}

const BAR = { camp: ['#12263A', '#E8924A'], case: ['#2B2F36', '#2B2F36'], simple: ['#0A0A0A', '#FFFFFF'] };
function draw() {
  const g = store.game;
  const theme = g?.theme || disk.get('theme', 'camp');
  const day = isDay(theme, g);
  root.dataset.theme = theme;
  root.dataset.tod = day ? 'day' : 'night';
  root.dataset.phase = g?.phase || 'home';
  document.querySelector('meta[name=theme-color]').content = BAR[theme][day ? 1 : 0];
  syncStage(theme);
}

function Game({ g }) {
  const key = `${g.game}:${g.phase}:${g.round}`;
  const you = g.you;
  if (g.phase === 'lobby') return html`<${Lobby} g=${g} />`;
  if (g.phase === 'countdown') return html`<${Countdown} g=${g} />`;
  if (g.phase === 'end') return html`<${End} key=${key} g=${g} />`;
  if (g.phase === 'reveal') return you.role && you.alive ? html`<${Reveal} key=${key} g=${g} />` : html`<${Spectator} g=${g} />`;
  if (g.phase === 'night') return g.night ? html`<${Night} key=${key} g=${g} />` : html`<${Spectator} g=${g} />`;
  if (g.phase === 'morning') return html`<${Morning} key=${key} g=${g} />`;
  if (g.phase === 'discussion') return html`<${Discussion} key=${key} g=${g} />`;
  if (g.phase === 'vote') return html`<${Vote} key=${key} g=${g} />`;
  return html`<${Result} key=${key} g=${g} />`;
}

function App() {
  const s = useStore(); const g = s.game;
  return html`${g ? html`<${Bar} g=${g} /><${Game} g=${g} />` : s.needJoin ? html`<${JoinName} />`
    : s.code ? html`<main class="center"><p class="lead">ندخلك اللعبة…</p></main>` : html`<${Home} theme=${root.dataset.theme} />`}
    ${g && s.card && g.you.role && html`<${CardOverlay} g=${g} />`}
    <${Sheets} g=${g} />
    ${g && s.conn !== 'open' && html`<p class="net" role="status">انقطع الاتصال، نرجعك الحين…</p>`}
    ${s.toast && html`<p class="toast" role="alert">${s.toast}</p>`}`;
}

let last = null;
subscribe(() => {
  if (store.game !== last) {
    const phase = last?.phase; last = store.game;
    onState(); syncCards(last);
    if (last && last.phase !== phase) scrollTo(0, 0);
  }
  draw();
});
setInterval(onClock, 200);
addEventListener('pointerup', () => { if (store.game) askTilt(); }, { passive: true });
document.addEventListener('gesturestart', (e) => e.preventDefault());

draw();
render(html`<${App} />`, document.getElementById('app'));

// يرجع للعبته لو حدّث الصفحة أو طلع ورجع
const link = new URLSearchParams(location.search).get('g');
const code = /^\d{4}$/.test(link || '') ? link : disk.get('last');
if (code && tokenFor(code)) enter(code, null, { quiet: true });
