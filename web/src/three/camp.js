// المخيم: بيت شعر بنقشة السدو، نار وشرار، نجوم وهلال. بالنهار شمس تغيب ورا الخيمة.
import * as THREE from 'three';
import { SADU, canvas, rng, saduBand } from './art.js';
import { mixColor, surface, tex } from './kit.js';

const NOISE = `
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ return n(p)*.55+n(p*2.1+3.)*.28+n(p*4.3+7.)*.17; }`;

function saduCloth(w, h, rows) {
  const [c, g] = canvas(w, h);
  g.fillStyle = SADU.black; g.fillRect(0, 0, w, h);
  let y = 0;
  for (const [kind, size, col] of rows) {
    const s = size * h;
    if (kind === 'band') saduBand(g, 0, y, w, s, s * 0.95); else { g.fillStyle = col; g.fillRect(0, y, w, s + 1); }
    y += s;
  }
  g.globalAlpha = 0.2; g.fillStyle = '#000';
  for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
  return c;
}

export function makeCamp({ low }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  const r = rng(12);

  // ---- السما ----
  const skyU = { day: { value: 0 }, time: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform float day, time; ${NOISE}
      void main(){ vec3 v=normalize(d); float y=clamp(v.y,0.,1.);
        vec3 nt=mix(vec3(.026,.066,.125),vec3(.0045,.014,.031),smoothstep(0.,.5,y));
        nt+=vec3(.13,.05,.014)*exp(-y*15.);
        vec3 dy=mix(vec3(1.,.72,.36),vec3(.93,.47,.2),smoothstep(0.,.3,y)); dy=mix(dy,vec3(.58,.27,.24),smoothstep(.25,.8,y));
        vec3 sun=normalize(vec3(-.06,.115,-1.)); float s=max(dot(v,sun),0.);
        dy+=vec3(1.,.62,.25)*pow(s,40.)*.35; dy=mix(dy,vec3(1.,.93,.72),smoothstep(.9972,.9978,s));
        float cl=smoothstep(.5,.8,fbm(vec2(v.x*3.+time*.006,v.y*16.))); dy=mix(dy,vec3(1.,.8,.58),cl*.3*smoothstep(.02,.12,y));
        gl_FragColor=vec4(mix(nt,dy,day),1.);
#include <colorspace_fragment>
}`,
  }));
  scene.add(sky);

  // ---- النجوم ----
  const N = low ? 220 : 520; const sp = []; const ss = [];
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2; const y = 0.04 + r() ** 1.3 * 0.95; const q = Math.sqrt(1 - Math.min(1, y * y));
    sp.push(Math.cos(a) * q * 80, y * 80, -Math.abs(Math.sin(a)) * q * 80); ss.push(1 + r() ** 4 * 3.4);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  starGeo.setAttribute('s', new THREE.Float32BufferAttribute(ss, 1));
  const starU = { day: skyU.day, time: skyU.time, px: { value: 1 } };
  scene.add(new THREE.Points(starGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: starU,
    vertexShader: `attribute float s; varying float b; uniform float time,px;
      void main(){ b=.55+.45*sin(time*(.6+s*.5)+position.x); vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=s*px*1.9; }`,
    fragmentShader: `varying float b; uniform float day; void main(){ float d=length(gl_PointCoord-.5);
      gl_FragColor=vec4(1.,.95,.85,smoothstep(.5,.05,d)*b*(1.-day)); }`,
  })));

  // ---- الهلال ----
  const [mc, mx] = canvas(256, 256);
  const halo = mx.createRadialGradient(128, 128, 40, 128, 128, 128);
  halo.addColorStop(0, 'rgba(255,241,207,.34)'); halo.addColorStop(1, 'rgba(255,241,207,0)');
  mx.fillStyle = halo; mx.fillRect(0, 0, 256, 256);
  const [cc, cx] = canvas(256, 256);
  cx.fillStyle = '#FFF1CF'; cx.beginPath(); cx.arc(128, 128, 60, 0, 7); cx.fill();
  cx.globalCompositeOperation = 'destination-out'; cx.beginPath(); cx.arc(152, 112, 52, 0, 7); cx.fill();
  mx.drawImage(cc, 0, 0);
  const moonMat = new THREE.SpriteMaterial({ map: tex(mc), transparent: true, fog: false, depthWrite: false });
  const moon = new THREE.Sprite(moonMat);
  moon.position.set(-8, 25.5, -46); moon.scale.setScalar(9.5);
  scene.add(moon);

  // ---- الرمل ----
  const dune = (x, z) => 0.16 * Math.sin(x * 0.7 + z * 0.4) + 0.1 * Math.sin(x * 1.3 - z * 0.9) + Math.max(0, -z - 6) * 0.03 * (1 + Math.sin(x * 0.2 + 2.6));
  const gg = new THREE.PlaneGeometry(90, 60, low ? 50 : 100, low ? 36 : 70); gg.rotateX(-Math.PI / 2); gg.translate(0, 0, -18);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i); const z = gp.getZ(i); const flat = Math.min(1, Math.hypot(x * 0.55, z + 0.4) / 4.4);
    gp.setY(i, dune(x, z) * flat ** 2);
  }
  gg.computeVertexNormals();
  const sandC = mixColor('#8E6B45', '#E0A25C');
  const sand = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: '#C99A5E', roughness: 1 }));
  scene.add(sand);
  scene.fog = new THREE.Fog('#12263A', 14, 60);
  const fogC = mixColor('#1a3247', '#F0A45A');

  // ---- بيت الشعر ----
  const tent = new THREE.Group(); tent.position.set(0, 0, -2.6); scene.add(tent);
  const TW = 5.4; const peaks = [-0.56, 0, 0.56];
  const peak = (u) => Math.max(...peaks.map((p) => Math.exp(-(((u - p) / 0.13) ** 2))));
  const sag = (u) => Math.max(...peaks.map((p) => Math.exp(-(((u - p) / 0.26) ** 2))));
  const side = (u) => 1 - 0.93 * Math.abs(u) ** 7;
  const frontY = (u) => (1.2 + 0.16 * sag(u)) * side(u);
  const ridgeY = (u) => (1.72 + 0.26 * sag(u) + 0.12 * peak(u)) * side(u);
  const roofPt = (uu, v) => {
    const u = uu * 2 - 1; const f = frontY(u); const rg = ridgeY(u);
    const y = v < 0.45 ? f + (rg - f) * Math.sin((v / 0.45) * Math.PI / 2) : rg + (0.12 - rg) * ((v - 0.45) / 0.55) ** 1.25;
    return [u * TW / 2 * (1 + 0.05 * (1 - Math.abs(v - 0.45))), y, 1.25 - v * 3];
  };
  const wool = saduCloth(1024, 512, [['c', 0.06, '#17110F'], ['band', 0.13], ['c', 0.03, '#F2E6CE'], ['c', 0.2, '#1C1412'], ['c', 0.012, '#6d5a48'], ['c', 0.17, '#17110F'], ['c', 0.012, '#6d5a48'], ['c', 0.4, '#1C1412']]);
  const wt = tex(wool); wt.flipY = false;
  tent.add(new THREE.Mesh(surface(roofPt, 72, 22), new THREE.MeshStandardMaterial({ map: wt, roughness: 0.95, side: THREE.DoubleSide })));
  // شريط نازل من الحافة الأمامية وشراشيب
  const val = saduCloth(2048, 128, [['band', 0.86], ['c', 0.14, '#F2E6CE']]); const vt = tex(val); vt.flipY = false;
  tent.add(new THREE.Mesh(surface((uu, v) => { const [x, y, z] = roofPt(uu, 0); return [x, y - v * 0.24 * Math.min(1, y), z + 0.015]; }, 72, 1), new THREE.MeshStandardMaterial({ map: vt, roughness: 0.9, side: THREE.DoubleSide })));
  const tassel = new THREE.InstancedMesh(new THREE.ConeGeometry(0.018, 0.11, 5), new THREE.MeshStandardMaterial({ color: SADU.red }), 60);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 60; i++) { const [x, y, z] = roofPt(0.03 + (i / 59) * 0.94, 0); m4.setPosition(x, y - 0.28, z + 0.015); tassel.setMatrixAt(i, m4); }
  tent.add(tassel);
  // الجدار الخلفي والبساط
  const wall = saduCloth(1024, 512, [['c', 0.05, '#17110F'], ['band', 0.17], ['c', 0.03, '#F2E6CE'], ['c', 0.05, '#17110F'], ['c', 0.07, '#A61E1A'], ['band', 0.26], ['c', 0.07, '#A61E1A'], ['c', 0.05, '#17110F'], ['c', 0.03, '#F2E6CE'], ['band', 0.17], ['c', 0.05, '#17110F']]);
  const wl = tex(wall); wl.flipY = false;
  tent.add(new THREE.Mesh(surface((uu, v) => {
    const u = uu * 2 - 1; return [u * TW * 0.485, (1 - v) * Math.min(1.5, ridgeY(u) * 0.86), -0.95 + 0.05 * Math.sin(u * 26)];
  }, 90, 1), new THREE.MeshStandardMaterial({ map: wl, roughness: 1, side: THREE.DoubleSide, color: '#e8d8c8' })));
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.9), new THREE.MeshStandardMaterial({ map: tex(wall), roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.02, 0.25); tent.add(rug);
  const cush = new THREE.MeshStandardMaterial({ map: tex(saduCloth(512, 256, [['c', 0.12, '#A61E1A'], ['band', 0.76], ['c', 0.12, '#A61E1A']])), roughness: 1 });
  for (const x of [-1.9, -1.15, -0.38, 0.38, 1.15, 1.9]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.34, 0.2), cush); c.position.set(x, 0.2, -0.68); c.rotation.x = -0.18; tent.add(c);
  }
  // أعمدة وحبال
  const wood = new THREE.MeshStandardMaterial({ color: '#6B4A2C', roughness: 0.9 });
  const pole = (x, y, z) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, y, 6), wood); p.position.set(x, y / 2, z); tent.add(p); };
  for (const p of peaks) { pole(p * TW / 2, frontY(p), 1.24); pole(p * TW / 2, ridgeY(p), -0.1); }
  const rope = [];
  for (const u of [-0.9, -0.56, 0.56, 0.9]) {
    const x = u * TW / 2; rope.push(x, frontY(u), 1.25, x * 1.24, 0, 2.7);
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rope, 3));
  tent.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#BFA27A', transparent: true, opacity: 0.55 })));
  // فانوس معلق داخل الخيمة
  const lamp = new THREE.PointLight('#FFB463', 3.2, 5, 1.6); lamp.position.set(0, 1.15, 0.35); tent.add(lamp);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: '#FFDDA0' })); bulb.position.copy(lamp.position); tent.add(bulb);

  // ---- النار ----
  const fire = new THREE.Group(); fire.position.set(0, 0, 1.7); scene.add(fire);
  const logM = new THREE.MeshStandardMaterial({ color: '#3A2415', roughness: 1, emissive: '#FF5A12', emissiveIntensity: 0.14 });
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.72, 7), logM); const a = (i / 6) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.15, 0.15, Math.sin(a) * 0.15); l.rotation.set(Math.sin(a) * -0.95, 0, Math.cos(a) * 0.95); fire.add(l);
  }
  const stone = new THREE.MeshStandardMaterial({ color: '#6E5F52', roughness: 1, flatShading: true });
  for (let i = 0; i < 11; i++) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085 + r() * 0.04), stone); const a = (i / 11) * Math.PI * 2;
    s.position.set(Math.cos(a) * 0.52, 0.04, Math.sin(a) * 0.46); s.rotation.set(r() * 3, r() * 3, 0); fire.add(s);
  }
  const flameU = { time: skyU.time };
  const flameM = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: flameU,
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 v; uniform float time; ${NOISE}
      void main(){ vec2 p=vec2(v.x*2.-1.,v.y);
        p.x+=(fbm(vec2(v.x*2.5,v.y*2.2-time*1.5))-.5)*.85*v.y;
        float f=fbm(vec2(p.x*3.2,p.y*2.4-time*2.1)); float w=(1.-p.y)*.62*smoothstep(0.,.13,p.y+.05);
        float a=smoothstep(w,w*.12,abs(p.x)-f*.16*p.y)*smoothstep(1.02,.35,p.y+f*.5-.1);
        vec3 c=mix(vec3(.9,.16,.02),vec3(1.,.5,.1),smoothstep(.15,.6,a)); c=mix(c,vec3(1.,.9,.55),smoothstep(.62,1.,a*(1.15-p.y)));
        gl_FragColor=vec4(c*1.25,a);
#include <colorspace_fragment>
}`,
  });
  const flame = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.45), flameM); flame.position.y = 0.78; fire.add(flame);
  const flame2 = new THREE.Mesh(flame.geometry, flameM); flame2.scale.set(0.62, 0.68, 1); flame2.position.set(0.05, 0.55, 0.06); fire.add(flame2);
  const [gc, gx] = canvas(128, 128); const gr = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,150,60,.6)'); gr.addColorStop(0.4, 'rgba(255,110,30,.2)'); gr.addColorStop(1, 'rgba(255,90,20,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.setScalar(4.2); glow.position.y = 0.7; fire.add(glow);
  const fireL = new THREE.PointLight('#FF8A2B', 16, 16, 1.7); fireL.position.set(0, 0.9, 0.1); fire.add(fireL);

  // ---- الشرار ----
  const E = low ? 26 : 70; const ep = new Float32Array(E * 3); const el = new Float32Array(E); const ev = [];
  const born = (i, first) => {
    ep[i * 3] = (r() - 0.5) * 0.35; ep[i * 3 + 1] = 0.3 + (first ? r() * 2.6 : 0); ep[i * 3 + 2] = (r() - 0.5) * 0.3;
    ev[i] = { y: 0.6 + r() * 1.1, x: (r() - 0.5) * 0.3, w: r() * 9, l: 1.4 + r() * 2.2, a: first ? r() * 2 : 0 };
  };
  for (let i = 0; i < E; i++) born(i, true);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3)); eg.setAttribute('life', new THREE.BufferAttribute(el, 1));
  const embers = new THREE.Points(eg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: starU.px },
    vertexShader: 'attribute float life; varying float l; uniform float px; void main(){ l=life; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=px*(24.*life+5.)/-p.z; }',
    fragmentShader: 'varying float l; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(1.,.45+l*.4,.12+l*.2,smoothstep(.5,.0,d)*l); }',
  }));
  embers.frustumCulled = false; fire.add(embers);

  // ---- دلة القهوة ----
  const brass = new THREE.MeshStandardMaterial({ color: '#D9A441', roughness: 0.32, metalness: 0.75 });
  const dallah = new THREE.Group();
  const prof = [[0.001, 0], [0.13, 0], [0.15, 0.04], [0.145, 0.12], [0.075, 0.22], [0.07, 0.27], [0.1, 0.31], [0.092, 0.34], [0.03, 0.41], [0.012, 0.44], [0.022, 0.47], [0.001, 0.5]].map((p) => new THREE.Vector2(...p));
  dallah.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 18), brass));
  const spout = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.07, 0.2, 0], [0.2, 0.28, 0], [0.29, 0.31, 0], [0.31, 0.26, 0]].map((p) => new THREE.Vector3(...p))), 12, 0.022, 6), brass);
  const hand = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.015, 6, 16, Math.PI * 1.1), brass); hand.position.set(-0.11, 0.21, 0); hand.rotation.z = Math.PI * 0.45;
  dallah.add(spout, hand); dallah.position.set(0.72, 0, 0.5); dallah.scale.setScalar(1.05); fire.add(dallah);

  // ---- الإضاءة ----
  const hemi = new THREE.HemisphereLight('#3b5f86', '#3a2413', 0.9); scene.add(hemi);
  const hemiC = mixColor('#4a6f98', '#ffd9a8');
  const sun = new THREE.DirectionalLight('#FFB066', 0); sun.position.set(-2, 3.4, -9); scene.add(sun);
  const fill = new THREE.DirectionalLight('#ffd2a0', 0); fill.position.set(2, 5, 9); scene.add(fill);

  return {
    scene, camera,
    resize(aspect, px) {
      camera.aspect = aspect; camera.fov = aspect < 0.8 ? 52 : 42; starU.px.value = px; camera.updateProjectionMatrix();
    },
    update(t, dt, { day, tx, ty, low: isLow }) {
      skyU.day.value = day; skyU.time.value = t;
      const wide = camera.aspect > 0.8;
      camera.position.set(Math.sin(t * 0.09) * 0.22 + ty * 0.5, 1.75 - tx * 0.22, wide ? 8.4 : 10.4);
      camera.lookAt(0, wide ? 1.9 : 2.35, -2);
      sand.material.color.copy(sandC(day)); scene.fog.color.copy(fogC(day));
      moonMat.opacity = 1 - day; moon.visible = day < 0.98; moon.position.y = 25.5 + day * 12;
      hemi.intensity = 0.95 + day * 1.5; hemi.color.copy(hemiC(day)); sun.intensity = day * 3.2; fill.intensity = day * 0.9;
      const fl = 0.82 + Math.sin(t * 9.1) * 0.07 + Math.sin(t * 15.7 + 1) * 0.06 + Math.sin(t * 4.3) * 0.08;
      fireL.intensity = (17 - day * 9) * fl; glow.material.opacity = (0.95 - day * 0.45) * fl; lamp.intensity = 3.4 - day * 2;
      flame.lookAt(camera.position.x, 0.78, camera.position.z); flame2.quaternion.copy(flame.quaternion);
      if (!isLow || Math.random() < 0.6) {
        for (let i = 0; i < E; i++) {
          const v = ev[i]; v.a += dt;
          if (v.a > v.l) { born(i, false); }
          ep[i * 3] += (v.x + Math.sin(t * 2.2 + v.w) * 0.22) * dt; ep[i * 3 + 1] += v.y * dt;
          el[i] = Math.max(0, 1 - ev[i].a / ev[i].l);
        }
        eg.attributes.position.needsUpdate = true; eg.attributes.life.needsUpdate = true;
      }
    },
  };
}
