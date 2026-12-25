import * as THREE from 'three';

export const tex = (c, { repeat = null, srgb = true } = {}) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};

export const mixColor = (a, b) => {
  const A = new THREE.Color(a); const B = new THREE.Color(b); const out = new THREE.Color();
  return (t) => out.copy(A).lerp(B, t);
};

/** سطح من دالة (u,v) => [x,y,z] */
export function surface(fn, nu, nv, uvScale = [1, 1]) {
  const g = new THREE.BufferGeometry(); const pos = []; const uv = []; const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu; const v = j / nv;
      pos.push(...fn(u, v)); uv.push(u * uvScale[0], v * uvScale[1]);
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i; const b = a + 1; const c = a + nu + 1; const d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function disposeAll(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) {
      for (const k of ['map', 'alphaMap']) m[k]?.dispose();
      m.dispose();
    }
  });
}
