/**
 * Zero-dependency deterministic generator for Orbit Snap Alpha 1.2 brand assets:
 * - Android legacy & adaptive raster mipmaps (mdpi..xxxhdpi)
 * - Android portrait & landscape splash screens
 * - Web/PWA icons (icon-192.png, icon-512.png)
 * - High-resolution Basil review preview sheet (adaptive shapes, monochrome themed, splash prototype)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const PUBLIC_ICONS = path.join(ROOT, 'public', 'icons');
const ARTIFACT_PREVIEW = process.argv[2] || path.join(ROOT, 'docs', 'brand-preview-alpha-1.2.png');

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Minimal spec-compliant RGBA PNG encoder */
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(crcBuf), 0);
    return Buffer.concat([len, t, data, crc]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCanvas(w, h) {
  return { w, h, buf: Buffer.alloc(w * h * 4) };
}

function blendPixel(buf, idx, r, g, b, a) {
  if (a <= 0.001) return;
  const alpha = clamp(a, 0, 1);
  const inv = 1 - alpha;
  const dstA = buf[idx + 3] / 255;
  const outA = alpha + dstA * inv;
  if (outA <= 0.0001) return;
  buf[idx] = Math.round(clamp((r * alpha + buf[idx] * dstA * inv) / outA, 0, 255));
  buf[idx + 1] = Math.round(clamp((g * alpha + buf[idx + 1] * dstA * inv) / outA, 0, 255));
  buf[idx + 2] = Math.round(clamp((b * alpha + buf[idx + 2] * dstA * inv) / outA, 0, 255));
  buf[idx + 3] = Math.round(clamp(outA * 255, 0, 255));
}

function addPixel(buf, idx, r, g, b, a) {
  if (a <= 0.001) return;
  const alpha = clamp(a, 0, 1);
  buf[idx] = Math.min(255, Math.round(buf[idx] + r * alpha));
  buf[idx + 1] = Math.min(255, Math.round(buf[idx + 1] + g * alpha));
  buf[idx + 2] = Math.min(255, Math.round(buf[idx + 2] + b * alpha));
  buf[idx + 3] = Math.min(255, Math.max(buf[idx + 3], Math.round(alpha * 255)));
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const l2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / l2, 0, 1);
  const projX = x1 + vx * t;
  const projY = y1 + vy * t;
  return { dist: Math.hypot(px - projX, py - projY), t };
}

/**
 * Evaluates the Orbit Snap emblem in normalized 0..108 coordinate space.
 * mode: 'full' | 'foreground' | 'monochrome'
 */
function sampleEmblem(u, v, mode, monoColor = [255, 255, 255]) {
  let r = 0, g = 0, b = 0, a = 0;

  if (mode === 'full') {
    // Deep space background gradient
    const diag = clamp((u + v) / 216, 0, 1);
    r = 9 - diag * 5;
    g = 13 - diag * 7;
    b = 36 - diag * 20;
    a = 1;

    // Cyan bottom-left nebula
    const dNc = Math.hypot(u - 32, v - 76) / 54;
    if (dNc < 1) {
      const w = (1 - dNc) * (1 - dNc) * 0.24;
      r += 56 * w; g += 242 * w; b += 255 * w;
    }
    // Magenta top-right nebula
    const dNm = Math.hypot(u - 76, v - 30) / 50;
    if (dNm < 1) {
      const w = (1 - dNm) * (1 - dNm) * 0.26;
      r += 255 * w; g += 62 * w; b += 242 * w;
    }
    // Distant crisp star glints
    const stars = [
      [21, 24, 1.3, 0.7],
      [87, 78, 1.2, 0.6],
      [25, 88, 1.0, 0.5],
      [89, 20, 1.1, 0.55],
      [50, 21, 0.9, 0.45],
      [79, 61, 0.95, 0.45],
    ];
    for (const [sx, sy, sr, sa] of stars) {
      const d = Math.hypot(u - sx, v - sy);
      if (d < sr + 1.2) {
        const w = (1 - smoothstep(sr * 0.3, sr + 0.9, d)) * sa;
        r += 210 * w; g += 235 * w; b += 255 * w;
      }
    }
  }

  if (mode === 'monochrome') {
    let cov = 0;
    // Origin ring with clean gap near top-right escape tangent
    const dO = Math.hypot(u - 40, v - 68);
    const angO = Math.atan2(v - 68, u - 40);
    const inGap = angO > -1.3 && angO < -0.52;
    if (!inGap) {
      cov = Math.max(cov, 1 - smoothstep(1.3, 2.2, Math.abs(dO - 16)));
    }
    // Escape tapered trail
    const seg = distToSegment(u, v, 37, 54.5, 59.5, 49);
    const trailW = 0.8 + seg.t * 2.4;
    cov = Math.max(cov, 1 - smoothstep(trailW - 0.5, trailW + 0.6, seg.dist));
    // Hero orb
    const dOrb = Math.hypot(u - 59.5, v - 49);
    cov = Math.max(cov, 1 - smoothstep(5.4, 6.4, dOrb));
    // Target magenta ring + bullseye
    const dT = Math.hypot(u - 71, v - 36);
    cov = Math.max(cov, 1 - smoothstep(1.1, 2.0, Math.abs(dT - 11.5)));
    cov = Math.max(cov, 1 - smoothstep(2.3, 3.2, dT));

    return [monoColor[0], monoColor[1], monoColor[2], clamp(cov, 0, 1)];
  }

  // Helper to composite glowing additive layers over transparent or opaque base
  function layer(lr, lg, lb, la) {
    if (la <= 0.001) return;
    if (mode === 'full') {
      r = Math.min(255, r + lr * la);
      g = Math.min(255, g + lg * la);
      b = Math.min(255, b + lb * la);
    } else {
      const inv = 1 - la;
      const outA = la + a * inv;
      if (outA > 0.0001) {
        r = (lr * la + r * a * inv) / outA;
        g = (lg * la + g * a * inv) / outA;
        b = (lb * la + b * a * inv) / outA;
        a = outA;
      }
    }
  }

  // 1. Origin cyan neon ring (40, 68) r=16
  const dOrig = Math.hypot(u - 40, v - 68);
  const origRingDist = Math.abs(dOrig - 16);
  const origHalo = Math.exp(-origRingDist * origRingDist / 16) * 0.42;
  layer(56, 242, 255, origHalo);
  const origCore = 1 - smoothstep(1.0, 2.0, origRingDist);
  layer(76, 246, 255, origCore * 0.96);
  const origCenter = (1 - smoothstep(1.8, 3.0, dOrig)) * 0.45;
  layer(56, 242, 255, origCenter);

  // 2. Destination magenta neon ring (71, 36) r=11.5
  const dTarg = Math.hypot(u - 71, v - 36);
  const targRingDist = Math.abs(dTarg - 11.5);
  const targHalo = Math.exp(-targRingDist * targRingDist / 14) * 0.48;
  layer(255, 62, 242, targHalo);
  const targCore = 1 - smoothstep(0.95, 1.9, targRingDist);
  layer(255, 102, 246, targCore * 0.98);
  // Bullseye glow
  const bullGlow = Math.exp(-(dTarg * dTarg) / 22) * 0.55;
  layer(255, 62, 242, bullGlow);
  const bullDot = 1 - smoothstep(1.8, 2.8, dTarg);
  layer(255, 224, 253, bullDot * 0.96);

  // 3. Slingshot escape trail from (35.5, 54.5) to (59.5, 49)
  const seg = distToSegment(u, v, 35.5, 54.5, 59.5, 49);
  const trailWidth = 0.7 + seg.t * 2.5;
  const trailGlow = Math.exp(-(seg.dist * seg.dist) / (trailWidth * trailWidth * 3.5)) * seg.t * 0.6;
  layer(56, 242, 255, trailGlow);
  const trailCore = (1 - smoothstep(trailWidth * 0.55, trailWidth * 1.1, seg.dist)) * (0.2 + seg.t * 0.8);
  layer(180 + seg.t * 75, 248, 255, trailCore * 0.92);

  // 4. Subtle forward trajectory spark towards magenta target
  const fwd = distToSegment(u, v, 61.5, 46.5, 67.5, 40.0);
  const fwdCore = (1 - smoothstep(0.55, 1.3, fwd.dist)) * 0.65;
  layer(255, 138, 248, fwdCore);

  // 5. Hero escaping Cyan Orb at (59.5, 49)
  const dOrb = Math.hypot(u - 59.5, v - 49);
  const orbBloom = Math.exp(-(dOrb * dOrb) / 48) * 0.85;
  layer(56, 242, 255, orbBloom);
  const orbBody = 1 - smoothstep(5.2, 6.4, dOrb);
  layer(56, 242, 255, orbBody);
  const orbHot = 1 - smoothstep(3.1, 4.3, dOrb);
  layer(255, 255, 255, orbHot);

  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), clamp(a, 0, 1)];
}

function renderIcon(size, mode, shape = 'square', monoColor = [255, 255, 255], bgFill = null) {
  const c = createCanvas(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      // Shape mask
      let mask = 1;
      if (shape === 'circle') {
        const d = Math.hypot(nx - 0.5, ny - 0.5);
        mask = 1 - smoothstep(0.492, 0.5, d);
      } else if (shape === 'squircle') {
        const ax = Math.abs(nx - 0.5) * 2;
        const ay = Math.abs(ny - 0.5) * 2;
        const p = Math.pow(ax, 4.4) + Math.pow(ay, 4.4);
        mask = 1 - smoothstep(0.95, 1.0, p);
      } else if (shape === 'rounded') {
        const r = 0.22;
        const qx = Math.max(Math.abs(nx - 0.5) - (0.5 - r), 0);
        const qy = Math.max(Math.abs(ny - 0.5) - (0.5 - r), 0);
        const d = Math.hypot(qx, qy);
        mask = 1 - smoothstep(r - 0.008, r, d);
      }
      if (mask <= 0.001) continue;

      const idx = (y * size + x) * 4;
      if (bgFill) {
        c.buf[idx] = bgFill[0];
        c.buf[idx + 1] = bgFill[1];
        c.buf[idx + 2] = bgFill[2];
        c.buf[idx + 3] = Math.round(mask * 255);
      }

      // When drawing cropped full-bleed shapes (adaptive safe zone is 72/108 = 0.667),
      // map square/circle/squircle slightly zoomed into the 72dp visible viewport just like Android launcher!
      const zoom = mode === 'foreground' ? 1.0 : shape === 'square' && !bgFill ? 0.84 : 0.74;
      const u = 54 + (nx - 0.5) * 108 * zoom;
      const v = 54 + (ny - 0.5) * 108 * zoom;
      const [r, g, b, a] = sampleEmblem(u, v, mode, monoColor);
      if (bgFill) {
        blendPixel(c.buf, idx, r, g, b, a * mask);
      } else {
        c.buf[idx] = Math.round(r);
        c.buf[idx + 1] = Math.round(g);
        c.buf[idx + 2] = Math.round(b);
        c.buf[idx + 3] = Math.round(a * mask * 255);
      }
    }
  }
  return c;
}

/** Tiny crisp 5x7 pixel-vector font for splash wordmark & preview captions */
const FONT_5X7 = {
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01111','10000','10000','10000','10000','10000','01111'],
  D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01111','10000','10000','10111','10001','10001','01110'],
  H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['01110','00100','00100','00100','00100','00100','01110'],
  K: ['10001','10010','10100','11000','10100','10010','10001'],
  L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'],
  V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','11011','10001'],
  X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '+': ['00000','00100','00100','11111','00100','00100','00000'],
  '.': ['00000','00000','00000','00000','00000','01100','01100'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
};

function drawText(canvas, text, cx, cy, scale, color) {
  const str = text.toUpperCase();
  const charW = 6 * scale;
  const totalW = str.length * charW - scale;
  const startX = Math.round(cx - totalW / 2);
  const startY = Math.round(cy - (7 * scale) / 2);

  for (let i = 0; i < str.length; i++) {
    const glyph = FONT_5X7[str[i]] || FONT_5X7[' '];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = startX + i * charW + gx * scale + sx;
            const py = startY + gy * scale + sy;
            if (px < 0 || px >= canvas.w || py < 0 || py >= canvas.h) continue;
            const idx = (py * canvas.w + px) * 4;
            blendPixel(canvas.buf, idx, color[0], color[1], color[2], color[3] ?? 1);
          }
        }
      }
    }
  }
}

function renderSplash(w, h) {
  const c = createCanvas(w, h);
  const minDim = Math.min(w, h);
  const emblemSize = Math.round(minDim * 0.44);
  const emblemCx = w * 0.5;
  const emblemCy = h * 0.44;

  // Deterministic starfield for dark space splash
  const stars = [];
  let s = 1337;
  for (let i = 0; i < 60; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const sx = (s / 4294967296) * w;
    s = (s * 1664525 + 1013904223) >>> 0;
    const sy = (s / 4294967296) * h;
    s = (s * 1664525 + 1013904223) >>> 0;
    const sr = 0.7 + (s / 4294967296) * 1.4;
    stars.push([sx, sy, sr]);
  }

  for (let y = 0; y < h; y++) {
    const ty = y / h;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      let r = 8 - ty * 3;
      let g = 11 - ty * 5;
      let b = 30 - ty * 14;

      // Subtle space nebula matching the emblem colors
      const dC = Math.hypot(x - w * 0.34, y - h * 0.54) / (minDim * 0.58);
      if (dC < 1) {
        const wC = (1 - dC) * (1 - dC) * 0.16;
        r += 56 * wC; g += 242 * wC; b += 255 * wC;
      }
      const dM = Math.hypot(x - w * 0.68, y - h * 0.34) / (minDim * 0.56);
      if (dM < 1) {
        const wM = (1 - dM) * (1 - dM) * 0.18;
        r += 255 * wM; g += 62 * wM; b += 242 * wM;
      }

      // Emblem centered cleanly
      const u = 54 + ((x - emblemCx) / emblemSize) * 84;
      const v = 54 + ((y - emblemCy) / emblemSize) * 84;
      if (u >= 6 && u <= 102 && v >= 6 && v <= 102) {
        const [er, eg, eb, ea] = sampleEmblem(u, v, 'foreground');
        if (ea > 0.001) {
          r = Math.min(255, r * (1 - ea * 0.35) + er * ea);
          g = Math.min(255, g * (1 - ea * 0.35) + eg * ea);
          b = Math.min(255, b * (1 - ea * 0.35) + eb * ea);
        }
      }

      c.buf[idx] = Math.round(clamp(r, 0, 255));
      c.buf[idx + 1] = Math.round(clamp(g, 0, 255));
      c.buf[idx + 2] = Math.round(clamp(b, 0, 255));
      c.buf[idx + 3] = 255;
    }
  }

  for (const [sx, sy, sr] of stars) {
    const ix = Math.round(sx);
    const iy = Math.round(sy);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const px = ix + dx;
        const py = iy + dy;
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        const d = Math.hypot(px - sx, py - sy);
        if (d < sr + 0.8) {
          const a = (1 - smoothstep(sr * 0.25, sr + 0.7, d)) * 0.55;
          addPixel(c.buf, (py * w + px) * 4, 210, 232, 255, a);
        }
      }
    }
  }

  // Crisp ORBIT SNAP wordmark below emblem
  const wordScale = Math.max(2, Math.round(minDim / 95));
  const wordY = Math.round(emblemCy + emblemSize * 0.52);
  drawText(c, 'ORBIT', Math.round(w * 0.5 - wordScale * 14), wordY, wordScale, [238, 246, 255, 0.98]);
  drawText(c, 'SNAP', Math.round(w * 0.5 + wordScale * 16), wordY, wordScale, [56, 242, 255, 0.98]);

  return c;
}

function blit(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) {
    const dy = oy + y;
    if (dy < 0 || dy >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const dx = ox + x;
      if (dx < 0 || dx >= dst.w) continue;
      const si = (y * src.w + x) * 4;
      const a = src.buf[si + 3] / 255;
      if (a <= 0.001) continue;
      const di = (dy * dst.w + dx) * 4;
      blendPixel(dst.buf, di, src.buf[si], src.buf[si + 1], src.buf[si + 2], a);
    }
  }
}

function writePng(filePath, canvas) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, encodePng(canvas.w, canvas.h, canvas.buf));
}

// 1. Android mipmap icons
const MIPMAP_DENSITIES = [
  ['mipmap-mdpi', 48, 108],
  ['mipmap-hdpi', 72, 162],
  ['mipmap-xhdpi', 96, 216],
  ['mipmap-xxhdpi', 144, 324],
  ['mipmap-xxxhdpi', 192, 432],
];

for (const [folder, legacySize, fgSize] of MIPMAP_DENSITIES) {
  const dir = path.join(RES, folder);
  writePng(path.join(dir, 'ic_launcher.png'), renderIcon(legacySize, 'full', 'rounded'));
  writePng(path.join(dir, 'ic_launcher_round.png'), renderIcon(legacySize, 'full', 'circle'));
  writePng(path.join(dir, 'ic_launcher_foreground.png'), renderIcon(fgSize, 'foreground', 'square'));
}

// 2. Android Splash screens (default + portrait & landscape densities)
const SPLASH_SPECS = [
  ['drawable', 480, 800],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
];

for (const [folder, w, h] of SPLASH_SPECS) {
  writePng(path.join(RES, folder, 'splash.png'), renderSplash(w, h));
}

// 3. PWA icons
writePng(path.join(PUBLIC_ICONS, 'icon-192.png'), renderIcon(192, 'full', 'square'));
writePng(path.join(PUBLIC_ICONS, 'icon-512.png'), renderIcon(512, 'full', 'square'));

// 4. Visual Review Preview Sheet for Basil (960 x 560)
const sheet = createCanvas(960, 560);
for (let y = 0; y < sheet.h; y++) {
  for (let x = 0; x < sheet.w; x++) {
    const idx = (y * sheet.w + x) * 4;
    sheet.buf[idx] = 10;
    sheet.buf[idx + 1] = 14;
    sheet.buf[idx + 2] = 30;
    sheet.buf[idx + 3] = 255;
  }
}

drawText(sheet, 'ORBIT SNAP ALPHA 1.2 - ICON AND SPLASH PROTOTYPE', 480, 32, 2, [225, 240, 255, 0.96]);

// Adaptive masks row
const squircle = renderIcon(150, 'full', 'squircle');
const circle = renderIcon(150, 'full', 'circle');
const rounded = renderIcon(150, 'full', 'rounded');
blit(sheet, squircle, 54, 78);
blit(sheet, circle, 234, 78);
blit(sheet, rounded, 414, 78);
drawText(sheet, 'SQUIRCLE', 129, 248, 2, [155, 190, 225, 0.95]);
drawText(sheet, 'CIRCLE', 309, 248, 2, [155, 190, 225, 0.95]);
drawText(sheet, 'ROUNDED', 489, 248, 2, [155, 190, 225, 0.95]);

// Android 13+ Monochrome themed swatches row
const monoDark = renderIcon(140, 'monochrome', 'circle', [168, 238, 255], [22, 46, 62]);
const monoLight = renderIcon(140, 'monochrome', 'circle', [26, 48, 82], [218, 236, 255]);
const monoMagenta = renderIcon(140, 'monochrome', 'squircle', [255, 196, 250], [66, 22, 68]);
blit(sheet, monoDark, 59, 294);
blit(sheet, monoLight, 239, 294);
blit(sheet, monoMagenta, 419, 294);
drawText(sheet, 'MONO DARK', 129, 456, 2, [155, 190, 225, 0.95]);
drawText(sheet, 'MONO LIGHT', 309, 456, 2, [155, 190, 225, 0.95]);
drawText(sheet, 'MONO PLUM', 489, 456, 2, [155, 190, 225, 0.95]);

// Phone Splash Screen Prototype on the right
const splashMock = renderSplash(236, 444);
// Subtle phone bezel border
for (let y = 72; y < 528; y++) {
  for (let x = 646; x < 894; x++) {
    const idx = (y * sheet.w + x) * 4;
    sheet.buf[idx] = 36;
    sheet.buf[idx + 1] = 52;
    sheet.buf[idx + 2] = 88;
    sheet.buf[idx + 3] = 255;
  }
}
blit(sheet, splashMock, 652, 78);
drawText(sheet, 'SPLASH PROTOTYPE', 770, 542, 2, [155, 190, 225, 0.95]);

writePng(ARTIFACT_PREVIEW, sheet);
console.log('Generated Orbit Snap Alpha 1.2 brand icons, splashes, and preview:', ARTIFACT_PREVIEW);
