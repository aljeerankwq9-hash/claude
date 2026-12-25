// عارض الكروت: كرت 3D حقيقي بسماكة وحواف ووجهين، ينلف بالإصبع بكل الاتجاهات.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { cardEdge, cardFace, fontsReady } from './art.js';
import { calm, tilt } from '../device.js';

const W = 2.5; const H = 3.5; const T = 0.075; const R = 0.17; const B = 0.018;
const FOV = 30;
const HIDE_AFTER = 5000;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function roundRect(w, h, r) {
  const s = new THREE.Shape(); const x = -w / 2; const y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

let geo;
function geometry() {
  if (geo) return geo;
  const iw = W - 2 * B; const ih = H - 2 * B;
  const face = new THREE.ShapeGeometry(roundRect(iw, ih, R), 14);
  const p = face.attributes.position; const uv = face.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / iw + 0.5, p.getY(i) / ih + 0.5);
  const body = new THREE.ExtrudeGeometry(roundRect(iw, ih, R), {
    depth: T - 2 * B, bevelEnabled: true, bevelThickness: B, bevelSize: B, bevelSegments: 4, curveSegments: 14,
  });
  body.translate(0, 0, -(T - 2 * B) / 2);
  geo = { face, body };
  return geo;
}

// لمعة تتحرك على السطح حسب ميلان الكرت
const sheenMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { shift: { value: 0 }, power: { value: 0.3 }, tint: { value: new THREE.Color('#ffffff') } },
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 v; uniform float shift, power; uniform vec3 tint;
    float band(float d,float w){ return exp(-d*d/(w*w)); }
    void main(){ float d=(v.x*.8+v.y*.55)-.68-shift;
      float a=band(d,.1)*.8+band(d-.22,.03)*.55;
      gl_FragColor=vec4(tint,a*power); }`,
});

export class Card {
  constructor(theme, { back, front }) {
    const g = geometry();
    this.root = new THREE.Group(); // المكان والحجم
    this.lean = new THREE.Group(); // ميلان التلفون
    this.body = new THREE.Group(); // لفة اللاعب
    this.root.add(this.lean); this.lean.add(this.body);
    const rough = { camp: 0.7, case: 0.75, simple: 0.62 }[theme];
    const mat = (map) => new THREE.MeshPhysicalMaterial({
      map, roughness: rough, metalness: 0, clearcoat: 0.22, specularIntensity: 0.35,
      clearcoatRoughness: 0.42,
    });
    this.edge = new THREE.MeshStandardMaterial({ color: cardEdge(theme), roughness: 0.55 });
    this.frontMat = mat(front); this.backMat = mat(back);
    const body = new THREE.Mesh(g.body, this.edge);
    const f = new THREE.Mesh(g.face, this.frontMat); f.position.z = T / 2 + 0.0015;
    const b = new THREE.Mesh(g.face, this.backMat); b.position.z = -T / 2 - 0.0015; b.rotation.y = Math.PI;
    this.sheenF = new THREE.Mesh(g.face, sheenMat()); this.sheenF.position.z = T / 2 + 0.004;
    this.sheenB = new THREE.Mesh(g.face, sheenMat()); this.sheenB.position.z = -T / 2 - 0.004; this.sheenB.rotation.y = Math.PI;
    const power = { camp: 0.26, case: 0.2, simple: 0.3 }[theme];
    const tint = { camp: '#ffe2b8', case: '#fff6e6', simple: '#ffffff' }[theme];
    for (const s of [this.sheenF, this.sheenB]) { s.material.uniforms.power.value = power; s.material.uniforms.tint.value.set(tint); }
    this.body.add(body, f, b, this.sheenF, this.sheenB);
    this.n = new THREE.Vector3(); this.q = new THREE.Quaternion();
  }

  /** اتجاه الوجه الأمامي ناحية العين: 1 = قدامك، -1 = على ظهره */
  facing() {
    this.body.getWorldQuaternion(this.q);
    return this.n.copy(Z).applyQuaternion(this.q).z;
  }

  shine() {
    this.facing();
    const s = this.n.z >= 0 ? 1 : -1;
    const v = s * (this.n.x * 1.5 + this.n.y * 1.1);
    this.sheenF.material.uniforms.shift.value = v;
    this.sheenB.material.uniforms.shift.value = v;
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of [this.frontMat, this.backMat]) m.dispose();
    this.frontMat.map?.dispose();
    this.edge.dispose(); this.sheenF.material.dispose(); this.sheenB.material.dispose();
  }
}

export class CardRoom {
  constructor() {
    this.el = document.createElement('canvas');
    this.el.className = 'card-canvas';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.el, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.12;
    pm.dispose();
    this.key = new THREE.DirectionalLight('#fff', 1.3); this.key.position.set(-2.4, 3.4, 6);
    this.amb = new THREE.AmbientLight('#fff', 1.85);
    this.rim = new THREE.PointLight('#FF8A2B', 0, 30); this.rim.position.set(2.5, -3.6, 3);
    this.scene.add(this.key, this.amb, this.rim);
    this.lx = 0; this.ly = 0;
    this.mode = null; this.raf = 0; this.last = 0;
    this.backs = {};
    this.pointers = new Map();
    this.bind();
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const w = this.el.clientWidth || innerWidth; const h = this.el.clientHeight || innerHeight;
    this.vw = w; this.vh = h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2.5));
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.dist = 10;
    this.unit = (2 * this.dist * Math.tan((FOV * Math.PI) / 360)) / h; // كم وحدة بالبكسل الواحد
    this.cam.position.z = this.dist;
    this.cam.updateProjectionMatrix();
    if (this.card) this.fitSolo();
  }

  tex(c) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return t;
  }

  back(theme, scale) {
    const k = `${theme}:${scale}`;
    this.backs[k] ||= this.tex(cardFace(theme, 'back', null, { scale }));
    return this.backs[k];
  }

  mood(theme) {
    this.rim.intensity = { camp: 9, case: 0, simple: 0 }[theme];
    this.amb.color.set({ camp: '#ffeedd', case: '#fff4e2', simple: '#ffffff' }[theme]);
  }

  clear() {
    this.gen = (this.gen || 0) + 1;
    this.card?.dispose(); this.card = null;
    this.home = { x: 0, y: 0, s: 0.0001 };
    this.many?.forEach((m) => m.card.dispose()); this.many = null;
    this.mode = null; this.anim = null; this.pointers.clear();
  }

  // ---------- كرت واحد ----------
  /**
   * el: عنصر بالصفحة ينحط الكرت داخل مكانه ويلحقه.
   * reveal: يدخل بلفات وينقلب لحاله (للي طلع بالتصويت). غير كذا يطلع على ظهره وينتظر.
   */
  async solo(theme, role, { name = null, el, reveal = false, delay = 0, onFront, onFlip, onLand } = {}) {
    this.clear();
    const gen = this.gen;
    await fontsReady();
    if (gen !== this.gen) return;
    this.mood(theme);
    const card = new Card(theme, { back: this.back(theme, 1), front: this.tex(cardFace(theme, 'front', role, { name })) });
    this.scene.add(card.root);
    Object.assign(this, { card, mode: 'solo', slot: el, reveal, onFront, onFlip, onLand });
    this.vel = new THREE.Vector3(); this.zoom = 1; this.zoomTo = 1;
    this.sawFront = false; this.touched = performance.now(); this.wasFront = false;
    card.body.quaternion.setFromAxisAngle(Y, Math.PI);
    this.fitSolo();
    const start = performance.now();
    if (reveal) {
      const land = calm ? 300 : Math.max(900, delay);
      this.anim = (now) => {
        const t = clamp((now - start) / land, 0, 1);
        const e = easeOut(t);
        // لفات كاملة تنتهي على الوجه
        card.body.quaternion.setFromAxisAngle(Y, Math.PI + e * Math.PI * (calm ? 1 : 5));
        card.body.quaternion.premultiply(this.q1 ||= new THREE.Quaternion().setFromAxisAngle(X, 0));
        card.body.position.set(0, (1 - easeOut(clamp(t * 2.2, 0, 1))) * -7, Math.sin(Math.PI * t) * 1.6);
        if (t >= 1) { this.onLand?.(); this.touched = performance.now(); return true; }
        return false;
      };
    } else {
      this.anim = (now) => {
        const t = clamp((now - start) / (calm ? 200 : 950), 0, 1); const e = easeOut(t);
        card.body.quaternion.setFromAxisAngle(Y, Math.PI + (1 - e) * -1.2); // ما يتعدى الجنب عشان الوجه ما يبان
        card.body.position.set(0, (1 - e) * -7, 0);
        return t >= 1;
      };
    }
    this.run();
  }

  fitSolo() {
    const b = this.slot.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const s = Math.min((b.width * this.unit) / W, (b.height * this.unit) / H) * 0.92;
    this.home = { x: (b.left + b.width / 2 - this.vw / 2) * this.unit, y: -(b.top + b.height / 2 - this.vh / 2) * this.unit, s };
    this.card.root.position.set(this.home.x, this.home.y, 0);
  }

  /** يعدل الكرت على وضعه المستقيم، ويقلبه لو طلبنا */
  settle({ front, flip = false, ms = 850 } = {}) {
    const card = this.card; if (!card) return;
    this.vel.set(0, 0, 0);
    const isFront = new THREE.Vector3(0, 0, 1).applyQuaternion(card.body.quaternion).z >= 0;
    const to = front ?? (flip ? !isFront : isFront);
    const upright = new THREE.Quaternion().setFromAxisAngle(Y, isFront ? 0 : Math.PI);
    const err = card.body.quaternion.clone().multiply(upright.clone().invert());
    const from = isFront ? 0 : Math.PI;
    const turn = to === isFront ? 0 : Math.PI;
    const start = performance.now(); const id = new THREE.Quaternion(); const spin = new THREE.Quaternion(); const e0 = new THREE.Quaternion();
    if (calm) ms = 260;
    this.zoomTo = 1;
    if (turn) this.onFlip?.();
    this.anim = (now) => {
      const t = clamp((now - start) / ms, 0, 1); const e = ease(t);
      e0.copy(err).slerp(id, easeOut(t));
      spin.setFromAxisAngle(Y, from + turn * e);
      card.body.quaternion.copy(e0).multiply(spin);
      card.body.position.set(0, 0, turn ? Math.sin(Math.PI * t) * 1.1 : 0);
      if (t >= 1) { this.touched = performance.now(); return true; }
      return false;
    };
  }

  flip() { this.touched = performance.now(); this.settle({ flip: true }); }
  home0() { this.touched = performance.now(); this.settle({}); }

  bind() {
    const el = this.el; const dq = new THREE.Quaternion(); const axis = new THREE.Vector3();
    const turn = (dx, dy) => {
      const len = Math.hypot(dx, dy); if (!len) return;
      axis.set(dy / len, dx / len, 0);
      this.card.body.quaternion.premultiply(dq.setFromAxisAngle(axis, len));
    };
    const pair = () => {
      const [a, b] = [...this.pointers.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(a.y - b.y, a.x - b.x) };
    };
    el.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'solo' || (this.reveal && this.anim)) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* انرفع الإصبع */ }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
      this.anim = null; this.vel.set(0, 0, 0); this.touched = performance.now();
      if (this.pointers.size === 2) this.pinch = { ...pair(), z: this.zoom };
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p || !this.card) return;
      const now = performance.now(); this.touched = now;
      const dx = e.clientX - p.x; const dy = e.clientY - p.y; const dt = Math.max(4, now - p.t) / 1000;
      p.x = e.clientX; p.y = e.clientY; p.t = now;
      const k = 0.0098;
      if (this.pointers.size === 1) {
        turn(dx * k, dy * k);
        this.vel.lerp(axis.set((dy * k) / dt, (dx * k) / dt, 0), 0.4);
      } else if (this.pointers.size === 2 && this.pinch) {
        const q = pair();
        let da = q.a - this.pinch.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        this.card.body.quaternion.premultiply(dq.setFromAxisAngle(Z, -da));
        this.vel.set(0, 0, 0);
        this.pinch.a = q.a;
        this.zoom = this.zoomTo = clamp(this.pinch.z * (q.d / this.pinch.d), 0.55, 2.4);
      }
    });
    const up = (e) => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      if (performance.now() - p.t > 90) this.vel.set(0, 0, 0);
      this.pointers.delete(e.pointerId); this.pinch = null; this.touched = performance.now();
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      if (this.mode !== 'solo') return;
      e.preventDefault(); this.touched = performance.now();
      this.zoomTo = clamp(this.zoomTo * Math.exp(-e.deltaY * 0.0012), 0.55, 2.4);
    }, { passive: false });
    this.turn = turn;
  }

  stepSolo(now, dt) {
    const c = this.card;
    this.fitSolo();
    if (this.anim) { if (this.anim(now)) this.anim = null; } else if (!this.pointers.size) {
      const v = this.vel; const sp = v.length();
      if (sp > 0.02) {
        this.turn(v.y * dt, v.x * dt);
        v.multiplyScalar(Math.exp(-1.9 * dt));
        if (sp > 0.6) this.touched = Math.max(this.touched, now - 1500);
      }
      // بعد 5 ثواني بدون لمس يرجع لمكانه من أي وضع، حتى لو مايل أو مكبّر (كرتك على ظهره، والكرت المكشوف على وجهه)
      const q = c.body.quaternion;
      const away = Math.abs(this.reveal ? q.w : q.y) < 0.9995 || Math.abs(this.zoomTo - 1) > 0.01;
      if (away && now - this.touched > HIDE_AFTER) this.settle({ front: !!this.reveal });
    }
    this.zoom += (this.zoomTo - this.zoom) * Math.min(1, dt * 9);
    c.root.scale.setScalar(this.home.s * this.zoom);
    const f = c.facing() > 0.35;
    if (f && !this.sawFront) { this.sawFront = true; }
    if (f !== this.wasFront) { this.wasFront = f; this.onFront?.(f); }
  }

  // ---------- كروت كثيرة (شاشة النهاية) ----------
  /** items: [{ el, role, name, dim }] كل كرت يلحق مكان عنصره بالصفحة */
  async wall(theme, items) {
    this.clear();
    const gen = this.gen;
    await fontsReady();
    if (gen !== this.gen) return;
    this.mood(theme);
    const scale = items.length > 16 ? 0.28 : 0.42;
    this.mode = 'wall'; this.many = [];
    this.wallStart = performance.now();
    this.run();
    for (const [i, it] of items.entries()) {
      const card = new Card(theme, { back: this.back(theme, 0.42), front: this.tex(cardFace(theme, 'front', it.role, { scale, name: it.name, small: true })) });
      card.body.quaternion.setFromAxisAngle(Y, Math.PI);
      card.root.visible = false;
      this.scene.add(card.root);
      this.many.push({ card, el: it.el, at: 500 + i * Math.min(170, 2600 / items.length), extra: 0, seed: i * 1.7 });
      if (i % 3 === 2) { await new Promise((r) => setTimeout(r)); if (gen !== this.gen) return; }
    }
  }

  /** لفة زيادة لكرت من الجدار */
  spin(i) { const m = this.many?.[i]; if (m) { m.spinAt = performance.now(); } }

  stepWall(now) {
    for (const m of this.many) {
      const r = m.el.getBoundingClientRect();
      const on = r.bottom > -80 && r.top < this.vh + 80 && r.width > 0;
      m.card.root.visible = on;
      if (!on) continue;
      const t = clamp((now - this.wallStart - m.at) / (calm ? 200 : 1000), 0, 1); const e = ease(t);
      m.card.root.position.set((r.left + r.width / 2 - this.vw / 2) * this.unit, -(r.top + r.height / 2 - this.vh / 2) * this.unit, 0);
      m.card.root.scale.setScalar(((r.width * this.unit) / W) * 0.94);
      const s = m.spinAt ? clamp((now - m.spinAt) / 1300, 0, 1) : 1;
      const sway = calm ? 0 : Math.sin(now / 1500 + m.seed) * 0.13;
      m.card.body.rotation.set(calm ? 0 : Math.cos(now / 1900 + m.seed) * 0.06, Math.PI * (1 - e) + sway * e + (s < 1 ? ease(s) * Math.PI * 2 : 0), 0);
      m.card.body.position.z = Math.sin(Math.PI * t) * 1.2;
      m.card.shine();
    }
  }

  // ---------- الحلقة ----------
  run() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.mode) { this.raf = 0; this.renderer.clear(); return; }
      this.raf = requestAnimationFrame(loop);
      // شريط المتصفح بالآيفون يغير المقاس بدون تنبيه
      if (this.el.clientWidth && (this.el.clientWidth !== this.vw || this.el.clientHeight !== this.vh)) this.resize();
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      const idle = calm ? 0 : 1;
      this.lx += (tilt.x * 0.3 - this.lx) * Math.min(1, dt * 6);
      this.ly += (tilt.y * 0.36 - this.ly) * Math.min(1, dt * 6);
      if (this.mode === 'solo') {
        const c = this.card;
        c.lean.rotation.set(this.lx + idle * Math.sin(now / 1700) * 0.035, this.ly + idle * Math.sin(now / 2300) * 0.07, 0);
        this.stepSolo(now, dt);
        c.shine();
      } else this.stepWall(now);
      this.renderer.render(this.scene, this.cam);
    };
    this.raf = requestAnimationFrame(loop);
  }
}

let room = null;
export function cardRoom() { room ||= new CardRoom(); return room; }
