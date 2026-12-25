// خلفية 3D: مشهد لكل ثيم، انتقال ناعم بين الليل والنهار، ومراقبة سرعة الجهاز.
import * as THREE from 'three';
import { makeCamp } from './camp.js';
import { makeCase } from './case.js';
import { makeSimple } from './simple.js';
import { fontsReady } from './art.js';
import { disposeAll } from './kit.js';
import { autoTune, calm, tilt } from '../device.js';

const MAKERS = { camp: makeCamp, case: makeCase, simple: makeSimple };

export class Stage {
  constructor(el, onWeak) {
    this.el = el; this.onWeak = onWeak;
    this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.opts = { day: 0, presence: 1, home: true };
    this.day = 0; this.tx = 0; this.ty = 0; this.t = 0; this.paused = false;
    this.dpr = Math.min(devicePixelRatio || 1, 1.75);
    this.slow = 0; this.frames = 0;
    addEventListener('resize', () => this.resize());
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  async setTheme(name) {
    if (this.name === name) return;
    this.name = name;
    await fontsReady();
    if (this.name !== name || this.dead) return;
    if (this.cur) disposeAll(this.cur.scene);
    this.cur = MAKERS[name]({ low: (navigator.hardwareConcurrency || 8) <= 4 });
    this.day = this.opts.day;
    this.resize();
    this.el.classList.add('on');
    this.frames = 0; this.slow = 0;
  }

  set(o) { Object.assign(this.opts, o); }

  resize() {
    if (!this.cur) return;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.cur.resize(innerWidth / innerHeight, this.dpr);
  }

  watch(dt) {
    // أول شي ننزل الدقة، ولو بقى بطيء نطفي الخلفية
    if (!autoTune()) return;
    this.frames++;
    if (this.frames < 20) return;
    this.slow = this.slow * 0.95 + (dt > 0.042 ? 1 : 0) * 0.05;
    if (this.slow > 0.6) {
      this.slow = 0; this.frames = 0;
      if (this.dpr > 1) { this.dpr = 1; this.resize(); } else this.onWeak?.();
    }
  }

  loop(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - (this.last || now)) / 1000;
    if (this.paused || !this.cur || document.hidden) { this.last = now; return; }
    if (raw < 0.014) return;
    this.last = now;
    const dt = Math.min(raw, 0.06);
    if (raw < 0.5) this.watch(raw);
    this.t += calm ? dt * 0.15 : dt;
    const d = this.opts.day - this.day;
    this.day += Math.sign(d) * Math.min(Math.abs(d), dt / 2.6);
    const e = this.day * this.day * (3 - 2 * this.day);
    this.tx += (tilt.x - this.tx) * Math.min(1, dt * 4); this.ty += (tilt.y - this.ty) * Math.min(1, dt * 4);
    this.cur.update(this.t, dt, { ...this.opts, day: e, tx: this.tx, ty: this.ty });
    this.renderer.render(this.cur.scene, this.cur.camera);
  }

  destroy() {
    this.dead = true; cancelAnimationFrame(this.raf);
    this.el.classList.remove('on');
    if (this.cur) disposeAll(this.cur.scene);
    this.renderer.dispose();
  }
}
