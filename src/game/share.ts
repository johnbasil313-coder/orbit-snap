import { CANONICAL_PUBLIC_URL } from './challenge';
import type { GameSnapshot, MedalTier, ShotOutcome } from './types';

export { CANONICAL_PUBLIC_URL };

export const SHOT_EMOJI: Record<ShotOutcome, string> = {
  perfect: '🟣',
  snap: '🔵',
  turbo: '⚡',
  graze: '✨',
  crash: '💥',
};

const MEDAL_SHARE_LABEL: Record<MedalTier, string> = {
  none: '',
  bronze: '🥉 Bronze',
  silver: '🥈 Silver',
  gold: '🥇 Gold',
  prism: '💎 Prism',
};

/** Formats a run's per-shot outcome history into compact Wordle-style emoji rows */
export function formatShotGrid(
  history: readonly ShotOutcome[],
  perRow = 8,
  maxVisible = 32
): string {
  if (history.length === 0) return '';

  const chunkRows = (items: readonly ShotOutcome[]): string[] => {
    const rows: string[] = [];
    for (let i = 0; i < items.length; i += perRow) {
      rows.push(
        items
          .slice(i, i + perRow)
          .map((shot) => SHOT_EMOJI[shot])
          .join('')
      );
    }
    return rows;
  };

  if (history.length <= maxVisible) {
    return chunkRows(history).join('\n');
  }

  // Keep the opening row and final rows (always including the finishing crash) for marathon runs
  const headCount = Math.min(perRow, Math.floor(maxVisible / 2));
  const tailCount = Math.max(perRow, maxVisible - headCount);
  const omitted = history.length - headCount - tailCount;
  const headRows = chunkRows(history.slice(0, headCount));
  const tailRows = chunkRows(history.slice(history.length - tailCount));
  return [...headRows, `… (+${omitted} more)`, ...tailRows].join('\n');
}

/** Builds a clean multi-line Wordle-style share card with canonical public URL (never localhost/query leakage) */
export function formatShareCard(snap: GameSnapshot): string {
  const header =
    snap.mode === 'daily'
      ? `Orbit Snap Daily ${snap.dailyDate}`
      : snap.mode === 'challenge' && snap.challenge
        ? `Orbit Snap VS ${snap.challenge.challengerName}`
        : 'Orbit Snap Endless';

  const medalText = MEDAL_SHARE_LABEL[snap.medal];
  let challengeResult = '';
  if (snap.mode === 'challenge' && snap.challenge) {
    const diff = snap.score - snap.challenge.targetScore;
    if (diff > 0) {
      challengeResult = `🏆 Won by +${diff} (${snap.score} vs ${snap.challenge.targetScore})`;
    } else if (diff === 0) {
      challengeResult = `🤝 Tied (${snap.score} vs ${snap.challenge.targetScore})`;
    } else {
      challengeResult = `⚔️ ${snap.score} vs ${snap.challenge.targetScore} (${Math.abs(diff)} short)`;
    }
  }
  const summaryParts = [
    ...(challengeResult ? [challengeResult] : [`Score: ${snap.score}`]),
    ...(medalText ? [medalText] : []),
    `Round ${snap.tier + 1}`,
  ];

  const lines: string[] = [header, summaryParts.join(' • ')];

  const grid = formatShotGrid(snap.shotHistory, 8, 32);
  if (grid) {
    lines.push('', grid);
  }

  lines.push('', CANONICAL_PUBLIC_URL);

  return lines.join('\n');
}

export type ShareOutcomeStatus = 'shared' | 'copied' | 'cancelled' | 'downloaded' | 'error';

export interface ShareResult {
  status: ShareOutcomeStatus;
  message: string;
}

export interface SharePayload {
  title: string;
  text: string;
  url?: string;
  dialogTitle?: string;
  clipboardText: string;
  copiedMessage: string;
  sharedMessage?: string;
}

export interface NativeShareRequest {
  title: string;
  text: string;
  dialogTitle?: string;
}

export interface NativeShareImageRequest {
  base64Png: string;
  title: string;
  text: string;
  dialogTitle?: string;
}

export interface NativeSharePluginResult {
  status: 'shared' | 'cancelled';
}

export interface ShareCapabilities {
  nativeShare?: (req: NativeShareRequest) => Promise<NativeSharePluginResult>;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
  writeClipboard?: (text: string) => Promise<void>;
  fallbackCopy?: (text: string) => boolean;
}

interface CapacitorShareWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      OrbitSnapShare?: {
        share?: (req: NativeShareRequest) => Promise<NativeSharePluginResult>;
      };
    };
  };
}

function getNativeShareFn(): ShareCapabilities['nativeShare'] | undefined {
  if (typeof window === 'undefined') return undefined;
  const cap = (window as CapacitorShareWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return undefined;
  const shareFn = cap.Plugins?.OrbitSnapShare?.share;
  return typeof shareFn === 'function' ? shareFn.bind(cap.Plugins?.OrbitSnapShare) : undefined;
}

function defaultLegacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Reliable native Android / Web Share / clipboard delivery with explicit, honest status feedback:
 * - On native Android (Capacitor), opens the real Android ACTION_SEND share chooser via OrbitSnapShare
 *   with the full intact clipboardText (no trimming of long challenge URLs) and accurate cancellation status.
 * - On Web, uses navigator.share when supported and returns 'shared' or 'cancelled' on AbortError.
 * - Falls back to navigator.clipboard or execCommand('copy') when native/web share is unavailable or fails.
 * - Reports an honest 'error' message if neither share nor clipboard succeeds.
 */
export async function deliverShareOrCopy(
  payload: SharePayload,
  caps?: ShareCapabilities
): Promise<ShareResult> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const nativeShareFn = caps?.nativeShare ?? getNativeShareFn();
  const shareFn = caps?.share ?? (nav?.share ? nav.share.bind(nav) : undefined);
  const canShareFn = caps?.canShare ?? (nav?.canShare ? nav.canShare.bind(nav) : undefined);
  const writeClipboardFn =
    caps?.writeClipboard ??
    (nav?.clipboard?.writeText ? nav.clipboard.writeText.bind(nav.clipboard) : undefined);
  const fallbackCopyFn = caps?.fallbackCopy ?? defaultLegacyCopy;

  if (nativeShareFn) {
    try {
      const nativeRes = await nativeShareFn({
        title: payload.title,
        text: payload.clipboardText,
        dialogTitle: payload.dialogTitle ?? payload.title,
      });
      if (nativeRes?.status === 'cancelled') {
        return { status: 'cancelled', message: 'Share cancelled' };
      }
      return {
        status: 'shared',
        message: payload.sharedMessage ?? 'Shared!',
      };
    } catch {
      // Fall through cleanly to clipboard copy on native share launch failure
    }
  }

  if (shareFn) {
    const shareData: ShareData = {
      title: payload.title,
      text: payload.text,
      ...(payload.url ? { url: payload.url } : {}),
    };
    const allowed = !canShareFn || canShareFn(shareData);
    if (allowed) {
      try {
        await shareFn(shareData);
        return {
          status: 'shared',
          message: payload.sharedMessage ?? 'Shared!',
        };
      } catch (err) {
        const errName = (err as { name?: string } | null)?.name;
        if (errName === 'AbortError') {
          return { status: 'cancelled', message: 'Share cancelled' };
        }
        // Any non-cancel error falls through gracefully to clipboard copy
      }
    }
  }

  if (writeClipboardFn) {
    try {
      await writeClipboardFn(payload.clipboardText);
      return { status: 'copied', message: payload.copiedMessage };
    } catch {
      // Fall through to legacy copy
    }
  }

  if (fallbackCopyFn(payload.clipboardText)) {
    return { status: 'copied', message: payload.copiedMessage };
  }

  return {
    status: 'error',
    message: 'Could not share or copy on this device.',
  };
}
