import { FEVER_COLOR, FEVER_GLOW } from './constants';
import { getAnyOrbDef, getTrailColorDef } from './cosmetics';
import { clamp } from './math';
import type {
  CosmeticAuraId,
  OrbSkinId,
  TrailColorId,
  TrailPoint,
  TrailStyleId,
} from './types';

export function resolveOrbPrimaryColor(
  skinId: OrbSkinId,
  elapsed: number,
  palettePrimary: string,
  feverActive: boolean
): string {
  if (feverActive) return FEVER_COLOR;
  if (skinId === 'pulse') return palettePrimary;
  if (skinId === 'prism' || skinId === 'celestial_king') {
    return `hsl(${Math.floor((elapsed * 180) % 360)}, 95%, 64%)`;
  }
  return getAnyOrbDef(skinId).coreColor;
}

/**
 * Renders distinct animated visuals for all 13 orbs (4 original + 9 new cosmetic orbs).
 * Strictly compact around `radius` so it NEVER obscures the green aim arc or tangent sightline.
 */
export function drawStyledOrbBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  skinId: OrbSkinId,
  orbColor: string,
  elapsed: number,
  feverActive: boolean
): void {
  const def = getAnyOrbDef(skinId);
  ctx.save();
  ctx.translate(x, y);

  // Outer neon bloom
  const bloomR = radius * (feverActive ? 3.1 : 2.55);
  const bloom = ctx.createRadialGradient(0, 0, 1, 0, 0, bloomR);
  bloom.addColorStop(0, skinId === 'black_hole' ? '#c89bff' : '#ffffff');
  bloom.addColorStop(0.35, orbColor);
  bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.arc(0, 0, bloomR, 0, Math.PI * 2);
  ctx.fill();

  // Distinct per-orb animated signature silhouettes
  if (skinId === 'inferno') {
    // Flickering ember petals + incandescent orange-white heart
    for (let i = 0; i < 6; i++) {
      const a = elapsed * 4.2 + (i * Math.PI) / 3;
      const dist = radius * (0.85 + Math.sin(elapsed * 9 + i * 2) * 0.25);
      ctx.fillStyle = i % 2 === 0 ? '#ff6d00' : '#ffd54f';
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.76, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'frost') {
    // Rotating crystalline 6-point ice facet
    ctx.rotate(elapsed * 1.4);
    ctx.fillStyle = '#d8f8ff';
    ctx.strokeStyle = '#62e3ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const r = i % 2 === 0 ? radius * 1.05 : radius * 0.72;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'terra') {
    // Emerald planet core + tilted orbital biosphere ring
    ctx.fillStyle = '#2dff9b';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8ffec';
    ctx.beginPath();
    ctx.arc(-radius * 0.22, -radius * 0.22, radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(elapsed * 1.8);
    ctx.strokeStyle = '#9cffd0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.32, radius * 0.52, 0.35, 0, Math.PI * 2);
    ctx.stroke();
  } else if (skinId === 'saturn') {
    // Golden gas giant with iconic tilted double ring
    ctx.save();
    ctx.rotate(-0.36 + Math.sin(elapsed * 1.6) * 0.08);
    ctx.strokeStyle = '#ffe8a3';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.68, radius * 0.48, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.84, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7dc';
    ctx.beginPath();
    ctx.arc(-radius * 0.2, -radius * 0.2, radius * 0.32, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(-0.36 + Math.sin(elapsed * 1.6) * 0.08);
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.68, radius * 0.48, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  } else if (skinId === 'eclipse') {
    // Dark umbra disk ringed by blazing golden solar rim
    ctx.strokeStyle = '#ffb830';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.94, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0e0722';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.fill();
    const a = elapsed * 2.3;
    ctx.fillStyle = '#fff2b2';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * radius * 0.92, Math.sin(a) * radius * 0.92, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'thunder_god') {
    // High-voltage crackling cobalt-gold lightning spikes
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffe156';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a = elapsed * 5.2 + (i * Math.PI) / 2;
      const r1 = radius * 0.8;
      const r2 = radius * 1.48;
      const midA = a + Math.sin(elapsed * 22 + i) * 0.28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(midA) * (r1 + r2) * 0.5, Math.sin(midA) * (r1 + r2) * 0.5);
      ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      ctx.stroke();
    }
  } else if (skinId === 'galaxy') {
    // Swirling twin spiral arms + violet-cyan star core
    ctx.rotate(elapsed * 2.4);
    for (let arm = 0; arm < 2; arm++) {
      ctx.strokeStyle = arm === 0 ? '#38f2ff' : '#ff4fd8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let k = 0; k <= 10; k++) {
        const u = k / 10;
        const ang = arm * Math.PI + u * 2.5;
        const rad = u * radius * 1.38;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'black_hole') {
    // Event horizon singularity with glowing tilted accretion disk
    ctx.save();
    ctx.rotate(elapsed * 2.8);
    ctx.strokeStyle = '#c77dff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.55, radius * 0.58, 0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#04010a';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'celestial_king') {
    // Sovereign golden-prismatic star core with animated 8-ray crown halo
    ctx.save();
    ctx.rotate(elapsed * 1.5);
    ctx.strokeStyle = '#ffe156';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const outer = i % 2 === 0 ? radius * 1.52 : radius * 1.18;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.7, Math.sin(a) * radius * 0.7);
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#fff8cf';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = orbColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.14, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Classic 4 orbs (pulse, solar, ghost, prism) — preserved signature glow core
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.fill();
    if (skinId === 'solar') {
      ctx.strokeStyle = def.coreColor;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.08, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders all 15 distinct trails (4 original + 11 new) with optional 20-shard Trail Color tinting.
 */
export function drawStyledOrbTrail(
  ctx: CanvasRenderingContext2D,
  trail: readonly TrailPoint[],
  orbRadius: number,
  skinId: OrbSkinId,
  trailStyle: TrailStyleId,
  trailColorId: TrailColorId,
  orbColor: string,
  elapsed: number,
  setGlowFn: (color: string, blur: number) => void
): void {
  if (trail.length < 2) return;
  const skin = getAnyOrbDef(skinId);
  const tintHex = getTrailColorDef(trailColorId).hex;

  const baseColorAt = (pt: TrailPoint, idx: number): string => {
    if (pt.fever) return FEVER_GLOW;
    if (tintHex) return tintHex;
    if (skinId === 'prism' || skinId === 'celestial_king') {
      return `hsl(${Math.floor(pt.hue ?? (idx * 18 + elapsed * 180) % 360)}, 95%, 62%)`;
    }
    if (skinId === 'pulse') return orbColor;
    return skin.trailColor;
  };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (trailStyle === 'lunar') {
    for(let i=1;i<trail.length;i++){
      const a=trail[i-1],b=trail[i], f=i/trail.length;
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
      const width=(1-f)*orbRadius*.8;
      for(const k of [-1,0,1]){
        const x=-dy/len*width*k,y=dx/len*width*k;
        ctx.globalAlpha=Math.min(.95,f*1.3);
        ctx.strokeStyle=k===0?'#ecffff':k===1?'#67caff':'#b89aff';
        ctx.lineWidth=k===0?1+f*3:1.6;
        ctx.beginPath();ctx.moveTo(a.x+x,a.y+y);ctx.lineTo(b.x+x,b.y+y);ctx.stroke();
        if(k===0 || i%4!==0) continue;
        const sz=1.6+Math.sin(elapsed*6+i);
        ctx.fillStyle='#f0ffff';ctx.beginPath();
        const cx=b.x+x*1.8,cy=b.y+y*1.8;
        ctx.moveTo(cx,cy-sz*1.7);ctx.lineTo(cx+sz,cy);ctx.lineTo(cx,cy+sz*1.7);ctx.lineTo(cx-sz,cy);ctx.fill();
      }
    }
    ctx.restore();return;
  }
  if (trailStyle === 'lightning') {
    const pts: { x: number; y: number; life: number; color: string }[] = [];
    for (let i = 0; i < trail.length; i++) {
      const curr = trail[i];
      const prev = trail[Math.max(0, i - 1)];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const jitter =
        i === trail.length - 1
          ? 0
          : Math.sin(i * 17.3 + elapsed * 46) * 7.5 * (1 - life * 0.35);
      pts.push({
        x: curr.x + nx * jitter,
        y: curr.y + ny * jitter,
        life,
        color: curr.fever ? FEVER_COLOR : tintHex ?? '#7ce8ff',
      });
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      ctx.strokeStyle = b.color;
      setGlowFn(b.color, 10);
      ctx.globalAlpha = b.life * 0.72;
      ctx.lineWidth = Math.max(1.4, 4.8 * b.life);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.shadowBlur = 0;
      ctx.globalAlpha = b.life * 0.9;
      ctx.lineWidth = Math.max(0.8, 1.7 * b.life);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'starburst' || trailStyle === 'supernova') {
    const isSupernova = trailStyle === 'supernova';
    for (let i = 1; i < trail.length; i += 2) {
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const starColor = curr.fever
        ? FEVER_COLOR
        : isSupernova
          ? tintHex ?? (i % 4 === 0 ? '#ffe156' : '#ff3ef2')
          : i % 4 === 0
            ? '#ffffff'
            : baseColorAt(curr, i);
      const r = Math.max(2.2, orbRadius * (isSupernova ? 1.42 : 1.15) * life);
      const rot = elapsed * (isSupernova ? 5.2 : 3.5) + i * 0.7;
      ctx.save();
      ctx.translate(curr.x, curr.y);
      ctx.rotate(rot);
      ctx.globalAlpha = life * 0.85;
      ctx.fillStyle = starColor;
      ctx.beginPath();
      const spikes = isSupernova ? 12 : 8;
      for (let k = 0; k < spikes; k++) {
        const rad = k % 2 === 0 ? r : r * 0.28;
        const ang = (k * Math.PI * 2) / spikes;
        if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'matrix') {
    const glyphs = '01ﾊﾐﾋｰｳｼﾅﾓ';
    ctx.font = '700 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < trail.length; i += 2) {
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const dropY = curr.y + curr.age * 42;
      const dropColor = curr.fever ? FEVER_COLOR : tintHex ?? '#2dff9b';
      const ch = glyphs[(i + Math.floor(elapsed * 14)) % glyphs.length];
      ctx.strokeStyle = dropColor;
      ctx.globalAlpha = life * 0.35;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(curr.x, curr.y);
      ctx.lineTo(curr.x, dropY);
      ctx.stroke();

      ctx.fillStyle = life > 0.7 ? '#d8ffe9' : dropColor;
      ctx.globalAlpha = life * 0.9;
      ctx.fillText(ch, curr.x, dropY);
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'firestorm' || trailStyle === 'solar_flare') {
    const isSolar = trailStyle === 'solar_flare';
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const col = curr.fever
        ? FEVER_COLOR
        : tintHex ?? (life > 0.65 ? '#ffe156' : isSolar ? '#ffb830' : '#ff4d1c');
      ctx.strokeStyle = col;
      ctx.globalAlpha = life * 0.68;
      ctx.lineWidth = Math.max(1.8, orbRadius * (isSolar ? 1.8 : 1.65) * life);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();

      if (i % 2 === 0) {
        const sparkOff = Math.sin(i * 7.1 + elapsed * 18) * 6.5 * (1 - life);
        ctx.fillStyle = '#fff0b3';
        ctx.globalAlpha = life * 0.75;
        ctx.beginPath();
        ctx.arc(curr.x + sparkOff, curr.y - sparkOff * 0.5, Math.max(1.2, 2.6 * life), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'aurora' || trailStyle === 'rainbow_rush') {
    const isRainbow = trailStyle === 'rainbow_rush';
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const hue = isRainbow
        ? (i * 22 + elapsed * 260) % 360
        : 145 + Math.sin(i * 0.35 + elapsed * 4) * 65;
      const col = curr.fever ? FEVER_COLOR : tintHex ?? `hsl(${Math.floor(hue)}, 95%, 62%)`;
      const wave = isRainbow ? 0 : Math.sin(i * 0.6 + elapsed * 9) * 4.5 * (1 - life * 0.4);
      ctx.strokeStyle = col;
      ctx.globalAlpha = life * 0.66;
      ctx.lineWidth = Math.max(1.8, orbRadius * 1.65 * life);
      ctx.beginPath();
      ctx.moveTo(prev.x + wave, prev.y);
      ctx.lineTo(curr.x + wave, curr.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'ice_shatter' || trailStyle === 'winter_solstice') {
    const isWinter = trailStyle === 'winter_solstice';
    for (let i = 1; i < trail.length; i += 2) {
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const col = curr.fever
        ? FEVER_COLOR
        : tintHex ?? (isWinter && i % 4 === 0 ? '#ffe89c' : '#9cf8ff');
      const r = Math.max(2, orbRadius * 0.92 * life);
      ctx.save();
      ctx.translate(curr.x, curr.y);
      ctx.rotate(i * 0.9 + elapsed * 2.2);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.globalAlpha = life * 0.8;
      if (isWinter) {
        ctx.lineWidth = 1.3;
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
        }
      } else {
        // Faceted diamond shard
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.15);
        ctx.lineTo(r * 0.65, 0);
        ctx.lineTo(0, r * 1.15);
        ctx.lineTo(-r * 0.65, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'cosmic_dust') {
    for (let i = 0; i < trail.length; i++) {
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const spread = (1 - life) * 9;
      const sx = Math.sin(i * 11.7 + elapsed * 4) * spread;
      const sy = Math.cos(i * 7.3 + elapsed * 3) * spread;
      const col = curr.fever
        ? FEVER_COLOR
        : tintHex ?? (i % 3 === 0 ? '#38f2ff' : i % 3 === 1 ? '#c77dff' : '#ffe156');
      ctx.fillStyle = col;
      ctx.globalAlpha = life * 0.82;
      ctx.beginPath();
      ctx.arc(curr.x + sx, curr.y + sy, Math.max(1.2, 3.2 * life), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'phantom') {
    for (let i = 0; i < trail.length; i += 2) {
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      ctx.strokeStyle = curr.fever ? FEVER_COLOR : tintHex ?? '#72efdd';
      ctx.globalAlpha = life * 0.62;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(curr.x, curr.y, Math.max(2.5, orbRadius * (0.45 + life * 0.72)), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'dragon_breath') {
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const helix = Math.sin(i * 0.9 + elapsed * 14) * 5.2 * life;
      ctx.strokeStyle = curr.fever ? FEVER_COLOR : tintHex ?? '#ff3864';
      ctx.globalAlpha = life * 0.68;
      ctx.lineWidth = Math.max(1.4, orbRadius * 0.85 * life);
      ctx.beginPath();
      ctx.moveTo(prev.x + helix, prev.y);
      ctx.lineTo(curr.x + helix, curr.y);
      ctx.stroke();

      ctx.strokeStyle = curr.fever ? FEVER_COLOR : tintHex ?? '#2dff9b';
      ctx.globalAlpha = life * 0.58;
      ctx.beginPath();
      ctx.moveTo(prev.x - helix, prev.y);
      ctx.lineTo(curr.x - helix, curr.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (trailStyle === 'dark_matter') {
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
      const rimCol = curr.fever ? FEVER_COLOR : tintHex ?? '#a86bff';
      ctx.strokeStyle = rimCol;
      ctx.globalAlpha = life * 0.72;
      ctx.lineWidth = Math.max(2.4, orbRadius * 1.7 * life);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();

      ctx.strokeStyle = '#070312';
      ctx.globalAlpha = life * 0.88;
      ctx.lineWidth = Math.max(1.2, orbRadius * 1.05 * life);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Default classic neon ribbon
  for (let i = 1; i < trail.length; i++) {
    const prev = trail[i - 1];
    const curr = trail[i];
    const life = clamp(1 - curr.age / curr.maxAge, 0, 1);
    const segColor = baseColorAt(curr, i);
    if (skinId === 'ghost' && i % 3 === 0) {
      ctx.strokeStyle = segColor;
      ctx.globalAlpha = life * 0.42;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(curr.x, curr.y, Math.max(2, orbRadius * 0.85 * life), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = segColor;
      ctx.globalAlpha = life * 0.54;
      ctx.lineWidth = Math.max(1.5, orbRadius * 1.55 * life);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Renders the live animated Shop preview canvas showing the selected/inspected
 * Orb + Trail + Trail Color + Aura orbiting cleanly around a neon ring.
 */
export function renderShopPreviewFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsed: number,
  orbId: OrbSkinId,
  trailId: TrailStyleId,
  trailColorId: TrailColorId,
  auraId: CosmeticAuraId
): void {
  ctx.save();
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#090e26');
  bg.addColorStop(1, '#050712');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative star glints
  ctx.fillStyle = 'rgba(200, 232, 255, 0.35)';
  const stars = [
    [0.12, 0.24],
    [0.86, 0.22],
    [0.24, 0.78],
    [0.78, 0.76],
    [0.52, 0.14],
  ];
  for (const [sx, sy] of stars) {
    ctx.beginPath();
    ctx.arc(sx * width, sy * height, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const cx = width * 0.5;
  const cy = height * 0.52;
  const orbitRx = Math.min(width * 0.34, 88);
  const orbitRy = Math.min(height * 0.32, 30);

  // Subtle preview orbit ring
  ctx.strokeStyle = 'rgba(56, 242, 255, 0.25)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, orbitRx, orbitRy, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Build synthetic smooth trail points along the elliptical orbit
  const trailPts: TrailPoint[] = [];
  const steps = 18;
  const speed = 2.1;
  for (let i = 0; i <= steps; i++) {
    const backT = ((steps - i) / steps) * 0.55;
    const ang = (elapsed - backT) * speed;
    trailPts.push({
      x: cx + Math.cos(ang) * orbitRx,
      y: cy + Math.sin(ang) * orbitRy,
      age: backT,
      maxAge: 0.58,
      fever: false,
      hue: ((elapsed - backT) * 180) % 360,
    });
  }

  const orbColor = resolveOrbPrimaryColor(orbId, elapsed, '#38f2ff', false);
  const head = trailPts[trailPts.length - 1];

  drawStyledOrbTrail(
    ctx,
    trailPts,
    9,
    orbId,
    trailId,
    trailColorId,
    orbColor,
    elapsed,
    (col, blur) => {
      ctx.shadowColor = col;
      ctx.shadowBlur = blur * 0.7;
    }
  );

  // Subtle aura indicator ring in preview if equipped
  if (auraId !== 'none') {
    ctx.save();
    ctx.strokeStyle = auraId === 'nebula_crown' ? '#ff4fd8' : auraId === 'nova_flare' ? '#ff9f1c' : '#ffe156';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(head.x, head.y, 15, elapsed * 2, elapsed * 2 + Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawStyledOrbBody(ctx, head.x, head.y, 9, orbId, orbColor, elapsed, false);
  ctx.restore();
}
