/**
 * Orbit Snap Alpha 1.9.2 — First-Launch Welcome Flow & Friendly Status Formatting.
 *
 * Rules:
 * - Shows ONLY after splash on Firebase-configured native Android when `welcomeChoiceCompleted` is false.
 * - Unconfigured web (and non-native web) always stays instant guest.
 * - Existing pre-1.9.2 installs migrate with `welcomeChoiceCompleted: false` so Welcome is offered ONCE
 *   without touching any existing progress, records, shards, or unlocks.
 * - Cancellation or sign-in failure stays on Welcome with clear Retry & Play as Guest options (no forced account).
 * - On Google sign-in success: checks existing cloud backup read-only (`restoreFromCloud`) and offers restore
 *   via explicit choice if found — NEVER auto-overwrites either save and NEVER auto-uploads without user action.
 * - Never stores persistent auth tokens or pretends signed in on app restart.
 */
import type { CloudBackupManager } from './cloudSync';

export const APP_VERSION_LABEL = 'Alpha 1.9.7';

export interface WelcomeEligibilityInput {
  readonly cloudConfigured: boolean;
  readonly isNativePlatform: boolean;
  readonly welcomeChoiceCompleted: boolean;
}

export function shouldShowFirstLaunchWelcome(input: WelcomeEligibilityInput): boolean {
  return (
    input.cloudConfigured === true &&
    input.isNativePlatform === true &&
    input.welcomeChoiceCompleted !== true
  );
}

/** Converts lower-level auth/network error strings into clear player-facing messages without technical clutter */
export function formatFriendlyWelcomeError(rawReason: string): string {
  const lower = rawReason.toLowerCase();
  if (lower.includes('cancel')) {
    return 'Google sign-in was cancelled. You can try again or Play as Guest.';
  }
  if (lower.includes('no_credential') || lower.includes('no google account')) {
    return 'No Google account was found on this device. You can try again or Play as Guest.';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('failed to fetch')) {
    return 'You appear to be offline. Reconnect to sign in, or Play as Guest right away.';
  }
  return 'Could not sign in with Google right now. You can retry or Play as Guest.';
}

export type WelcomeGoogleOutcome =
  | { readonly outcome: 'stay_on_welcome'; readonly message: string }
  | { readonly outcome: 'offer_restore'; readonly message: string }
  | { readonly outcome: 'close_to_home'; readonly message: string; readonly isError?: boolean };

export async function runWelcomeGoogleSignIn(params: {
  cloudManager: Pick<CloudBackupManager, 'signIn' | 'restoreFromCloud'>;
  markWelcomeCompleted: (choice: 'google') => void;
}): Promise<WelcomeGoogleOutcome> {
  const signInRes = await params.cloudManager.signIn();
  if (!signInRes.ok) {
    return {
      outcome: 'stay_on_welcome',
      message: formatFriendlyWelcomeError(signInRes.message),
    };
  }

  // Remember welcome completion locally (no persistent token stored; restart begins honestly signed out)
  params.markWelcomeCompleted('google');

  // Safely check existing backup READ-ONLY: never auto-upload and never auto-overwrite either save
  const check = await params.cloudManager.restoreFromCloud();
  if (check.status === 'conflict') {
    return {
      outcome: 'offer_restore',
      message: 'Existing cloud backup found. Choose which save you want to keep.',
    };
  }
  if (check.status === 'in_sync') {
    return {
      outcome: 'close_to_home',
      message: 'Signed in with Google. Your progress matches your cloud backup.',
    };
  }
  if (check.status === 'no_backup') {
    return {
      outcome: 'close_to_home',
      message: 'Signed in with Google. Open Settings anytime to back up your progress.',
    };
  }
  return {
    outcome: 'close_to_home',
    message: check.message || 'Signed in with Google. Your local progress is safe.',
    isError: true,
  };
}
