import './styles.css';
import { GameplayAnalytics } from './game/analytics';
import { SoundEngine } from './game/audio';
import {
  buildChallengeUrls,
  decodeChallengeToken,
  encodeChallengeToken,
  extractChallengeTokenFromUrl,
} from './game/challenge';
import {
  AIM_ASSIST_JUMP_COUNT,
  CHRONO_DURATION_JUMPS,
  ORB_SKINS,
  SHOP_AUDIO_THEMES,
  SHOP_TRAILS,
  getSkinDef,
} from './game/constants';
import { OrbitSnapEngine } from './game/engine';
import { HapticsManager } from './game/haptics';
import { initNativeBridge } from './game/native';
import { PerformanceMonitor } from './game/performance';
import {
  ACHIEVEMENTS,
  COSMETIC_AURAS,
  getCosmeticAuraDef,
  getLevelProgress,
  getNextUnlockInfo,
  isAuraUnlocked,
} from './game/progression';
import { OrbitSnapRenderer } from './game/renderer';
import { deliverShareOrCopy, formatShareCard, formatShotGrid } from './game/share';
import type { FailReason, GameSnapshot, LeaderboardEntry, MedalTier } from './game/types';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

const canvas = mustGet<HTMLCanvasElement>('game-canvas');
const hudBestPill = mustGet<HTMLButtonElement>('hud-best-pill');
const hudBest = mustGet<HTMLSpanElement>('hud-best');
const hudShardPill = mustGet<HTMLDivElement>('hud-shard-pill');
const hudShards = mustGet<HTMLSpanElement>('hud-shards');
const hudTierPill = mustGet<HTMLDivElement>('hud-tier-pill');
const hudTierText = mustGet<HTMLSpanElement>('hud-tier-text');
const hudChallengePill = mustGet<HTMLDivElement>('hud-challenge-pill');
const hudScore = mustGet<HTMLDivElement>('hud-score');
const hudPbPill = mustGet<HTMLDivElement>('hud-pb-pill');
const hudChronoPill = mustGet<HTMLDivElement>('hud-chrono-pill');
const hudChronoPips = mustGet<HTMLSpanElement>('hud-chrono-pips');
const hudPacePill = mustGet<HTMLDivElement>('hud-pace-pill');
const hudStreakPill = mustGet<HTMLDivElement>('hud-streak-pill');
const hudStreakText = mustGet<HTMLSpanElement>('hud-streak-text');
const aimHint = mustGet<HTMLDivElement>('aim-hint');
const recoveryBadge = mustGet<HTMLDivElement>('recovery-badge');
const tierBanner = mustGet<HTMLDivElement>('tier-banner');
const globalToast = mustGet<HTMLDivElement>('global-toast');

const recordsBtn = mustGet<HTMLButtonElement>('records-btn');
const analyticsBtn = mustGet<HTMLButtonElement>('analytics-btn');
const pauseBtn = mustGet<HTMLButtonElement>('pause-btn');
const musicBtn = mustGet<HTMLButtonElement>('music-btn');
const iconMusicOn = mustGet<HTMLElement>('icon-music-on');
const iconMusicOff = mustGet<HTMLElement>('icon-music-off');

const muteBtn = mustGet<HTMLButtonElement>('mute-btn');
const iconSoundOn = mustGet<HTMLElement>('icon-sound-on');
const iconSoundOff = mustGet<HTMLElement>('icon-sound-off');

const titleOverlay = mustGet<HTMLElement>('title-overlay');
const titleChallengeBanner = mustGet<HTMLDivElement>('title-challenge-banner');
const titleChallengeText = mustGet<HTMLSpanElement>('title-challenge-text');
const titleChallengeExit = mustGet<HTMLButtonElement>('title-challenge-exit');
const progressOpenBtn = mustGet<HTMLButtonElement>('progress-open-btn');
const homeLevelBadge = mustGet<HTMLSpanElement>('home-level-badge');
const homePilotLabel = mustGet<HTMLSpanElement>('home-pilot-label');
const homeNextUnlock = mustGet<HTMLSpanElement>('home-next-unlock');
const homeXpFill = mustGet<HTMLDivElement>('home-xp-fill');
const orbPickerBtn = mustGet<HTMLButtonElement>('orb-picker-btn');
const activeOrbDot = mustGet<HTMLSpanElement>('active-orb-dot');
const activeOrbName = mustGet<HTMLElement>('active-orb-name');
const activeOrbDesc = mustGet<HTMLSpanElement>('active-orb-desc');
const playBtn = mustGet<HTMLButtonElement>('play-btn');
const homeDailyBtn = mustGet<HTMLButtonElement>('home-daily-btn');
const homeDailyLabel = mustGet<HTMLSpanElement>('home-daily-label');
const homeChallengeBtn = mustGet<HTMLButtonElement>('home-challenge-btn');
const shopOpenBtn = mustGet<HTMLButtonElement>('shop-open-btn');

const pauseOverlay = mustGet<HTMLElement>('pause-overlay');
const resumeBtn = mustGet<HTMLButtonElement>('resume-btn');
const pauseRestartBtn = mustGet<HTMLButtonElement>('pause-restart-btn');
const pauseMenuBtn = mustGet<HTMLButtonElement>('pause-menu-btn');

const shopOverlay = mustGet<HTMLElement>('shop-overlay');
const shopCloseBtn = mustGet<HTMLButtonElement>('shop-close-btn');
const shopShardsEl = mustGet<HTMLSpanElement>('shop-shards');
const shopToast = mustGet<HTMLParagraphElement>('shop-toast');
const shopTabOrbs = mustGet<HTMLButtonElement>('shop-tab-orbs');
const shopTabTrails = mustGet<HTMLButtonElement>('shop-tab-trails');
const shopTabMusic = mustGet<HTMLButtonElement>('shop-tab-music');
const shopPanelOrbs = mustGet<HTMLDivElement>('shop-panel-orbs');
const shopPanelTrails = mustGet<HTMLDivElement>('shop-panel-trails');
const shopPanelMusic = mustGet<HTMLDivElement>('shop-panel-music');
const shopOrbsList = mustGet<HTMLDivElement>('shop-orbs-list');
const shopTrailsList = mustGet<HTMLDivElement>('shop-trails-list');
const shopAudioList = mustGet<HTMLDivElement>('shop-audio-list');

const recordsOverlay = mustGet<HTMLElement>('records-overlay');
const recordsCloseBtn = mustGet<HTMLButtonElement>('records-close-btn');
const recordsTabEndless = mustGet<HTMLButtonElement>('records-tab-endless');
const recordsTabDaily = mustGet<HTMLButtonElement>('records-tab-daily');
const recordsDailyDateRow = mustGet<HTMLDivElement>('records-daily-date-row');
const recordsDateSelect = mustGet<HTMLSelectElement>('records-date-select');
const recordsList = mustGet<HTMLDivElement>('records-list');
const pbCuesToggleBtn = mustGet<HTMLButtonElement>('pb-cues-toggle-btn');

const challengeOverlay = mustGet<HTMLElement>('challenge-overlay');
const challengeCloseBtn = mustGet<HTMLButtonElement>('challenge-close-btn');
const challengeModalToast = mustGet<HTMLParagraphElement>('challenge-modal-toast');
const challengeLinkInput = mustGet<HTMLInputElement>('challenge-link-input');
const challengeLoadBtn = mustGet<HTMLButtonElement>('challenge-load-btn');

const analyticsOverlay = mustGet<HTMLElement>('analytics-overlay');
const analyticsCloseBtn = mustGet<HTMLButtonElement>('analytics-close-btn');
const analyticsOptBtn = mustGet<HTMLButtonElement>('analytics-opt-btn');
const analyticsToast = mustGet<HTMLParagraphElement>('analytics-toast');
const analyticsKpiGrid = mustGet<HTMLDivElement>('analytics-kpi-grid');
const analyticsProgressionGrid = mustGet<HTMLDivElement>('analytics-progression-grid');
const analyticsChronoGrid = mustGet<HTMLDivElement>('analytics-chrono-grid');
const analyticsEconomyGrid = mustGet<HTMLDivElement>('analytics-economy-grid');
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
const rankBadge = mustGet<HTMLDivElement>('rank-badge');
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
const runProgressStrip = mustGet<HTMLButtonElement>('run-progress-strip');
const runXpBadge = mustGet<HTMLSpanElement>('run-xp-badge');
const runNextUnlock = mustGet<HTMLSpanElement>('run-next-unlock');
const runXpFill = mustGet<HTMLDivElement>('run-xp-fill');
const runProgressChips = mustGet<HTMLDivElement>('run-progress-chips');
const retryBtn = mustGet<HTMLButtonElement>('retry-btn');

const progressOverlay = mustGet<HTMLElement>('progress-overlay');
const progressCloseBtn = mustGet<HTMLButtonElement>('progress-close-btn');
const progressLevelPill = mustGet<HTMLSpanElement>('progress-level-pill');
const progressTitleText = mustGet<HTMLSpanElement>('progress-title-text');
const progressXpNumbers = mustGet<HTMLSpanElement>('progress-xp-numbers');
const progressXpFill = mustGet<HTMLDivElement>('progress-xp-fill');
const guestNicknameInput = mustGet<HTMLInputElement>('guest-nickname-input');
const guestNicknameSave = mustGet<HTMLButtonElement>('guest-nickname-save');
const progressTabMissions = mustGet<HTMLButtonElement>('progress-tab-missions');
const progressTabRewards = mustGet<HTMLButtonElement>('progress-tab-rewards');
const progressTabBadges = mustGet<HTMLButtonElement>('progress-tab-badges');
const progressToast = mustGet<HTMLParagraphElement>('progress-toast');
const progressPanelMissions = mustGet<HTMLDivElement>('progress-panel-missions');
const progressPanelRewards = mustGet<HTMLDivElement>('progress-panel-rewards');
const progressPanelBadges = mustGet<HTMLDivElement>('progress-panel-badges');
const missionsDateLabel = mustGet<HTMLSpanElement>('missions-date-label');
const progressMissionsList = mustGet<HTMLDivElement>('progress-missions-list');
const progressAurasList = mustGet<HTMLDivElement>('progress-auras-list');
const progressBadgesList = mustGet<HTMLDivElement>('progress-badges-list');
const challengeBtn = mustGet<HTMLButtonElement>('challenge-btn');
const challengeFairnessNote = mustGet<HTMLParagraphElement>('challenge-fairness-note');
const shareBtn = mustGet<HTMLButtonElement>('share-btn');
const gameoverTop3Btn = mustGet<HTMLButtonElement>('gameover-top3-btn');
const menuBtn = mustGet<HTMLButtonElement>('menu-btn');
const shareToast = mustGet<HTMLParagraphElement>('share-toast');

const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true });
const renderer = new OrbitSnapRenderer(canvas);
const perfMonitor = new PerformanceMonitor();
const haptics = new HapticsManager();
const analytics = new GameplayAnalytics();
const sound = new SoundEngine(
  engine.stats.muted,
  engine.stats.musicMuted,
  engine.stats.selectedAudioTheme
);
sound.setPbCuesEnabled(engine.stats.pbCuesAudioHaptics);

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
let shopToastTimeout: number | null = null;
let analyticsToastTimeout: number | null = null;
let challengeToastTimeout: number | null = null;
let shareToastTimeout: number | null = null;
let globalToastTimeout: number | null = null;
let progressToastTimeout: number | null = null;

type ActiveModal = 'none' | 'shop' | 'records' | 'challenge' | 'analytics' | 'progress';
let activeModal: ActiveModal = 'none';
let activeShopTab: 'orbs' | 'trails' | 'music' = 'orbs';
let activeProgressTab: 'missions' | 'rewards' | 'badges' = 'missions';
let activeRecordsTab: 'endless' | 'daily' = 'endless';
let selectedDailyRecordDate = engine.stats.dailyDate;

let runStartedFromRetry = false;
let trackedCurrentRun = false;
/** Brief guard when returning from modals/pause/gameover to title so rapid double-taps cannot fall through onto PLAY */
let titlePlayGuardUntil = 0;

function armTitlePlayGuard(ms = 300): void {
  titlePlayGuardUntil = performance.now() + ms;
}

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

function isAnyModalOpen(): boolean {
  return activeModal !== 'none';
}

function showGlobalToast(message: string, isWarn = false): void {
  globalToast.textContent = message;
  globalToast.classList.toggle('warn', isWarn);
  globalToast.classList.remove('hidden');
  if (globalToastTimeout !== null) window.clearTimeout(globalToastTimeout);
  globalToastTimeout = window.setTimeout(() => globalToast.classList.add('hidden'), 2800);
}

function showShareFeedback(message: string, style: 'ok' | 'muted' | 'warn'): void {
  shareToast.textContent = message;
  shareToast.classList.remove('hidden', 'warn', 'muted');
  if (style === 'warn') shareToast.classList.add('warn');
  else if (style === 'muted') shareToast.classList.add('muted');
  if (shareToastTimeout !== null) window.clearTimeout(shareToastTimeout);
  shareToastTimeout = window.setTimeout(() => shareToast.classList.add('hidden'), 2600);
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

function showShopToast(message: string, isWarn = false): void {
  shopToast.textContent = message;
  shopToast.classList.toggle('warn', isWarn);
  shopToast.classList.remove('hidden');
  if (shopToastTimeout !== null) window.clearTimeout(shopToastTimeout);
  shopToastTimeout = window.setTimeout(() => shopToast.classList.add('hidden'), 2200);
}

function showChallengeModalToast(message: string, isWarn = false): void {
  challengeModalToast.textContent = message;
  challengeModalToast.classList.toggle('warn', isWarn);
  challengeModalToast.classList.remove('hidden');
  if (challengeToastTimeout !== null) window.clearTimeout(challengeToastTimeout);
  challengeToastTimeout = window.setTimeout(
    () => challengeModalToast.classList.add('hidden'),
    2600
  );
}

function showAnalyticsToast(message: string): void {
  analyticsToast.textContent = message;
  analyticsToast.classList.remove('hidden');
  if (analyticsToastTimeout !== null) window.clearTimeout(analyticsToastTimeout);
  analyticsToastTimeout = window.setTimeout(() => analyticsToast.classList.add('hidden'), 2200);
}

function showProgressToast(message: string, isWarn = false): void {
  progressToast.textContent = message;
  progressToast.classList.toggle('warn', isWarn);
  progressToast.classList.remove('hidden');
  if (progressToastTimeout !== null) window.clearTimeout(progressToastTimeout);
  progressToastTimeout = window.setTimeout(() => progressToast.classList.add('hidden'), 2200);
}

function setActiveModal(modal: ActiveModal): void {
  const wasOpen = activeModal !== 'none';
  activeModal = modal;
  if (wasOpen && modal === 'none' && engine.phase === 'title') {
    armTitlePlayGuard(280);
  }
  shopOverlay.classList.toggle('hidden', modal !== 'shop');
  recordsOverlay.classList.toggle('hidden', modal !== 'records');
  challengeOverlay.classList.toggle('hidden', modal !== 'challenge');
  analyticsOverlay.classList.toggle('hidden', modal !== 'analytics');
  progressOverlay.classList.toggle('hidden', modal !== 'progress');

  if (modal === 'shop') {
    shopToast.classList.add('hidden');
    renderShopModal();
  } else if (modal === 'records') {
    renderRecordsModal();
  } else if (modal === 'challenge') {
    challengeModalToast.classList.add('hidden');
    challengeLinkInput.value = '';
  } else if (modal === 'analytics') {
    analyticsToast.classList.add('hidden');
    renderAnalyticsDashboard();
  } else if (modal === 'progress') {
    progressToast.classList.add('hidden');
    renderProgressModal();
  }
}

function setProgressTab(tab: 'missions' | 'rewards' | 'badges'): void {
  activeProgressTab = tab;
  progressTabMissions.classList.toggle('active', tab === 'missions');
  progressTabMissions.setAttribute('aria-selected', String(tab === 'missions'));
  progressTabRewards.classList.toggle('active', tab === 'rewards');
  progressTabRewards.setAttribute('aria-selected', String(tab === 'rewards'));
  progressTabBadges.classList.toggle('active', tab === 'badges');
  progressTabBadges.setAttribute('aria-selected', String(tab === 'badges'));

  progressPanelMissions.classList.toggle('hidden', tab !== 'missions');
  progressPanelRewards.classList.toggle('hidden', tab !== 'rewards');
  progressPanelBadges.classList.toggle('hidden', tab !== 'badges');
}

function renderHomeProgressSummary(): void {
  const lvl = getLevelProgress(engine.stats.xp);
  const nextUnlock = getNextUnlockInfo(engine.stats);
  const doneMissions = engine.stats.dailyMissions.missions.filter((m) => m.claimed).length;
  const totalMissions = engine.stats.dailyMissions.missions.length;

  homeLevelBadge.textContent = `LVL ${lvl.level}`;
  homePilotLabel.textContent = engine.stats.guestNickname
    ? engine.stats.guestNickname.toUpperCase()
    : lvl.pilotTitle;
  homeNextUnlock.textContent = `NEXT: ${nextUnlock.label} • ${doneMissions}/${totalMissions} ▸`;
  homeXpFill.style.width = `${Math.round(lvl.ratio * 100)}%`;
}

function renderProgressModal(): void {
  const lvl = getLevelProgress(engine.stats.xp);
  progressLevelPill.textContent = `LVL ${lvl.level}`;
  progressTitleText.textContent = engine.stats.guestNickname
    ? `${engine.stats.guestNickname.toUpperCase()} • ${lvl.pilotTitle}`
    : lvl.pilotTitle;
  progressXpNumbers.textContent = `${lvl.xpIntoLevel} / ${lvl.xpForNext} XP`;
  progressXpFill.style.width = `${Math.round(lvl.ratio * 100)}%`;
  guestNicknameInput.value = engine.stats.guestNickname;
  setProgressTab(activeProgressTab);

  // 1. Today's 3 Daily Missions
  missionsDateLabel.textContent = engine.stats.dailyMissions.date;
  progressMissionsList.innerHTML = '';
  for (const m of engine.stats.dailyMissions.missions) {
    const card = document.createElement('div');
    card.className = `mission-card${m.claimed ? ' done' : ''}`;

    const top = document.createElement('div');
    top.className = 'mission-top';
    const title = document.createElement('span');
    title.className = 'mission-title';
    title.textContent = m.title;
    const reward = document.createElement('span');
    reward.className = 'mission-reward';
    reward.textContent = m.claimed ? `✓ +${m.xpReward} XP` : `+${m.xpReward} XP`;
    top.append(title, reward);

    const track = document.createElement('div');
    track.className = 'xp-bar-track';
    const fill = document.createElement('div');
    fill.className = 'xp-bar-fill';
    const ratio = Math.min(1, m.progress / Math.max(1, m.target));
    fill.style.width = `${Math.round(ratio * 100)}%`;
    track.appendChild(fill);

    const sub = document.createElement('div');
    sub.className = 'mission-sub';
    const progText = document.createElement('span');
    progText.textContent = `${m.progress} / ${m.target}`;
    const statusText = document.createElement('span');
    statusText.textContent = m.claimed ? 'COMPLETED' : 'IN PROGRESS';
    sub.append(progText, statusText);

    card.append(top, track, sub);
    progressMissionsList.appendChild(card);
  }

  // 2. Level-Unlocked Visual Cosmetic Auras
  progressAurasList.innerHTML = '';
  for (const aura of COSMETIC_AURAS) {
    const unlocked = isAuraUnlocked(aura.id, lvl.level);
    const equipped = engine.stats.selectedAura === aura.id;

    const row = document.createElement('div');
    row.className = `shop-item${equipped ? ' equipped' : ''}`;

    const info = document.createElement('div');
    info.className = 'shop-item-info';

    const swatch = document.createElement('span');
    swatch.className = 'shop-swatch';
    swatch.style.background = aura.accent;
    swatch.style.boxShadow = `0 0 10px ${aura.accent}`;

    const text = document.createElement('div');
    text.className = 'shop-item-text';
    const nameEl = document.createElement('span');
    nameEl.className = 'shop-item-name';
    nameEl.textContent = aura.name;
    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    descEl.textContent = unlocked ? aura.desc : `Unlocks at Level ${aura.unlockLevel} — ${aura.desc}`;
    text.append(nameEl, descEl);
    info.append(swatch, text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${equipped ? ' equipped' : unlocked ? '' : ' unaffordable'}`;
    btn.textContent = equipped ? 'EQUIPPED' : unlocked ? 'EQUIP' : `LVL ${aura.unlockLevel}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      if (unlocked) {
        if (engine.selectAura(aura.id)) {
          analytics.trackCosmeticEquipped('aura', aura.id);
          showProgressToast(`Equipped ${aura.name}`);
          renderProgressModal();
        }
      } else {
        showProgressToast(`Reach Level ${aura.unlockLevel} to unlock ${aura.name}`, true);
      }
    });

    row.append(info, btn);
    progressAurasList.appendChild(row);
  }

  // 3. Permanent Achievements
  progressBadgesList.innerHTML = '';
  for (const ach of ACHIEVEMENTS) {
    const unlocked = engine.stats.unlockedAchievements.includes(ach.id);
    const card = document.createElement('div');
    card.className = `mission-card${unlocked ? ' done' : ''}`;

    const top = document.createElement('div');
    top.className = 'mission-top';
    const title = document.createElement('span');
    title.className = 'mission-title';
    title.textContent = `${unlocked ? '🏅 ' : '🔒 '}${ach.name}`;
    const reward = document.createElement('span');
    reward.className = 'mission-reward';
    reward.textContent = unlocked ? 'UNLOCKED' : `+${ach.xpReward} XP`;
    top.append(title, reward);

    const desc = document.createElement('div');
    desc.className = 'mission-sub';
    desc.textContent = ach.desc;

    card.append(top, desc);
    progressBadgesList.appendChild(card);
  }
}

function setShopTab(tab: 'orbs' | 'trails' | 'music'): void {
  activeShopTab = tab;
  shopTabOrbs.classList.toggle('active', tab === 'orbs');
  shopTabOrbs.setAttribute('aria-selected', String(tab === 'orbs'));
  shopTabTrails.classList.toggle('active', tab === 'trails');
  shopTabTrails.setAttribute('aria-selected', String(tab === 'trails'));
  shopTabMusic.classList.toggle('active', tab === 'music');
  shopTabMusic.setAttribute('aria-selected', String(tab === 'music'));

  shopPanelOrbs.classList.toggle('hidden', tab !== 'orbs');
  shopPanelTrails.classList.toggle('hidden', tab !== 'trails');
  shopPanelMusic.classList.toggle('hidden', tab !== 'music');
}

function renderActiveOrbSummary(): void {
  const skin = getSkinDef(engine.stats.selectedSkin);
  activeOrbDot.style.background =
    skin.id === 'prism'
      ? 'linear-gradient(135deg, #38f2ff, #ff3ef2, #ffe156)'
      : skin.coreColor;
  activeOrbDot.style.boxShadow = `0 0 10px ${skin.coreColor}`;
  activeOrbName.textContent = `${skin.name} • ${skin.perkTitle}`;
  activeOrbDesc.textContent =
    engine.mode === 'challenge'
      ? 'Fair Play: neutral physics in Challenge'
      : engine.mode === 'daily'
        ? 'Fair Play: neutral physics in Daily'
        : skin.perkDesc;
}

function renderShopModal(): void {
  shopShardsEl.textContent = String(engine.stats.shards);
  setShopTab(activeShopTab);

  // 1. Orbs (full clear ability breakdown + exact unlock requirements & live progress)
  shopOrbsList.innerHTML = '';
  for (const skin of ORB_SKINS) {
    const unlocked = skin.isUnlocked(engine.stats);
    const equipped = engine.stats.selectedSkin === skin.id;

    const card = document.createElement('div');
    card.className = `orb-card${equipped ? ' equipped' : ''}${unlocked ? '' : ' locked'}`;

    const top = document.createElement('div');
    top.className = 'orb-card-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'orb-card-title';

    const dot = document.createElement('span');
    dot.className = 'skin-dot';
    dot.style.background =
      skin.id === 'prism'
        ? 'linear-gradient(135deg, #38f2ff, #ff3ef2, #ffe156)'
        : skin.coreColor;
    dot.style.boxShadow = `0 0 10px ${skin.coreColor}`;

    const nameEl = document.createElement('span');
    nameEl.className = 'orb-card-name';
    nameEl.textContent = skin.name;

    const tagEl = document.createElement('span');
    tagEl.className = 'orb-card-tag';
    tagEl.textContent = skin.perkTitle;

    titleWrap.append(dot, nameEl, tagEl);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${equipped ? ' equipped' : unlocked ? '' : ' unaffordable'}`;
    btn.textContent = equipped ? 'EQUIPPED' : unlocked ? 'EQUIP' : 'LOCKED';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      if (unlocked) {
        engine.selectSkin(skin.id);
        showShopToast(`Equipped ${skin.name} (${skin.perkTitle})`);
        renderShopModal();
        renderActiveOrbSummary();
      } else {
        showShopToast(`Unlock: ${skin.unlockHint} (${skin.getProgressText(engine.stats)})`, true);
      }
    });

    top.append(titleWrap, btn);

    const ul = document.createElement('ul');
    ul.className = 'orb-bullets';
    for (const bullet of skin.abilityBullets) {
      const li = document.createElement('li');
      li.textContent = bullet;
      ul.appendChild(li);
    }

    const unlockRow = document.createElement('div');
    unlockRow.className = 'orb-unlock-row';
    const reqSpan = document.createElement('span');
    reqSpan.textContent = unlocked ? `✓ ${skin.unlockHint}` : `🔒 ${skin.unlockHint}`;
    const progSpan = document.createElement('span');
    progSpan.textContent = skin.getProgressText(engine.stats);
    unlockRow.append(reqSpan, progSpan);

    card.append(top, ul, unlockRow);
    shopOrbsList.appendChild(card);
  }

  // 2. Cosmetic Orb Trails (prices unchanged)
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
          analytics.trackShardsSpent(trail.cost, 'trail', trail.id, engine.stats.shards);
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

  // 3. Alternate Web Audio Synth Themes (prices unchanged)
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
          analytics.trackShardsSpent(theme.cost, 'audio', theme.id, engine.stats.shards);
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

function renderRecordsModal(): void {
  recordsTabEndless.classList.toggle('active', activeRecordsTab === 'endless');
  recordsTabEndless.setAttribute('aria-selected', String(activeRecordsTab === 'endless'));
  recordsTabDaily.classList.toggle('active', activeRecordsTab === 'daily');
  recordsTabDaily.setAttribute('aria-selected', String(activeRecordsTab === 'daily'));

  pbCuesToggleBtn.textContent = engine.stats.pbCuesAudioHaptics ? 'ON' : 'OFF';
  pbCuesToggleBtn.classList.toggle('equipped', engine.stats.pbCuesAudioHaptics);
  pbCuesToggleBtn.setAttribute('aria-pressed', String(engine.stats.pbCuesAudioHaptics));

  let entries: LeaderboardEntry[] = [];
  if (activeRecordsTab === 'daily') {
    recordsDailyDateRow.classList.remove('hidden');
    const savedDates = Object.keys(engine.stats.dailyTopByDate).sort((a, b) => b.localeCompare(a));
    if (!savedDates.includes(engine.stats.dailyDate)) {
      savedDates.unshift(engine.stats.dailyDate);
    }
    if (!savedDates.includes(selectedDailyRecordDate)) {
      selectedDailyRecordDate = engine.stats.dailyDate;
    }
    recordsDateSelect.innerHTML = '';
    for (const d of savedDates) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d === engine.stats.dailyDate ? `${d} (Today)` : d;
      opt.selected = d === selectedDailyRecordDate;
      recordsDateSelect.appendChild(opt);
    }
    entries = engine.stats.dailyTopByDate[selectedDailyRecordDate] ?? [];
  } else {
    recordsDailyDateRow.classList.add('hidden');
    entries = engine.stats.topEndless;
  }

  recordsList.innerHTML = '';
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'records-empty';
    empty.textContent =
      activeRecordsTab === 'daily'
        ? `No Daily runs recorded for ${selectedDailyRecordDate} yet.`
        : 'No Endless runs recorded yet. Tap PLAY to set your first Top 3!';
    recordsList.appendChild(empty);
    return;
  }

  const medals = ['🥇', '🥈', '🥉'];
  entries.forEach((entry, idx) => {
    const row = document.createElement('div');
    row.className = `record-row${idx === 0 ? ' rank-1' : ''}`;

    const rankEl = document.createElement('div');
    rankEl.className = 'record-rank';
    rankEl.textContent = medals[idx] ?? `#${idx + 1}`;

    const meta = document.createElement('div');
    meta.className = 'record-meta';
    const orbText = entry.orb ? entry.orb.toUpperCase() : '—';
    const roundText = entry.round !== null ? `R${entry.round}` : 'R—';
    const streakText = entry.bestStreak !== null ? `${entry.bestStreak}× streak` : '— streak';
    const dateText = entry.date ?? 'Prior record';

    const mainLine = document.createElement('span');
    mainLine.className = 'record-meta-main';
    mainLine.textContent = `${orbText} • ${roundText} • ${streakText}`;

    const subLine = document.createElement('span');
    subLine.className = 'record-meta-sub';
    subLine.textContent = dateText;

    meta.append(mainLine, subLine);

    const scoreEl = document.createElement('div');
    scoreEl.className = 'record-score';
    scoreEl.textContent = String(entry.score);

    row.append(rankEl, meta, scoreEl);
    recordsList.appendChild(row);
  });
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
      label: '2ND GAME / RETRY',
      value: s.sessionsCount > 0 ? pct(s.secondGameRate) : '—',
      sub: `${s.secondGameSessions} 2nd-game • ${pct(s.retryRate)} retry`,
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
      sub: `${s.dailyParticipationDays} days (${pct(s.dailyParticipationRate)})`,
    },
    {
      label: 'SHARES & CHALLENGES',
      value: `${s.sharesCount}`,
      sub: `${s.challengesOpened} opened • ${s.challengeWins} beaten`,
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

  // Progression & post-record return metrics (local, zero PII)
  const lvl = getLevelProgress(engine.stats.xp);
  const progRows: [string, string][] = [
    ['Pilot Level / XP', `LVL ${lvl.level} • ${lvl.totalXp} XP`],
    ['Missions / Badges', `${s.dailyMissionsCompletedTotal} done • ${engine.stats.unlockedAchievements.length}/${ACHIEVEMENTS.length}`],
    ['Returned After PB', s.returnedAfterRecord ? `YES (${s.sessionsAfterRecord} sess)` : s.runsAfterRecordSameSession > 0 ? 'SAME SESS' : 'NOT YET'],
    ['Same-Sess Runs > PB', `${s.runsAfterRecordSameSession} runs`],
  ];
  analyticsProgressionGrid.innerHTML = '';
  for (const [k, v] of progRows) {
    const item = document.createElement('div');
    item.className = 'analytics-meta-item';
    const ks = document.createElement('span');
    ks.textContent = k;
    const vs = document.createElement('strong');
    vs.textContent = v;
    item.append(ks, vs);
    analyticsProgressionGrid.appendChild(item);
  }

  // Chrono Crystal experiment metrics & R2+ cohort comparison
  const chronoRows: [string, string][] = [
    ['Spawned / Collected', `${s.powerupSpawned} / ${s.powerupCollected} (${pct(s.powerupCollectRate)})`],
    ['Next-3-Jump Survival', `${s.powerupSurvivedThree}/${s.powerupSurvivedThree + s.powerupDeathsWithinThree} (${pct(s.powerupThreeJumpSurvivalRate)})`],
    [
      'R2+ With Pickup',
      s.r2PlusWithPickup.runs > 0
        ? `${s.r2PlusWithPickup.avgScore.toFixed(1)} pts (${s.r2PlusWithPickup.runs})`
        : '— (0)',
    ],
    [
      'R2+ Without Pickup',
      s.r2PlusWithoutPickup.runs > 0
        ? `${s.r2PlusWithoutPickup.avgScore.toFixed(1)} pts (${s.r2PlusWithoutPickup.runs})`
        : '— (0)',
    ],
  ];
  analyticsChronoGrid.innerHTML = '';
  for (const [k, v] of chronoRows) {
    const item = document.createElement('div');
    item.className = 'analytics-meta-item';
    const ks = document.createElement('span');
    ks.textContent = k;
    const vs = document.createElement('strong');
    vs.textContent = v;
    item.append(ks, vs);
    analyticsChronoGrid.appendChild(item);
  }

  // Economy measurement (before tuning prices)
  const econRows: [string, string][] = [
    ['Shards Earned / Spent', `${s.shardsEarnedTotal} / ${s.shardsSpentTotal}`],
    ['Shards / Active Hr', s.shardsPerActiveHour > 0 ? `${s.shardsPerActiveHour.toFixed(1)} ◆/hr` : '—'],
    [
      'Time to 1st Buy',
      s.firstPurchaseActiveSeconds !== null ? dur(s.firstPurchaseActiveSeconds) : 'Not yet',
    ],
    ['Purchases', `${s.purchasesCount}`],
  ];
  analyticsEconomyGrid.innerHTML = '';
  for (const [k, v] of econRows) {
    const item = document.createElement('div');
    item.className = 'analytics-meta-item';
    const ks = document.createElement('span');
    ks.textContent = k;
    const vs = document.createElement('strong');
    vs.textContent = v;
    item.append(ks, vs);
    analyticsEconomyGrid.appendChild(item);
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
  if (activeModal === 'shop') {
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

  // Subtle Personal-Best progress pill ONLY in final 5 points (1..5 remaining)
  if (snap.phase === 'playing' && snap.pbRemaining !== null) {
    hudPbPill.textContent =
      snap.pbRemaining === 1 ? '★ 1 TO BEST!' : `★ ${snap.pbRemaining} TO BEST`;
    hudPbPill.classList.toggle('urgent', snap.pbRemaining === 1);
    hudPbPill.classList.remove('hidden');
  } else {
    hudPbPill.classList.add('hidden');
  }

  // Chrono Crystal 3-pip remaining indicator in HUD
  if (snap.phase === 'playing' && snap.chronoJumpsRemaining > 0) {
    const filled = '◆'.repeat(snap.chronoJumpsRemaining);
    const empty = '◇'.repeat(Math.max(0, CHRONO_DURATION_JUMPS - snap.chronoJumpsRemaining));
    hudChronoPips.textContent = `${filled}${empty}`;
    hudChronoPill.classList.remove('hidden');
  } else {
    hudChronoPill.classList.add('hidden');
  }

  // Top-right icons: Records & Analytics on title; Pause during play
  recordsBtn.classList.toggle('hidden', snap.phase !== 'title');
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

  // First-game free recovery indicator (Endless only)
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

  // Home screen
  titleOverlay.classList.toggle('hidden', snap.phase !== 'title');
  if (snap.phase === 'title') {
    renderHomeProgressSummary();
    renderActiveOrbSummary();
  }

  if (snap.mode === 'challenge' && snap.challenge) {
    titleChallengeBanner.classList.remove('hidden', 'daily-mode');
    titleChallengeText.textContent = `⚔️ VS ${snap.challenge.challengerName} • BEAT ${snap.challenge.targetScore}`;
    titleChallengeExit.textContent = '✕';
    titleChallengeExit.setAttribute('aria-label', 'Cancel challenge and switch to Endless');
    playBtn.textContent = 'PLAY CHALLENGE';
    playBtn.classList.remove('daily-mode');
    homeDailyBtn.classList.remove('active');
    homeDailyBtn.setAttribute('aria-pressed', 'false');
    homeDailyLabel.textContent = 'DAILY';
  } else if (snap.mode === 'daily') {
    titleChallengeBanner.classList.remove('hidden');
    titleChallengeBanner.classList.add('daily-mode');
    titleChallengeText.textContent = `☀ DAILY MODE • ${snap.dailyDate}`;
    titleChallengeExit.textContent = 'ENDLESS ✕';
    titleChallengeExit.setAttribute('aria-label', 'Switch back to Endless mode');
    playBtn.textContent = 'PLAY DAILY';
    playBtn.classList.add('daily-mode');
    homeDailyBtn.classList.add('active');
    homeDailyBtn.setAttribute('aria-pressed', 'true');
    homeDailyLabel.textContent = 'DAILY ✓';
  } else {
    titleChallengeBanner.classList.add('hidden');
    titleChallengeBanner.classList.remove('daily-mode');
    playBtn.textContent = 'PLAY';
    playBtn.classList.remove('daily-mode');
    homeDailyBtn.classList.remove('active');
    homeDailyBtn.setAttribute('aria-pressed', 'false');
    homeDailyLabel.textContent = 'DAILY';
  }

  // Game over screen
  gameoverOverlay.classList.toggle('hidden', snap.phase !== 'gameover');
  if (snap.phase === 'gameover') {
    const reason = snap.failReason;
    let headline = reason ? FAIL_LABELS[reason] : 'RUN ENDED';
    if (snap.wasAlmostMiss && reason === 'too_early') headline = 'ALMOST! TOO EARLY';
    else if (snap.wasAlmostMiss && reason === 'too_late') headline = 'ALMOST! TOO LATE';
    else if (snap.wasAlmostMiss && reason === 'missed') headline = 'ALMOST!';
    failReasonEl.textContent = headline;
    failReasonEl.classList.toggle('almost', snap.wasAlmostMiss);

    const tip =
      snap.wasAlmostMiss && reason === 'missed'
        ? 'Right on the edge of the halo — aim a hair closer to center!'
        : reason
          ? FAIL_TIPS[reason]
          : undefined;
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

    // Top 3 Rank badge on Game Over (Endless or Today's Daily)
    if (snap.mode !== 'challenge' && snap.runRank !== null) {
      const rankEmoji = snap.runRank === 1 ? '🥇' : snap.runRank === 2 ? '🥈' : '🥉';
      const scopeLabel = snap.mode === 'daily' ? 'DAILY TOP 3' : 'ENDLESS TOP 3';
      rankBadge.textContent = `${rankEmoji} #${snap.runRank} ${scopeLabel}`;
      rankBadge.classList.remove('hidden');
    } else {
      rankBadge.classList.add('hidden');
    }

    // Challenge outcome banner & ghost fairness protection
    const canShareFairGhost = snap.score > 0 && !snap.runAssisted;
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
      challengeBtn.disabled = false;
      challengeBtn.classList.toggle('hidden', snap.score <= 0);
      challengeFairnessNote.classList.add('hidden');
    } else {
      challengeResultBanner.classList.add('hidden');
      newBestTag.textContent = snap.mode === 'daily' ? '★ NEW DAILY BEST ★' : '★ NEW BEST ★';
      newBestTag.classList.toggle('hidden', !snap.isNewBest);
      retryBtn.textContent = 'TAP TO RETRY';
      menuBtn.textContent = 'HOME & ORBS';

      if (snap.score > 0 && snap.runAssisted) {
        challengeBtn.textContent = '⚔️ GHOST CHALLENGE (CLEAN RUNS ONLY)';
        challengeBtn.disabled = true;
        challengeBtn.classList.remove('hidden');
        const reasonLabels = snap.assistReasons.map((r) =>
          r === 'chrono' ? 'Chrono Crystal' : 'Free Save'
        );
        challengeFairnessNote.textContent = `Ghost links disabled for assisted runs (${reasonLabels.join(' + ')}) to keep friend races fair.`;
        challengeFairnessNote.classList.remove('hidden');
      } else {
        challengeBtn.textContent = '⚔️ CHALLENGE FRIEND WITH GHOST';
        challengeBtn.disabled = false;
        challengeBtn.classList.toggle('hidden', !canShareFairGhost);
        challengeFairnessNote.classList.add('hidden');
      }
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

    // Alpha 1.2: Clear Run XP + Next Unlock strip (works even below personal best)
    const lvlInfo = getLevelProgress(snap.xp);
    const nextUnlock = getNextUnlockInfo(engine.stats);
    const prog = snap.lastRunProgression;
    const leveledUp = Boolean(prog?.leveledUp);
    runProgressStrip.classList.toggle('leveled', leveledUp);
    if (prog && prog.totalXpGained > 0) {
      runXpBadge.textContent = leveledUp
        ? `★ LEVEL UP! LVL ${lvlInfo.level} (+${prog.totalXpGained} XP)`
        : `LVL ${lvlInfo.level} • +${prog.totalXpGained} XP`;
    } else {
      runXpBadge.textContent = `LVL ${lvlInfo.level} • ${lvlInfo.xpIntoLevel}/${lvlInfo.xpForNext} XP`;
    }
    runNextUnlock.textContent = `NEXT: ${nextUnlock.label} (${nextUnlock.detail})`;
    runXpFill.style.width = `${Math.round(lvlInfo.ratio * 100)}%`;

    runProgressChips.innerHTML = '';
    if (prog) {
      for (const title of prog.completedMissionTitles) {
        const chip = document.createElement('span');
        chip.className = 'progress-chip';
        chip.textContent = `✓ ${title}`;
        runProgressChips.appendChild(chip);
      }
      for (const name of prog.unlockedAchievementNames) {
        const chip = document.createElement('span');
        chip.className = 'progress-chip gold';
        chip.textContent = `🏅 ${name}`;
        runProgressChips.appendChild(chip);
      }
      for (const auraId of prog.newlyUnlockedAuras) {
        const auraDef = getCosmeticAuraDef(auraId);
        const chip = document.createElement('span');
        chip.className = 'progress-chip gold';
        chip.textContent = `✨ AURA: ${auraDef.name}`;
        runProgressChips.appendChild(chip);
      }
    }
    runProgressChips.classList.toggle('hidden', runProgressChips.childElementCount === 0);
  } else {
    shareToast.classList.add('hidden');
  }
}

/** Handles incoming web query, App Link path, native deep link, or manually pasted challenge URL/token */
function handleIncomingChallenge(
  rawInput: string,
  source: 'url' | 'deep_link' | 'manual'
): { ok: boolean; message?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false };

  let token = extractChallengeTokenFromUrl(trimmed);
  if (!token && source === 'manual' && /^[A-Za-z0-9_-]{20,}$/.test(trimmed)) {
    token = trimmed;
  }
  if (!token) return { ok: false, message: 'No valid challenge link or code found.' };

  const decoded = decodeChallengeToken(token);
  if (!decoded.ok) {
    analytics.trackChallengeOpened({ valid: false, source });
    const msg = `Invalid challenge link: ${decoded.reason}`;
    if (source === 'manual') showChallengeModalToast(msg, true);
    else showGlobalToast(msg, true);
    return { ok: false, message: msg };
  }

  analytics.trackChallengeOpened({
    valid: true,
    source,
    challengeId: decoded.data.id,
    targetScore: decoded.data.targetScore,
  });
  setActiveModal('none');
  trackedCurrentRun = false;
  runStartedFromRetry = false;
  engine.startChallenge(decoded.data, 'title');
  showGlobalToast(
    `Challenge loaded: Beat ${decoded.data.challengerName}'s ${decoded.data.targetScore}!`
  );
  return { ok: true };
}

engine.onEvent((event) => {
  sound.handleEvent(event);

  // Native/Web Haptics (respecting PB cues toggle for PB proximity alerts)
  if (event.type === 'launch') haptics.trigger('launch');
  else if (event.type === 'snap') haptics.trigger('snap');
  else if (event.type === 'perfect' || event.type === 'graze') haptics.trigger('perfect');
  else if (event.type === 'chronoCollect') haptics.trigger('chrono');
  else if (event.type === 'pbClose5' || event.type === 'pbClose1') {
    if (engine.stats.pbCuesAudioHaptics) haptics.trigger('pbClose');
  } else if (event.type === 'newBest') {
    if (engine.stats.pbCuesAudioHaptics) haptics.trigger('milestone');
  } else if (event.type === 'feverStart' || event.type === 'tierUp' || event.type === 'warp') {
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
      analytics.trackRunStart(event.snapshot.mode, runStartedFromRetry, event.snapshot.skin);
      runStartedFromRetry = false;
    } else if (event.snapshot.phase === 'title') {
      trackedCurrentRun = false;
    }
  } else if (event.type === 'launch' && event.isFirstJump) {
    analytics.trackFirstJumpLaunch(engine.mode, engine.stats.selectedSkin, event.timing);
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
  } else if (event.type === 'shard' && event.shardAmount) {
    analytics.trackShardsEarned(
      event.shardAmount,
      event.shardSource ?? 'midflight',
      engine.mode,
      engine.stats.shards
    );
  } else if (event.type === 'tierUp' && event.shardAmount) {
    analytics.trackShardsEarned(
      event.shardAmount,
      'round_up',
      engine.mode,
      engine.stats.shards
    );
  } else if (event.type === 'chronoSpawn' && typeof event.ringIndex === 'number') {
    analytics.trackPowerupSpawned((event.tier ?? engine.tier) + 1, event.ringIndex);
  } else if (event.type === 'chronoCollect' && typeof event.ringIndex === 'number') {
    analytics.trackPowerupCollected(
      (event.tier ?? engine.tier) + 1,
      event.ringIndex,
      event.score ?? engine.score
    );
  } else if (event.type === 'chronoSurvivedThree') {
    analytics.trackPowerupSurvivedThree(
      (event.tier ?? engine.tier) + 1,
      event.score ?? engine.score
    );
  } else if (event.type === 'chronoDeathAfter' && event.failReason) {
    analytics.trackDeathAfterPowerup({
      jumpsAfterPickup: event.jumpsAfterPickup ?? 0,
      reason: event.failReason,
      round: (event.tier ?? engine.tier) + 1,
      score: event.score ?? engine.score,
    });
  } else if (event.type === 'crash' && event.snapshot && event.failReason) {
    trackedCurrentRun = false;
    analytics.trackRunEnd({
      mode: event.snapshot.mode,
      score: event.snapshot.score,
      round: event.snapshot.tier + 1,
      failReason: event.failReason,
      durationSeconds: event.snapshot.runElapsed,
      orb: event.snapshot.skin,
      chronoCollectedCount: event.snapshot.chronoCollectedCount,
      challengeId: event.snapshot.challenge?.id,
      challengeTargetScore: event.snapshot.challenge?.targetScore,
      challengeOutcome: event.snapshot.challengeOutcome,
    });
  } else if (event.type === 'newBest' && event.snapshot) {
    analytics.trackRecordSet(event.snapshot.mode, event.snapshot.score);
  } else if (event.type === 'progressionUpdated' && event.progression) {
    analytics.trackProgression({
      mode: engine.mode,
      runBaseXp: event.progression.runBaseXp,
      missionXp: event.progression.missionXp,
      achievementXp: event.progression.achievementXp,
      levelBefore: event.progression.levelBefore,
      levelAfter: event.progression.levelAfter,
      totalXp: engine.stats.xp,
      completedMissionIds: event.progression.completedMissionTitles,
      unlockedAchievementIds: event.progression.unlockedAchievementNames,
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

// Unified zero-latency tap input (strictly guarded on title — ONLY PLAY button may start a run)
function onPrimaryAction(fromRetryControl = false): void {
  if (isAnyModalOpen()) return;
  if (engine.phase === 'title') return;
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
  if (engine.phase !== 'playing' || engine.paused || isAnyModalOpen()) return;
  e.preventDefault();
  onPrimaryAction();
});

// Home Dock buttons (ONLY deliberate activation of PLAY starts a run from Title)
playBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
playBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isAnyModalOpen() || engine.phase !== 'title') return;
  if (performance.now() < titlePlayGuardUntil) return;
  sound.unlock();
  engine.startSelectedMode();
});

homeDailyBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
homeDailyBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isAnyModalOpen() || engine.phase !== 'title') return;
  sound.unlock();
  // Select Daily mode only (never auto-start); clicking again switches cleanly back to Endless
  const nextMode = engine.mode === 'daily' ? 'endless' : 'daily';
  engine.setMode(nextMode);
});

homeChallengeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
homeChallengeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  setActiveModal('challenge');
});

orbPickerBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
orbPickerBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  activeShopTab = 'orbs';
  setActiveModal('shop');
});

progressOpenBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
progressOpenBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  activeProgressTab = 'missions';
  setActiveModal('progress');
});

runProgressStrip.addEventListener('pointerdown', (e) => e.stopPropagation());
runProgressStrip.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  const prog = engine.lastRunProgression;
  activeProgressTab = prog && prog.newlyUnlockedAuras.length > 0 ? 'rewards' : 'missions';
  setActiveModal('progress');
});

progressCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
progressCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('none');
});

progressOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
progressOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === progressOverlay) setActiveModal('none');
});

progressTabMissions.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('missions');
});
progressTabRewards.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('rewards');
});
progressTabBadges.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('badges');
});

guestNicknameSave.addEventListener('click', (e) => {
  e.stopPropagation();
  const saved = engine.setGuestNickname(guestNicknameInput.value);
  guestNicknameInput.value = saved;
  renderProgressModal();
  renderHomeProgressSummary();
  showProgressToast(saved ? `Nickname saved: ${saved}` : 'Nickname cleared (Guest mode)');
});

shopOpenBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shopOpenBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  activeShopTab = 'trails';
  setActiveModal('shop');
});

titleChallengeExit.addEventListener('pointerdown', (e) => e.stopPropagation());
titleChallengeExit.addEventListener('click', (e) => {
  e.stopPropagation();
  if (engine.mode === 'challenge') {
    engine.exitChallenge();
  } else if (engine.mode === 'daily') {
    engine.setMode('endless');
  }
});

// Allow tapping anywhere on the gameover backdrop (outside buttons/card) to retry cleanly
gameoverOverlay.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  if ((e.target as HTMLElement).closest('.gameover-card')) return;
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

// Pause / Resume handlers (resume NEVER launches orb)
pauseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
pauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (engine.paused) engine.resume();
  else engine.pause();
});

resumeBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  e.preventDefault();
});
resumeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  e.preventDefault();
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
  armTitlePlayGuard(320);
  engine.resetWorld('title');
});

pauseOverlay.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  e.stopPropagation();
  e.preventDefault();
  sound.unlock();
  engine.resume();
});

// Shop modal handlers
shopCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shopCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('none');
});

shopOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
shopOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === shopOverlay) setActiveModal('none');
});

shopTabOrbs.addEventListener('click', (e) => {
  e.stopPropagation();
  setShopTab('orbs');
});
shopTabTrails.addEventListener('click', (e) => {
  e.stopPropagation();
  setShopTab('trails');
});
shopTabMusic.addEventListener('click', (e) => {
  e.stopPropagation();
  setShopTab('music');
});

// Top 3 Records modal handlers
function openRecordsForCurrentMode(): void {
  activeRecordsTab = engine.mode === 'daily' ? 'daily' : 'endless';
  selectedDailyRecordDate = engine.stats.dailyDate;
  setActiveModal('records');
}

hudBestPill.addEventListener('pointerdown', (e) => e.stopPropagation());
hudBestPill.addEventListener('click', (e) => {
  e.stopPropagation();
  if (engine.phase === 'playing') return;
  openRecordsForCurrentMode();
});

recordsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
recordsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  openRecordsForCurrentMode();
});

gameoverTop3Btn.addEventListener('pointerdown', (e) => e.stopPropagation());
gameoverTop3Btn.addEventListener('click', (e) => {
  e.stopPropagation();
  openRecordsForCurrentMode();
});

recordsCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
recordsCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('none');
});

recordsOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
recordsOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === recordsOverlay) setActiveModal('none');
});

recordsTabEndless.addEventListener('click', (e) => {
  e.stopPropagation();
  activeRecordsTab = 'endless';
  renderRecordsModal();
});

recordsTabDaily.addEventListener('click', (e) => {
  e.stopPropagation();
  activeRecordsTab = 'daily';
  renderRecordsModal();
});

recordsDateSelect.addEventListener('change', (e) => {
  e.stopPropagation();
  selectedDailyRecordDate = recordsDateSelect.value;
  renderRecordsModal();
});

pbCuesToggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = !engine.stats.pbCuesAudioHaptics;
  engine.setPbCuesAudioHaptics(next);
  sound.setPbCuesEnabled(next);
  renderRecordsModal();
});

// Challenge modal handlers
challengeCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('none');
});

challengeOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
challengeOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === challengeOverlay) setActiveModal('none');
});

challengeLoadBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const res = handleIncomingChallenge(challengeLinkInput.value, 'manual');
  if (!res.ok && res.message) {
    showChallengeModalToast(res.message, true);
  }
});

// Analytics Dashboard handlers
analyticsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
analyticsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('analytics');
});

analyticsCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
analyticsCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('none');
});

analyticsOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
analyticsOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === analyticsOverlay) setActiveModal('none');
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
  const res = await deliverShareOrCopy(
    {
      title: 'Orbit Snap Analytics JSON',
      text: payload,
      clipboardText: payload,
      copiedMessage: 'Analytics JSON copied!',
    },
    { share: undefined }
  );
  showAnalyticsToast(res.status === 'copied' ? res.message : 'Copy unavailable on this browser');
});

analyticsExportCsvBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const payload = analytics.exportCsv();
  const res = await deliverShareOrCopy(
    {
      title: 'Orbit Snap Analytics CSV',
      text: payload,
      clipboardText: payload,
      copiedMessage: 'Analytics CSV copied!',
    },
    { share: undefined }
  );
  showAnalyticsToast(res.status === 'copied' ? res.message : 'Copy unavailable on this browser');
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

menuBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  armTitlePlayGuard(320);
  if (engine.mode === 'challenge') {
    engine.exitChallenge();
  } else {
    engine.resetWorld('title');
  }
});

// Challenge a Friend with Ghost button (honest share/copy/cancel/error feedback + assisted-run protection)
challengeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  if (snap.runAssisted) {
    showShareFeedback('Ghost links require an unassisted run.', 'warn');
    return;
  }
  const token = encodeChallengeToken({
    seed: snap.runSeed,
    challengerName: engine.stats.guestNickname || 'FRIEND',
    score: snap.score,
    timeline: engine.runGhostTimeline,
  });
  const origin =
    window.location.origin && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : undefined;
  const { webUrl } = buildChallengeUrls(token, origin);
  const message = `⚔️ Beat my Orbit Snap ghost!\nScore: ${snap.score} (Round ${snap.tier + 1})\nSame orbits, live ghost race:\n${webUrl}`;

  const result = await deliverShareOrCopy({
    title: `Orbit Snap Ghost Challenge (${snap.score} pts)`,
    text: `Beat my Orbit Snap score of ${snap.score} on the exact same course!`,
    url: webUrl,
    clipboardText: message,
    copiedMessage: 'Ghost challenge link copied!',
    sharedMessage: 'Ghost challenge shared!',
  });

  analytics.trackShare('challenge_link', snap.mode, result.status);
  showShareFeedback(
    result.message,
    result.status === 'error' ? 'warn' : result.status === 'cancelled' ? 'muted' : 'ok'
  );
});

// Share Score Wordle card button (honest share/copy/cancel/error feedback)
shareBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shareBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  const text = formatShareCard(snap);
  const title =
    snap.mode === 'daily' ? `Orbit Snap Daily ${snap.dailyDate}` : 'Orbit Snap';

  const result = await deliverShareOrCopy({
    title,
    text,
    url: window.location.href,
    clipboardText: text,
    copiedMessage: 'Share card copied!',
    sharedMessage: 'Score shared!',
  });

  analytics.trackShare('score_card', snap.mode, result.status);
  showShareFeedback(
    result.message,
    result.status === 'error' ? 'warn' : result.status === 'cancelled' ? 'muted' : 'ok'
  );
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  // Don't hijack typing inside the Challenge link input box
  const activeEl = document.activeElement;
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
    if (e.code === 'Escape') {
      e.preventDefault();
      setActiveModal('none');
    } else if (e.code === 'Enter' && activeEl === challengeLinkInput) {
      e.preventDefault();
      challengeLoadBtn.click();
    } else if (e.code === 'Enter' && activeEl === guestNicknameInput) {
      e.preventDefault();
      guestNicknameSave.click();
    }
    return;
  }

  if (e.code === 'Escape') {
    if (isAnyModalOpen()) {
      e.preventDefault();
      setActiveModal('none');
      return;
    }
    if (engine.phase === 'playing') {
      e.preventDefault();
      if (engine.paused) engine.resume();
      else engine.pause();
      return;
    }
  }
  if (isAnyModalOpen()) return;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') {
    // On Title screen, global keyboard shortcuts NEVER start a run (keeps native Enter/Space on focused PLAY accessible)
    if (engine.phase === 'title') {
      return;
    }
    if (engine.phase === 'playing') {
      if (engine.paused) return;
      e.preventDefault();
      onPrimaryAction();
      return;
    }
    if (engine.phase === 'gameover') {
      // Allow native Enter/Space activation when another gameover button (e.g. HOME, SHARE, TOP 3) is focused
      if (
        (e.code === 'Space' || e.code === 'Enter') &&
        activeEl &&
        activeEl.tagName === 'BUTTON' &&
        activeEl !== retryBtn
      ) {
        return;
      }
      e.preventDefault();
      onPrimaryAction(true);
      return;
    }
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
    handleIncomingChallenge(url, 'deep_link');
  },
  onBackButton: () => {
    if (isAnyModalOpen()) {
      setActiveModal('none');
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

// Check URL query/path params on startup (?challenge=..., /challenge/..., or ?analytics=1)
handleIncomingChallenge(window.location.href, 'url');
if (new URLSearchParams(window.location.search).get('analytics') === '1') {
  setActiveModal('analytics');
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
let lastAimHintKey = '';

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
  if (engine.phase === 'playing' && !engine.paused && engine.successfulJumps < AIM_ASSIST_JUMP_COUNT) {
    const aligned = engine.getAimAssistInfo().aligned;
    const stepLabel = `${engine.successfulJumps + 1}/${AIM_ASSIST_JUMP_COUNT}`;
    const key = `${aligned ? '1' : '0'}-${stepLabel}`;
    if (key !== lastAimHintKey) {
      lastAimHintKey = key;
      aimHint.textContent = aligned ? `TAP NOW! ⚡ (${stepLabel})` : `WAIT FOR GREEN (${stepLabel})`;
      aimHint.classList.toggle('green', aligned);
    }
  } else if (lastAimHintKey !== '') {
    lastAimHintKey = '';
    aimHint.classList.remove('green');
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
