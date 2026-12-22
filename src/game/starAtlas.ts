/**
 * Orbit Snap Alpha 1.9.6 — Star Atlas (Collectible Neon Constellations)
 *
 * Purely derived from existing persisted lifetime `stats.totalPerfects` (ZERO save schema changes,
 * ZERO XP/shard grants, ZERO gameplay/physics/economy changes). Honors past stats immediately across
 * reloads and legacy saves.
 */

export interface ConstellationStar {
  readonly x: number; // 0..100 SVG viewBox coordinate
  readonly y: number; // 0..64 SVG viewBox coordinate
  readonly major?: boolean;
}

export interface ConstellationDef {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly accent: string;
  readonly startTotal: number;
  readonly targetTotal: number;
  readonly stars: readonly ConstellationStar[];
  readonly edges: readonly (readonly [number, number])[];
}

export const STAR_ATLAS_THRESHOLDS = [3, 8, 16, 30, 50, 80, 125, 200] as const;

export const STAR_ATLAS_CONSTELLATIONS: readonly ConstellationDef[] = [
  {
    id: 'lyra_spark',
    name: 'Lyra Spark',
    subtitle: 'First neon triad',
    accent: '#38f2ff',
    startTotal: 0,
    targetTotal: 3,
    stars: [
      { x: 20, y: 46 },
      { x: 52, y: 18, major: true },
      { x: 82, y: 38 },
    ],
    edges: [
      [0, 1],
      [1, 2],
    ],
  },
  {
    id: 'drift_crown',
    name: 'Drift Crown',
    subtitle: 'Orbital diadem',
    accent: '#a86bff',
    startTotal: 3,
    targetTotal: 8,
    stars: [
      { x: 14, y: 44 },
      { x: 30, y: 20 },
      { x: 50, y: 32, major: true },
      { x: 70, y: 18 },
      { x: 86, y: 44 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [0, 4],
    ],
  },
  {
    id: 'solar_kite',
    name: 'Solar Kite',
    subtitle: 'Radiant drift sail',
    accent: '#ffe156',
    startTotal: 8,
    targetTotal: 16,
    stars: [
      { x: 50, y: 10, major: true },
      { x: 28, y: 28 },
      { x: 72, y: 28 },
      { x: 50, y: 44 },
      { x: 38, y: 56 },
      { x: 64, y: 56 },
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
      [3, 4],
      [3, 5],
    ],
  },
  {
    id: 'vortex_swan',
    name: 'Vortex Swan',
    subtitle: 'Sweeping magenta wings',
    accent: '#ff4fd8',
    startTotal: 16,
    targetTotal: 30,
    stars: [
      { x: 50, y: 10, major: true },
      { x: 50, y: 30 },
      { x: 50, y: 54 },
      { x: 28, y: 26 },
      { x: 12, y: 36 },
      { x: 72, y: 26 },
      { x: 88, y: 36 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [1, 5],
      [5, 6],
    ],
  },
  {
    id: 'prism_serpent',
    name: 'Prism Serpent',
    subtitle: 'Winding starlight wake',
    accent: '#56f0a5',
    startTotal: 30,
    targetTotal: 50,
    stars: [
      { x: 12, y: 48 },
      { x: 24, y: 28 },
      { x: 38, y: 44 },
      { x: 50, y: 20, major: true },
      { x: 62, y: 42 },
      { x: 76, y: 22 },
      { x: 88, y: 36 },
      { x: 82, y: 12 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [5, 7],
    ],
  },
  {
    id: 'astral_phoenix',
    name: 'Astral Phoenix',
    subtitle: 'Blazing ascent crest',
    accent: '#ff8a4c',
    startTotal: 50,
    targetTotal: 80,
    stars: [
      { x: 50, y: 12, major: true },
      { x: 50, y: 32 },
      { x: 32, y: 24 },
      { x: 14, y: 16 },
      { x: 22, y: 42 },
      { x: 68, y: 24 },
      { x: 86, y: 16 },
      { x: 78, y: 42 },
      { x: 50, y: 54 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [2, 4],
      [1, 5],
      [5, 6],
      [5, 7],
      [1, 8],
    ],
  },
  {
    id: 'void_compass',
    name: 'Void Compass',
    subtitle: 'Deep-space navigator',
    accent: '#4cc9f0',
    startTotal: 80,
    targetTotal: 125,
    stars: [
      { x: 50, y: 32, major: true },
      { x: 50, y: 8 },
      { x: 84, y: 32 },
      { x: 50, y: 56 },
      { x: 16, y: 32 },
      { x: 32, y: 18 },
      { x: 68, y: 18 },
      { x: 68, y: 46 },
      { x: 32, y: 46 },
      { x: 88, y: 14 },
    ],
    edges: [
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [1, 5],
      [1, 6],
      [2, 6],
      [2, 7],
      [3, 7],
      [3, 8],
      [4, 8],
      [4, 5],
      [6, 9],
    ],
  },
  {
    id: 'supernova_citadel',
    name: 'Supernova Citadel',
    subtitle: 'Mythic zenith spire',
    accent: '#ff66e0',
    startTotal: 125,
    targetTotal: 200,
    stars: [
      { x: 50, y: 8, major: true },
      { x: 36, y: 20 },
      { x: 64, y: 20 },
      { x: 24, y: 34 },
      { x: 50, y: 30, major: true },
      { x: 76, y: 34 },
      { x: 14, y: 50 },
      { x: 34, y: 48 },
      { x: 66, y: 48 },
      { x: 86, y: 50 },
      { x: 50, y: 56 },
      { x: 50, y: 18 },
    ],
    edges: [
      [0, 1],
      [0, 2],
      [0, 11],
      [11, 4],
      [1, 3],
      [2, 5],
      [3, 4],
      [4, 5],
      [3, 6],
      [3, 7],
      [5, 8],
      [5, 9],
      [7, 10],
      [8, 10],
      [4, 10],
    ],
  },
];

export interface ConstellationStatus {
  readonly def: ConstellationDef;
  readonly completed: boolean;
  readonly active: boolean;
  readonly locked: boolean;
  readonly litStars: number;
  readonly totalStars: number;
  readonly ratio: number;
  readonly remainingToComplete: number;
}

export interface StarAtlasSummary {
  readonly totalPerfects: number;
  readonly completedCount: number;
  readonly totalCount: number;
  readonly allCompleted: boolean;
  readonly items: readonly ConstellationStatus[];
  readonly nextTarget: ConstellationStatus | null;
  readonly remainingForNext: number;
  readonly latestCompleted: ConstellationDef | null;
  readonly compactResultsLabel: string;
}

function normalizePerfects(raw: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.floor(raw);
}

/** Computes exact Star Atlas constellation progress purely from persisted lifetime `totalPerfects` */
export function getStarAtlasProgress(rawTotalPerfects: number): StarAtlasSummary {
  const total = normalizePerfects(rawTotalPerfects);
  const items: ConstellationStatus[] = [];
  let completedCount = 0;
  let latestCompleted: ConstellationDef | null = null;
  let nextTarget: ConstellationStatus | null = null;

  for (const def of STAR_ATLAS_CONSTELLATIONS) {
    const completed = total >= def.targetTotal;
    const locked = total < def.startTotal;
    const active = !completed && !locked;
    const span = Math.max(1, def.targetTotal - def.startTotal);
    const ratio = completed ? 1 : locked ? 0 : Math.min(1, Math.max(0, (total - def.startTotal) / span));
    const totalStars = def.stars.length;

    let litStars = 0;
    if (completed) {
      litStars = totalStars;
    } else if (active && total > def.startTotal) {
      litStars = Math.max(1, Math.min(totalStars - 1, Math.floor(ratio * totalStars)));
    }

    const status: ConstellationStatus = {
      def,
      completed,
      active,
      locked,
      litStars,
      totalStars,
      ratio,
      remainingToComplete: Math.max(0, def.targetTotal - total),
    };
    items.push(status);

    if (completed) {
      completedCount += 1;
      latestCompleted = def;
    } else if (!nextTarget) {
      nextTarget = status;
    }
  }

  const allCompleted = completedCount === STAR_ATLAS_CONSTELLATIONS.length;
  const remainingForNext = nextTarget ? nextTarget.remainingToComplete : 0;
  const compactResultsLabel = allCompleted
    ? `✦ STAR ATLAS COMPLETE • ${completedCount}/${STAR_ATLAS_CONSTELLATIONS.length}`
    : `✦ ATLAS: ${nextTarget!.def.name.toUpperCase()} • ${remainingForNext} ${
        remainingForNext === 1 ? 'PERFECT' : 'PERFECTS'
      } LEFT`;

  return {
    totalPerfects: total,
    completedCount,
    totalCount: STAR_ATLAS_CONSTELLATIONS.length,
    allCompleted,
    items,
    nextTarget,
    remainingForNext,
    latestCompleted,
    compactResultsLabel,
  };
}

/**
 * Deterministically returns all constellations newly completed between `prevTotalPerfects`
 * and `nextTotalPerfects` (supports multi-unlocks in a single run, zero duplicates).
 */
export function detectNewlyCompletedConstellations(
  prevTotalPerfects: number,
  nextTotalPerfects: number
): ConstellationDef[] {
  const prev = normalizePerfects(prevTotalPerfects);
  const next = normalizePerfects(nextTotalPerfects);
  if (next <= prev) return [];
  return STAR_ATLAS_CONSTELLATIONS.filter((c) => prev < c.targetTotal && next >= c.targetTotal);
}

/** Formats a brief non-blocking celebration string for newly completed constellation(s) or personal best */
export function formatAtlasCelebration(params: {
  newlyCompleted: readonly ConstellationDef[];
  isMeaningfulNewBest: boolean;
  score: number;
  previousBest: number;
  mode: 'endless' | 'daily' | 'challenge';
}): { title: string; accent: string; kind: 'constellation' | 'best' } | null {
  if (params.newlyCompleted.length > 0) {
    const last = params.newlyCompleted[params.newlyCompleted.length - 1];
    if (params.newlyCompleted.length === 1) {
      return {
        kind: 'constellation',
        title: `✦ CONSTELLATION LIT • ${last.name.toUpperCase()}`,
        accent: last.accent,
      };
    }
    const names = params.newlyCompleted.map((c) => c.name.toUpperCase()).join(' & ');
    return {
      kind: 'constellation',
      title: `✦ ${params.newlyCompleted.length} CONSTELLATIONS LIT • ${names}`,
      accent: last.accent,
    };
  }

  if (params.isMeaningfulNewBest && params.score > 0 && params.mode !== 'challenge') {
    const delta = params.previousBest > 0 ? params.score - params.previousBest : 0;
    const scope = params.mode === 'daily' ? 'DAILY BEST' : 'PERSONAL BEST';
    return {
      kind: 'best',
      title:
        delta > 0
          ? `★ NEW ${scope} • +${delta} OVER RECORD`
          : `★ NEW ${scope} • SCORE ${params.score}`,
      accent: '#ffe156',
    };
  }

  return null;
}

/**
 * Renders crisp inline SVG neon constellation artwork with progressive star & path illumination.
 * Safe pure DOM string (only static numbers & verified hex accents — never interpolates user input).
 */
export function buildConstellationSvg(
  status: Pick<ConstellationStatus, 'def' | 'litStars' | 'completed'>,
  compact = false
): string {
  const { def, litStars, completed } = status;
  const strokeMain = completed ? def.accent : def.accent;
  const edgeEls: string[] = [];
  for (const [aIdx, bIdx] of def.edges) {
    const a = def.stars[aIdx];
    const b = def.stars[bIdx];
    const bothLit = aIdx < litStars && bIdx < litStars;
    const stroke = bothLit ? strokeMain : 'rgba(155, 185, 235, 0.22)';
    const width = bothLit ? (compact ? 2.1 : 1.75) : 1;
    const dash = bothLit ? '' : ' stroke-dasharray="2.5 3"';
    const opacity = bothLit ? (completed ? '0.92' : '0.78') : '0.6';
    edgeEls.push(
      `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"${dash} />`
    );
  }

  const starEls: string[] = [];
  for (let i = 0; i < def.stars.length; i++) {
    const s = def.stars[i];
    const lit = i < litStars;
    const r = s.major ? (compact ? 3.5 : 3.2) : compact ? 2.6 : 2.3;
    if (lit) {
      starEls.push(
        `<circle cx="${s.x}" cy="${s.y}" r="${(r * 2.1).toFixed(1)}" fill="${def.accent}" opacity="${completed ? '0.32' : '0.24'}" />`,
        `<circle cx="${s.x}" cy="${s.y}" r="${r.toFixed(1)}" fill="#ffffff" stroke="${def.accent}" stroke-width="0.9" />`
      );
    } else {
      starEls.push(
        `<circle cx="${s.x}" cy="${s.y}" r="${(r * 0.85).toFixed(1)}" fill="rgba(160, 188, 235, 0.25)" />`
      );
    }
  }

  return `<svg class="atlas-svg${compact ? ' compact' : ''}" viewBox="0 0 100 64" fill="none" aria-hidden="true">${edgeEls.join('')}${starEls.join('')}</svg>`;
}
