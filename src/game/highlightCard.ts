import {
  CANONICAL_PUBLIC_URL,
  CHALLENGE_WEB_ORIGIN,
  formatChallengeInvitation,
  formatChallengeResultGap,
  sanitizeChallengerName,
} from './challenge';
import {
  SHOT_EMOJI,
  type NativeShareImageRequest,
  type NativeSharePluginResult,
  type ShareOutcomeStatus,
  type ShareResult,
} from './share';
import type { GameSnapshot, MedalTier, ShotOutcome } from './types';

export const HIGHLIGHT_CARD_WIDTH = 720;
export const HIGHLIGHT_CARD_HEIGHT = 960;

export interface HighlightCardData {
  modeBadge: string;
  nickname: string;
  score: number;
  round: number;
  bestMoment: string;
  shotSummary: string;
  shotRow: readonly ShotOutcome[];
  challengeHeadline: string;
  canonicalDomainLabel: string;
  shareTitle: string;
  shareText: string;
  shareUrl: string;
  hasChallengeLink: boolean;
}

const MEDAL_MOMENT_LABEL: Record<Exclude<MedalTier, 'none'>, string> = {
  bronze: 'BRONZE MEDAL RUN',
  silver: 'SILVER MEDAL RUN',
  gold: 'GOLD MEDAL RUN',
  prism: 'PRISM MEDAL RUN',
};

/** Selects the single clearest, most authentic highlight moment from the completed run */
export function selectBestMoment(snap: GameSnapshot): string {
  if (snap.mode === 'challenge' && snap.challenge && snap.challengeOutcome) {
    const gap = formatChallengeResultGap(snap.score, snap.challenge);
    if (gap.outcome === 'win') return `🏆 ${gap.gapText}`;
    if (gap.outcome === 'tie') return `🤝 ${gap.gapText}`;
    return `⚔️ ${gap.gapText}`;
  }
  if (snap.isNewBest && snap.revivesUsed === 0 && snap.score > 0) {
    return snap.mode === 'daily' ? '★ NEW DAILY PERSONAL BEST' : '★ NEW PERSONAL BEST';
  }
  if (snap.maxRunStreak >= 3) {
    return `🔥 ${snap.maxRunStreak}× PERFECT STREAK`;
  }
  if (snap.shotHistory.includes('turbo')) {
    return '⚡ TURBO / WARP LAUNCH';
  }
  if (snap.shotHistory.includes('graze')) {
    return '✨ BULLET-TIME GRAZE';
  }
  if (snap.medal !== 'none') {
    return `🏅 ${MEDAL_MOMENT_LABEL[snap.medal]}`;
  }
  const perfectCount = snap.shotHistory.filter((s) => s === 'perfect').length;
  if (perfectCount > 0) {
    return `🟣 ${perfectCount} PERFECT ${perfectCount === 1 ? 'SNAP' : 'SNAPS'}`;
  }
  return `ROUND ${snap.tier + 1} ASCENT`;
}

/**
 * Builds privacy-safe metadata for the PNG Highlight Card.
 * Includes sanitized nickname ONLY (never emails, profile IDs, or internal UIDs)
 * and canonical https://orbit-snap-nine.vercel.app links only.
 */
export function buildHighlightCardData(params: {
  snap: GameSnapshot;
  rawNickname?: string;
  challengeToken?: string | null;
}): HighlightCardData {
  const { snap, rawNickname, challengeToken } = params;
  const sanitized = sanitizeChallengerName(rawNickname);
  const nickname =
    sanitized === 'RIVAL' || sanitized.toUpperCase() === 'FRIEND' ? 'PILOT' : sanitized;
  const round = Math.max(1, snap.tier + 1);
  const modeBadge =
    snap.mode === 'daily'
      ? `DAILY • ${snap.dailyDate}`
      : snap.mode === 'challenge' && snap.challenge
        ? `GHOST RACE • VS ${sanitizeChallengerName(snap.challenge.challengerName)}`
        : 'ENDLESS ORBIT';

  const bestMoment = selectBestMoment(snap);
  const visibleShots = snap.shotHistory.slice(-12);
  const shotSummary =
    visibleShots.length > 0 ? visibleShots.map((s) => SHOT_EMOJI[s]).join(' ') : '';

  const canChallenge =
    Boolean(challengeToken) && snap.score > 0 && !snap.runAssisted && snap.revivesUsed === 0;

  if (canChallenge && challengeToken) {
    const invitation = formatChallengeInvitation({
      token: challengeToken,
      challengerName: nickname === 'PILOT' ? undefined : nickname,
      score: snap.score,
      round,
      counterToName: snap.mode === 'challenge' ? snap.challenge?.challengerName : undefined,
    });
    return {
      modeBadge,
      nickname,
      score: snap.score,
      round,
      bestMoment,
      shotSummary,
      shotRow: visibleShots,
      challengeHeadline: 'BEAT MY GHOST ON THE EXACT SAME ORBITS',
      canonicalDomainLabel: CHALLENGE_WEB_ORIGIN.replace(/^https?:\/\//, ''),
      shareTitle: invitation.title,
      shareText: invitation.clipboardText,
      shareUrl: invitation.url,
      hasChallengeLink: true,
    };
  }

  const shareText = `Orbit Snap • Score ${snap.score} (Round ${round}) • ${bestMoment}\nPlay free:\n${CANONICAL_PUBLIC_URL}`;
  return {
    modeBadge,
    nickname,
    score: snap.score,
    round,
    bestMoment,
    shotSummary,
    shotRow: visibleShots,
    challengeHeadline: 'TAP TO SLINGSHOT ACROSS NEON ORBITS',
    canonicalDomainLabel: CHALLENGE_WEB_ORIGIN.replace(/^https?:\/\//, ''),
    shareTitle: `Orbit Snap (${snap.score} pts • Round ${round})`,
    shareText,
    shareUrl: CANONICAL_PUBLIC_URL,
    hasChallengeLink: false,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

const SHOT_DOT_COLOR: Record<ShotOutcome, string> = {
  perfect: '#d966ff',
  snap: '#38f2ff',
  turbo: '#ffe156',
  graze: '#7bf1a8',
  crash: '#ff4d6d',
};

/**
 * Renders a tasteful high-contrast neon Orbit Snap highlight card to an offscreen canvas
 * and exports a PNG data URL (720×960 portrait). Works 100% offline.
 */
export function renderHighlightCardPng(data: HighlightCardData): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = HIGHLIGHT_CARD_WIDTH;
  canvas.height = HIGHLIGHT_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const W = HIGHLIGHT_CARD_WIDTH;
  const H = HIGHLIGHT_CARD_HEIGHT;

  // 1. Deep-space backdrop with tasteful cyan/fuchsia ambient nebula
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#070b22');
  bg.addColorStop(0.52, '#050817');
  bg.addColorStop(1, '#120829');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const cyanNebula = ctx.createRadialGradient(130, 780, 20, 130, 780, 360);
  cyanNebula.addColorStop(0, 'rgba(56, 242, 255, 0.22)');
  cyanNebula.addColorStop(1, 'rgba(56, 242, 255, 0)');
  ctx.fillStyle = cyanNebula;
  ctx.fillRect(0, 0, W, H);

  const pinkNebula = ctx.createRadialGradient(590, 180, 20, 590, 180, 340);
  pinkNebula.addColorStop(0, 'rgba(255, 62, 242, 0.24)');
  pinkNebula.addColorStop(1, 'rgba(255, 62, 242, 0)');
  ctx.fillStyle = pinkNebula;
  ctx.fillRect(0, 0, W, H);

  // Subtle deterministic starfield
  ctx.fillStyle = 'rgba(230, 244, 255, 0.55)';
  for (let i = 0; i < 42; i++) {
    const sx = ((i * 197 + 53) % (W - 40)) + 20;
    const sy = ((i * 313 + 89) % (H - 40)) + 20;
    const sr = i % 5 === 0 ? 2.1 : 1.25;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Outer glass card frame
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 38);
  ctx.fillStyle = 'rgba(10, 15, 38, 0.72)';
  ctx.fill();
  const borderGrad = ctx.createLinearGradient(36, 36, W - 36, H - 36);
  borderGrad.addColorStop(0, 'rgba(56, 242, 255, 0.68)');
  borderGrad.addColorStop(0.5, 'rgba(170, 110, 255, 0.42)');
  borderGrad.addColorStop(1, 'rgba(255, 62, 242, 0.72)');
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 3;
  ctx.stroke();

  // 3. Brand header + diagonal orbit emblem (top left)
  ctx.save();
  ctx.translate(92, 102);
  ctx.strokeStyle = '#38f2ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-14, 14, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ff3ef2';
  ctx.beginPath();
  ctx.arc(16, -14, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-10, 10);
  ctx.quadraticCurveTo(2, -2, 14, -12);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(4, -3, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px "Inter", system-ui, -apple-system, sans-serif';
  ctx.fillText('ORBIT', 138, 103);
  ctx.fillStyle = '#38f2ff';
  ctx.fillText('SNAP', 250, 103);

  // Mode badge pill (top right)
  ctx.font = '800 17px "Inter", system-ui, sans-serif';
  const badgeMetrics = ctx.measureText(data.modeBadge);
  const badgeW = Math.min(270, Math.max(130, badgeMetrics.width + 34));
  drawRoundedRect(ctx, W - 68 - badgeW, 82, badgeW, 40, 20);
  ctx.fillStyle = 'rgba(255, 62, 242, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 79, 216, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#ffd6f8';
  ctx.textAlign = 'center';
  ctx.fillText(data.modeBadge, W - 68 - badgeW / 2, 103, badgeW - 20);

  // 4. Hero Score Ring Showcase
  const cx = W / 2;
  const cy = 368;
  const ringGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 175);
  ringGrad.addColorStop(0, 'rgba(56, 242, 255, 0.16)');
  ringGrad.addColorStop(0.65, 'rgba(255, 62, 242, 0.08)');
  ringGrad.addColorStop(1, 'rgba(56, 242, 255, 0)');
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 175, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 242, 255, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 136, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(255, 62, 242, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 156, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Bright orbiting accent dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx + 136 * Math.cos(-0.65), cy + 136 * Math.sin(-0.65), 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fa9d4';
  ctx.font = '800 20px "Inter", system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', cx, cy - 58);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 112px "Inter", system-ui, sans-serif';
  ctx.fillText(String(data.score), cx, cy + 14);

  ctx.fillStyle = '#38f2ff';
  ctx.font = '800 22px "Inter", system-ui, sans-serif';
  ctx.fillText(`ROUND ${data.round}`, cx, cy + 84);

  // 5. Pilot Nickname + Best Moment panel
  drawRoundedRect(ctx, 74, 558, W - 148, 172, 24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#8fa9d4';
  ctx.font = '800 17px "Inter", system-ui, sans-serif';
  ctx.fillText('PILOT', cx, 594);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px "Inter", system-ui, sans-serif';
  ctx.fillText(data.nickname.toUpperCase(), cx, 632, W - 190);

  // Highlight moment pill
  drawRoundedRect(ctx, 114, 666, W - 228, 46, 23);
  ctx.fillStyle = 'rgba(56, 242, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 242, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#e7fbff';
  ctx.font = '800 20px "Inter", system-ui, sans-serif';
  ctx.fillText(data.bestMoment, cx, 690, W - 260);

  // 6. Compact visual shot sequence strip (high-contrast neon orbs)
  if (data.shotRow.length > 0) {
    const count = data.shotRow.length;
    const spacing = 34;
    const startX = cx - ((count - 1) * spacing) / 2;
    const dotY = 770;
    for (let i = 0; i < count; i++) {
      const col = SHOT_DOT_COLOR[data.shotRow[i]];
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(startX + i * spacing, dotY, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 7. Challenge call-to-action + canonical domain footer (NO fake store URL, NO localhost)
  drawRoundedRect(ctx, 74, 808, W - 148, 86, 22);
  const ctaGrad = ctx.createLinearGradient(74, 808, W - 74, 894);
  ctaGrad.addColorStop(0, 'rgba(56, 242, 255, 0.22)');
  ctaGrad.addColorStop(1, 'rgba(255, 62, 242, 0.24)');
  ctx.fillStyle = ctaGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 18px "Inter", system-ui, sans-serif';
  ctx.fillText(data.challengeHeadline, cx, 839, W - 180);

  ctx.fillStyle = '#38f2ff';
  ctx.font = '700 20px "Inter", system-ui, sans-serif';
  ctx.fillText(data.canonicalDomainLabel, cx, 869);

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export interface HighlightCardShareCapabilities {
  nativeShareImage?: (req: NativeShareImageRequest) => Promise<NativeSharePluginResult>;
  shareFiles?: (data: ShareData) => Promise<void>;
  canShareFiles?: (data?: ShareData) => boolean;
  downloadPng?: (dataUrl: string, fileName: string) => boolean;
  writeClipboard?: (text: string) => Promise<void>;
}

interface CapacitorImageShareWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      OrbitSnapShare?: {
        shareImage?: (req: NativeShareImageRequest) => Promise<NativeSharePluginResult>;
      };
    };
  };
}

export function getNativeShareImageFn(): HighlightCardShareCapabilities['nativeShareImage'] | undefined {
  if (typeof window === 'undefined') return undefined;
  const cap = (window as CapacitorImageShareWindow).Capacitor;
  if (!cap?.isNativePlatform?.()) return undefined;
  const fn = cap.Plugins?.OrbitSnapShare?.shareImage;
  return typeof fn === 'function' ? fn.bind(cap.Plugins?.OrbitSnapShare) : undefined;
}

export function dataUrlToPngFile(dataUrl: string, fileName = 'orbit-snap-highlight.png'): File | null {
  if (typeof File === 'undefined') return null;
  const parts = dataUrl.split(',');
  if (parts.length !== 2) return null;
  try {
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], fileName, { type: 'image/png' });
  } catch {
    return null;
  }
}

export function triggerPngDownload(dataUrl: string, fileName = 'orbit-snap-highlight.png'): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

/**
 * User-initiated Highlight Card PNG share with honest cancellation and clean download/copy fallback:
 * - Native Android: invokes OrbitSnapShare.shareImage with PNG + full canonical challenge link.
 * - Web: uses Web Share Level 2 (`files: [File]`) when supported.
 * - Fallback: downloads PNG and copies the canonical challenge text/link to clipboard.
 */
export async function deliverHighlightCardShare(
  params: {
    dataUrl: string;
    card: HighlightCardData;
    fileName?: string;
  },
  caps?: HighlightCardShareCapabilities
): Promise<ShareResult> {
  const fileName = params.fileName ?? `orbit-snap-score-${params.card.score}.png`;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const nativeShareImageFn = caps?.nativeShareImage ?? getNativeShareImageFn();
  const shareFilesFn = caps?.shareFiles ?? (nav?.share ? nav.share.bind(nav) : undefined);
  const canShareFilesFn =
    caps?.canShareFiles ?? (nav?.canShare ? nav.canShare.bind(nav) : undefined);
  const downloadFn = caps?.downloadPng ?? triggerPngDownload;
  const writeClipboardFn =
    caps?.writeClipboard ??
    (nav?.clipboard?.writeText ? nav.clipboard.writeText.bind(nav.clipboard) : undefined);

  if (nativeShareImageFn) {
    try {
      const res = await nativeShareImageFn({
        base64Png: params.dataUrl,
        title: params.card.shareTitle,
        text: params.card.shareText,
        dialogTitle: 'Share Orbit Snap Highlight',
      });
      if (res?.status === 'cancelled') {
        return { status: 'cancelled', message: 'Share cancelled' };
      }
      return { status: 'shared', message: 'Highlight card shared!' };
    } catch {
      // Fall through gracefully to download / clipboard fallback
    }
  }

  if (shareFilesFn) {
    const pngFile = dataUrlToPngFile(params.dataUrl, fileName);
    if (pngFile) {
      const shareData: ShareData = {
        files: [pngFile],
        title: params.card.shareTitle,
        text: params.card.shareText,
      };
      const allowed = !canShareFilesFn || canShareFilesFn(shareData);
      if (allowed) {
        try {
          await shareFilesFn(shareData);
          return { status: 'shared', message: 'Highlight card shared!' };
        } catch (err) {
          const errName = (err as { name?: string } | null)?.name;
          if (errName === 'AbortError') {
            return { status: 'cancelled', message: 'Share cancelled' };
          }
        }
      }
    }
  }

  const downloaded = downloadFn(params.dataUrl, fileName);
  let copiedLink = false;
  if (writeClipboardFn) {
    try {
      await writeClipboardFn(params.card.shareText);
      copiedLink = true;
    } catch {
      copiedLink = false;
    }
  }

  if (downloaded) {
    const status: ShareOutcomeStatus = 'downloaded';
    return {
      status,
      message: copiedLink
        ? 'PNG saved & challenge link copied!'
        : 'Highlight card PNG saved!',
    };
  }
  if (copiedLink) {
    return { status: 'copied', message: 'Challenge link copied!' };
  }
  return {
    status: 'error',
    message: 'Could not share or save highlight card on this device.',
  };
}
