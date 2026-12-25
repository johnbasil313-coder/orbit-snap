import {bindCalm,calm} from './game/sky';
import {arrival,postcard,saveTrace} from './game/worlds';
import {paintRoute, voyage,route,destinationFor} from './game/voyage';
import {createAdPrivacy} from './game/adPrivacy';
import { rankingClient } from './game/rankingClient';
import './styles.css';
import { SimulatedRewardedAdController, type SimulatedAdPlacement } from './game/ads';
import {
  NativeRewardedFlow,
  describeNativeAdFailure as betaFailure,
  formatAdCopyForBeta as betaCopy,
  getNativeAdsPlugin,
  isNativeAdMobBetaBuild,
} from './game/nativeAds';
import { GameplayAnalytics } from './game/analytics';
import { SoundEngine } from './game/audio';
import {
  CANONICAL_PUBLIC_URL,
  decodeChallengeToken,
  encodeChallengeToken,
  extractChallengeTokenFromUrl,
  manualChallengeToken,
  formatChallengeInvitation,
  formatChallengeResultGap,
  getChallengeTargetRound,
  sanitizeChallengerName,
} from './game/challenge';
import { OPTIONAL_COUNTRIES } from './game/cloudConfig';
import { CloudBackupManager, FirebaseConfigGatedAdapter } from './game/cloudSync';
import {
  AIM_ASSIST_JUMP_COUNT,
  CHRONO_DURATION_JUMPS,
  SHOP_AUDIO_THEMES,
} from './game/constants';
import { renderShopPreviewFrame } from './game/cosmeticRenderer';
import {
  ALL_ORBS,
  ALL_TRAILS,
  DAILY_AD_BONUS_SHARDS,
  LEGENDARY_SET,
  ORB_RENTAL_COST,
  PROFILE_FRAMES,
  TRAIL_COLORS,
  getAnyOrbDef,
  getAnyTrailDef,
  getEffectiveOrbId,
  getEffectiveTrailId,
  getProfileFrameDef,
  getTrailColorDef,
  getTrailProgressText,
  isOrbPermanentlyUnlocked,
  isTrailPermanentlyUnlocked,
} from './game/cosmetics';
import { OrbitSnapEngine } from './game/engine';
import { GameFrameDriver } from './game/frameDriver';
import { buildRevivalDialogModel } from './game/revivalDialog';
import { HapticsManager } from './game/haptics';
import {
  buildHighlightCardData,
  deliverHighlightCardShare,
  renderHighlightCardPng,
  triggerPngDownload,
  type HighlightCardData,
} from './game/highlightCard';
import {
  FirestoreGlobalLeaderboardProvider,
  type GlobalLeaderboardResult,
} from './game/leaderboardFoundation';
import { getGlobalBoardId, getUtcDateString } from './game/leaderboardRanking';
import { initNativeBridge, isNativeApp } from './game/native';
import { PerformanceMonitor } from './game/performance';
import {
  ACHIEVEMENTS,
  COSMETIC_AURAS,
  getLevelProgress,

  isAuraUnlocked,
} from './game/progression';
import { OrbitSnapRenderer } from './game/renderer';
import { deliverShareOrCopy, formatShareCard } from './game/share';
import {
  SnapReplayPlayer,
  SnapReplayRecorder,
  renderSnapReplayFrame,
} from './game/snapReplay';
import {
  buildConstellationSvg,
  detectNewlyCompletedConstellations,
  formatAtlasCelebration,
  getStarAtlasProgress,
} from './game/starAtlas';
import {
  runWelcomeGoogleSignIn,
  shouldShowFirstLaunchWelcome,
} from './game/welcomeFlow';
import type {
  ChallengeData,
  FailReason,
  GameSnapshot,
  LeaderboardEntry,
  MedalTier,
  OrbSkinId,
  TrailColorId,
  TrailStyleId,
} from './game/types';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

const canvas = mustGet<HTMLCanvasElement>('game-canvas');
const hudBestPill = mustGet<HTMLButtonElement>('hud-best-pill');
const hudBestMode = mustGet<HTMLSpanElement>('hud-best-mode');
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
const settingsBtn = mustGet<HTMLButtonElement>('settings-btn');

const titleOverlay = mustGet<HTMLElement>('title-overlay');
const titleBlock = titleOverlay.querySelector('.title-block') as HTMLElement;
const titleChallengeBanner = mustGet<HTMLDivElement>('title-challenge-banner');
const titleChallengeText = mustGet<HTMLSpanElement>('title-challenge-text');
const titleChallengeExit = mustGet<HTMLButtonElement>('title-challenge-exit');
const progressOpenBtn = mustGet<HTMLButtonElement>('progress-open-btn');
const homeLevelBadge = mustGet<HTMLSpanElement>('home-level-badge');
const homePilotLabel = mustGet<HTMLSpanElement>('home-pilot-label');
const homeAccountState = mustGet<HTMLSpanElement>('home-account-state');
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
const shopPreviewCanvas = mustGet<HTMLCanvasElement>('shop-preview-canvas');
const shopPreviewCtx = shopPreviewCanvas.getContext('2d');
const shopPreviewLabel = mustGet<HTMLSpanElement>('shop-preview-label');
const shopTrialChip = mustGet<HTMLSpanElement>('shop-trial-chip');
const shopDailyBonusSub = mustGet<HTMLSpanElement>('shop-daily-bonus-sub');
const shopDailyBonusBtn = mustGet<HTMLButtonElement>('shop-daily-bonus-btn');
const shopAdDisclaimer = mustGet<HTMLParagraphElement>('shop-ad-disclaimer');
const shopToast = mustGet<HTMLParagraphElement>('shop-toast');
const shopTabOrbs = mustGet<HTMLButtonElement>('shop-tab-orbs');
const shopTabTrails = mustGet<HTMLButtonElement>('shop-tab-trails');
const shopTabStyle = mustGet<HTMLButtonElement>('shop-tab-style');
const shopTabMusic = mustGet<HTMLButtonElement>('shop-tab-music');
const shopPanelOrbs = mustGet<HTMLDivElement>('shop-panel-orbs');
const shopPanelTrails = mustGet<HTMLDivElement>('shop-panel-trails');
const shopPanelStyle = mustGet<HTMLDivElement>('shop-panel-style');
const shopPanelMusic = mustGet<HTMLDivElement>('shop-panel-music');
const shopOrbsList = mustGet<HTMLDivElement>('shop-orbs-list');
const shopTrailsList = mustGet<HTMLDivElement>('shop-trails-list');
const shopLegendaryBox = mustGet<HTMLDivElement>('shop-legendary-box');
const shopColorsList = mustGet<HTMLDivElement>('shop-colors-list');
const shopFramesList = mustGet<HTMLDivElement>('shop-frames-list');
const shopAudioList = mustGet<HTMLDivElement>('shop-audio-list');

const recordsOverlay = mustGet<HTMLElement>('records-overlay');
const recordsModalTitle = mustGet<HTMLHeadingElement>('records-modal-title');
const recordsScopeChip = mustGet<HTMLSpanElement>('records-scope-chip');
const recordsCloseBtn = mustGet<HTMLButtonElement>('records-close-btn');
const recordsScopeLocal = mustGet<HTMLButtonElement>('records-scope-local');
const recordsScopeGlobal = mustGet<HTMLButtonElement>('records-scope-global');
const recordsLocalPanel = mustGet<HTMLDivElement>('records-local-panel');
const recordsGlobalPanel = mustGet<HTMLDivElement>('records-global-panel');
const recordsTabEndless = mustGet<HTMLButtonElement>('records-tab-endless');
const recordsTabRevived = mustGet<HTMLButtonElement>('records-tab-revived');
const recordsTabDaily = mustGet<HTMLButtonElement>('records-tab-daily');
const recordsDailyDateRow = mustGet<HTMLDivElement>('records-daily-date-row');
const recordsDateSelect = mustGet<HTMLSelectElement>('records-date-select');
const recordsList = mustGet<HTMLDivElement>('records-list');
const pbCuesToggleBtn = mustGet<HTMLButtonElement>('pb-cues-toggle-btn');
const globalTabClassic = mustGet<HTMLButtonElement>('global-tab-classic');
const globalTabRevived = mustGet<HTMLButtonElement>('global-tab-revived');
const globalTabDaily = mustGet<HTMLButtonElement>('global-tab-daily');
const globalBoardLabel = mustGet<HTMLSpanElement>('global-board-label');
const globalRefreshBtn = mustGet<HTMLButtonElement>('global-refresh-btn');
const globalOptinDesc = mustGet<HTMLSpanElement>('global-optin-desc');
const globalOptinBtn = mustGet<HTMLButtonElement>('global-optin-btn');
const globalStatusBox = mustGet<HTMLDivElement>('global-status-box');
const globalRecordsList = mustGet<HTMLDivElement>('global-records-list');

const simAdOverlay = mustGet<HTMLElement>('sim-ad-overlay');
const simAdBadge = mustGet<HTMLDivElement>('sim-ad-badge');
const simAdTitle = mustGet<HTMLHeadingElement>('sim-ad-title');
const simAdRewardDesc = mustGet<HTMLParagraphElement>('sim-ad-reward-desc');
const simAdProgressFill = mustGet<HTMLDivElement>('sim-ad-progress-fill');
const simAdStatus = mustGet<HTMLParagraphElement>('sim-ad-status');
const simAdClaimBtn = mustGet<HTMLButtonElement>('sim-ad-claim-btn');
const simAdCancelBtn = mustGet<HTMLButtonElement>('sim-ad-cancel-btn');

const challengeOverlay = mustGet<HTMLElement>('challenge-overlay');
const challengeCloseBtn = mustGet<HTMLButtonElement>('challenge-close-btn');
const challengeModalToast = mustGet<HTMLParagraphElement>('challenge-modal-toast');
const challengeLinkInput = mustGet<HTMLInputElement>('challenge-link-input');
const challengeHelp = mustGet<HTMLElement>('challenge-help');
const challengeHelpDefault = challengeHelp.textContent;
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
const secondChanceOverlay = mustGet<HTMLElement>('second-chance-overlay');
const scChancesBadge = mustGet<HTMLSpanElement>('sc-chances-badge');
const scScoreEl = mustGet<HTMLSpanElement>('sc-score');
const scRoundEl = mustGet<HTMLDivElement>('sc-round');
const scMilestoneGapEl = mustGet<HTMLDivElement>('sc-milestone-gap');
const scSeparationNoteEl = mustGet<HTMLParagraphElement>('sc-separation-note');
const scShardsEl = mustGet<HTMLElement>('sc-shards');
const scAffordStatusEl = mustGet<HTMLSpanElement>('sc-afford-status');
const scRemainingEl = mustGet<HTMLElement>('sc-remaining');
const scRemainingSubEl = mustGet<HTMLSpanElement>('sc-remaining-sub');
const scAdBtn = mustGet<HTMLButtonElement>('sc-ad-btn');
const scShardsBtn = mustGet<HTMLButtonElement>('sc-shards-btn');
const scRetryBtn = mustGet<HTMLButtonElement>('sc-retry-btn');
const scFinishBtn = mustGet<HTMLButtonElement>('sc-finish-btn');

const resultScoreLabel = mustGet<HTMLDivElement>('result-score-label');
const finalScoreEl = mustGet<HTMLDivElement>('final-score');
const newBestTag = mustGet<HTMLDivElement>('new-best-tag');
const rankBadge = mustGet<HTMLDivElement>('rank-badge');
const classicSavedTag = mustGet<HTMLDivElement>('classic-saved-tag');
const doubleShardsBtn = mustGet<HTMLButtonElement>('double-shards-btn');
const medalRow = mustGet<HTMLDivElement>('medal-row');
const medalBadge = mustGet<HTMLSpanElement>('medal-badge');
const medalLabel = mustGet<HTMLSpanElement>('medal-label');
const finalBestLabel = mustGet<HTMLSpanElement>('final-best-label');
const finalBestEl = mustGet<HTMLSpanElement>('final-best');
const finalStreakEl = mustGet<HTMLSpanElement>('final-streak');
const finalShardsEl = mustGet<HTMLSpanElement>('final-shards');
const finalRunShardsEl = mustGet<HTMLSpanElement>('final-run-shards');
const runProgressStrip = mustGet<HTMLButtonElement>('run-progress-strip');
const runXpBadge = mustGet<HTMLSpanElement>('run-xp-badge');
const runNextUnlock = mustGet<HTMLSpanElement>('run-next-unlock');
const runXpFill = mustGet<HTMLDivElement>('run-xp-fill');
const atlasCelebrationBanner = mustGet<HTMLDivElement>('atlas-celebration-banner');
const retryBtn = mustGet<HTMLButtonElement>('retry-btn');

const progressOverlay = mustGet<HTMLElement>('progress-overlay');
const progressHeroBox = progressOverlay.querySelector('.progress-hero-box') as HTMLElement;
const progressCloseBtn = mustGet<HTMLButtonElement>('progress-close-btn');
const progressLevelPill = mustGet<HTMLSpanElement>('progress-level-pill');
const progressTitleText = mustGet<HTMLSpanElement>('progress-title-text');
const progressXpNumbers = mustGet<HTMLSpanElement>('progress-xp-numbers');
const progressXpFill = mustGet<HTMLDivElement>('progress-xp-fill');
const guestNicknameInput = mustGet<HTMLInputElement>('guest-nickname-input');
const guestNicknameSave = mustGet<HTMLButtonElement>('guest-nickname-save');
const guestCountrySelect = mustGet<HTMLSelectElement>('guest-country-select');
const pilotProfileIdEl = mustGet<HTMLSpanElement>('pilot-profile-id');
const pilotNicknameNote = progressOverlay.querySelector('.nickname-note') as HTMLParagraphElement;
const settingsOverlay = mustGet<HTMLElement>('settings-overlay');
const settingsCloseBtn = mustGet<HTMLButtonElement>('settings-close-btn');
const settingsToast = mustGet<HTMLParagraphElement>('settings-toast');
const settingsSoundBtn = mustGet<HTMLButtonElement>('settings-sound-btn');
const settingsMusicBtn = mustGet<HTMLButtonElement>('settings-music-btn');
const settingsHapticsRow = mustGet<HTMLDivElement>('settings-haptics-row');
const settingsHapticsBtn = mustGet<HTMLButtonElement>('settings-haptics-btn');
const settingsPbBtn = mustGet<HTMLButtonElement>('settings-pb-btn');
const settingsNicknameInput = mustGet<HTMLInputElement>('settings-nickname-input');
const settingsNicknameSave = mustGet<HTMLButtonElement>('settings-nickname-save');
const settingsCountrySelect = mustGet<HTMLSelectElement>('settings-country-select');
const settingsCloudBadge = mustGet<HTMLSpanElement>('settings-cloud-badge');
const settingsCloudMsg = mustGet<HTMLParagraphElement>('settings-cloud-msg');
const settingsSigninBtn = mustGet<HTMLButtonElement>('settings-signin-btn');
const settingsBackupBtn = mustGet<HTMLButtonElement>('settings-backup-btn');
const settingsRestoreBtn = mustGet<HTMLButtonElement>('settings-restore-btn');
const settingsSignoutBtn = mustGet<HTMLButtonElement>('settings-signout-btn');
const settingsVersionLabel = mustGet<HTMLParagraphElement>('settings-version-label');
const welcomeOverlay = mustGet<HTMLElement>('welcome-overlay');
const welcomeStatusMsg = mustGet<HTMLParagraphElement>('welcome-status-msg');
const welcomeGoogleBtn = mustGet<HTMLButtonElement>('welcome-google-btn');
const welcomeGuestBtn = mustGet<HTMLButtonElement>('welcome-guest-btn');
const progressTabMissions = mustGet<HTMLButtonElement>('progress-tab-missions');
const progressTabAtlas = mustGet<HTMLButtonElement>('progress-tab-atlas');
const progressTabRewards = mustGet<HTMLButtonElement>('progress-tab-rewards');
const progressTabBadges = mustGet<HTMLButtonElement>('progress-tab-badges');
const progressTabCloud = mustGet<HTMLButtonElement>('progress-tab-cloud');
const progressToast = mustGet<HTMLParagraphElement>('progress-toast');
const progressPanelMissions = mustGet<HTMLDivElement>('progress-panel-missions');
const progressPanelAtlas = mustGet<HTMLDivElement>('progress-panel-atlas');
const atlasCountPill = mustGet<HTMLSpanElement>('atlas-count-pill');
const atlasNextBanner = mustGet<HTMLDivElement>('atlas-next-banner');
const progressAtlasGrid = mustGet<HTMLDivElement>('progress-atlas-grid');
const pilotAtlasShowcase = mustGet<HTMLButtonElement>('pilot-atlas-showcase');
const pilotAtlasArt = mustGet<HTMLSpanElement>('pilot-atlas-art');
const pilotAtlasTitle = mustGet<HTMLElement>('pilot-atlas-title');
const pilotAtlasSub = mustGet<HTMLSpanElement>('pilot-atlas-sub');
const progressPanelRewards = mustGet<HTMLDivElement>('progress-panel-rewards');
const progressPanelBadges = mustGet<HTMLDivElement>('progress-panel-badges');
const progressPanelCloud = mustGet<HTMLDivElement>('progress-panel-cloud');
const cloudStatusBadge = mustGet<HTMLSpanElement>('cloud-status-badge');
const cloudStatusMsg = mustGet<HTMLParagraphElement>('cloud-status-msg');
const cloudSigninBtn = mustGet<HTMLButtonElement>('cloud-signin-btn');
const cloudSyncBtn = mustGet<HTMLButtonElement>('cloud-sync-btn');
const cloudRestoreBtn = mustGet<HTMLButtonElement>('cloud-restore-btn');
const cloudSignoutBtn = mustGet<HTMLButtonElement>('cloud-signout-btn');
const cloudConfigNote = mustGet<HTMLParagraphElement>('cloud-config-note');
const cloudLeaderboardNote = mustGet<HTMLParagraphElement>('cloud-leaderboard-note');
const syncConflictOverlay = mustGet<HTMLElement>('sync-conflict-overlay');
const conflictReasonText = mustGet<HTMLParagraphElement>('conflict-reason-text');
const conflictLocalBox = mustGet<HTMLDivElement>('conflict-local-box');
const conflictCloudBox = mustGet<HTMLDivElement>('conflict-cloud-box');
const conflictUseCloudBtn = mustGet<HTMLButtonElement>('conflict-use-cloud-btn');
const conflictKeepLocalBtn = mustGet<HTMLButtonElement>('conflict-keep-local-btn');
const conflictCancelBtn = mustGet<HTMLButtonElement>('conflict-cancel-btn');
const missionsDateLabel = mustGet<HTMLSpanElement>('missions-date-label');
const progressMissionsList = mustGet<HTMLDivElement>('progress-missions-list');
const progressAurasList = mustGet<HTMLDivElement>('progress-auras-list');
const progressBadgesList = mustGet<HTMLDivElement>('progress-badges-list');
const challengeBtn = mustGet<HTMLButtonElement>('challenge-btn');
const challengeFairnessNote = mustGet<HTMLParagraphElement>('challenge-fairness-note');
const challengeInviteOverlay = mustGet<HTMLElement>('challenge-invite-overlay');
const challengeInviteTitle = mustGet<HTMLHeadingElement>('challenge-invite-title');
const challengeInviteScore = mustGet<HTMLElement>('challenge-invite-score');
const challengeInviteRound = mustGet<HTMLElement>('challenge-invite-round');
const challengeInviteRings = mustGet<HTMLElement>('challenge-invite-rings');
const challengeInviteActiveNote = mustGet<HTMLParagraphElement>('challenge-invite-active-note');
const challengeInviteRaceBtn = mustGet<HTMLButtonElement>('challenge-invite-race-btn');
const challengeInviteDismissBtn = mustGet<HTMLButtonElement>('challenge-invite-dismiss-btn');
const highlightCardBtn = mustGet<HTMLButtonElement>('highlight-card-btn');
const highlightCardOverlay = mustGet<HTMLElement>('highlight-card-overlay');
const highlightCloseBtn = mustGet<HTMLButtonElement>('highlight-close-btn');
const highlightCardImg = mustGet<HTMLImageElement>('highlight-card-img');
const highlightShareBtn = mustGet<HTMLButtonElement>('highlight-share-btn');
const highlightDownloadBtn = mustGet<HTMLButtonElement>('highlight-download-btn');
const highlightCopyBtn = mustGet<HTMLButtonElement>('highlight-copy-btn');
const highlightToast = mustGet<HTMLParagraphElement>('highlight-toast');
const replayBtn = mustGet<HTMLButtonElement>('replay-btn');
const snapReplayOverlay = mustGet<HTMLElement>('snap-replay-overlay');
const replayStatusPill = mustGet<HTMLSpanElement>('replay-status-pill');
const replayCloseBtn = mustGet<HTMLButtonElement>('replay-close-btn');
const replayMomentLabel = mustGet<HTMLParagraphElement>('replay-moment-label');
const snapReplayCanvas = mustGet<HTMLCanvasElement>('snap-replay-canvas');
const replayProgressFill = mustGet<HTMLDivElement>('replay-progress-fill');
const replayAgainBtn = mustGet<HTMLButtonElement>('replay-again-btn');
const replayShareCardBtn = mustGet<HTMLButtonElement>('replay-share-card-btn');
const replayDoneBtn = mustGet<HTMLButtonElement>('replay-done-btn');
const snapReplayCtx = snapReplayCanvas.getContext('2d');
const shareBtn = mustGet<HTMLButtonElement>('share-btn');
const gameoverTop3Btn = mustGet<HTMLButtonElement>('gameover-top3-btn');
const menuBtn = mustGet<HTMLButtonElement>('menu-btn');
const shareToast = mustGet<HTMLParagraphElement>('share-toast');

const cloudAdapter = new FirebaseConfigGatedAdapter();
const ranked = rankingClient(()=>cloudAdapter.getCurrentUser(), message=>{
  showGlobalToast(message);
  if(activeModal==='records' && activeRecordsScope==='global') void refreshGlobalLeaderboard();
}, false);
const engine = new OrbitSnapEngine({ requireExplicitPlayStart: true, observer:ranked.observer });
const qaToolsEnabled=false;
try{engine.expedition=engine.mode==='endless'&&localStorage.getItem('orbit_snap_expedition_mode')!=='classic'}
catch{engine.expedition=engine.mode==='endless'}
engine.selectStop(null);
if (!qaToolsEnabled) {
  analyticsBtn.classList.add('hidden');
  analyticsResetBtn.classList.add('hidden');
}
const renderer = new OrbitSnapRenderer(canvas);
bindCalm(mustGet<HTMLButtonElement>('calm-setting'));
let inTransit=false;
let seen=0;
try {
  const saved=Number(localStorage.getItem('orbit_snap_expedition_arrivals'));
  seen=Number.isInteger(saved)&&saved>0&&saved<route.length?saved:localStorage.getItem('orbit_snap_expedition_moon_seen')==='yes'?1:0;
}catch{ /* private session */ }
function launchArrival(index:number){
  if(inTransit||index<=seen||index>voyage(engine.stats.expeditionJumps).index)return;
  inTransit=true;
  arrival(index,()=>{
    seen=index;
    try{localStorage.setItem('orbit_snap_expedition_arrivals',String(seen))}catch{}
    inTransit=false;
    armTitlePlayGuard(350);
    renderHomeProgressSummary();

  });
}
const tabs=document.querySelectorAll<HTMLButtonElement>('.flight-mode button');
tabs.forEach(tab=>{
  tab.onpointerdown=e=>e.stopPropagation();
  tab.onclick=e=>{
    e.stopPropagation();
    if(engine.phase==='title'&&!isAnyModalOpen())selectFlight(tab.dataset.mode);
  };
});
function showFlight(){
  const active=engine.mode!=='endless'?'':engine.expedition?'route':'space';
  tabs.forEach(tab=>{
    const value=String(tab.dataset.mode===active);
    if(tab.getAttribute('aria-pressed')!==value)tab.setAttribute('aria-pressed',value);
  });
}
const mapHost=mustGet<HTMLElement>('expedition-map');
mapHost.addEventListener('click',event=>{
  const send=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-card]');
  if(send){
    const i=Number(send.dataset.card);
    if(i>0&&i<=voyage(engine.stats.expeditionJumps).index)void postcard(i).catch(()=>showGlobalToast('Unable to save postcard',true));
    return;
  }
  const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-stop]');
  if(!button||button.disabled)return;
  event.stopPropagation();
  if(engine.phase!=='title'){showGlobalToast('Choose a destination from Home');return}
  sound.unlock();
  selectFlight('route',Number(button.dataset.stop));
});
function selectFlight(choice?:string,stop:number|null=null){
  if(!engine.selectStop(stop))return;
  engine.expedition=choice==='route';
  try{localStorage.setItem('orbit_snap_expedition_mode',engine.expedition?'expedition':'classic')}catch{}
  setActiveModal('none');
  engine.setMode('endless');
  syncUI(engine.getSnapshot());
  renderHomeProgressSummary();
}
const perfMonitor = new PerformanceMonitor();
const haptics = new HapticsManager();
const analytics = new GameplayAnalytics();
const snapReplayRecorder = new SnapReplayRecorder();
const snapReplayPlayer = new SnapReplayPlayer();
const simAds = new SimulatedRewardedAdController();
/**
 * Beta 2.0: true ONLY in the explicit native `adsBeta` debug build (Google TEST ads, Google sample IDs).
 * Web/guest and all other builds have no ad flow; the beta build has NO mock fallback.
 */
const nativeAdsBeta = import.meta.env.MODE !== 'expedition' && isNativeAdMobBetaBuild();
const captureGuest = ['capture','expedition'].includes(import.meta.env.MODE) && !nativeAdsBeta;
if (captureGuest) document.documentElement.classList.add('capture-guest');

const adPrivacy = nativeAdsBeta ? createAdPrivacy(
  action=>getNativeAdsPlugin().adPrivacy!({action}),
  (state,busy)=>{
    const button = mustGet<HTMLButtonElement>('ad-privacy-button');
    const text = mustGet<HTMLElement>('ad-privacy-status');
    mustGet<HTMLElement>('ad-privacy-section').classList.remove('hidden');
    button.disabled=busy;
    button.classList.toggle('hidden',!busy && !state.failed && !state.required && !state.needsForm);
    button.textContent=state.failed && !busy ? 'Retry ad privacy check' : 'Ad privacy options';
    text.textContent=busy ? 'Checking ad privacy…' : state.failed ? 'Ads are off. You can still play and use shards.'
      : state.needsForm ? 'Review your choices before watching an ad.'
      : state.required ? 'You can change your ad choices here.'
      : 'Ad privacy • No options are currently available.';
  }) : null;
if (adPrivacy) {
  mustGet<HTMLButtonElement>('ad-privacy-button').addEventListener('click',()=>void adPrivacy.settings());
  void adPrivacy.refresh();
}
const nativeAdFlow = nativeAdsBeta ? new NativeRewardedFlow(getNativeAdsPlugin()) : null;
const frameDriver = new GameFrameDriver({ enableBoundedSubsteps: nativeAdsBeta });
const adCopy=(s:string)=>s.replace(/(?:Google )?test ads?/gi,m=>m.endsWith('s')?'rewarded ads':'rewarded ad');
const formatAdCopyForBeta=(...args:Parameters<typeof betaCopy>)=>adCopy(betaCopy(...args));
const describeNativeAdFailure=(...args:Parameters<typeof betaFailure>)=>adCopy(betaFailure(...args));
const AD_TAG = nativeAdsBeta ? 'REWARDED AD' : 'AD';
const AD_NOUN = nativeAdsBeta ? 'rewarded ad' : 'Rewarded ad';
let nativeAdRetry: (() => void) | null = null;
settingsVersionLabel.textContent = 'Orbit Snap • 2.3.4 · Build 39';
if (nativeAdsBeta) {
  shopAdDisclaimer.innerHTML =
    'Rewarded ads are optional. Complete the ad to earn the reward.';
}

const globalLeaderboard = new FirestoreGlobalLeaderboardProvider(cloudAdapter.getConfigStatus());
const sound = new SoundEngine(
  engine.stats.muted,
  engine.stats.musicMuted,
  engine.stats.selectedAudioTheme
);
sound.setPbCuesEnabled(engine.stats.pbCuesAudioHaptics);

// Populate optional country selectors cleanly without any network call
// OPTIONAL_COUNTRIES labels already include each country code (e.g. "India (IN)")
for (const sel of [guestCountrySelect, settingsCountrySelect]) {
  sel.innerHTML = '';
  for (const entry of OPTIONAL_COUNTRIES) {
    const opt = document.createElement('option');
    opt.value = entry.code;
    opt.textContent = entry.label;
    sel.appendChild(opt);
  }
}

// Apply detected initial quality profile to renderer & engine
const initialProfile = perfMonitor.getProfile();
renderer.setQualityProfile(initialProfile);
engine.setPerformanceProfile(initialProfile.maxParticles, initialProfile.particleScale);
haptics.setEnabled(engine.stats.hapticsEnabled);
analytics.startSession();

let lastDisplayedScore = -1;
let lastDisplayedShards = -1;
let scorePopTimeout: number | null = null;
let shardPopTimeout: number | null = null;
let tierBannerTimeout: number | null = null;
let shopToastTimeout: number | null = null;
let analyticsToastTimeout: number | null = null;
let challengeToastTimeout: number | null = null;

let globalToastTimeout: number | null = null;
let progressToastTimeout: number | null = null;
let settingsToastTimeout: number | null = null;

type ActiveModal = 'none' | 'shop' | 'records' | 'challenge' | 'analytics' | 'progress' | 'settings';
let activeModal: ActiveModal = 'none';
let activeShopTab: 'orbs' | 'trails' | 'style' | 'music' = 'orbs';
let activeProgressTab: 'missions' | 'atlas' | 'rewards' | 'badges' | 'cloud' = 'missions';
let runAtlasBaselinePerfects = engine.stats.totalPerfects;
let runAtlasNewlyCompletedNames: string[] = [];
const runCelebratedConstellations = new Set<string>();
let runCelebratedBest = false;
let atlasCelebrationTimeout: number | null = null;
let activeRecordsScope: 'local' | 'global' = 'local';
let activeRecordsTab: 'endless' | 'revived' | 'daily' = 'endless';
let activeGlobalBoard: 'classic' | 'revived' | 'daily' = 'classic';
let selectedDailyRecordDate = engine.stats.dailyDate;
let globalBoardLoading = false;
let globalBoardResult: GlobalLeaderboardResult | null = null;
let globalFetchSeq = 0;
let syncConflictOpen = false;
let welcomeOpen = false;
let welcomeBusy = false;

let previewOrbId: OrbSkinId = getEffectiveOrbId(engine.stats);
let previewTrailId: TrailStyleId = getEffectiveTrailId(engine.stats);
let previewTrailColorId: TrailColorId = engine.stats.selectedTrailColor;

let simAdOpen = false;
let simAdSessionId: string | null = null;


let runStartedFromRetry = false;
let trackedCurrentRun = false;
let trackedRunEndThisRun = false;
/** Second Chance popup state: shown immediately before regular results on eligible Endless crashes */
let secondChanceDismissedForCrash = false;
let secondChanceActionLocked = false;
let secondChanceGuardUntil = 0;
/** Brief guard when returning from modals/pause/gameover to title so rapid double-taps cannot fall through onto PLAY */
let titlePlayGuardUntil = 0;

function isSecondChanceActive(): boolean {
  return (
    engine.phase === 'gameover' &&
    engine.canReviveCurrentRun() &&
    !secondChanceDismissedForCrash
  );
}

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

let challengeInviteOpen = false;
let activeInviteChallenge: ChallengeData | null = null;
let pendingChallengeInvite: ChallengeData | null = null;
let challengeInvitePausedActiveRun = false;
let highlightCardOpen = false;
let activeHighlightPayload: { dataUrl: string; card: HighlightCardData; mode: GameSnapshot['mode'] } | null =
  null;
let highlightToastTimeout: number | null = null;
let snapReplayOpen = false;

function isAnyModalOpen(): boolean {
  return (
    activeModal !== 'none' ||
    simAdOpen ||
    syncConflictOpen ||
    welcomeOpen ||
    challengeInviteOpen ||
    highlightCardOpen ||
    snapReplayOpen
  );
}

const cloudManager = new CloudBackupManager({
  auth: cloudAdapter,
  store: cloudAdapter,
  missingKeys: cloudAdapter.getConfigStatus().missingKeys,
  callbacks: {
    getLocalStats: () => engine.stats,
    replaceLocalStats: (next) => {
      engine.replaceStatsFromSnapshot(next);
      sound.setMuted(engine.stats.muted);
      sound.setMusicMuted(engine.stats.musicMuted);
      sound.setTheme(engine.stats.selectedAudioTheme);
      sound.setPbCuesEnabled(engine.stats.pbCuesAudioHaptics);
      haptics.setEnabled(engine.stats.hapticsEnabled);
      syncAudioIcons();
      renderHomeProgressSummary();
      renderActiveOrbSummary();
      if (activeModal === 'progress') renderProgressModal();
      if (activeModal === 'settings') renderSettingsModal();
      if (activeModal === 'records') renderRecordsModal();
      if (activeModal === 'shop') renderShopModal();
    },
    onStateChange: () => {
      renderCloudPanel();
      renderSettingsCloudSection();
      renderHomeProgressSummary();
      renderConflictModal();
    },
  },
});

function formatCompactTimestamp(iso: string | null): string {
  if (!iso) return 'Not saved';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Saved';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function showSettingsToast(message: string, isWarn = false): void {
  settingsToast.textContent = message;
  settingsToast.classList.toggle('warn', isWarn);
  settingsToast.classList.remove('hidden');
  if (settingsToastTimeout !== null) window.clearTimeout(settingsToastTimeout);
  settingsToastTimeout = window.setTimeout(() => settingsToast.classList.add('hidden'), 2400);
}

function openChallengeInvite(challenge: ChallengeData): void {
  // Preserve incoming challenge cleanly across first-launch Welcome without dropping or overlapping it
  if (welcomeOpen) {
    pendingChallengeInvite = challenge;
    return;
  }

  activeInviteChallenge = challenge;
  const activeRunInProgress = engine.phase === 'playing';
  challengeInvitePausedActiveRun = activeRunInProgress;
  if (activeRunInProgress && !engine.paused) {
    engine.pause();
  }

  setActiveModal('none');
  challengeInviteTitle.textContent = `RACE ${challenge.challengerName.toUpperCase()}'S GHOST`;
  challengeInviteScore.textContent = String(challenge.targetScore);
  challengeInviteRound.textContent = `R${getChallengeTargetRound(challenge)}`;
  challengeInviteRings.textContent = String(challenge.targetMaxRing);

  if (activeRunInProgress) {
    challengeInviteActiveNote.textContent = `Your current run (Score ${engine.score}) is paused. Starting this race will end it.`;
    challengeInviteActiveNote.classList.remove('hidden');
    challengeInviteDismissBtn.textContent = 'KEEP CURRENT RUN';
  } else {
    challengeInviteActiveNote.classList.add('hidden');
    challengeInviteDismissBtn.textContent = 'NOT NOW';
  }

  challengeInviteOpen = true;
  challengeInviteOverlay.classList.remove('hidden');
}

function dismissChallengeInvite(): void {
  challengeInviteOpen = false;
  activeInviteChallenge = null;
  challengeInvitePausedActiveRun = false;
  challengeInviteOverlay.classList.add('hidden');
  if (engine.phase === 'title') {
    armTitlePlayGuard(320);
  }
}

function showHighlightToast(message: string, isWarn = false): void {
  highlightToast.textContent = message;
  highlightToast.classList.toggle('warn', isWarn);
  highlightToast.classList.remove('hidden');
  if (highlightToastTimeout !== null) window.clearTimeout(highlightToastTimeout);
  highlightToastTimeout = window.setTimeout(() => highlightToast.classList.add('hidden'), 2600);
}

function closeHighlightCardModal(): void {
  highlightCardOpen = false;
  activeHighlightPayload = null;
  highlightCardOverlay.classList.add('hidden');
  highlightToast.classList.add('hidden');
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return calm();
}

function closeSnapReplayModal(): void {
  snapReplayOpen = false;
  snapReplayPlayer.clear();
  snapReplayOverlay.classList.add('hidden');
}

function openSnapReplayModal(): void {
  const clip = snapReplayRecorder.getBestClip();
  if (!clip) {
    showShareFeedback('No highlight moment available for this run.', 'muted');
    return;
  }
  const reduced = prefersReducedMotion();
  snapReplayPlayer.load(clip, reduced);
  replayMomentLabel.textContent = clip.label;
  replayStatusPill.textContent = reduced ? 'REDUCED MOTION' : 'PLAYING';
  replayStatusPill.classList.remove('slowmo');
  replayProgressFill.style.width = '0%';
  snapReplayOpen = true;
  snapReplayOverlay.classList.remove('hidden');

  if (snapReplayCtx) {
    const firstState = snapReplayPlayer.step(0);
    if (firstState) {
      renderSnapReplayFrame(
        snapReplayCtx,
        snapReplayCanvas.width,
        snapReplayCanvas.height,
        firstState
      );
    }
  }
}

function openHighlightCardModal(): void {
  const snap = engine.getSnapshot();
  const canAttachChallenge = !engine.exploring &&
    snap.score > 0 && !snap.runAssisted && snap.revivesUsed === 0;
  const safeName = sanitizeChallengerName(engine.stats.guestNickname);
  const token = canAttachChallenge
    ? encodeChallengeToken({
        seed: snap.runSeed,
        challengerName: safeName,
        score: snap.score,
        timeline: engine.runGhostTimeline,
      })
    : null;
  const card = buildHighlightCardData({
    snap,
    rawNickname: engine.stats.guestNickname,
    challengeToken: token,
  });
  if(engine.exploring){
    card.modeBadge='EXPEDITION';
    card.challengeHeadline=route[engine.flightStop][0];
    card.shareText='Orbit Snap Expedition · '+card.challengeHeadline+' · '+snap.score+' points';
  }
  const dataUrl = renderHighlightCardPng(card);
  if (!dataUrl) {
    showShareFeedback('Could not generate highlight card on this device.', 'warn');
    return;
  }
  activeHighlightPayload = { dataUrl, card, mode: snap.mode };
  highlightCardImg.src = dataUrl;
  highlightToast.classList.add('hidden');
  highlightCopyBtn.textContent = card.hasChallengeLink ? 'COPY LINK' : 'COPY TEXT';
  highlightCardOpen = true;
  highlightCardOverlay.classList.remove('hidden');
}

function setWelcomeVisible(show: boolean): void {
  welcomeOpen = show;
  welcomeOverlay.classList.toggle('hidden', !show);
  if (!show) {
    if (engine.phase === 'title') {
      armTitlePlayGuard(350);
    }
    if (pendingChallengeInvite) {
      const queued = pendingChallengeInvite;
      pendingChallengeInvite = null;
      openChallengeInvite(queued);
    }
  }
}

function setWelcomeStatus(message: string | null, isError = false): void {
  if (!message) {
    welcomeStatusMsg.classList.add('hidden');
    welcomeStatusMsg.textContent = '';
    welcomeStatusMsg.classList.remove('error');
    return;
  }
  welcomeStatusMsg.textContent = message;
  welcomeStatusMsg.classList.toggle('error', isError);
  welcomeStatusMsg.classList.remove('hidden');
}

function renderSettingsCloudSection(): void {
  const state = cloudManager.getState();
  settingsCloudBadge.classList.remove('local-only', 'signed-in', 'signed-out');
  if (!state.configured) {
    settingsCloudBadge.textContent = 'LOCAL SAVE';
    settingsCloudBadge.classList.add('local-only');
    settingsCloudMsg.textContent =
      'Your progress is saved safely on this device. Google backup is available in supported mobile builds.';
    settingsSigninBtn.classList.add('hidden');
    settingsBackupBtn.classList.add('hidden');
    settingsRestoreBtn.classList.add('hidden');
    settingsSignoutBtn.classList.add('hidden');
    return;
  }

  if (state.mode === 'signed_in' || state.mode === 'syncing') {
    const busy = state.mode === 'syncing';
    settingsCloudBadge.textContent = busy ? 'SYNCING...' : 'SIGNED IN';
    settingsCloudBadge.classList.add(busy ? 'signed-out' : 'signed-in');
    const accountLabel = state.user?.displayName || 'Google Account';
    settingsCloudMsg.textContent = state.lastSyncedAt
      ? `Signed in as ${accountLabel}. Last backup check: ${formatCompactTimestamp(state.lastSyncedAt)}.`
      : `Signed in as ${accountLabel}. Use Backup or Restore below anytime.`;
    settingsSigninBtn.classList.add('hidden');
    settingsBackupBtn.classList.remove('hidden');
    settingsRestoreBtn.classList.remove('hidden');
    settingsSignoutBtn.classList.remove('hidden');
    settingsBackupBtn.disabled = busy;
    settingsRestoreBtn.disabled = busy;
    settingsSignoutBtn.disabled = busy;
    settingsBackupBtn.textContent = busy ? 'WORKING...' : 'BACKUP SAVE';
    settingsRestoreBtn.textContent = busy ? 'CHECKING...' : 'RESTORE BACKUP';
  } else {
    settingsCloudBadge.textContent = 'GUEST';
    settingsCloudBadge.classList.add('signed-out');
    settingsCloudMsg.textContent =
      'Google saves progress and shares nickname, optional country and best scores by default. Turn off in Global Top 10.';
    settingsSigninBtn.classList.remove('hidden');
    settingsSigninBtn.disabled = false;
    settingsSigninBtn.textContent = 'CONTINUE WITH GOOGLE';
    settingsBackupBtn.classList.add('hidden');
    settingsRestoreBtn.classList.add('hidden');
    settingsSignoutBtn.classList.add('hidden');
  }
}

function renderSettingsModal(): void {
  const sfxOn = !sound.isMuted();
  settingsSoundBtn.textContent = sfxOn ? 'ON' : 'OFF';
  settingsSoundBtn.classList.toggle('equipped', sfxOn);
  settingsSoundBtn.setAttribute('aria-pressed', String(sfxOn));

  const musicOn = !sound.isMusicMuted();
  settingsMusicBtn.textContent = musicOn ? 'ON' : 'OFF';
  settingsMusicBtn.classList.toggle('equipped', musicOn);
  settingsMusicBtn.setAttribute('aria-pressed', String(musicOn));

  const hapticsSupported = haptics.isSupported();
  settingsHapticsRow.classList.toggle('hidden', !hapticsSupported);
  if (hapticsSupported) {
    const hapticsOn = engine.stats.hapticsEnabled;
    settingsHapticsBtn.textContent = hapticsOn ? 'ON' : 'OFF';
    settingsHapticsBtn.classList.toggle('equipped', hapticsOn);
    settingsHapticsBtn.setAttribute('aria-pressed', String(hapticsOn));
  }

  const pbOn = engine.stats.pbCuesAudioHaptics;
  settingsPbBtn.textContent = pbOn ? 'ON' : 'OFF';
  settingsPbBtn.classList.toggle('equipped', pbOn);
  settingsPbBtn.setAttribute('aria-pressed', String(pbOn));

  settingsNicknameInput.value = engine.stats.guestNickname;
  settingsCountrySelect.value = engine.stats.countryCode;
  settingsVersionLabel.textContent = 'Orbit Snap • 2.3.4 · Build 39';
if (nativeAdsBeta) {
  shopAdDisclaimer.innerHTML =
    'Rewarded ads are optional. Complete the ad to earn the reward.';
}
  renderSettingsCloudSection();
}

function renderCloudPanel(): void {
  const state = cloudManager.getState();
  cloudStatusBadge.classList.remove('local-only', 'signed-in', 'signed-out');
  if (!state.configured) {
    cloudStatusBadge.textContent = 'LOCAL SAVE';
    cloudStatusBadge.classList.add('local-only');
  } else if (state.mode === 'syncing') {
    cloudStatusBadge.textContent = 'SYNCING...';
    cloudStatusBadge.classList.add('signed-out');
  } else if (state.mode === 'signed_in') {
    cloudStatusBadge.textContent = 'SIGNED IN';
    cloudStatusBadge.classList.add('signed-in');
  } else {
    cloudStatusBadge.textContent = 'GUEST';
    cloudStatusBadge.classList.add('signed-out');
  }

  if (!state.configured) {
    cloudStatusMsg.textContent = 'Your progress is saved safely on this device.';
    cloudSigninBtn.classList.remove('hidden');
    cloudSigninBtn.disabled = true;
    cloudSigninBtn.textContent = 'GOOGLE SIGN-IN UNAVAILABLE';
    cloudSyncBtn.classList.add('hidden');
    cloudRestoreBtn.classList.add('hidden');
    cloudSignoutBtn.classList.add('hidden');
    cloudConfigNote.textContent =
      'Offline guest saves stay on this device. Cloud backup is available on supported mobile builds.';
  } else if (state.mode === 'signed_in' || state.mode === 'syncing') {
    const busy = state.mode === 'syncing';
    cloudStatusMsg.textContent = state.lastSyncedAt
      ? `${state.lastMessage} Last sync: ${formatCompactTimestamp(state.lastSyncedAt)}.`
      : state.lastMessage;
    cloudSigninBtn.classList.add('hidden');
    cloudSyncBtn.classList.remove('hidden');
    cloudRestoreBtn.classList.remove('hidden');
    cloudSignoutBtn.classList.remove('hidden');
    cloudSyncBtn.disabled = busy;
    cloudRestoreBtn.disabled = busy;
    cloudSignoutBtn.disabled = busy;
    cloudSyncBtn.textContent = busy ? 'SYNCING...' : 'BACKUP SAVE';
    cloudRestoreBtn.textContent = busy ? 'CHECKING...' : 'RESTORE BACKUP';
    cloudConfigNote.textContent = `Signed in as ${state.user?.displayName ?? 'Google Account'} • Private cloud backup ready.`;
  } else {
    cloudStatusMsg.textContent =
      'Playing locally as a guest. Sign in with Google anytime to back up or restore your progress.';
    cloudSigninBtn.classList.remove('hidden');
    cloudSigninBtn.disabled = false;
    cloudSigninBtn.textContent = 'CONTINUE WITH GOOGLE';
    cloudSyncBtn.classList.add('hidden');
    cloudRestoreBtn.classList.add('hidden');
    cloudSignoutBtn.classList.add('hidden');
    cloudConfigNote.textContent =
      'Optional backup & restore only — playing offline never requires an account.';
  }

  const optInLabel = ranked.opted()
    ? 'Opted in for public rankings'
    : 'New submissions off';
  cloudLeaderboardNote.textContent = globalLeaderboard.isConfigured()
    ? `Global Top 10 shows Classic, Revived and UTC Daily scores. Privacy: ${optInLabel}.`
    : `Global Top 10 is offline right now; Local Top 3 is always available. Privacy: ${optInLabel}.`;

  // Keep Pilot note free of confusing "guest" text while signed in with Google
  const isSignedIn = state.mode === 'signed_in' || state.mode === 'syncing';
  pilotNicknameNote.textContent = isSignedIn
    ? 'Signed in with Google • Saved on this device & ready for manual backup'
    : 'Instant offline guest • Saved locally • Never sent to analytics';
}

function renderConflictBox(
  el: HTMLDivElement,
  title: string,
  summary: {
    bestScore: number;
    shards: number;
    xp: number;
    totalRuns: number;
    revision: number;
    updatedAt: string | null;
    nickname: string;
  }
): void {
  el.innerHTML = '';
  const heading = document.createElement('div');
  heading.className = 'conflict-box-title';
  heading.textContent = title;
  el.appendChild(heading);

  const rows: [string, string][] = [
    ['Pilot', summary.nickname || 'Guest'],
    ['Classic Best', String(summary.bestScore)],
    ['Shards', `◆ ${summary.shards}`],
    ['XP', String(summary.xp)],
    ['Runs', String(summary.totalRuns)],
    ['Revision', `v${summary.revision}`],
    ['Saved', formatCompactTimestamp(summary.updatedAt)],
  ];
  for (const [k, v] of rows) {
    const line = document.createElement('div');
    line.className = 'conflict-stat-line';
    const ks = document.createElement('span');
    ks.textContent = k;
    const vs = document.createElement('strong');
    vs.textContent = v;
    line.append(ks, vs);
    el.appendChild(line);
  }
}

function renderConflictModal(): void {
  const pending = cloudManager.getState().pendingConflict;
  if (!pending || !pending.report.cloudSummary) {
    syncConflictOpen = false;
    syncConflictOverlay.classList.add('hidden');
    return;
  }
  syncConflictOpen = true;
  conflictReasonText.textContent = pending.report.reason;
  renderConflictBox(conflictLocalBox, 'THIS DEVICE', pending.report.localSummary);
  renderConflictBox(conflictCloudBox, 'CLOUD BACKUP', pending.report.cloudSummary);
  syncConflictOverlay.classList.remove('hidden');
}

function resumeRewardedFrameLoop(): void {
  if (!frameDriver.isAdSuspended()) return;
  perfMonitor.beginAdRecovery();
  frameDriver.resumeAfterAd();
}

function closeSimulatedAdModal(): void {
  simAdOpen = false;
  simAdSessionId = null;
  nativeAdRetry = null;
  // Native beta: abort any in-flight load (no-op once settled) so a late result can never grant,
  // and guarantee the frame loop resumes cleanly with rebased timestamp.
  nativeAdFlow?.cancel();
  resumeRewardedFrameLoop();
  simAdClaimBtn.classList.remove('hidden');
  simAdOverlay.classList.add('hidden');
}

/**
 * Beta 2.0: shows a REAL Google rewarded TEST ad through the native plugin. Never auto-shown (always called
 * from an explicit user tap), never mocked, grants exactly once and only after Google's earned callback and
 * the ad being dismissed. The simulated controller is reused purely as the single-credit state machine.
 */
function openNativeTestAd(params: {
  placement: SimulatedAdPlacement;
  title: string;
  rewardDesc: string;
  onReward: () => void;
  onAbort?: (reason: 'cancelled' | 'failed') => void;
}): void {
  if (!nativeAdFlow) return;
  const session = simAds.start({
    placement: params.placement,
    rewardLabel: params.rewardDesc,
    onReward: params.onReward,
    onSettled: (outcome) => {
      if (outcome === 'cancelled' || outcome === 'failed') {
        params.onAbort?.(outcome);
      }
    },
  });
  if (!session) return;
  const sid = session.sessionId;

  simAdOpen = true;
  simAdSessionId = sid;
  simAdBadge.textContent = 'REWARDED AD';
  simAdTitle.textContent = params.title;
  simAdRewardDesc.textContent = `${params.rewardDesc} Reward is granted only if you watch the full rewarded ad.`;
  simAdProgressFill.style.width = '15%';
  simAdClaimBtn.classList.add('hidden');
  simAdStatus.textContent = 'Loading rewarded ad… (cancel any time, nothing is charged)';
  simAdOverlay.classList.remove('hidden');

  const launch = async (): Promise<void> => {
    simAdClaimBtn.classList.add('hidden');
    simAdProgressFill.style.width = '15%';
    simAdCancelBtn.textContent = 'CANCEL (0 REWARD)';
    simAdStatus.textContent = 'Loading rewarded ad… (cancel any time, nothing is charged)';
    nativeAdRetry = null;
    simAdStatus.textContent = 'Checking ad privacy…';
    const current = () => simAdOpen && simAdSessionId === sid;
    const ready = await adPrivacy?.beforeAd(current);
    if (!current()) return;
    if (!ready) {
      simAdProgressFill.style.width = '0%';
      simAdStatus.textContent = 'Ads are unavailable. You can close this and keep playing. Nothing was charged.';
      simAdCancelBtn.textContent = 'CLOSE';
      simAdClaimBtn.textContent = 'RETRY';
      simAdClaimBtn.disabled = false;
      simAdClaimBtn.classList.remove('hidden');
      nativeAdRetry = launch;
      return;
    }
    simAdStatus.textContent = 'Loading rewarded ad…';
    const started = nativeAdFlow.start({
      placement: params.placement,
      onState: (state) => {
        if (simAdSessionId !== sid) return;
        if (state === 'initializing') {
          simAdStatus.textContent = 'Starting Google Mobile Ads (test mode)…';
          simAdProgressFill.style.width = '30%';
        } else if (state === 'loading') {
          simAdStatus.textContent = 'Requesting rewarded ad…';
          simAdProgressFill.style.width = '50%';
        } else if (state === 'loaded') {
          simAdStatus.textContent = 'Rewarded ad ready…';
          simAdProgressFill.style.width = '80%';
        } else if (state === 'shown') {
          simAdStatus.textContent = 'Rewarded ad playing…';
          simAdProgressFill.style.width = '100%';
          // Suspend unnecessary WebView RAF/rendering & audio under the fullscreen Google AdActivity.
          frameDriver.suspendForAd();
          sound.setPaused(true);
        } else if (state === 'dismissed' || state === 'failed') {
          resumeRewardedFrameLoop();
        }
      },
      onSettled: (result) => {
        if (simAdSessionId !== sid) return;
        resumeRewardedFrameLoop();
        if (!engine.paused) {
          sound.setPaused(false);
        }
        if (result.earned) {
          closeSimulatedAdModal();
          sound.unlock();
          simAds.complete(sid);
          return;
        }
        if (result.outcome === 'failed' || result.outcome === 'timeout') {
          // Stay on the dialog with a FREE retry; nothing was charged or granted.
          if (result.message) console.warn('[Beta2.0 ad]', result.failureKind, result.message);
          simAdProgressFill.style.width = '0%';
          simAdStatus.textContent = `${describeNativeAdFailure(result.failureKind)} Nothing was charged.`;
          simAdClaimBtn.textContent = 'RETRY AD (FREE)';
          simAdClaimBtn.disabled = false;
          simAdClaimBtn.classList.remove('hidden');
          simAdCancelBtn.textContent = 'CLOSE (NO CHARGE)';
          nativeAdRetry = launch;
          return;
        }
        // Dismissed before earning (or cancelled): no reward, no charge.
        closeSimulatedAdModal();
        sound.unlock();
        simAds.cancel(sid);
      },
    });
    if (started === null) {
      // Duplicate/busy start: treat as a no-charge failure on this dialog.
      closeSimulatedAdModal();
      simAds.fail(sid);
    }
  };
  launch();
}

function openSimulatedAd(params: {
  placement: SimulatedAdPlacement;
  title: string;
  rewardDesc: string;
  onReward: () => void;
  onAbort?: (reason: 'cancelled' | 'failed') => void;
}): void {
  if (captureGuest || simAdOpen) return;
  if (nativeAdsBeta) {
    openNativeTestAd(params);
    return;
  }
}

function showGlobalToast(message: string, isWarn = false, isMuted = false): void {
  globalToast.textContent = message;
  globalToast.classList.toggle('warn', isWarn);
  globalToast.classList.toggle('muted', isMuted);
  globalToast.classList.remove('hidden');
  if (globalToastTimeout !== null) window.clearTimeout(globalToastTimeout);
  globalToastTimeout = window.setTimeout(() => globalToast.classList.add('hidden'), 2800);
}

function showShareFeedback(message: string, style: 'ok' | 'muted' | 'warn'): void {
  showGlobalToast(message, style === 'warn', style === 'muted');
}

function syncAudioIcons(): void {
  haptics.setEnabled(engine.stats.hapticsEnabled);
  if (activeModal === 'settings') {
    renderSettingsModal();
  }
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
  if (modal === 'analytics' && !qaToolsEnabled) {
    return;
  }
  if (activeModal === 'challenge' && modal !== 'challenge') {
    challengeLinkInput.blur();
    challengeLinkInput.value = '';
  }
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
  settingsOverlay.classList.toggle('hidden', modal !== 'settings');

  if (modal === 'shop') {
    shopToast.classList.add('hidden');
    previewOrbId = getEffectiveOrbId(engine.stats);
    previewTrailId = getEffectiveTrailId(engine.stats);
    previewTrailColorId = engine.stats.selectedTrailColor;
    renderShopModal();
  } else if (modal === 'records') {
    renderRecordsModal();
  } else if (modal === 'challenge') {
    challengeModalToast.classList.add('hidden');
    challengeHelp.textContent = challengeHelpDefault;
    challengeLinkInput.value = '';
  } else if (modal === 'analytics') {
    analyticsToast.classList.add('hidden');
    renderAnalyticsDashboard();
  } else if (modal === 'progress') {
    progressToast.classList.add('hidden');
    renderProgressModal();
  } else if (modal === 'settings') {
    settingsToast.classList.add('hidden');
    renderSettingsModal();
  }
}

function showAtlasCelebration(title: string, accent: string): void {
  atlasCelebrationBanner.textContent = title;
  atlasCelebrationBanner.style.setProperty('--atlas-accent', accent);
  atlasCelebrationBanner.classList.remove('hidden');
  if (atlasCelebrationTimeout !== null) window.clearTimeout(atlasCelebrationTimeout);
  atlasCelebrationTimeout = window.setTimeout(() => {
    atlasCelebrationBanner.classList.add('hidden');
  }, 3200);
}

function hideAtlasCelebration(): void {
  if (atlasCelebrationTimeout !== null) {
    window.clearTimeout(atlasCelebrationTimeout);
    atlasCelebrationTimeout = null;
  }
  atlasCelebrationBanner.classList.add('hidden');
}

function setProgressTab(tab: 'missions' | 'atlas' | 'rewards' | 'badges' | 'cloud'): void {
  activeProgressTab = tab;
  const scroll = progressPanelAtlas.parentElement;
  if (scroll) scroll.scrollTop = 0;
  progressTabMissions.classList.toggle('active', tab === 'missions');
  progressTabMissions.setAttribute('aria-selected', String(tab === 'missions'));
  progressTabAtlas.classList.toggle('active', tab === 'atlas');
  progressTabAtlas.setAttribute('aria-selected', String(tab === 'atlas'));
  progressTabRewards.classList.toggle('active', tab === 'rewards');
  progressTabRewards.setAttribute('aria-selected', String(tab === 'rewards'));
  progressTabBadges.classList.toggle('active', tab === 'badges');
  progressTabBadges.setAttribute('aria-selected', String(tab === 'badges'));
  progressTabCloud.classList.toggle('active', tab === 'cloud');
  progressTabCloud.setAttribute('aria-selected', String(tab === 'cloud'));

  progressPanelMissions.classList.toggle('hidden', tab !== 'missions');
  progressPanelAtlas.classList.toggle('hidden', tab !== 'atlas');
  progressPanelRewards.classList.toggle('hidden', tab !== 'rewards');
  progressPanelBadges.classList.toggle('hidden', tab !== 'badges');
  progressPanelCloud.classList.toggle('hidden', tab !== 'cloud');
  if (tab === 'cloud') {
    renderCloudPanel();
  }
}

function renderStarAtlasSection(): void {
  paintRoute(mustGet<HTMLElement>('expedition-map'), engine.stats.expeditionJumps, destinationFor(engine.stats.expeditionJumps,engine.replayStop));showFlight();
  const atlas = getStarAtlasProgress(engine.stats.totalPerfects);
  atlasCountPill.textContent = `${atlas.completedCount} / ${atlas.totalCount} LIT`;

  // Earned constellation art showcase on Pilot Profile hero card
  const showcaseStatus =
    atlas.latestCompleted
      ? atlas.items.find((it) => it.def.id === atlas.latestCompleted?.id) ?? atlas.items[0]
      : atlas.nextTarget ?? atlas.items[0];
  pilotAtlasArt.innerHTML = buildConstellationSvg(showcaseStatus, true);
  if (atlas.latestCompleted) {
    pilotAtlasTitle.textContent = `✦ ${atlas.latestCompleted.name.toUpperCase()} • ${atlas.completedCount}/${atlas.totalCount}`;
    pilotAtlasSub.textContent = atlas.allCompleted
      ? `All 8 constellations complete (${atlas.totalPerfects} lifetime Perfects)`
      : `Next: ${atlas.nextTarget!.def.name} (${atlas.remainingForNext} ${
          atlas.remainingForNext === 1 ? 'Perfect' : 'Perfects'
        } left)`;
  } else {
    pilotAtlasTitle.textContent = `STAR ATLAS • 0/${atlas.totalCount}`;
    pilotAtlasSub.textContent = `Next: ${atlas.nextTarget!.def.name} (${atlas.remainingForNext} ${
      atlas.remainingForNext === 1 ? 'Perfect' : 'Perfects'
    } left)`;
  }

  atlasNextBanner.textContent = atlas.allCompleted
    ? `★ ALL ${atlas.totalCount} CONSTELLATIONS COMPLETE • ${atlas.totalPerfects} LIFETIME PERFECTS`
    : `NEXT TARGET: ${atlas.nextTarget!.def.name.toUpperCase()} • ${atlas.remainingForNext} ${
        atlas.remainingForNext === 1 ? 'PERFECT' : 'PERFECTS'
      } LEFT (${atlas.totalPerfects}/${atlas.nextTarget!.def.targetTotal})`;

  progressAtlasGrid.innerHTML = '';
  for (const item of atlas.items) {
    const card = document.createElement('div');
    card.className = `atlas-card${item.completed ? ' completed' : item.active ? ' active' : ' locked'}`;
    card.style.setProperty('--atlas-accent', item.def.accent);

    const artBox = document.createElement('div');
    artBox.className = 'atlas-art-box';
    artBox.innerHTML = buildConstellationSvg(item, false);

    const head = document.createElement('div');
    head.className = 'atlas-card-head';
    const nameEl = document.createElement('span');
    nameEl.className = 'atlas-card-name';
    nameEl.textContent = item.def.name.toUpperCase();
    const statusEl = document.createElement('span');
    statusEl.className = 'atlas-card-status';
    statusEl.textContent = item.completed
      ? '✓ LIT'
      : `${Math.min(atlas.totalPerfects, item.def.targetTotal)}/${item.def.targetTotal}`;
    head.append(nameEl, statusEl);

    const sub = document.createElement('span');
    sub.className = 'atlas-card-sub';
    sub.textContent = item.completed
      ? item.def.subtitle
      : `${item.remainingToComplete} ${item.remainingToComplete === 1 ? 'Perfect' : 'Perfects'} left`;

    card.append(artBox, head, sub);
    progressAtlasGrid.appendChild(card);
  }
}

function applyProfileFrameVisual(): void {
  const frameClasses = ['frame-plasma', 'frame-solar', 'frame-prism'];
  const frameDef = getProfileFrameDef(engine.stats.selectedProfileFrame);
  for (const cls of frameClasses) {
    progressOpenBtn.classList.remove(cls);
    progressHeroBox.classList.remove(cls);
  }
  if (frameDef.cssClass) {
    progressOpenBtn.classList.add(frameDef.cssClass);
    progressHeroBox.classList.add(frameDef.cssClass);
  }
}

function renderHomeProgressSummary(): void {
  const lvl = getLevelProgress(engine.stats.xp);
  const journey = voyage(engine.stats.expeditionJumps);
  const doneMissions = engine.stats.dailyMissions.missions.filter((m) => m.claimed).length;
  const totalMissions = engine.stats.dailyMissions.missions.length;
  const cloudState = cloudManager.getState();
  const signedIn = cloudState.mode === 'signed_in' || cloudState.mode === 'syncing';

  homeLevelBadge.textContent = `LVL ${lvl.level}`;
  const fallbackName = signedIn && cloudState.user?.displayName ? cloudState.user.displayName : lvl.pilotTitle;
  const baseLabel = engine.stats.guestNickname
    ? engine.stats.guestNickname.toUpperCase()
    : fallbackName.toUpperCase();
  homePilotLabel.textContent = engine.stats.countryCode
    ? `${baseLabel} • ${engine.stats.countryCode}`
    : baseLabel;

  homeAccountState.textContent = signedIn ? (cloudState.lastSyncedAt ? 'SYNCED' : 'GOOGLE') : 'GUEST';
  homeAccountState.classList.toggle('signed-in', signedIn);

  homeNextUnlock.textContent = engine.exploring
    ? (engine.replayStop===null?journey.current[0]+' · '+journey.hint:'Replay · '+route[engine.replayStop][0])+' ›'
    : 'Atlas · '+journey.hint+' ›';
  homeNextUnlock.title = `${doneMissions}/${totalMissions} missions claimed`;
  homeXpFill.style.width = `${Math.round(lvl.ratio * 100)}%`;
  applyProfileFrameVisual();
}

function renderProgressModal(): void {
  const lvl = getLevelProgress(engine.stats.xp);
  progressLevelPill.textContent = `LVL ${lvl.level}`;
  const countrySuffix = engine.stats.countryCode ? ` • ${engine.stats.countryCode}` : '';
  progressTitleText.textContent = engine.stats.guestNickname
    ? `${engine.stats.guestNickname.toUpperCase()}${countrySuffix} • ${lvl.pilotTitle}`
    : `${lvl.pilotTitle}${countrySuffix}`;
  progressXpNumbers.textContent = `${lvl.xpIntoLevel} / ${lvl.xpForNext} XP`;
  progressXpFill.style.width = `${Math.round(lvl.ratio * 100)}%`;
  guestNicknameInput.value = engine.stats.guestNickname;
  guestCountrySelect.value = engine.stats.countryCode;
  pilotProfileIdEl.textContent = '';
  setProgressTab(activeProgressTab);
  renderCloudPanel();
  renderStarAtlasSection();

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

function setShopTab(tab: 'orbs' | 'trails' | 'style' | 'music'): void {
  activeShopTab = tab;
  shopTabOrbs.classList.toggle('active', tab === 'orbs');
  shopTabOrbs.setAttribute('aria-selected', String(tab === 'orbs'));
  shopTabTrails.classList.toggle('active', tab === 'trails');
  shopTabTrails.setAttribute('aria-selected', String(tab === 'trails'));
  shopTabStyle.classList.toggle('active', tab === 'style');
  shopTabStyle.setAttribute('aria-selected', String(tab === 'style'));
  shopTabMusic.classList.toggle('active', tab === 'music');
  shopTabMusic.setAttribute('aria-selected', String(tab === 'music'));

  shopPanelOrbs.classList.toggle('hidden', tab !== 'orbs');
  shopPanelTrails.classList.toggle('hidden', tab !== 'trails');
  shopPanelStyle.classList.toggle('hidden', tab !== 'style');
  shopPanelMusic.classList.toggle('hidden', tab !== 'music');
}

function updateShopPreviewHeader(): void {
  const orb = getAnyOrbDef(previewOrbId);
  const trail = getAnyTrailDef(previewTrailId);
  const tint = getTrailColorDef(previewTrailColorId);
  const tintSuffix = tint.id !== 'default' ? ` • ${tint.name}` : '';
  shopPreviewLabel.textContent = `PREVIEW: ${orb.name} • ${trail.name}${tintSuffix}`;

  const orbTrial = engine.stats.activeOrbTrial;
  const trailTrial = engine.stats.activeTrailTrial;
  if (orbTrial && orbTrial.runsRemaining > 0) {
    const label = orbTrial.source === 'shard_rental' ? 'RENTAL' : 'TRIAL';
    shopTrialChip.textContent = `${label}: ${orbTrial.runsRemaining} RUN${orbTrial.runsRemaining === 1 ? '' : 'S'}`;
    shopTrialChip.classList.remove('hidden');
  } else if (trailTrial && trailTrial.runsRemaining > 0) {
    shopTrialChip.textContent = `TRAIL TRIAL: ${trailTrial.runsRemaining}`;
    shopTrialChip.classList.remove('hidden');
  } else {
    shopTrialChip.classList.add('hidden');
  }
}

function renderActiveOrbSummary(): void {
  const effectiveOrbId = getEffectiveOrbId(engine.stats);
  const skin = getAnyOrbDef(effectiveOrbId);
  const orbTrial = engine.stats.activeOrbTrial;
  const trialTag =
    orbTrial && orbTrial.itemId === effectiveOrbId && orbTrial.runsRemaining > 0
      ? ` • ${orbTrial.source === 'shard_rental' ? 'RENTAL' : 'TRIAL'} (${orbTrial.runsRemaining})`
      : '';
  activeOrbDot.style.background =
    skin.id === 'prism' || skin.id === 'celestial_king'
      ? 'linear-gradient(135deg, #38f2ff, #ff3ef2, #ffe156)'
      : skin.coreColor;
  activeOrbDot.style.boxShadow = `0 0 10px ${skin.coreColor}`;
  activeOrbName.textContent = `${skin.name} • ${skin.perkTitle}${trialTag}`;
  activeOrbDesc.textContent =
    engine.mode === 'challenge'
      ? 'Fair Play: neutral physics in Challenge'
      : engine.mode === 'daily'
        ? 'Fair Play: neutral physics in Daily'
        : formatAdCopyForBeta(skin.perkDesc, nativeAdsBeta);
}

function renderShopModal(): void {
  shopShardsEl.textContent = String(engine.stats.shards);
  setShopTab(activeShopTab);
  updateShopPreviewHeader();

  // Optional once-per-day bonus shards (Simulated Ad, 8 ◆)
  const canDailyBonus = engine.canClaimDailyAdBonus();
  shopDailyBonusBtn.disabled = !canDailyBonus;
  shopDailyBonusBtn.textContent = canDailyBonus
    ? `+${DAILY_AD_BONUS_SHARDS} ◆ ${AD_TAG} (1/1)`
    : 'CLAIMED (0/1)';
  shopDailyBonusBtn.classList.toggle('equipped', !canDailyBonus);
  shopDailyBonusSub.textContent = canDailyBonus
    ? `+${DAILY_AD_BONUS_SHARDS} ◆ once/day via optional rewarded ad (1/1 left)`
    : 'Daily bonus claimed — resets tomorrow (0/1 left)';

  const effectiveOrbId = getEffectiveOrbId(engine.stats);
  const effectiveTrailId = getEffectiveTrailId(engine.stats);

  // 1. All 13 Orbs (4 existing milestone perk orbs + 9 new shard/ad/Classic milestone orbs)
  shopOrbsList.innerHTML = '';
  for (const skin of ALL_ORBS) {
    if (captureGuest && skin.unlockKind === 'ads') continue;
    const unlocked = isOrbPermanentlyUnlocked(skin.id, engine.stats);
    const equipped = effectiveOrbId === skin.id;
    const activeTrial =
      engine.stats.activeOrbTrial &&
      engine.stats.activeOrbTrial.itemId === skin.id &&
      engine.stats.activeOrbTrial.runsRemaining > 0
        ? engine.stats.activeOrbTrial
        : null;

    const card = document.createElement('div');
    card.className = `orb-card${equipped ? ' equipped' : ''}${unlocked || activeTrial ? '' : ' locked'}${previewOrbId === skin.id ? ' previewing' : ''}`;
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      previewOrbId = skin.id;
      updateShopPreviewHeader();
      renderShopModal();
    });

    const top = document.createElement('div');
    top.className = 'orb-card-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'orb-card-title';

    const dot = document.createElement('span');
    dot.className = 'skin-dot';
    dot.style.background =
      skin.id === 'prism' || skin.id === 'celestial_king'
        ? 'linear-gradient(135deg, #38f2ff, #ff3ef2, #ffe156)'
        : skin.coreColor;
    dot.style.boxShadow = `0 0 10px ${skin.coreColor}`;

    const nameEl = document.createElement('span');
    nameEl.className = 'orb-card-name';
    nameEl.textContent = skin.name;

    const tagEl = document.createElement('span');
    tagEl.className = 'orb-card-tag';
    tagEl.textContent = activeTrial
      ? `${activeTrial.source === 'shard_rental' ? 'RENTAL' : 'TRIAL'} ${activeTrial.runsRemaining}R`
      : skin.perkTitle;

    titleWrap.append(dot, nameEl, tagEl);

    const actions = document.createElement('div');
    actions.className = 'shop-action-row';

    if (unlocked) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `shop-action-btn${equipped ? ' equipped' : ''}`;
      btn.textContent = equipped ? 'EQUIPPED' : 'EQUIP';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sound.unlock();
        previewOrbId = skin.id;
        const res = engine.buyOrEquipOrb(skin.id);
        if (res.ok) {
          showShopToast(`Equipped ${skin.name}`);
          renderShopModal();
          renderActiveOrbSummary();
        }
      });
      actions.appendChild(btn);
    } else {
      if (skin.unlockKind === 'shards' && skin.shardCost) {
        const canAfford = engine.stats.shards >= skin.shardCost;
        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = `shop-action-btn buy${canAfford ? '' : ' unaffordable'}`;
        buyBtn.textContent = `◆ ${skin.shardCost}`;
        buyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          sound.unlock();
          previewOrbId = skin.id;
          const res = engine.buyOrEquipOrb(skin.id);
          if (res.ok) {
            if (res.bought) {
              sound.playShopUnlock();
              analytics.trackShardsSpent(skin.shardCost!, 'orb', skin.id, engine.stats.shards);
            }
            showShopToast(`Unlocked & equipped ${skin.name}!`);
            renderShopModal();
            renderActiveOrbSummary();
          } else {
            showShopToast(res.reason ?? 'Not enough shards', true);
          }
        });
        actions.appendChild(buyBtn);
      } else if (skin.unlockKind === 'ads' && skin.adCost) {
        const progress = engine.stats.adUnlockProgress[skin.id] ?? 0;
        const adBtn = document.createElement('button');
        adBtn.type = 'button';
        adBtn.className = `shop-action-btn ad-btn${activeTrial ? ' trial-active' : ''}`;
        adBtn.textContent =
          progress === 0
            ? 'TRY 3R (1 AD)'
            : `AD (${progress}/${skin.adCost})`;
        adBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          sound.unlock();
          previewOrbId = skin.id;
          openSimulatedAd({
            placement: 'orb_trial_unlock',
            title: `${AD_TAG} • ${skin.name}`,
            rewardDesc: `Grants 3-run trial + counts toward permanent unlock (${progress + 1}/${skin.adCost}).`,
            onReward: () => {
              const res = engine.creditSimulatedAdForOrb(skin.id);
              if (res.ok) {
                sound.playShopUnlock();
                showShopToast(
                  res.permanentlyUnlocked
                    ? `Permanently unlocked ${skin.name}!`
                    : `${skin.name} 3-run trial active (${res.progress}/${res.required} ads)!`
                );
                renderShopModal();
                renderActiveOrbSummary();
              }
            },
            onAbort: (reason) => {
              showShopToast(
                reason === 'failed'
                  ? `${AD_NOUN} failed — 0 progress credited`
                  : `${AD_NOUN} cancelled — 0 progress credited`,
                true
              );
            },
          });
        });
        actions.appendChild(adBtn);
      } else {
        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'shop-action-btn unaffordable';
        lockBtn.textContent = 'LOCKED';
        lockBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          previewOrbId = skin.id;
          updateShopPreviewHeader();
          showShopToast(`Unlock: ${formatAdCopyForBeta(skin.unlockHint, nativeAdsBeta)} (${skin.getProgressText(engine.stats)})`, true);
        });
        actions.appendChild(lockBtn);
      }

      // 10-shard 3-run rental for locked orbs (strictly ONCE per orb per profile)
      const rentalUsed = engine.hasRentedOrb(skin.id);
      const canRent = !rentalUsed && engine.stats.shards >= ORB_RENTAL_COST;
      const rentBtn = document.createElement('button');
      rentBtn.type = 'button';
      rentBtn.disabled = rentalUsed;
      rentBtn.className = `shop-action-btn rent-btn${canRent ? '' : ' unaffordable'}`;
      rentBtn.textContent = rentalUsed ? 'RENT USED (0/1)' : `RENT ◆ ${ORB_RENTAL_COST} (1/1)`;
      rentBtn.title = rentalUsed
        ? `${skin.name} 10 ◆ rental already used on this profile (0/1 left)`
        : `Rent ${skin.name} for 3 runs (${ORB_RENTAL_COST} shards, 1/1 per profile)`;
      rentBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sound.unlock();
        previewOrbId = skin.id;
        const res = engine.rentOrbForShards(skin.id);
        if (res.ok) {
          sound.playShopUnlock();
          analytics.trackShardsSpent(ORB_RENTAL_COST, 'orb_rental', skin.id, engine.stats.shards);
          showShopToast(`Rented ${skin.name} for 3 runs (0/1 rentals left for ${skin.name})!`);
          renderShopModal();
          renderActiveOrbSummary();
        } else {
          showShopToast(res.reason ?? 'Cannot rent orb', true);
        }
      });
      actions.appendChild(rentBtn);
    }

    top.append(titleWrap, actions);

    const descSub = document.createElement('div');
    descSub.className = 'orb-card-sub';
    descSub.textContent = formatAdCopyForBeta(skin.abilityBullets.join(' • '), nativeAdsBeta);

    const unlockRow = document.createElement('div');
    unlockRow.className = 'orb-unlock-row';
    const reqSpan = document.createElement('span');
    const formattedHint = formatAdCopyForBeta(skin.unlockHint, nativeAdsBeta);
    reqSpan.textContent = unlocked ? `✓ ${formattedHint}` : `🔒 ${formattedHint}`;
    const progSpan = document.createElement('span');
    progSpan.textContent = skin.getProgressText(engine.stats);
    unlockRow.append(reqSpan, progSpan);

    card.append(top, descSub, unlockRow);
    shopOrbsList.appendChild(card);
  }

  // 2. All 15 Cosmetic Orb Trails
  shopTrailsList.innerHTML = '';
  for (const trail of ALL_TRAILS) {
    if (captureGuest && trail.unlockKind === 'ads') continue;
    const owned = isTrailPermanentlyUnlocked(trail.id, engine.stats);
    const equipped = effectiveTrailId === trail.id;
    const activeTrial =
      engine.stats.activeTrailTrial &&
      engine.stats.activeTrailTrial.itemId === trail.id &&
      engine.stats.activeTrailTrial.runsRemaining > 0
        ? engine.stats.activeTrailTrial
        : null;

    const row = document.createElement('div');
    row.className = `shop-item${equipped ? ' equipped' : ''}${previewTrailId === trail.id ? ' previewing' : ''}`;
    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      previewTrailId = trail.id;
      updateShopPreviewHeader();
      renderShopModal();
    });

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
    nameEl.textContent = `${trail.name}${trail.seasonalTag ? ` • ${trail.seasonalTag}` : ''}`;
    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    const formattedTrailDesc = formatAdCopyForBeta(trail.desc, nativeAdsBeta);
    descEl.textContent = activeTrial
      ? `${formattedTrailDesc} • Trial: ${activeTrial.runsRemaining} run${activeTrial.runsRemaining === 1 ? '' : 's'} left`
      : formattedTrailDesc;
    text.append(nameEl, descEl);
    info.append(swatch, text);

    const btn = document.createElement('button');
    btn.type = 'button';

    if (owned) {
      btn.className = `shop-action-btn${equipped ? ' equipped' : ''}`;
      btn.textContent = equipped ? 'EQUIPPED' : 'EQUIP';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sound.unlock();
        previewTrailId = trail.id;
        const res = engine.buyOrEquipTrail(trail.id);
        if (res.ok) {
          showShopToast(`Equipped ${trail.name}`);
          renderShopModal();
        }
      });
    } else if (trail.unlockKind === 'ads' && trail.adCost) {
      const progress = engine.stats.adUnlockProgress[trail.id] ?? 0;
      btn.className = `shop-action-btn ad-btn${activeTrial ? ' trial-active' : ''}`;
      btn.textContent =
        progress === 0
          ? 'TRY 3R (1 AD)'
          : `AD (${progress}/${trail.adCost})`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sound.unlock();
        previewTrailId = trail.id;
        openSimulatedAd({
          placement: 'trail_trial_unlock',
          title: `${AD_TAG} • ${trail.name}`,
          rewardDesc: `Grants 3-run trail trial + counts toward permanent unlock (${progress + 1}/${trail.adCost}).`,
          onReward: () => {
            const res = engine.creditSimulatedAdForTrail(trail.id);
            if (res.ok) {
              sound.playShopUnlock();
              showShopToast(
                res.permanentlyUnlocked
                  ? `Permanently unlocked ${trail.name}!`
                  : `${trail.name} 3-run trial active (${res.progress}/${res.required} ads)!`
              );
              renderShopModal();
            }
          },
          onAbort: (reason) => {
            showShopToast(
              reason === 'failed'
                ? `${AD_NOUN} failed — 0 progress credited`
                : `${AD_NOUN} cancelled — 0 progress credited`,
              true
            );
          },
        });
      });
    } else if (trail.unlockKind === 'milestone') {
      btn.className = 'shop-action-btn unaffordable';
      btn.textContent = getTrailProgressText(trail.id, engine.stats);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        previewTrailId = trail.id;
        updateShopPreviewHeader();
        showShopToast(trail.id==='lunar'?'Land 10 jumps to unlock Lunar Trail':`Reach Round ${trail.roundMilestone ?? 10} to unlock ${trail.name}`, true);
      });
    } else {
      const canAfford = engine.stats.shards >= trail.cost;
      btn.className = `shop-action-btn buy${canAfford ? '' : ' unaffordable'}`;
      btn.textContent = `◆ ${trail.cost}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sound.unlock();
        previewTrailId = trail.id;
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
    }

    row.append(info, btn);
    shopTrailsList.appendChild(row);
  }

  // 3. STYLE Tab: Legendary Set (250 ◆), Trail Colors (20 ◆), Animated Profile Frames (50 ◆)
  shopLegendaryBox.innerHTML = '';
  {
    const owned = engine.stats.legendarySetOwned;
    const canAfford = engine.stats.shards >= LEGENDARY_SET.cost;
    const card = document.createElement('div');
    card.className = 'legendary-card';
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      previewOrbId = LEGENDARY_SET.orbId;
      previewTrailId = LEGENDARY_SET.trailId;
      previewTrailColorId = LEGENDARY_SET.trailColorId;
      updateShopPreviewHeader();
    });

    const top = document.createElement('div');
    top.className = 'legendary-top';
    const title = document.createElement('span');
    title.className = 'legendary-title';
    title.textContent = `👑 ${LEGENDARY_SET.name}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${owned ? ' equipped' : ` buy${canAfford ? '' : ' unaffordable'}`}`;
    btn.textContent = owned ? 'EQUIP SET' : `◆ ${LEGENDARY_SET.cost}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      previewOrbId = LEGENDARY_SET.orbId;
      previewTrailId = LEGENDARY_SET.trailId;
      previewTrailColorId = LEGENDARY_SET.trailColorId;
      const res = engine.buyLegendarySet();
      if (res.ok) {
        if (res.bought) {
          sound.playShopUnlock();
          analytics.trackShardsSpent(LEGENDARY_SET.cost, 'bundle', LEGENDARY_SET.id, engine.stats.shards);
          showShopToast(`Unlocked & equipped ${LEGENDARY_SET.name}!`);
        } else {
          showShopToast(`Equipped ${LEGENDARY_SET.name}`);
        }
        renderShopModal();
        renderActiveOrbSummary();
        applyProfileFrameVisual();
      } else {
        showShopToast(res.reason ?? 'Not enough shards', true);
      }
    });
    top.append(title, btn);

    const desc = document.createElement('p');
    desc.className = 'legendary-desc';
    desc.textContent = LEGENDARY_SET.desc;
    card.append(top, desc);
    shopLegendaryBox.appendChild(card);
  }

  shopColorsList.innerHTML = '';
  for (const col of TRAIL_COLORS) {
    const owned = engine.stats.ownedTrailColors.includes(col.id);
    const equipped = engine.stats.selectedTrailColor === col.id;
    const canAfford = engine.stats.shards >= col.cost;

    const row = document.createElement('div');
    row.className = `shop-item${equipped ? ' equipped' : ''}${previewTrailColorId === col.id ? ' previewing' : ''}`;
    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      previewTrailColorId = col.id;
      updateShopPreviewHeader();
      renderShopModal();
    });

    const info = document.createElement('div');
    info.className = 'shop-item-info';
    const swatch = document.createElement('span');
    swatch.className = 'shop-swatch';
    swatch.style.background = col.swatch;
    swatch.style.boxShadow = `0 0 10px ${col.hex ?? '#38f2ff'}`;
    const text = document.createElement('div');
    text.className = 'shop-item-text';
    const nameEl = document.createElement('span');
    nameEl.className = 'shop-item-name';
    nameEl.textContent = col.name;
    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    descEl.textContent = col.desc;
    text.append(nameEl, descEl);
    info.append(swatch, text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${
      equipped ? ' equipped' : owned ? '' : ` buy${canAfford ? '' : ' unaffordable'}`
    }`;
    btn.textContent = equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `◆ ${col.cost}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      previewTrailColorId = col.id;
      const res = engine.buyOrEquipTrailColor(col.id);
      if (res.ok) {
        if (res.bought) {
          sound.playShopUnlock();
          analytics.trackShardsSpent(col.cost, 'trail_color', col.id, engine.stats.shards);
          showShopToast(`Unlocked ${col.name} tint!`);
        } else {
          showShopToast(`Equipped ${col.name}`);
        }
        renderShopModal();
      } else {
        showShopToast(res.reason ?? 'Not enough shards', true);
      }
    });

    row.append(info, btn);
    shopColorsList.appendChild(row);
  }

  shopFramesList.innerHTML = '';
  for (const frame of PROFILE_FRAMES) {
    const owned = engine.stats.ownedProfileFrames.includes(frame.id);
    const equipped = engine.stats.selectedProfileFrame === frame.id;
    const canAfford = engine.stats.shards >= frame.cost;

    const row = document.createElement('div');
    row.className = `shop-item${equipped ? ' equipped' : ''}${frame.cssClass ? ` ${frame.cssClass}` : ''}`;

    const info = document.createElement('div');
    info.className = 'shop-item-info';
    const swatch = document.createElement('span');
    swatch.className = 'shop-swatch';
    swatch.style.background = frame.accent;
    swatch.style.boxShadow = `0 0 10px ${frame.accent}`;
    const text = document.createElement('div');
    text.className = 'shop-item-text';
    const nameEl = document.createElement('span');
    nameEl.className = 'shop-item-name';
    nameEl.textContent = frame.name;
    const descEl = document.createElement('span');
    descEl.className = 'shop-item-desc';
    descEl.textContent = frame.desc;
    text.append(nameEl, descEl);
    info.append(swatch, text);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `shop-action-btn${
      equipped ? ' equipped' : owned ? '' : ` buy${canAfford ? '' : ' unaffordable'}`
    }`;
    btn.textContent = equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `◆ ${frame.cost}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.unlock();
      const res = engine.buyOrEquipProfileFrame(frame.id);
      if (res.ok) {
        if (res.bought) {
          sound.playShopUnlock();
          analytics.trackShardsSpent(frame.cost, 'profile_frame', frame.id, engine.stats.shards);
          showShopToast(`Unlocked ${frame.name} frame!`);
        } else {
          showShopToast(`Equipped ${frame.name} frame`);
        }
        applyProfileFrameVisual();
        renderShopModal();
      } else {
        showShopToast(res.reason ?? 'Not enough shards', true);
      }
    });

    row.append(info, btn);
    shopFramesList.appendChild(row);
  }

  // 4. Alternate Web Audio Synth Themes (prices unchanged)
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

function renderGlobalOptInRow(): void {
  const optedIn = ranked.opted();
  globalOptinBtn.disabled = !ranked.enabled;
  mustGet<HTMLButtonElement>('rank-remove').hidden=!ranked.enabled||!cloudAdapter.getCurrentUser();
  globalOptinBtn.textContent = optedIn ? 'OPTED IN' : 'PRIVATE';
  globalOptinBtn.classList.toggle('equipped', optedIn);
  globalOptinBtn.setAttribute('aria-pressed', String(optedIn));
  const previewName = engine.stats.guestNickname || 'PILOT';
  const previewCountry = engine.stats.countryCode ? ` (${engine.stats.countryCode})` : '';
  globalOptinDesc.textContent = !ranked.enabled ? 'Read only. Publishing is disabled in this build.'
    : optedIn ? `Publishing best scores as ${previewName}${previewCountry}, including revives. Tap to stop.`
    : 'Opt in to send run timings for verification and publish nickname, country if set and best score. Previous entries remain until removed.';
}

function renderGlobalLeaderboardView(): void {
  const utcToday = getUtcDateString();
  const targetBoardId =
    activeGlobalBoard === 'daily'
      ? getGlobalBoardId('daily', utcToday)
      : activeGlobalBoard === 'revived' ? 'revived_endless' as const : getGlobalBoardId('endless');

  globalTabClassic.classList.toggle('active', activeGlobalBoard === 'classic');
  globalTabClassic.setAttribute('aria-selected', String(activeGlobalBoard === 'classic'));
  globalTabRevived.classList.toggle('active',activeGlobalBoard==='revived');
  globalTabRevived.setAttribute('aria-selected',String(activeGlobalBoard==='revived'));
  globalTabDaily.classList.toggle('active', activeGlobalBoard === 'daily');
  globalTabDaily.setAttribute('aria-selected', String(activeGlobalBoard === 'daily'));

  globalBoardLabel.textContent =
    activeGlobalBoard === 'daily'
      ? `UTC DAILY • ${utcToday} UTC`
      : activeGlobalBoard==='revived' ? 'REVIVED - TOP 10' : 'CLASSIC - TOP 10';
  globalRefreshBtn.disabled = globalBoardLoading;
  renderGlobalOptInRow();

  globalRecordsList.innerHTML = '';
  globalStatusBox.classList.remove('hidden', 'offline', 'unavailable', 'empty');

  if (globalBoardLoading) {
    globalStatusBox.classList.add('empty');
    globalStatusBox.textContent = 'Loading verified Global Top 10...';
    return;
  }

  const res = globalBoardResult;
  if (!res || res.boardId !== targetBoardId) {
    globalStatusBox.classList.add('empty');
    globalStatusBox.textContent = 'Tap REFRESH to check verified Global Top 10.';
    return;
  }

  if (res.status !== 'ready' || res.entries.length === 0) {
    if (res.status === 'offline') globalStatusBox.classList.add('offline');
    else if (res.status === 'unavailable') globalStatusBox.classList.add('unavailable');
    else if (res.status === 'empty') globalStatusBox.classList.add('empty');
    globalStatusBox.textContent = res.message;
    return;
  }

  globalStatusBox.classList.add('hidden');
  const medals = ['🥇', '🥈', '🥉'];
  for (const entry of res.entries) {
    const row = document.createElement('div');
    row.className = `record-row${entry.rank === 1 ? ' rank-1' : ''}`;

    const rankEl = document.createElement('div');
    rankEl.className = 'record-rank';
    rankEl.textContent = medals[entry.rank - 1] ?? `#${entry.rank}`;

    const meta = document.createElement('div');
    meta.className = 'record-meta';

    const mainLine = document.createElement('span');
    mainLine.className = 'record-meta-main';
    mainLine.textContent = entry.displayName;
    if (entry.countryCode) {
      const chip = document.createElement('span');
      chip.className = 'global-country-chip';
      chip.textContent = entry.countryCode;
      mainLine.appendChild(chip);
    }

    const subLine = document.createElement('span');
    subLine.className = 'record-meta-sub';
    subLine.textContent =
      activeGlobalBoard === 'daily'
        ? `Verified UTC Daily • ${utcToday}`
        : activeGlobalBoard==='revived' ? 'Verified after revival' : 'Verified before revival';

    meta.append(mainLine, subLine);

    const scoreEl = document.createElement('div');
    scoreEl.className = 'record-score';
    scoreEl.textContent = String(entry.score);

    row.append(rankEl, meta, scoreEl);
    globalRecordsList.appendChild(row);
  }
}

async function refreshGlobalLeaderboard(): Promise<void> {
  const utcToday = getUtcDateString();
  const boardId =
    activeGlobalBoard === 'daily'
      ? getGlobalBoardId('daily', utcToday)
      : activeGlobalBoard === 'revived' ? 'revived_endless' as const : getGlobalBoardId('endless');
  const seq = ++globalFetchSeq;
  globalBoardLoading = true;
  renderGlobalLeaderboardView();

  const res = await globalLeaderboard.fetchGlobalTop10(boardId, 10);
  if (seq !== globalFetchSeq) return;
  globalBoardLoading = false;
  globalBoardResult = res;
  renderGlobalLeaderboardView();
}

function renderRecordsModal(): void {
  const isGlobal = activeRecordsScope === 'global';
  recordsModalTitle.textContent = isGlobal ? 'GLOBAL TOP 10' : 'TOP 3 RECORDS';
  recordsScopeChip.textContent = isGlobal
    ? globalLeaderboard.isConfigured()
      ? 'VERIFIED TOP 10'
      : 'OFFLINE MODE'
    : 'LOCAL SAVE';
  recordsScopeLocal.classList.toggle('active', !isGlobal);
  recordsScopeLocal.setAttribute('aria-selected', String(!isGlobal));
  recordsScopeGlobal.classList.toggle('active', isGlobal);
  recordsScopeGlobal.setAttribute('aria-selected', String(isGlobal));
  recordsLocalPanel.classList.toggle('hidden', isGlobal);
  recordsGlobalPanel.classList.toggle('hidden', !isGlobal);

  if (isGlobal) {
    renderGlobalLeaderboardView();
    return;
  }

  recordsTabEndless.classList.toggle('active', activeRecordsTab === 'endless');
  recordsTabEndless.setAttribute('aria-selected', String(activeRecordsTab === 'endless'));
  recordsTabRevived.classList.toggle('active', activeRecordsTab === 'revived');
  recordsTabRevived.setAttribute('aria-selected', String(activeRecordsTab === 'revived'));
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
  } else if (activeRecordsTab === 'revived') {
    recordsDailyDateRow.classList.add('hidden');
    entries = engine.stats.topRevivedEndless;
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
        : activeRecordsTab === 'revived'
          ? 'No Revived Endless runs yet. Classic Top 3 always stays separate.'
          : 'No Classic Endless runs recorded yet. Tap PLAY to set your first Top 3!';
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
    const pilotText = entry.nickname ? entry.nickname : 'GUEST';
    const orbText = entry.orb ? entry.orb.toUpperCase() : '—';
    const roundText = entry.round !== null ? `R${entry.round}` : 'R—';
    const streakText = entry.bestStreak !== null ? `${entry.bestStreak}× streak` : '— streak';
    const dateText = entry.date ?? 'Prior record';

    const mainLine = document.createElement('span');
    mainLine.className = 'record-meta-main';
    const reviveSuffix =
      activeRecordsTab === 'revived' && entry.revivesUsed
        ? ` • ${entry.revivesUsed}↻`
        : '';
    mainLine.textContent = `${pilotText} • ${orbText} • ${roundText}${reviveSuffix}`;

    const subLine = document.createElement('span');
    subLine.className = 'record-meta-sub';
    const classicSub =
      activeRecordsTab === 'revived' && typeof entry.classicScore === 'number'
        ? ` • Classic ${entry.classicScore}`
        : '';
    subLine.textContent = `${dateText} • ${streakText}${classicSub}`;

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

  // Retention, Challenge Funnel & runtime performance metadata (strictly local-only, zero PII/IDs)
  const formatExactRet = (returned: boolean, targetDay: number): string => {
    if (returned) return 'YES';
    if (s.daysSinceFirstCompletedRun === null) return 'NO PLAY';
    if (s.daysSinceFirstCompletedRun < targetDay) return `D${s.daysSinceFirstCompletedRun}`;
    return 'NO';
  };
  const metas: [string, string][] = [
    ['Install Day', s.firstSeenDate],
    ['1st / 2nd Run', `${s.firstRunCompleted ? 'YES' : 'NO'} / ${s.secondRunCompleted ? (s.secondRunSameDay ? 'YES (D0)' : 'YES') : 'NO'}`],
    ['Active / Play Days', `${s.activeDaysCount}d / ${s.playDaysCount}d (streak ${s.consecutiveActiveDays}d)`],
    ['Returning Sessions', String(s.returningSessionsCount)],
    ['Exact D1 / D7 Play', `${formatExactRet(s.exactD1Returned, 1)} / ${formatExactRet(s.exactD7Returned, 7)}`],
    ['Rolling D1+ / D7+', `${s.d1Retained ? 'YES' : s.daysSinceInstall < 1 ? 'D0' : 'NO'} / ${s.d7Retained ? 'YES' : s.daysSinceInstall < 7 ? `D${s.daysSinceInstall}` : 'NO'}`],
    ['Challenge Open/Start/End', `${s.challengesOpened} / ${s.challengesStarted} / ${s.challengesFinished} (${s.challengeWins}W-${s.challengeTies}T-${s.challengeLosses}L)`],
    ['Share Outcomes', `Sh:${s.shareOutcomes.shared} Cp:${s.shareOutcomes.copied} Cn:${s.shareOutcomes.cancelled} PNG:${s.shareOutcomes.downloaded}`],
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
        : engine.exploring ? engine.stats.expeditionBest : snap.bestScore;
  hudBest.textContent = String(activeBest);
  hudBestPill.title = snap.mode === 'challenge' ? 'Rival target' :
    snap.mode === 'daily' ? 'Daily best on this device' : engine.exploring?'Expedition best on this device':'Classic best on this device';
  hudBestPill.setAttribute('aria-label', hudBestPill.title + ' ' + activeBest + '. View records');
  if (snap.mode === 'challenge' && snap.challenge) {
    hudBestMode.textContent = 'RIVAL';
    hudBestMode.classList.remove('hidden');
  } else if (snap.mode === 'daily') {
    hudBestMode.textContent = 'DAILY';
    hudBestMode.classList.remove('hidden');
  } else {
    hudBestMode.textContent = engine.exploring?'BEST':'LOCAL';
    hudBestMode.classList.remove('hidden');
  }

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

  // Top-right icons: Records & Settings Gear on title; QA Analytics only when explicitly enabled; Pause during play
  recordsBtn.classList.toggle('hidden', snap.phase !== 'title');
  analyticsBtn.classList.toggle('hidden', !qaToolsEnabled || snap.phase !== 'title');
  settingsBtn.classList.toggle('hidden', snap.phase === 'playing');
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
    !(snap.phase === 'playing' && snap.freeRecoveryAvailable && engine.runElapsed < 2 && !snap.paused)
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
  const nova=engine.exploring && snap.phase==='playing' && (engine.novaCharge>0||engine.novaLeft>0);
  hudStreakPill.classList.toggle('nova',nova);
  if(nova){
    hudStreakPill.classList.remove('hidden');
    hudStreakPill.classList.toggle('fever',engine.novaLeft>0);
    hudStreakText.textContent=(engine.novaLeft?'SUPERNOVA 2× · '+engine.novaLeft:'PERFECT '+engine.novaCharge+'/5')+(snap.feverShield?' 🛡':'');
  }else if (snap.phase === 'playing' && (snap.streak >= 2 || snap.feverShield)) {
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
    titleBlock.classList.add('has-mode-banner');
    titleChallengeBanner.classList.remove('hidden', 'daily-mode');
    titleChallengeText.textContent = `⚔️ VS ${snap.challenge.challengerName} • BEAT ${snap.challenge.targetScore}`;
    titleChallengeExit.textContent = '✕';
    titleChallengeExit.setAttribute('aria-label', 'Cancel challenge and switch to Endless');
    if(snap.phase==='title')showFlight();
    playBtn.textContent = 'PLAY CHALLENGE';
    playBtn.classList.remove('daily-mode');
    homeDailyBtn.classList.remove('active');
    homeDailyBtn.setAttribute('aria-pressed', 'false');
    homeDailyLabel.textContent = 'DAILY';
  } else if (snap.mode === 'daily') {
    titleBlock.classList.add('has-mode-banner');
    titleChallengeBanner.classList.remove('hidden');
    titleChallengeBanner.classList.add('daily-mode');
    titleChallengeText.textContent = 'DAILY · '+snap.dailyDate+' · No revives';
    titleChallengeExit.textContent = 'CLASSIC';
    titleChallengeExit.setAttribute('aria-label', 'Switch back to Endless mode');
    if(snap.phase==='title')showFlight();
    playBtn.textContent = 'PLAY DAILY';
    playBtn.classList.add('daily-mode');
    homeDailyBtn.classList.add('active');
    homeDailyBtn.setAttribute('aria-pressed', 'true');
    homeDailyLabel.textContent = 'DAILY ✓';
  } else {
    titleBlock.classList.remove('has-mode-banner');
    titleChallengeBanner.classList.add('hidden');
    titleChallengeBanner.classList.remove('daily-mode');
    if(snap.phase==='title')showFlight();
    playBtn.textContent = engine.expedition?'PLAY EXPEDITION':'PLAY CLASSIC';
    playBtn.classList.remove('daily-mode');
    homeDailyBtn.classList.remove('active');
    homeDailyBtn.setAttribute('aria-pressed', 'false');
    homeDailyLabel.textContent = 'DAILY';
  }

  // Second Chance popup (eligible Endless crashes BEFORE regular results) vs Regular Game Over screen
  const showSecondChance =
    snap.phase === 'gameover' &&
    snap.canRevive &&
    snap.nextReviveShardCost !== null &&
    !secondChanceDismissedForCrash;

  secondChanceOverlay.classList.toggle('hidden', !showSecondChance);
  gameoverOverlay.classList.toggle('hidden', snap.phase !== 'gameover' || showSecondChance);
  if(engine.exploring && (snap.phase==='title'||snap.phase==='gameover') && !inTransit){
    const reached=voyage(engine.stats.expeditionJumps).index;
    if(reached>seen)queueMicrotask(()=>{
      if(engine.expedition && !inTransit && reached>seen && engine.phase!=='playing')launchArrival(reached);
    });
  }

  if (showSecondChance && snap.nextReviveShardCost !== null) {
    const sc = buildRevivalDialogModel(snap, {
      adTag: nativeAdsBeta ? 'REWARDED AD' : 'AD',
    });
    if(engine.exploring){
      sc.calloutText='Expedition · '+route[engine.flightStop][0]+' · '+engine.stats.expeditionJumps+' total landings';
      sc.calloutTone='neutral';
      sc.separationNote='Keep your score and continue this Expedition. Only successful landings advance the route.';
    }else{
      sc.separationNote='Classic score locked at '+sc.lockedClassicScore+'. Continue from '+snap.score+' on the separate Revived board.';
    }
    scChancesBadge.textContent = sc.revivalBadgeText;
    scChancesBadge.classList.toggle('final', sc.isFinalRevival);
    scScoreEl.textContent = String(sc.score);
    scRoundEl.textContent = `ROUND ${sc.roundNumber}`;
    scMilestoneGapEl.textContent = sc.calloutText;
    scMilestoneGapEl.classList.toggle('neutral', sc.calloutTone === 'neutral');
    scMilestoneGapEl.classList.toggle('near', sc.calloutTone === 'near');
    scMilestoneGapEl.classList.toggle('beating', sc.calloutTone === 'beating');
    scSeparationNoteEl.textContent = sc.separationNote;
    scShardsEl.textContent = `◆ ${sc.shardsAvailable}`;
    scAffordStatusEl.textContent = sc.affordStatusText;
    scAffordStatusEl.classList.toggle('affordable', sc.canAffordShards);
    scAffordStatusEl.classList.toggle('unaffordable', !sc.canAffordShards);
    scRemainingEl.textContent = `${sc.revivalNumber} OF ${sc.maxRevives}`;
    scRemainingSubEl.textContent = captureGuest ? `${sc.remainingRevivals} left • ${sc.shardCost} ◆` : `${sc.remainingRevivals} left • 1 ad or ${sc.shardCost} ◆`;
    scAdBtn.textContent = sc.adButtonLabel;
    scAdBtn.disabled = secondChanceActionLocked;
    scShardsBtn.textContent = sc.shardsButtonLabel;
    scShardsBtn.disabled = !sc.canAffordShards || secondChanceActionLocked;
    scRetryBtn.textContent = sc.retryButtonLabel;
    scRetryBtn.disabled = secondChanceActionLocked;
    scFinishBtn.textContent = sc.finishButtonLabel;
    scFinishBtn.disabled = secondChanceActionLocked;
    shareToast.classList.add('hidden');
  } else if (snap.phase === 'gameover') {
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

    // Top 3 Rank badge & Classic Saved chip on Game Over (Classic vs Revived strictly separate)
    if (!engine.exploring && snap.revivesUsed > 0 && snap.classicRunScore !== null) {
      classicSavedTag.textContent = `CLASSIC SAVED: ${snap.classicRunScore}`;
      classicSavedTag.classList.remove('hidden');
    } else {
      classicSavedTag.classList.add('hidden');
    }

    if (snap.mode !== 'challenge' && snap.revivesUsed > 0 && snap.revivedRunRank !== null) {
      const rankEmoji = snap.revivedRunRank === 1 ? '🥇' : snap.revivedRunRank === 2 ? '🥈' : '🥉';
      rankBadge.textContent = `${rankEmoji} #${snap.revivedRunRank} REVIVED TOP 3`;
      rankBadge.classList.remove('hidden');
    } else if (snap.mode !== 'challenge' && snap.revivesUsed === 0 && snap.runRank !== null) {
      const rankEmoji = snap.runRank === 1 ? '🥇' : snap.runRank === 2 ? '🥈' : '🥉';
      const scopeLabel = snap.mode === 'daily' ? 'DAILY TOP 3' : 'CLASSIC TOP 3';
      rankBadge.textContent = `${rankEmoji} #${snap.runRank} ${scopeLabel}`;
      rankBadge.classList.remove('hidden');
    } else {
      rankBadge.classList.add('hidden');
    }

    // Optional once-per-run post-run Shard Doubling (Simulated Ad, max 3/local day) — NO duplicate revive offers here
    if (snap.runShards > 0) {
      doubleShardsBtn.classList.remove('hidden');
      if (snap.runShardsDoubled) {
        doubleShardsBtn.disabled = true;
        doubleShardsBtn.textContent = `✓ RUN SHARDS DOUBLED (${snap.dailyDoubleShardsRemaining}/${snap.dailyDoubleShardsLimit} LEFT TODAY)`;
      } else if (snap.canDoubleRunShards && snap.dailyDoubleShardsRemaining > 0) {
        doubleShardsBtn.disabled = false;
        doubleShardsBtn.textContent = snap.mode === 'daily'
          ? `WATCH AD · EARN ${snap.runShards} EXTRA SHARD${snap.runShards === 1 ? '' : 'S'}`
          : `×2 RUN SHARDS (+${snap.runShards} ◆ • AD • ${snap.dailyDoubleShardsRemaining}/${snap.dailyDoubleShardsLimit} LEFT)`;
      } else {
        doubleShardsBtn.disabled = true;
        doubleShardsBtn.textContent = `×2 RUN SHARDS • DAILY LIMIT (0/${snap.dailyDoubleShardsLimit} LEFT)`;
      }
    } else {
      doubleShardsBtn.classList.add('hidden');
    }

    // Challenge outcome banner & ghost fairness protection
    const canShareFairGhost = snap.score > 0 && !snap.runAssisted && snap.revivesUsed === 0;
    if (snap.mode === 'challenge' && snap.challenge && snap.challengeOutcome) {
      const gap = formatChallengeResultGap(snap.score, snap.challenge);
      challengeResultBanner.classList.remove('hidden', 'win', 'tie');
      if (gap.outcome === 'win') {
        challengeResultBanner.classList.add('win');
      } else if (gap.outcome === 'tie') {
        challengeResultBanner.classList.add('tie');
      }
      challengeResultTitle.textContent = gap.title;
      challengeResultScores.textContent = gap.scoreLine;
      newBestTag.classList.add('hidden');
      retryBtn.textContent = 'REMATCH RIVAL';
      menuBtn.textContent = 'EXIT';
      challengeBtn.textContent = 'CHALLENGE BACK';
      challengeBtn.disabled = false;
      challengeBtn.classList.toggle('hidden', snap.score <= 0);
      challengeFairnessNote.classList.add('hidden');
    } else {
      challengeResultBanner.classList.add('hidden');
      newBestTag.textContent = snap.mode === 'daily' ? '★ NEW DAILY BEST ★' : '★ NEW CLASSIC BEST ★';
      newBestTag.classList.toggle('hidden', !snap.isNewBest || snap.revivesUsed > 0);
      retryBtn.textContent = 'TAP TO RETRY';
      menuBtn.textContent = 'HOME';

      if (snap.score > 0 && (snap.runAssisted || snap.revivesUsed > 0)) {
        challengeBtn.classList.add('hidden');
        challengeFairnessNote.textContent = 'Assisted run · No ghost or Classic ranking';
        challengeFairnessNote.classList.remove('hidden');
      } else {
        challengeBtn.textContent = 'CHALLENGE FRIEND';
        challengeBtn.disabled = false;
        challengeBtn.classList.toggle('hidden', !canShareFairGhost);
        challengeFairnessNote.classList.add('hidden');
      }
    }

    if(engine.exploring){
      challengeBtn.classList.add('hidden');
      challengeFairnessNote.textContent='Expedition · '+route[engine.flightStop][0]+' · '+engine.stats.expeditionJumps+' total landings';
      challengeFairnessNote.classList.remove('hidden');
      newBestTag.textContent='NEW EXPEDITION BEST';
      newBestTag.classList.toggle('hidden',!snap.isNewBest);
      finalBestLabel.textContent='BEST';
    }
    retryBtn.disabled = !snap.canRestart;

    // Optional Snap Replay button (strictly user-initiated, never autoplays; hidden on short/zero runs)
    const replayClip = snapReplayRecorder.getBestClip();
    if (replayClip && snap.score > 0 &&
        replayClip.kind !== 'perfect' && replayClip.kind !== 'best_landing') {
      replayBtn.textContent = '▶ REPLAY';
      replayBtn.setAttribute('aria-label', 'Replay ' + replayClip.label);
      replayBtn.classList.remove('hidden');
    } else {
      replayBtn.classList.add('hidden');
    }

    if (snap.medal !== 'none') {
      medalRow.classList.remove('hidden');
      medalBadge.className = `medal-badge ${snap.medal}`;
      medalLabel.textContent = MEDAL_LABELS[snap.medal];
    } else {
      medalRow.classList.add('hidden');
    }

    resultScoreLabel.textContent =
      engine.exploring?'EXPEDITION · '+route[engine.flightStop][0]:snap.mode === 'daily' ? `DAILY ${snap.dailyDate} \u00b7 NO REVIVES` : 'SCORE';

    // Alpha 1.2: Clear Run XP + Next Unlock strip (works even below personal best)
    const lvlInfo = getLevelProgress(snap.xp);
    const prog = snap.lastRunProgression;
    const leveledUp = Boolean(prog?.leveledUp);
    runProgressStrip.classList.toggle('leveled', leveledUp);
    const earned = prog?.totalXpGained ?? 0;
    const rewards = prog ? prog.completedMissionTitles.length +
      prog.unlockedAchievementNames.length + prog.newlyUnlockedAuras.length : 0;
    runXpBadge.textContent = `${leveledUp ? '↑ ' : ''}LVL ${lvlInfo.level} · +${earned} XP`;
    runNextUnlock.textContent = rewards
      ? `${rewards} REWARD${rewards === 1 ? '' : 'S'} ›`
      : `${lvlInfo.xpForNext - lvlInfo.xpIntoLevel} XP TO LVL ${lvlInfo.level + 1} ›`;
    if (engine.expedition && snap.mode === 'endless' && !rewards) {
      const v = voyage(engine.stats.expeditionJumps);
      runNextUnlock.textContent = v.index > voyage(v.count-engine.successfulJumps).index
        ? v.current[0]+' reached!' : v.hint;
    }
    runXpFill.style.width = `${Math.round(lvlInfo.ratio * 100)}%`;

    // Atlas details live in Pilot Progress. Keep one-time celebrations.
    if (!isSecondChanceActive()) {
      const newlyLitNow = detectNewlyCompletedConstellations(
        runAtlasBaselinePerfects,
        engine.stats.totalPerfects
      ).filter((c) => !runCelebratedConstellations.has(c.id));
      if (newlyLitNow.length > 0) {
        for (const c of newlyLitNow) {
          runCelebratedConstellations.add(c.id);
          runAtlasNewlyCompletedNames.push(c.name);
        }
        runAtlasBaselinePerfects = engine.stats.totalPerfects;
      }

      const isMeaningfulNewBest =
        !runCelebratedBest &&
        snap.isNewBest &&
        snap.score > 0 &&
        snap.revivesUsed === 0 &&
        snap.mode !== 'challenge';
      const celebration = formatAtlasCelebration({
        newlyCompleted: newlyLitNow,
        isMeaningfulNewBest,
        score: snap.score,
        previousBest: engine.runStartBestScore,
        mode: snap.mode,
      });
      if (celebration) {
        if (celebration.kind === 'best') runCelebratedBest = true;
        showAtlasCelebration(celebration.title, celebration.accent);
      }
    }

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

  const looksLikeChallengeUrl =
    /[?&]challenge=/i.test(trimmed) ||
    /\/challenge\//i.test(trimmed) ||
    /^orbitsnap:\/\/challenge/i.test(trimmed);

  const token = source === 'manual' ? manualChallengeToken(trimmed) : extractChallengeTokenFromUrl(trimmed);
  if (!token) {
    if (looksLikeChallengeUrl || source === 'manual') {
      analytics.trackChallengeOpened({ valid: false, source });
      const msg =
        trimmed.length > 8192
          ? 'Invalid challenge link: link is too long.'
          : 'No valid challenge link or code found.';
      if (source === 'manual') showChallengeModalToast(msg, true);
      else showGlobalToast(msg, true);
      return { ok: false, message: msg };
    }
    return { ok: false };
  }

  const decoded = decodeChallengeToken(token);
  if (!decoded.ok) {
    analytics.trackChallengeOpened({ valid: false, source });
    const msg = `Invalid challenge link: ${decoded.reason}`;
    if (source === 'manual') showChallengeModalToast(msg, true);
    else showGlobalToast(msg, true);
    return { ok: false, message: msg };
  }

  // Clean web URL query/path after safely capturing the challenge so refreshes/shares never leak stale tokens
  if (
    source === 'url' &&
    typeof window !== 'undefined' &&
    /^https?:$/i.test(window.location.protocol) &&
    looksLikeChallengeUrl
  ) {
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('challenge');
      const cleanPath = cleanUrl.pathname.replace(/\/challenge\/[^/?#]+/i, '') || '/';
      const cleanSearch = cleanUrl.searchParams.toString();
      const targetUrl = `${cleanPath}${cleanSearch ? `?${cleanSearch}` : ''}`;
      window.history.replaceState(null, '', targetUrl);
    } catch {
      // Ignore history API restrictions
    }
  }

  analytics.trackChallengeOpened({
    valid: true,
    source,
    challengeId: decoded.data.id,
    targetScore: decoded.data.targetScore,
  });
  openChallengeInvite(decoded.data);
  return { ok: true };
}

engine.onEvent((event) => {
  if(engine.exploring && event.type==='stateChange' && engine.phase==='playing' && engine.flightTrace.length){
    const i=route.findIndex(row=>row[1]===engine.stats.expeditionJumps);
    if(i>seen)saveTrace(i,engine.flightTrace);
  }
  if (event.type === 'crash') {
    if(!engine.exploring)void ranked.finish(engine.score, engine.canReviveCurrentRun(),
      engine.stats.guestNickname, engine.stats.countryCode);
  }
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
  } else if (event.type === 'freeRecovery' || event.type === 'reviveStart') {
    haptics.trigger('recovery');
  } else if (event.type === 'crash') {
    haptics.trigger('crash');
  }

  // Privacy-First Gameplay Analytics & Read-Only Snap Replay hooks (strictly de-duplicated across revives)
  if (event.type === 'stateChange' && event.snapshot) {
    if (event.snapshot.phase === 'playing') {
      secondChanceDismissedForCrash = false;
      secondChanceActionLocked = false;
      if (!trackedCurrentRun) {
        trackedCurrentRun = true;
        trackedRunEndThisRun = false;
        // Clear any stale Snap Replay buffer/clip on brand-new run start (NOT on revive!)
        closeSnapReplayModal();
        hideAtlasCelebration();
        runAtlasBaselinePerfects = engine.stats.totalPerfects;
        runAtlasNewlyCompletedNames = [];
        runCelebratedConstellations.clear();
        runCelebratedBest = false;
        snapReplayRecorder.clear();
        snapReplayRecorder.sample(engine, true);
        const fromRetry = runStartedFromRetry;
        analytics.trackRunStart(event.snapshot.mode, fromRetry, event.snapshot.skin);
        if (event.snapshot.mode === 'challenge') {
          analytics.trackChallengeStarted(fromRetry ? 'rematch' : 'invite');
        }
        runStartedFromRetry = false;
      }
    } else if (event.snapshot.phase === 'title') {
      secondChanceDismissedForCrash = false;
      secondChanceActionLocked = false;
      trackedCurrentRun = false;
      trackedRunEndThisRun = false;
      closeSnapReplayModal();
      hideAtlasCelebration();
      runAtlasBaselinePerfects = engine.stats.totalPerfects;
      runAtlasNewlyCompletedNames = [];
      runCelebratedConstellations.clear();
      runCelebratedBest = false;
      snapReplayRecorder.clear();
    }
  }
  snapReplayRecorder.onEngineEvent(event, engine);
  if (event.type === 'reviveStart') {
    // Keep trackedCurrentRun = true & trackedRunEndThisRun = true so revives NEVER duplicate run_start or run_end
    secondChanceDismissedForCrash = false;
    secondChanceActionLocked = false;
    trackedCurrentRun = true;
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
    if (event.snapshot.canRevive) {
      secondChanceDismissedForCrash = false;
      secondChanceActionLocked = false;
      secondChanceGuardUntil = performance.now() + 450;
    } else {
      secondChanceDismissedForCrash = true;
      secondChanceActionLocked = false;
    }
    if (!trackedRunEndThisRun) {
      trackedRunEndThisRun = true;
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
    }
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

// Unified zero-latency tap input (strictly guarded on title AND during Second Chance popup)
function onPrimaryAction(fromRetryControl = false): void {
  if (isAnyModalOpen()) return;
  if (engine.phase === 'title') return;
  if (isSecondChanceActive()) return;
  sound.unlock();
  if (engine.phase === 'gameover') {
    if (!engine.getSnapshot().canRestart) return;
    runStartedFromRetry = true;
    trackedCurrentRun = false;
    trackedRunEndThisRun = false;
    secondChanceDismissedForCrash = false;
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
playBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (isAnyModalOpen() || engine.phase !== 'title') return;
  if (performance.now() < titlePlayGuardUntil) return;
  sound.unlock();
  if(sessionPending){
    await sessionPending;
    if(isAnyModalOpen() || engine.phase!=='title')return;
  }
  if(cloudAdapter.sessionNotice && !cloudAdapter.getCurrentUser())showGlobalToast('Playing locally. Check Google sign-in in Settings.',true);
  engine.startSelectedMode();
});

homeDailyBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
homeDailyBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isAnyModalOpen() || engine.phase !== 'title') return;
  sound.unlock();
  // Select Daily mode only (never auto-start); clicking again switches cleanly back to Endless
  const nextMode = engine.mode === 'daily' ? 'endless' : 'daily';
  engine.expedition=false;engine.selectStop(null);
  if(nextMode==='endless'){selectFlight('space');return}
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
  activeProgressTab = 'atlas';
  setActiveModal('progress');
});

runProgressStrip.addEventListener('pointerdown', (e) => e.stopPropagation());
runProgressStrip.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  const prog = engine.lastRunProgression;
  activeProgressTab =
    (engine.mode !== 'challenge' || runAtlasNewlyCompletedNames.length > 0)
      ? 'atlas'
      : prog && prog.newlyUnlockedAuras.length > 0
        ? 'rewards'
        : 'missions';
  setActiveModal('progress');
});

pilotAtlasShowcase.addEventListener('pointerdown', (e) => e.stopPropagation());
pilotAtlasShowcase.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('atlas');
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
progressTabAtlas.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('atlas');
});
progressTabRewards.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('rewards');
});
progressTabBadges.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('badges');
});
progressTabCloud.addEventListener('click', (e) => {
  e.stopPropagation();
  setProgressTab('cloud');
});

guestNicknameSave.addEventListener('click', (e) => {
  e.stopPropagation();
  const saved = engine.setGuestNickname(guestNicknameInput.value);
  guestNicknameInput.value = saved;
  renderProgressModal();
  renderHomeProgressSummary();
  showProgressToast(saved ? `Nickname saved: ${saved}` : 'Nickname cleared (Guest mode)');
});

guestCountrySelect.addEventListener('change', (e) => {
  e.stopPropagation();
  const saved = engine.setCountryCode(guestCountrySelect.value);
  guestCountrySelect.value = saved;
  renderProgressModal();
  renderHomeProgressSummary();
  showProgressToast(saved ? `Country set to ${saved}` : 'Country cleared (Private)');
});

cloudSigninBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.signIn();
  showProgressToast(res.message, !res.ok);
});

cloudSyncBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.syncOrCheckConflict();
  showProgressToast(res.message, !res.ok);
});

cloudRestoreBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.restoreFromCloud();
  showProgressToast(res.message, !res.ok);
});

cloudSignoutBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  await cloudManager.signOut();
  showProgressToast('Signed out — local offline save untouched');
});

syncConflictOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
syncConflictOverlay.addEventListener('click', (e) => e.stopPropagation());

conflictUseCloudBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.resolveConflict('use_cloud');
  showProgressToast(res.message, !res.ok);
});

conflictKeepLocalBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.resolveConflict('keep_local');
  showProgressToast(res.message, !res.ok);
});

conflictCancelBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.resolveConflict('cancel');
  showProgressToast(res.message, false);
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
    selectFlight('space');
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
  trackedRunEndThisRun = false;
  engine.resetWorld('playing');
});

pauseMenuBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
pauseMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  trackedCurrentRun = false;
  trackedRunEndThisRun = false;
  armTitlePlayGuard(320);
  engine.resetWorld('title');
});

pauseOverlay.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  // Require explicit TAP TO RESUME button (or Esc/P) so refocusing a backgrounded tab never auto-resumes
  e.stopPropagation();
  e.preventDefault();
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
shopTabStyle.addEventListener('click', (e) => {
  e.stopPropagation();
  setShopTab('style');
});
shopTabMusic.addEventListener('click', (e) => {
  e.stopPropagation();
  setShopTab('music');
});

shopDailyBonusBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  if (!engine.canClaimDailyAdBonus()) return;
  openSimulatedAd({
    placement: 'daily_shard_bonus',
    title: 'DAILY BONUS SHARDS',
    rewardDesc: `Receive +${DAILY_AD_BONUS_SHARDS} ◆ bonus shards (once per day, optional).`,
    onReward: () => {
      const res = engine.claimDailyAdBonus();
      if (res.ok) {
        sound.playShopUnlock();
        showShopToast(`Claimed +${res.amount} ◆ Daily Bonus!`);
        renderShopModal();
      }
    },
    onAbort: (reason) => {
      showShopToast(
        reason === 'failed'
          ? `${AD_NOUN} failed — no shards granted`
          : `${AD_NOUN} cancelled — no shards granted`,
        true
      );
    },
  });
});

// Simulated Rewarded Ad modal controls (strictly opt-in, cancellable, single-credit)
simAdOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
simAdOverlay.addEventListener('click', (e) => e.stopPropagation());

simAdClaimBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (nativeAdRetry) {
    // Native beta failure state: free retry (a brand-new rewarded ad request, no charge).
    const retry = nativeAdRetry;
    nativeAdRetry = null;
    retry();
    return;
  }
});

simAdCancelBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const sid = simAdSessionId;
  closeSimulatedAdModal();
  if (sid) simAds.cancel(sid);
});

// Second Chance popup controls (no decision timeout, no backdrop retry, tap-through & double-spend guarded)
secondChanceOverlay.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
secondChanceOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
});

scAdBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
scAdBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!isSecondChanceActive() || simAdOpen || secondChanceActionLocked) return;
  if (performance.now() < secondChanceGuardUntil) return;
  sound.unlock();
  const snap = engine.getSnapshot();
  if (!snap.canRevive) return;
  secondChanceActionLocked = true;
  syncUI(snap);
  const nextNum = snap.revivesUsed + 1;
  openSimulatedAd({
    placement: 'endless_revive',
    title: `SECOND CHANCE (${nextNum}/${snap.maxRevives})`,
    rewardDesc: 'Return to last safe orbit with score kept and a 3-second frozen countdown.',
    onReward: () => {
      const res = engine.reviveRun('ad');
      secondChanceActionLocked = false;
      if (res.ok) {
        showGlobalToast(`Revived (${res.revivesUsed}/${snap.maxRevives})! 3s countdown on safe orbit`);
      } else {
        syncUI(engine.getSnapshot());
      }
    },
    onAbort: (reason) => {
      secondChanceActionLocked = false;
      secondChanceDismissedForCrash = false;
      secondChanceGuardUntil = performance.now() + 300;
      syncUI(engine.getSnapshot());
      showGlobalToast(
        reason === 'failed'
          ? `${AD_NOUN} failed — still on Second Chance, no charge`
          : `${AD_NOUN} cancelled — still on Second Chance, no charge`,
        true
      );
    },
  });
});

scShardsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
scShardsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!isSecondChanceActive() || simAdOpen || secondChanceActionLocked) return;
  if (performance.now() < secondChanceGuardUntil) return;
  sound.unlock();
  const cost = engine.getNextReviveShardCost();
  if (cost === null || engine.stats.shards < cost) {
    showGlobalToast(cost !== null ? `Need ${cost - engine.stats.shards} more ◆` : 'Revive unavailable', true);
    return;
  }
  secondChanceActionLocked = true;
  const res = engine.reviveRun('shards');
  if (res.ok) {
    analytics.trackShardsSpent(cost, 'revive', `revive_${res.revivesUsed}`, engine.stats.shards);
    showGlobalToast(`Revived (${res.revivesUsed}/2)! 3s countdown on safe orbit`);
  } else {
    secondChanceActionLocked = false;
    syncUI(engine.getSnapshot());
    showGlobalToast(res.reason ?? 'Cannot revive right now', true);
  }
});

scRetryBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
scRetryBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!isSecondChanceActive() || simAdOpen || secondChanceActionLocked) return;
  if (performance.now() < secondChanceGuardUntil) return;
  sound.unlock();
  secondChanceActionLocked = true;
  secondChanceDismissedForCrash = false;
  runStartedFromRetry = true;
  trackedCurrentRun = false;
  trackedRunEndThisRun = false;
  engine.resetWorld('playing');
});

scFinishBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
scFinishBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!isSecondChanceActive() || simAdOpen || secondChanceActionLocked) return;
  if (performance.now() < secondChanceGuardUntil) return;
  sound.unlock();
  secondChanceDismissedForCrash = true;
  secondChanceActionLocked = false;
  syncUI(engine.getSnapshot());
});

// Optional Post-Run Shard Doubling control (on regular Game Over results)
doubleShardsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
doubleShardsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  const snap = engine.getSnapshot();
  if (!snap.canDoubleRunShards || snap.runShards <= 0) return;
  openSimulatedAd({
    placement: 'double_run_shards',
    title: snap.mode === 'daily' ? 'DAILY - SHARDS ONLY' : 'DOUBLE RUN SHARDS',
    rewardDesc: snap.mode === 'daily' ? `Earn ${snap.runShards} extra shard${snap.runShards === 1 ? '' : 's'}. Your run is over. Daily has no revives.` : `Double this run's earned shards (+${snap.runShards} ◆ • ${snap.dailyDoubleShardsRemaining}/${snap.dailyDoubleShardsLimit} daily uses left).`,
    onReward: () => {
      const res = engine.doubleCurrentRunShards();
      if (res.ok) {
        sound.playShopUnlock();
        const rem = engine.getDailyDoubleShardsRemaining();
        showGlobalToast(`Doubled run shards: +${res.bonusAdded} ◆ (${rem}/3 left today)!`);
      } else {
        showGlobalToast(res.reason ?? 'Could not double shards', true);
      }
    },
    onAbort: (reason) => {
      showGlobalToast(
        reason === 'failed'
          ? `${AD_NOUN} failed — 0 shards & 0 daily uses spent`
          : `${AD_NOUN} cancelled — 0 shards & 0 daily uses spent`,
        true
      );
    },
  });
});

// Top 3 Records modal handlers
function openRecordsForCurrentMode(): void {
  activeRecordsScope = 'local';
  activeRecordsTab =
    engine.mode === 'daily'
      ? 'daily'
      : engine.phase === 'gameover' && engine.getSnapshot().revivesUsed > 0
        ? 'revived'
        : 'endless';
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

recordsScopeLocal.addEventListener('click', (e) => {
  e.stopPropagation();
  activeRecordsScope = 'local';
  renderRecordsModal();
});

recordsScopeGlobal.addEventListener('click', (e) => {
  e.stopPropagation();
  activeRecordsScope = 'global';
  renderRecordsModal();
  void refreshGlobalLeaderboard();
});

globalTabClassic.addEventListener('click', (e) => {
  e.stopPropagation();
  activeGlobalBoard = 'classic';
  void refreshGlobalLeaderboard();
});

globalTabRevived.addEventListener('click', (e) => {
  e.stopPropagation();
  activeGlobalBoard='revived';
  void refreshGlobalLeaderboard();
});
globalTabDaily.addEventListener('click', (e) => {
  e.stopPropagation();
  activeGlobalBoard = 'daily';
  void refreshGlobalLeaderboard();
});

globalRefreshBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  void refreshGlobalLeaderboard();
});

globalOptinBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if(!cloudAdapter.getCurrentUser()){showGlobalToast('Sign in with Google first.');return}
  const next=ranked.toggle();
  renderGlobalOptInRow();
  renderCloudPanel();
  showGlobalToast(next?'Sharing enabled on this device.':'New submissions stopped. Existing entries remain.');
});

mustGet<HTMLButtonElement>('rank-remove').addEventListener('click',async e=>{
  e.stopPropagation();
  if(!window.confirm('Remove all your public scores and stop sharing? Private saves stay intact.'))return;
  const removed=await ranked.remove();
  renderGlobalOptInRow();
  renderCloudPanel();
  showGlobalToast(removed?'Public entries removed.':'Removal unconfirmed. Sign in again and retry.');
  if(removed) void refreshGlobalLeaderboard();
});

recordsTabEndless.addEventListener('click', (e) => {
  e.stopPropagation();
  activeRecordsTab = 'endless';
  renderRecordsModal();
});

recordsTabRevived.addEventListener('click', (e) => {
  e.stopPropagation();
  activeRecordsTab = 'revived';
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

challengeLinkInput.addEventListener('input', () => {
  challengeHelp.textContent = challengeLinkInput.value.trim()
    ? 'Tap Load Rival Ghost to preview the race.' : challengeHelpDefault;
  challengeModalToast.classList.add('hidden');
});
challengeLoadBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!challengeLinkInput.value.trim()) {
    challengeHelp.textContent = 'Paste a friend’s challenge first. You can paste the whole message.';
    challengeLinkInput.focus();
    return;
  }
  challengeLinkInput.blur();
  handleIncomingChallenge(challengeLinkInput.value, 'manual');
});

// Incoming Ghost Challenge Invitation handlers (explicit RACE GHOST action; preserves paused active runs)
challengeInviteOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeInviteOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === challengeInviteOverlay) {
    dismissChallengeInvite();
  }
});

challengeInviteRaceBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeInviteRaceBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const invite = activeInviteChallenge;
  if (!invite) {
    dismissChallengeInvite();
    return;
  }
  sound.unlock();
  dismissChallengeInvite();
  trackedCurrentRun = false;
  trackedRunEndThisRun = false;
  runStartedFromRetry = false;
  engine.startChallenge(invite, 'playing');
});

// Highlight Card PNG Preview & Share handlers (strictly user-initiated)
highlightCardBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
highlightCardBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  openHighlightCardModal();
});

highlightCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
highlightCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeHighlightCardModal();
});

highlightCardOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
highlightCardOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === highlightCardOverlay) closeHighlightCardModal();
});

highlightShareBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
highlightShareBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (!activeHighlightPayload) return;
  const { dataUrl, card, mode } = activeHighlightPayload;
  const res = await deliverHighlightCardShare({ dataUrl, card });
  analytics.trackShare('highlight_card', mode, res.status);
  showHighlightToast(res.message, res.status === 'error');
});

highlightDownloadBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
highlightDownloadBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!activeHighlightPayload) return;
  const { dataUrl, card, mode } = activeHighlightPayload;
  const ok = triggerPngDownload(dataUrl, `orbit-snap-score-${card.score}.png`);
  analytics.trackShare('highlight_card', mode, ok ? 'downloaded' : 'error');
  showHighlightToast(
    ok ? 'Highlight card PNG saved!' : 'Could not save PNG on this device.',
    !ok
  );
});

highlightCopyBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
highlightCopyBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (!activeHighlightPayload) return;
  const { card, mode } = activeHighlightPayload;
  const res = await deliverShareOrCopy(
    {
      title: card.shareTitle,
      text: card.shareText,
      url: card.shareUrl,
      clipboardText: card.shareText,
      copiedMessage: card.hasChallengeLink ? 'Ghost challenge link copied!' : 'Share link copied!',
    },
    { share: undefined, nativeShare: undefined }
  );
  analytics.trackShare(card.hasChallengeLink ? 'challenge_link' : 'score_card', mode, res.status);
  showHighlightToast(res.message, res.status === 'error');
});

// Snap Replay controls (explicit user-initiated playback, replay again, share card access & close)
replayBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
replayBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  openSnapReplayModal();
});

snapReplayOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
snapReplayOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === snapReplayOverlay) closeSnapReplayModal();
});

replayCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
replayCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeSnapReplayModal();
});

replayDoneBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
replayDoneBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeSnapReplayModal();
});

replayAgainBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
replayAgainBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  snapReplayPlayer.restart();
  replayProgressFill.style.width = '0%';
  replayStatusPill.textContent = prefersReducedMotion() ? 'REDUCED MOTION' : 'PLAYING';
  replayStatusPill.classList.remove('slowmo');
});

replayShareCardBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
replayShareCardBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeSnapReplayModal();
  openHighlightCardModal();
});

challengeInviteDismissBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeInviteDismissBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const keptActiveRun = challengeInvitePausedActiveRun;
  dismissChallengeInvite();
  if (keptActiveRun) {
    showGlobalToast('Current run kept — tap resume when ready.');
  }
});

// Analytics Dashboard handlers
analyticsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
analyticsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if(qaToolsEnabled)setActiveModal('analytics');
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

// Settings Gear & Polished Settings Modal handlers
settingsBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
settingsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (engine.phase === 'playing') return;
  setActiveModal('settings');
});

settingsCloseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
settingsCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setActiveModal('none');
});

settingsOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
settingsOverlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === settingsOverlay) setActiveModal('none');
});

settingsSoundBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextMuted = !sound.isMuted();
  sound.setMuted(nextMuted);
  engine.setMuted(nextMuted);
  if (!nextMuted) sound.unlock();
  renderSettingsModal();
});

settingsMusicBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextMusicMuted = !sound.isMusicMuted();
  sound.setMusicMuted(nextMusicMuted);
  engine.setMusicMuted(nextMusicMuted);
  if (!nextMusicMuted && !sound.isMuted()) sound.unlock();
  renderSettingsModal();
});

settingsHapticsBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = engine.setHapticsEnabled(!engine.stats.hapticsEnabled);
  haptics.setEnabled(next);
  if (next) haptics.trigger('snap');
  renderSettingsModal();
});

settingsPbBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = !engine.stats.pbCuesAudioHaptics;
  engine.setPbCuesAudioHaptics(next);
  sound.setPbCuesEnabled(next);
  renderSettingsModal();
});

settingsNicknameSave.addEventListener('click', (e) => {
  e.stopPropagation();
  const saved = engine.setGuestNickname(settingsNicknameInput.value);
  settingsNicknameInput.value = saved;
  guestNicknameInput.value = saved;
  renderSettingsModal();
  renderHomeProgressSummary();
  showSettingsToast(saved ? `Display name saved: ${saved}` : 'Display name cleared');
});

settingsCountrySelect.addEventListener('change', (e) => {
  e.stopPropagation();
  const saved = engine.setCountryCode(settingsCountrySelect.value);
  settingsCountrySelect.value = saved;
  guestCountrySelect.value = saved;
  renderSettingsModal();
  renderHomeProgressSummary();
  showSettingsToast(saved ? `Country set to ${saved}` : 'Country cleared (Private)');
});

settingsSigninBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.signIn();
  renderSettingsModal();
  showSettingsToast(res.message, !res.ok);
});

settingsBackupBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.syncOrCheckConflict();
  renderSettingsModal();
  showSettingsToast(res.message, !res.ok);
});

settingsRestoreBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const res = await cloudManager.restoreFromCloud();
  renderSettingsModal();
  showSettingsToast(res.message, !res.ok);
});

settingsSignoutBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  await cloudManager.signOut();
  renderSettingsModal();
  showSettingsToast('Signed out. Your local progress stays safely on this device.');
});

// First-launch Welcome overlay handlers (blocks tap-through; cancellation/failure stays on Welcome)
welcomeOverlay.addEventListener('pointerdown', (e) => e.stopPropagation());
welcomeOverlay.addEventListener('click', (e) => e.stopPropagation());

welcomeGuestBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
welcomeGuestBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (welcomeBusy) return;
  sound.unlock();
  engine.setWelcomeChoice('guest');
  setWelcomeStatus(null);
  setWelcomeVisible(false);
  renderHomeProgressSummary();
  showGlobalToast('Playing offline as Guest');
});

welcomeGoogleBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
welcomeGoogleBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (welcomeBusy) return;
  sound.unlock();
  welcomeBusy = true;
  welcomeGoogleBtn.disabled = true;
  welcomeGuestBtn.disabled = true;
  welcomeGoogleBtn.textContent = 'SIGNING IN...';
  setWelcomeStatus('Connecting to Google...', false);

  const outcome = await runWelcomeGoogleSignIn({
    cloudManager,
    markWelcomeCompleted: (choice) => engine.setWelcomeChoice(choice),
  });

  welcomeBusy = false;
  welcomeGoogleBtn.disabled = false;
  welcomeGuestBtn.disabled = false;
  welcomeGoogleBtn.textContent = 'CONTINUE WITH GOOGLE';

  if (outcome.outcome === 'stay_on_welcome') {
    setWelcomeStatus(outcome.message, true);
    return;
  }

  setWelcomeStatus(null);
  setWelcomeVisible(false);
  renderHomeProgressSummary();
  showGlobalToast(outcome.message, Boolean(outcome.outcome === 'close_to_home' && outcome.isError));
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

// Challenge a Friend with Ghost button (canonical public URL only; zero localhost/preview leakage; full intact token)
challengeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
challengeBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  if (snap.runAssisted || snap.revivesUsed > 0) {
    showShareFeedback('Ghost links require an unassisted run.', 'warn');
    return;
  }
  const safeName = sanitizeChallengerName(engine.stats.guestNickname);
  const token = encodeChallengeToken({
    seed: snap.runSeed,
    challengerName: safeName,
    score: snap.score,
    timeline: engine.runGhostTimeline,
  });
  const invitation = formatChallengeInvitation({
    token,
    challengerName: safeName,
    score: snap.score,
    round: snap.tier + 1,
    counterToName: snap.mode === 'challenge' ? snap.challenge?.challengerName : undefined,
  });

  const result = await deliverShareOrCopy({
    title: invitation.title,
    text: invitation.text,
    url: invitation.url,
    dialogTitle: 'Challenge a Friend',
    clipboardText: invitation.clipboardText,
    copiedMessage: 'Ghost challenge link copied!',
    sharedMessage: 'Ghost challenge shared!',
  });

  analytics.trackShare('challenge_link', snap.mode, result.status);
  showShareFeedback(
    result.message,
    result.status === 'error' ? 'warn' : result.status === 'cancelled' ? 'muted' : 'ok'
  );
});

// Share Score Wordle card button (canonical public URL only; never window.location.href or localhost)
shareBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
shareBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  const cardWithUrl = engine.exploring ? 'Orbit Snap Expedition · '+route[engine.flightStop][0]+' · '+snap.score+' points\n\n'+CANONICAL_PUBLIC_URL : formatShareCard(snap);
  const shareTextOnly = cardWithUrl.endsWith(`\n\n${CANONICAL_PUBLIC_URL}`)
    ? cardWithUrl.slice(0, -(`\n\n${CANONICAL_PUBLIC_URL}`).length)
    : cardWithUrl;
  const title =
    snap.mode === 'daily' ? `Orbit Snap Daily ${snap.dailyDate}` : 'Orbit Snap';

  const result = await deliverShareOrCopy({
    title,
    text: shareTextOnly,
    url: CANONICAL_PUBLIC_URL,
    dialogTitle: 'Share Orbit Snap Score',
    clipboardText: cardWithUrl,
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
  if (inTransit) return;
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
    } else if (e.code === 'Enter' && activeEl === settingsNicknameInput) {
      e.preventDefault();
      settingsNicknameSave.click();
    }
    return;
  }

  if (e.code === 'Escape') {
    if (syncConflictOpen) {
      e.preventDefault();
      void cloudManager.resolveConflict('cancel');
      return;
    }
    if (welcomeOpen) {
      e.preventDefault();
      if (!welcomeBusy) {
        setWelcomeStatus('Choose Continue with Google or Play as Guest to enter the game.', false);
      }
      return;
    }
    if (simAdOpen) {
      e.preventDefault();
      const sid = simAdSessionId;
      closeSimulatedAdModal();
      if (sid) simAds.cancel(sid);
      return;
    }
    if (highlightCardOpen) {
      e.preventDefault();
      closeHighlightCardModal();
      return;
    }
    if (snapReplayOpen) {
      e.preventDefault();
      closeSnapReplayModal();
      return;
    }
    if (challengeInviteOpen) {
      e.preventDefault();
      dismissChallengeInvite();
      return;
    }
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
  if (isSecondChanceActive()) {
    // Prevent hidden keyboard retry shortcuts on Second Chance; native focused button activation still works
    return;
  }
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
      if (e.code === 'Space' && activeEl?.tagName !== 'BUTTON') {
        e.preventDefault();
        return;
      }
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

// The mobile keyboard can resize the WebView on every animation frame.
// Keep the canvas stable behind the input, then measure once after it closes.
let resizePending = 0;
function queueGameResize() {
  window.clearTimeout(resizePending);
  resizePending = window.setTimeout(() => {
    if (document.activeElement !== challengeLinkInput) renderer.resize();
  }, 120);
}
challengeLinkInput.addEventListener('blur', queueGameResize);
window.addEventListener('resize', queueGameResize);
window.addEventListener('orientationchange', () => {
  window.setTimeout(() => renderer.resize(), 100);
});

// Backgrounding, interruptions, and resume (Web + Capacitor Native Android/iOS)
let appInBackground = false;
function handleAppBackground(): void {
  if (appInBackground) return;
  appInBackground = true;
  if (engine.phase === 'playing' && !engine.paused) {
    engine.pause();
  }
  frameDriver.onBackground();
  sound.setPaused(true);
  analytics.pauseSession();
}

function handleAppForeground(): void {
  if (!appInBackground || document.hidden) return;
  appInBackground = false;
  void reconnectAccount();
  frameDriver.onForeground();
  analytics.resumeSession();
  if (!engine.paused && !frameDriver.isAdSuspended()) {
    sound.setPaused(false);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) handleAppBackground();
  else handleAppForeground();
});

window.addEventListener('blur', () => {
  handleAppBackground();
});

window.addEventListener('focus', () => {
  if (!document.hidden) handleAppForeground();
});

window.addEventListener('pageshow', () => {
  if (!document.hidden) handleAppForeground();
});

document.addEventListener('freeze', () => {
  handleAppBackground();
});

window.addEventListener('pagehide', () => {
  handleAppBackground();
  analytics.flushSession();
});

let sessionPending:Promise<void>|null=null;
let lastAccountNotice='';
function reconnectAccount(){
  if(!isNativeApp() || !cloudAdapter.isConfigured())return;
  if(sessionPending)return sessionPending;
  sessionPending=cloudAdapter.restoreSession().then(()=>{
    cloudManager.reflectSession(cloudAdapter.sessionNotice);
    if(cloudAdapter.sessionNotice && lastAccountNotice!==cloudAdapter.sessionNotice){
      showGlobalToast(cloudAdapter.sessionNotice,true);
    }
    lastAccountNotice=cloudAdapter.sessionNotice;
    if(activeModal==='records')renderRecordsModal();
  }).finally(()=>{sessionPending=null});
  return sessionPending;
}
// Initial UI sync
syncAudioIcons();
syncUI(engine.getSnapshot());
renderCloudPanel();
renderSettingsCloudSection();

// First-launch Welcome on Firebase-configured native Android ONLY (unconfigured web remains instant guest).
// Evaluated BEFORE deep-link/URL parsing so incoming cold-launch challenge links queue cleanly behind Welcome.
if (
  shouldShowFirstLaunchWelcome({
    cloudConfigured: cloudAdapter.isConfigured(),
    isNativePlatform: isNativeApp(),
    welcomeChoiceCompleted: engine.stats.welcomeChoiceCompleted,
  })
) {
  setWelcomeVisible(true);
}

void reconnectAccount();
window.addEventListener('online',reconnectAccount);
if(isNativeApp()) window.setInterval(()=>{if(!document.hidden)void reconnectAccount()},60000);

initNativeBridge({
  onBackground: handleAppBackground,
  onForeground: handleAppForeground,
  onDeepLink: (url) => {
    handleIncomingChallenge(url, 'deep_link');
  },
  onBackButton: () => {
    if (syncConflictOpen) {
      void cloudManager.resolveConflict('cancel');
      return true;
    }
    if (welcomeOpen) {
      if (!welcomeBusy) {
        setWelcomeStatus('Choose Continue with Google or Play as Guest to enter the game.', false);
      }
      return true;
    }
    if (simAdOpen) {
      const sid = simAdSessionId;
      closeSimulatedAdModal();
      if (sid) simAds.cancel(sid);
      return true;
    }
    if (highlightCardOpen) {
      closeHighlightCardModal();
      return true;
    }
    if (snapReplayOpen) {
      closeSnapReplayModal();
      return true;
    }
    if (challengeInviteOpen) {
      dismissChallengeInvite();
      return true;
    }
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
      if (isSecondChanceActive()) {
        secondChanceDismissedForCrash = true;
        secondChanceActionLocked = false;
        syncUI(engine.getSnapshot());
        return true;
      }
      engine.resetWorld('title');
      return true;
    }
    return false;
  },
});

// Check URL query/path params on startup (?challenge=..., /challenge/..., or ?analytics=1)
handleIncomingChallenge(window.location.href, 'url');
// Register PWA Service Worker in production web builds (skip inside Capacitor native shell)
if (!nativeAdsBeta && !captureGuest && 'serviceWorker' in navigator && import.meta.env.PROD && window.location.protocol !== 'capacitor:') {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Main adaptive 60fps+ requestAnimationFrame loop (single-handle lifecycle & bounded beta substeps)
let lastAimHintKey = '';
let frameStartPhase = engine.phase;
let frameStartCountingDown = false;

frameDriver.start({
  onValidFrameDtMs: (dtMs) => {
    // Adaptive quality monitor for low-end & mid-range Android devices (never polluted by ad/resume gaps)
    if (perfMonitor.recordFrame(dtMs, engine.phase === 'playing' && !engine.paused && engine.reviveCountdown <= 0)) {
      const nextProfile = perfMonitor.getProfile();
      renderer.setQualityProfile(nextProfile);
      engine.setPerformanceProfile(nextProfile.maxParticles, nextProfile.particleScale);
    }
  },
  beforeSteps: () => {
    frameStartPhase = engine.phase;
    frameStartCountingDown = engine.reviveCountdown > 0;
  },
  step: (subDt) => {
    engine.update(subDt);
    snapReplayRecorder.sample(engine);
  },
  canContinueSubstep: () => {
    // Never substep past crash, pause, phase exit, or 3s revive countdown transition
    if (engine.paused) return false;
    if (engine.phase !== frameStartPhase) return false;
    if ((engine.reviveCountdown > 0) !== frameStartCountingDown) return false;
    return true;
  },
  render: (now, dt) => {
    sound.destination = engine.exploring ? (inTransit ? voyage(engine.stats.expeditionJumps).index : engine.flightStop) : -1;
    renderer.render(engine);

    if (snapReplayOpen && snapReplayCtx) {
      const replayState = snapReplayPlayer.step(dt);
      if (replayState) {
        renderSnapReplayFrame(
          snapReplayCtx,
          snapReplayCanvas.width,
          snapReplayCanvas.height,
          replayState
        );
        replayProgressFill.style.width = `${Math.round(replayState.progress * 100)}%`;
        if (replayState.finished) {
          replayStatusPill.textContent = 'REPLAY COMPLETE';
          replayStatusPill.classList.remove('slowmo');
        } else if (replayState.reducedMotion) {
          replayStatusPill.textContent = 'REDUCED MOTION';
          replayStatusPill.classList.remove('slowmo');
        } else if (replayState.inSlowMo) {
          replayStatusPill.textContent = 'SLOW-MO PEAK';
          replayStatusPill.classList.add('slowmo');
        } else {
          replayStatusPill.textContent = 'PLAYING';
          replayStatusPill.classList.remove('slowmo');
        }
      }
    }

    if (activeModal === 'shop' && shopPreviewCtx) {
      renderShopPreviewFrame(
        shopPreviewCtx,
        shopPreviewCanvas.width,
        shopPreviewCanvas.height,
        now / 1000,
        previewOrbId,
        previewTrailId,
        previewTrailColorId,
        engine.stats.selectedAura
      );
    }

    // Sync live green aim pill text ONLY during initial onboarding run (never repeats after completion)
    const aimInfo = engine.getAimAssistInfo();
    if (aimInfo.active && !engine.paused) {
      const aligned = aimInfo.aligned;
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
  },
});

