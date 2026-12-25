export type QualityTier = 'high' | 'medium' | 'low';

export interface RenderQualityProfile {
  tier: QualityTier;
  maxDpr: number;
  shadowBlurScale: number;
  enableAmbientAura: boolean;
  enableStarTwinkle: boolean;
  particleScale: number;
  maxParticles: number;
}

export const QUALITY_PROFILES: Record<QualityTier, RenderQualityProfile> = {
  high: {
    tier: 'high',
    maxDpr: 2.0,
    shadowBlurScale: 1.0,
    enableAmbientAura: true,
    enableStarTwinkle: true,
    particleScale: 1.0,
    maxParticles: 120,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.5,
    shadowBlurScale: 0.55,
    enableAmbientAura: true,
    enableStarTwinkle: false,
    particleScale: 0.65,
    maxParticles: 72,
  },
  low: {
    tier: 'low',
    maxDpr: 1.0,
    shadowBlurScale: 0,
    enableAmbientAura: false,
    enableStarTwinkle: false,
    particleScale: 0.4,
    maxParticles: 40,
  },
};

/**
 * Monitors rolling frame duration and steps down render quality on low-end / mid-range
 * Android devices to preserve a stable 60 FPS target.
 */
export class PerformanceMonitor {
  private tier: QualityTier;
  private emaFrameMs = 16.67;
  private slowStreak = 0;
  private fastStreak = 0;
  private frameCount = 0;
  private postAdSamples = 0;
  private postAdMisses = 0;
  private recoveryHold = 0;

  public beginAdRecovery(): void {
    this.emaFrameMs = 16.67;
    this.slowStreak = this.fastStreak = this.postAdMisses = 0;
    this.postAdSamples = 12;
    this.recoveryHold = 0;
  }


  constructor(initialTier?: QualityTier) {
    this.tier = initialTier ?? PerformanceMonitor.detectInitialTier();
  }

  public static detectInitialTier(): QualityTier {
    if (typeof navigator === 'undefined') return 'high';
    const cores = navigator.hardwareConcurrency ?? 6;
    const memGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    if (cores <= 2 || memGb <= 2) return 'low';
    if (cores <= 4 || memGb <= 3) return 'medium';
    return 'high';
  }

  public getTier(): QualityTier {
    return this.tier;
  }

  public getProfile(): RenderQualityProfile {
    return QUALITY_PROFILES[this.tier];
  }

  public getEstimatedFps(): number {
    return Math.round(1000 / Math.max(4, this.emaFrameMs));
  }

  public getAverageFrameMs(): number {
    return Math.round(this.emaFrameMs * 10) / 10;
  }

  /**
   * Feeds a measured frame delta in milliseconds.
   * Returns true if the quality tier changed (so the renderer can update DPR).
   */
  public recordFrame(dtMs: number, activePlay = true): boolean {
    if (!activePlay && (this.postAdSamples > 0 || this.recoveryHold > 0)) return false;
    if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > 250) return false;
    this.frameCount += 1;
    // Exponential moving average over ~20 frames
    this.emaFrameMs = this.emaFrameMs * 0.9 + dtMs * 0.1;

    // After a fullscreen ad, respond to a cluster of missed frames, not a single hitch.
    if (this.postAdSamples > 0) {
      this.postAdSamples--;
      if (dtMs >= 30 && ++this.postAdMisses >= 4) {
        this.postAdSamples = 0;
        this.recoveryHold = 300;
        if (this.tier !== 'low') {
          this.tier = this.tier === 'high' ? 'medium' : 'low';
          this.slowStreak = this.fastStreak = 0;
          return true;
        }
      }
    }
    if (this.recoveryHold > 0) this.recoveryHold--;
    // Wait a tiny warmup window before adapting
    if (this.frameCount < 25) return false;

    const prev = this.tier;
    if (this.emaFrameMs > 21.5) {
      this.slowStreak += 1;
      this.fastStreak = 0;
      if (this.slowStreak >= 30) {
        this.slowStreak = 0;
        if (this.tier === 'high') this.tier = 'medium';
        else if (this.tier === 'medium') this.tier = 'low';
      }
    } else if (this.emaFrameMs < 15.2 && !this.recoveryHold) {
      this.fastStreak += 1;
      this.slowStreak = 0;
      if (this.fastStreak >= 120) {
        this.fastStreak = 0;
        if (this.tier === 'low') this.tier = 'medium';
        else if (this.tier === 'medium') this.tier = 'high';
      }
    } else {
      this.slowStreak = Math.max(0, this.slowStreak - 1);
      this.fastStreak = 0;
    }

    return this.tier !== prev;
  }
}
