import type { GameSnapshot, LeaderboardEntry } from './types';

export const NEAR_REVIVED_RECORD_WINDOW = 10;

export type RevivalCalloutTone = 'neutral' | 'near' | 'beating';

export interface RevivalDialogModel {
  score: number;
  roundNumber: number;
  revivalNumber: number;
  maxRevives: number;
  remainingRevivals: number;
  isFinalRevival: boolean;
  revivalBadgeText: string;
  revivedEndlessBest: number;
  pointsToBeatRevivedBest: number | null;
  isNearRevivedBest: boolean;
  calloutText: string;
  calloutTone: RevivalCalloutTone;
  lockedClassicScore: number;
  separationNote: string;
  shardCost: number;
  shardsAvailable: number;
  canAffordShards: boolean;
  shardShortfall: number;
  affordStatusText: string;
  adButtonLabel: string;
  shardsButtonLabel: string;
  retryButtonLabel: string;
  finishButtonLabel: string;
}

/**
 * Computes the highest eligible Revived Endless score from persisted Revived Top 3 entries.
 * Never reads Classic Endless best, Daily best, or Challenge scores.
 */
export function getEligibleRevivedEndlessBest(
  topRevivedEndless: readonly LeaderboardEntry[] | null | undefined
): number {
  if (!Array.isArray(topRevivedEndless) || topRevivedEndless.length === 0) return 0;
  let best = 0;
  for (const entry of topRevivedEndless) {
    if (
      entry &&
      typeof entry.score === 'number' &&
      Number.isFinite(entry.score) &&
      entry.score > best
    ) {
      best = Math.floor(entry.score);
    }
  }
  return best;
}

/**
 * Pure presentation model for the voluntary Endless Second Chance revival dialog.
 * - Personalizes near-record copy ONLY against eligible Revived Endless Best (tie = +1 pt to beat).
 * - Never references or implies updating Classic Endless records or Classic-only milestones.
 * - Clearly states simulated ad count (1 simulated ad), actual shard cost, and affordable status.
 * - Keeps free Retry and Finish & View Results always available with zero decision pressure.
 */
export function buildRevivalDialogModel(
  snap: Pick<
    GameSnapshot,
    | 'score'
    | 'tier'
    | 'shards'
    | 'revivesUsed'
    | 'maxRevives'
    | 'nextReviveShardCost'
    | 'topRevivedEndless'
    | 'classicRunScore'
  >,
  options: { adTag?: string } = {}
): RevivalDialogModel {
  const score = Math.max(0, Math.floor(snap.score));
  const roundNumber = Math.max(1, Math.floor(snap.tier) + 1);
  const maxRevives = Math.max(1, Math.floor(snap.maxRevives));
  const revivesUsed = Math.max(0, Math.min(maxRevives, Math.floor(snap.revivesUsed)));
  const revivalNumber = Math.min(maxRevives, revivesUsed + 1);
  const remainingRevivals = Math.max(0, maxRevives - revivesUsed);
  const isFinalRevival = revivalNumber >= maxRevives;

  const revivalBadgeText = isFinalRevival
    ? `FINAL REVIVAL • ${revivalNumber} OF ${maxRevives}`
    : `REVIVAL ${revivalNumber} OF ${maxRevives}`;

  const revivedEndlessBest = getEligibleRevivedEndlessBest(snap.topRevivedEndless);
  let pointsToBeatRevivedBest: number | null = null;
  let isNearRevivedBest = false;
  let calloutText = 'Optional continue from last safe orbit • 3s countdown, no shield';
  let calloutTone: RevivalCalloutTone = 'neutral';

  if (revivedEndlessBest > 0) {
    if (score > revivedEndlessBest) {
      pointsToBeatRevivedBest = 0;
      isNearRevivedBest = true;
      calloutTone = 'beating';
      calloutText = `★ NEW REVIVED ENDLESS BEST IN PROGRESS (BEATING ${revivedEndlessBest})`;
    } else {
      // Exact points required to strictly beat Revived Endless Best (tie => +1 pt)
      pointsToBeatRevivedBest = revivedEndlessBest - score + 1;
      if (pointsToBeatRevivedBest <= NEAR_REVIVED_RECORD_WINDOW) {
        isNearRevivedBest = true;
        calloutTone = 'near';
        if (score === revivedEndlessBest) {
          calloutText = `★ TIED REVIVED ENDLESS BEST (${revivedEndlessBest}) — 1 PT TO BEAT`;
        } else {
          calloutText = `★ ${pointsToBeatRevivedBest} PT${pointsToBeatRevivedBest === 1 ? '' : 'S'} TO BEAT REVIVED ENDLESS BEST (${revivedEndlessBest})`;
        }
      } else {
        calloutTone = 'neutral';
        calloutText = `Revived Endless Best: ${revivedEndlessBest} • Continue is optional`;
      }
    }
  }

  const lockedClassicScore =
    typeof snap.classicRunScore === 'number' && Number.isFinite(snap.classicRunScore)
      ? Math.max(0, Math.floor(snap.classicRunScore))
      : score;

  const separationNote =
    revivesUsed === 0
      ? `Classic score (${lockedClassicScore}) is already saved. Reviving tracks separately on Revived Endless and never updates Classic.`
      : `Classic score (${lockedClassicScore}) stays locked. Continuing tracks on Revived Endless only.`;

  const shardCost =
    typeof snap.nextReviveShardCost === 'number' && snap.nextReviveShardCost > 0
      ? Math.floor(snap.nextReviveShardCost)
      : revivalNumber === 1
        ? 25
        : 50;
  const shardsAvailable = Math.max(0, Math.floor(snap.shards));
  const canAffordShards = shardsAvailable >= shardCost;
  const shardShortfall = Math.max(0, shardCost - shardsAvailable);

  const affordStatusText = canAffordShards
    ? `AFFORDABLE • ${shardCost} ◆`
    : `NEED ${shardShortfall} MORE ◆`;

  const adTag = options.adTag ?? 'SIMULATED';
  const adButtonLabel = `▶ WATCH 1 AD & CONTINUE (${adTag})`;
  const shardsButtonLabel = canAffordShards
    ? `USE ${shardCost} SHARDS & CONTINUE`
    : `USE ${shardCost} SHARDS (NEED ${shardShortfall} MORE ◆)`;

  return {
    score,
    roundNumber,
    revivalNumber,
    maxRevives,
    remainingRevivals,
    isFinalRevival,
    revivalBadgeText,
    revivedEndlessBest,
    pointsToBeatRevivedBest,
    isNearRevivedBest,
    calloutText,
    calloutTone,
    lockedClassicScore,
    separationNote,
    shardCost,
    shardsAvailable,
    canAffordShards,
    shardShortfall,
    affordStatusText,
    adButtonLabel,
    shardsButtonLabel,
    retryButtonLabel: 'TRY AGAIN (FREE)',
    finishButtonLabel: 'FINISH & VIEW RESULTS',
  };
}
