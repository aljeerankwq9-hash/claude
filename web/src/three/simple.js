// أبيض وبسيط: قبعة 3D تدور ببطء، ودائرة حمرا وحدة.
import * as THREE from 'three';
import { mixColor, surface } from './kit.js';

function fedora() {
  const TAU = Math.PI * 2;
  const ring = (a, r) => [Math.sin(a) * r * 0.86, Math.cos(a) * r * 1.12];
  // انخفاض بالنص وقرصتين من قدام
  const top = (x, z) => 1.34 - 0.4 * Math.exp(-((x / 0.24) ** 2)) * (0.75 + 0.25 * z) + 0.05 * z;
  const crown = surface((u, v) => {
    const a = u * TAU;
    if (v < 0.62) {
      const h = v / 0.62; let r = 1 - 0.13 * h - 0.05 * Math.sin(h * Math.PI);
      const front = Math.max(0, Math.cos(a)) ** 1.5 * Math.abs(Math.sin(a)) * 1.9; r -= 0.2 * front * h * h;
      const [x, z] = ring(a, r); return [x, h * (top(x, z) - 0.09), z];
    }
    const k = (v - 0.62) / 0.38; const s = Math.cos(k * Math.PI / 2);
    const front = Math.max(0, Math.cos(a)) ** 1.5 * Math.abs(Math.sin(a)) * 1.9;
    const r = (0.87 - 0.2 * front) * (0.03 + 0.97 * s ** 0.8); const [x, z] = ring(a, r);
    return [x, top(x, z) - 0.09 * s ** 5, z];
  }, 96, 44);
  const brimY = (a, k) => 0.3 * k ** 1.7 * Math.sin(a) ** 2 - 0.1 * k * Math.cos(a) ** 2;
  const brim = (dy) => surface((u, v) => { const a = u * TAU; const [x, z] = ring(a, 0.97 + v * 0.86); return [x, brimY(a, v) + dy, z]; }, 96, 14);
  const edge = surface((u, v) => { const a = u * TAU; const [x, z] = ring(a, 1.83 + 0.012 * Math.sin(v * Math.PI)); return [x, brimY(a, 1) + 0.022 - v * 0.044, z]; }, 96, 4);
  const band = surface((u, v) => { const a = u * TAU; const h = 0.01 + v * 0.27; const [x, z] = ring(a, 1.016 - 0.13 * h * 0.75 - 0.05 * Math.sin(h * Math.PI)); return [x, h, z]; }, 96, 3);
  return { crown, brim, edge, band };
}

export function makeSimple() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#fff');
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60); camera.position.set(0, 0, 13);
  const bg = mixColor('#0a0a0a', '#ffffff');
  const felt = new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide });
  const red = new THREE.MeshStandardMaterial({ color: '#E5221B', roughness: 0.6, side: THREE.DoubleSide });
  const g = fedora(); const hat = new THREE.Group();
  hat.add(new THREE.Mesh(g.crown, felt), new THREE.Mesh(g.brim(0.022), felt), new THREE.Mesh(g.brim(-0.022), felt), new THREE.Mesh(g.edge, felt), new THREE.Mesh(g.band, red));
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.36), red); bow.position.set(0.86, 0.15, 0); hat.add(bow);
  const pivot = new THREE.Group(); pivot.add(hat); hat.position.y = -0.45; scene.add(pivot);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.MeshBasicMaterial({ color: '#E5221B', toneMapped: false })); dot.position.z = -4; scene.add(dot);
  scene.add(new THREE.HemisphereLight('#fff', '#999', 1.5));
  const key = new THREE.DirectionalLight('#fff', 2.6); key.position.set(-4, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight('#fff', 1.6); rim.position.set(5, 2, -4); scene.add(rim);

  const inkDay = new THREE.Color('#161616'); const inkNight = new THREE.Color('#f4f4f4'); const ink = new THREE.Color(); const redC = new THREE.Color('#E5221B');
  let p = 1; let big = 1; let sc = 1;
  return {
    scene, camera,
    resize(aspect) { camera.aspect = aspect; sc = Math.min(1, aspect / 0.52); camera.updateProjectionMatrix(); },
    update(t, dt, { day, tx, ty, presence, home }) {
      const k = Math.min(1, dt * 2.4); p += (presence - p) * k; big += ((home ? 1 : 0) - big) * k;
      const b = bg(day); scene.background.copy(b);
      ink.copy(inkNight).lerp(inkDay, day); const fade = 0.05 + 0.95 * p;
      felt.color.copy(b).lerp(ink, fade); red.color.copy(b).lerp(redC, fade * p); red.emissive.copy(b).multiplyScalar((1 - fade) * 0.8).lerp(redC, 0.12 * p);
      // لما تكون خلفية بس، تختفي الظلال عشان الكلام يكون واضح
      felt.emissive.copy(b).multiplyScalar((1 - fade) * 0.8); key.intensity = 0.5 + 2.1 * p; rim.intensity = 1.6 * p;
      hat.rotation.y = t * 0.32; pivot.rotation.set(0.34 + tx * 0.2 + Math.sin(t * 0.5) * 0.05, ty * 0.4, -0.1 + Math.sin(t * 0.4) * 0.03);
      pivot.scale.setScalar(sc * (0.72 + 0.02 * big)); pivot.position.set(0, big * -0.55 + (1 - big) * 0.2, 0);
      const s = sc * 2.12 * big; dot.scale.setScalar(Math.max(0.0001, s)); dot.visible = s > 0.02; dot.position.set(ty * -0.15, -0.72 + tx * 0.1, -4);
    },
  };
}
