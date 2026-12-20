import './styles.css';
import { SoundEngine } from './game/audio';
import { ORB_SKINS, SHOP_AUDIO_THEMES, SHOP_TRAILS } from './game/constants';
import { OrbitSnapEngine } from './game/engine';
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
const hudScore = mustGet<HTMLDivElement>('hud-score');
const hudPacePill = mustGet<HTMLDivElement>('hud-pace-pill');
const hudStreakPill = mustGet<HTMLDivElement>('hud-streak-pill');
const hudStreakText = mustGet<HTMLSpanElement>('hud-streak-text');
const aimHint = mustGet<HTMLDivElement>('aim-hint');
const tierBanner = mustGet<HTMLDivElement>('tier-banner');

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
const modeEndlessBtn = mustGet<HTMLButtonElement>('mode-endless-btn');
const modeDailyBtn = mustGet<HTMLButtonElement>('mode-daily-btn');
const shopOpenBtn = mustGet<HTMLButtonElement>('shop-open-btn');
const skinBar = mustGet<HTMLDivElement>('skin-bar');
const skinHint = mustGet<HTMLParagraphElement>('skin-hint');

const shopOverlay = mustGet<HTMLElement>('shop-overlay');
const shopCloseBtn = mustGet<HTMLButtonElement>('shop-close-btn');
const shopShardsEl = mustGet<HTMLSpanElement>('shop-shards');
const shopToast = mustGet<HTMLParagraphElement>('shop-toast');
const shopTrailsList = mustGet<HTMLDivElement>('shop-trails-list');
const shopAudioList = mustGet<HTMLDivElement>('shop-audio-list');

const gameoverOverlay = mustGet<HTMLElement>('gameover-overlay');
const failReasonEl = mustGet<HTMLParagraphElement>('fail-reason');
const finalScoreEl = mustGet<HTMLDivElement>('final-score');
const newBestTag = mustGet<HTMLDivElement>('new-best-tag');
const medalRow = mustGet<HTMLDivElement>('medal-row');
const medalBadge = mustGet<HTMLSpanElement>('medal-badge');
const medalLabel = mustGet<HTMLSpanElement>('medal-label');
const finalBestEl = mustGet<HTMLSpanElement>('final-best');
const finalStreakEl = mustGet<HTMLSpanElement>('final-streak');
const finalShardsEl = mustGet<HTMLSpanElement>('final-shards');
const finalRunShardsEl = mustGet<HTMLSpanElement>('final-run-shards');
const shotStripWrap = mustGet<HTMLDivElement>('shot-strip-wrap');
const shotStripLabel = mustGet<HTMLSpanElement>('shot-strip-label');
const shotStripCount = mustGet<HTMLSpanElement>('shot-strip-count');
const shotStripEl = mustGet<HTMLDivElement>('shot-strip');
const retryBtn = mustGet<HTMLButtonElement>('retry-btn');
const shareBtn = mustGet<HTMLButtonElement>('share-btn');
const menuBtn = mustGet<HTMLButtonElement>('menu-btn');
const shareToast = mustGet<HTMLParagraphElement>('share-toast');

const engine = new OrbitSnapEngine();
const renderer = new OrbitSnapRenderer(canvas);
const sound = new SoundEngine(
  engine.stats.muted,
  engine.stats.musicMuted,
  engine.stats.selectedAudioTheme
);

let lastDisplayedScore = -1;
let lastDisplayedShards = -1;
let scorePopTimeout: number | null = null;
let shardPopTimeout: number | null = null;
let tierBannerTimeout: number | null = null;
let skinHintTimeout: number | null = null;
let shopToastTimeout: number | null = null;
let shopOpen = false;

const FAIL_LABELS: Record<FailReason, string> = {
  missed: 'LOST IN SPACE',
  blocker: 'BLOCKER IMPACT',
  decay: 'ORBIT COLLAPSED',
  laser: 'LASER IMPACT',
  gravity: 'PULLED INTO VOID',
};

const MEDAL_LABELS: Record<Exclude<MedalTier, 'none'>, string> = {
  bronze: 'BRONZE MEDAL',
  silver: 'SILVER MEDAL',
  gold: 'GOLD MEDAL',
  prism: 'PRISM MEDAL',
};

function syncAudioIcons(): void {
  const muted = sound.isMuted();
  const musicOff = muted || sound.isMusicMuted();
  iconSoundOn.classList.toggle('hidden', muted);
  iconSoundOff.classList.toggle('hidden', !muted);
  muteBtn.setAttribute('aria-pressed', String(muted));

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

function setShopOpen(open: boolean): void {
  shopOpen = open;
  shopOverlay.classList.toggle('hidden', !open);
  if (open) {
    shopToast.classList.add('hidden');
    renderShopModal();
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

  // Always show active skin's perk (or Daily fair-play notice) below the skin bar
  if (skinHintTimeout === null) {
    skinHint.textContent =
      engine.mode === 'daily'
        ? `DAILY FAIR PLAY: ${activeSkin.name} visuals • neutral physics`
        : `${activeSkin.perkTitle}: ${activeSkin.perkDesc}`;
    skinHint.classList.remove('hidden');
  }
}

function syncUI(snap: GameSnapshot): void {
  const activeBest = snap.mode === 'daily' ? snap.dailyBestScore : snap.bestScore;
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

  // Live Ghost Racer pace split indicator
  if (snap.phase === 'playing' && snap.paceDelta !== null && snap.paceLabel) {
    hudPacePill.textContent = snap.paceLabel;
    hudPacePill.classList.remove('hidden');
    hudPacePill.classList.toggle('ahead', snap.paceDelta >= -0.05);
    hudPacePill.classList.toggle('behind', snap.paceDelta < -0.05);
  } else {
    hudPacePill.classList.add('hidden');
  }

  // Onboarding micro-hint on ring 0 only
  aimHint.classList.toggle('hidden', !(snap.phase === 'playing' && snap.score === 0));

  // Round pill
  if (snap.phase === 'playing') {
    hudTierPill.classList.remove('hidden');
    hudTierPill.classList.toggle('elevated', snap.tier >= 1);
    hudTierText.textContent = `R${snap.tier + 1}`;
  } else {
    hudTierPill.classList.add('hidden');
    tierBanner.classList.add('hidden');
  }

  // Streak / Fever / Shield pill (visible even at streak 0 when starting Shield is active)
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

  if (activeBest > 0) {
    titleBestBadge.classList.remove('hidden');
    titleBestLabel.textContent = snap.mode === 'daily' ? `DAILY BEST (${snap.dailyDate})` : 'BEST SCORE';
    titleBestValue.textContent = String(activeBest);
  } else {
    titleBestBadge.classList.add('hidden');
  }

  // Game over screen
  gameoverOverlay.classList.toggle('hidden', snap.phase !== 'gameover');
  if (snap.phase === 'gameover') {
    failReasonEl.textContent = snap.failReason ? FAIL_LABELS[snap.failReason] : 'RUN ENDED';
    finalScoreEl.textContent = String(snap.score);
    finalBestEl.textContent = String(activeBest);
    finalStreakEl.textContent = String(snap.maxRunStreak);
    finalShardsEl.textContent = `◆ ${snap.shards}`;
    if (snap.runShards > 0) {
      finalRunShardsEl.textContent = `+${snap.runShards} run`;
      finalRunShardsEl.classList.remove('hidden');
    } else {
      finalRunShardsEl.classList.add('hidden');
    }
    newBestTag.textContent = snap.mode === 'daily' ? '★ NEW DAILY BEST ★' : '★ NEW BEST ★';
    newBestTag.classList.toggle('hidden', !snap.isNewBest);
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
        snap.mode === 'daily' ? `DAILY ${snap.dailyDate}` : 'RUN LOG';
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

function triggerHaptic(pattern: number | number[]): void {
  if (sound.isMuted()) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported browsers
  }
}

engine.onEvent((event) => {
  sound.handleEvent(event);
  if (event.type === 'perfect' || event.type === 'graze') triggerHaptic(12);
  else if (
    event.type === 'feverStart' ||
    event.type === 'newBest' ||
    event.type === 'tierUp' ||
    event.type === 'warp'
  ) {
    triggerHaptic([14, 30, 22]);
  } else if (event.type === 'crash') triggerHaptic(38);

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
function onPrimaryAction(): void {
  if (shopOpen) return;
  sound.unlock();
  engine.handleTap();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  onPrimaryAction();
});

// Allow tapping anywhere on the gameover backdrop (outside buttons) to retry fast
gameoverOverlay.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  e.preventDefault();
  onPrimaryAction();
});

retryBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  onPrimaryAction();
});

musicBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});

musicBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextMusicMuted = !sound.isMusicMuted();
  sound.setMusicMuted(nextMusicMuted);
  engine.setMusicMuted(nextMusicMuted);
  if (!nextMusicMuted && !sound.isMuted()) sound.unlock();
  syncAudioIcons();
});

muteBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});

muteBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextMuted = !sound.isMuted();
  sound.setMuted(nextMuted);
  engine.setMuted(nextMuted);
  if (!nextMuted) sound.unlock();
  syncAudioIcons();
});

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
  if (e.target === shopOverlay) {
    setShopOpen(false);
  }
});

menuBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  engine.resetWorld('title');
});

shareBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});

shareBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const snap = engine.getSnapshot();
  const text = formatShareCard(snap);
  const title =
    snap.mode === 'daily' ? `Orbit Snap Daily ${snap.dailyDate}` : 'Orbit Snap';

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
  if (e.code === 'Escape' && shopOpen) {
    e.preventDefault();
    setShopOpen(false);
    return;
  }
  if (shopOpen) return;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'Enter') {
    e.preventDefault();
    onPrimaryAction();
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

// Initial UI sync
syncAudioIcons();
syncUI(engine.getSnapshot());

// Register PWA Service Worker in production builds
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Main 60-120fps requestAnimationFrame loop
let lastFrameTime = performance.now();

document.addEventListener('visibilitychange', () => {
  sound.setPaused(document.hidden);
  if (!document.hidden) {
    lastFrameTime = performance.now();
  }
});

function frame(now: number): void {
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  engine.update(dt);
  renderer.render(engine);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
