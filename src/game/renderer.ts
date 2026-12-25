import {SkyDirector,calm} from './sky';
import {drawWorld,drawMars,drawOuter} from './worlds';

import {
  AIM_GREEN_COLOR,
  BASE_CAPTURE_MULTIPLIER,
  CHRONO_COLOR,
  CHRONO_DURATION_JUMPS,
  FEVER_CAPTURE_MULTIPLIER,
  FEVER_COLOR,
  GLITCH_RING_COLOR,
  GRAVITY_WELL_COLOR,
  RIVAL_GHOST_COLOR,
  TURBO_RING_COLOR,
  WARP_RING_COLOR,
  WORLD_WIDTH,
} from './constants';
import { drawStyledOrbBody, drawStyledOrbTrail, resolveOrbPrimaryColor } from './cosmeticRenderer';
import { getEffectiveOrbId, getEffectiveTrailId } from './cosmetics';
import type { OrbitSnapEngine } from './engine';
import {
  clamp,
  getLaserGateState,
  getOrbitPosition,
  getSatellitePosition,
  getTangentVector,
  lerp,
} from './math';
import { QUALITY_PROFILES, type RenderQualityProfile } from './performance';
import type { AimAssistInfo, Ring } from './types';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(56, 242, 255, ${alpha.toFixed(3)})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

// Limit GPU fill on high-density tablets. CSS coordinates and hit testing stay unchanged.
export function canvasRatio(w:number,h:number,dpr:number,limit:number):number {
  return Math.min(dpr, limit, Math.max(1, Math.sqrt(2_100_000 / (w*h))));
}

export class OrbitSnapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private quality: RenderQualityProfile = QUALITY_PROFILES.high;
  private cachedBgKey = '';
  private cachedBgGrad: CanvasGradient | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D rendering context');
    }
    this.ctx = ctx;
    this.resize();
  }

  public setQualityProfile(profile: RenderQualityProfile): void {
    const dprChanged = this.quality.maxDpr !== profile.maxDpr;
    this.quality = profile;
    if (dprChanged) {
      this.resize();
    }
  }

  public getQualityProfile(): RenderQualityProfile {
    return this.quality;
  }

  private setGlow(ctx: CanvasRenderingContext2D, color: string, blur: number): void {
    const scaled = blur * this.quality.shadowBlurScale;
    if (scaled <= 0.5) {
      ctx.shadowBlur = 0;
      return;
    }
    ctx.shadowColor = color;
    ctx.shadowBlur = scaled;
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width || window.innerWidth);
    this.height = Math.max(1, rect.height || window.innerHeight);
    this.dpr = canvasRatio(this.width, this.height, window.devicePixelRatio || 1, this.quality.maxDpr);

    if (this.canvas.width === Math.round(this.width * this.dpr) &&
        this.canvas.height === Math.round(this.height * this.dpr) && this.cachedBgKey) return;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.cachedBgKey = '';
  }

  private director=new SkyDirector();
  public render(engine: OrbitSnapEngine): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const w = this.width;
    const h = this.height;
    const palette = engine.palette;

    // 1. Deep-space cached vertical gradient
    const bgKey = `${h}|${palette.bgTop}|${palette.bgBottom}`;
    if (bgKey !== this.cachedBgKey || !this.cachedBgGrad) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, palette.bgTop);
      bgGrad.addColorStop(1, palette.bgBottom);
      this.cachedBgGrad = bgGrad;
      this.cachedBgKey = bgKey;
    }
    ctx.fillStyle = this.cachedBgGrad;
    ctx.fillRect(0, 0, w, h);

    const exploring=engine.exploring,stop=engine.flightStop;
    const muted=calm(),low=this.quality.tier==='low',clock=muted||low?0:engine.elapsed;
    const aimAssist=engine.getAimAssistInfo();
    const scenic=exploring&&stop<2;
    if(scenic)drawWorld(ctx,w,h,stop===1,clock,engine.phase==='playing',low);
    if(exploring && stop===2)drawMars(ctx,w,h,clock);
    if(exploring && stop>=3)drawOuter(ctx,w,h,stop,clock,low);

    // 2. Round-coloured soft nebula clouds (framed off-center so aiming corridor stays ultra-clean)
    if (!scenic && !exploring && this.quality.enableAmbientAura) {
      this.drawNebula(ctx, engine, w, h);
    }

    // 3. Multi-layer parallax starfield & rare shooting stars (grid removed in Alpha 1.1)
    this.drawStars(ctx, engine, w, h);
    if (!low&&!muted&&!exploring) {
      this.drawShootingStars(ctx, engine, w, h);
    }


    // Compute world-to-screen transform (including subtle Bullet-Time camera zoom pulse)
    const baseScale = Math.min(w / WORLD_WIDTH, h / 720);
    const scale = baseScale * engine.cameraZoom;
    // Frame title preview rings cleanly in the open middle showcase window (zero HUD overlap)
    const anchorScreenY =
      engine.phase === 'title' ? h * (h < 680 ? 0.56 : 0.57) : h * 0.68;

    if(exploring){
      if(!muted)this.director.draw(ctx,engine,w,h,scale,anchorScreenY,aimAssist);
      if(engine.phase==='playing'){
        ctx.fillStyle=stop===2?'#03051c55':'#0207192b';ctx.fillRect(0,0,w,h);
        for(const target of [engine.getCurrentRing(),engine.getNextRing()]){
          if(!target)continue;
          const x=w/2+target.x*scale,y=anchorScreenY+(target.y-engine.cameraY)*scale;
          const r=(target.radius+48)*scale;
          const veil=ctx.createRadialGradient(x,y,0,x,y,r);
          veil.addColorStop(0,'#03071b99');veil.addColorStop(.62,'#03071b88');veil.addColorStop(1,'#03071b00');
          ctx.fillStyle=veil;ctx.fillRect(x-r,y-r,2*r,2*r);
        }
      }
    }
    // Apply camera + screen shake transform for world entities
    let shakeX = 0;
    let shakeY = 0;
    if (!muted && engine.shakeTime > 0) {
      const intensity = engine.shakeMagnitude * clamp(engine.shakeTime / 0.25, 0, 1);
      shakeX = (Math.random() * 2 - 1) * intensity;
      shakeY = (Math.random() * 2 - 1) * intensity;
    }

    ctx.save();
    ctx.translate(w * 0.5 + shakeX, anchorScreenY + shakeY);
    ctx.scale(scale, scale);
    ctx.translate(0, -engine.cameraY);

    // 4. Personal-Best Horizon Line (only visible in final 5 points!)
    this.drawBestHorizon(ctx, engine);

    // 5. Subtle flow guide line between current ring and next target ring
    const currentRing = engine.getCurrentRing();
    const nextRing = engine.getNextRing();
    if (currentRing && nextRing) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 9]);
      ctx.beginPath();
      ctx.moveTo(currentRing.x, currentRing.y);
      ctx.lineTo(nextRing.x, nextRing.y);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Mid-flight Gravity Wells & Pulsing Laser Gates (Rounds 4+)
    this.drawGravityWells(ctx, engine);
    this.drawLaserGates(ctx, engine);

    // 7. Shockwaves & Warp Hyperspace Beams (behind rings/orb for clean glow)
    if(!muted)this.drawShockwaves(ctx, engine);
    this.drawWarpBeams(ctx, engine);

    // 8. Rings & Blockers (with Green Aiming Indicator for first 3 successful jumps)

    for (let i = 0; i < engine.rings.length; i++) {
      const ring = engine.rings[i];
      const isCurrent = i === engine.currentRingIndex;
      const isNext = i === engine.currentRingIndex + 1;
      const isPast = i < engine.currentRingIndex;
      this.drawRing(
        ctx,
        engine,
        ring,
        isCurrent,
        isNext,
        isPast,
        aimAssist.active && isNext ? aimAssist : null
      );
    }

    if(currentRing && engine.weatherWarning && engine.orb.mode==='orbit' && engine.phase==='playing'){
      ctx.save();
      ctx.strokeStyle='#ffcb84';
      ctx.lineWidth=1.6;
      ctx.globalAlpha=muted ? .48 : .35+.32*engine.warningPulse;
      ctx.beginPath();
      ctx.arc(currentRing.x,currentRing.y,currentRing.radius*.76,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    }
    // 8b. Green Aiming Sweet-Spot Arc & Animated First-Time Tutorial Demo on Jumps 0..2
    if (
      aimAssist.active &&
      engine.orb.mode === 'orbit' &&
      engine.orb.alive &&
      currentRing &&
      nextRing
    ) {
      this.drawGreenAimIndicator(ctx, engine, currentRing, nextRing, aimAssist);
    }

    // 9. Mid-flight Collectibles: Energy Shards & Ice-Blue Chrono Crystals
    this.drawShards(ctx, engine);
    this.drawChronoCrystals(ctx, engine);

    // 9b. Best-Run / Rival Ghost Racer (translucent hologram ascending in real time)
    this.drawBestGhost(ctx, engine, scale, anchorScreenY + shakeY);

    // 10. Orb, Chrono Frost Aura, Trail & Tangent Sightline
    this.drawOrb(ctx, engine, aimAssist);

    // 11. Particles & Floating Score Popups
    if(!muted)this.drawParticles(ctx, engine);
    this.drawFloatingTexts(ctx, engine);

    ctx.restore();

    // 12. Subtle Chrono frost edge glow, Fever vignette, Bullet-Time edge flash & screen flash
    if (engine.chronoJumpsRemaining > 0 && engine.phase === 'playing') {
      const frostPulse = 0.09 + Math.sin(engine.elapsed * 4.5) * 0.025;
      const frost = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.34,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.74
      );
      frost.addColorStop(0, 'rgba(124, 232, 255, 0)');
      frost.addColorStop(1, `rgba(124, 232, 255, ${frostPulse.toFixed(3)})`);
      ctx.fillStyle = frost;
      ctx.fillRect(0, 0, w, h);
    }

    if (!muted && engine.feverActive) {
      const pulse = 0.1 + Math.sin(engine.elapsed * 8) * 0.04;
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.32,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      vig.addColorStop(0, 'rgba(255, 225, 86, 0)');
      vig.addColorStop(1, `rgba(255, 165, 48, ${pulse.toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    if (!muted && engine.grazeEdgeFlash > 0.005) {
      const f = clamp(engine.grazeEdgeFlash, 0, 1);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const innerR = Math.min(w, h) * 0.26;
      const outerR = Math.max(w, h) * 0.72;
      const edgeGrad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      edgeGrad.addColorStop(0, 'rgba(56, 242, 255, 0)');
      edgeGrad.addColorStop(0.62, `rgba(56, 242, 255, ${(f * 0.15).toFixed(3)})`);
      edgeGrad.addColorStop(1, `rgba(180, 248, 255, ${(f * 0.38).toFixed(3)})`);
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, w, h);
    }

    if (!muted && engine.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = engine.flashAlpha;
      ctx.fillStyle = engine.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 13. Endless Revive 3-second countdown overlay (world safely frozen)
    if (engine.phase === 'playing' && engine.reviveCountdown > 0) {
      const countNum = Math.max(1, Math.ceil(engine.reviveCountdown));
      const frac = engine.reviveCountdown - Math.floor(engine.reviveCountdown);
      const scale = 1 + frac * 0.16;

      ctx.save();
      ctx.fillStyle = 'rgba(5, 8, 22, 0.46)';
      ctx.fillRect(0, 0, w, h);

      ctx.translate(w * 0.5, h * 0.46);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = '#38f2ff';
      ctx.font = '800 12px "Inter", system-ui, -apple-system, sans-serif';
      ctx.fillText('REVIVING ON SAFE ORBIT', 0, -54);

      ctx.save();
      ctx.scale(scale, scale);
      this.setGlow(ctx, '#38f2ff', 22);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 72px "Inter", system-ui, -apple-system, sans-serif';
      ctx.fillText(String(countNum), 0, 0);
      ctx.restore();

      ctx.fillStyle = '#cfe0ff';
      ctx.font = '700 11px "Inter", system-ui, -apple-system, sans-serif';
      ctx.fillText('GET READY • SCORE KEPT', 0, 52);
      ctx.restore();
    }

    ctx.restore();
  }

  // Two reusable soft textures, independent of display resolution and camera position.
  private readonly clouds: { color: string; image: HTMLCanvasElement }[] = [];

  private cloudTexture(slot: number, color: string): HTMLCanvasElement | null {
    const cached = this.clouds[slot];
    if (cached?.color === color) return cached.image;
    const image = cached?.image ?? document.createElement('canvas');
    const size = 256;
    if (!cached) image.width = image.height = size;
    const paint = image.getContext('2d');
    if (!paint) return null;
    const half = size / 2;
    const fog = paint.createRadialGradient(half, half, 2, half, half, half);
    fog.addColorStop(0, hexToRgba(color, slot ? .1 : .11));
    fog.addColorStop(slot ? .55 : .5, hexToRgba(color, slot ? .03 : .035));
    fog.addColorStop(1, hexToRgba(color, 0));
    paint.clearRect(0, 0, size, size);
    paint.fillStyle = fog;
    paint.fillRect(0, 0, size, size);
    this.clouds[slot] = { color, image };
    return image;
  }

  private drawNebula(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    w: number,
    h: number
  ): void {
    const palette = engine.palette;
    const primary = engine.feverActive
      ? FEVER_COLOR
      : engine.chronoJumpsRemaining > 0
        ? CHRONO_COLOR
        : palette.primary;
    const secondary = palette.secondary;
    const maxDim = Math.max(w, h);
    const drift1 = ((h * 0.22 - engine.cameraY * 0.055) % (h * 1.4) + h * 1.4) % (h * 1.4) - h * 0.2;
    const drift2 = ((h * 0.78 - engine.cameraY * 0.08) % (h * 1.4) + h * 1.4) % (h * 1.4) - h * 0.2;

    if (engine.mode === 'endless' || engine.mode === 'daily') {
      const left = this.cloudTexture(0, primary);
      const right = this.cloudTexture(1, secondary);
      if (left && right) {
        const r1 = maxDim * .56, r2 = maxDim * .52;
        ctx.drawImage(left, w * .12 - r1, drift1 - r1, r1 * 2, r1 * 2);
        ctx.drawImage(right, w * .88 - r2, drift2 - r2, r2 * 2, r2 * 2);
        return;
      }
    }

    // Upper-left soft round-coloured nebula cloud
    const neb1 = ctx.createRadialGradient(
      w * 0.12,
      drift1,
      10,
      w * 0.12,
      drift1,
      maxDim * 0.56
    );
    neb1.addColorStop(0, hexToRgba(primary, 0.11));
    neb1.addColorStop(0.5, hexToRgba(primary, 0.035));
    neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, w, h);

    // Lower-right secondary nebula wash (keeps center corridor crisp & high-contrast)
    const neb2 = ctx.createRadialGradient(
      w * 0.88,
      drift2,
      10,
      w * 0.88,
      drift2,
      maxDim * 0.52
    );
    neb2.addColorStop(0, hexToRgba(secondary, 0.1));
    neb2.addColorStop(0.55, hexToRgba(secondary, 0.03));
    neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, w, h);
  }

  private drawStars(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    w: number,
    h: number
  ): void {
    ctx.save();
    const moving=!calm(),depth=engine.exploring?.26:.45;
    for (const star of engine.stars) {
      // Skip farthest faint layer on low-tier devices to save fill calls
      if (this.quality.tier === 'low' && star.layer === 0) continue;
      const sx = star.x * w;
      const rawY = star.y * h - (moving?engine.cameraY:0) * star.depth * depth;
      const sy = ((rawY % h) + h) % h;
      const twinkle = moving && this.quality.enableStarTwinkle
        ? 0.72 + 0.28 * Math.sin(engine.elapsed * (1.6 + star.layer * 0.7) + star.x * 23)
        : 0.88;
      ctx.globalAlpha = star.alpha * twinkle*(engine.exploring?(star.layer===0?.34:.63):1);
      ctx.fillStyle = engine.feverActive ? '#fff3b0' : star.tint;
      ctx.beginPath();
      ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawShootingStars(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    w: number,
    h: number
  ): void {
    if (engine.shootingStars.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of engine.shootingStars) {
      const t = clamp(s.age / s.maxAge, 0, 1);
      const alpha = Math.sin(t * Math.PI) * 0.62;
      if (alpha <= 0.01) continue;
      const x = s.x * w;
      const y = s.y * h;
      const speed = Math.hypot(s.vx * w, s.vy * h) || 1;
      const nx = (s.vx * w) / speed;
      const ny = (s.vy * h) / speed;
      const tailX = x - nx * s.length;
      const tailY = y - ny * s.length;

      const grad = ctx.createLinearGradient(x, y, tailX, tailY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.35, hexToRgba(engine.palette.primary, alpha * 0.6));
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBestHorizon(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    const rem = engine.getPbRemaining();
    if (rem === null) return;
    const best = engine.runStartBestScore;
    const nextRing = engine.getNextRing();
    if (!nextRing) return;

    const lineY = nextRing.y - nextRing.radius - 28;
    ctx.save();
    ctx.strokeStyle = rem === 1 ? 'rgba(255, 225, 86, 0.72)' : 'rgba(255, 225, 86, 0.42)';
    ctx.lineWidth = rem === 1 ? 2 : 1.4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(-210, lineY);
    ctx.lineTo(210, lineY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#ffe156';
    ctx.font = '700 10px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      engine.mode === 'daily' ? `★ DAILY BEST ${best}` : `★ BEST ${best}`,
      196,
      lineY - 6
    );
    ctx.restore();
  }

  private drawGravityWells(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const well of engine.gravityWells) {
      ctx.save();
      ctx.translate(well.x, well.y);

      const aura = ctx.createRadialGradient(
        0,
        0,
        well.coreRadius * 0.5,
        0,
        0,
        well.influenceRadius
      );
      aura.addColorStop(0, 'rgba(157, 78, 221, 0.36)');
      aura.addColorStop(0.45, 'rgba(157, 78, 221, 0.12)');
      aura.addColorStop(1, 'rgba(157, 78, 221, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, well.influenceRadius, 0, Math.PI * 2);
      ctx.fill();

      const rings = [0.98, 0.68, 0.42];
      rings.forEach((factor, idx) => {
        const r = well.influenceRadius * factor;
        const rot = well.spinPhase * (idx % 2 === 0 ? 1 : -1.3) + idx;
        ctx.save();
        ctx.rotate(rot);
        ctx.strokeStyle = GRAVITY_WELL_COLOR;
        ctx.globalAlpha = 0.22 + idx * 0.14;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([12, 16]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      ctx.strokeStyle = '#e0aaff';
      this.setGlow(ctx, GRAVITY_WELL_COLOR, 16);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, well.coreRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#090214';
      ctx.beginPath();
      ctx.arc(0, 0, well.coreRadius - 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawLaserGates(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const gate of engine.laserGates) {
      if (!gate.alive) continue;
      const state = getLaserGateState(gate);
      const x1 = gate.x - gate.halfWidth;
      const x2 = gate.x + gate.halfWidth;

      ctx.save();

      if (state === 'open') {
        ctx.strokeStyle = 'rgba(140, 210, 255, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(x1, gate.y);
        ctx.lineTo(x2, gate.y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (state === 'warn') {
        const flicker = 0.45 + 0.45 * Math.sin(engine.elapsed * 42);
        ctx.strokeStyle = `rgba(255, 184, 48, ${flicker.toFixed(2)})`;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.moveTo(x1, gate.y);
        ctx.lineTo(x2, gate.y);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = engine.palette.danger;
        this.setGlow(ctx, engine.palette.danger, 18);
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, gate.y);
        ctx.lineTo(x2, gate.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.shadowBlur = 0;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, gate.y);
        ctx.lineTo(x2, gate.y);
        ctx.stroke();
      }

      const podColor =
        state === 'active'
          ? engine.palette.danger
          : state === 'warn'
            ? '#ffb830'
            : 'rgba(160, 220, 255, 0.72)';
      for (const px of [x1, x2]) {
        ctx.fillStyle = '#0c1229';
        ctx.strokeStyle = podColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, gate.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = podColor;
        ctx.beginPath();
        ctx.arc(px, gate.y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawRing(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    ring: Ring,
    isCurrent: boolean,
    isNext: boolean,
    isPast: boolean,
    aimCue: { aligned: boolean; perfectAligned: boolean } | null
  ): void {
    const palette = engine.palette;
    const specialColor =
      ring.kind === 'turbo'
        ? TURBO_RING_COLOR
        : ring.kind === 'glitch'
          ? GLITCH_RING_COLOR
          : ring.kind === 'warp'
            ? WARP_RING_COLOR
            : null;
    const glitchTelegraph =
      isCurrent &&
      ring.kind === 'glitch' &&
      ring.flipInterval > 0 &&
      ring.flipTimer <= 0.48 &&
      Math.sin(engine.elapsed * 45) > 0;

    const lunar = engine.exploring && engine.flightStop===1;
    const primaryColor = glitchTelegraph
      ? '#ffffff'
      : specialColor ??
        (engine.feverActive && isCurrent
          ? FEVER_COLOR
          : engine.chronoJumpsRemaining > 0 && isCurrent
            ? CHRONO_COLOR
            : lunar ? '#a9dbff' : palette.primary);
    const targetColor = specialColor ?? (isNext ? lunar ? '#ce9dff' : palette.accent : palette.secondary);

    ctx.save();
    if (isPast) {
      ctx.globalAlpha = 0.24;
    } else if (!isCurrent && !isNext) {
      ctx.globalAlpha = 0.42;
    }

    // 0. Subtle motion rail for moving orbits (Tier 2+)
    if (!ring.captured && (ring.driftAmp > 2 || ring.driftAmpY > 2)) {
      ctx.save();
      ctx.strokeStyle = targetColor;
      ctx.globalAlpha = isNext ? 0.24 : 0.1;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      if (ring.driftAmpY > 2) {
        ctx.ellipse(ring.baseX, ring.baseY, ring.driftAmp, ring.driftAmpY, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(ring.baseX - ring.driftAmp, ring.baseY);
        ctx.lineTo(ring.baseX + ring.driftAmp, ring.baseY);
      }
      ctx.stroke();

      if (ring.driftAmpY <= 2) {
        ctx.setLineDash([]);
        ctx.fillStyle = targetColor;
        ctx.beginPath();
        ctx.arc(ring.baseX - ring.driftAmp, ring.baseY, 2.5, 0, Math.PI * 2);
        ctx.arc(ring.baseX + ring.driftAmp, ring.baseY, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 1. Soft capture halo on upcoming target ring
    if (isNext) {
      const perks = engine.getActivePerks();
      const captureMult =
        (engine.feverActive || engine.feverShield
          ? FEVER_CAPTURE_MULTIPLIER
          : BASE_CAPTURE_MULTIPLIER) * perks.captureRadiusMult;
      const haloR = ring.radius * captureMult;
      const haloPulse = 1 + Math.sin(engine.elapsed * 4.5) * 0.025;

      ctx.save();
      ctx.strokeStyle = aimCue?.aligned
        ? AIM_GREEN_COLOR
        : engine.feverShield
          ? FEVER_COLOR
          : targetColor;
      ctx.globalAlpha = aimCue?.aligned ? 0.78 : engine.feverShield ? 0.34 : 0.18;
      ctx.lineWidth = aimCue?.aligned ? 3.0 : engine.feverShield ? 2.5 : 1.5;
      ctx.setLineDash(aimCue?.aligned ? [] : [6, 7]);
      if (aimCue?.aligned) {
        this.setGlow(ctx, AIM_GREEN_COLOR, 14);
      }
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, haloR * haloPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Main orbit track ring
    const ringStroke = isCurrent
      ? primaryColor
      : isNext
        ? targetColor
        : specialColor ?? palette.secondary;
    ctx.save();
    ctx.strokeStyle = ringStroke;
    ctx.lineWidth = isCurrent ? 3.2 : isNext ? 2.6 : 1.8;
    this.setGlow(ctx, ringStroke, isCurrent || isNext ? 14 + ring.pulse * 14 : 6);
    if (ring.kind === 'glitch') {
      ctx.setLineDash([14, 6]);
    }
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius + ring.pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (ring.kind === 'warp') {
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(
        ring.x,
        ring.y,
        Math.max(10, ring.radius - 8),
        engine.elapsed * 2,
        engine.elapsed * 2 + Math.PI * 2
      );
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    if (ring.kind !== 'normal' && !isPast) {
      ctx.save();
      ctx.fillStyle = specialColor ?? '#ffffff';
      ctx.globalAlpha = isCurrent || isNext ? 0.92 : 0.5;
      ctx.font = '800 9px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const badgeText =
        ring.kind === 'turbo' ? '2× TURBO' : ring.kind === 'glitch' ? '⇄ FLIP' : '✦ WARP';
      ctx.fillText(badgeText, ring.x, ring.y + ring.radius * 0.56);
      ctx.restore();
    }

    // 3. Spin direction tick indicators
    if (isNext || (!isCurrent && !isPast)) {
      const spinPhase = engine.elapsed * ring.angularSpeed * ring.direction * 0.6;
      ctx.save();
      ctx.strokeStyle = ringStroke;
      ctx.globalAlpha = isNext ? 0.72 : 0.35;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let k = 0; k < 2; k++) {
        const a = spinPhase + k * Math.PI;
        const arcLen = 0.28 * ring.direction;
        ctx.beginPath();
        ctx.arc(
          ring.x,
          ring.y,
          ring.radius - 7,
          ring.direction === 1 ? a : a + arcLen,
          ring.direction === 1 ? a + arcLen : a
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Decay energy arc on active anchor ring
    if (isCurrent && Number.isFinite(ring.decayTotal) && engine.phase === 'playing') {
      const ratio = clamp(ring.decayRemaining / ring.decayTotal, 0, 1);
      const urgent = ring.decayRemaining <= 1.25;
      const decayColor = urgent ? palette.danger : ratio < 0.45 ? '#ffb830' : primaryColor;

      ctx.save();
      ctx.strokeStyle = decayColor;
      ctx.lineWidth = urgent ? 4.5 : 3.4;
      ctx.lineCap = 'round';
      this.setGlow(ctx, decayColor, urgent ? 18 : 10);
      const startA = -Math.PI / 2;
      const endA = startA + Math.PI * 2 * ratio;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius + 9.5, startA, endA);
      ctx.stroke();
      ctx.restore();
    }

    // 4b. Chrono Crystal 3-pip remaining indicator directly beneath active ring
    if (isCurrent && engine.chronoJumpsRemaining > 0 && engine.phase === 'playing') {
      ctx.save();
      const pipY = ring.y + ring.radius + 20;
      const gap = 12;
      for (let k = 0; k < CHRONO_DURATION_JUMPS; k++) {
        const px = ring.x + (k - 1) * gap;
        const lit = k < engine.chronoJumpsRemaining;
        ctx.fillStyle = lit ? CHRONO_COLOR : 'rgba(124, 232, 255, 0.2)';
        ctx.strokeStyle = CHRONO_COLOR;
        ctx.lineWidth = 1.2;
        if (lit) this.setGlow(ctx, CHRONO_COLOR, 8);
        else ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(px, pipY - 4);
        ctx.lineTo(px + 3.5, pipY);
        ctx.lineTo(px, pipY + 4);
        ctx.lineTo(px - 3.5, pipY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Perfect Bullseye Core
    const coreColor = aimCue?.aligned
      ? AIM_GREEN_COLOR
      : aimCue?.perfectAligned
        ? '#ffe156'
        : isNext
          ? targetColor
          : isCurrent
            ? primaryColor
            : palette.secondary;

    if (isNext) {
      const effectivePerfect = ring.perfectRadius * engine.getActivePerks().perfectRadiusMult;
      ctx.save();
      ctx.strokeStyle = coreColor;
      ctx.globalAlpha = aimCue?.aligned ? 0.92 : aimCue?.perfectAligned ? 0.85 : 0.36;
      ctx.lineWidth = aimCue?.aligned || aimCue?.perfectAligned ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, effectivePerfect, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    const coreGrad = ctx.createRadialGradient(ring.x, ring.y, 1, ring.x, ring.y, isNext ? 15 : 10);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.4, coreColor);
    coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, isNext ? 15 : 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, isNext ? 4.2 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 6. Crimson Satellite Blockers
    for (const blocker of ring.blockers) {
      if (!blocker.alive) continue;
      const pos = getSatellitePosition(ring, blocker);
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(blocker.angle * 2);

      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, blocker.radius * 2.2);
      glow.addColorStop(0, 'rgba(255, 56, 100, 0.9)');
      glow.addColorStop(0.5, 'rgba(255, 56, 100, 0.35)');
      glow.addColorStop(1, 'rgba(255, 56, 100, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, blocker.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      const r = blocker.radius;
      ctx.fillStyle = palette.danger;
      ctx.strokeStyle = '#ffd1dc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.2);
      ctx.lineTo(r * 1.2, 0);
      ctx.lineTo(0, r * 1.2);
      ctx.lineTo(-r * 1.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawShards(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const shard of engine.shards) {
      if (shard.collected) continue;
      const pulse = 1 + Math.sin(shard.pulsePhase) * 0.14;
      const r = shard.radius * pulse;

      ctx.save();
      ctx.translate(shard.x, shard.y);
      ctx.rotate(Math.sin(shard.pulsePhase * 0.5) * 0.25);

      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.5);
      glow.addColorStop(0, 'rgba(255, 240, 160, 0.95)');
      glow.addColorStop(0.45, 'rgba(255, 225, 86, 0.38)');
      glow.addColorStop(1, 'rgba(255, 225, 86, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe156';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r * 1.25);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawChronoCrystals(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const crystal of engine.chronoCrystals) {
      if (crystal.collected) continue;
      const pulse = 1 + Math.sin(crystal.pulsePhase) * 0.12;
      const r = crystal.radius * pulse;

      ctx.save();
      ctx.translate(crystal.x, crystal.y);

      // Soft ice-blue radial aura
      const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.7);
      aura.addColorStop(0, 'rgba(232, 251, 255, 0.92)');
      aura.addColorStop(0.42, 'rgba(124, 232, 255, 0.45)');
      aura.addColorStop(1, 'rgba(124, 232, 255, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.7, 0, Math.PI * 2);
      ctx.fill();

      // Rotating hexagonal ice crystal prism
      ctx.rotate(crystal.pulsePhase * 0.35);
      ctx.fillStyle = CHRONO_COLOR;
      ctx.strokeStyle = '#eefbff';
      ctx.lineWidth = 1.6;
      this.setGlow(ctx, CHRONO_COLOR, 12);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.35);
      ctx.lineTo(r * 0.72, -r * 0.42);
      ctx.lineTo(r * 0.72, r * 0.42);
      ctx.lineTo(0, r * 1.35);
      ctx.lineTo(-r * 0.72, r * 0.42);
      ctx.lineTo(-r * 0.72, -r * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crisp crystalline facet line
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.9);
      ctx.lineTo(0, r * 0.9);
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawGreenAimIndicator(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    currentRing: Ring,
    nextRing: Ring,
    aim: AimAssistInfo
  ): void {
    if (aim.perfectAngle === null) return;

    const halfArc = clamp(aim.windowHalfAngle * 0.88, 0.14, 0.44);
    const startA = aim.perfectAngle - halfArc;
    const endA = aim.perfectAngle + halfArc;
    const idealPos = getOrbitPosition(
      currentRing.x,
      currentRing.y,
      currentRing.radius,
      aim.perfectAngle
    );
    const pulse = 0.72 + 0.28 * Math.sin(engine.elapsed * 8.5);
    const isTutorial = !engine.stats.onboardingCompleted && engine.successfulJumps === 0;

    ctx.save();

    // 1. Bright neon green launch corridor from sweet-spot node toward target ring
    const corridorGrad = ctx.createLinearGradient(idealPos.x, idealPos.y, nextRing.x, nextRing.y);
    corridorGrad.addColorStop(
      0,
      aim.aligned ? 'rgba(45, 255, 155, 0.65)' : 'rgba(45, 255, 155, 0.24)'
    );
    corridorGrad.addColorStop(
      1,
      aim.aligned ? 'rgba(45, 255, 155, 0.28)' : 'rgba(45, 255, 155, 0.05)'
    );
    ctx.strokeStyle = corridorGrad;
    ctx.lineWidth = aim.aligned ? 4 : 2.2;
    ctx.setLineDash(aim.aligned ? [] : [6, 7]);
    ctx.beginPath();
    ctx.moveTo(idealPos.x, idealPos.y);
    ctx.lineTo(nextRing.x, nextRing.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Green sweet-spot arc directly on the active orbit ring
    ctx.strokeStyle = AIM_GREEN_COLOR;
    this.setGlow(ctx, AIM_GREEN_COLOR, aim.aligned ? 18 : 10);
    ctx.globalAlpha = aim.aligned ? 0.98 : 0.68 * pulse;
    ctx.lineWidth = aim.aligned ? 6.5 : 4.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(currentRing.x, currentRing.y, currentRing.radius, startA, endA);
    ctx.stroke();

    if(engine.exploring&&engine.flightStop===4&&!calm()){
      ctx.save();ctx.shadowBlur=0;ctx.fillStyle='#ffdfa8';ctx.globalAlpha=.72;
      for(let j=0;j<12;j++){
        const a=startA+(endA-startA)*((j/12+engine.elapsed*.24)%1);
        ctx.beginPath();ctx.arc(currentRing.x+(currentRing.radius+11)*Math.cos(a),currentRing.y+(currentRing.radius+11)*Math.sin(a),1,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
    // 3. Glowing sweet-spot node on the current ring
    ctx.fillStyle = aim.aligned ? '#ffffff' : AIM_GREEN_COLOR;
    ctx.globalAlpha = aim.aligned ? 1 : 0.85;
    ctx.beginPath();
    ctx.arc(idealPos.x, idealPos.y, aim.aligned ? 5.2 : 3.8, 0, Math.PI * 2);
    ctx.fill();

    // 4. Animated first-time demo (smooth phantom orb orbiting into green arc -> tap ripple -> flight to Ring 1)
    if (isTutorial) {
      const cycle = (engine.elapsed * 0.55) % 1; // ~1.8s smooth loop
      if (cycle < 0.5) {
        // Phase A: Phantom demo orb gliding along ring toward the green sweet spot
        const u = cycle / 0.5;
        const demoAngle = aim.perfectAngle - currentRing.direction * lerp(1.15, 0, u);
        const dp = getOrbitPosition(currentRing.x, currentRing.y, currentRing.radius, demoAngle);
        ctx.save();
        ctx.fillStyle = AIM_GREEN_COLOR;
        ctx.globalAlpha = 0.25 + u * 0.45;
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Phase B: Tap ripple at green sweet spot + demo orb slingshotting into nextRing
        const u = (cycle - 0.5) / 0.5;
        ctx.save();
        ctx.strokeStyle = AIM_GREEN_COLOR;
        ctx.globalAlpha = (1 - u) * 0.8;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(idealPos.x, idealPos.y, 7 + u * 24, 0, Math.PI * 2);
        ctx.stroke();

        const eased = 1 - Math.pow(1 - u, 2);
        const mx = lerp(idealPos.x, nextRing.x, eased);
        const my = lerp(idealPos.y, nextRing.y, eased);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.85;
        ctx.beginPath();
        ctx.arc(mx, my, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Live synchronized on-canvas prompt below current ring
      const promptY = currentRing.y + currentRing.radius + 32;
      ctx.globalAlpha = 0.95;
      ctx.font = '800 12px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (aim.aligned) {
        this.setGlow(ctx, AIM_GREEN_COLOR, 14);
        ctx.fillStyle = AIM_GREEN_COLOR;
        ctx.fillText('TAP NOW! ⚡', currentRing.x, promptY);
      } else {
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(215, 240, 255, 0.85)';
        ctx.fillText('TAP WHEN ORB HITS GREEN ARC', currentRing.x, promptY);
      }
    }

    ctx.restore();
  }

  private drawBestGhost(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine, scale:number, anchor:number): void {
    const ghost = engine.getGhostState();
    if (!ghost) return;
    // A personal best often runs far ahead. Skip off-screen paints only.
    if (engine.mode === 'endless' || engine.mode === 'daily') {
      const y = anchor + (ghost.y - engine.cameraY) * scale;
      const margin = 80 * scale + 24;
      if (y < -margin || y > this.height + margin) return;
    }

    const isRival = engine.mode === 'challenge';
    const r = engine.orb.radius;
    const pulse = 0.85 + 0.15 * Math.sin(engine.elapsed * 7);
    const baseAlpha = ghost.finished ? 0.4 : 0.62;
    const strokeCol = isRival ? RIVAL_GHOST_COLOR : '#9bf6ff';
    const labelCol = isRival ? '#ffd1f7' : '#bff6ff';
    const auraMid = isRival
      ? `rgba(255, 79, 216, ${(baseAlpha * 0.48).toFixed(3)})`
      : `rgba(120, 238, 255, ${(baseAlpha * 0.45).toFixed(3)})`;
    const auraEnd = isRival ? 'rgba(255, 79, 216, 0)' : 'rgba(120, 238, 255, 0)';
    const labelText = isRival ? (engine.activeChallenge?.challengerName ?? 'RIVAL') : 'BEST';

    ctx.save();
    ctx.translate(ghost.x, ghost.y);

    for (let k = 1; k <= 3; k++) {
      ctx.save();
      ctx.globalAlpha = baseAlpha * (0.34 - k * 0.08);
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, k * 11, Math.max(2, r * (0.9 - k * 0.18)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const aura = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.5);
    aura.addColorStop(0, `rgba(255, 244, 255, ${(baseAlpha * 0.85).toFixed(3)})`);
    aura.addColorStop(0.45, auraMid);
    aura.addColorStop(1, auraEnd);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(-engine.elapsed * 2.4);
    ctx.strokeStyle = strokeCol;
    ctx.globalAlpha = baseAlpha * pulse;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = isRival
      ? `rgba(255, 224, 248, ${(baseAlpha * 0.94).toFixed(3)})`
      : `rgba(224, 251, 252, ${(baseAlpha * 0.92).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = Math.min(0.92, baseAlpha + 0.25);
    ctx.fillStyle = labelCol;
    this.setGlow(ctx, strokeCol, 8);
    ctx.font = '800 8.5px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(labelText, 0, -r - 8);

    ctx.restore();
  }

  private drawOrb(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    aimAssist: AimAssistInfo
  ): void {
    const orb = engine.orb;
    const palette = engine.palette;
    const effectiveSkinId = getEffectiveOrbId(engine.stats);
    const effectiveTrailId = getEffectiveTrailId(engine.stats);
    const orbColor = resolveOrbPrimaryColor(
      effectiveSkinId,
      engine.elapsed,
      palette.primary,
      engine.feverActive
    );

    if (effectiveTrailId==='lunar' && orb.alive && orb.mode==='orbit') {
      const ring=engine.getCurrentRing();
      ctx.save();
      ctx.translate(ring.x,ring.y);
      ctx.rotate(orb.angle);
      ctx.scale(1,-ring.direction);
      ctx.globalCompositeOperation='lighter';
      for(let j=1;j<=24;j++){
        const d=j/24,angle=d*1.04;
        ctx.globalAlpha=(1-d)*.85;
        for(const k of [-1,1]){
          const rad=ring.radius+k*(3+Math.sin(d*4)*3);
          ctx.strokeStyle=k===1?'#8aa5ff':'#bcf9ff';
          ctx.lineWidth=2.8-1.6*d;
          ctx.beginPath();ctx.arc(0,0,rad,angle-.045,angle);ctx.stroke();
        }
        if(j%5===0){
          const rad=ring.radius+(j%2?1:-1)*10;
          const x=rad*Math.cos(angle),y=rad*Math.sin(angle);
          const z=2.5+Math.sin(engine.elapsed*6+j);
          ctx.fillStyle='#e7ffff';ctx.beginPath();ctx.moveTo(x,y-z*1.7);
          ctx.lineTo(x+z*.65,y);ctx.lineTo(x,y+z*1.7);ctx.lineTo(x-z*.65,y);ctx.fill();
        }
      }
      ctx.restore();
    }
    if (orb.trail.length > 1) {
      drawStyledOrbTrail(
        ctx,
        orb.trail,
        orb.radius,
        effectiveSkinId,
        effectiveTrailId,
        engine.stats.selectedTrailColor,
        orbColor,
        engine.elapsed,
        (col, blur) => this.setGlow(ctx, col, blur)
      );
    }

    if (!orb.alive) return;

    if(engine.exploring && (engine.novaCharge>=2||engine.novaLeft)){
      const hot=engine.novaLeft>0;
      const power=hot?1:engine.novaCharge/6;
      ctx.save();
      ctx.globalCompositeOperation='lighter';
      const trail=orb.trail;
      for(let j=Math.max(1,trail.length-16);j<trail.length;j++){
        const d=1-(trail.length-j)/17;
        ctx.globalAlpha=d*power*.78;
        ctx.strokeStyle=j%3?'#ff892e':'#ffe995';
        ctx.lineWidth=orb.radius*d*power;
        ctx.beginPath();ctx.moveTo(trail[j-1].x,trail[j-1].y);ctx.lineTo(trail[j].x,trail[j].y);ctx.stroke();
      }
      ctx.translate(orb.x,orb.y);
      ctx.globalAlpha=power;
      const r=orb.radius;
      const g=ctx.createRadialGradient(0,0,r*.3,0,0,r*3.6);
      g.addColorStop(0,'#fff7b2');g.addColorStop(.33,'#ff9420bb');g.addColorStop(1,'#ff732000');
      ctx.fillStyle=g;ctx.fillRect(-4*r,-4*r,8*r,8*r);
      if(hot||engine.novaCharge>=3){
        ctx.rotate(calm()?0:engine.elapsed*1.6);ctx.fillStyle=hot?'#ffcc6d':'#ffc455aa';
        for(let j=0;j<12;j++){
          ctx.rotate(Math.PI/6);ctx.beginPath();ctx.moveTo(r*.7,-r*.23);
          ctx.lineTo(r*(hot?(j%3===0?2.45:1.55):1.32),0);ctx.lineTo(r*.7,r*.23);ctx.fill();
        }
      }
      ctx.restore();
    }

    // Tangent launch sightline when orbiting
    if (orb.mode === 'orbit') {
      const currentRing = engine.getCurrentRing();
      const tangent = getTangentVector(orb.angle, currentRing.direction);
      const greenLocked = aimAssist.active && aimAssist.aligned;
      const sightLen = greenLocked ? 112 : aimAssist.active ? 76 : 48;
      const startX = orb.x + tangent.x * (orb.radius + 4);
      const startY = orb.y + tangent.y * (orb.radius + 4);
      const endX = orb.x + tangent.x * (orb.radius + sightLen);
      const endY = orb.y + tangent.y * (orb.radius + sightLen);

      ctx.save();
      const sightColor = greenLocked
        ? AIM_GREEN_COLOR
        : engine.feverActive
          ? FEVER_COLOR
          : '#ffffff';
      const grad = ctx.createLinearGradient(startX, startY, endX, endY);
      grad.addColorStop(0, sightColor);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = greenLocked ? 3.2 : 2.2;
      ctx.lineCap = 'round';
      ctx.setLineDash(greenLocked ? [] : [5, 5]);
      if (greenLocked) {
        this.setGlow(ctx, AIM_GREEN_COLOR, 12);
      }
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);

      const tipX = orb.x + tangent.x * (orb.radius + 13);
      const tipY = orb.y + tangent.y * (orb.radius + 13);
      const perpX = -tangent.y;
      const perpY = tangent.x;
      ctx.fillStyle = sightColor;
      ctx.globalAlpha = greenLocked ? 1 : 0.88;
      ctx.beginPath();
      ctx.moveTo(tipX + tangent.x * 5, tipY + tangent.y * 5);
      ctx.lineTo(tipX - tangent.x * 3 + perpX * 4.5, tipY - tangent.y * 3 + perpY * 4.5);
      ctx.lineTo(tipX - tangent.x * 3 - perpX * 4.5, tipY - tangent.y * 3 - perpY * 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Chrono Crystal icy frost aura around orb when active
    if (engine.chronoJumpsRemaining > 0) {
      ctx.save();
      ctx.strokeStyle = CHRONO_COLOR;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.globalAlpha = 0.72 + Math.sin(engine.elapsed * 7) * 0.18;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius + (engine.feverShield ? 10 : 6.5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Fever Shield aura ring around orb
    if (engine.feverShield) {
      ctx.save();
      ctx.strokeStyle = FEVER_COLOR;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.72 + Math.sin(engine.elapsed * 12) * 0.2;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Visual-only level-unlocked cosmetic orb aura (zero gameplay/hitbox effect)
    this.drawCosmeticAura(ctx, engine, orb.x, orb.y, orb.radius);

    if(engine.exploring&&engine.novaLeft){
      const g=ctx.createRadialGradient(orb.x,orb.y,0,orb.x,orb.y,orb.radius);
      g.addColorStop(0,'white');g.addColorStop(.65,'#fff8cb');g.addColorStop(1,'#ff991c');
      ctx.save();ctx.fillStyle=g;ctx.beginPath();ctx.arc(orb.x,orb.y,orb.radius,0,Math.PI*2);ctx.fill();ctx.restore();
      return;
    }
    // Distinct animated orb body (compact around radius; never obscures aim arc/sightline)
    drawStyledOrbBody(
      ctx,
      orb.x,
      orb.y,
      orb.radius,
      effectiveSkinId,
      orbColor,
      engine.elapsed,
      engine.feverActive
    );
  }

  /** Strictly visual level-unlocked orb auras — zero hitbox, physics, or aiming impact */
  private drawCosmeticAura(
    ctx: CanvasRenderingContext2D,
    engine: OrbitSnapEngine,
    x: number,
    y: number,
    radius: number
  ): void {
    const aura = engine.stats.selectedAura;
    if (!aura || aura === 'none') return;

    const t = engine.elapsed;
    ctx.save();
    ctx.translate(x, y);

    if (aura === 'stardust') {
      const orbitR = radius + 8.5;
      for (let i = 0; i < 5; i++) {
        const ang = t * 2.1 + (i * Math.PI * 2) / 5;
        const px = Math.cos(ang) * orbitR;
        const py = Math.sin(ang) * orbitR;
        ctx.fillStyle = i % 2 === 0 ? '#ffe156' : '#7cf6ff';
        ctx.globalAlpha = 0.58 + Math.sin(t * 5 + i * 1.4) * 0.24;
        ctx.beginPath();
        ctx.arc(px, py, i % 2 === 0 ? 1.9 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (aura === 'comet_halo') {
      const r = radius + 8;
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#38f2ff';
      ctx.globalAlpha = 0.62;
      const a1 = t * 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r, a1, a1 + 1.35);
      ctx.stroke();

      ctx.strokeStyle = '#a8f8ff';
      ctx.globalAlpha = 0.52;
      const a2 = -t * 2.1 + Math.PI;
      ctx.beginPath();
      ctx.arc(0, 0, r, a2, a2 + 1.1);
      ctx.stroke();
    } else if (aura === 'nebula_crown') {
      const r = radius + 9;
      ctx.strokeStyle = '#ff4fd8';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.58;
      ctx.rotate(t * 1.4);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#d38bff';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * r, Math.sin(ang) * r, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (aura === 'nova_flare') {
      ctx.rotate(t * 1.15);
      ctx.strokeStyle = '#ff9f1c';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.65;
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        const inner = radius + 4.5;
        const outer = radius + 9.5 + (i % 2 === 0 ? 2 : 0);
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
        ctx.stroke();
      }
    } else if (aura === 'eclipse_ring') {
      ctx.strokeStyle = '#a86bff';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 8.2, t * 1.7, t * 1.7 + Math.PI * 1.35);
      ctx.stroke();

      ctx.strokeStyle = '#38f2ff';
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 11.2, -t * 1.35, -t * 1.35 + Math.PI * 1.15);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const sw of engine.shockwaves) {
      const life = clamp(1 - sw.age / sw.maxAge, 0, 1);
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = life * 0.85;
      ctx.lineWidth = sw.lineWidth * life;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawWarpBeams(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const wb of engine.warpBeams) {
      const life = clamp(1 - wb.age / wb.maxAge, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      ctx.strokeStyle = wb.color;
      this.setGlow(ctx, wb.color, 22);
      ctx.globalAlpha = life * 0.85;
      ctx.lineWidth = Math.max(2, 16 * life);
      ctx.beginPath();
      ctx.moveTo(wb.x1, wb.y1);
      ctx.lineTo(wb.x2, wb.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.shadowBlur = 0;
      ctx.globalAlpha = life * 0.95;
      ctx.lineWidth = Math.max(1, 4.5 * life);
      ctx.beginPath();
      ctx.moveTo(wb.x1, wb.y1);
      ctx.lineTo(wb.x2, wb.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of engine.particles) {
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * p.alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: OrbitSnapEngine): void {
    for (const ft of engine.floatingTexts) {
      const t = ft.age / ft.maxAge;
      const alpha = t < 0.2 ? t / 0.2 : clamp(1 - (t - 0.2) / 0.8, 0, 1);
      const pop = t < 0.16 ? 0.75 + (t / 0.16) * 0.35 : 1.0;

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(ft.scale * pop, ft.scale * pop);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      this.setGlow(ctx, ft.color, 12);
      ctx.fillStyle = ft.color;
      ctx.font = '800 16px "Inter", system-ui, -apple-system, sans-serif';
      ctx.fillText(ft.text, 0, 0);

      if (ft.subtext) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px "Inter", system-ui, -apple-system, sans-serif';
        ctx.fillText(ft.subtext, 0, 16);
      }
      ctx.restore();
    }
  }
}
