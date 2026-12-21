import './styles.css';
import { GameplayAnalytics } from './game/analytics';
import { SoundEngine } from './game/audio';
import {
  buildChallengeUrls,
  decodeChallengeToken,
  encodeChallengeToken,
  extractChallengeTokenFromUrl,
} from './game/challenge';
import { ORB_SKINS, SHOP_AUDIO_THEMES, SHOP_TRAILS } from './game/constants';
import { OrbitSnapEngine } from './game/engine';
import { HapticsManager } from './game/haptics';
import { initNativeBridge } from './game/native';
import { PerformanceMonitor } from './game/performance';
import { OrbitSnapRenderer } from './game/renderer';
import { formatShareCard, formatShotGrid } from './game/share';
import type { FailReason, GameSnapshot, MedalTier } from './game/types';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

const canvas = mustGet<HTMLCanvasElement>('game-canvas');
const hudBest = mustGet<HTMLSpanElement>('hud-best');
const hudShardPill = mustGet<HTMLDivElement>('hud-shard-pill');
const hudShards = mustGet<HTMLSpanElement>('hud-shards');
const hudTierPill = mustGet<HTMLDivElement>('hud-tier-pill');
const hudTierText = mustGet<HTMLSpanElement>('hud-tier-text');
const hudChallengePill = mustGet<HTMLDivElement>('hud-challenge-pill');
const hudScore = mustGet<HTMLDivElement>('hud-score');
const hudPacePill = mustGet<HTMLDivElement>('hud-pace-pill');
const hudStreakPill = mustGet<HTMLDivElement>('hud-streak-pill');
const hudStreakText = mustGet<HTMLSpanElement>('hud-streak-text');
const aimHint = mustGet<HTMLDivElement>('aim-hint');
const recoveryBadge = mustGet<HTMLDivElement>('recovery-badge');
const tierBanner = mustGet<HTMLDivElement>('tier-banner');
const globalToast = mustGet<HTMLDivElement>('global-toast');

const analyticsBtn = mustGet<HTMLButtonElement>('analytics-btn');
const pauseBtn = mustGet<HTMLButtonElement>('pause-btn');
const musicBtn = mustGet<HTMLButtonElement>('music-btn');
const iconMusicOn = mustGet<HTMLElement>('icon-music-on');
const iconMusicOff = mustGet<HTMLElement>('icon-music-off');

const muteBtn = mustGet<HTMLButtonElement>('mute-btn');
const iconSoundOn = mustGet<HTMLElement>('icon-sound-on');
const iconSoundOff = mustGet<HTMLElement>('icon-sound-off');

const titleOverlay = mustGet<HTMLElement>('title-overlay');
const titleBestBadge = mustGet<HTMLDivElement>('title-best-badge');
const titleBestLabel = mustGet<HTMLSpanElement>('title-best-label');
const titleBestValue = mustGet<HTMLElement>('title-best-value');
const titleChallengeBanner = mustGet<HTMLDivElement>('title-challenge-banner');
const titleChallengeText = mustGet<HTMLSpanElement>('title-challenge-text');
const titleChallengeExit = mustGet<HTMLButtonElement>('title-challenge-exit');
const tapCtaLabel = mustGet<HTMLSpanElement>('tap-cta-label');
const modeEndlessBtn = mustGet<HTMLButtonElement>('mode-endless-btn');
const modeDailyBtn = mustGet<HTMLButtonElement>('mode-daily-btn');
const shopOpenBtn = mustGet<HTMLButtonElement>('shop-open-btn');
const skinBar = mustGet<HTMLDivElement>('skin-bar');
const skinHint = mustGet<HTMLParagraphElement>('skin-hint');

const pauseOverlay = mustGet<HTMLElement>('pause-overlay');
const resumeBtn = mustGet<HTMLButtonElement>('resume-btn');
const pauseRestartBtn = mustGet<HTMLButtonElement>('pause-restart-btn');
const pauseMenuBtn = mustGet<HTMLButtonElement>('pause-menu-btn');

const shopOverlay = mustGet<HTMLElement>('shop-overlay');
const shopCloseBtn = mustGet<HTMLButtonElement>('shop-close-btn');
const shopShardsEl = mustGet<HTMLSpanElement>('shop-shards');
const shopToast = mustGet<HTMLParagraphElement>('shop-toast');
const shopTrailsList = mustGet<HTMLDivElement>('shop-trails-list');
const shopAudioList = mustGet<HTMLDivElement>('shop-audio-list');

const analyticsOverlay = mustGet<HTMLElement>('analytics-overlay');
const analyticsCloseBtn = mustGet<HTMLButtonElement>('analytics-close-btn');
const analyticsOptBtn = mustGet<HTMLButtonElement>('analytics-opt-btn');
const analyticsToast = mustGet<HTMLParagraphElement>('analytics-toast');
const analyticsKpiGrid = mustGet<HTMLDivElement>('analytics-kpi-grid');
const analyticsFailBars = mustGet<HTMLDivElement>('analytics-fail-bars');
const analyticsMetaRow = mustGet<HTMLDivElement>('analytics-meta-row');
const analyticsExportJsonBtn = mustGet<HTMLButtonElement>('analytics-export-json');
const analyticsExportCsvBtn = mustGet<HTMLButtonElement>('analytics-export-csv');
const analyticsResetBtn = mustGet<HTMLButtonElement>('analytics-reset-btn');

const gameoverOverlay = mustGet<HTMLElement>('gameover-overlay');
const failReasonEl = mustGet<HTMLParagraphElement>('fail-reason');
const failTipEl = mustGet<HTMLParagraphElement>('fail-tip');
const challengeResultBanner = mustGet<HTMLDivElement>('challenge-result-banner');
const challengeResultTitle = mustGet<HTMLSpanElement>('challenge-result-title');
const challengeResultScores = mustGet<HTMLSpanElement>('challenge-result-scores');
const finalScoreEl = mustGet<HTMLDivElement>('final-score');
const newBestTag = mustGet<HTMLDivElement>('new-best-tag');
const medalRow = mustGet<HTMLDivElement>('medal-row');
const medalBadge = mustGet<HTMLSpanElement>('medal-badge');
const medalLabel = mustGet<HTMLSpanElement>('medal-label');
const finalBestLabel = mustGet<HTMLSpanElement>('final-best-label');
const finalBestEl = mustGet<HTMLSpanElement>('final-best');
const finalStreakEl = mustGet<HTMLSpanElement>('final-streak');
const finalShardsEl = mustGet<HTMLSpanElement>('final-shards');
const finalRunShardsEl = mustGet<HTMLSpanElement>('final-run-shards');
const shotStripWrap = mustGet<HTMLDivElement>('shot-strip-wrap');
const shotStripLabel = mustGet<HTMLSpanElement>('shot-strip-label');
const shotStripCount = mustGet<HTMLSpanElement>('shot-strip-count');
const shotStripEl = mustGet<HTMLDivElement>('shot-strip');
const retryBtn = mustGet<HTMLButtonElement>('retry-btn');
const challengeBtn = mustGet<HTMLButtonElement>('challenge-btn');
const shareBtn = mustGet<HTMLButtonElement>('share-btn');
const menuBtn = mustGet<HTMLButtonElement>('menu-btn');
const shareToast = mustGet<HTMLParagraphElement>('share-toast');

const engine = new OrbitSnapEngine();
const renderer = new OrbitSnapRenderer(canvas);
const perfMonitor = new PerformanceMonitor();
const haptics = new HapticsManager();
const analytics = new GameplayAnalytics();
const sound = new SoundEngine(
  engine.stats.muted,
  engine.stats.musicMuted,
  engine.stats.selectedAudioTheme
);

// Apply detected initial quality profile to renderer & engine
const initialProfile = perfMonitor.getProfile();
renderer.setQualityProfile(initialProfile);
engine.setPerformanceProfile(initialProfile.maxParticles, initialProfile.particleScale);
haptics.setMuted(engine.stats.muted);
analytics.startSession();

let lastDisplayedScore = -1;
let lastDisplayedShards = -1;
let scorePopTimeout: number | null = null;
let shardPopTimeout: number | null = null;
let tierBannerTimeout: number | null = null;
let skinHintTimeout: number | null = null;
let shopToastTimeout: number | null = null;
let analyticsToastTimeout: number | null = null;
let globalToastTimeout: number | null = null;
let shopOpen = false;
let analyticsOpen = false;
let runStartedFromRetry = false;
let trackedCurrentRun = false;

const FAIL_LABELS: Record<FailReason, string> = {
  too_early: 'TOO EARLY',
  too_late: 'TOO LATE',
  missed: 'LOST IN SPACE',
  blocker: 'BLOCKER IMPACT',
  decay: 'ORBIT COLLAPSED',
  laser: 'LASER IMPACT',
  gravity: 'PULLED INTO VOID',
};

const FAIL_TIPS: Partial<Record<FailReason, string>> = {
  too_early: 'Wait a split-second longer for the green launch zone.',
  too_late: 'Tap a beat sooner as the orb enters the green arc.',
  decay: 'Orbits collapse after a few seconds — launch before the ring drains!',
};

const MEDAL_LABELS: Record<Exclude<MedalTier, 'none'>, string> = {
  bronze: 'BRONZE MEDAL',
  silver: 'SILVER MEDAL',
  gold: 'GOLD MEDAL',
  prism: 'PRISM MEDAL',
};

function showGlobalToast(message: string, isWarn = false): void {
  globalToast.textContent = message;
  globalToast.classList.toggle('warn', isWarn);
  globalToast.classList.remove('hidden');
  if (globalToastTimeout !== null) window.clearTimeout(globalToastTimeout);
  globalToastTimeout = window.setTimeout(() => globalToast.classList.add('hidden'), 2800);
}

function syncAudioIcons(): void {
  const muted = sound.isMuted();
  const musicOff = muted || sound.isMusicMuted();
  iconSoundOn.classList.toggle('hidden', muted);
  iconSoundOff.classList.toggle('hidden', !muted);
  muteBtn.setAttribute('aria-pressed', String(muted));
  haptics.setMuted(muted);

  iconMusicOn.classList.toggle('hidden', musicOff);
  iconMusicOff.classList.toggle('hidden', !musicOff);
  musicBtn.setAttribute('aria-pressed', String(sound.isMusicMuted()));
}

function showTierBanner(tier: number, label: string): void {
  tierBanner.textContent = `ROUND ${tier + 1} • ${label}`;
  tierBanner.classList.remove('hidden');
  if (tierBannerTimeout !== null) window.clearTimeout(tierBannerTimeout);
  tierBannerTimeout = window.setTimeout(() => {
    tierBanner.classList.add('hidden');
  }, 2200);
}

function showSkinHint(message: string): void {
  skinHint.textContent = message;
  skinHint.classList.remove('hidden');
  if (skinHintTimeout !== null) window.clearTimeout(skinHintTimeout);
  skinHintTimeout = window.setTimeout(() => {
    skinHintTimeout = null;
    renderSkinBar();
  }, 2400);
}

function showShopToast(message: string, isWarn = false): void {
  shopToast.textContent = message;
  shopToast.classList.toggle('warn', isWarn);
  shopToast.classList.remove('hidden');
  if (shopToastTimeout !== null) window.clearTimeout(shopToastTimeout);
  shopToastTimeout = window.setTimeout(() => shopToast.classList.add('hidden'), 2200);
}

function showAnalyticsToast(message: string): void {
  analyticsToast.textContent = message;
  analyticsToast.classList.remove('hidden');
  if (analyticsToastTimeout !== null) window.clearTimeout(analyticsToastTimeout);
  analyticsToastTimeout = window.setTimeout(() => analyticsToast.classList.add('hidden'), 2200);
}

function setShopOpen(open: boolean): void {
  shopOpen = open;
  if (open) setAnalyticsOpen(false);
  shopOverlay.classList.toggle('hidden', !open);
  if (open) {
    shopToast.classList.add('hidden');
    renderShopModal();
  }
}

function setAnalyticsOpen(open: boolean): void {
  analyticsOpen = open;
  if (open) shopOpen = false;
  shopOverlay.classList.toggle('hidden', !shopOpen);
  analyticsOverlay.classList.toggle('hidden', !open);
  if (open) {
    analyticsToast.classList.add('hidden');
    renderAnalyticsDashboard();
  }
}

function renderAnalyticsDashboard(): void {
  const s = analytics.getSummary();
  analyticsOptBtn.textContent = s.enabled ? 'ENABLED' : 'PAUSED';
  analyticsOptBtn.classList.toggle('equipped', s.enabled);
  analyticsOptBtn.setAttribute('aria-pressed', String(s.enabled));

  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  const dur = (sec: number): string => {
    if (sec < 60) return `${Math.round(sec)}s`;
    const m = Math.floor(sec / 60);
    const rem = Math.round(sec % 60);
    return `${m}m ${rem}s`;
  };

  const kpis: { label: string; value: string; sub: string; accent?: boolean }[] = [
    {
      label: 'FIRST-JUMP SUCCESS',
      value: s.firstJumpAttempts > 0 ? pct(s.firstJumpSuccessRate) : '—',
      sub: `${s.firstJumpSuccesses}/${s.firstJumpAttempts} landed`,
      accent: s.firstJumpSuccessRate >= 0.7,
    },
    {
      label: 'RETRY RATE',
      value: s.totalRuns > 0 ? pct(s.retryRate) : '—',
      sub: `${s.retryRuns}/${s.totalRuns} instant retries`,
    },
    {
      label: 'AVG SESSION',
      value: dur(s.avgSessionSeconds),
      sub: `${s.sessionsCount} sessions • ${s.avgRunsPerSession.toFixed(1)} runs`,
    },
    {
      label: 'HIGHEST ROUND',
      value: `R${s.highestRound}`,
      sub: `Avg score ${s.avgScore.toFixed(1)}`,
    },
    {
      label: 'DAILY PARTICIPATION',
      value: `${s.dailyRuns} runs`,
      sub: `${s.dailyParticipationDays} active days (${pct(s.dailyParticipationRate)})`,
    },
    {
      label: 'SHARES & CHALLENGES',
      value: `${s.sharesCount}`,
      sub: `${s.challengesCreated} links • ${s.challengeWins} rival wins`,
    },
  ];

  analyticsKpiGrid.innerHTML = '';
  for (const kpi of kpis) {
    const card = document.createElement('div');
    card.className = 'kpi-card';
    const lbl = document.createElement('span');
    lbl.className = 'kpi-label';
    lbl.textContent = kpi.label;
    const val = document.createElement('span');
    val.className = `kpi-value${kpi.accent ? ' accent' : ''}`;
    val.textContent = kpi.value;
    const sub = document.createElement('span');
    sub.className = 'kpi-sub';
    sub.textContent = kpi.sub;
    card.append(lbl, val, sub);
    analyticsKpiGrid.appendChild(card);
  }

  // Failure reasons horizontal bar chart
  const failEntries: [string, number][] = [
    ['Too Early', s.failReasons.too_early],
    ['Too Late', s.failReasons.too_late],
    ['Lost in Space', s.failReasons.missed],
    ['Blocker', s.failReasons.blocker],
    ['Orbit Decay', s.failReasons.decay],
    ['Laser Gate', s.failReasons.laser],
    ['Gravity Well', s.failReasons.gravity],
  ];
  const maxFail = Math.max(1, ...failEntries.map(([, c]) => c));
  analyticsFailBars.innerHTML = '';
  for (const [label, count] of failEntries) {
    const row = document.createElement('div');
    row.className = 'fail-bar-row';
    const lbl = document.createElement('span');
    lbl.className = 'fail-bar-label';
    lbl.textContent = label;
    const track = document.createElement('div');
    track.className = 'fail-bar-track';
    const fill = document.createElement('div');
    fill.className = 'fail-bar-fill';
    fill.style.width = `${Math.round((count / maxFail) * 100)}%`;
    track.appendChild(fill);
    const num = document.createElement('span');
    num.className = 'fail-bar-count';
    num.textContent = String(count);
    row.append(lbl, track, num);
    analyticsFailBars.appendChild(row);
  }

  // Retention & runtime performance metadata
  const metas: [string, string][] = [
    ['Install Day', s.firstSeenDate],
    ['Active Days', `${s.activeDaysCount}d`],
    ['D1 Retention', s.d1Retained ? 'YES' : s.daysSinceInstall < 1 ? 'DAY 0' : 'NO'],
    ['D7 Retention', s.d7Retained ? 'YES' : s.daysSinceInstall < 7 ? `D${s.daysSinceInstall}` : 'NO'],
    ['Free Saves', `${s.freeRecoveryLandedAfter}/${s.freeRecoveriesTriggered}`],
    ['FPS / Quality', `${perfMonitor.getEstimatedFps()} • ${perfMonitor.getTier().toUpperCase()}`],
  ];
  analyticsMetaRow.innerHTML = '';
  for (const [k, v] of metas) {
    const item = document.createElement('div');
    item.className = 'analytics-meta-item';
    const keySpan = document.createElement('span');
    keySpan.textContent = k;
    const valStrong = document.createElement('strong');
    valStrong.textContent = v;
    item.append(keySpan, valStrong);
    analyticsMetaRow.appendChild(item);
  }
}

function renderShopModal(): void {
  shopShardsEl.textContent = String(engine.stats.shards);

  // 1. Cosmetic Orb Trails
  shopTrailsList.innerHTML = '';
  for (const trail of SHOP_TRAILS) {
    const owned = engine.stats.ownedTrails.includes(trail.id);
    const equipped = engine.stats.selectedTrail === trail.id;
    const canAfford = engine.stats.shards >= trail.cost;

    const row = document.createElement('div');
    row.className = `shop-item${equipped ? ' equipped' : ''}`;

    const info = document.createElement('div');
    info.className = 'shop-item-info';

    const swatch = document.createElement('span');
    swatch.className = 'shop-swatch';
    swatch.style.background = trail.accent;
    swatch.style.boxShadow = `0 0 10px ${trail.accent}`;

    const text = document.createElement('div');
    text.className = 'shop-item-text';
    const nameEl = document.createElement('span');
    nameEl.className = 'shop-item-name';
    nameEl.textContent = trail.name;
    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    descEl.textContent = trail.desc;
    text.append(nameEl, descEl);
    info.append(swatch, text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${
      equipped ? ' equipped' : owned ? '' : ` buy${canAfford ? '' : ' unaffordable'}`
    }`;
    btn.textContent = equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `◆ ${trail.cost}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      const res = engine.buyOrEquipTrail(trail.id);
      if (res.ok) {
        if (res.bought) {
          sound.playShopUnlock();
          showShopToast(`Unlocked ${trail.name}!`);
        } else {
          showShopToast(`Equipped ${trail.name}`);
        }
        renderShopModal();
      } else {
        showShopToast(res.reason ?? 'Not enough shards', true);
      }
    });

    row.append(info, btn);
    shopTrailsList.appendChild(row);
  }

  // 2. Alternate Web Audio Synth Themes
  shopAudioList.innerHTML = '';
  for (const theme of SHOP_AUDIO_THEMES) {
    const owned = engine.stats.ownedAudioThemes.includes(theme.id);
    const equipped = engine.stats.selectedAudioTheme === theme.id;
    const canAfford = engine.stats.shards >= theme.cost;

    const row = document.createElement('div');
    row.className = `shop-item${equipped ? ' equipped' : ''}`;

    const info = document.createElement('div');
    info.className = 'shop-item-info';

    const swatch = document.createElement('span');
    swatch.className = 'shop-swatch';
    swatch.style.background = theme.accent;
    swatch.style.boxShadow = `0 0 10px ${theme.accent}`;

    const text = document.createElement('div');
    text.className = 'shop-item-text';
    const nameEl = document.createElement('span');
    nameEl.className = 'shop-item-name';
    nameEl.textContent = theme.name;
    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    descEl.textContent = theme.desc;
    text.append(nameEl, descEl);
    info.append(swatch, text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${
      equipped ? ' equipped' : owned ? '' : ` buy${canAfford ? '' : ' unaffordable'}`
    }`;
    btn.textContent = equipped ? 'PLAYING' : owned ? 'EQUIP' : `◆ ${theme.cost}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      const res = engine.buyOrEquipAudioTheme(theme.id);
      if (res.ok) {
        sound.setTheme(theme.id);
        if (res.bought) {
          sound.playShopUnlock();
          showShopToast(`Unlocked ${theme.name} synth!`);
        } else {
          showShopToast(`Now playing: ${theme.name}`);
        }
        renderShopModal();
      } else {
        showShopToast(res.reason ?? 'Not enough shards', true);
      }
    });

    row.append(info, btn);
    shopAudioList.appendChild(row);
  }
}

function renderSkinBar(): void {
  skinBar.innerHTML = '';
  const activeSkin = ORB_SKINS.find((s) => s.id === engine.stats.selectedSkin) ?? ORB_SKINS[0];

  for (const skin of ORB_SKINS) {
    const unlocked = skin.isUnlocked(engine.stats);
    const selected = engine.stats.selectedSkin === skin.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `skin-chip${selected ? ' selected' : ''}${unlocked ? '' : ' locked'}`;
    btn.setAttribute('aria-pressed', String(selected));
    btn.title = unlocked
      ? `${skin.name} (${skin.perkTitle}): ${skin.perkDesc}`
      : `Locked (${skin.unlockHint}) — ${skin.perkDesc}`;

    const dot = document.createElement('span');
    dot.className = 'skin-dot';
    dot.style.background =
      skin.id === 'prism'
        ? 'linear-gradient(135deg, #38f2ff, #ff3ef2, #ffe156)'
        : skin.coreColor;
    dot.style.boxShadow = `0 0 8px ${skin.coreColor}`;

    const label = document.createElement('span');
    label.textContent = unlocked ? skin.name : `🔒 ${skin.name}`;

    btn.append(dot, label);
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      if (unlocked) {
        engine.selectSkin(skin.id);
        renderSkinBar();
      } else {
        showSkinHint(`🔒 ${skin.unlockHint} → ${skin.perkDesc}`);
      }
    });
    skinBar.appendChild(btn);
  }

  // Always show active skin's perk (or fair-play notice for Daily / Challenge)
  if (skinHintTimeout === null) {
    skinHint.textContent =
      engine.mode === 'daily' || engine.mode === 'challenge'
        ? `FAIR PLAY: ${activeSkin.name} visuals • equal physics`
        : `${activeSkin.perkTitle}: ${activeSkin.perkDesc}`;
    skinHint.classList.remove('hidden');
  }
}

function syncUI(snap: GameSnapshot): void {
  const activeBest =
    snap.mode === 'challenge' && snap.challenge
      ? snap.challenge.targetScore
      : snap.mode === 'daily'
        ? snap.dailyBestScore
        : snap.bestScore;
  hudBest.textContent = String(activeBest);

  if (snap.shards !== lastDisplayedShards) {
    hudShards.textContent = String(snap.shards);
    if (lastDisplayedShards >= 0 && snap.shards > lastDisplayedShards) {
      hudShardPill.classList.remove('pop');
      void hudShardPill.offsetWidth;
      hudShardPill.classList.add('pop');
      if (shardPopTimeout !== null) window.clearTimeout(shardPopTimeout);
      shardPopTimeout = window.setTimeout(() => hudShardPill.classList.remove('pop'), 180);
    }
    lastDisplayedShards = snap.shards;
  }
  if (shopOpen) {
    shopShardsEl.textContent = String(snap.shards);
  }

  // Score pop animation
  if (snap.score !== lastDisplayedScore) {
    hudScore.textContent = String(snap.score);
    if (snap.phase === 'playing' && snap.score > 0) {
      hudScore.classList.remove('pop');
      void hudScore.offsetWidth;
      hudScore.classList.add('pop');
      if (scorePopTimeout !== null) window.clearTimeout(scorePopTimeout);
      scorePopTimeout = window.setTimeout(() => hudScore.classList.remove('pop'), 140);
    }
    lastDisplayedScore = snap.score;
  }

  hudScore.classList.toggle('hidden', snap.phase !== 'playing');
  hudScore.classList.toggle('fever', snap.feverActive);

  // Analytics icon visible on title screen; Pause icon visible during gameplay
  analyticsBtn.classList.toggle('hidden', snap.phase !== 'title');
  pauseBtn.classList.toggle('hidden', snap.phase !== 'playing');
  pauseOverlay.classList.toggle('hidden', !(snap.phase === 'playing' && snap.paused));

  // Challenge live comparison HUD pill
  if (snap.phase === 'playing' && snap.mode === 'challenge' && snap.challenge) {
    const delta = snap.score - snap.challenge.targetScore;
    const deltaText = delta > 0 ? `+${delta}` : String(delta);
    hudChallengePill.textContent = `VS ${snap.challenge.challengerName} • TARGET ${snap.challenge.targetScore} (${deltaText})`;
    hudChallengePill.classList.remove('hidden');
  } else {
    hudChallengePill.classList.add('hidden');
  }

  // Live Ghost Racer pace split indicator
  if (snap.phase === 'playing' && snap.paceDelta !== null && snap.paceLabel) {
    hudPacePill.textContent =
      snap.ghostKind === 'rival' ? `RIVAL ${snap.paceLabel}` : snap.paceLabel;
    hudPacePill.classList.remove('hidden');
    hudPacePill.classList.toggle('ahead', snap.paceDelta >= -0.05);
    hudPacePill.classList.toggle('behind', snap.paceDelta < -0.05);
  } else {
    hudPacePill.classList.add('hidden');
  }

  // Green aiming hint pill during first 3 successful jumps
  aimHint.classList.toggle('hidden', !(snap.phase === 'playing' && snap.aimAssistActive && !snap.paused));

  // First-game free recovery indicator
  recoveryBadge.classList.toggle(
    'hidden',
    !(snap.phase === 'playing' && snap.freeRecoveryAvailable && !snap.paused)
  );

  // Round pill
  if (snap.phase === 'playing') {
    hudTierPill.classList.remove('hidden');
    hudTierPill.classList.toggle('elevated', snap.tier >= 1);
    hudTierText.textContent = `R${snap.tier + 1}`;
  } else {
    hudTierPill.classList.add('hidden');
    tierBanner.classList.add('hidden');
  }

  // Streak / Fever / Shield pill
  if (snap.phase === 'playing' && (snap.streak >= 2 || snap.feverShield)) {
    hudStreakPill.classList.remove('hidden');
    hudStreakPill.classList.toggle('fever', snap.feverActive || snap.feverShield);
    if (snap.feverActive) {
      hudStreakText.textContent = snap.feverShield
        ? `FEVER ×${snap.streak} • SHIELD`
        : `FEVER ×${snap.streak}`;
    } else if (snap.streak >= 2) {
      hudStreakText.textContent = snap.feverShield
        ? `PERFECT ×${snap.streak} • SHIELD`
        : `PERFECT ×${snap.streak}`;
    } else {
      hudStreakText.textContent = 'SHIELD READY';
    }
  } else {
    hudStreakPill.classList.add('hidden');
  }

  // Title screen
  titleOverlay.classList.toggle('hidden', snap.phase !== 'title');
  modeEndlessBtn.classList.toggle('active', snap.mode === 'endless');
  modeEndlessBtn.setAttribute('aria-selected', String(snap.mode === 'endless'));
  modeDailyBtn.classList.toggle('active', snap.mode === 'daily');
  modeDailyBtn.setAttribute('aria-selected', String(snap.mode === 'daily'));

  if (snap.phase === 'title') {
    renderSkinBar();
  }

  if (snap.mode === 'challenge' && snap.challenge) {
    titleChallengeBanner.classList.remove('hidden');
    titleChallengeText.textContent = `⚔️ VS ${snap.challenge.challengerName} • BEAT ${snap.challenge.targetScore}`;
    titleBestBadge.classList.add('hidden');
    tapCtaLabel.textContent = 'TAP TO START CHALLENGE';
  } else {
    titleChallengeBanner.classList.add('hidden');
    tapCtaLabel.textContent = 'TAP ANYWHERE TO PLAY';
    if (activeBest > 0) {
      titleBestBadge.classList.remove('hidden');
      titleBestLabel.textContent =
        snap.mode === 'daily' ? `DAILY BEST (${snap.dailyDate})` : 'BEST SCORE';
      titleBestValue.textContent = String(activeBest);
    } else {
      titleBestBadge.classList.add('hidden');
    }
  }

  // Game over screen
  gameoverOverlay.classList.toggle('hidden', snap.phase !== 'gameover');
  if (snap.phase === 'gameover') {
    const reason = snap.failReason;
    failReasonEl.textContent = reason ? FAIL_LABELS[reason] : 'RUN ENDED';
    const tip = reason ? FAIL_TIPS[reason] : undefined;
    if (tip) {
      failTipEl.textContent = tip;
      failTipEl.classList.remove('hidden');
    } else {
      failTipEl.classList.add('hidden');
    }

    finalScoreEl.textContent = String(snap.score);
    finalBestLabel.textContent = snap.mode === 'challenge' ? 'RIVAL' : 'BEST';
    finalBestEl.textContent = String(activeBest);
    finalStreakEl.textContent = String(snap.maxRunStreak);
    finalShardsEl.textContent = `◆ ${snap.shards}`;
    if (snap.runShards > 0) {
      finalRunShardsEl.textContent = `+${snap.runShards} run`;
      finalRunShardsEl.classList.remove('hidden');
    } else {
      finalRunShardsEl.classList.add('hidden');
    }

    // Challenge outcome banner & buttons
    if (snap.mode === 'challenge' && snap.challenge && snap.challengeOutcome) {
      challengeResultBanner.classList.remove('hidden', 'win', 'tie');
      if (snap.challengeOutcome === 'win') {
        challengeResultBanner.classList.add('win');
        challengeResultTitle.textContent = `🏆 YOU BEAT ${snap.challenge.challengerName}!`;
      } else if (snap.challengeOutcome === 'tie') {
        challengeResultBanner.classList.add('tie');
        challengeResultTitle.textContent = `🤝 TIED WITH ${snap.challenge.challengerName}!`;
      } else {
        challengeResultTitle.textContent = `⚔️ ${snap.challenge.challengerName} HELD THE LEAD`;
      }
      challengeResultScores.textContent = `YOU ${snap.score}  •  ${snap.challenge.challengerName} ${snap.challenge.targetScore}`;
      newBestTag.classList.add('hidden');
      retryBtn.textContent = 'REMATCH RIVAL';
      menuBtn.textContent = 'EXIT CHALLENGE';
      challengeBtn.textContent = '⚔️ SEND COUNTER-CHALLENGE';
      challengeBtn.classList.toggle('hidden', snap.score <= 0);
    } else {
      challengeResultBanner.classList.add('hidden');
      newBestTag.textContent = snap.mode === 'daily' ? '★ NEW DAILY BEST ★' : '★ NEW BEST ★';
      newBestTag.classList.toggle('hidden', !snap.isNewBest);
      retryBtn.textContent = 'TAP TO RETRY';
      menuBtn.textContent = 'SKINS & MODE';
      challengeBtn.textContent = '⚔️ CHALLENGE FRIEND WITH GHOST';
      challengeBtn.classList.toggle('hidden', snap.score <= 0);
    }

    retryBtn.disabled = !snap.canRestart;

    if (snap.medal !== 'none') {
      medalRow.classList.remove('hidden');
      medalBadge.className = `medal-badge ${snap.medal}`;
      medalLabel.textContent = MEDAL_LABELS[snap.medal];
    } else {
      medalRow.classList.add('hidden');
    }

    if (snap.shotHistory.length > 0) {
      shotStripWrap.classList.remove('hidden');
      shotStripLabel.textContent =
        snap.mode === 'daily'
          ? `DAILY ${snap.dailyDate}`
          : snap.mode === 'challenge' && snap.challenge
            ? `VS ${snap.challenge.challengerName}`
            : 'RUN LOG';
      shotStripLabel.classList.toggle('daily', snap.mode === 'daily');
      const total = snap.shotHistory.length;
      shotStripCount.textContent = `${total} ${total === 1 ? 'EVENT' : 'EVENTS'}`;
      shotStripEl.textContent = formatShotGrid(snap.shotHistory, 10, 20);
    } else {
      shotStripWrap.classList.add('hidden');
    }
  } else {
    shareToast.classList.add('hidden');
  }
}

/** Handles incoming web query or native deep-link challenge URLs safely */
function handleIncomingUrl(rawUrl: string): boolean {
  const token = extractChallengeTokenFromUrl(rawUrl);
  if (!token) return false;

  const decoded = decodeChallengeToken(token);
  if (!decoded.ok) {
    showGlobalToast(`Invalid challenge link: ${decoded.reason}`, true);
    return false;
  }

  setShopOpen(false);
  setAnalyticsOpen(false);
  trackedCurrentRun = false;
  runStartedFromRetry = false;
  engine.startChallenge(decoded.data, 'title');
  showGlobalToast(`Challenge loaded: Beat ${decoded.data.challengerName}'s ${decoded.data.targetScore}!`);
  return true;
}

engine.onEvent((event) => {
  sound.handleEvent(event);

  // Native/Web Haptics
  if (event.type === 'launch') haptics.trigger('launch');
  else if (event.type === 'snap') haptics.trigger('snap');
  else if (event.type === 'perfect' || event.type === 'graze') haptics.trigger('perfect');
  else if (
    event.type === 'feverStart' ||
    event.type === 'newBest' ||
    event.type === 'tierUp' ||
    event.type === 'warp'
  ) {
    haptics.trigger('milestone');
  } else if (event.type === 'freeRecovery') {
    haptics.trigger('recovery');
  } else if (event.type === 'crash') {
    haptics.trigger('crash');
  }

  // Privacy-First Gameplay Analytics hooks
  if (event.type === 'stateChange' && event.snapshot) {
    if (event.snapshot.phase === 'playing' && !trackedCurrentRun) {
      trackedCurrentRun = true;
      analytics.trackRunStart(event.snapshot.mode, runStartedFromRetry);
      runStartedFromRetry = false;
    } else if (event.snapshot.phase === 'title') {
      trackedCurrentRun = false;
    }
  } else if (event.type === 'launch' && event.isFirstJump) {
    analytics.trackFirstJumpLaunch();
  } else if (
    (event.type === 'snap' ||
      event.type === 'perfect' ||
      event.type === 'feverStart' ||
      event.type === 'warp') &&
    event.isFirstJump
  ) {
    analytics.trackFirstJumpLanded();
  } else if (event.type === 'freeRecovery' && event.failReason) {
    analytics.trackFreeRecovery(event.failReason);
  } else if (event.type === 'crash' && event.snapshot && event.failReason) {
    trackedCurrentRun = false;
    analytics.trackRunEnd({
      mode: event.snapshot.mode,
      score: event.snapshot.score,
      round: event.snapshot.tier + 1,
      failReason: event.failReason,
      challengeOutcome: event.snapshot.challengeOutcome,
    });
  } else if (event.type === 'pauseChange') {
    sound.setPaused(Boolean(event.paused));
  }

  if (event.type === 'tierUp' && typeof event.tier === 'number' && event.tierLabel) {
    showTierBanner(event.tier, event.tierLabel);
  }

  if (event.snapshot) {
    syncUI(event.snapshot);
  }
});

// Unlock Web Audio & start background music on the very first touch/click anywhere
const unlockAudio = (): void => sound.unlock();
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('click', unlockAudio, { passive: true });
window.addEventListener('touchend', unlockAudio, { passive: true });

// Unified zero-latency tap input
function onPrimaryAction(fromRetryControl = false): void {
  if (shopOpen || analyticsOpen) return;
  sound.unlock();
  if (engine.phase === 'gameover') {
    if (!engine.getSnapshot().canRestart) return;
    runStartedFromRetry = true;
    trackedCurrentRun = false;
    engine.handleTap();
    return;
  }
  if (fromRetryControl) {
    runStartedFromRetry = true;
  }
  engine.handleTap();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  onPrimaryAction();
});

// Allow tapping anywhere on the gameover backdrop (outside buttons) to retry instantly
gameoverOverlay.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  e.preventDefault();
  onPrimaryAction(true);
});

retryBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (retryBtn.disabled) return;
  e.preventDefault();
  onPrimaryAction(true);
});

retryBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (engine.phase === 'gameover') {
    onPrimaryAction(true);
  }
});

// Pause / Resume handlers
pauseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
pauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (engine.paused) engine.resume();
  else engine.pause();
});

resumeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
resumeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  engine.resume();
});

pauseRestartBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
pauseRestartBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  runStartedFromRetry = true;
  trackedCurrentRun = false;
  engine.resetWorld('playing');
});

pauseMenuBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
pauseMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  trackedCurrentRun = false;
  engine.resetWorld('title');
});

pauseOverlay.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  e.stopPropagation();
  sound.unlock();
  engine.resume();
});

// Analytics Dashboard handlers
analyticsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
analyticsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setAnalyticsOpen(true);
});

analyticsCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
analyticsCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setAnalyticsOpen(false);
});

analyticsOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (e.target === analyticsOverlay) setAnalyticsOpen(false);
});

analyticsOptBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  analytics.setEnabled(!analytics.isEnabled());
  renderAnalyticsDashboard();
  showAnalyticsToast(analytics.isEnabled() ? 'Local telemetry enabled' : 'Telemetry paused');
});

analyticsExportJsonBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const payload = analytics.exportJson();
  try {
    await navigator.clipboard.writeText(payload);
    showAnalyticsToast('Analytics JSON copied!');
  } catch {
    showAnalyticsToast('Export ready in console');
  }
});

analyticsExportCsvBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const payload = analytics.exportCsv();
  try {
    await navigator.clipboard.writeText(payload);
    showAnalyticsToast('Analytics CSV copied!');
  } catch {
    showAnalyticsToast('Export ready in console');
  }
});

analyticsResetBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  analytics.reset();
  renderAnalyticsDashboard();
  showAnalyticsToast('Local analytics cleared');
});

// Audio controls
musicBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
musicBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextMusicMuted = !sound.isMusicMuted();
  sound.setMusicMuted(nextMusicMuted);
  engine.setMusicMuted(nextMusicMuted);
  if (!nextMusicMuted && !sound.isMuted()) sound.unlock();
  syncAudioIcons();
});

muteBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
muteBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextMuted = !sound.isMuted();
  sound.setMuted(nextMuted);
  engine.setMuted(nextMuted);
  if (!nextMuted) sound.unlock();
  syncAudioIcons();
});

// Mode & Shop controls
modeEndlessBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
modeEndlessBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  engine.setMode('endless');
});

modeDailyBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
modeDailyBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  engine.setMode('daily');
});

titleChallengeExit.addEventListener('pointerdown', (e) => e.stopPropagation());
titleChallengeExit.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.exitChallenge();
});

shopOpenBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shopOpenBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  setShopOpen(true);
});

shopCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shopCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setShopOpen(false);
});

shopOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (e.target === shopOverlay) setShopOpen(false);
});

menuBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  if (engine.mode === 'challenge') {
    engine.exitChallenge();
  } else {
    engine.resetWorld('title');
  }
});

// Challenge a Friend with Ghost button
challengeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  const token = encodeChallengeToken({
    seed: snap.runSeed,
    challengerName: 'FRIEND',
    score: snap.score,
    timeline: engine.runGhostTimeline,
  });
  const origin =
    window.location.origin && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : undefined;
  const { webUrl } = buildChallengeUrls(token, origin);
  const message = `⚔️ Beat my Orbit Snap ghost!\nScore: ${snap.score} (Round ${snap.tier + 1})\nSame orbits, live ghost race:\n${webUrl}`;

  analytics.trackShare('challenge_link', snap.mode);
  try {
    if (navigator.share) {
      await navigator.share({
        title: `Orbit Snap Ghost Challenge (${snap.score} pts)`,
        text: `Beat my Orbit Snap score of ${snap.score} on the exact same course!`,
        url: webUrl,
      });
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(message);
      shareToast.textContent = 'Ghost challenge link copied!';
      shareToast.classList.remove('hidden');
      window.setTimeout(() => shareToast.classList.add('hidden'), 2400);
    }
  } catch {
    // Ignore user-cancelled share dialog
  }
});

// Share Score Wordle card button
shareBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shareBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  const text = formatShareCard(snap);
  const title =
    snap.mode === 'daily' ? `Orbit Snap Daily ${snap.dailyDate}` : 'Orbit Snap';

  analytics.trackShare('score_card', snap.mode);
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url: window.location.href });
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      shareToast.textContent = 'Share card copied!';
      shareToast.classList.remove('hidden');
      window.setTimeout(() => shareToast.classList.add('hidden'), 2000);
    }
  } catch {
    // Ignore user-cancelled share dialog
  }
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (shopOpen) {
      e.preventDefault();
      setShopOpen(false);
      return;
    }
    if (analyticsOpen) {
      e.preventDefault();
      setAnalyticsOpen(false);
      return;
    }
    if (engine.phase === 'playing') {
      e.preventDefault();
      if (engine.paused) engine.resume();
      else engine.pause();
      return;
    }
  }
  if (shopOpen || analyticsOpen) return;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') {
    e.preventDefault();
    onPrimaryAction();
  } else if (e.code === 'KeyR' && engine.phase === 'gameover') {
    e.preventDefault();
    onPrimaryAction(true);
  } else if (e.code === 'KeyP' && engine.phase === 'playing') {
    e.preventDefault();
    if (engine.paused) engine.resume();
    else engine.pause();
  } else if (e.code === 'KeyM') {
    const nextMuted = !sound.isMuted();
    sound.setMuted(nextMuted);
    engine.setMuted(nextMuted);
    syncAudioIcons();
  } else if (e.code === 'KeyB') {
    const nextMusicMuted = !sound.isMusicMuted();
    sound.setMusicMuted(nextMusicMuted);
    engine.setMusicMuted(nextMusicMuted);
    syncAudioIcons();
  }
});

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => {
  window.setTimeout(() => renderer.resize(), 100);
});

// Backgrounding, interruptions, and resume (Web + Capacitor Native Android/iOS)
function handleAppBackground(): void {
  if (engine.phase === 'playing' && !engine.paused) {
    engine.pause();
  }
  sound.setPaused(true);
  analytics.pauseSession();
}

function handleAppForeground(): void {
  lastFrameTime = performance.now();
  analytics.resumeSession();
  if (!engine.paused) {
    sound.setPaused(false);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) handleAppBackground();
  else handleAppForeground();
});

window.addEventListener('blur', () => {
  if (engine.phase === 'playing' && !engine.paused) {
    engine.pause();
  }
});

window.addEventListener('pagehide', () => {
  analytics.flushSession();
});

initNativeBridge({
  onBackground: handleAppBackground,
  onForeground: handleAppForeground,
  onDeepLink: (url) => {
    handleIncomingUrl(url);
  },
  onBackButton: () => {
    if (shopOpen) {
      setShopOpen(false);
      return true;
    }
    if (analyticsOpen) {
      setAnalyticsOpen(false);
      return true;
    }
    if (engine.phase === 'playing') {
      if (engine.paused) engine.resetWorld('title');
      else engine.pause();
      return true;
    }
    if (engine.phase === 'gameover') {
      engine.resetWorld('title');
      return true;
    }
    return false;
  },
});

// Check URL query params on startup (?challenge=... or ?analytics=1)
handleIncomingUrl(window.location.href);
if (new URLSearchParams(window.location.search).get('analytics') === '1') {
  setAnalyticsOpen(true);
}

// Initial UI sync
syncAudioIcons();
syncUI(engine.getSnapshot());

// Register PWA Service Worker in production web builds (skip inside Capacitor native shell)
if ('serviceWorker' in navigator && import.meta.env.PROD && window.location.protocol !== 'capacitor:') {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Main adaptive 60fps+ requestAnimationFrame loop
let lastFrameTime = performance.now();
let lastAimHintGreen: boolean | null = null;

function frame(now: number): void {
  const dtMs = now - lastFrameTime;
  const dt = dtMs / 1000;
  lastFrameTime = now;

  // Adaptive quality monitor for low-end & mid-range Android devices
  if (perfMonitor.recordFrame(dtMs)) {
    const nextProfile = perfMonitor.getProfile();
    renderer.setQualityProfile(nextProfile);
    engine.setPerformanceProfile(nextProfile.maxParticles, nextProfile.particleScale);
  }

  engine.update(dt);
  renderer.render(engine);

  // Sync live green aim pill text with orb alignment during first 3 jumps (zero unnecessary DOM writes)
  if (engine.phase === 'playing' && !engine.paused && engine.successfulJumps < 3) {
    const aligned = engine.getAimAssistInfo().aligned;
    if (aligned !== lastAimHintGreen) {
      lastAimHintGreen = aligned;
      aimHint.textContent = aligned ? 'TAP NOW! ⚡' : 'WAIT FOR GREEN...';
      aimHint.classList.toggle('green', aligned);
    }
  } else if (lastAimHintGreen !== null) {
    lastAimHintGreen = null;
    aimHint.classList.remove('green');
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
