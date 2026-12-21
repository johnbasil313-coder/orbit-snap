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
