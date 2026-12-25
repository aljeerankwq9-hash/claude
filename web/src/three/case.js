// ملف القضية: لوح تحقيق فيه بولارويدات معلقة تتأرجح مع الإمالة، وخيط أحمر يربطها.
import * as THREE from 'three';
import { FONT, canvas, kraft, rng } from './art.js';
import { mixColor, tex } from './kit.js';

function felt() {
  const [c, g] = canvas(1024, 1024); const r = rng(5);
  g.fillStyle = '#3B4049'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    const x = r() * 1024; const y = r() * 1024; const a = r() * 6.3; const l = 3 + r() * 9;
    g.strokeStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.07})` : `rgba(0,0,0,${r() * 0.16})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return c;
}

function polaroid(seed, name) {
  const [c, g] = canvas(300, 360); const r = rng(seed);
  g.fillStyle = '#F7F1E3'; g.fillRect(0, 0, 300, 360);
  const b = g.createLinearGradient(0, 20, 0, 280); b.addColorStop(0, ['#59616C', '#6A5B4C', '#4C5A58'][seed % 3]); b.addColorStop(1, '#23272D');
  g.fillStyle = b; g.fillRect(20, 20, 260, 260);
  // خيال شخص
  g.save(); g.beginPath(); g.rect(20, 20, 260, 260); g.clip(); g.fillStyle = '#15181C';
  g.beginPath(); g.ellipse(150, 142, 47, 58, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(150, 292, 104, 86, 0, 0, 7); g.fill();
  if (seed % 2) { // غترة
    g.beginPath(); g.moveTo(97, 130); g.quadraticCurveTo(150, 46, 203, 130); g.lineTo(222, 226); g.lineTo(182, 214); g.lineTo(150, 236); g.lineTo(118, 214); g.lineTo(78, 226); g.fill();
    g.strokeStyle = '#3a4048'; g.lineWidth = 7; g.beginPath(); g.ellipse(150, 104, 50, 13, 0, Math.PI, 0); g.stroke();
  }
  g.restore();
  g.fillStyle = '#E8DFC9'; g.font = `900 124px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('؟', 150, 158);
  g.fillStyle = '#2B2F36'; g.font = `800 34px ${FONT}`; g.fillText(name, 150, 318);
  g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(20, 20); g.lineTo(170 + r() * 40, 20); g.lineTo(20, 210); g.fill();
  return c;
}

function clipping(title, seed) {
  const [c, g] = canvas(420, 520); const r = rng(seed);
  g.fillStyle = '#DDD2B8'; g.fillRect(0, 0, 420, 520);
  g.fillStyle = '#23262B'; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `600 22px ${FONT}`; g.fillText('جريدة الفريج', 210, 40); g.fillRect(24, 54, 372, 3);
  let s = 56; do { g.font = `900 ${s}px ${FONT}`; s -= 3; } while (g.measureText(title).width > 372);
  g.fillText(title, 210, 124);
  g.fillStyle = 'rgba(35,38,43,.5)'; g.fillRect(24, 150, 176, 150);
  g.fillStyle = 'rgba(35,38,43,.42)';
  for (let y = 158; y < 500; y += 17) { const w = 150 + r() * 26; g.fillRect(396 - w, y, w, 6); if (y > 310) g.fillRect(200 - w, y, w, 6); }
  return c;
}

function folder() {
  const [c, g] = canvas(600, 460);
  kraft(g, 0, 0, 600, 460, '#D9B98A', 8);
  g.fillStyle = 'rgba(80,48,18,.3)'; g.fillRect(0, 0, 600, 5); g.fillRect(0, 0, 5, 460);
  g.save(); g.translate(300, 240); g.rotate(-0.14); g.strokeStyle = g.fillStyle = '#D7261E'; g.lineWidth = 11; g.strokeRect(-228, -76, 456, 152);
  g.lineWidth = 4; g.strokeRect(-213, -61, 426, 122);
  g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 92px ${FONT}`; g.fillText('سري للغاية', 0, 4); g.restore();
  return c;
}

function map() {
  const [c, g] = canvas(560, 560); const r = rng(77);
  g.fillStyle = '#C9C2AC'; g.fillRect(0, 0, 560, 560);
  g.fillStyle = '#B4AB91';
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (r() > 0.14) g.fillRect(x * 94 + 9, y * 94 + 9, 76 * (0.7 + r() * 0.3), 76 * (0.7 + r() * 0.3));
  g.strokeStyle = '#8FA0A6'; g.lineWidth = 22; g.beginPath(); g.moveTo(-10, 430); g.bezierCurveTo(180, 330, 300, 540, 580, 320); g.stroke();
  g.strokeStyle = '#D7261E'; g.lineWidth = 7; g.beginPath(); g.ellipse(330, 214, 62, 54, 0.3, 0.2, 6.7); g.stroke();
  g.beginPath(); g.moveTo(118, 118); g.lineTo(166, 166); g.moveTo(166, 118); g.lineTo(118, 166); g.stroke();
  return c;
}

export function makeCase({ low }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#1a1d22');
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(24, 18), new THREE.MeshStandardMaterial({ map: tex(felt(), { repeat: [4, 3] }), roughness: 1 }));
  scene.add(board);

  const [sc, sx] = canvas(64, 64); sx.filter = 'blur(6px)'; sx.fillStyle = '#000'; sx.fillRect(12, 12, 40, 40);
  const shTex = tex(sc);
  const swing = []; const pins = {};
  const pinM = new THREE.MeshPhysicalMaterial({ color: '#D7261E', roughness: 0.3, clearcoat: 1 });
  const pinG = new THREE.SphereGeometry(0.075, 14, 10); const needle = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5);

  const hang = (id, tx, w, h, x, y, rot, { free = true, pin = true, z = 0.03 } = {}) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, z);
    const paper = new THREE.Group(); pivot.add(paper); paper.rotation.z = rot;
    const geo = new THREE.PlaneGeometry(w, h, 6, 8); const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = 0.5 - p.getY(i) / h; p.setZ(i, v * v * 0.09 + Math.abs(p.getX(i) / w) ** 2 * 0.05 * v); }
    geo.computeVertexNormals();
    const oy = -h / 2 + (pin ? 0.13 : h / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex(tx), roughness: 0.75, side: THREE.DoubleSide })); m.position.set(0, oy, 0.02);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.42, h * 1.42), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, opacity: 0.55, depthWrite: false })); s.position.set(0.07, oy - 0.1, -0.015);
    paper.add(s, m); scene.add(pivot);
    if (pin) {
      const pg = new THREE.Group(); const b = new THREE.Mesh(pinG, pinM); b.position.z = 0.2; const n = new THREE.Mesh(needle, pinM); n.rotation.x = Math.PI / 2; n.position.z = 0.1;
      pg.add(b, n); pg.position.set(x, y, z); scene.add(pg); pins[id] = new THREE.Vector3(x, y, z + 0.15);
    }
    if (free) swing.push({ g: paper, base: rot, a: 0, v: 0, s: swing.length * 1.9, len: 0.7 + h * 0.4 });
  };

  hang('map', map(), 2.1, 2.1, -1.1, 5.0, 0.05, { free: false, z: 0.01 });
  hang('n1', clipping('اختفاء غامض بالفريج', 3), 1.4, 1.74, 1.2, 4.95, -0.06, { z: 0.02 });
  hang('folder', folder(), 2.1, 1.6, 0.85, -2.45, 0.09, { free: false, z: 0.012 });
  hang('n2', clipping('منو بينهم؟', 9), 1.2, 1.5, -1.6, -2.5, -0.08, { z: 0.02 });
  const P = [['a', -1.35, 2.15, -0.07, 'مشتبه 1'], ['b', 0.15, 2.5, 0.04, 'مشتبه 2'], ['c', 1.5, 1.95, 0.08, 'مشتبه 3'], ['d', -1.5, 0.35, 0.06, 'مشتبه 4'],
    ['e', 0.05, 0.65, -0.05, 'مجهول'], ['f', 1.45, 0.15, -0.08, 'مشتبه 6'], ['g', -1.3, -1.2, -0.04, 'مشتبه 7'], ['h', 0.2, -1.05, 0.06, 'مشتبه 8'], ['i', 1.6, -1.35, 0.03, 'مشتبه 9'],
    ['j', -3.2, 1.3, 0.05, 'مشتبه 10'], ['k', 3.2, 1.2, -0.05, 'مشتبه 11'], ['l', -3.3, -0.8, -0.07, 'مشتبه 12'], ['m', 3.3, -0.7, 0.07, 'مشتبه 13']];
  P.forEach(([id, x, y, rot, n], i) => hang(id, polaroid(i + 1, n), 1.08, 1.3, x, y, rot, { z: 0.07 }));

  const strM = new THREE.MeshStandardMaterial({ color: '#C4171B', roughness: 0.6 });
  const tie = (a, b) => {
    const A = pins[a]; const B = pins[b]; const mid = A.clone().lerp(B, 0.5); mid.y -= A.distanceTo(B) * 0.05; mid.z += 0.03;
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, mid, B), 16, 0.013, 5), strM));
  };
  [['map', 'a'], ['a', 'b'], ['b', 'n1'], ['b', 'c'], ['a', 'e'], ['c', 'e'], ['d', 'e'], ['e', 'f'], ['d', 'g'], ['e', 'h'], ['f', 'i'], ['g', 'n2'], ['h', 'folder'], ['i', 'folder'], ['a', 'j'], ['c', 'k'], ['d', 'l'], ['f', 'm']].forEach(([a, b]) => tie(a, b));

  const lamp = new THREE.SpotLight('#FFE2B8', 90, 26, 0.6, 0.85, 1.6); lamp.position.set(0, 5.4, 7); lamp.target.position.set(0, 0.6, 0); scene.add(lamp, lamp.target);
  const amb = new THREE.AmbientLight('#9fb0c8', 0.35); scene.add(amb);
  const ambC = mixColor('#8fa3c0', '#fff2dc');
  const win = new THREE.DirectionalLight('#FFF0D2', 0); win.position.set(-4, 4, 7); scene.add(win);
  // ظل ستارة الشباك بالنهار
  const [bc, bx] = canvas(256, 256); bx.filter = 'blur(3px)'; bx.fillStyle = '#1d130a'; for (let y = 0; y < 256; y += 32) bx.fillRect(-8, y, 272, 13);
  const blind = new THREE.Mesh(new THREE.PlaneGeometry(26, 20), new THREE.MeshBasicMaterial({ map: tex(bc, { repeat: [1, 2] }), transparent: true, opacity: 0, depthWrite: false })); blind.position.z = 0.4; blind.rotation.z = -0.2; scene.add(blind);

  let pty = 0;
  return {
    scene, camera,
    resize(aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); },
    update(t, dt, { day, tx, ty }) {
      const z = camera.aspect < 0.8 ? 12 : 8;
      camera.position.set(Math.sin(t * 0.11) * 0.2 + ty * 0.65, 0.75 + Math.cos(t * 0.13) * 0.12 - tx * 0.45, z);
      camera.lookAt(ty * 0.15, 0.7, 0);
      const push = (ty - pty) / Math.max(dt, 0.001); pty = ty;
      for (const s of swing) {
        // بندول بسيط: يتأثر بميلان التلفون
        const target = ty * 0.17 + Math.sin(t * 0.8 + s.s) * 0.018;
        s.v += ((target - s.a) * 26 / s.len + push * 0.05 - s.v * 1.7) * dt; s.a += s.v * dt;
        s.g.rotation.z = s.base + s.a; s.g.rotation.x = Math.sin(t * 0.7 + s.s) * 0.02 - Math.abs(tx) * 0.05;
      }
      lamp.intensity = 150 - day * 90; lamp.target.position.x = Math.sin(t * 0.55) * 0.55 * (1 - day);
      amb.intensity = 0.3 + day * 1.5; amb.color.copy(ambC(day)); win.intensity = day * 1.5; blind.material.opacity = day * 0.3;
    },
  };
}
