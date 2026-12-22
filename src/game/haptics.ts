export type HapticCue =
  | 'launch'
  | 'snap'
  | 'perfect'
  | 'graze'
  | 'chrono'
  | 'pbClose'
  | 'milestone'
  | 'recovery'
  | 'crash';

interface CapacitorHapticsPlugin {
  impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification?: (opts: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      Haptics?: CapacitorHapticsPlugin;
    };
  };
}

/**
 * Unified mobile haptic engine:
 * - Uses native Android/iOS Haptics via Capacitor's injected Haptics plugin when running inside Capacitor
 * - Falls back cleanly to navigator.vibrate on mobile browsers
 */
export class HapticsManager {
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled === true;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /** Backwards-compatible alias */
  public setMuted(muted: boolean): void {
    this.enabled = !muted;
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const cap = (window as CapacitorWindow).Capacitor;
    if (cap?.isNativePlatform?.() && cap.Plugins?.Haptics) return true;
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  public trigger(cue: HapticCue): void {
    if (!this.enabled || typeof window === 'undefined') return;

    const cap = (window as CapacitorWindow).Capacitor;
    const nativeHaptics = cap?.isNativePlatform?.() ? cap.Plugins?.Haptics : undefined;

    if (nativeHaptics) {
      switch (cue) {
        case 'launch':
        case 'snap':
        case 'pbClose':
          void nativeHaptics.impact?.({ style: 'LIGHT' })?.catch(() => {});
          break;
        case 'perfect':
        case 'graze':
        case 'chrono':
          void nativeHaptics.impact?.({ style: 'MEDIUM' })?.catch(() => {});
          break;
        case 'milestone':
        case 'recovery':
          void nativeHaptics.notification?.({ type: 'SUCCESS' })?.catch(() => {});
          break;
        case 'crash':
          void nativeHaptics.notification?.({ type: 'ERROR' })?.catch(() => {});
          break;
      }
      return;
    }

    // Web Vibration API fallback
    try {
      if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
      switch (cue) {
        case 'launch':
          navigator.vibrate(6);
          break;
        case 'snap':
        case 'pbClose':
          navigator.vibrate(8);
          break;
        case 'perfect':
        case 'graze':
        case 'chrono':
          navigator.vibrate(14);
          break;
        case 'milestone':
        case 'recovery':
          navigator.vibrate([14, 28, 22]);
          break;
        case 'crash':
          navigator.vibrate(38);
          break;
      }
    } catch {
      // Ignore unsupported browsers
    }
  }
}
