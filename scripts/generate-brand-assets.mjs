/**
 * Orbit Snap Alpha 1.7 — Zero-dependency deterministic supersampled brand asset generator.
 * Generates:
 *  - Play Store 512x512 full-bleed opaque listing PNG (branding/play-store-icon-512.png)
 *  - Android legacy & adaptive mipmap PNGs (mdpi..xxxhdpi: ic_launcher, ic_launcher_round, ic_launcher_foreground)
 *  - Android portrait & landscape splash fallback PNGs (matching ink-navy #050817 + centered emblem)
 *  - Web PWA & favicon assets (favicon-16, favicon-32, apple-touch-icon 180, icon-192, icon-512, icon-maskable-192, icon-maskable-512)
 *  - Compact visual review preview sheet (branding/alpha-1.7-brand-preview.png + optional artifact copy)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const PUBLIC_ICONS = path.join(ROOT, 'public', 'icons');
const BRANDING_DIR = path.join(ROOT, 'branding');
const ARTIFACT_PREVIEW = process.argv[2] || '';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Spec-compliant RGBA PNG encoder */
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 7 });

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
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
  ihdr[8] = 8;
  ihdr[9] = 6;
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

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const l2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / l2, 0, 1);
  return { dist: Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t)), t };
}

/** Distance from point (px,py) to quadratic Bezier curve sampled finely for smooth comet taper */
function distToQuadCurve(px, py, x0, y0, cx, cy, x1, y1) {
  let bestDist = Infinity;
  let bestT = 0;
  const steps = 18;
  let prevX = x0;
  let prevY = y0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const nx = inv * inv * x0 + 2 * inv * t * cx + t * t * x1;
    const ny = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;
    const seg = distToSegment(px, py, prevX, prevY, nx, ny);
    if (seg.dist < bestDist) {
      bestDist = seg.dist;
      bestT = (i - 1 + seg.t) / steps;
    }
    prevX = nx;
    prevY = ny;
  }
  return { dist: bestDist, t: bestT };
}

/** Distance to circular arc centered at (cx,cy) radius R with a clean escape opening between gapStart..gapEnd (in radians, -PI..PI) */
function distToSlingshotRing(px, py, cx, cy, R, gapStart, gapEnd) {
  const ang = Math.atan2(py - cy, px - cx);
  // Opening is in upper-right quadrant (e.g. -1.74 rad to -0.17 rad)
  if (ang >= gapStart && ang <= gapEnd) {
    const ex0 = cx + Math.cos(gapStart) * R;
    const ey0 = cy + Math.sin(gapStart) * R;
    const ex1 = cx + Math.cos(gapEnd) * R;
    const ey1 = cy + Math.sin(gapEnd) * R;
    return Math.min(Math.hypot(px - ex0, py - ey0), Math.hypot(px - ex1, py - ey1));
  }
  return Math.abs(Math.hypot(px - cx, py - cy) - R);
}

/**
 * Evaluates Alpha 1.7 diagonal orbit-transfer emblem in 0..108 adaptive coordinate space.
 * Strictly inside the 66dp circular adaptive safe zone (r <= 33 from center 54,54).
 * Zero text, zero tiny star noise, bold strokes legible at 48px and 16px.
 * mode: 'full' | 'foreground' | 'monochrome'
 */
function sampleEmblem(u, v, mode, monoColor = [255, 255, 255]) {
  let r = 0, g = 0, b = 0, a = 0;

  if (mode === 'full') {
    // Rich ink-navy radial depth (#0E173B -> #060A1D -> #030510)
    const dBg = clamp(Math.hypot((u - 48) / 76, (v - 42) / 76), 0, 1);
    const tBg = dBg * dBg;
    r = 14 - tBg * 11;
    g = 23 - tBg * 18;
    b = 59 - tBg * 43;
    a = 1;

    // Soft atmospheric lower-left cyan depth glow (no micro-noise)
    const dNc = Math.hypot(u - 36, v - 74) / 52;
    if (dNc < 1) {
      const w = (1 - dNc) * (1 - dNc) * 0.22;
      r += 41 * w;
      g += 242 * w;
      b += 255 * w;
    }

    // Soft atmospheric upper-right vivid fuchsia depth glow
    const dNm = Math.hypot(u - 74, v - 34) / 50;
    if (dNm < 1) {
      const w = (1 - dNm) * (1 - dNm) * 0.24;
      r += 255 * w;
      g += 46 * w;
      b += 216 * w;
    }
  }

  // Exact hero geometry matching orbit-snap-master.svg & Android VectorDrawable:
  // 1. Lower-left cyan origin orbit (41, 67) r=11.8 with clean upper-right escape opening
  const dArc = distToSlingshotRing(u, v, 41.0, 67.0, 11.8, -1.74, -0.17);

  // 2. Tangential tapered comet launching off the top-left of the cyan orbit into the white moving orb
  const comet = distToQuadCurve(u, v, 34.0, 57.4, 44.2, 54.6, 53.2, 50.2);
  const orbX = 53.2, orbY = 50.2;
  const dOrb = Math.hypot(u - orbX, v - orbY);

  // 3. Upper-right vivid fuchsia target ring (67.2, 38.8) r=9.8 + bullseye (clean kinetic gap, zero stick)
  const targX = 67.2, targY = 38.8, targR = 9.8;
  const dTarg = Math.hypot(u - targX, v - targY);
  const dTargRing = Math.abs(dTarg - targR);

  if (mode === 'monochrome') {
    let cov = 0;
    cov = Math.max(cov, 1 - smoothstep(2.05, 2.8, dArc));
    const tailHalfW = 0.65 + comet.t * 2.65;
    cov = Math.max(cov, (1 - smoothstep(tailHalfW - 0.45, tailHalfW + 0.45, comet.dist)) * smoothstep(0.0, 0.14, comet.t));
    cov = Math.max(cov, 1 - smoothstep(5.0, 5.8, dOrb));
    cov = Math.max(cov, 1 - smoothstep(1.95, 2.7, dTargRing));
    cov = Math.max(cov, 1 - smoothstep(2.9, 3.7, dTarg));
    return [monoColor[0], monoColor[1], monoColor[2], clamp(cov, 0, 1)];
  }

  function layer(lr, lg, lb, la) {
    if (la <= 0.001) return;
    const alpha = clamp(la, 0, 1);
    if (mode === 'full') {
      r = Math.min(255, r + lr * alpha);
      g = Math.min(255, g + lg * alpha);
      b = Math.min(255, b + lb * alpha);
    } else {
      const inv = 1 - alpha;
      const outA = alpha + a * inv;
      if (outA > 0.0001) {
        r = (lr * alpha + r * a * inv) / outA;
        g = (lg * alpha + g * a * inv) / outA;
        b = (lb * alpha + b * a * inv) / outA;
        a = outA;
      }
    }
  }

  function over(lr, lg, lb, la) {
    if (la <= 0.001) return;
    const alpha = clamp(la, 0, 1);
    const inv = 1 - alpha;
    const outA = alpha + a * inv;
    if (outA > 0.0001) {
      r = (lr * alpha + r * a * inv) / outA;
      g = (lg * alpha + g * a * inv) / outA;
      b = (lb * alpha + b * a * inv) / outA;
      a = outA;
    }
  }

  // 1. Lower-left sweeping luminous cyan origin orbit
  const arcBloom = Math.exp(-(dArc * dArc) / 24) * 0.42;
  layer(41, 242, 255, arcBloom);
  const arcBody = 1 - smoothstep(1.9, 2.65, dArc);
  over(41, 242, 255, arcBody);
  const arcHot = 1 - smoothstep(0.5, 1.15, dArc);
  over(205, 253, 255, arcHot * 0.78);

  // 2. Upper-right vivid fuchsia target ring + glowing bullseye
  const targBloom = Math.exp(-(dTargRing * dTargRing) / 22) * 0.48;
  layer(255, 46, 216, targBloom);
  const targBody = 1 - smoothstep(1.8, 2.55, dTargRing);
  over(255, 46, 216, targBody);
  const targHot = 1 - smoothstep(0.42, 1.1, dTargRing);
  over(255, 185, 250, targHot * 0.74);
  const bullGlow = Math.exp(-(dTarg * dTarg) / 24) * 0.62;
  layer(255, 71, 223, bullGlow);
  const bullDot = 1 - smoothstep(2.6, 3.4, dTarg);
  over(255, 230, 252, bullDot);

  // 3. Tapered luminous cyan-to-white diagonal comet trail
  const tailHalfW = 0.6 + comet.t * 2.65;
  const tailBloom = Math.exp(-(comet.dist * comet.dist) / (tailHalfW * tailHalfW * 3.2)) * comet.t * 0.56;
  layer(41, 242, 255, tailBloom);
  const tailMask = (1 - smoothstep(tailHalfW * 0.65, tailHalfW * 1.15, comet.dist)) * smoothstep(0.0, 0.12, comet.t);
  const tailAlpha = tailMask * (0.28 + comet.t * 0.72);
  const tr = 41 + comet.t * 214;
  const tg = 242 + comet.t * 13;
  const tb = 255;
  over(tr, tg, tb, tailAlpha);

  // 4. Hero bright white moving orb (clean snap gap before fuchsia target)
  const orbBloom = Math.exp(-(dOrb * dOrb) / 48) * 0.85;
  layer(82, 246, 255, orbBloom);
  const orbRim = 1 - smoothstep(4.95, 5.8, dOrb);
  over(92, 246, 255, orbRim);
  const orbCore = 1 - smoothstep(3.85, 4.65, dOrb);
  over(255, 255, 255, orbCore);

  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), clamp(a, 0, 1)];
}

/**
 * Renders an icon with 2x2 supersampling for razor-sharp edges at all sizes (16px..512px).
 * cropScale: 1.0 = full 108dp adaptive space (maskable/adaptive safe); 0.74 = tight framing for non-maskable favicons/Play icon
 */
function renderIcon(size, mode, opts = {}) {
  const {
    shape = 'square',
    cropScale = 1.0,
    monoColor = [255, 255, 255],
    bgFill = null,
  } = opts;
  const c = createCanvas(size, size);
  const ss = size <= 96 ? 3 : 2; // 3x3 supersampling on small icons (16..96px) for ultra-crisp 48px legibility!
  const invSS2 = 1 / (ss * ss);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0, accG = 0, accB = 0, accA = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const nx = (x + (sx + 0.5) / ss) / size;
          const ny = (y + (sy + 0.5) / ss) / size;

          let mask = 1;
          if (shape === 'circle') {
            mask = 1 - smoothstep(0.49, 0.5, Math.hypot(nx - 0.5, ny - 0.5));
          } else if (shape === 'squircle') {
            const ax = Math.abs(nx - 0.5) * 2;
            const ay = Math.abs(ny - 0.5) * 2;
            const p = Math.pow(ax, 4.4) + Math.pow(ay, 4.4);
            mask = 1 - smoothstep(0.95, 1.02, p);
          } else if (shape === 'rounded') {
            const rx = Math.max(0, Math.abs(nx - 0.5) - 0.28);
            const ry = Math.max(0, Math.abs(ny - 0.5) - 0.28);
            mask = 1 - smoothstep(0.212, 0.222, Math.hypot(rx, ry));
          }

          if (mask <= 0.001) continue;

          // Map pixel into 0..108 emblem coordinate space centered at (54,54)
          const u = 54 + (nx - 0.5) * 108 * cropScale;
          const v = 54 + (ny - 0.5) * 108 * cropScale;
          const [sr, sg, sb, sa] = sampleEmblem(u, v, mode, monoColor);

          let pr = sr, pg = sg, pb = sb, pa = sa;
          if (bgFill) {
            const inv = 1 - sa;
            pr = sr * sa + bgFill[0] * inv;
            pg = sg * sa + bgFill[1] * inv;
            pb = sb * sa + bgFill[2] * inv;
            pa = 1;
          }

          const finalA = pa * mask;
          accR += pr * finalA;
          accG += pg * finalA;
          accB += pb * finalA;
          accA += finalA;
        }
      }

      const avgA = accA * invSS2;
      const idx = (y * size + x) * 4;
      if (avgA > 0.0005) {
        c.buf[idx] = Math.round(clamp(accR / accA, 0, 255));
        c.buf[idx + 1] = Math.round(clamp(accG / accA, 0, 255));
        c.buf[idx + 2] = Math.round(clamp(accB / accA, 0, 255));
        c.buf[idx + 3] = Math.round(clamp(avgA * 255, 0, 255));
      }
    }
  }
  return c;
}

/** Renders matching native splash screen PNG (#050817 ink-navy + centered emblem, zero text/clutter) */
function renderSplash(w, h) {
  const c = createCanvas(w, h);
  const minDim = Math.min(w, h);
  const logoSpan = minDim * 0.44;
  const cx = w * 0.5;
  const cy = h * 0.5;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Exact ink-navy #050817 base matching Android 12+ windowSplashScreenBackground
      let r = 5, g = 8, b = 23;
      const dGlow = Math.hypot((x - cx) / (minDim * 0.42), (y - cy) / (minDim * 0.42));
      if (dGlow < 1) {
        const wGlow = (1 - dGlow) * (1 - dGlow) * 0.18;
        r += 22 * wGlow;
        g += 36 * wGlow;
        b += 84 * wGlow;
      }

      const u = 54 + ((x - cx) / logoSpan) * 76;
      const v = 54 + ((y - cy) / logoSpan) * 76;
      if (u >= 6 && u <= 102 && v >= 6 && v <= 102) {
        const [er, eg, eb, ea] = sampleEmblem(u, v, 'foreground');
        if (ea > 0.001) {
          r = er * ea + r * (1 - ea);
          g = eg * ea + g * (1 - ea);
          b = eb * ea + b * (1 - ea);
        }
      }

      const idx = (y * w + x) * 4;
      c.buf[idx] = Math.round(clamp(r, 0, 255));
      c.buf[idx + 1] = Math.round(clamp(g, 0, 255));
      c.buf[idx + 2] = Math.round(clamp(b, 0, 255));
      c.buf[idx + 3] = 255;
    }
  }
  return c;
}

function blit(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++) {
    const ty = Math.round(dy + y);
    if (ty < 0 || ty >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const tx = Math.round(dx + x);
      if (tx < 0 || tx >= dst.w) continue;
      const sIdx = (y * src.w + x) * 4;
      const a = src.buf[sIdx + 3] / 255;
      if (a <= 0.001) continue;
      blendPixel(dst.buf, (ty * dst.w + tx) * 4, src.buf[sIdx], src.buf[sIdx + 1], src.buf[sIdx + 2], a);
    }
  }
}

function fillRect(dst, x, y, w, h, r, g, b, a = 1) {
  for (let yy = Math.max(0, y); yy < Math.min(dst.h, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(dst.w, x + w); xx++) {
      blendPixel(dst.buf, (yy * dst.w + xx) * 4, r, g, b, a);
    }
  }
}

function drawRoundedOutline(dst, x, y, w, h, rad, r, g, b, a = 1) {
  for (let yy = y - 2; yy <= y + h + 2; yy++) {
    if (yy < 0 || yy >= dst.h) continue;
    for (let xx = x - 2; xx <= x + w + 2; xx++) {
      if (xx < 0 || xx >= dst.w) continue;
      const cx = clamp(xx, x + rad, x + w - rad);
      const cy = clamp(yy, y + rad, y + h - rad);
      const d = Math.abs(Math.hypot(xx - cx, yy - cy) - rad);
      if (d < 1.3) {
        blendPixel(dst.buf, (yy * dst.w + xx) * 4, r, g, b, a * (1 - d / 1.3));
      }
    }
  }
}

/** Nearest-neighbor integer zoom for crisp pixel-level 48px/16px inspection */
function zoomNearest(src, factor) {
  const out = createCanvas(src.w * factor, src.h * factor);
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const si = (y * src.w + x) * 4;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const di = ((y * factor + dy) * out.w + (x * factor + dx)) * 4;
          out.buf[di] = src.buf[si];
          out.buf[di + 1] = src.buf[si + 1];
          out.buf[di + 2] = src.buf[si + 2];
          out.buf[di + 3] = src.buf[si + 3];
        }
      }
    }
  }
  return out;
}

/** Compact review sheet: Play 512 | Circle/Squircle/Rounded/Mono masks | 48/36/24/16px sizes | Portrait Native Splash */
function generatePreviewSheet() {
  const W = 980;
  const H = 560;
  const sheet = createCanvas(W, H);
  // Subtle neutral dark slate review backdrop (#0D1322)
  fillRect(sheet, 0, 0, W, H, 13, 19, 34, 1);

  // Left card: Full-bleed Play Store 512 (shown at 196x196)
  fillRect(sheet, 24, 24, 232, 232, 22, 30, 52, 1);
  const playCard = renderIcon(196, 'full', { shape: 'square', cropScale: 0.78 });
  blit(sheet, playCard, 42, 42);

  // Middle top row: 4 Adaptive Mask Variants (Circle, Squircle, Rounded, Monochrome Material You)
  const masks = [
    renderIcon(108, 'full', { shape: 'circle', cropScale: 0.96 }),
    renderIcon(108, 'full', { shape: 'squircle', cropScale: 0.96 }),
    renderIcon(108, 'full', { shape: 'rounded', cropScale: 0.96 }),
    renderIcon(108, 'monochrome', { shape: 'circle', cropScale: 0.96, monoColor: [188, 242, 255], bgFill: [18, 42, 62] }),
  ];
  masks.forEach((m, i) => {
    const bx = 276 + i * 124;
    fillRect(sheet, bx, 24, 114, 132, 22, 30, 52, 1);
    blit(sheet, m, bx + 3, 36);
  });

  // Middle lower panel: Small-size legibility check (48px, 36px, 24px, 16px at 1:1 + 48px @2x & 16px @4x)
  fillRect(sheet, 276, 174, 486, 176, 22, 30, 52, 1);
  // Light wallpaper strip & dark wallpaper strip to check contrast on BOTH light and dark Android launchers!
  fillRect(sheet, 290, 190, 458, 72, 232, 238, 246, 1);
  fillRect(sheet, 290, 268, 458, 72, 10, 14, 26, 1);

  const s48 = renderIcon(48, 'full', { shape: 'squircle', cropScale: 0.88 });
  const s36 = renderIcon(36, 'full', { shape: 'squircle', cropScale: 0.88 });
  const s24 = renderIcon(24, 'full', { shape: 'rounded', cropScale: 0.82 });
  const s16 = renderIcon(16, 'full', { shape: 'rounded', cropScale: 0.78 });

  // Place on light strip
  blit(sheet, s48, 310, 202);
  blit(sheet, s36, 384, 208);
  blit(sheet, s24, 446, 214);
  blit(sheet, s16, 496, 218);
  // Zoomed inspection (48px @ 1.5 -> 64px crisp, 16px @ 3x = 48px)
  blit(sheet, zoomNearest(s16, 3), 548, 202);
  blit(sheet, renderIcon(48, 'monochrome', { shape: 'circle', cropScale: 0.96, monoColor: [24, 42, 66], bgFill: [204, 234, 248] }), 628, 202);
  blit(sheet, renderIcon(48, 'full', { shape: 'circle', cropScale: 0.96 }), 692, 202);

  // Place on dark strip
  blit(sheet, s48, 310, 280);
  blit(sheet, s36, 384, 286);
  blit(sheet, s24, 446, 292);
  blit(sheet, s16, 496, 296);
  blit(sheet, zoomNearest(s16, 3), 548, 280);
  blit(sheet, renderIcon(48, 'monochrome', { shape: 'circle', cropScale: 0.96, monoColor: [188, 242, 255], bgFill: [18, 42, 62] }), 628, 280);
  blit(sheet, renderIcon(48, 'full', { shape: 'circle', cropScale: 0.96 }), 692, 280);

  // Bottom-left card: Android 12+ Splash Safe-Circle check + Full-bleed Maskable 192 check
  fillRect(sheet, 24, 274, 232, 262, 22, 30, 52, 1);
  const maskableDemo = renderIcon(164, 'full', { shape: 'square', cropScale: 1.0 });
  blit(sheet, maskableDemo, 58, 306);
  // Subtle dotted safe-zone circle indicator (r = 66/108 * 82 = 50px)
  const scx = 58 + 82, scy = 306 + 82, sr = Math.round((66 / 108) * 82);
  for (let a = 0; a < 360; a += 6) {
    const rad = (a * Math.PI) / 180;
    const px = Math.round(scx + Math.cos(rad) * sr);
    const py = Math.round(scy + Math.sin(rad) * sr);
    fillRect(sheet, px, py, 2, 2, 130, 245, 255, 0.55);
  }

  // Bottom middle card: 3 extra Material You monochrome palettes
  fillRect(sheet, 276, 368, 486, 168, 22, 30, 52, 1);
  const monoThemes = [
    { mono: [228, 242, 255], bg: [24, 38, 66] },
    { mono: [255, 218, 248], bg: [68, 22, 62] },
    { mono: [220, 252, 232], bg: [20, 58, 42] },
    { mono: [28, 36, 56], bg: [212, 228, 250] },
  ];
  monoThemes.forEach((t, i) => {
    const m = renderIcon(96, 'monochrome', { shape: 'circle', cropScale: 0.96, monoColor: t.mono, bgFill: t.bg });
    blit(sheet, m, 300 + i * 116, 404);
  });

  // Right tall phone mockup: Native Android 12+ / Legacy Portrait Splash Preview
  const px = 782, py = 24, pw = 176, ph = 352;
  const splash = renderSplash(pw, ph);
  blit(sheet, splash, px, py);
  drawRoundedOutline(sheet, px, py, pw, ph, 22, 110, 150, 210, 0.65);

  // Bottom-right square: Splash icon close-up inside Android 12's 160dp circular splash mask
  fillRect(sheet, 782, 394, 176, 142, 5, 8, 23, 1);
  const splashCircle = renderIcon(112, 'foreground', { shape: 'circle', cropScale: 0.96, bgFill: [5, 8, 23] });
  blit(sheet, splashCircle, 814, 409);

  return sheet;
}

function writePng(filePath, canvas) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, encodePng(canvas.w, canvas.h, canvas.buf));
}

function main() {
  console.log('Generating Orbit Snap Alpha 1.7 brand assets...');

  // 1. Play Store 512x512 full-bleed opaque PNG (zero alpha cutout, per Google Play icon spec)
  writePng(
    path.join(BRANDING_DIR, 'play-store-icon-512.png'),
    renderIcon(512, 'full', { shape: 'square', cropScale: 0.78 })
  );

  // 2. Android legacy & adaptive density mipmaps (mdpi..xxxhdpi)
  const densities = [
    { name: 'mdpi', launcher: 48, fg: 108 },
    { name: 'hdpi', launcher: 72, fg: 162 },
    { name: 'xhdpi', launcher: 96, fg: 216 },
    { name: 'xxhdpi', launcher: 144, fg: 324 },
    { name: 'xxxhdpi', launcher: 192, fg: 432 },
  ];
  for (const d of densities) {
    const dir = path.join(RES, `mipmap-${d.name}`);
    writePng(path.join(dir, 'ic_launcher.png'), renderIcon(d.launcher, 'full', { shape: 'rounded', cropScale: 0.82 }));
    writePng(path.join(dir, 'ic_launcher_round.png'), renderIcon(d.launcher, 'full', { shape: 'circle', cropScale: 0.90 }));
    writePng(path.join(dir, 'ic_launcher_foreground.png'), renderIcon(d.fg, 'foreground', { shape: 'square', cropScale: 1.0 }));
  }

  // 3. Matching Android splash fallback PNGs (ink-navy #050817 + crisp centered emblem)
  const splashes = [
    { dir: 'drawable', w: 480, h: 480 },
    { dir: 'drawable-port-mdpi', w: 320, h: 480 },
    { dir: 'drawable-port-hdpi', w: 480, h: 800 },
    { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
    { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
    { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
    { dir: 'drawable-land-mdpi', w: 480, h: 320 },
    { dir: 'drawable-land-hdpi', w: 800, h: 480 },
    { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
    { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
    { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
  ];
  for (const sp of splashes) {
    writePng(path.join(RES, sp.dir, 'splash.png'), renderSplash(sp.w, sp.h));
  }

  // 4. Web PWA, Apple Touch Icon & Favicons
  writePng(path.join(PUBLIC_ICONS, 'favicon-16.png'), renderIcon(16, 'full', { shape: 'rounded', cropScale: 0.76 }));
  writePng(path.join(PUBLIC_ICONS, 'favicon-32.png'), renderIcon(32, 'full', { shape: 'rounded', cropScale: 0.78 }));
  writePng(path.join(PUBLIC_ICONS, 'apple-touch-icon.png'), renderIcon(180, 'full', { shape: 'square', cropScale: 0.78 }));
  writePng(path.join(PUBLIC_ICONS, 'icon-192.png'), renderIcon(192, 'full', { shape: 'square', cropScale: 0.78 }));
  writePng(path.join(PUBLIC_ICONS, 'icon-512.png'), renderIcon(512, 'full', { shape: 'square', cropScale: 0.78 }));
  // Separate safe-zone padded maskable icons (100% safe for circle/squircle/rounded PWA masks)
  writePng(path.join(PUBLIC_ICONS, 'icon-maskable-192.png'), renderIcon(192, 'full', { shape: 'square', cropScale: 1.0 }));
  writePng(path.join(PUBLIC_ICONS, 'icon-maskable-512.png'), renderIcon(512, 'full', { shape: 'square', cropScale: 1.0 }));

  // 5. Compact Review Preview Sheet
  const preview = generatePreviewSheet();
  const repoPreviewPath = path.join(BRANDING_DIR, 'alpha-1.7-brand-preview.png');
  writePng(repoPreviewPath, preview);
  if (ARTIFACT_PREVIEW) {
    writePng(ARTIFACT_PREVIEW, preview);
    console.log(`Saved artifact preview: ${ARTIFACT_PREVIEW}`);
  }
  console.log(`Saved repo preview: ${repoPreviewPath}`);
  console.log('Done! Generated Play 512, 15 mipmaps, 11 splashes, 7 PWA/favicon PNGs, and preview sheet.');
}

main();
