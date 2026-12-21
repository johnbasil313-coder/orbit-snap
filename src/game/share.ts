import type { GameSnapshot, MedalTier, ShotOutcome } from './types';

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

/** Builds a clean multi-line Wordle-style share card for Daily Challenge, Friend Challenge, and Endless runs */
export function formatShareCard(snap: GameSnapshot): string {
  const header =
    snap.mode === 'daily'
      ? `Orbit Snap Daily ${snap.dailyDate}`
      : snap.mode === 'challenge' && snap.challenge
        ? `Orbit Snap VS ${snap.challenge.challengerName}`
        : 'Orbit Snap Endless';

  const medalText = MEDAL_SHARE_LABEL[snap.medal];
  const challengeResult =
    snap.mode === 'challenge' && snap.challenge
      ? snap.challengeOutcome === 'win'
        ? `🏆 Won (${snap.score} vs ${snap.challenge.targetScore})`
        : snap.challengeOutcome === 'tie'
          ? `🤝 Tied (${snap.score} vs ${snap.challenge.targetScore})`
          : `⚔️ ${snap.score} vs ${snap.challenge.targetScore}`
      : '';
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

  return lines.join('\n');
}

export type ShareOutcomeStatus = 'shared' | 'copied' | 'cancelled' | 'error';

export interface ShareResult {
  status: ShareOutcomeStatus;
  message: string;
}

export interface SharePayload {
  title: string;
  text: string;
  url?: string;
  clipboardText: string;
  copiedMessage: string;
  sharedMessage?: string;
}

export interface ShareCapabilities {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
  writeClipboard?: (text: string) => Promise<void>;
  fallbackCopy?: (text: string) => boolean;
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
 * Reliable native share / clipboard delivery with explicit, honest status feedback:
 * - Uses navigator.share when supported and returns 'shared' or 'cancelled' on AbortError.
 * - Falls back to navigator.clipboard or execCommand('copy') when native share is unavailable or fails.
 * - Reports an honest 'error' message if neither share nor clipboard succeeds.
 */
export async function deliverShareOrCopy(
  payload: SharePayload,
  caps?: ShareCapabilities
): Promise<ShareResult> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const shareFn = caps?.share ?? (nav?.share ? nav.share.bind(nav) : undefined);
  const canShareFn = caps?.canShare ?? (nav?.canShare ? nav.canShare.bind(nav) : undefined);
  const writeClipboardFn =
    caps?.writeClipboard ??
    (nav?.clipboard?.writeText ? nav.clipboard.writeText.bind(nav.clipboard) : undefined);
  const fallbackCopyFn = caps?.fallbackCopy ?? defaultLegacyCopy;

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
