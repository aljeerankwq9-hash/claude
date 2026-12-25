// كل الرسم ثنائي الأبعاد اللي ينلف على مجسمات 3D: نقشة السدو، رسمات الأدوار، ووجوه الكروت.

export const FONT = '"Cairo Variable", Cairo, sans-serif';
export const CARD_W = 1024;
export const CARD_H = 1434;

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

/** عشوائي ثابت عشان الرسم ما يتغير كل مرة */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const poly = (g, pts, fill) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};

export const SADU = { red: '#A61E1A', black: '#17110F', white: '#F2E6CE' };

/** شريط سدو أفقي. u = عرض الوحدة المتكررة. */
export function saduBand(g, x, y, w, h, u = h, pal = SADU) {
  const n = Math.max(1, Math.round(w / u));
  u = w / n;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = pal.red; g.fillRect(x, y, w, h);
  const edge = h * 0.17;
  for (const top of [true, false]) {
    const y0 = top ? y : y + h;
    const s = top ? 1 : -1;
    g.fillStyle = pal.black; g.fillRect(x, top ? y : y + h - edge, w, edge);
    // أسنان بيضا داخل الخط الأسود
    const teeth = n * 4; const tw = w / teeth;
    for (let i = 0; i < teeth; i++) {
      const tx = x + i * tw;
      poly(g, [[tx, y0 + s * edge], [tx + tw / 2, y0 + s * edge * 0.3], [tx + tw, y0 + s * edge]], pal.white);
    }
    g.fillStyle = pal.black; g.fillRect(x, y0 + s * edge - (top ? 0 : h * 0.03), w, h * 0.03);
  }
  const cy = y + h / 2; const r = h / 2 - edge - h * 0.05;
  for (let i = 0; i < n; i++) {
    const cx = x + (i + 0.5) * u; const rx = Math.min(u * 0.44, r * 1.25);
    const dia = (k, f) => poly(g, [[cx - rx * k, cy], [cx, cy - r * k], [cx + rx * k, cy], [cx, cy + r * k]], f);
    dia(1, pal.black); dia(0.74, pal.white); dia(0.46, pal.red); dia(0.2, pal.black);
    // مثلثات بين المعينات
    const ex = x + i * u; const k = u * 0.17;
    poly(g, [[ex - k, cy - r], [ex + k, cy - r], [ex, cy - r * 0.25]], pal.black);
    poly(g, [[ex - k, cy + r], [ex + k, cy + r], [ex, cy + r * 0.25]], pal.black);
  }
  const k = u * 0.17;
  poly(g, [[x + w - k, cy - r], [x + w + k, cy - r], [x + w, cy - r * 0.25]], pal.black);
  poly(g, [[x + w - k, cy + r], [x + w + k, cy + r], [x + w, cy + r * 0.25]], pal.black);
  g.restore();
}

function grain(g, w, h, amount, seed = 7, dark = '0,0,0', light = '255,255,255') {
  const r = rng(seed);
  for (let i = 0; i < (w * h) / 420; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? dark : light},${r() * amount})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5);
  }
}

export function kraft(g, x, y, w, h, base = '#D9B98A', seed = 3) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x, y, w, h);
  const r = rng(seed);
  for (let i = 0; i < (w * h) / 1500; i++) {
    const px = x + r() * w; const py = y + r() * h; const a = r() * Math.PI; const l = 6 + r() * 22;
    g.strokeStyle = r() > 0.45 ? `rgba(90,58,24,${0.05 + r() * 0.12})` : `rgba(255,240,212,${0.05 + r() * 0.14})`;
    g.lineWidth = 0.8 + r();
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke();
  }
  g.restore();
}

// ---------- رسمات الأدوار: داخل مربع من -100 إلى 100 ----------
// p = { fill, shade, accent, line, light }
const P = (d) => new Path2D(d);
const HAT = {
  crown: P('M-54 20C-60-22-50-66-28-72c13-4 20 9 28 9s15-13 28-9c22 6 32 50 26 92Z'),
  shade: P('M12-61c6-3 10-13 16-11 22 6 32 50 26 92L20 26C30-4 26-40 12-61Z'),
  band: P('M-56-8Q0 14 56-8L54 21Q0 42-54 21Z'),
  brim: P('M-108 12C-84-2-62 8-54 14Q0 38 54 14C62 8 84-2 108 12 98 46 42 60 0 60S-98 46-108 12Z'),
  under: P('M-108 12C-98 46-42 60 0 60S98 46 108 12C92 36 42 47 0 47S-92 36-108 12Z'),
};

const ICONS = {
  mafia(g, p) {
    g.fillStyle = p.fill; g.fill(HAT.crown);
    g.fillStyle = p.shade; g.fill(HAT.shade);
    g.fillStyle = p.accent; g.fill(HAT.band);
    g.fillStyle = p.fill; g.fill(HAT.brim);
    g.fillStyle = p.shade; g.fill(HAT.under);
  },
  doctor(g, p) {
    g.strokeStyle = p.shade; g.lineWidth = 11; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-32, -36); g.bezierCurveTo(-32, -74, 32, -74, 32, -36); g.stroke();
    g.fillStyle = p.fill; g.beginPath(); g.roundRect(-84, -38, 168, 112, [26, 26, 14, 14]); g.fill();
    g.fillStyle = p.shade; g.beginPath(); g.roundRect(-84, 52, 168, 22, [0, 0, 14, 14]); g.fill();
    g.fillRect(-84, -8, 168, 6);
    g.fillStyle = p.light; g.beginPath(); g.arc(0, 18, 38, 0, 7); g.fill();
    g.fillStyle = p.accent; g.fillRect(-8, -7, 16, 50); g.fillRect(-25, 10, 50, 16);
    g.fillStyle = p.light;
    for (const x of [-56, 44]) { g.beginPath(); g.roundRect(x, -15, 12, 20, 3); g.fill(); }
  },
  detective(g, p) {
    g.save(); g.rotate(-0.78);
    g.fillStyle = p.shade; g.beginPath(); g.roundRect(-9, 38, 18, 22, 3); g.fill();
    g.fillStyle = p.accent; g.beginPath(); g.roundRect(-13, 54, 26, 62, 11); g.fill();
    g.restore();
    const cx = -20; const cy = -20;
    g.fillStyle = p.light; g.beginPath(); g.arc(cx, cy, 56, 0, 7); g.fill();
    g.strokeStyle = p.line; g.lineWidth = 5; g.lineCap = 'round';
    // بصمة
    for (let i = 0; i < 5; i++) {
      const r = 8 + i * 9;
      g.beginPath(); g.ellipse(cx, cy + 6, r * 0.78, r, 0, Math.PI * (0.92 - i * 0.03), Math.PI * (2.12 + i * 0.05)); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.76, cy + 10); g.quadraticCurveTo(cx - r * 0.8, cy + 24, cx - r * 0.95, cy + 34 - i * 3); g.stroke();
    }
    g.strokeStyle = p.fill; g.lineWidth = 15; g.beginPath(); g.arc(cx, cy, 60, 0, 7); g.stroke();
    g.strokeStyle = p.shade; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, 53, 0.3, 2.2); g.stroke();
  },
  citizen(g, p) {
    // بيت الفريج: بادقير وباب
    g.fillStyle = p.shade; g.fillRect(28, -88, 42, 74);
    g.fillStyle = p.fill; g.fillRect(24, -94, 50, 11);
    g.fillStyle = p.light; for (const x of [35, 47, 59]) g.fillRect(x - 3, -74, 6, 34);
    g.fillStyle = p.fill; g.fillRect(-84, -28, 168, 102);
    for (let x = -84; x < 80; x += 28) g.fillRect(x, -40, 16, 14);
    g.fillStyle = p.shade; g.fillRect(-84, -14, 168, 5); g.fillRect(-92, 72, 184, 8);
    const arch = (x, y, w, h, f) => {
      g.fillStyle = f; g.beginPath(); g.moveTo(x - w, y + h); g.lineTo(x - w, y);
      g.arc(x, y, w, Math.PI, 0); g.lineTo(x + w, y + h); g.fill();
    };
    arch(0, 30, 25, 42, p.shade); arch(0, 32, 19, 40, p.accent);
    g.fillStyle = p.light; g.beginPath(); g.arc(10, 52, 3.2, 0, 7); g.fill();
    arch(-55, 18, 12, 20, p.light); arch(55, 18, 12, 20, p.light);
    g.fillStyle = p.shade;
    for (const x of [-55, 55]) { g.fillRect(x - 1.5, 6, 3, 32); g.fillRect(x - 12, 22, 24, 3); }
  },
  custom(g, p, role) {
    const star = (r, f, rot = 0) => {
      g.save(); g.rotate(rot); g.fillStyle = f;
      g.fillRect(-r, -r, r * 2, r * 2); g.rotate(Math.PI / 4); g.fillRect(-r, -r, r * 2, r * 2); g.restore();
    };
    star(68, p.fill); star(55, p.shade); star(49, p.light);
    g.fillStyle = p.accent; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 84px ${FONT}`;
    g.fillText([...role.name.replace(/^ال/, '')][0] || '؟', 0, 2);
  },
};

export function drawIcon(g, role, cx, cy, size, pal) {
  g.save();
  g.translate(cx, cy);
  g.scale(size / 200, size / 200);
  g.direction = 'rtl';
  (ICONS[role.key] || ICONS.citizen)(g, pal, role);
  g.restore();
}

// ---------- نصوص ----------
function wrap(g, text, max) {
  const lines = [];
  let cur = '';
  for (const w of text.split(' ')) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fit(g, text, weight, size, max) {
  do { g.font = `${weight} ${size}px ${FONT}`; size -= 6; } while (g.measureText(text).width > max && size > 40);
}

function para(g, text, { x, y, max, size, lh = 1.6, weight = 600, lines: cap = 5 }) {
  g.font = `${weight} ${size}px ${FONT}`;
  let lines = wrap(g, text, max);
  while (lines.length > cap && size > 30) {
    size -= 3; g.font = `${weight} ${size}px ${FONT}`; lines = wrap(g, text, max);
  }
  lines.forEach((l, i) => g.fillText(l, x, y + i * size * lh));
}

const teamName = (role) => (role.team === 'mafia' ? 'مع المافيا' : 'مع الأهالي');

function stamp(g, text, cx, cy, size, rot, color = '#D7261E', seed = 5) {
  const [c, k] = canvas(900, 420);
  k.direction = 'rtl'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.translate(450, 210);
  k.font = `900 ${size}px ${FONT}`;
  const w = k.measureText(text).width + size * 0.7; const h = size * 1.45;
  k.strokeStyle = k.fillStyle = color;
  k.lineWidth = size * 0.09; k.strokeRect(-w / 2, -h / 2, w, h);
  k.lineWidth = size * 0.03; k.strokeRect(-w / 2 + size * 0.11, -h / 2 + size * 0.11, w - size * 0.22, h - size * 0.22);
  k.fillText(text, 0, size * 0.04);
  // تآكل الحبر
  k.globalCompositeOperation = 'destination-out';
  const r = rng(seed);
  for (let i = 0; i < 1500; i++) {
    k.fillStyle = `rgba(0,0,0,${r() * 0.8})`;
    k.beginPath(); k.arc((r() - 0.5) * 900, (r() - 0.5) * 420, r() * 2.6, 0, 7); k.fill();
  }
  g.save(); g.translate(cx, cy); g.rotate(rot); g.globalAlpha = 0.92;
  g.drawImage(c, -450, -210); g.restore();
}

// ---------- وجوه الكروت ----------
const FACES = {
  camp: {
    front(g, role, name) {
      const W = CARD_W; const H = CARD_H; const f = 92;
      g.fillStyle = '#F6E8CB'; g.fillRect(0, 0, W, H);
      const vg = g.createRadialGradient(W / 2, H * 0.4, 200, W / 2, H / 2, 900);
      vg.addColorStop(0, 'rgba(255,250,235,.8)'); vg.addColorStop(1, 'rgba(196,150,88,.38)');
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
      grain(g, W, H, 0.07, 11, '120,80,30');
      saduFrame(g, W, H, f);
      g.strokeStyle = '#5B3317'; g.lineWidth = 4; g.strokeRect(f + 22, f + 22, W - 2 * f - 44, H - 2 * f - 44);
      g.lineWidth = 2; g.strokeRect(f + 32, f + 32, W - 2 * f - 64, H - 2 * f - 64);
      // قرص الرمل ورا الرسمة
      g.fillStyle = '#E9B77A'; g.beginPath(); g.arc(W / 2, 500, 246, 0, 7); g.fill();
      g.strokeStyle = '#B9793A'; g.lineWidth = 5; g.beginPath(); g.arc(W / 2, 500, 262, 0, 7); g.stroke();
      const bad = role.team === 'mafia';
      drawIcon(g, role, W / 2, 506, 400, bad
        ? { fill: '#6B4022', shade: '#4B2A14', accent: '#1F120A', light: '#F6E8CB', line: '#4B2A14' }
        : { fill: '#7A4A28', shade: '#4B2A14', accent: '#A61E1A', light: '#FBF1DB', line: '#7A4A28' });
      g.textAlign = 'center'; g.direction = 'rtl'; g.textBaseline = 'alphabetic';
      g.fillStyle = '#2E1A0E'; fit(g, role.name, 900, 164, W - 2 * f - 120); g.fillText(role.name, W / 2, 924);
      g.fillStyle = bad ? '#A61E1A' : '#7A4A28'; g.font = `800 44px ${FONT}`; g.fillText(teamName(role), W / 2, 1032);
      g.fillStyle = '#4A2E1B';
      para(g, role.desc, { x: W / 2, y: 1112, max: W - 2 * f - 130, size: 46, lines: 4 });
      if (name) ownerTag(g, name, W, 212, '#7A4A28');
    },
    back(g) {
      const W = CARD_W; const H = CARD_H;
      g.fillStyle = SADU.black; g.fillRect(0, 0, W, H);
      const rows = [96, 150, 66, 210, 66, 150, 96];
      const gap = (H - rows.reduce((a, b) => a + b)) / (rows.length - 1);
      let y = 0;
      rows.forEach((h, i) => {
        saduBand(g, 0, y, W, h, h * 1.05); y += h;
        if (i < rows.length - 1) {
          const s = gap / 9;
          for (let j = 0; j < 9; j++) { g.fillStyle = [SADU.black, SADU.red, SADU.black, SADU.white, SADU.black, SADU.white, SADU.black, SADU.red, SADU.black][j]; g.fillRect(0, y + j * s, W, s + 1); }
          y += gap;
        }
      });
      // خيوط النسيج
      g.globalAlpha = 0.16; g.strokeStyle = '#000'; g.lineWidth = 1;
      for (let x = 0; x < W; x += 5) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      g.globalAlpha = 1;
      const cx = W / 2; const cy = H / 2;
      const dia = (r, f) => poly(g, [[cx - r, cy], [cx, cy - r * 1.12], [cx + r, cy], [cx, cy + r * 1.12]], f);
      dia(338, SADU.black); dia(312, SADU.white); dia(292, SADU.black); dia(270, '#12263A');
      // هلال وخيمة
      g.fillStyle = '#F6E8CB'; g.beginPath(); g.arc(cx, cy - 96, 62, 0, 7); g.fill();
      g.fillStyle = '#12263A'; g.beginPath(); g.arc(cx + 26, cy - 110, 54, 0, 7); g.fill();
      g.fillStyle = '#17110F'; g.strokeStyle = '#E9B77A'; g.lineWidth = 6; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(cx - 168, cy + 92); g.lineTo(cx - 92, cy + 6); g.quadraticCurveTo(cx - 40, cy + 34, cx, cy - 8);
      g.quadraticCurveTo(cx + 40, cy + 34, cx + 92, cy + 6); g.lineTo(cx + 168, cy + 92); g.closePath(); g.fill(); g.stroke();
      saduBand(g, cx - 118, cy + 54, 236, 36, 34);
      const fl = g.createRadialGradient(cx, cy + 150, 4, cx, cy + 142, 62);
      fl.addColorStop(0, '#FFE3A0'); fl.addColorStop(0.5, '#FF8A2B'); fl.addColorStop(1, 'rgba(255,138,43,0)');
      g.fillStyle = fl; g.beginPath(); g.arc(cx, cy + 142, 62, 0, 7); g.fill();
    },
    edge: '#D9BE8E',
  },

  case: {
    front(g, role, name) {
      const W = CARD_W; const H = CARD_H; const bad = role.team === 'mafia';
      kraft(g, 0, 0, W, H, '#D9B98A', 21);
      // ورقة المحضر
      g.save(); g.shadowColor = 'rgba(40,22,6,.45)'; g.shadowBlur = 26; g.shadowOffsetY = 8;
      g.fillStyle = '#F4ECDC'; g.fillRect(64, 92, W - 128, H - 156); g.restore();
      grain(g, W, H, 0.05, 31, '90,60,30');
      g.textAlign = 'right'; g.direction = 'rtl'; g.textBaseline = 'alphabetic';
      g.fillStyle = '#2B2F36'; g.font = `900 46px ${FONT}`; g.fillText('محضر تحقيق', W - 118, 178);
      g.textAlign = 'left'; g.font = `600 34px ${FONT}`; g.fillText('الفريج', 118, 178);
      g.fillRect(118, 204, W - 236, 5);
      // بولارويد
      g.save(); g.translate(W / 2, 500); g.rotate(-0.045);
      g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 30; g.shadowOffsetY = 12;
      g.fillStyle = '#FFFDF6'; g.fillRect(-250, -252, 500, 540); g.shadowColor = 'transparent';
      const bg = g.createLinearGradient(0, -220, 0, 190);
      bg.addColorStop(0, '#5A616C'); bg.addColorStop(1, '#2B2F36');
      g.fillStyle = bg; g.fillRect(-220, -222, 440, 412);
      drawIcon(g, role, 0, -12, 344, { fill: '#D9B98A', shade: '#A98355', accent: '#D7261E', light: '#F4ECDC', line: '#6B4E2B' });
      g.fillStyle = '#2B2F36'; g.textAlign = 'center'; g.font = `800 48px ${FONT}`;
      g.fillText(name || 'المشتبه فيه', 0, 254);
      g.restore();
      paperclip(g, W / 2 - 70, 214);
      g.textAlign = 'center'; g.fillStyle = '#1C1F24';
      fit(g, role.name, 900, 158, W - 260); g.fillText(role.name, W / 2, 976);
      g.fillStyle = '#2B2F36'; para(g, role.desc, { x: W / 2, y: 1064, max: W - 270, size: 44, lh: 1.62, lines: 3 });
      g.strokeStyle = 'rgba(43,47,54,.22)'; g.lineWidth = 2;
      for (let y = 1082; y < 1330; y += 71) { g.beginPath(); g.moveTo(118, y); g.lineTo(W - 118, y); g.stroke(); }
      stamp(g, bad ? 'مافيا' : 'أهالي', 300, 1278, 96, -0.1, bad ? '#D7261E' : '#2E5A48', 9);
    },
    back(g) {
      const W = CARD_W; const H = CARD_H;
      kraft(g, 0, 0, W, H, '#C9A673', 41);
      g.fillStyle = 'rgba(70,42,14,.16)'; g.fillRect(0, 0, 34, H);
      kraft(g, 34, 118, W - 34, H - 118, '#D9B98A', 42);
      g.strokeStyle = 'rgba(80,48,18,.45)'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(34, H); g.lineTo(34, 118); g.lineTo(W, 118); g.stroke();
      g.fillStyle = '#F4ECDC'; g.save(); g.shadowColor = 'rgba(40,22,6,.35)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
      g.fillRect(200, 270, W - 366, 250); g.restore();
      g.strokeStyle = '#2B2F36'; g.lineWidth = 5; g.strokeRect(220, 290, W - 406, 210);
      g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#1C1F24';
      const cx = 200 + (W - 366) / 2;
      g.font = `900 104px ${FONT}`; g.fillText('ملف القضية', cx, 420);
      g.font = `600 40px ${FONT}`; g.fillText('مافيا الجيران', cx, 478);
      stamp(g, 'سري للغاية', W / 2 + 12, 860, 138, -0.17, '#D7261E', 13);
      // خيط الإغلاق
      g.strokeStyle = '#B5161A'; g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.moveTo(W / 2 + 16, 1112); g.bezierCurveTo(W / 2 + 90, 1160, W / 2 - 70, 1200, W / 2 + 16, 1262); g.stroke();
      for (const y of [1112, 1262]) {
        g.fillStyle = '#8E1512'; g.beginPath(); g.arc(W / 2 + 16, y, 40, 0, 7); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 3; g.beginPath(); g.arc(W / 2 + 16, y, 30, 0, 7); g.stroke();
        g.fillStyle = '#E9D9BC'; g.beginPath(); g.arc(W / 2 + 16, y, 9, 0, 7); g.fill();
      }
    },
    edge: '#B8935F',
  },

  simple: {
    front(g, role, name) {
      const W = CARD_W; const H = CARD_H;
      g.fillStyle = '#0B0B0B'; g.fillRect(0, 0, W, H);
      drawIcon(g, role, W / 2, 440, 560, { fill: '#FFFFFF', shade: '#C9C9C9', accent: '#E5221B', light: role.key === 'mafia' ? '#FFFFFF' : '#0B0B0B', line: '#FFFFFF' });
      g.textAlign = 'center'; g.direction = 'rtl'; g.textBaseline = 'alphabetic';
      g.fillStyle = '#FFFFFF'; fit(g, role.name, 1000, 250, W - 150); g.fillText(role.name, W / 2, 968);
      g.fillStyle = '#D0D0D0'; para(g, role.desc, { x: W / 2, y: 1084, max: W - 200, size: 47, weight: 500, lines: 4 });
      if (name) ownerTag(g, name, W, 128, '#FFFFFF');
      else { g.font = `700 42px ${FONT}`; g.fillStyle = '#8C8C8C'; g.fillText(teamName(role), W / 2, 128); }
    },
    back(g) {
      const W = CARD_W; const H = CARD_H;
      g.fillStyle = '#0B0B0B'; g.fillRect(0, 0, W, H);
      drawIcon(g, { key: 'mafia' }, W / 2, H / 2, 640, { fill: '#FFFFFF', shade: '#D2D2D2', accent: '#E5221B', light: '#fff', line: '#fff' });
    },
    edge: '#F2F2F2',
  },
};

function ownerTag(g, name, W, y, color) {
  g.fillStyle = color; g.textAlign = 'center'; g.direction = 'rtl';
  fit(g, name, 900, 72, W - 360); g.fillText(name, W / 2, y);
}

function saduFrame(g, W, H, f) {
  saduBand(g, f, 0, W - 2 * f, f, f);
  saduBand(g, f, H - f, W - 2 * f, f, f);
  for (const x of [0, W - f]) {
    g.save(); g.translate(x + f, f); g.rotate(Math.PI / 2); saduBand(g, 0, 0, H - 2 * f, f, f); g.restore();
  }
  for (const x of [0, W - f]) {
    for (const y of [0, H - f]) {
      g.fillStyle = SADU.black; g.fillRect(x, y, f, f);
      const c = [x + f / 2, y + f / 2];
      const d = (r, col) => poly(g, [[c[0] - r, c[1]], [c[0], c[1] - r], [c[0] + r, c[1]], [c[0], c[1] + r]], col);
      d(f * 0.4, SADU.white); d(f * 0.28, SADU.red); d(f * 0.12, SADU.black);
    }
  }
}

function paperclip(g, x, y) {
  g.save(); g.translate(x, y); g.rotate(0.12);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [c, w] of [['#5C636D', 13], ['#C6CCD4', 7]]) {
    g.strokeStyle = c; g.lineWidth = w;
    g.beginPath(); g.moveTo(-16, 62); g.lineTo(-16, -34); g.arc(0, -34, 16, Math.PI, 0); g.lineTo(16, 86);
    g.arc(-6, 86, 22, 0, Math.PI); g.lineTo(-28, -36); g.arc(0, -36, 28, Math.PI, 0); g.lineTo(28, 58); g.stroke();
  }
  g.restore();
}

/** وجه مختصر لشاشة النهاية: اسم اللاعب ودوره بخط ينقرا وهو صغير */
function compact(g, theme, role, name) {
  const W = CARD_W; const H = CARD_H; const bad = role.team === 'mafia';
  g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  if (theme === 'camp') {
    g.fillStyle = '#F6E8CB'; g.fillRect(0, 0, W, H); saduFrame(g, W, H, 110);
    g.fillStyle = bad ? '#A61E1A' : '#E9B77A'; g.beginPath(); g.arc(W / 2, 470, 262, 0, 7); g.fill();
    drawIcon(g, role, W / 2, 476, 420, bad ? { fill: '#F6E8CB', shade: '#D9BE8E', accent: '#1F120A', light: '#A61E1A', line: '#F6E8CB' }
      : { fill: '#6B4022', shade: '#4B2A14', accent: '#A61E1A', light: '#FBF1DB', line: '#6B4022' });
    g.fillStyle = '#2E1A0E';
  } else if (theme === 'case') {
    kraft(g, 0, 0, W, H, '#D9B98A', 21); g.fillStyle = '#FFFDF6'; g.fillRect(70, 80, W - 140, H - 160);
    g.fillStyle = bad ? '#7E1613' : '#3A4049'; g.fillRect(130, 140, W - 260, 640);
    drawIcon(g, role, W / 2, 462, 520, { fill: '#D9B98A', shade: '#A98355', accent: bad ? '#17191d' : '#D7261E', light: '#F4ECDC', line: '#6B4E2B' });
    g.fillStyle = '#1C1F24';
  } else {
    g.fillStyle = '#0B0B0B'; g.fillRect(0, 0, W, H);
    drawIcon(g, role, W / 2, 440, 640, { fill: '#FFFFFF', shade: '#C9C9C9', accent: '#E5221B', light: role.key === 'mafia' ? '#fff' : '#0B0B0B', line: '#fff' });
    g.fillStyle = '#FFFFFF';
  }
  const ink = g.fillStyle; const max = W - 290;
  fit(g, name, 900, 230, max); g.fillText(name, W / 2, 1010);
  g.fillStyle = bad ? { camp: '#A61E1A', case: '#D7261E', simple: '#FF4A42' }[theme] : ink;
  fit(g, role.name, 700, 150, max); g.fillText(role.name, W / 2, 1210);
}

/** يرجع كانفس لوجه الكرت. scale يصغره لشاشة النهاية. */
export function cardFace(theme, side, role, { scale = 1, name = null, small = false } = {}) {
  const [c, g] = canvas(Math.round(CARD_W * scale), Math.round(CARD_H * scale));
  g.scale(scale, scale);
  if (side === 'back') FACES[theme].back(g);
  else if (small) compact(g, theme, role, name);
  else FACES[theme].front(g, role, name);
  return c;
}
export const cardEdge = (theme) => FACES[theme].edge;

/** النص على الكانفس يحتاج الخط محمّل قبل */
export async function fontsReady() {
  try {
    await Promise.all([500, 700, 900].map((w) => document.fonts.load(`${w} 40px "Cairo Variable"`, 'مافيا الجيران؟')));
  } catch { /* نكمل بخط الجهاز */ }
}

export function saduTile(h = 40, u = 40, n = 4, pal) {
  const [c, g] = canvas(u * n * 2, h * 2);
  g.scale(2, 2);
  saduBand(g, 0, 0, u * n, h, u, pal);
  return c;
}
