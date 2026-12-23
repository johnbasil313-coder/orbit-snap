import { OrbitSnapEngine } from '../src/game/engine';
import { VALID_ORB_IDS } from '../src/game/cosmetics';
import { getGlobalBoardId, getUtcDateString, isRealUtcCalendarDate } from '../src/game/leaderboardRanking';
import type { OrbSkinId } from '../src/game/types';

export interface Ticket {
  seed: string; mode: 'daily' | 'endless'; orb: OrbSkinId; issued: number;
}
export function validCourse(t: Ticket): boolean {
  return typeof t.seed === 'string' && VALID_ORB_IDS.has(t.orb) && (
    t.mode === 'daily' ? t.seed === 'daily-' + getUtcDateString(new Date(t.issued)) &&
      isRealUtcCalendarDate(t.seed.slice(6)) :
    t.mode === 'endless' && /^[a-z0-9]{3,12}$/.test(t.seed));
}

// No player-supplied scores, inventory, saves or revive flags enter the simulation.
export function replay(t: Ticket, steps: unknown, now: number) {
  const age = now - t.issued;
  if (!Number.isFinite(age) || age < 0 || age > 1200000 || !validCourse(t) ||
    !Array.isArray(steps) || steps.length === 0 || steps.length > 72000) return null;
  let elapsed = 0;
  let taps = 0;
  for (const v of steps) {
    if (v === -1) { if (++taps > 1000) return null; }
    else if (typeof v === 'number' && v > 0 && v <= 0.05) elapsed += v;
    else return null;
  }
  if (!taps || elapsed < 0.2 || elapsed * 1000 > age + 3000) return null;
  const date = getUtcDateString(new Date(t.issued));
  const game = new OrbitSnapEngine({persist:false, enableStartInputGuard:true,
    enableFirstRunRecovery:false, replaySeed:t.seed, todayFn:()=>date});
  game.stats.onboardingCompleted = true;
  game.stats.selectedSkin = t.orb;
  game.startRunInMode(t.mode);
  for (const step of steps) {
    if (game.phase !== 'playing') return null;
    if (step === -1) {
      if (game.orb.mode !== 'orbit' || game.startGuardTimer > 0) return null;
      game.handleTap();
    } else game.update(step);
  }
  if (game.phase !== 'gameover' || game.score <= 0 || game.getAssistReasons().length) return null;
  return {board:getGlobalBoardId(t.mode,date),score:game.score};
}
