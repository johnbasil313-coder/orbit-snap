// server/handler.ts
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { Firestore } from "@google-cloud/firestore";
import { IdentityPoolClient } from "google-auth-library";
import { getVercelOidcToken } from "@vercel/oidc";

// src/game/cloudConfig.ts
var OPTIONAL_COUNTRIES = [
  { code: "", label: "Not set (Private)" },
  { code: "IN", label: "India (IN)" },
  { code: "US", label: "United States (US)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "DE", label: "Germany (DE)" },
  { code: "FR", label: "France (FR)" },
  { code: "CA", label: "Canada (CA)" },
  { code: "AU", label: "Australia (AU)" },
  { code: "JP", label: "Japan (JP)" },
  { code: "KR", label: "South Korea (KR)" },
  { code: "BR", label: "Brazil (BR)" },
  { code: "SG", label: "Singapore (SG)" },
  { code: "AE", label: "United Arab Emirates (AE)" },
  { code: "NL", label: "Netherlands (NL)" },
  { code: "SE", label: "Sweden (SE)" },
  { code: "ES", label: "Spain (ES)" },
  { code: "IT", label: "Italy (IT)" },
  { code: "PL", label: "Poland (PL)" },
  { code: "MX", label: "Mexico (MX)" },
  { code: "PH", label: "Philippines (PH)" },
  { code: "ID", label: "Indonesia (ID)" }
];
var VALID_COUNTRY_CODES = new Set(OPTIONAL_COUNTRIES.map((c) => c.code));
function sanitizeCountryCode(raw) {
  if (typeof raw !== "string") return "";
  const clean = raw.trim().toUpperCase();
  if (clean === "") return "";
  if (VALID_COUNTRY_CODES.has(clean)) return clean;
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return "";
}

// src/game/constants.ts
var MAX_RING_X = 112;
var OUT_OF_BOUNDS_X = 275;
var ORB_RADIUS = 9.5;
var LAUNCH_SPEED = 780;
var SNAP_EASE_DURATION = 0.095;
var BASE_CAPTURE_MULTIPLIER = 1.24;
var FEVER_CAPTURE_MULTIPLIER = 1.38;
var PERFECT_RATIO = 0.42;
var GRAZE_MARGIN = 19;
var FEVER_STREAK_THRESHOLD = 3;
var MAX_COMBO_MULTIPLIER = 5;
var GAMEOVER_LOCKOUT_SECONDS = 0.4;
var START_INPUT_GUARD_SECONDS = 0.4;
var RESUME_INPUT_GUARD_SECONDS = 0.24;
var HITSTOP_CRASH_SECONDS = 0.065;
var HITSTOP_PERFECT_SECONDS = 0.025;
var AIM_ASSIST_JUMP_COUNT = 3;
var AIM_GREEN_COLOR = "#2dff9b";
var MAX_PARTICLES = 120;
var BULLET_TIME_SCALE = 0.35;
var BULLET_TIME_DURATION = 0.22;
var BULLET_TIME_ZOOM = 1.06;
var CHRONO_SPAWN_CHANCE = 0.1;
var CHRONO_COOLDOWN_JUMPS = 5;
var CHRONO_DURATION_JUMPS = 3;
var CHRONO_ORBIT_SPEED_MULT = 0.7;
var CHRONO_COLOR = "#7ce8ff";
var TURBO_RING_COLOR = "#ff9f1c";
var GLITCH_RING_COLOR = "#c77dff";
var WARP_RING_COLOR = "#2dff9b";
var GRAVITY_WELL_COLOR = "#9d4edd";
var PALETTES = [
  {
    name: "Cyber Cyan",
    bgTop: "#040714",
    bgBottom: "#0b1026",
    grid: "rgba(56, 242, 255, 0.06)",
    primary: "#38f2ff",
    secondary: "#7c5cff",
    accent: "#ff3ef2",
    danger: "#ff3864"
  },
  {
    name: "Neon Magenta",
    bgTop: "#0d0418",
    bgBottom: "#1a092c",
    grid: "rgba(255, 79, 216, 0.065)",
    primary: "#ff4fd8",
    secondary: "#38f2ff",
    accent: "#ffe156",
    danger: "#ff3855"
  },
  {
    name: "Solar Pulse",
    bgTop: "#140804",
    bgBottom: "#231008",
    grid: "rgba(255, 184, 48, 0.06)",
    primary: "#ffb830",
    secondary: "#ff5d73",
    accent: "#38f2ff",
    danger: "#ff2e4c"
  },
  {
    name: "Emerald Matrix",
    bgTop: "#03120d",
    bgBottom: "#072219",
    grid: "rgba(45, 255, 155, 0.06)",
    primary: "#2dff9b",
    secondary: "#00d9ff",
    accent: "#ffe156",
    danger: "#ff3864"
  },
  {
    name: "Hyper Violet",
    bgTop: "#090419",
    bgBottom: "#160a33",
    grid: "rgba(168, 107, 255, 0.065)",
    primary: "#a86bff",
    secondary: "#38f2ff",
    accent: "#ffe156",
    danger: "#ff3864"
  }
];
var FEVER_COLOR = "#ffe156";
var TIER_LABELS = [
  "STATIC ORBITS",
  "MOVING ORBITS",
  "SPECIAL RINGS",
  "LASER GATES",
  "GRAVITY WELLS",
  "OVERDRIVE"
];
var BASE_NEUTRAL_PERKS = {
  perfectRadiusMult: 1,
  captureRadiusMult: 1,
  launchSpeedMult: 1,
  feverThreshold: FEVER_STREAK_THRESHOLD,
  decayMult: 1,
  grazeMarginBonus: 0,
  grazePointBonus: 0,
  hazardForgiveness: 0,
  shardWarpBonus: 0,
  startWithShield: false
};
var ORB_SKINS = [
  {
    id: "pulse",
    name: "PULSE",
    perkTitle: "PRECISION",
    perkDesc: "+12% wider Perfect bullseye core",
    abilityBullets: ["+12% larger Perfect bullseye core on every Endless orbit"],
    unlockHint: "Unlocked by default",
    coreColor: "#38f2ff",
    trailColor: "#38f2ff",
    perks: {
      perfectRadiusMult: 1.12,
      captureRadiusMult: 1,
      launchSpeedMult: 1,
      feverThreshold: FEVER_STREAK_THRESHOLD,
      decayMult: 1,
      grazeMarginBonus: 0,
      grazePointBonus: 0,
      hazardForgiveness: 0,
      shardWarpBonus: 0,
      startWithShield: false
    },
    isUnlocked: () => true,
    getProgressText: () => "Unlocked"
  },
  {
    id: "solar",
    name: "SOLAR",
    perkTitle: "BLAZE",
    perkDesc: "Fever at 2\xD7 Perfects & +6% shot speed",
    abilityBullets: [
      "Triggers Fever Mode after 2 Perfects in a row (normally 3)",
      "+6% faster slingshot launch velocity"
    ],
    unlockHint: "Reach 15 pts in Endless or Daily",
    coreColor: "#ff9f1c",
    trailColor: "#ff4d6d",
    perks: {
      perfectRadiusMult: 1,
      captureRadiusMult: 1,
      launchSpeedMult: 1.06,
      feverThreshold: 2,
      decayMult: 1,
      grazeMarginBonus: 0,
      grazePointBonus: 0,
      hazardForgiveness: 0,
      shardWarpBonus: 0,
      startWithShield: false
    },
    isUnlocked: (s) => Math.max(s.bestScore, s.dailyBestScore) >= 15,
    getProgressText: (s) => {
      const cur = Math.max(s.bestScore, s.dailyBestScore);
      return cur >= 15 ? "Unlocked" : `${cur}/15 pts`;
    }
  },
  {
    id: "ghost",
    name: "GHOST",
    perkTitle: "PHASE",
    perkDesc: "+15% orbit time, slimmer hitbox & bonus Graze",
    abilityBullets: [
      "+15% longer orbit timer before collapse",
      "Slimmer hazard hitbox (-1.5 px) against blockers, lasers & wells",
      "+8 px wider Graze detection & +1 bonus point per Graze"
    ],
    unlockHint: "Hit a 4\xD7 Perfect streak in one run",
    coreColor: "#e0fbfc",
    trailColor: "#72efdd",
    perks: {
      perfectRadiusMult: 1,
      captureRadiusMult: 1,
      launchSpeedMult: 1,
      feverThreshold: FEVER_STREAK_THRESHOLD,
      decayMult: 1.15,
      grazeMarginBonus: 8,
      grazePointBonus: 1,
      hazardForgiveness: 1.5,
      shardWarpBonus: 0,
      startWithShield: false
    },
    isUnlocked: (s) => s.bestStreak >= 4,
    getProgressText: (s) => s.bestStreak >= 4 ? "Unlocked" : `${s.bestStreak}/4 streak`
  },
  {
    id: "prism",
    name: "PRISM",
    perkTitle: "HYPER",
    perkDesc: "Start with Shield, +10% halo & +2 Shard/Warp pts",
    abilityBullets: [
      "Starts every Endless run with a 1-hit hazard Shield",
      "+10% wider orbit capture halo",
      "+2 bonus points on Energy Shards & Warp Skips"
    ],
    unlockHint: "Reach 40 pts in Endless or Daily",
    coreColor: "#ff3ef2",
    trailColor: "#38f2ff",
    perks: {
      perfectRadiusMult: 1,
      captureRadiusMult: 1.1,
      launchSpeedMult: 1,
      feverThreshold: FEVER_STREAK_THRESHOLD,
      decayMult: 1,
      grazeMarginBonus: 0,
      grazePointBonus: 0,
      hazardForgiveness: 0,
      shardWarpBonus: 2,
      startWithShield: true
    },
    isUnlocked: (s) => Math.max(s.bestScore, s.dailyBestScore) >= 40,
    getProgressText: (s) => {
      const cur = Math.max(s.bestScore, s.dailyBestScore);
      return cur >= 40 ? "Unlocked" : `${cur}/40 pts`;
    }
  }
];
var SHOP_TRAILS = [
  {
    id: "ribbon",
    name: "NEON RIBBON",
    desc: "Classic smooth glowing comet wake",
    cost: 0,
    accent: "#38f2ff"
  },
  {
    id: "lightning",
    name: "LIGHTNING ARC",
    desc: "Crackling high-voltage electric bolts",
    cost: 8,
    accent: "#7ce8ff"
  },
  {
    id: "starburst",
    name: "STARBURST",
    desc: "Twinkling neon diamond star trail",
    cost: 12,
    accent: "#ffe156"
  },
  {
    id: "matrix",
    name: "MATRIX RAIN",
    desc: "Cascading digital code droplets",
    cost: 18,
    accent: "#2dff9b"
  }
];
var SHOP_AUDIO_THEMES = [
  {
    id: "synthwave",
    name: "SYNTHWAVE",
    desc: "Driving neon bass, arps & retro drums",
    cost: 0,
    accent: "#ff3ef2"
  },
  {
    id: "chiptune",
    name: "CHIPTUNE 8-BIT",
    desc: "Energetic retro square-wave arcade chiptune",
    cost: 10,
    accent: "#ffb830"
  },
  {
    id: "deepspace",
    name: "DEEP SPACE",
    desc: "Hypnotic cosmic pads & crystalline bells",
    cost: 15,
    accent: "#a86bff"
  }
];
function getAudioThemeDef(id) {
  return SHOP_AUDIO_THEMES.find((a) => a.id === id) ?? SHOP_AUDIO_THEMES[0];
}
function getTierForScore(score) {
  return Math.floor(Math.max(0, score) / 10);
}
function getTierLabel(tier) {
  if (tier < TIER_LABELS.length) return TIER_LABELS[tier];
  return `OVERDRIVE +${tier - TIER_LABELS.length + 1}`;
}
function getPaletteForScore(score) {
  const tier = getTierForScore(score) % PALETTES.length;
  return PALETTES[tier];
}
function getMedalForScore(score) {
  if (score >= 100) return "prism";
  if (score >= 50) return "gold";
  if (score >= 25) return "silver";
  if (score >= 10) return "bronze";
  return "none";
}
function getTodayDateString() {
  const d = /* @__PURE__ */ new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function createSeededRngFromString(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return () => {
    h = Math.imul(h, 1664525) + 1013904223 >>> 0;
    return h / 4294967295;
  };
}

// src/game/progression.ts
var COSMETIC_AURAS = [
  {
    id: "none",
    name: "CLASSIC",
    desc: "Clean signature orb glow",
    unlockLevel: 1,
    accent: "#38f2ff"
  },
  {
    id: "stardust",
    name: "STARDUST RING",
    desc: "Orbiting cyan-gold starlight motes around your orb",
    unlockLevel: 2,
    accent: "#ffe156"
  },
  {
    id: "comet_halo",
    name: "COMET HALO",
    desc: "Twin counter-rotating plasma arcs around your orb",
    unlockLevel: 4,
    accent: "#38f2ff"
  },
  {
    id: "nebula_crown",
    name: "NEBULA CROWN",
    desc: "Luminous violet-magenta cosmic aura ring",
    unlockLevel: 6,
    accent: "#ff4fd8"
  },
  {
    id: "nova_flare",
    name: "NOVA FLARE",
    desc: "Radiant solar corona star points around your orb",
    unlockLevel: 9,
    accent: "#ff9f1c"
  },
  {
    id: "eclipse_ring",
    name: "ECLIPSE RING",
    desc: "Dual harmonic prism rings for veteran pilots",
    unlockLevel: 12,
    accent: "#a86bff"
  }
];
var VALID_AURAS = new Set(COSMETIC_AURAS.map((a) => a.id));
function getCosmeticAuraDef(id) {
  return COSMETIC_AURAS.find((a) => a.id === id) ?? COSMETIC_AURAS[0];
}
var PILOT_TITLES = [
  { minLevel: 1, title: "CADET" },
  { minLevel: 3, title: "SLINGSHOT" },
  { minLevel: 5, title: "STARGAZER" },
  { minLevel: 8, title: "ORBIT ACE" },
  { minLevel: 12, title: "SUPERNOVA" },
  { minLevel: 16, title: "GALACTIC" }
];
function getPilotTitleForLevel(level) {
  let current = PILOT_TITLES[0].title;
  for (const t of PILOT_TITLES) {
    if (level >= t.minLevel) current = t.title;
  }
  return current;
}
function sanitizeGuestNickname(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, " ").trim().slice(0, 14);
}
function xpForNextLevel(level) {
  const lvl = Math.max(1, Math.floor(level));
  return 80 + (lvl - 1) * 45 + Math.floor((lvl - 1) / 3) * 20;
}
function getLevelProgress(totalXp) {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  let level = 1;
  let remaining = safeXp;
  while (level < 99) {
    const needed = xpForNextLevel(level);
    if (remaining < needed) {
      return {
        level,
        totalXp: safeXp,
        xpIntoLevel: remaining,
        xpForNext: needed,
        ratio: needed > 0 ? remaining / needed : 1,
        pilotTitle: getPilotTitleForLevel(level)
      };
    }
    remaining -= needed;
    level += 1;
  }
  const capNeeded = xpForNextLevel(99);
  return {
    level: 99,
    totalXp: safeXp,
    xpIntoLevel: capNeeded,
    xpForNext: capNeeded,
    ratio: 1,
    pilotTitle: getPilotTitleForLevel(99)
  };
}
function isAuraUnlocked(id, level) {
  const def = getCosmeticAuraDef(id);
  return level >= def.unlockLevel;
}
function getNextUnlockInfo(stats) {
  const lvl = getLevelProgress(stats.xp);
  const nextAura = COSMETIC_AURAS.find((a) => a.unlockLevel > lvl.level);
  if (nextAura) {
    let xpRem = lvl.xpForNext - lvl.xpIntoLevel;
    for (let l = lvl.level + 1; l < nextAura.unlockLevel; l++) {
      xpRem += xpForNextLevel(l);
    }
    const levelsSpan = nextAura.unlockLevel - lvl.level;
    const detail = levelsSpan === 1 ? `LVL ${nextAura.unlockLevel} \u2022 ${xpRem} XP left` : `LVL ${nextAura.unlockLevel} \u2022 ${xpRem} XP`;
    return {
      label: nextAura.name,
      detail,
      progressRatio: lvl.ratio,
      xpNeeded: xpRem
    };
  }
  const openMission = stats.dailyMissions.missions.find((m) => !m.claimed);
  if (openMission) {
    return {
      label: openMission.title,
      detail: `${openMission.progress}/${openMission.target} \u2022 +${openMission.xpReward} XP`,
      progressRatio: Math.min(1, openMission.progress / Math.max(1, openMission.target))
    };
  }
  return {
    label: `LEVEL ${lvl.level + 1}`,
    detail: `${lvl.xpForNext - lvl.xpIntoLevel} XP left`,
    progressRatio: lvl.ratio,
    xpNeeded: lvl.xpForNext - lvl.xpIntoLevel
  };
}
var ACHIEVEMENTS = [
  {
    id: "first_orbit",
    name: "FIRST LIFTOFF",
    desc: "Land your first orbit jump",
    xpReward: 50,
    check: ({ run }) => run.successfulJumps >= 1
  },
  {
    id: "combo_spark",
    name: "IN THE GROOVE",
    desc: "Land 3 Perfect snaps in a single run",
    xpReward: 60,
    check: ({ run }) => run.runPerfects >= 3
  },
  {
    id: "moving_target",
    name: "MOVING TARGET",
    desc: "Reach Round 2 (10+ pts)",
    xpReward: 70,
    check: ({ run, stats }) => run.round >= 2 || Math.max(stats.bestScore, stats.dailyBestScore) >= 10
  },
  {
    id: "shard_hunter",
    name: "SHARD HUNTER",
    desc: "Collect 10 total Energy Shards across runs",
    xpReward: 75,
    check: ({ stats }) => stats.lifetimeShardsCollected >= 10
  },
  {
    id: "daily_pilot",
    name: "DAILY PILOT",
    desc: "Complete a Daily Challenge run with at least 1 jump",
    xpReward: 75,
    check: ({ run }) => run.mode === "daily" && run.successfulJumps >= 1
  },
  {
    id: "dedicated_pilot",
    name: "ORBIT REGULAR",
    desc: "Complete 10 runs across any mode",
    xpReward: 90,
    check: ({ stats }) => stats.totalRuns >= 10
  },
  {
    id: "neon_master",
    name: "NEON RHYTHM",
    desc: "Reach Round 3 (20+ pts)",
    xpReward: 100,
    check: ({ run, stats }) => run.round >= 3 || Math.max(stats.bestScore, stats.dailyBestScore) >= 20
  },
  {
    id: "perfect_legend",
    name: "PERFECT LEGEND",
    desc: "Land 25 lifetime Perfect snaps",
    xpReward: 120,
    check: ({ stats }) => stats.totalPerfects >= 25
  }
];
var VALID_ACHIEVEMENT_IDS = new Set(ACHIEVEMENTS.map((a) => a.id));
var SLOT_1_TEMPLATES = [
  { id: "m_jumps_8", kind: "jumps", title: "Land 8 orbit jumps", target: 8, xpReward: 50 },
  { id: "m_jumps_12", kind: "jumps", title: "Land 12 orbit jumps", target: 12, xpReward: 55 },
  { id: "m_runs_3", kind: "runs", title: "Complete 3 runs today", target: 3, xpReward: 50 }
];
var SLOT_2_TEMPLATES = [
  { id: "m_perfects_3", kind: "perfects", title: "Land 3 Perfect snaps", target: 3, xpReward: 60 },
  { id: "m_streak_2", kind: "streak", title: "Hit a 2\xD7 Perfect streak", target: 2, xpReward: 60 },
  { id: "m_points_15", kind: "points", title: "Score 15 total points", target: 15, xpReward: 60 }
];
var SLOT_3_TEMPLATES = [
  { id: "m_daily_1", kind: "daily_run", title: "Play 1 Daily Challenge run", target: 1, xpReward: 65 },
  { id: "m_shards_2", kind: "shards", title: "Collect 2 Energy Shards", target: 2, xpReward: 65 },
  { id: "m_round2_1", kind: "round2", title: "Reach Round 2 once", target: 1, xpReward: 70 }
];
function generateDailyMissionsForDate(date) {
  const rng = createSeededRngFromString(`orbit-snap-missions-${date}`);
  const pick = (pool) => {
    const idx = Math.floor(rng() * pool.length) % pool.length;
    const tpl = pool[idx];
    return {
      id: `${date}:${tpl.id}`,
      kind: tpl.kind,
      title: tpl.title,
      target: tpl.target,
      progress: 0,
      xpReward: tpl.xpReward,
      claimed: false
    };
  };
  return {
    date,
    missions: [pick(SLOT_1_TEMPLATES), pick(SLOT_2_TEMPLATES), pick(SLOT_3_TEMPLATES)]
  };
}
function ensureDailyMissionsForDate(existing, today) {
  if (existing && existing.date === today && Array.isArray(existing.missions) && existing.missions.length === 3) {
    return {
      date: today,
      missions: existing.missions.map((m) => ({
        ...m,
        progress: Math.max(0, Math.min(m.target, Math.floor(m.progress))),
        claimed: Boolean(m.claimed)
      }))
    };
  }
  return generateDailyMissionsForDate(today);
}
function computeRunBaseXp(run) {
  if (run.successfulJumps <= 0 && run.score <= 0) return 0;
  const jumpXp = run.successfulJumps * 6;
  const perfectXp = run.runPerfects * 8;
  const grazeXp = run.runGrazes * 6;
  const shardXp = run.runMidflightShards * 5;
  const baseRound = Math.max(1, run.priorRoundRewarded ?? 1);
  const roundBonus = Math.max(0, run.round - baseRound) * 10;
  return jumpXp + perfectXp + grazeXp + shardXp + roundBonus;
}
function applyRunProgression(stats, run, today) {
  stats.dailyMissions = ensureDailyMissionsForDate(stats.dailyMissions, today);
  const levelBefore = getLevelProgress(stats.xp).level;
  const runBaseXp = computeRunBaseXp(run);
  let missionXp = 0;
  const completedMissions = [];
  const hasRealPlay = run.successfulJumps >= 1 || run.score > 0;
  for (const mission of stats.dailyMissions.missions) {
    if (mission.claimed) continue;
    let delta = 0;
    switch (mission.kind) {
      case "jumps":
        delta = run.successfulJumps;
        break;
      case "runs":
        delta = run.countRunMission === false ? 0 : hasRealPlay ? 1 : 0;
        break;
      case "perfects":
        delta = run.runPerfects;
        break;
      case "streak":
        if (run.maxRunStreak > mission.progress) {
          mission.progress = Math.min(mission.target, run.maxRunStreak);
        }
        break;
      case "points":
        delta = Math.max(0, run.score);
        break;
      case "daily_run":
        delta = run.mode === "daily" && hasRealPlay ? 1 : 0;
        break;
      case "shards":
        delta = Math.max(0, run.runMidflightShards);
        break;
      case "round2":
        delta = run.round >= 2 ? 1 : 0;
        break;
    }
    if (delta > 0) {
      mission.progress = Math.min(mission.target, mission.progress + delta);
    }
    if (mission.progress >= mission.target && !mission.claimed) {
      mission.claimed = true;
      missionXp += mission.xpReward;
      completedMissions.push({ ...mission });
    }
  }
  let achievementXp = 0;
  const unlockedAchievements = [];
  for (const ach of ACHIEVEMENTS) {
    if (stats.unlockedAchievements.includes(ach.id)) continue;
    if (ach.check({ stats, run })) {
      stats.unlockedAchievements.push(ach.id);
      achievementXp += ach.xpReward;
      unlockedAchievements.push(ach);
    }
  }
  const totalXpGained = runBaseXp + missionXp + achievementXp;
  stats.xp = Math.max(0, Math.floor(stats.xp + totalXpGained));
  const levelAfter = getLevelProgress(stats.xp).level;
  const leveledUp = levelAfter > levelBefore;
  const newlyUnlockedAuras = COSMETIC_AURAS.filter(
    (a) => a.unlockLevel > levelBefore && a.unlockLevel <= levelAfter
  ).map((a) => a.id);
  return {
    runBaseXp,
    missionXp,
    achievementXp,
    totalXpGained,
    levelBefore,
    levelAfter,
    leveledUp,
    newlyUnlockedAuras,
    completedMissions,
    unlockedAchievements
  };
}

// src/game/leaderboardRanking.ts
var UTC_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
function getUtcDateString(date = /* @__PURE__ */ new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function isRealUtcCalendarDate(raw) {
  if (typeof raw !== "string" || !UTC_DATE_REGEX.test(raw)) return false;
  const [yStr, mStr, dStr] = raw.split("-");
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function getGlobalBoardId(mode, utcDate = getUtcDateString()) {
  if (mode === "endless") return "classic_endless";
  const cleanDate = isRealUtcCalendarDate(utcDate) ? utcDate : getUtcDateString();
  return `daily_${cleanDate}`;
}
function sanitizePublicDisplayName(raw) {
  if (typeof raw !== "string") return "PILOT";
  const trimmed = raw.trim();
  if (!trimmed) return "PILOT";
  if (trimmed.includes("@") || /^osp_[a-f0-9]+$/i.test(trimmed) || /^uid[-_:]/i.test(trimmed)) {
    return "PILOT";
  }
  const clean = sanitizeGuestNickname(trimmed);
  return clean || "PILOT";
}

// server/service.ts
import { randomUUID } from "node:crypto";

// src/game/cosmetics.ts
var ORB_RENTAL_COST = 10;
var ORB_RENTAL_RUNS = 3;
var AD_TRIAL_RUNS = 3;
var DAILY_AD_BONUS_SHARDS = 8;
var MAX_DAILY_DOUBLE_SHARDS = 3;
var REVIVE_SHARD_COSTS = [25, 50];
var MAX_REVIVES_PER_RUN = 2;
var REVIVE_COUNTDOWN_SECONDS = 3;
var LEGENDARY_SET = {
  id: "cosmic_sovereign",
  name: "COSMIC SOVEREIGN SET",
  desc: "Eclipse Orb + Cosmic Dust Trail + Royal Gold Tint + Solar Halo Frame",
  cost: 250,
  orbId: "eclipse",
  trailId: "cosmic_dust",
  trailColorId: "royal_gold",
  frameId: "solar_halo"
};
function getClassicBest(stats) {
  return Math.max(stats.bestScore, stats.topEndless[0]?.score ?? 0);
}
function getEffectiveHighestRound(stats) {
  const fromScore = Math.floor(Math.max(stats.bestScore, stats.dailyBestScore) / 10) + 1;
  return Math.max(stats.highestRoundReached || 1, fromScore);
}
var NEW_COSMETIC_ORBS = [
  {
    id: "inferno",
    name: "INFERNO",
    perkTitle: "COSMETIC",
    perkDesc: "Molten crimson-amber core with glowing ember sparks",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Animated molten corona & embers"],
    unlockHint: "Unlock in Shop for 25 Shards",
    unlockKind: "shards",
    shardCost: 25,
    coreColor: "#ff5722",
    trailColor: "#ff9800",
    secondaryColor: "#ffd54f",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("inferno"),
    getProgressText: (s) => s.ownedOrbs.includes("inferno") ? "Owned" : "\u25C6 25"
  },
  {
    id: "frost",
    name: "FROST",
    perkTitle: "COSMETIC",
    perkDesc: "Crystalline glacial core with rotating frost prism",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Animated icy diamond facets"],
    unlockHint: "Unlock in Shop for 40 Shards",
    unlockKind: "shards",
    shardCost: 40,
    coreColor: "#80e5ff",
    trailColor: "#b8f3ff",
    secondaryColor: "#ffffff",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("frost"),
    getProgressText: (s) => s.ownedOrbs.includes("frost") ? "Owned" : "\u25C6 40"
  },
  {
    id: "terra",
    name: "TERRA",
    perkTitle: "COSMETIC",
    perkDesc: "Emerald biosphere orb with orbiting jade satellites",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Animated jade-cyan biosphere ring"],
    unlockHint: "Unlock in Shop for 60 Shards",
    unlockKind: "shards",
    shardCost: 60,
    coreColor: "#2dff9b",
    trailColor: "#00d4aa",
    secondaryColor: "#9cffd0",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("terra"),
    getProgressText: (s) => s.ownedOrbs.includes("terra") ? "Owned" : "\u25C6 60"
  },
  {
    id: "saturn",
    name: "SATURN",
    perkTitle: "COSMETIC",
    perkDesc: "Golden ringed gas giant with tilted luminous rings",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Animated tilted planetary halo"],
    unlockHint: "Unlock in Shop for 80 Shards",
    unlockKind: "shards",
    shardCost: 80,
    coreColor: "#ffd166",
    trailColor: "#ffb703",
    secondaryColor: "#ffe8a3",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("saturn"),
    getProgressText: (s) => s.ownedOrbs.includes("saturn") ? "Owned" : "\u25C6 80"
  },
  {
    id: "eclipse",
    name: "ECLIPSE",
    perkTitle: "COSMETIC",
    perkDesc: "Obsidian umbra core with blazing solar-gold corona",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Animated solar eclipse rim"],
    unlockHint: "Unlock in Shop for 100 Shards",
    unlockKind: "shards",
    shardCost: 100,
    coreColor: "#ff9f1c",
    trailColor: "#a86bff",
    secondaryColor: "#120826",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("eclipse"),
    getProgressText: (s) => s.ownedOrbs.includes("eclipse") ? "Owned" : "\u25C6 100"
  },
  {
    id: "thunder_god",
    name: "THUNDER GOD",
    perkTitle: "AD PREMIUM",
    perkDesc: "Crackling cobalt-gold lightning orb (3-run trial via 1 sim ad)",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "3 simulated rewarded ads to keep forever"],
    unlockHint: "3 simulated rewarded ads (1 ad = 3-run trial + progress)",
    unlockKind: "ads",
    adCost: 3,
    coreColor: "#4cc9f0",
    trailColor: "#ffe156",
    secondaryColor: "#ffffff",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("thunder_god") || (s.adUnlockProgress.thunder_god ?? 0) >= 3,
    getProgressText: (s) => {
      const p = s.adUnlockProgress.thunder_god ?? 0;
      return s.ownedOrbs.includes("thunder_god") || p >= 3 ? "Owned" : `${p}/3 ads`;
    }
  },
  {
    id: "galaxy",
    name: "GALAXY",
    perkTitle: "AD PREMIUM",
    perkDesc: "Swirling cosmic spiral nebula core (3-run trial via 1 sim ad)",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "5 simulated rewarded ads to keep forever"],
    unlockHint: "5 simulated rewarded ads (1 ad = 3-run trial + progress)",
    unlockKind: "ads",
    adCost: 5,
    coreColor: "#c77dff",
    trailColor: "#38f2ff",
    secondaryColor: "#ff4fd8",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => s.ownedOrbs.includes("galaxy") || (s.adUnlockProgress.galaxy ?? 0) >= 5,
    getProgressText: (s) => {
      const p = s.adUnlockProgress.galaxy ?? 0;
      return s.ownedOrbs.includes("galaxy") || p >= 5 ? "Owned" : `${p}/5 ads`;
    }
  },
  {
    id: "black_hole",
    name: "BLACK HOLE",
    perkTitle: "100 CLASSIC",
    perkDesc: "Void singularity with glowing violet-white accretion disk",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Unlocks at 100 Classic Endless points"],
    unlockHint: "Score 100 Classic points in Endless",
    unlockKind: "milestone",
    classicScoreMilestone: 100,
    coreColor: "#a86bff",
    trailColor: "#7b2cbf",
    secondaryColor: "#05020d",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => getClassicBest(s) >= 100 || s.ownedOrbs.includes("black_hole"),
    getProgressText: (s) => {
      const best = getClassicBest(s);
      return best >= 100 || s.ownedOrbs.includes("black_hole") ? "Unlocked" : `${best}/100 Classic`;
    }
  },
  {
    id: "celestial_king",
    name: "CELESTIAL KING",
    perkTitle: "200 CLASSIC",
    perkDesc: "Sovereign prismatic star core with golden crown halo",
    abilityBullets: ["Visual cosmetic orb (neutral physics)", "Unlocks at 200 Classic Endless points"],
    unlockHint: "Score 200 Classic points in Endless",
    unlockKind: "milestone",
    classicScoreMilestone: 200,
    coreColor: "#ffe156",
    trailColor: "#ff3ef2",
    secondaryColor: "#38f2ff",
    perks: BASE_NEUTRAL_PERKS,
    isUnlocked: (s) => getClassicBest(s) >= 200 || s.ownedOrbs.includes("celestial_king"),
    getProgressText: (s) => {
      const best = getClassicBest(s);
      return best >= 200 || s.ownedOrbs.includes("celestial_king") ? "Unlocked" : `${best}/200 Classic`;
    }
  }
];
var ALL_ORBS = [...ORB_SKINS, ...NEW_COSMETIC_ORBS];
var VALID_ORB_IDS = new Set(ALL_ORBS.map((o) => o.id));
function getAnyOrbDef(id) {
  return ALL_ORBS.find((o) => o.id === id) ?? ALL_ORBS[0];
}
var NEW_SHOP_TRAILS = [
  {
    id: "firestorm",
    name: "FIRESTORM",
    desc: "Roaring ember flame ribbon & sparks",
    cost: 15,
    accent: "#ff6d00",
    unlockKind: "shards"
  },
  {
    id: "aurora",
    name: "AURORA",
    desc: "Northern lights emerald-cyan-violet wave",
    cost: 25,
    accent: "#2dff9b",
    unlockKind: "shards"
  },
  {
    id: "ice_shatter",
    name: "ICE SHATTER",
    desc: "Crystalline frost shards glimmering behind you",
    cost: 35,
    accent: "#80e5ff",
    unlockKind: "shards"
  },
  {
    id: "rainbow_rush",
    name: "RAINBOW RUSH",
    desc: "Vivid high-chroma prismatic speed ribbon",
    cost: 50,
    accent: "#ff3ef2",
    unlockKind: "shards"
  },
  {
    id: "solar_flare",
    name: "SOLAR FLARE",
    desc: "Radiant golden-orange corona pulses",
    cost: 75,
    accent: "#ffb830",
    unlockKind: "shards"
  },
  {
    id: "cosmic_dust",
    name: "COSMIC DUST",
    desc: "Deep nebula stardust mist & diamond glints",
    cost: 100,
    accent: "#c77dff",
    unlockKind: "shards"
  },
  {
    id: "phantom",
    name: "PHANTOM",
    desc: "Ethereal spectral afterimage rings (2 sim ads)",
    cost: 0,
    accent: "#72efdd",
    unlockKind: "ads",
    adCost: 2
  },
  {
    id: "dragon_breath",
    name: "DRAGON BREATH",
    desc: "Twin crimson-jade spiraling flame wake (3 sim ads)",
    cost: 0,
    accent: "#ff3864",
    unlockKind: "ads",
    adCost: 3
  },
  {
    id: "supernova",
    name: "SUPERNOVA",
    desc: "Radiant magenta-gold starburst shockwaves (5 sim ads)",
    cost: 0,
    accent: "#ffe156",
    unlockKind: "ads",
    adCost: 5
  },
  {
    id: "dark_matter",
    name: "DARK MATTER",
    desc: "Obsidian void wake with violet rim (Reach Round 10)",
    cost: 0,
    accent: "#a86bff",
    unlockKind: "milestone",
    roundMilestone: 10
  },
  {
    id: "winter_solstice",
    name: "WINTER SOLSTICE",
    desc: "Seasonal frost-gold comet snow & starlight",
    cost: 100,
    accent: "#9cf8ff",
    unlockKind: "seasonal",
    seasonalTag: "SEASONAL"
  }
];
var ALL_TRAILS = [
  ...SHOP_TRAILS.map((t) => ({
    ...t,
    unlockKind: t.cost === 0 ? "free" : "shards"
  })),
  ...NEW_SHOP_TRAILS
];
var VALID_TRAIL_IDS = new Set(ALL_TRAILS.map((t) => t.id));
function getAnyTrailDef(id) {
  return ALL_TRAILS.find((t) => t.id === id) ?? ALL_TRAILS[0];
}
var TRAIL_COLORS = [
  {
    id: "default",
    name: "AUTO MATCH",
    desc: "Matches your active orb & trail palette",
    cost: 0,
    hex: null,
    swatch: "linear-gradient(135deg, #38f2ff, #ff3ef2)"
  },
  {
    id: "neon_cyan",
    name: "HYPER CYAN",
    desc: "Pure laser cyan tint on any trail",
    cost: 20,
    hex: "#38f2ff",
    swatch: "#38f2ff"
  },
  {
    id: "crimson_blaze",
    name: "CRIMSON BLAZE",
    desc: "Fiery ruby-red tint on any trail",
    cost: 20,
    hex: "#ff3864",
    swatch: "#ff3864"
  },
  {
    id: "emerald_pulse",
    name: "EMERALD PULSE",
    desc: "Electric mint-emerald tint on any trail",
    cost: 20,
    hex: "#2dff9b",
    swatch: "#2dff9b"
  },
  {
    id: "royal_gold",
    name: "ROYAL GOLD",
    desc: "Luminous sovereign gold tint on any trail",
    cost: 20,
    hex: "#ffe156",
    swatch: "#ffe156"
  },
  {
    id: "ultraviolet",
    name: "ULTRAVIOLET",
    desc: "Electric cosmic violet tint on any trail",
    cost: 20,
    hex: "#b56bff",
    swatch: "#b56bff"
  }
];
var VALID_TRAIL_COLOR_IDS = new Set(TRAIL_COLORS.map((c) => c.id));
function getTrailColorDef(id) {
  return TRAIL_COLORS.find((c) => c.id === id) ?? TRAIL_COLORS[0];
}
var PROFILE_FRAMES = [
  {
    id: "none",
    name: "STANDARD",
    desc: "Clean neon border",
    cost: 0,
    accent: "#38f2ff",
    cssClass: ""
  },
  {
    id: "plasma_pulse",
    name: "PLASMA PULSE",
    desc: "Animated cyan-magenta neon shimmer frame",
    cost: 50,
    accent: "#38f2ff",
    cssClass: "frame-plasma"
  },
  {
    id: "solar_halo",
    name: "SOLAR HALO",
    desc: "Animated golden crown glow frame",
    cost: 50,
    accent: "#ffe156",
    cssClass: "frame-solar"
  },
  {
    id: "prism_ring",
    name: "PRISM SPECTRUM",
    desc: "Animated full-spectrum orbital frame",
    cost: 50,
    accent: "#ff3ef2",
    cssClass: "frame-prism"
  }
];
var VALID_PROFILE_FRAME_IDS = new Set(PROFILE_FRAMES.map((f) => f.id));
function getProfileFrameDef(id) {
  return PROFILE_FRAMES.find((f) => f.id === id) ?? PROFILE_FRAMES[0];
}
function isOrbPermanentlyUnlocked(id, stats) {
  const def = getAnyOrbDef(id);
  return def.isUnlocked(stats);
}
function isTrailPermanentlyUnlocked(id, stats) {
  if (stats.ownedTrails.includes(id)) return true;
  const def = getAnyTrailDef(id);
  if (def.unlockKind === "free") return true;
  if (def.unlockKind === "ads" && def.adCost) {
    return (stats.adUnlockProgress[id] ?? 0) >= def.adCost;
  }
  if (def.unlockKind === "milestone" && def.roundMilestone) {
    return getEffectiveHighestRound(stats) >= def.roundMilestone;
  }
  return false;
}
function getEffectiveOrbId(stats) {
  if (stats.activeOrbTrial && stats.activeOrbTrial.runsRemaining > 0 && VALID_ORB_IDS.has(stats.activeOrbTrial.itemId)) {
    return stats.activeOrbTrial.itemId;
  }
  return stats.selectedSkin;
}
function getEffectiveTrailId(stats) {
  if (stats.activeTrailTrial && stats.activeTrailTrial.runsRemaining > 0 && VALID_TRAIL_IDS.has(stats.activeTrailTrial.itemId)) {
    return stats.activeTrailTrial.itemId;
  }
  return stats.selectedTrail;
}

// src/game/challenge.ts
var CHALLENGE_WEB_ORIGIN = "https://orbit-snap-nine.vercel.app";
var CANONICAL_PUBLIC_URL = `${CHALLENGE_WEB_ORIGIN}/`;
function generateRunSeed(rng = Math.random) {
  const a = Math.floor(rng() * 4294967295) >>> 0;
  const b = Math.floor(rng() * 4294967295) >>> 0;
  return `${a.toString(36)}${b.toString(36)}`.slice(0, 12);
}
function isEndlessCourseSeed(seed) {
  return /^[0-9a-z]{3,16}$/.test(seed);
}

// src/game/math.ts
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function normalizeAngle(angle) {
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a <= 0) a += Math.PI * 2;
  return a - Math.PI;
}
function evaluateLaunchTiming(fromX, fromY, fromRadius, direction, orbAngle, toX, toY, effectiveCaptureRadius) {
  const perfectAngle = computePerfectLaunchAngle(fromX, fromY, fromRadius, direction, toX, toY);
  const centerDist = Math.hypot(toX - fromX, toY - fromY);
  const windowHalfAngle = centerDist > 1e-3 ? Math.asin(clamp(effectiveCaptureRadius / centerDist, 0.05, 0.92)) : 0.28;
  if (perfectAngle === null) {
    return {
      timing: "off_axis",
      perfectAngle: null,
      windowHalfAngle,
      signedErrorRad: null,
      almostMiss: false
    };
  }
  const origin = getOrbitPosition(fromX, fromY, fromRadius, orbAngle);
  const tangent = getTangentVector(orbAngle, direction);
  const ray = rayToPointDistance(origin.x, origin.y, tangent.x, tangent.y, toX, toY);
  const signedErrorRad = normalizeAngle(orbAngle - perfectAngle) * direction;
  if (ray.forwardDist > 0 && ray.dist <= effectiveCaptureRadius) {
    return { timing: "on_target", perfectAngle, windowHalfAngle, signedErrorRad, almostMiss: false };
  }
  const almostMiss = ray.forwardDist > 0 && ray.dist <= effectiveCaptureRadius * 1.28;
  if (Math.abs(signedErrorRad) <= Math.PI * 0.62) {
    return {
      timing: signedErrorRad < 0 ? "too_early" : "too_late",
      perfectAngle,
      windowHalfAngle,
      signedErrorRad,
      almostMiss
    };
  }
  return { timing: "off_axis", perfectAngle, windowHalfAngle, signedErrorRad, almostMiss: false };
}
function getTangentVector(angle, direction) {
  return {
    x: -Math.sin(angle) * direction,
    y: Math.cos(angle) * direction
  };
}
function getOrbitPosition(centerX, centerY, radius, angle) {
  return {
    x: centerX + Math.cos(angle) * radius,
    y: centerY + Math.sin(angle) * radius
  };
}
function computePerfectLaunchAngle(fromX, fromY, fromRadius, direction, toX, toY) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const distance = Math.hypot(dx, dy);
  if (distance <= fromRadius + 1e-4) {
    return null;
  }
  const alpha = Math.atan2(dy, dx);
  const offset = Math.acos(clamp(fromRadius / distance, -1, 1));
  return direction === 1 ? alpha - offset : alpha + offset;
}
function closestPointOnSegment(ax, ay, bx, by, px, py) {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq <= 1e-9) {
    return { x: ax, y: ay, dist: Math.hypot(px - ax, py - ay), t: 0 };
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy), t };
}
function segmentToHorizontalSegmentDistance(ax, ay, bx, by, x1, x2, ly) {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  if ((ay - ly) * (by - ly) <= 0 && Math.abs(by - ay) > 1e-9) {
    const t = (ly - ay) / (by - ay);
    const ix = ax + (bx - ax) * t;
    if (ix >= minX && ix <= maxX) {
      return 0;
    }
  }
  const d1 = closestPointOnSegment(ax, ay, bx, by, minX, ly).dist;
  const d2 = closestPointOnSegment(ax, ay, bx, by, maxX, ly).dist;
  const d3 = closestPointOnSegment(minX, ly, maxX, ly, ax, ay).dist;
  const d4 = closestPointOnSegment(minX, ly, maxX, ly, bx, by).dist;
  return Math.min(d1, d2, d3, d4);
}
function rayToPointDistance(originX, originY, dirX, dirY, targetX, targetY) {
  const vx = targetX - originX;
  const vy = targetY - originY;
  const forwardDist = vx * dirX + vy * dirY;
  if (forwardDist <= 0) {
    return { dist: Math.hypot(vx, vy), forwardDist };
  }
  const closestX = originX + dirX * forwardDist;
  const closestY = originY + dirY * forwardDist;
  return {
    dist: Math.hypot(targetX - closestX, targetY - closestY),
    forwardDist
  };
}
function getSatellitePosition(ring, blocker) {
  const r = ring.radius + blocker.orbitOffset;
  return {
    x: ring.x + Math.cos(blocker.angle) * r,
    y: ring.y + Math.sin(blocker.angle) * r
  };
}
function getLaserGateState(gate) {
  const wrapped = (gate.phase % gate.cyclePeriod + gate.cyclePeriod) % gate.cyclePeriod;
  const norm = wrapped / gate.cyclePeriod;
  const openEnd = Math.max(0.1, 1 - gate.warnFraction - gate.activeFraction);
  if (norm < openEnd) return "open";
  if (norm < openEnd + gate.warnFraction) return "warn";
  return "active";
}
function getDifficultyForIndex(index, score = 0) {
  if (index <= 0) {
    return {
      tier: 0,
      radius: 56,
      angularSpeed: 2.35,
      verticalGap: 205,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: Number.POSITIVE_INFINITY,
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance: 0
    };
  }
  const tier = getTierForScore(score);
  const withinTier = clamp(score % 10 / 9, 0, 1);
  const shardChance = index >= 2 ? 0.46 : 0;
  if (tier === 0) {
    const earlyT = clamp((index - 1) / 7, 0, 1);
    const p = Math.max(withinTier, earlyT * 0.7);
    return {
      tier,
      radius: lerp(54, 49, p),
      angularSpeed: lerp(2.42, 2.78, p),
      verticalGap: lerp(204, 214, p),
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(6.8, 5.6, p),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (tier === 1) {
    return {
      tier,
      radius: lerp(48, 44, withinTier),
      angularSpeed: lerp(2.96, 3.3, withinTier),
      verticalGap: lerp(216, 224, withinTier),
      driftAmp: lerp(50, 68, withinTier),
      driftAmpY: 0,
      driftSpeed: lerp(1.5, 1.9, withinTier),
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(5.1, 4.45, withinTier),
      blockerCount: index % 2 === 1 ? 1 : 0,
      blockerSpeed: lerp(1.45, 1.75, withinTier),
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (tier === 2) {
    return {
      tier,
      radius: lerp(44, 41, withinTier),
      angularSpeed: lerp(3.38, 3.75, withinTier),
      verticalGap: lerp(226, 234, withinTier),
      driftAmp: lerp(62, 82, withinTier),
      driftAmpY: index % 2 === 0 ? lerp(15, 23, withinTier) : 10,
      driftSpeed: lerp(1.88, 2.28, withinTier),
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(4.25, 3.7, withinTier),
      blockerCount: index % 3 === 0 ? 2 : 1,
      blockerSpeed: lerp(1.8, 2.15, withinTier),
      specialRingChance: 0.68,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (tier === 3) {
    return {
      tier,
      radius: lerp(41, 38, withinTier),
      angularSpeed: lerp(3.82, 4.18, withinTier),
      verticalGap: lerp(234, 244, withinTier),
      driftAmp: lerp(70, 88, withinTier),
      driftAmpY: lerp(18, 26, withinTier),
      driftSpeed: lerp(2.2, 2.6, withinTier),
      pulseAmp: lerp(5.5, 7.8, withinTier),
      pulseSpeed: lerp(2.5, 3.05, withinTier),
      decayTotal: lerp(3.6, 3.15, withinTier),
      blockerCount: index % 2 === 0 ? 2 : 1,
      blockerSpeed: lerp(2.1, 2.45, withinTier),
      specialRingChance: 0.58,
      laserGateChance: 0.68,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (tier === 4) {
    return {
      tier,
      radius: lerp(38, 36, withinTier),
      angularSpeed: lerp(4.2, 4.5, withinTier),
      verticalGap: lerp(242, 250, withinTier),
      driftAmp: lerp(78, 94, withinTier),
      driftAmpY: lerp(22, 28, withinTier),
      driftSpeed: lerp(2.55, 2.9, withinTier),
      pulseAmp: lerp(7.2, 8.6, withinTier),
      pulseSpeed: lerp(2.95, 3.3, withinTier),
      decayTotal: lerp(3.1, 2.75, withinTier),
      blockerCount: 2,
      blockerSpeed: lerp(2.4, 2.7, withinTier),
      specialRingChance: 0.62,
      laserGateChance: 0.45,
      gravityWellChance: 0.62,
      shardChance
    };
  }
  const extra = Math.min(tier - 5, 6);
  return {
    tier,
    radius: clamp(36 - extra * 0.6, 32, 36),
    angularSpeed: 4.55 + extra * 0.2 + withinTier * 0.14,
    verticalGap: 248 + Math.min(extra * 4, 16),
    driftAmp: clamp(86 + extra * 3, 86, 102),
    driftAmpY: clamp(24 + extra * 2, 24, 32),
    driftSpeed: 2.9 + extra * 0.16 + withinTier * 0.1,
    pulseAmp: clamp(8.2 + extra * 0.3, 8.2, 9.4),
    pulseSpeed: 3.3 + extra * 0.2,
    decayTotal: Math.max(2.15, 2.7 - extra * 0.12 - withinTier * 0.06),
    blockerCount: extra >= 1 && index % 3 === 0 ? 3 : 2,
    blockerSpeed: 2.7 + extra * 0.16,
    specialRingChance: 0.68,
    laserGateChance: 0.5,
    gravityWellChance: 0.55,
    shardChance
  };
}
function getEndlessJumpDifficulty(index, rng = Math.random) {
  if (index <= 0) {
    return {
      tier: 0,
      radius: 56,
      angularSpeed: 1.78,
      verticalGap: 204,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: Number.POSITIVE_INFINITY,
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance: 0
    };
  }
  const shardChance = index >= 2 ? 0.46 : 0;
  if (index <= 3) {
    const t = clamp((index - 1) / 2, 0, 1);
    return {
      tier: 0,
      radius: lerp(55, 53, t),
      angularSpeed: lerp(1.78, 1.9, t),
      verticalGap: lerp(202, 208, t),
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(7.2, 6.4, t),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (index <= 7) {
    const t = clamp((index - 4) / 3, 0, 1);
    return {
      tier: 0,
      radius: lerp(52.5, 50, t),
      angularSpeed: lerp(1.94, 2.18, t),
      verticalGap: lerp(208, 214, t),
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(6.2, 5.4, t),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (index <= 12) {
    const t = clamp((index - 8) / 4, 0, 1);
    const driftChance = lerp(0.45, 0.72, t);
    const hasDrift = index === 8 || rng() < driftChance;
    return {
      tier: 1,
      radius: lerp(49.5, 48, t),
      angularSpeed: lerp(2.18, 2.26, t),
      verticalGap: lerp(214, 220, t),
      driftAmp: hasDrift ? lerp(15, 28, t) : 0,
      driftAmpY: 0,
      driftSpeed: hasDrift ? lerp(1.25, 1.55, t) : 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(5.2, 4.7, t),
      blockerCount: 0,
      blockerSpeed: 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (index <= 18) {
    const t = clamp((index - 13) / 5, 0, 1);
    const blockerChance = lerp(0.3, 0.48, t);
    const hasBlocker = index === 13 || rng() < blockerChance;
    const driftAmp = hasBlocker ? index <= 15 ? 0 : lerp(10, 16, clamp((index - 16) / 2, 0, 1)) : lerp(26, 38, t);
    const driftSpeed = driftAmp > 0 ? hasBlocker ? 1.25 : lerp(1.55, 1.85, t) : 0;
    return {
      tier: 1,
      radius: lerp(47.5, 45, t),
      angularSpeed: lerp(2.26, 2.38, t),
      verticalGap: lerp(220, 226, t),
      driftAmp,
      driftAmpY: 0,
      driftSpeed,
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(4.6, 4.15, t),
      blockerCount: hasBlocker ? 1 : 0,
      blockerSpeed: hasBlocker ? lerp(1.35, 1.65, t) : 0,
      specialRingChance: 0,
      laserGateChance: 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  if (index <= 26) {
    const t = clamp((index - 19) / 7, 0, 1);
    const hasBlocker = index % 2 === 1;
    return {
      tier: index >= 23 ? 3 : 2,
      radius: lerp(44.5, 42, t),
      angularSpeed: lerp(2.4, 2.65, t),
      verticalGap: lerp(226, 234, t),
      driftAmp: lerp(32, 48, t),
      driftAmpY: index % 4 === 0 ? lerp(10, 16, t) : 0,
      driftSpeed: lerp(1.85, 2.2, t),
      pulseAmp: 0,
      pulseSpeed: 0,
      decayTotal: lerp(4.1, 3.55, t),
      blockerCount: hasBlocker ? 1 : 0,
      blockerSpeed: hasBlocker ? lerp(1.65, 1.95, t) : 0,
      specialRingChance: lerp(0.32, 0.52, t),
      laserGateChance: index >= 23 ? 0.3 : 0,
      gravityWellChance: 0,
      shardChance
    };
  }
  const extra = index - 27;
  const u = 1 - Math.exp(-extra / 14);
  const blockerCount = extra >= 6 && index % 3 === 0 ? 2 : 1;
  return {
    tier: index >= 31 ? 4 : 3,
    radius: Math.max(40, lerp(42, 40, u)),
    angularSpeed: lerp(2.65, 3.05, u),
    verticalGap: lerp(234, 246, u),
    driftAmp: lerp(44, 56, u),
    driftAmpY: index % 3 === 0 ? lerp(14, 22, u) : 0,
    driftSpeed: lerp(2.2, 2.6, u),
    pulseAmp: index >= 30 ? lerp(4, 6.5, u) : 0,
    pulseSpeed: index >= 30 ? lerp(2.2, 2.7, u) : 0,
    decayTotal: Math.max(2.65, lerp(3.5, 2.65, u)),
    blockerCount,
    blockerSpeed: lerp(1.95, 2.35, u),
    specialRingChance: 0.55,
    laserGateChance: 0.38,
    gravityWellChance: index >= 31 ? 0.36 : 0,
    shardChance
  };
}
function buildBlockers(ringId, count, speed, rng = Math.random) {
  const blockers = [];
  if (count <= 0) return blockers;
  const startAngle = rng() * Math.PI * 2;
  const blockerDir = rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    blockers.push({
      id: ringId * 1e3 + 10 + i,
      angle: startAngle + i * Math.PI * 2 / count,
      angularSpeed: speed * blockerDir,
      orbitOffset: 17,
      radius: 8.5,
      alive: true
    });
  }
  return blockers;
}
function pickRingKind(chance, rng) {
  if (chance <= 0 || rng() >= chance) return "normal";
  const roll = rng();
  if (roll < 0.38) return "turbo";
  if (roll < 0.76) return "glitch";
  return "warp";
}
function applyRingKindModifiers(ring, kind, tier) {
  ring.kind = kind;
  ring.flipInterval = 0;
  ring.flipTimer = 0;
  ring.flipWarned = false;
  if (kind === "turbo") {
    ring.angularSpeed *= 1.3;
    if (Number.isFinite(ring.decayTotal)) {
      ring.decayTotal = Math.max(2, ring.decayTotal * 0.85);
      ring.decayRemaining = ring.decayTotal;
    }
  } else if (kind === "glitch") {
    const interval = Math.max(1.4, 2.05 - Math.max(0, tier - 2) * 0.14);
    ring.flipInterval = interval;
    ring.flipTimer = interval;
  }
}
function createLaserGateBetween(prevRing, nextRing, id, tier, rng, startOpen = false) {
  const midX = lerp(prevRing.baseX, nextRing.baseX, 0.5);
  const midY = lerp(prevRing.baseY, nextRing.baseY, 0.5);
  const cyclePeriod = Math.max(2, 2.7 - Math.max(0, tier - 3) * 0.15);
  return {
    id,
    x: clamp(midX, -92, 92),
    y: midY,
    halfWidth: 68 + Math.min(tier - 3, 3) * 6,
    cyclePeriod,
    phase: startOpen ? 0 : rng() * cyclePeriod,
    activeFraction: 0.34,
    warnFraction: 0.18,
    alive: true
  };
}
function createGravityWellBetween(prevRing, nextRing, id, tier, rng) {
  const midX = lerp(prevRing.baseX, nextRing.baseX, 0.5);
  const midY = lerp(prevRing.baseY, nextRing.baseY, 0.5);
  const side = midX >= 0 ? -1 : 1;
  const offset = 84 + rng() * 18;
  return {
    id,
    x: clamp(midX + side * offset, -155, 155),
    y: midY + (rng() * 2 - 1) * 14,
    coreRadius: 15,
    influenceRadius: 138,
    strength: 780 + Math.min(Math.max(0, tier - 4), 4) * 95,
    spinPhase: rng() * Math.PI * 2
  };
}
function upgradeRingForScore(ring, score, rng = Math.random, forceSpecial = false) {
  if (ring.captured || ring.index <= 0) return;
  const diff = getDifficultyForIndex(ring.index, score);
  ring.baseRadius = clamp(diff.radius, 32, 56);
  ring.radius = ring.baseRadius;
  ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
  ring.perfectRadius = ring.radius * PERFECT_RATIO;
  ring.angularSpeed = diff.angularSpeed;
  ring.decayTotal = diff.decayTotal;
  ring.decayRemaining = diff.decayTotal;
  const maxSafeX = Math.max(18, MAX_RING_X - diff.driftAmp * 0.62);
  ring.baseX = clamp(ring.baseX, -maxSafeX, maxSafeX);
  ring.driftAmp = diff.driftAmp;
  ring.driftAmpY = diff.driftAmpY;
  ring.driftSpeed = diff.driftSpeed;
  ring.pulseAmp = diff.pulseAmp;
  ring.pulseSpeed = diff.pulseSpeed;
  if (diff.blockerCount > ring.blockers.length) {
    ring.blockers = buildBlockers(ring.id, diff.blockerCount, diff.blockerSpeed, rng);
  }
  if (ring.kind === "normal" && (forceSpecial || diff.specialRingChance > 0)) {
    const kind = forceSpecial ? rng() < 0.5 ? "turbo" : "glitch" : pickRingKind(diff.specialRingChance, rng);
    if (kind !== "normal") {
      applyRingKindModifiers(ring, kind, diff.tier);
    }
  }
}
function generateNextRing(prevRing, nextId, rng = Math.random, score = 0, useEndlessJumpCurve = false) {
  const index = prevRing.index + 1;
  const diff = useEndlessJumpCurve ? getEndlessJumpDifficulty(index, rng) : getDifficultyForIndex(index, score);
  const radiusJitter = index <= 3 ? 0 : (rng() * 2 - 1) * 3.5;
  const baseRadius = clamp(diff.radius + radiusJitter, 32, 56);
  const maxSafeX = Math.max(20, MAX_RING_X - diff.driftAmp * 0.62);
  let baseX;
  if (index === 1) {
    baseX = (rng() < 0.5 ? -1 : 1) * 32;
  } else {
    const preferSign = prevRing.baseX >= 0 ? -1 : 1;
    const magnitude = lerp(24, maxSafeX, rng() * 0.85 + 0.15);
    baseX = clamp(preferSign * magnitude, -maxSafeX, maxSafeX);
  }
  const maxRadius = baseRadius + diff.pulseAmp;
  const minVertical = prevRing.baseRadius + maxRadius + diff.driftAmpY + 80;
  const verticalGap = Math.max(minVertical, diff.verticalGap + (rng() * 2 - 1) * 14);
  const baseY = prevRing.baseY - verticalGap;
  const direction = index <= 6 || rng() < 0.7 ? prevRing.direction === 1 ? -1 : 1 : prevRing.direction;
  const blockers = buildBlockers(nextId, diff.blockerCount, diff.blockerSpeed, rng);
  const ring = {
    id: nextId,
    index,
    kind: "normal",
    baseX,
    baseY,
    x: baseX,
    y: baseY,
    baseRadius,
    radius: baseRadius,
    captureRadius: baseRadius * BASE_CAPTURE_MULTIPLIER,
    perfectRadius: baseRadius * PERFECT_RATIO,
    direction,
    angularSpeed: diff.angularSpeed,
    driftAmp: diff.driftAmp,
    driftAmpY: diff.driftAmpY,
    driftSpeed: diff.driftSpeed,
    driftPhase: rng() * Math.PI * 2,
    pulseAmp: diff.pulseAmp,
    pulseSpeed: diff.pulseSpeed,
    pulsePhase: rng() * Math.PI * 2,
    flipInterval: 0,
    flipTimer: 0,
    flipWarned: false,
    decayTotal: diff.decayTotal,
    decayRemaining: diff.decayTotal,
    blockers,
    captured: false,
    pulse: 0
  };
  const kind = pickRingKind(diff.specialRingChance, rng);
  if (kind !== "normal") {
    applyRingKindModifiers(ring, kind, diff.tier);
  }
  let laserGate = null;
  let gravityWell = null;
  if (diff.gravityWellChance > 0 && rng() < diff.gravityWellChance) {
    gravityWell = createGravityWellBetween(prevRing, ring, nextId * 1e3 + 50, diff.tier, rng);
  } else if (diff.laserGateChance > 0 && rng() < diff.laserGateChance) {
    laserGate = createLaserGateBetween(prevRing, ring, nextId * 1e3 + 30, diff.tier, rng);
  }
  let shard = null;
  if (!laserGate && rng() < diff.shardChance) {
    const perfectAngle = computePerfectLaunchAngle(
      prevRing.baseX,
      prevRing.baseY,
      prevRing.baseRadius,
      prevRing.direction,
      ring.baseX,
      ring.baseY
    );
    if (perfectAngle !== null) {
      const start = getOrbitPosition(
        prevRing.baseX,
        prevRing.baseY,
        prevRing.baseRadius,
        perfectAngle
      );
      const frac = 0.45 + rng() * 0.16;
      shard = {
        id: nextId * 100 + 1,
        x: lerp(start.x, ring.baseX, frac),
        y: lerp(start.y, ring.baseY, frac),
        radius: 10,
        collected: false,
        pulsePhase: rng() * Math.PI * 2
      };
    }
  }
  return { ring, shard, laserGate, gravityWell };
}
function createChronoCrystalBetween(prevRing, nextRing, id, rng = Math.random, exactFraction) {
  const originX = prevRing.captured ? prevRing.x : prevRing.baseX;
  const originY = prevRing.captured ? prevRing.y : prevRing.baseY;
  const perfectAngle = computePerfectLaunchAngle(
    originX,
    originY,
    prevRing.baseRadius,
    prevRing.direction,
    nextRing.baseX,
    nextRing.baseY
  );
  if (perfectAngle === null) return null;
  const start = getOrbitPosition(
    originX,
    originY,
    prevRing.baseRadius,
    perfectAngle
  );
  const frac = typeof exactFraction === "number" ? clamp(exactFraction, 0.3, 0.7) : 0.44 + rng() * 0.16;
  return {
    id,
    x: lerp(start.x, nextRing.baseX, frac),
    y: lerp(start.y, nextRing.baseY, frac),
    radius: 11,
    collected: false,
    pulsePhase: rng() * Math.PI * 2,
    ringIndex: nextRing.index
  };
}

// src/game/storage.ts
var LEGACY_STORAGE_KEY = "orbit_snap_stats_v1";
var STATS_STORAGE_KEY = "orbit_snap_stats_v2";
var VALID_AUDIO = /* @__PURE__ */ new Set(["synthwave", "chiptune", "deepspace"]);
var DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
var PROFILE_ID_REGEX = /^osp_[a-z0-9]{8,32}$/;
var MAX_TOP_ENTRIES = 3;
var MAX_DAILY_DATES_STORED = 60;
function generateLocalProfileId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `osp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toLowerCase()}`;
    }
  } catch {
  }
  const partA = Math.floor(Math.random() * 4294967295).toString(16).padStart(8, "0");
  const partB = (Date.now() >>> 0).toString(16).padStart(8, "0");
  return `osp_${partA}${partB}`;
}
function sanitizeProfileId(raw) {
  if (typeof raw === "string" && PROFILE_ID_REGEX.test(raw.trim())) {
    return raw.trim();
  }
  return generateLocalProfileId();
}
function makeDefaultStats(today = getTodayDateString()) {
  return {
    bestScore: 0,
    dailyBestScore: 0,
    dailyDate: today,
    bestStreak: 0,
    totalRuns: 0,
    totalPerfects: 0,
    shards: 0,
    bestGhost: [],
    dailyBestGhost: [],
    topEndless: [],
    topRevivedEndless: [],
    dailyTopByDate: {},
    selectedSkin: "pulse",
    ownedOrbs: ["pulse"],
    ownedTrails: ["ribbon"],
    selectedTrail: "ribbon",
    ownedTrailColors: ["default"],
    selectedTrailColor: "default",
    ownedProfileFrames: ["none"],
    selectedProfileFrame: "none",
    legendarySetOwned: false,
    adUnlockProgress: {},
    activeOrbTrial: null,
    activeTrailTrial: null,
    dailyBonusDate: null,
    dailyDoubleShardsDate: null,
    dailyDoubleShardsCount: 0,
    rentedOrbIds: [],
    highestRoundReached: 1,
    ownedAudioThemes: ["synthwave"],
    selectedAudioTheme: "synthwave",
    selectedMode: "endless",
    guestNickname: "",
    profileId: generateLocalProfileId(),
    countryCode: "",
    saveRevision: 1,
    lastSavedAt: null,
    lastSyncedUid: null,
    leaderboardOptIn: false,
    welcomeChoiceCompleted: false,
    welcomeChoice: null,
    hapticsEnabled: true,
    xp: 0,
    selectedAura: "none",
    unlockedAchievements: [],
    lifetimeShardsCollected: 0,
    dailyMissions: generateDailyMissionsForDate(today),
    muted: false,
    musicMuted: false,
    pbCuesAudioHaptics: true,
    onboardingCompleted: false,
    firstRunRecoveryUsed: false
  };
}
function sanitizeGhostTimeline(raw) {
  if (!Array.isArray(raw)) return [];
  const cleaned = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const pt = item;
    if (typeof pt.ringIndex === "number" && Number.isFinite(pt.ringIndex) && typeof pt.y === "number" && Number.isFinite(pt.y) && typeof pt.t === "number" && Number.isFinite(pt.t) && pt.t >= 0) {
      cleaned.push({
        ringIndex: Math.max(0, Math.floor(pt.ringIndex)),
        x: typeof pt.x === "number" && Number.isFinite(pt.x) ? pt.x : 0,
        y: pt.y,
        t: pt.t
      });
    }
    if (cleaned.length >= 400) break;
  }
  return cleaned;
}
function compareLeaderboardEntries(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  const streakDiff = (b.bestStreak ?? -1) - (a.bestStreak ?? -1);
  if (streakDiff !== 0) return streakDiff;
  const roundDiff = (b.round ?? -1) - (a.round ?? -1);
  if (roundDiff !== 0) return roundDiff;
  return (b.date ?? "").localeCompare(a.date ?? "");
}
function sanitizeLeaderboardList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const e = item;
    if (typeof e.score !== "number" || !Number.isFinite(e.score) || e.score <= 0) continue;
    const date = typeof e.date === "string" && DATE_REGEX.test(e.date) ? e.date : null;
    const orb = e.orb && VALID_ORB_IDS.has(e.orb) ? e.orb : null;
    const round = typeof e.round === "number" && Number.isFinite(e.round) && e.round >= 1 ? Math.floor(e.round) : null;
    const bestStreak = typeof e.bestStreak === "number" && Number.isFinite(e.bestStreak) && e.bestStreak >= 0 ? Math.floor(e.bestStreak) : null;
    const cleanNick = sanitizeGuestNickname(e.nickname);
    const revivesUsed = typeof e.revivesUsed === "number" && Number.isFinite(e.revivesUsed) && e.revivesUsed >= 1 ? Math.min(2, Math.floor(e.revivesUsed)) : void 0;
    const classicScore = typeof e.classicScore === "number" && Number.isFinite(e.classicScore) && e.classicScore >= 0 ? Math.floor(e.classicScore) : void 0;
    out.push({
      score: Math.floor(e.score),
      date,
      orb,
      round,
      bestStreak,
      nickname: cleanNick ? cleanNick : null,
      ...revivesUsed !== void 0 ? { revivesUsed } : {},
      ...classicScore !== void 0 ? { classicScore } : {},
      ...typeof e.runToken === "string" && e.runToken.length > 0 ? { runToken: e.runToken } : {},
      ...e.legacy ? { legacy: true } : {}
    });
  }
  return out.sort(compareLeaderboardEntries).slice(0, MAX_TOP_ENTRIES);
}
function sanitizeDailyTopMap(raw) {
  if (!raw || typeof raw !== "object") return {};
  const entries = Object.entries(raw).filter(([date]) => DATE_REGEX.test(date)).sort(([a], [b]) => b.localeCompare(a)).slice(0, MAX_DAILY_DATES_STORED);
  const map = {};
  for (const [date, list] of entries) {
    const cleaned = sanitizeLeaderboardList(list);
    if (cleaned.length > 0) {
      map[date] = cleaned;
    }
  }
  return map;
}
function insertLeaderboardEntry(list, candidate) {
  if (candidate.score <= 0) {
    return { entries: list.map((e) => ({ ...e })), rank: null };
  }
  const filtered = candidate.runToken ? list.filter((e) => e.runToken !== candidate.runToken) : list;
  const tagged = [
    ...filtered.map((e) => ({ entry: { ...e }, isNew: false })),
    { entry: { ...candidate }, isNew: true }
  ];
  tagged.sort((a, b) => {
    const cmp = compareLeaderboardEntries(a.entry, b.entry);
    if (cmp !== 0) return cmp;
    return a.isNew ? -1 : b.isNew ? 1 : 0;
  });
  const top = tagged.slice(0, MAX_TOP_ENTRIES);
  const idx = top.findIndex((item) => item.isNew);
  const rank = idx === 0 ? 1 : idx === 1 ? 2 : idx === 2 ? 3 : null;
  return {
    entries: top.map((item) => item.entry),
    rank
  };
}
function pruneDailyTopMap(map) {
  const keys = Object.keys(map).filter((d) => DATE_REGEX.test(d)).sort((a, b) => b.localeCompare(a)).slice(0, MAX_DAILY_DATES_STORED);
  const next = {};
  for (const k of keys) {
    if (map[k] && map[k].length > 0) {
      next[k] = map[k];
    }
  }
  return next;
}
function sanitizeTrial(raw, validIds) {
  if (!raw || typeof raw !== "object") return null;
  const t = raw;
  if (typeof t.itemId !== "string" || !validIds.has(t.itemId)) return null;
  if (typeof t.runsRemaining !== "number" || !Number.isFinite(t.runsRemaining)) return null;
  const runs = Math.floor(t.runsRemaining);
  if (runs <= 0) return null;
  const source = t.source === "shard_rental" ? "shard_rental" : "ad_trial";
  return { itemId: t.itemId, runsRemaining: Math.min(runs, 10), source };
}
function sanitizeAdProgress(raw) {
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if ((VALID_ORB_IDS.has(k) || VALID_TRAIL_IDS.has(k)) && typeof v === "number" && Number.isFinite(v) && v > 0) {
      out[k] = Math.min(50, Math.floor(v));
    }
  }
  return out;
}
function sanitizeStats(parsed, preserveMuteFlags, todayOverride) {
  const today = todayOverride && DATE_REGEX.test(todayOverride) ? todayOverride : getTodayDateString();
  const parsedDate = typeof parsed.dailyDate === "string" && DATE_REGEX.test(parsed.dailyDate) ? parsed.dailyDate : today;
  const sameDay = parsedDate === today;
  const ownedOrbsRaw = Array.isArray(parsed.ownedOrbs) ? parsed.ownedOrbs.filter((o) => VALID_ORB_IDS.has(o)) : [];
  if (!ownedOrbsRaw.includes("pulse")) ownedOrbsRaw.unshift("pulse");
  const ownedOrbs = Array.from(new Set(ownedOrbsRaw));
  const skin = parsed.selectedSkin && VALID_ORB_IDS.has(parsed.selectedSkin) ? parsed.selectedSkin : "pulse";
  const ownedTrailsRaw = Array.isArray(parsed.ownedTrails) ? parsed.ownedTrails.filter((t) => VALID_TRAIL_IDS.has(t)) : [];
  if (!ownedTrailsRaw.includes("ribbon")) ownedTrailsRaw.unshift("ribbon");
  const ownedTrails = Array.from(new Set(ownedTrailsRaw));
  const selectedTrail = parsed.selectedTrail && VALID_TRAIL_IDS.has(parsed.selectedTrail) ? parsed.selectedTrail : "ribbon";
  const ownedColorsRaw = Array.isArray(parsed.ownedTrailColors) ? parsed.ownedTrailColors.filter((c) => VALID_TRAIL_COLOR_IDS.has(c)) : [];
  if (!ownedColorsRaw.includes("default")) ownedColorsRaw.unshift("default");
  const ownedTrailColors = Array.from(new Set(ownedColorsRaw));
  const selectedTrailColor = parsed.selectedTrailColor && ownedTrailColors.includes(parsed.selectedTrailColor) ? parsed.selectedTrailColor : "default";
  const ownedFramesRaw = Array.isArray(parsed.ownedProfileFrames) ? parsed.ownedProfileFrames.filter((f) => VALID_PROFILE_FRAME_IDS.has(f)) : [];
  if (!ownedFramesRaw.includes("none")) ownedFramesRaw.unshift("none");
  const ownedProfileFrames = Array.from(new Set(ownedFramesRaw));
  const selectedProfileFrame = parsed.selectedProfileFrame && ownedProfileFrames.includes(parsed.selectedProfileFrame) ? parsed.selectedProfileFrame : "none";
  const legendarySetOwned = Boolean(parsed.legendarySetOwned);
  const adUnlockProgress = sanitizeAdProgress(parsed.adUnlockProgress);
  const activeOrbTrial = sanitizeTrial(parsed.activeOrbTrial, VALID_ORB_IDS);
  const activeTrailTrial = sanitizeTrial(parsed.activeTrailTrial, VALID_TRAIL_IDS);
  const dailyBonusDate = typeof parsed.dailyBonusDate === "string" && DATE_REGEX.test(parsed.dailyBonusDate) ? parsed.dailyBonusDate : null;
  const ownedAudioRaw = Array.isArray(parsed.ownedAudioThemes) ? parsed.ownedAudioThemes.filter((a) => VALID_AUDIO.has(a)) : [];
  if (!ownedAudioRaw.includes("synthwave")) ownedAudioRaw.unshift("synthwave");
  const ownedAudioThemes = Array.from(new Set(ownedAudioRaw));
  const selectedAudioTheme = parsed.selectedAudioTheme && ownedAudioThemes.includes(parsed.selectedAudioTheme) ? parsed.selectedAudioTheme : "synthwave";
  const bestScore = typeof parsed.bestScore === "number" && parsed.bestScore >= 0 ? Math.floor(parsed.bestScore) : 0;
  const rawDailyBest = typeof parsed.dailyBestScore === "number" && parsed.dailyBestScore >= 0 ? Math.floor(parsed.dailyBestScore) : 0;
  const dailyBestScore = sameDay ? rawDailyBest : 0;
  let topEndless = sanitizeLeaderboardList(parsed.topEndless);
  if (bestScore > 0 && !topEndless.some((e) => e.score >= bestScore)) {
    topEndless = insertLeaderboardEntry(topEndless, {
      score: bestScore,
      date: null,
      orb: null,
      round: null,
      bestStreak: null,
      nickname: null,
      legacy: true
    }).entries;
  }
  const topRevivedEndless = sanitizeLeaderboardList(parsed.topRevivedEndless);
  const dailyTopByDate = sanitizeDailyTopMap(parsed.dailyTopByDate);
  if (rawDailyBest > 0) {
    const existingForDate = dailyTopByDate[parsedDate] ?? [];
    if (!existingForDate.some((e) => e.score >= rawDailyBest)) {
      dailyTopByDate[parsedDate] = insertLeaderboardEntry(existingForDate, {
        score: rawDailyBest,
        date: parsedDate,
        orb: null,
        round: null,
        bestStreak: null,
        nickname: null,
        legacy: true
      }).entries;
    }
  }
  const shards = typeof parsed.shards === "number" && parsed.shards >= 0 ? Math.floor(parsed.shards) : 0;
  const xp = typeof parsed.xp === "number" && Number.isFinite(parsed.xp) && parsed.xp >= 0 ? Math.floor(parsed.xp) : 0;
  const currentLevel = getLevelProgress(xp).level;
  const selectedAura = parsed.selectedAura && VALID_AURAS.has(parsed.selectedAura) && isAuraUnlocked(parsed.selectedAura, currentLevel) ? parsed.selectedAura : "none";
  const unlockedAchievements = Array.isArray(parsed.unlockedAchievements) ? Array.from(
    new Set(
      parsed.unlockedAchievements.filter(
        (id) => typeof id === "string" && VALID_ACHIEVEMENT_IDS.has(id)
      )
    )
  ) : [];
  const lifetimeShardsCollected = typeof parsed.lifetimeShardsCollected === "number" && Number.isFinite(parsed.lifetimeShardsCollected) && parsed.lifetimeShardsCollected >= 0 ? Math.max(shards, Math.floor(parsed.lifetimeShardsCollected)) : shards;
  const dailyMissions = ensureDailyMissionsForDate(parsed.dailyMissions, today);
  const derivedBestRound = Math.floor(Math.max(bestScore, rawDailyBest) / 10) + 1;
  const highestRoundReached = typeof parsed.highestRoundReached === "number" && Number.isFinite(parsed.highestRoundReached) && parsed.highestRoundReached >= 1 ? Math.max(derivedBestRound, Math.floor(parsed.highestRoundReached)) : Math.max(1, derivedBestRound);
  const rawDoubleDate = typeof parsed.dailyDoubleShardsDate === "string" && DATE_REGEX.test(parsed.dailyDoubleShardsDate) ? parsed.dailyDoubleShardsDate : null;
  const dailyDoubleShardsDate = rawDoubleDate === today ? today : rawDoubleDate;
  const dailyDoubleShardsCount = rawDoubleDate === today && typeof parsed.dailyDoubleShardsCount === "number" && Number.isFinite(parsed.dailyDoubleShardsCount) && parsed.dailyDoubleShardsCount > 0 ? Math.min(MAX_DAILY_DOUBLE_SHARDS, Math.floor(parsed.dailyDoubleShardsCount)) : 0;
  const rentedOrbIds = Array.isArray(parsed.rentedOrbIds) ? Array.from(
    new Set(
      parsed.rentedOrbIds.filter(
        (id) => typeof id === "string" && VALID_ORB_IDS.has(id)
      )
    )
  ) : [];
  return {
    bestScore: Math.max(bestScore, topEndless[0]?.score ?? 0),
    dailyBestScore: Math.max(dailyBestScore, dailyTopByDate[today]?.[0]?.score ?? 0),
    dailyDate: today,
    bestStreak: typeof parsed.bestStreak === "number" && parsed.bestStreak >= 0 ? Math.floor(parsed.bestStreak) : 0,
    totalRuns: typeof parsed.totalRuns === "number" && parsed.totalRuns >= 0 ? Math.floor(parsed.totalRuns) : 0,
    totalPerfects: typeof parsed.totalPerfects === "number" && parsed.totalPerfects >= 0 ? Math.floor(parsed.totalPerfects) : 0,
    shards,
    bestGhost: sanitizeGhostTimeline(parsed.bestGhost),
    dailyBestGhost: sameDay ? sanitizeGhostTimeline(parsed.dailyBestGhost) : [],
    topEndless,
    topRevivedEndless,
    dailyTopByDate: pruneDailyTopMap(dailyTopByDate),
    selectedSkin: skin,
    ownedOrbs,
    ownedTrails,
    selectedTrail,
    ownedTrailColors,
    selectedTrailColor,
    ownedProfileFrames,
    selectedProfileFrame,
    legendarySetOwned,
    adUnlockProgress,
    activeOrbTrial,
    activeTrailTrial,
    dailyBonusDate,
    dailyDoubleShardsDate,
    dailyDoubleShardsCount,
    rentedOrbIds,
    highestRoundReached,
    ownedAudioThemes,
    selectedAudioTheme,
    selectedMode: parsed.selectedMode === "daily" ? "daily" : "endless",
    guestNickname: sanitizeGuestNickname(parsed.guestNickname),
    profileId: sanitizeProfileId(parsed.profileId),
    countryCode: sanitizeCountryCode(parsed.countryCode),
    saveRevision: typeof parsed.saveRevision === "number" && Number.isFinite(parsed.saveRevision) && parsed.saveRevision >= 1 ? Math.floor(parsed.saveRevision) : 1,
    lastSavedAt: typeof parsed.lastSavedAt === "string" && !Number.isNaN(Date.parse(parsed.lastSavedAt)) ? parsed.lastSavedAt : null,
    lastSyncedUid: typeof parsed.lastSyncedUid === "string" && parsed.lastSyncedUid.trim().length > 0 && parsed.lastSyncedUid.trim().length <= 128 ? parsed.lastSyncedUid.trim() : null,
    leaderboardOptIn: typeof parsed.leaderboardOptIn === "boolean" ? parsed.leaderboardOptIn : false,
    welcomeChoiceCompleted: typeof parsed.welcomeChoiceCompleted === "boolean" ? parsed.welcomeChoiceCompleted : false,
    welcomeChoice: parsed.welcomeChoice === "guest" || parsed.welcomeChoice === "google" ? parsed.welcomeChoice : null,
    hapticsEnabled: typeof parsed.hapticsEnabled === "boolean" ? parsed.hapticsEnabled : true,
    xp,
    selectedAura,
    unlockedAchievements,
    lifetimeShardsCollected,
    dailyMissions,
    muted: preserveMuteFlags && typeof parsed.muted === "boolean" ? parsed.muted : false,
    musicMuted: preserveMuteFlags && typeof parsed.musicMuted === "boolean" ? parsed.musicMuted : false,
    pbCuesAudioHaptics: typeof parsed.pbCuesAudioHaptics === "boolean" ? parsed.pbCuesAudioHaptics : true,
    onboardingCompleted: typeof parsed.onboardingCompleted === "boolean" ? parsed.onboardingCompleted : typeof parsed.bestScore === "number" && parsed.bestScore > 0 || typeof parsed.totalRuns === "number" && parsed.totalRuns > 1,
    firstRunRecoveryUsed: typeof parsed.firstRunRecoveryUsed === "boolean" ? parsed.firstRunRecoveryUsed : typeof parsed.totalRuns === "number" && parsed.totalRuns > 0
  };
}
function loadStats() {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return makeDefaultStats();
    }
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (raw) {
      return sanitizeStats(JSON.parse(raw), true);
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const migrated = sanitizeStats(JSON.parse(legacyRaw), false);
      window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return makeDefaultStats();
  } catch {
    return makeDefaultStats();
  }
}
function saveStats(stats, bumpRevision = true) {
  try {
    if (bumpRevision) {
      stats.saveRevision = Math.max(1, (stats.saveRevision || 0) + 1);
      stats.lastSavedAt = (/* @__PURE__ */ new Date()).toISOString();
    }
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
  }
}

// src/game/engine.ts
function createCourseRng(seed) {
  if (seed.startsWith("daily-")) {
    return createSeededRngFromString(`orbit-snap-${seed}`);
  }
  return createSeededRngFromString(`orbit-snap-course-${seed}`);
}
function formatPaceLabel(delta) {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded >= 0) {
    return `+${Math.abs(rounded).toFixed(1)}s AHEAD`;
  }
  return `-${Math.abs(rounded).toFixed(1)}s BEHIND`;
}
var OrbitSnapEngine = class {
  phase = "title";
  paused = false;
  mode = "endless";
  rings = [];
  shards = [];
  chronoCrystals = [];
  laserGates = [];
  gravityWells = [];
  particles = [];
  shockwaves = [];
  warpBeams = [];
  floatingTexts = [];
  stars = [];
  shootingStars = [];
  orb;
  currentRingIndex = 0;
  successfulJumps = 0;
  score = 0;
  runShards = 0;
  runPerfects = 0;
  runGrazes = 0;
  runMidflightShards = 0;
  lastRunProgression = null;
  tier = 0;
  streak = 0;
  maxRunStreak = 0;
  feverActive = false;
  feverShield = false;
  isNewBest = false;
  runStartBestScore = 0;
  runRank = null;
  revivedRunRank = null;
  failReason = null;
  /** Phase 2 Endless Revive state (max 2 revives after tutorial; Endless only; zero post-revive jump shield) */
  revivesUsedThisRun = 0;
  reviveCountdown = 0;
  reviveJumpShield = false;
  classicRunScore = null;
  classicRecordedThisRun = false;
  currentRunToken = "";
  trialConsumedThisRun = false;
  runShardsDoubled = false;
  runSeq = 0;
  /** Delta-progression cursors to guarantee zero duplicate XP/missions/shards across revives */
  appliedProgJumps = 0;
  appliedProgPerfects = 0;
  appliedProgGrazes = 0;
  appliedProgShards = 0;
  appliedProgScore = 0;
  appliedProgRound = 1;
  wasAlmostMiss = false;
  lastLaunchTiming = null;
  freeRecoveryAvailable = false;
  freeRecoveryUsedThisRun = false;
  shotHistory = [];
  runElapsed = 0;
  runSeed = "";
  activeChallenge = null;
  runGhostTimeline = [];
  activeGhostTimeline = [];
  paceDelta = null;
  /** Alpha 1.1 / Endless Balance Test Chrono Crystal state */
  chronoJumpsRemaining = 0;
  chronoCollectedCount = 0;
  /** Guaranteed first Chrono Crystal target ring index in jumps 8–12 (Endless only; -1 in Daily/Challenge) */
  guaranteedChronoRingIndex = -1;
  guaranteedChronoSpawned = false;
  chronoPendingLand = false;
  chronoTrackingActive = false;
  chronoJumpsSincePickup = 0;
  lastChronoSpawnRingIndex = -999;
  /** Personal-best chase threshold flags (prevent duplicate alerts on skipped thresholds) */
  pbCueFiveFired = false;
  pbCueOneFired = false;
  pbCueNewBestFired = false;
  /** Input anti-double-tap & post-resume guards */
  startGuardTimer = 0;
  resumeGuardTimer = 0;
  lastLaunchAlmost = false;
  maxParticles = MAX_PARTICLES;
  particleScale = 1;
  cameraY = 0;
  targetCameraY = 0;
  cameraZoom = 1;
  timeScale = 1;
  bulletTimeTimer = 0;
  grazeEdgeFlash = 0;
  shakeTime = 0;
  shakeMagnitude = 0;
  hitStopTimer = 0;
  gameOverTimer = 0;
  elapsed = 0;
  flashAlpha = 0;
  flashColor = "#ffffff";
  palette = getPaletteForScore(0);
  stats;
  hasCustomRng;
  customPickupRng;
  todayFn;
  enableFirstRunRecovery;
  enableStartInputGuard;
  startInputGuardSeconds;
  requireExplicitPlayStart;
  /** True only for runs that began before onboarding was completed (stops repeated prompts on later runs) */
  runHadOnboardingPending = false;
  baseRng;
  rng;
  pickupRng;
  persist;
  nextRingId = 1;
  decayWarnTick = -1;
  shootingStarCooldown = 6.5;
  listeners = /* @__PURE__ */ new Set();
  observer;
  replaySeed;
  constructor(options = {}) {
    this.observer = options.observer;
    this.replaySeed = options.replaySeed;
    this.hasCustomRng = typeof options.rng === "function";
    this.customPickupRng = options.pickupRng;
    this.todayFn = options.todayFn ?? getTodayDateString;
    this.baseRng = options.rng ?? Math.random;
    this.rng = this.baseRng;
    this.pickupRng = options.pickupRng ?? createSeededRngFromString("orbit-snap-pickup-init");
    this.persist = options.persist ?? true;
    this.enableFirstRunRecovery = options.enableFirstRunRecovery ?? this.persist;
    this.enableStartInputGuard = options.enableStartInputGuard ?? this.persist;
    this.startInputGuardSeconds = options.startInputGuardSeconds ?? START_INPUT_GUARD_SECONDS;
    this.requireExplicitPlayStart = options.requireExplicitPlayStart ?? this.persist;
    this.stats = this.persist ? loadStats() : makeDefaultStats(this.todayFn());
    this.mode = this.stats.selectedMode;
    this.initStars();
    this.resetWorld("title");
  }
  onEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(event) {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
  getActiveBestScore() {
    if (this.mode === "challenge" && this.activeChallenge) {
      return this.activeChallenge.targetScore;
    }
    return this.mode === "daily" ? this.stats.dailyBestScore : this.stats.bestScore;
  }
  getChallengeOutcome() {
    if (this.mode !== "challenge" || !this.activeChallenge || this.phase !== "gameover") {
      return null;
    }
    if (this.score > this.activeChallenge.targetScore) return "win";
    if (this.score === this.activeChallenge.targetScore) return "tie";
    return "loss";
  }
  getAssistReasons() {
    const reasons = [];
    if (this.freeRecoveryUsedThisRun) reasons.push("recovery");
    if (this.chronoCollectedCount > 0) reasons.push("chrono");
    if (this.revivesUsedThisRun > 0) reasons.push("revive");
    return reasons;
  }
  canReviveCurrentRun() {
    return this.phase === "gameover" && this.mode === "endless" && this.stats.onboardingCompleted && this.score > 0 && this.revivesUsedThisRun < MAX_REVIVES_PER_RUN;
  }
  getNextReviveShardCost() {
    if (!this.canReviveCurrentRun()) return null;
    return REVIVE_SHARD_COSTS[this.revivesUsedThisRun] ?? null;
  }
  getDailyDoubleShardsUsed() {
    const today = this.todayFn();
    if (this.stats.dailyDoubleShardsDate !== today) return 0;
    return Math.min(MAX_DAILY_DOUBLE_SHARDS, Math.max(0, this.stats.dailyDoubleShardsCount));
  }
  getDailyDoubleShardsRemaining() {
    return Math.max(0, MAX_DAILY_DOUBLE_SHARDS - this.getDailyDoubleShardsUsed());
  }
  canDoubleCurrentRunShards() {
    return this.phase === "gameover" && this.runShards > 0 && !this.runShardsDoubled && this.getDailyDoubleShardsRemaining() > 0;
  }
  hasRentedOrb(id) {
    return this.stats.rentedOrbIds.includes(id);
  }
  getPbRemaining() {
    if (this.mode === "challenge" || this.runStartBestScore <= 0 || this.isNewBest) {
      return null;
    }
    const rem = this.runStartBestScore - this.score;
    return rem >= 1 && rem <= 5 ? rem : null;
  }
  getSnapshot() {
    const ghostKind = this.activeGhostTimeline.length >= 2 ? this.mode === "challenge" ? "rival" : "best" : null;
    const assistReasons = this.getAssistReasons();
    const todayDailyTop = (this.stats.dailyTopByDate[this.stats.dailyDate] ?? []).map((e) => ({
      ...e
    }));
    const lvl = getLevelProgress(this.stats.xp);
    const nextUnlock = getNextUnlockInfo(this.stats);
    return {
      phase: this.phase,
      paused: this.paused,
      mode: this.mode,
      dailyDate: this.stats.dailyDate,
      runSeed: this.runSeed,
      skin: getEffectiveOrbId(this.stats),
      trail: getEffectiveTrailId(this.stats),
      trailColor: this.stats.selectedTrailColor,
      profileFrame: this.stats.selectedProfileFrame,
      aura: this.stats.selectedAura,
      audioTheme: this.stats.selectedAudioTheme,
      activeOrbTrial: this.stats.activeOrbTrial ? { ...this.stats.activeOrbTrial } : null,
      activeTrailTrial: this.stats.activeTrailTrial ? { ...this.stats.activeTrailTrial } : null,
      profileId: this.stats.profileId,
      guestNickname: this.stats.guestNickname,
      countryCode: this.stats.countryCode,
      leaderboardOptIn: this.stats.leaderboardOptIn,
      welcomeChoiceCompleted: this.stats.welcomeChoiceCompleted,
      hapticsEnabled: this.stats.hapticsEnabled,
      saveRevision: this.stats.saveRevision,
      xp: this.stats.xp,
      level: lvl.level,
      xpIntoLevel: lvl.xpIntoLevel,
      xpForNext: lvl.xpForNext,
      pilotTitle: lvl.pilotTitle,
      dailyMissions: this.stats.dailyMissions.missions.map((m) => ({ ...m })),
      unlockedAchievementsCount: this.stats.unlockedAchievements.length,
      totalAchievementsCount: ACHIEVEMENTS.length,
      nextUnlockLabel: nextUnlock.label,
      nextUnlockDetail: nextUnlock.detail,
      nextUnlockRatio: nextUnlock.progressRatio,
      lastRunProgression: this.lastRunProgression ? {
        ...this.lastRunProgression,
        newlyUnlockedAuras: [...this.lastRunProgression.newlyUnlockedAuras],
        completedMissionTitles: [...this.lastRunProgression.completedMissionTitles],
        unlockedAchievementNames: [...this.lastRunProgression.unlockedAchievementNames]
      } : null,
      shards: this.stats.shards,
      runShards: this.runShards,
      score: this.score,
      runElapsed: this.runElapsed,
      tier: this.tier,
      tierLabel: getTierLabel(this.tier),
      bestScore: this.stats.bestScore,
      dailyBestScore: this.stats.dailyBestScore,
      runStartBestScore: this.runStartBestScore,
      pbRemaining: this.getPbRemaining(),
      isNewBest: this.isNewBest,
      runRank: this.runRank,
      revivedRunRank: this.revivedRunRank,
      topEndless: this.stats.topEndless.map((e) => ({ ...e })),
      topRevivedEndless: this.stats.topRevivedEndless.map((e) => ({ ...e })),
      todayDailyTop,
      revivesUsed: this.revivesUsedThisRun,
      maxRevives: MAX_REVIVES_PER_RUN,
      canRevive: this.canReviveCurrentRun(),
      nextReviveShardCost: this.getNextReviveShardCost(),
      reviveCountdown: this.reviveCountdown,
      reviveShieldActive: false,
      classicRunScore: this.classicRunScore,
      canDoubleRunShards: this.canDoubleCurrentRunShards(),
      runShardsDoubled: this.runShardsDoubled,
      dailyDoubleShardsUsed: this.getDailyDoubleShardsUsed(),
      dailyDoubleShardsLimit: MAX_DAILY_DOUBLE_SHARDS,
      dailyDoubleShardsRemaining: this.getDailyDoubleShardsRemaining(),
      streak: this.streak,
      maxRunStreak: this.maxRunStreak,
      feverActive: this.feverActive,
      feverShield: this.feverShield,
      chronoJumpsRemaining: this.chronoJumpsRemaining,
      chronoActive: this.chronoJumpsRemaining > 0,
      chronoCollectedCount: this.chronoCollectedCount,
      runAssisted: assistReasons.length > 0,
      assistReasons,
      medal: getMedalForScore(this.score),
      failReason: this.failReason,
      wasAlmostMiss: this.wasAlmostMiss,
      lastLaunchTiming: this.lastLaunchTiming,
      successfulJumps: this.successfulJumps,
      tutorialActive: this.phase === "playing" && !this.stats.onboardingCompleted && this.successfulJumps === 0,
      aimAssistActive: this.phase === "playing" && this.runHadOnboardingPending && this.successfulJumps < AIM_ASSIST_JUMP_COUNT,
      freeRecoveryAvailable: this.freeRecoveryAvailable,
      freeRecoveryUsedThisRun: this.freeRecoveryUsedThisRun,
      shotHistory: [...this.shotHistory],
      paceDelta: this.paceDelta,
      paceLabel: this.paceDelta !== null ? formatPaceLabel(this.paceDelta) : null,
      ghostKind,
      challenge: this.activeChallenge ? { ...this.activeChallenge } : null,
      challengeOutcome: this.getChallengeOutcome(),
      paletteName: this.palette.name,
      canRestart: this.phase === "gameover" && this.gameOverTimer >= GAMEOVER_LOCKOUT_SECONDS,
      startGuardActive: this.startGuardTimer > 0 || this.resumeGuardTimer > 0,
      pbCuesAudioHaptics: this.stats.pbCuesAudioHaptics
    };
  }
  setPerformanceProfile(maxParticles, particleScale) {
    this.maxParticles = Math.max(20, maxParticles);
    this.particleScale = clamp(particleScale, 0.25, 1);
  }
  pause() {
    if (this.phase !== "playing" || this.paused) return;
    this.paused = true;
    this.emit({ type: "pauseChange", paused: true, snapshot: this.getSnapshot() });
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.resumeGuardTimer = Math.max(this.resumeGuardTimer, RESUME_INPUT_GUARD_SECONDS);
    this.emit({ type: "pauseChange", paused: false, snapshot: this.getSnapshot() });
  }
  startChallenge(challenge, nextPhase = "playing") {
    this.activeChallenge = {
      ...challenge,
      timeline: challenge.timeline.map((pt) => ({ ...pt }))
    };
    this.mode = "challenge";
    this.paused = false;
    this.resetWorld(nextPhase);
  }
  exitChallenge() {
    this.activeChallenge = null;
    this.mode = "endless";
    this.stats.selectedMode = "endless";
    if (this.persist) saveStats(this.stats);
    this.paused = false;
    this.resetWorld("title");
  }
  buyOrEquipTrail(id) {
    const def = getAnyTrailDef(id);
    if (isTrailPermanentlyUnlocked(id, this.stats)) {
      if (!this.stats.ownedTrails.includes(id)) this.stats.ownedTrails.push(id);
      this.stats.selectedTrail = id;
      this.stats.activeTrailTrial = null;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (def.unlockKind === "ads") {
      const done = this.stats.adUnlockProgress[id] ?? 0;
      return {
        ok: false,
        bought: false,
        reason: `Unlock via ${def.adCost} simulated ads (${done}/${def.adCost})`
      };
    }
    if (def.unlockKind === "milestone") {
      return {
        ok: false,
        bought: false,
        reason: `Reach Round ${def.roundMilestone ?? 10} to unlock`
      };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more \u25C6` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedTrails.push(id);
    this.stats.selectedTrail = id;
    this.stats.activeTrailTrial = null;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }
  buyOrEquipOrb(id) {
    const def = getAnyOrbDef(id);
    if (isOrbPermanentlyUnlocked(id, this.stats)) {
      if (!this.stats.ownedOrbs.includes(id)) this.stats.ownedOrbs.push(id);
      this.stats.selectedSkin = id;
      this.stats.activeOrbTrial = null;
      if (this.phase === "title") {
        this.feverShield = this.getActivePerks().startWithShield;
      }
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (def.unlockKind === "shards" && typeof def.shardCost === "number") {
      if (this.stats.shards < def.shardCost) {
        return {
          ok: false,
          bought: false,
          reason: `Need ${def.shardCost - this.stats.shards} more \u25C6`
        };
      }
      this.stats.shards -= def.shardCost;
      this.stats.ownedOrbs.push(id);
      this.stats.selectedSkin = id;
      this.stats.activeOrbTrial = null;
      if (this.phase === "title") {
        this.feverShield = this.getActivePerks().startWithShield;
      }
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: true };
    }
    return { ok: false, bought: false, reason: def.unlockHint };
  }
  /** Rent any locked orb for 10 shards (3 runs, strictly ONCE per orb per profile) */
  rentOrbForShards(id) {
    if (isOrbPermanentlyUnlocked(id, this.stats)) {
      this.selectSkin(id);
      return { ok: true };
    }
    if (this.stats.rentedOrbIds.includes(id)) {
      return {
        ok: false,
        reason: "10 \u25C6 rental already used for this orb (0/1 left)"
      };
    }
    if (this.stats.shards < ORB_RENTAL_COST) {
      return { ok: false, reason: `Need ${ORB_RENTAL_COST - this.stats.shards} more \u25C6 to rent` };
    }
    this.stats.shards -= ORB_RENTAL_COST;
    this.stats.rentedOrbIds.push(id);
    this.stats.activeOrbTrial = {
      itemId: id,
      runsRemaining: ORB_RENTAL_RUNS,
      source: "shard_rental"
    };
    if (this.phase === "title") {
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true };
  }
  /** Grants 1 simulated ad credit toward an ad-unlock orb + activates a 3-run trial if still locked */
  creditSimulatedAdForOrb(id) {
    const def = getAnyOrbDef(id);
    if (def.unlockKind !== "ads" || !def.adCost) {
      return { ok: false, permanentlyUnlocked: false, progress: 0, required: 0 };
    }
    const next = Math.min(def.adCost, (this.stats.adUnlockProgress[id] ?? 0) + 1);
    this.stats.adUnlockProgress[id] = next;
    const unlocked = next >= def.adCost;
    if (unlocked) {
      if (!this.stats.ownedOrbs.includes(id)) this.stats.ownedOrbs.push(id);
      this.stats.selectedSkin = id;
      if (this.stats.activeOrbTrial?.itemId === id) {
        this.stats.activeOrbTrial = null;
      }
    } else {
      this.stats.activeOrbTrial = {
        itemId: id,
        runsRemaining: AD_TRIAL_RUNS,
        source: "ad_trial"
      };
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, permanentlyUnlocked: unlocked, progress: next, required: def.adCost };
  }
  /** Grants 1 simulated ad credit toward an ad-unlock trail + activates a 3-run trial if still locked */
  creditSimulatedAdForTrail(id) {
    const def = getAnyTrailDef(id);
    if (def.unlockKind !== "ads" || !def.adCost) {
      return { ok: false, permanentlyUnlocked: false, progress: 0, required: 0 };
    }
    const next = Math.min(def.adCost, (this.stats.adUnlockProgress[id] ?? 0) + 1);
    this.stats.adUnlockProgress[id] = next;
    const unlocked = next >= def.adCost;
    if (unlocked) {
      if (!this.stats.ownedTrails.includes(id)) this.stats.ownedTrails.push(id);
      this.stats.selectedTrail = id;
      if (this.stats.activeTrailTrial?.itemId === id) {
        this.stats.activeTrailTrial = null;
      }
    } else {
      this.stats.activeTrailTrial = {
        itemId: id,
        runsRemaining: AD_TRIAL_RUNS,
        source: "ad_trial"
      };
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, permanentlyUnlocked: unlocked, progress: next, required: def.adCost };
  }
  buyOrEquipTrailColor(id) {
    const def = getTrailColorDef(id);
    if (this.stats.ownedTrailColors.includes(id)) {
      this.stats.selectedTrailColor = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more \u25C6` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedTrailColors.push(id);
    this.stats.selectedTrailColor = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }
  buyOrEquipProfileFrame(id) {
    const def = getProfileFrameDef(id);
    if (this.stats.ownedProfileFrames.includes(id)) {
      this.stats.selectedProfileFrame = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more \u25C6` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedProfileFrames.push(id);
    this.stats.selectedProfileFrame = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }
  /** Purchase Legendary Set Bundle (250 shards): Eclipse + Cosmic Dust + Royal Gold + Solar Halo Frame */
  buyLegendarySet() {
    if (this.stats.legendarySetOwned) {
      this.stats.selectedSkin = LEGENDARY_SET.orbId;
      this.stats.selectedTrail = LEGENDARY_SET.trailId;
      this.stats.selectedTrailColor = LEGENDARY_SET.trailColorId;
      this.stats.selectedProfileFrame = LEGENDARY_SET.frameId;
      this.stats.activeOrbTrial = null;
      this.stats.activeTrailTrial = null;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < LEGENDARY_SET.cost) {
      return {
        ok: false,
        bought: false,
        reason: `Need ${LEGENDARY_SET.cost - this.stats.shards} more \u25C6`
      };
    }
    this.stats.shards -= LEGENDARY_SET.cost;
    this.stats.legendarySetOwned = true;
    if (!this.stats.ownedOrbs.includes(LEGENDARY_SET.orbId)) {
      this.stats.ownedOrbs.push(LEGENDARY_SET.orbId);
    }
    if (!this.stats.ownedTrails.includes(LEGENDARY_SET.trailId)) {
      this.stats.ownedTrails.push(LEGENDARY_SET.trailId);
    }
    if (!this.stats.ownedTrailColors.includes(LEGENDARY_SET.trailColorId)) {
      this.stats.ownedTrailColors.push(LEGENDARY_SET.trailColorId);
    }
    if (!this.stats.ownedProfileFrames.includes(LEGENDARY_SET.frameId)) {
      this.stats.ownedProfileFrames.push(LEGENDARY_SET.frameId);
    }
    this.stats.selectedSkin = LEGENDARY_SET.orbId;
    this.stats.selectedTrail = LEGENDARY_SET.trailId;
    this.stats.selectedTrailColor = LEGENDARY_SET.trailColorId;
    this.stats.selectedProfileFrame = LEGENDARY_SET.frameId;
    this.stats.activeOrbTrial = null;
    this.stats.activeTrailTrial = null;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }
  /** Optional daily simulated rewarded ad shard bonus (strictly once per calendar day) */
  canClaimDailyAdBonus() {
    return this.stats.dailyBonusDate !== this.todayFn();
  }
  claimDailyAdBonus() {
    const today = this.todayFn();
    if (this.stats.dailyBonusDate === today) {
      return { ok: false, amount: 0, reason: "Daily bonus already claimed today" };
    }
    this.stats.dailyBonusDate = today;
    this.stats.shards += DAILY_AD_BONUS_SHARDS;
    this.stats.lifetimeShardsCollected += DAILY_AD_BONUS_SHARDS;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, amount: DAILY_AD_BONUS_SHARDS };
  }
  /** Optional post-run shard doubling via 1 simulated rewarded ad (strictly once per run, max 3/local day) */
  doubleCurrentRunShards() {
    if (this.phase !== "gameover" || this.runShards <= 0) {
      return { ok: false, bonusAdded: 0, reason: "No run shards to double" };
    }
    if (this.runShardsDoubled) {
      return { ok: false, bonusAdded: 0, reason: "Run shards already doubled" };
    }
    const today = this.todayFn();
    const usedToday = this.stats.dailyDoubleShardsDate === today ? this.stats.dailyDoubleShardsCount : 0;
    if (usedToday >= MAX_DAILY_DOUBLE_SHARDS) {
      return {
        ok: false,
        bonusAdded: 0,
        reason: `Daily \xD72 shards limit reached (0/${MAX_DAILY_DOUBLE_SHARDS} left)`
      };
    }
    const bonus = this.runShards;
    this.runShardsDoubled = true;
    this.runShards += bonus;
    this.stats.shards += bonus;
    this.stats.lifetimeShardsCollected += bonus;
    this.stats.dailyDoubleShardsDate = today;
    this.stats.dailyDoubleShardsCount = usedToday + 1;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, bonusAdded: bonus };
  }
  /** Decrements active temporary orb/trail trial or rental runs strictly once per completed run */
  consumeActiveTrialsOnce() {
    if (this.stats.activeOrbTrial) {
      const rem = this.stats.activeOrbTrial.runsRemaining - 1;
      this.stats.activeOrbTrial = rem > 0 ? { ...this.stats.activeOrbTrial, runsRemaining: rem } : null;
    }
    if (this.stats.activeTrailTrial) {
      const rem = this.stats.activeTrailTrial.runsRemaining - 1;
      this.stats.activeTrailTrial = rem > 0 ? { ...this.stats.activeTrailTrial, runsRemaining: rem } : null;
    }
  }
  /**
   * Phase 2 Endless Revive: Endless only after tutorial, max 2 per run (15 then 30 shards OR 1 sim ad).
   * Restores orb to last safe orbit, retains score, and starts 3s frozen countdown.
   * No automatic first-jump protection and never replenishes Prism shield; next miss counts immediately.
   * Never alters Classic best/ghost/Top 3 or increments totalRuns/trials.
   */
  reviveRun(payment) {
    if (!this.canReviveCurrentRun()) {
      return {
        ok: false,
        revivesUsed: this.revivesUsedThisRun,
        reason: this.mode !== "endless" ? "Revive is available in Endless mode only" : !this.stats.onboardingCompleted ? "Complete tutorial first to unlock Revive" : this.revivesUsedThisRun >= MAX_REVIVES_PER_RUN ? "Maximum 2 revives used this run" : "Revive unavailable"
      };
    }
    const cost = REVIVE_SHARD_COSTS[this.revivesUsedThisRun];
    if (payment === "shards") {
      if (this.stats.shards < cost) {
        return {
          ok: false,
          revivesUsed: this.revivesUsedThisRun,
          reason: `Need ${cost - this.stats.shards} more \u25C6`
        };
      }
      this.stats.shards -= cost;
    }
    this.revivesUsedThisRun += 1;
    this.phase = "playing";
    this.paused = false;
    this.failReason = null;
    this.wasAlmostMiss = false;
    this.gameOverTimer = 0;
    this.hitStopTimer = 0;
    this.bulletTimeTimer = 0;
    this.timeScale = 1;
    this.grazeEdgeFlash = 0;
    this.feverActive = false;
    this.feverShield = false;
    this.reviveCountdown = REVIVE_COUNTDOWN_SECONDS;
    this.reviveJumpShield = false;
    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    ring.decayRemaining = ring.decayTotal;
    this.decayWarnTick = -1;
    let safeAngle = -Math.PI * 0.6;
    if (next) {
      const perfectAngle = computePerfectLaunchAngle(
        ring.x,
        ring.y,
        ring.radius,
        ring.direction,
        next.x,
        next.y
      );
      if (perfectAngle !== null) {
        safeAngle = perfectAngle - ring.direction * 1.25;
      }
    }
    const pos = getOrbitPosition(ring.x, ring.y, ring.radius, safeAngle);
    this.orb.mode = "orbit";
    this.orb.alive = true;
    this.orb.x = pos.x;
    this.orb.y = pos.y;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.angle = safeAngle;
    this.orb.ringId = ring.id;
    this.orb.snapFromRadius = ring.radius;
    this.orb.snapTimer = SNAP_EASE_DURATION;
    this.orb.snapDuration = SNAP_EASE_DURATION;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.orb.trail = [];
    this.cameraY = ring.y;
    this.targetCameraY = ring.y;
    this.flashAlpha = 0.25;
    this.flashColor = "#38f2ff";
    this.floatingTexts.push({
      x: ring.x,
      y: ring.y - ring.radius - 32,
      vy: -30,
      text: `REVIVE ${this.revivesUsedThisRun}/${MAX_REVIVES_PER_RUN}`,
      subtext: "SAFE ORBIT \u2022 SCORE KEPT",
      color: "#38f2ff",
      scale: 1.12,
      age: 0,
      maxAge: 1.4
    });
    if (this.persist) saveStats(this.stats);
    const snap = this.getSnapshot();
    this.emit({ type: "reviveStart", score: this.score, snapshot: snap });
    this.emit({ type: "stateChange", snapshot: snap });
    return { ok: true, revivesUsed: this.revivesUsedThisRun };
  }
  buyOrEquipAudioTheme(id) {
    const def = getAudioThemeDef(id);
    if (this.stats.ownedAudioThemes.includes(id)) {
      this.stats.selectedAudioTheme = id;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return { ok: true, bought: false };
    }
    if (this.stats.shards < def.cost) {
      return { ok: false, bought: false, reason: `Need ${def.cost - this.stats.shards} more \u25C6` };
    }
    this.stats.shards -= def.cost;
    this.stats.ownedAudioThemes.push(id);
    this.stats.selectedAudioTheme = id;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return { ok: true, bought: true };
  }
  setMode(mode) {
    if (this.mode === mode && (mode !== "challenge" || this.activeChallenge)) return;
    if (mode !== "challenge") {
      this.activeChallenge = null;
      this.stats.selectedMode = mode;
      if (this.persist) saveStats(this.stats);
    }
    this.mode = mode;
    this.paused = false;
    this.resetWorld(this.phase === "gameover" ? "title" : this.phase);
  }
  startRunInMode(mode) {
    this.activeChallenge = null;
    this.mode = mode;
    this.stats.selectedMode = mode;
    this.paused = false;
    this.stats.totalRuns += 1;
    if (this.persist) saveStats(this.stats);
    this.resetWorld("playing");
  }
  /** Explicitly starts a run in the currently selected mode (Endless, Daily, or queued Challenge) */
  startSelectedMode() {
    if (this.mode === "challenge" && this.activeChallenge) {
      this.paused = false;
      this.stats.totalRuns += 1;
      if (this.persist) saveStats(this.stats);
      this.resetWorld("playing");
      return;
    }
    this.startRunInMode(this.mode === "daily" ? "daily" : "endless");
  }
  selectSkin(skin) {
    if (!isOrbPermanentlyUnlocked(skin, this.stats)) return false;
    this.stats.selectedSkin = skin;
    this.stats.activeOrbTrial = null;
    if (this.phase === "title") {
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return true;
  }
  selectAura(aura) {
    const level = getLevelProgress(this.stats.xp).level;
    if (!isAuraUnlocked(aura, level)) return false;
    this.stats.selectedAura = aura;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return true;
  }
  setGuestNickname(rawName) {
    const clean = sanitizeGuestNickname(rawName);
    this.stats.guestNickname = clean;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return clean;
  }
  setCountryCode(rawCountry) {
    const clean = sanitizeCountryCode(rawCountry);
    this.stats.countryCode = clean;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return clean;
  }
  /** Explicit player opt-in for Global Top 10 sharing (strict boolean: private/false by default) */
  setLeaderboardOptIn(optIn) {
    const next = optIn === true;
    this.stats.leaderboardOptIn = next;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return next;
  }
  /** Records local completion of the first-launch Welcome screen (never persists auth tokens) */
  setWelcomeChoice(choice) {
    this.stats.welcomeChoiceCompleted = true;
    this.stats.welcomeChoice = choice;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
  }
  /** Independent persistent Haptics setting */
  setHapticsEnabled(enabled) {
    const next = enabled === true;
    this.stats.hapticsEnabled = next;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
    return next;
  }
  /**
   * Atomically replaces the active local profile stats with a validated snapshot
   * (used by Cloud Restore / Conflict Resolution — strictly replaces, never merges/stacks currencies).
   */
  replaceStatsFromSnapshot(nextStats) {
    const clean = sanitizeStats(nextStats, true);
    this.stats = clean;
    if (this.phase === "title") {
      this.mode = clean.selectedMode;
      this.feverShield = this.getActivePerks().startWithShield;
    }
    if (this.persist) saveStats(this.stats, false);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
  }
  /**
   * Determines whether ring generation uses the jump-based Endless curve.
   * Endless and Daily keep their frozen originals; Friend Challenge mirrors its
   * source course via the original seed pattern (`isEndlessCourseSeed`: pure base-36
   * Endless seed -> Endless curve; `daily-...` or legacy hyphenated seed -> Daily curve),
   * while preserving neutral perks, no Chrono Crystals, no Free Save, and no revives.
   */
  usesEndlessCourseCurve() {
    if (this.mode === "endless") return true;
    if (this.mode === "challenge" && this.activeChallenge) {
      return isEndlessCourseSeed(this.activeChallenge.seed);
    }
    return false;
  }
  getActivePerks() {
    if (this.mode === "daily" || this.mode === "challenge") return BASE_NEUTRAL_PERKS;
    return getAnyOrbDef(getEffectiveOrbId(this.stats)).perks;
  }
  setMuted(muted) {
    this.stats.muted = muted;
    if (this.persist) saveStats(this.stats);
  }
  setMusicMuted(musicMuted) {
    this.stats.musicMuted = musicMuted;
    if (this.persist) saveStats(this.stats);
  }
  setPbCuesAudioHaptics(enabled) {
    this.stats.pbCuesAudioHaptics = enabled;
    if (this.persist) saveStats(this.stats);
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
  }
  initStars() {
    this.stars = [];
    const layerConfig = [
      { count: 38, minSize: 0.65, maxSize: 1.15, minDepth: 0.08, maxDepth: 0.16, minAlpha: 0.14, maxAlpha: 0.34, tints: ["#c8dcff", "#e4e9ff", "#b8f0ff"] },
      { count: 28, minSize: 1.1, maxSize: 1.75, minDepth: 0.2, maxDepth: 0.36, minAlpha: 0.26, maxAlpha: 0.54, tints: ["#d8f6ff", "#f2e8ff", "#fff0d6"] },
      { count: 14, minSize: 1.65, maxSize: 2.35, minDepth: 0.42, maxDepth: 0.62, minAlpha: 0.44, maxAlpha: 0.78, tints: ["#ffffff", "#cceeff", "#ffe8f8"] }
    ];
    layerConfig.forEach((cfg, idx) => {
      const layer = idx;
      for (let i = 0; i < cfg.count; i++) {
        const tint = cfg.tints[Math.floor(this.baseRng() * cfg.tints.length)] ?? "#d8f6ff";
        this.stars.push({
          x: this.baseRng(),
          y: this.baseRng(),
          size: lerp(cfg.minSize, cfg.maxSize, this.baseRng()),
          depth: lerp(cfg.minDepth, cfg.maxDepth, this.baseRng()),
          alpha: lerp(cfg.minAlpha, cfg.maxAlpha, this.baseRng()),
          layer,
          tint
        });
      }
    });
  }
  resetWorld(nextPhase) {
    const today = this.todayFn();
    let statsChanged = false;
    if (this.stats.dailyDate !== today) {
      this.stats.dailyDate = today;
      this.stats.dailyBestScore = this.stats.dailyTopByDate[today]?.[0]?.score ?? 0;
      this.stats.dailyBestGhost = [];
      statsChanged = true;
    }
    if (this.stats.dailyMissions.date !== today) {
      this.stats.dailyMissions = ensureDailyMissionsForDate(this.stats.dailyMissions, today);
      statsChanged = true;
    }
    if (this.stats.dailyDoubleShardsDate && this.stats.dailyDoubleShardsDate !== today) {
      this.stats.dailyDoubleShardsDate = today;
      this.stats.dailyDoubleShardsCount = 0;
      statsChanged = true;
    }
    if (statsChanged && this.persist) saveStats(this.stats);
    if (this.mode === "challenge" && this.activeChallenge) {
      this.runSeed = this.activeChallenge.seed;
      this.rng = createCourseRng(this.runSeed);
    } else if (this.mode === "daily") {
      this.runSeed = `daily-${this.stats.dailyDate}`;
      this.rng = createCourseRng(this.runSeed);
    } else {
      this.runSeed = this.replaySeed ?? generateRunSeed(this.baseRng);
      this.rng = this.hasCustomRng ? this.baseRng : createCourseRng(this.runSeed);
    }
    this.pickupRng = this.customPickupRng ?? createSeededRngFromString(`orbit-snap-pickup-${this.runSeed}`);
    if (nextPhase === "playing") this.observer?.start(this.mode, this.runSeed, getEffectiveOrbId(this.stats));
    this.phase = nextPhase;
    this.paused = false;
    this.runHadOnboardingPending = !this.stats.onboardingCompleted;
    this.rings = [];
    this.shards = [];
    this.chronoCrystals = [];
    this.laserGates = [];
    this.gravityWells = [];
    this.particles = [];
    this.shockwaves = [];
    this.warpBeams = [];
    this.floatingTexts = [];
    this.nextRingId = 1;
    this.currentRingIndex = 0;
    this.successfulJumps = 0;
    this.score = 0;
    this.runShards = 0;
    this.runPerfects = 0;
    this.runGrazes = 0;
    this.runMidflightShards = 0;
    this.lastRunProgression = null;
    this.tier = 0;
    this.streak = 0;
    this.maxRunStreak = 0;
    this.feverActive = false;
    this.feverShield = this.getActivePerks().startWithShield;
    this.isNewBest = false;
    this.runStartBestScore = this.getActiveBestScore();
    this.runRank = null;
    this.revivedRunRank = null;
    this.revivesUsedThisRun = 0;
    this.reviveCountdown = 0;
    this.reviveJumpShield = false;
    this.classicRunScore = null;
    this.classicRecordedThisRun = false;
    this.trialConsumedThisRun = false;
    this.runShardsDoubled = false;
    this.runSeq += 1;
    this.currentRunToken = `${this.runSeed}-${this.runSeq}`;
    this.appliedProgJumps = 0;
    this.appliedProgPerfects = 0;
    this.appliedProgGrazes = 0;
    this.appliedProgShards = 0;
    this.appliedProgScore = 0;
    this.appliedProgRound = 1;
    this.pbCueFiveFired = false;
    this.pbCueOneFired = false;
    this.pbCueNewBestFired = false;
    this.chronoJumpsRemaining = 0;
    this.chronoCollectedCount = 0;
    this.guaranteedChronoRingIndex = this.mode === "endless" ? 8 + Math.floor(this.pickupRng() * 5) : -1;
    this.guaranteedChronoSpawned = false;
    this.chronoPendingLand = false;
    this.chronoTrackingActive = false;
    this.chronoJumpsSincePickup = 0;
    this.lastChronoSpawnRingIndex = -999;
    this.failReason = null;
    this.wasAlmostMiss = false;
    this.lastLaunchTiming = null;
    this.lastLaunchAlmost = false;
    this.freeRecoveryUsedThisRun = false;
    this.freeRecoveryAvailable = this.enableFirstRunRecovery && !this.stats.firstRunRecoveryUsed && this.mode === "endless";
    this.shotHistory = [];
    this.runElapsed = 0;
    this.runGhostTimeline = [{ ringIndex: 0, x: 0, y: 0, t: 0 }];
    const savedGhost = this.mode === "challenge" && this.activeChallenge ? this.activeChallenge.timeline : this.mode === "daily" ? this.stats.dailyBestGhost : this.stats.bestGhost;
    this.activeGhostTimeline = savedGhost.map((pt) => ({ ...pt }));
    this.paceDelta = null;
    this.shakeTime = 0;
    this.shakeMagnitude = 0;
    this.hitStopTimer = 0;
    this.gameOverTimer = 0;
    this.flashAlpha = 0;
    this.timeScale = 1;
    this.bulletTimeTimer = 0;
    this.cameraZoom = 1;
    this.grazeEdgeFlash = 0;
    this.decayWarnTick = -1;
    this.palette = getPaletteForScore(0);
    this.startGuardTimer = nextPhase === "playing" && this.enableStartInputGuard ? this.startInputGuardSeconds : 0;
    this.resumeGuardTimer = 0;
    const startDiff = this.usesEndlessCourseCurve() ? getEndlessJumpDifficulty(0) : getDifficultyForIndex(0, 0);
    const startRing = {
      id: this.nextRingId++,
      index: 0,
      kind: "normal",
      baseX: 0,
      baseY: 0,
      x: 0,
      y: 0,
      baseRadius: startDiff.radius,
      radius: startDiff.radius,
      captureRadius: startDiff.radius * BASE_CAPTURE_MULTIPLIER,
      perfectRadius: startDiff.radius * 0.42,
      direction: 1,
      angularSpeed: startDiff.angularSpeed,
      driftAmp: 0,
      driftAmpY: 0,
      driftSpeed: 0,
      driftPhase: 0,
      pulseAmp: 0,
      pulseSpeed: 0,
      pulsePhase: 0,
      flipInterval: 0,
      flipTimer: 0,
      flipWarned: false,
      decayTotal: Number.POSITIVE_INFINITY,
      decayRemaining: Number.POSITIVE_INFINITY,
      blockers: [],
      captured: true,
      pulse: 0
    };
    this.rings.push(startRing);
    for (let i = 0; i < 4; i++) {
      this.spawnNextRing();
    }
    const nextRing = this.rings[1];
    const idealAngle = computePerfectLaunchAngle(
      startRing.x,
      startRing.y,
      startRing.radius,
      startRing.direction,
      nextRing.x,
      nextRing.y
    );
    const startAngle = idealAngle !== null ? idealAngle - startRing.direction * 1.35 : -Math.PI * 0.6;
    const pos = getOrbitPosition(startRing.x, startRing.y, startRing.radius, startAngle);
    this.orb = {
      mode: "orbit",
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: ORB_RADIUS,
      angle: startAngle,
      ringId: startRing.id,
      snapFromRadius: startRing.radius,
      snapTimer: SNAP_EASE_DURATION,
      snapDuration: SNAP_EASE_DURATION,
      enteredRingId: null,
      minDistToEnteredRing: Number.POSITIVE_INFINITY,
      minFlightDistToNext: Number.POSITIVE_INFINITY,
      grazedIds: /* @__PURE__ */ new Set(),
      trail: [],
      alive: true
    };
    this.cameraY = startRing.y;
    this.targetCameraY = startRing.y;
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
  }
  maybeSpawnChronoCrystal(prevRing, nextRing, hasLaserGate, hasShard) {
    if (this.mode !== "endless") return;
    if (!this.guaranteedChronoSpawned) {
      if (nextRing.index < this.guaranteedChronoRingIndex) return;
      if (nextRing.index === this.guaranteedChronoRingIndex) {
        const frac = hasShard ? 0.58 : 0.48;
        const crystal = createChronoCrystalBetween(
          prevRing,
          nextRing,
          nextRing.id * 100 + 7,
          this.pickupRng,
          frac
        );
        if (crystal) {
          this.chronoCrystals.push(crystal);
          this.lastChronoSpawnRingIndex = nextRing.index;
          this.guaranteedChronoSpawned = true;
          this.emit({
            type: "chronoSpawn",
            ringIndex: nextRing.index,
            tier: this.tier
          });
        }
        return;
      }
    }
    if (hasLaserGate) return;
    if (this.chronoJumpsRemaining > 0) return;
    if (this.chronoCrystals.some((c) => !c.collected)) return;
    if (nextRing.index - this.lastChronoSpawnRingIndex < CHRONO_COOLDOWN_JUMPS) return;
    if (this.pickupRng() < CHRONO_SPAWN_CHANCE) {
      const crystal = createChronoCrystalBetween(
        prevRing,
        nextRing,
        nextRing.id * 100 + 7,
        this.pickupRng,
        hasShard ? 0.58 : void 0
      );
      if (crystal) {
        this.chronoCrystals.push(crystal);
        this.lastChronoSpawnRingIndex = nextRing.index;
        this.emit({
          type: "chronoSpawn",
          ringIndex: nextRing.index,
          tier: this.tier
        });
      }
    }
  }
  spawnNextRing() {
    const prev = this.rings[this.rings.length - 1];
    const generated = generateNextRing(
      prev,
      this.nextRingId++,
      this.rng,
      this.score,
      this.usesEndlessCourseCurve()
    );
    this.rings.push(generated.ring);
    if (generated.shard) this.shards.push(generated.shard);
    if (generated.laserGate) this.laserGates.push(generated.laserGate);
    if (generated.gravityWell) this.gravityWells.push(generated.gravityWell);
    this.maybeSpawnChronoCrystal(
      prev,
      generated.ring,
      Boolean(generated.laserGate),
      Boolean(generated.shard)
    );
  }
  getCurrentRing() {
    return this.rings[this.currentRingIndex];
  }
  getNextRing() {
    return this.rings[this.currentRingIndex + 1] ?? null;
  }
  getAimAssistInfo() {
    const active = this.phase === "playing" && this.runHadOnboardingPending && this.successfulJumps < AIM_ASSIST_JUMP_COUNT;
    if (this.orb.mode !== "orbit" || !this.orb.alive) {
      return {
        active,
        aligned: false,
        perfectAligned: false,
        perfectAngle: null,
        windowHalfAngle: 0.25,
        signedErrorRad: null,
        jumpsCompleted: this.successfulJumps
      };
    }
    const current = this.getCurrentRing();
    const next = this.getNextRing();
    if (!next) {
      return {
        active,
        aligned: false,
        perfectAligned: false,
        perfectAngle: null,
        windowHalfAngle: 0.25,
        signedErrorRad: null,
        jumpsCompleted: this.successfulJumps
      };
    }
    const perks = this.getActivePerks();
    const captureMult = (this.feverActive || this.feverShield ? FEVER_CAPTURE_MULTIPLIER : BASE_CAPTURE_MULTIPLIER) * perks.captureRadiusMult;
    const effectiveCapture = next.radius * captureMult;
    const timing = evaluateLaunchTiming(
      current.x,
      current.y,
      current.radius,
      current.direction,
      this.orb.angle,
      next.x,
      next.y,
      effectiveCapture
    );
    const tangent = getTangentVector(this.orb.angle, current.direction);
    const { dist, forwardDist } = rayToPointDistance(
      this.orb.x,
      this.orb.y,
      tangent.x,
      tangent.y,
      next.x,
      next.y
    );
    const aligned = forwardDist > 0 && dist <= effectiveCapture;
    const perfectAligned = forwardDist > 0 && dist <= next.perfectRadius * perks.perfectRadiusMult;
    return {
      active,
      aligned,
      perfectAligned,
      perfectAngle: timing.perfectAngle,
      windowHalfAngle: timing.windowHalfAngle,
      signedErrorRad: timing.signedErrorRad,
      jumpsCompleted: this.successfulJumps
    };
  }
  getAimAlignment() {
    const info = this.getAimAssistInfo();
    return { aligned: info.aligned, perfectAligned: info.perfectAligned };
  }
  handleTap() {
    if (this.paused) {
      return;
    }
    if (this.phase === "title") {
      if (this.requireExplicitPlayStart) {
        return;
      }
      this.phase = "playing";
      this.stats.totalRuns += 1;
      this.startGuardTimer = this.enableStartInputGuard ? this.startInputGuardSeconds : 0;
      if (this.persist) saveStats(this.stats);
      this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      return;
    }
    if (this.phase === "gameover") {
      if (this.gameOverTimer >= GAMEOVER_LOCKOUT_SECONDS) {
        this.stats.totalRuns += 1;
        if (this.persist) saveStats(this.stats);
        this.resetWorld("playing");
      }
      return;
    }
    if (this.startGuardTimer > 0 || this.resumeGuardTimer > 0 || this.reviveCountdown > 0) {
      return;
    }
    if (this.orb.mode === "orbit" && this.orb.alive) {
      this.launchOrb();
    }
  }
  launchOrb() {
    this.observer?.input(-1);
    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    const tangent = getTangentVector(this.orb.angle, ring.direction);
    const perks = this.getActivePerks();
    const launchSpeed = LAUNCH_SPEED * perks.launchSpeedMult;
    if (next) {
      const captureMult = (this.feverActive || this.feverShield ? FEVER_CAPTURE_MULTIPLIER : BASE_CAPTURE_MULTIPLIER) * perks.captureRadiusMult;
      const evalRes = evaluateLaunchTiming(
        ring.x,
        ring.y,
        ring.radius,
        ring.direction,
        this.orb.angle,
        next.x,
        next.y,
        next.radius * captureMult
      );
      this.lastLaunchTiming = evalRes.timing;
      this.lastLaunchAlmost = evalRes.almostMiss;
      if (evalRes.timing === "too_early" || evalRes.timing === "too_late") {
        this.emit({ type: "timingFeedback", timing: evalRes.timing });
      }
    } else {
      this.lastLaunchTiming = null;
      this.lastLaunchAlmost = false;
    }
    const launchOrigin = getOrbitPosition(ring.x, ring.y, ring.radius, this.orb.angle);
    this.orb.x = launchOrigin.x;
    this.orb.y = launchOrigin.y;
    this.orb.mode = "flying";
    this.orb.vx = tangent.x * launchSpeed;
    this.orb.vy = tangent.y * launchSpeed;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.orb.grazedIds.clear();
    this.decayWarnTick = -1;
    const color = this.feverActive ? FEVER_COLOR : this.palette.primary;
    this.spawnParticles(this.orb.x, this.orb.y, 10, color, 80, 210, -tangent.x, -tangent.y, 0.9);
    this.emit({
      type: "launch",
      isFirstJump: this.successfulJumps === 0,
      ringIndex: ring.index,
      timing: this.lastLaunchTiming ?? void 0
    });
  }
  update(rawDt) {
    if (this.paused) return;
    const dt = clamp(rawDt, 0, 0.05);
    if (this.phase === "playing" && dt > 0) this.observer?.input(dt);
    this.elapsed += dt;
    if (this.startGuardTimer > 0) {
      this.startGuardTimer = Math.max(0, this.startGuardTimer - dt);
    }
    if (this.resumeGuardTimer > 0) {
      this.resumeGuardTimer = Math.max(0, this.resumeGuardTimer - dt);
    }
    this.updateShootingStars(dt);
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    }
    if (this.grazeEdgeFlash > 0) {
      this.grazeEdgeFlash = Math.max(0, this.grazeEdgeFlash - dt / (BULLET_TIME_DURATION + 0.06));
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }
    const simDt = dt * this.timeScale;
    this.advanceBulletTime(dt);
    this.updateParticles(simDt);
    this.updateShockwaves(simDt);
    this.updateWarpBeams(simDt);
    this.updateFloatingTexts(simDt);
    if (this.phase === "playing" && this.reviveCountdown > 0) {
      const prevCeil = Math.ceil(this.reviveCountdown);
      this.reviveCountdown = Math.max(0, this.reviveCountdown - dt);
      const nextCeil = Math.ceil(this.reviveCountdown);
      if (this.reviveCountdown === 0) {
        this.resumeGuardTimer = Math.max(this.resumeGuardTimer, RESUME_INPUT_GUARD_SECONDS);
        this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      } else if (nextCeil !== prevCeil) {
        this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      }
      return;
    }
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.updateCameraZoom(dt);
      return;
    }
    if (this.phase === "gameover") {
      this.gameOverTimer += dt;
      if (this.gameOverTimer >= GAMEOVER_LOCKOUT_SECONDS && this.gameOverTimer - dt < GAMEOVER_LOCKOUT_SECONDS) {
        this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
      }
    } else if (this.phase === "playing" && this.orb.alive) {
      this.runElapsed += dt;
    }
    this.updateRings(simDt);
    this.updateHazards(simDt);
    for (const shard of this.shards) {
      if (!shard.collected) {
        shard.pulsePhase += simDt * 4.5;
      }
    }
    for (const crystal of this.chronoCrystals) {
      if (!crystal.collected) {
        crystal.pulsePhase += simDt * 3.8;
      }
    }
    if (this.orb.alive) {
      if (this.orb.mode === "orbit") {
        this.updateOrbitingOrb(simDt);
      } else {
        this.updateFlyingOrb(simDt);
      }
      this.recordTrail(simDt);
    } else {
      this.ageTrail(simDt);
    }
    this.updateCameraZoom(dt);
    const camLerp = 1 - Math.exp(-7.5 * dt);
    this.cameraY = lerp(this.cameraY, this.targetCameraY, camLerp);
  }
  updateShootingStars(dt) {
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.age >= s.maxAge) {
        this.shootingStars.splice(i, 1);
      }
    }
    this.shootingStarCooldown -= dt;
    if (this.shootingStarCooldown <= 0 && this.shootingStars.length === 0) {
      const fromLeft = this.baseRng() < 0.5;
      this.shootingStars.push({
        x: fromLeft ? 0.05 + this.baseRng() * 0.25 : 0.7 + this.baseRng() * 0.25,
        y: 0.06 + this.baseRng() * 0.28,
        vx: (fromLeft ? 1 : -1) * (0.42 + this.baseRng() * 0.22),
        vy: 0.16 + this.baseRng() * 0.14,
        length: 44 + this.baseRng() * 28,
        age: 0,
        maxAge: 0.55 + this.baseRng() * 0.28
      });
      this.shootingStarCooldown = 7 + this.baseRng() * 9;
    }
  }
  advanceBulletTime(dt) {
    if (this.bulletTimeTimer <= 0) {
      this.timeScale = 1;
      return;
    }
    this.bulletTimeTimer = Math.max(0, this.bulletTimeTimer - dt);
    if (this.bulletTimeTimer <= 0) {
      this.timeScale = 1;
      return;
    }
    const remaining = this.bulletTimeTimer / BULLET_TIME_DURATION;
    if (remaining >= 0.55) {
      this.timeScale = BULLET_TIME_SCALE;
    } else {
      const t = clamp(1 - remaining / 0.55, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      this.timeScale = lerp(BULLET_TIME_SCALE, 1, smooth);
    }
  }
  updateCameraZoom(dt) {
    const dilationStrength = clamp((1 - this.timeScale) / (1 - BULLET_TIME_SCALE), 0, 1);
    const targetZoom = 1 + (BULLET_TIME_ZOOM - 1) * dilationStrength;
    const zoomLerp = 1 - Math.exp(-26 * dt);
    this.cameraZoom = lerp(this.cameraZoom, targetZoom, zoomLerp);
    if (this.bulletTimeTimer <= 0 && Math.abs(this.cameraZoom - 1) < 5e-4) {
      this.cameraZoom = 1;
    }
  }
  updateHazards(dt) {
    for (const gate of this.laserGates) {
      if (gate.alive) {
        gate.phase = (gate.phase + dt) % gate.cyclePeriod;
      }
    }
    for (const well of this.gravityWells) {
      well.spinPhase += dt * 2.6;
    }
  }
  updateRings(dt) {
    for (const ring of this.rings) {
      if (!ring.captured) {
        if (ring.driftAmp > 0 || ring.driftAmpY > 0) {
          ring.driftPhase += ring.driftSpeed * dt;
          ring.x = ring.baseX + Math.sin(ring.driftPhase) * ring.driftAmp;
          ring.y = ring.baseY + Math.cos(ring.driftPhase * 1.35) * ring.driftAmpY;
        }
        if (ring.pulseAmp > 0) {
          ring.pulsePhase += ring.pulseSpeed * dt;
          ring.radius = ring.baseRadius + Math.sin(ring.pulsePhase) * ring.pulseAmp;
          ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
          ring.perfectRadius = ring.radius * 0.42;
        }
      } else {
        if (Math.abs(ring.radius - ring.baseRadius) > 0.05) {
          const ease = 1 - Math.exp(-10 * dt);
          ring.radius = lerp(ring.radius, ring.baseRadius, ease);
          ring.captureRadius = ring.radius * BASE_CAPTURE_MULTIPLIER;
          ring.perfectRadius = ring.radius * 0.42;
        }
      }
      for (const blocker of ring.blockers) {
        if (blocker.alive) {
          blocker.angle += blocker.angularSpeed * dt;
        }
      }
      if (ring.pulse > 0) {
        ring.pulse = Math.max(0, ring.pulse - dt * 2.5);
      }
    }
  }
  updateOrbitingOrb(dt) {
    const ring = this.getCurrentRing();
    const speedFactor = this.phase === "title" ? 0.72 : 1;
    const chronoFactor = this.phase === "playing" && this.chronoJumpsRemaining > 0 && this.bulletTimeTimer <= 0 ? CHRONO_ORBIT_SPEED_MULT : 1;
    if (this.phase === "playing" && ring.kind === "glitch" && ring.flipInterval > 0) {
      ring.flipTimer -= dt;
      if (ring.flipTimer <= 0.45 && ring.flipTimer > 0 && !ring.flipWarned) {
        ring.flipWarned = true;
        this.emit({ type: "glitchWarn" });
      }
      if (ring.flipTimer <= 0) {
        ring.direction = ring.direction === 1 ? -1 : 1;
        ring.flipTimer = ring.flipInterval;
        ring.flipWarned = false;
        ring.pulse = 0.85;
        this.spawnParticles(ring.x, ring.y, 12, GLITCH_RING_COLOR, 70, 180);
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 14,
          vy: -42,
          text: "FLIP!",
          color: GLITCH_RING_COLOR,
          scale: 0.9,
          age: 0,
          maxAge: 0.55
        });
        this.emit({ type: "glitchFlip" });
      }
    }
    this.orb.angle += ring.angularSpeed * ring.direction * speedFactor * chronoFactor * dt;
    let displayRadius = ring.radius;
    if (this.orb.snapTimer < this.orb.snapDuration) {
      this.orb.snapTimer = Math.min(this.orb.snapDuration, this.orb.snapTimer + dt);
      const t = this.orb.snapTimer / this.orb.snapDuration;
      const eased = 1 - Math.pow(1 - t, 3);
      displayRadius = lerp(this.orb.snapFromRadius, ring.radius, eased);
    }
    const pos = getOrbitPosition(ring.x, ring.y, displayRadius, this.orb.angle);
    this.orb.x = pos.x;
    this.orb.y = pos.y;
    if (this.phase === "playing" && Number.isFinite(ring.decayTotal)) {
      const decayRate = 1 / this.getActivePerks().decayMult;
      ring.decayRemaining -= dt * decayRate;
      if (ring.decayRemaining <= 1.25 && ring.decayRemaining > 0) {
        const tick = Math.ceil(ring.decayRemaining * 3);
        if (tick !== this.decayWarnTick) {
          this.decayWarnTick = tick;
          this.emit({ type: "decayWarn" });
        }
      }
      if (ring.decayRemaining <= 0) {
        ring.decayRemaining = 0;
        this.crash("decay");
      }
    }
  }
  awardGraze(obstacleId, x, y, label) {
    if (this.orb.grazedIds.has(obstacleId)) return;
    this.orb.grazedIds.add(obstacleId);
    this.runGrazes += 1;
    this.shotHistory.push("graze");
    const base = 2 + this.getActivePerks().grazePointBonus;
    const bonus = this.feverActive ? base * 2 : base;
    this.addScore(bonus);
    this.bulletTimeTimer = BULLET_TIME_DURATION;
    this.timeScale = BULLET_TIME_SCALE;
    this.grazeEdgeFlash = 1;
    this.spawnParticles(x, y, 16, "#38f2ff", 95, 250);
    this.shockwaves.push({
      x,
      y,
      radius: 5,
      maxRadius: 52,
      color: "#38f2ff",
      lineWidth: 2.5,
      age: 0,
      maxAge: 0.32
    });
    this.floatingTexts.push({
      x,
      y: y - 14,
      vy: -56,
      text: `${label} +${bonus}!`,
      color: "#38f2ff",
      scale: 0.96,
      age: 0,
      maxAge: 0.78
    });
    this.emit({ type: "graze", score: this.score, snapshot: this.getSnapshot() });
  }
  updateFlyingOrb(dt) {
    const perks = this.getActivePerks();
    const targetSpeed = LAUNCH_SPEED * perks.launchSpeedMult;
    const grazeMargin = GRAZE_MARGIN + perks.grazeMarginBonus;
    for (const well of this.gravityWells) {
      const dx = well.x - this.orb.x;
      const dy = well.y - this.orb.y;
      const d = Math.hypot(dx, dy);
      if (d > 1 && d < well.influenceRadius) {
        const falloff = Math.pow(1 - d / well.influenceRadius, 1.3);
        const accel = well.strength * falloff;
        this.orb.vx += dx / d * accel * dt;
        this.orb.vy += dy / d * accel * dt;
        const speed = Math.hypot(this.orb.vx, this.orb.vy);
        if (speed > 1e-4) {
          this.orb.vx = this.orb.vx / speed * targetSpeed;
          this.orb.vy = this.orb.vy / speed * targetSpeed;
        }
      }
    }
    const prevX = this.orb.x;
    const prevY = this.orb.y;
    const nextX = prevX + this.orb.vx * dt;
    const nextY = prevY + this.orb.vy * dt;
    const immediateNext = this.getNextRing();
    if (immediateNext) {
      const approach = closestPointOnSegment(
        prevX,
        prevY,
        nextX,
        nextY,
        immediateNext.x,
        immediateNext.y
      );
      if (approach.dist < this.orb.minFlightDistToNext) {
        this.orb.minFlightDistToNext = approach.dist;
      }
    }
    for (const shard of this.shards) {
      if (shard.collected) continue;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, shard.x, shard.y);
      if (seg.dist <= this.orb.radius + shard.radius + 5) {
        shard.collected = true;
        this.runShards += 1;
        this.runMidflightShards += 1;
        this.stats.shards += 1;
        this.stats.lifetimeShardsCollected += 1;
        if (this.persist) saveStats(this.stats);
        const bonus = (this.feverActive ? 6 : 3) + perks.shardWarpBonus;
        this.addScore(bonus);
        this.spawnParticles(shard.x, shard.y, 18, "#ffe156", 90, 260);
        this.shockwaves.push({
          x: shard.x,
          y: shard.y,
          radius: 6,
          maxRadius: 48,
          color: "#ffe156",
          lineWidth: 2.5,
          age: 0,
          maxAge: 0.34
        });
        this.floatingTexts.push({
          x: shard.x,
          y: shard.y - 12,
          vy: -58,
          text: "+1 \u25C6",
          subtext: `+${bonus} PTS`,
          color: "#ffe156",
          scale: 1.08,
          age: 0,
          maxAge: 0.88
        });
        this.emit({
          type: "shard",
          score: this.score,
          shardAmount: 1,
          shardSource: "midflight",
          snapshot: this.getSnapshot()
        });
      }
    }
    for (const crystal of this.chronoCrystals) {
      if (crystal.collected) continue;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, crystal.x, crystal.y);
      if (seg.dist <= this.orb.radius + crystal.radius + 6) {
        crystal.collected = true;
        this.chronoJumpsRemaining = CHRONO_DURATION_JUMPS;
        this.chronoPendingLand = true;
        this.chronoCollectedCount += 1;
        this.chronoTrackingActive = true;
        this.chronoJumpsSincePickup = 0;
        this.lastChronoSpawnRingIndex = Math.max(
          this.lastChronoSpawnRingIndex,
          crystal.ringIndex
        );
        this.spawnParticles(crystal.x, crystal.y, 20, CHRONO_COLOR, 75, 220);
        this.shockwaves.push({
          x: crystal.x,
          y: crystal.y,
          radius: 6,
          maxRadius: 54,
          color: CHRONO_COLOR,
          lineWidth: 2.5,
          age: 0,
          maxAge: 0.38
        });
        this.floatingTexts.push({
          x: crystal.x,
          y: crystal.y - 14,
          vy: -54,
          text: "CHRONO \u2744",
          subtext: "3 SLOW ORBITS",
          color: CHRONO_COLOR,
          scale: 1.08,
          age: 0,
          maxAge: 0.95
        });
        this.emit({
          type: "chronoCollect",
          ringIndex: crystal.ringIndex,
          tier: this.tier,
          score: this.score,
          snapshot: this.getSnapshot()
        });
      }
    }
    for (const well of this.gravityWells) {
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, well.x, well.y);
      const hitDist = Math.max(4, this.orb.radius + well.coreRadius - 2 - perks.hazardForgiveness);
      if (seg.dist <= hitDist) {
        if (this.feverShield) {
          this.feverShield = false;
          this.triggerShake(0.18, 7);
          this.spawnParticles(seg.x, seg.y, 24, FEVER_COLOR, 110, 290);
          this.floatingTexts.push({
            x: seg.x,
            y: seg.y - 16,
            vy: -60,
            text: "SHIELD SAVED!",
            color: FEVER_COLOR,
            scale: 1.08,
            age: 0,
            maxAge: 0.9
          });
          this.emit({ type: "shieldSave", snapshot: this.getSnapshot() });
        } else {
          this.orb.x = seg.x;
          this.orb.y = seg.y;
          this.crash("gravity");
          return;
        }
      } else if (seg.dist <= hitDist + grazeMargin + 6) {
        this.awardGraze(well.id, seg.x, seg.y, "SLINGSHOT");
      }
    }
    for (const gate of this.laserGates) {
      if (!gate.alive) continue;
      if (getLaserGateState(gate) !== "active") continue;
      const d = segmentToHorizontalSegmentDistance(
        prevX,
        prevY,
        nextX,
        nextY,
        gate.x - gate.halfWidth,
        gate.x + gate.halfWidth,
        gate.y
      );
      const hitDist = Math.max(4, this.orb.radius + 3.5 - perks.hazardForgiveness);
      if (d <= hitDist) {
        if (this.feverShield) {
          gate.alive = false;
          this.feverShield = false;
          this.triggerShake(0.18, 7);
          this.spawnParticles(gate.x, gate.y, 28, FEVER_COLOR, 120, 320);
          this.shockwaves.push({
            x: nextX,
            y: gate.y,
            radius: 8,
            maxRadius: 72,
            color: FEVER_COLOR,
            lineWidth: 3.5,
            age: 0,
            maxAge: 0.4
          });
          this.floatingTexts.push({
            x: nextX,
            y: gate.y - 16,
            vy: -60,
            text: "SHIELD SAVED!",
            color: FEVER_COLOR,
            scale: 1.1,
            age: 0,
            maxAge: 0.92
          });
          this.emit({ type: "shieldSave", snapshot: this.getSnapshot() });
        } else {
          this.orb.x = nextX;
          this.orb.y = gate.y;
          this.crash("laser");
          return;
        }
      } else if (d <= hitDist + grazeMargin) {
        this.awardGraze(gate.id, nextX, gate.y, "GRAZE");
      }
    }
    for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
      const ring = this.rings[i];
      for (const blocker of ring.blockers) {
        if (!blocker.alive) continue;
        const bPos = getSatellitePosition(ring, blocker);
        const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, bPos.x, bPos.y);
        const hitDist = Math.max(4, this.orb.radius + blocker.radius - 1.5 - perks.hazardForgiveness);
        if (seg.dist <= hitDist) {
          if (this.feverShield) {
            blocker.alive = false;
            this.feverShield = false;
            this.triggerShake(0.18, 7);
            this.spawnParticles(bPos.x, bPos.y, 26, FEVER_COLOR, 110, 310);
            this.shockwaves.push({
              x: bPos.x,
              y: bPos.y,
              radius: 8,
              maxRadius: 68,
              color: FEVER_COLOR,
              lineWidth: 3.5,
              age: 0,
              maxAge: 0.4
            });
            this.floatingTexts.push({
              x: bPos.x,
              y: bPos.y - 16,
              vy: -62,
              text: "SHIELD SAVED!",
              color: FEVER_COLOR,
              scale: 1.1,
              age: 0,
              maxAge: 0.95
            });
            this.emit({ type: "shieldSave", snapshot: this.getSnapshot() });
          } else {
            this.orb.x = seg.x;
            this.orb.y = seg.y;
            this.crash("blocker");
            return;
          }
        } else if (seg.dist <= hitDist + grazeMargin) {
          this.awardGraze(blocker.id, seg.x, seg.y, "GRAZE");
        }
      }
    }
    const captureMult = (this.feverActive || this.feverShield ? FEVER_CAPTURE_MULTIPLIER : BASE_CAPTURE_MULTIPLIER) * perks.captureRadiusMult;
    for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
      const ring = this.rings[i];
      const effectiveCapture = ring.radius * captureMult;
      const effectivePerfect = ring.perfectRadius * perks.perfectRadiusMult;
      const seg = closestPointOnSegment(prevX, prevY, nextX, nextY, ring.x, ring.y);
      if (seg.dist <= effectiveCapture) {
        if (this.orb.enteredRingId === null) {
          this.orb.enteredRingId = ring.id;
          this.orb.minDistToEnteredRing = seg.dist;
        } else if (this.orb.enteredRingId === ring.id) {
          this.orb.minDistToEnteredRing = Math.min(this.orb.minDistToEnteredRing, seg.dist);
        }
        const dotToNext = (nextX - ring.x) * this.orb.vx + (nextY - ring.y) * this.orb.vy;
        const passedClosest = seg.t < 0.999 || dotToNext >= 0 || seg.dist <= effectivePerfect * 0.45;
        if (passedClosest && this.orb.enteredRingId === ring.id) {
          const isPerfect = this.orb.minDistToEnteredRing <= effectivePerfect;
          this.completeSnap(i, isPerfect, seg.x, seg.y);
          return;
        }
      } else if (this.orb.enteredRingId === ring.id) {
        const isPerfect = this.orb.minDistToEnteredRing <= effectivePerfect;
        this.completeSnap(i, isPerfect, prevX, prevY);
        return;
      }
    }
    this.orb.x = nextX;
    this.orb.y = nextY;
    const currentRing = this.getCurrentRing();
    const topRing = this.rings[this.rings.length - 1];
    if (Math.abs(this.orb.x) > OUT_OF_BOUNDS_X || this.orb.y < topRing.y - 260 || this.orb.y > currentRing.y + 270) {
      const almostFromFlight = immediateNext !== null && this.orb.minFlightDistToNext <= immediateNext.radius * captureMult * 1.28;
      this.wasAlmostMiss = this.lastLaunchAlmost || almostFromFlight;
      const missReason = this.lastLaunchTiming === "too_early" ? "too_early" : this.lastLaunchTiming === "too_late" ? "too_late" : "missed";
      this.crash(missReason);
    }
  }
  completeSnap(targetIndex, isPerfect, snapX, snapY) {
    const landedRing = this.rings[targetIndex];
    const wasTurbo = landedRing.kind === "turbo";
    const triggerWarp = landedRing.kind === "warp" && isPerfect;
    while (this.rings.length - 1 - targetIndex < 4) {
      this.spawnNextRing();
    }
    const finalIndex = triggerWarp ? targetIndex + 1 : targetIndex;
    const skipped = finalIndex - this.currentRingIndex - 1;
    const ring = this.rings[finalIndex];
    for (let k = targetIndex; k <= finalIndex; k++) {
      const r = this.rings[k];
      r.captured = true;
      r.pulse = 1;
      r.decayRemaining = r.decayTotal;
      r.baseX = r.x;
      r.baseY = r.y;
      r.driftAmp = 0;
      r.driftAmpY = 0;
      r.pulseAmp = 0;
      for (const blocker of r.blockers) {
        if (blocker.alive) {
          const bPos = getSatellitePosition(r, blocker);
          this.spawnParticles(bPos.x, bPos.y, 10, this.palette.danger, 50, 160);
          blocker.alive = false;
        }
      }
    }
    const wasFirstJump = this.successfulJumps === 0;
    this.successfulJumps += 1;
    if (!this.stats.onboardingCompleted) {
      this.stats.onboardingCompleted = true;
      if (this.persist) saveStats(this.stats);
    }
    if (this.chronoPendingLand) {
      this.chronoPendingLand = false;
    } else if (this.chronoJumpsRemaining > 0) {
      this.chronoJumpsRemaining = Math.max(0, this.chronoJumpsRemaining - 1);
      if (this.chronoTrackingActive) {
        this.chronoJumpsSincePickup += 1;
        if (this.chronoJumpsSincePickup >= CHRONO_DURATION_JUMPS) {
          this.chronoTrackingActive = false;
          this.emit({
            type: "chronoSurvivedThree",
            tier: this.tier,
            score: this.score
          });
        }
      }
    }
    this.currentRingIndex = finalIndex;
    this.targetCameraY = ring.y;
    if (this.mode === "endless") {
      const upcomingRing = this.rings[finalIndex + 1];
      if (upcomingRing) {
        const upcomingCrystal = this.chronoCrystals.find(
          (c) => !c.collected && c.ringIndex === upcomingRing.index
        );
        if (upcomingCrystal) {
          const nearbyShard = this.shards.some(
            (s) => !s.collected && Math.abs(s.y - upcomingCrystal.y) < 42
          );
          const aligned = createChronoCrystalBetween(
            ring,
            upcomingRing,
            upcomingCrystal.id,
            this.pickupRng,
            nearbyShard ? 0.58 : 0.48
          );
          if (aligned) {
            upcomingCrystal.x = aligned.x;
            upcomingCrystal.y = aligned.y;
          }
        }
      }
    }
    this.runGhostTimeline.push({
      ringIndex: ring.index,
      x: Math.round(ring.x * 10) / 10,
      y: Math.round(ring.y * 10) / 10,
      t: Math.round(this.runElapsed * 1e3) / 1e3
    });
    this.paceDelta = this.computePaceDelta(ring.index, this.runElapsed);
    const finalSnapX = triggerWarp ? ring.x : snapX;
    const finalSnapY = triggerWarp ? ring.y : snapY;
    const dx = finalSnapX - ring.x;
    const dy = finalSnapY - ring.y;
    const distFromCenter = Math.hypot(dx, dy);
    const entryAngle = distFromCenter > 2 ? Math.atan2(dy, dx) : Math.atan2(this.orb.vy, this.orb.vx);
    this.orb.mode = "orbit";
    this.orb.ringId = ring.id;
    this.orb.x = finalSnapX;
    this.orb.y = finalSnapY;
    this.orb.angle = entryAngle;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.snapFromRadius = clamp(distFromCenter, 4, ring.captureRadius);
    this.orb.snapTimer = 0;
    this.orb.snapDuration = SNAP_EASE_DURATION;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.decayWarnTick = -1;
    if (triggerWarp) {
      this.orb.trail = [];
      this.warpBeams.push({
        x1: landedRing.x,
        y1: landedRing.y,
        x2: ring.x,
        y2: ring.y,
        color: WARP_RING_COLOR,
        age: 0,
        maxAge: 0.42
      });
    }
    const perks = this.getActivePerks();
    const wasFever = this.feverActive;
    let gained;
    this.shotHistory.push(triggerWarp || wasTurbo ? "turbo" : isPerfect ? "perfect" : "snap");
    if (isPerfect) {
      this.runPerfects += 1;
      this.streak += wasTurbo ? 2 : 1;
      this.maxRunStreak = Math.max(this.maxRunStreak, this.streak);
      if (this.mode !== "challenge") {
        this.stats.totalPerfects += 1;
        if (this.streak > this.stats.bestStreak) {
          this.stats.bestStreak = this.streak;
        }
      }
      if (this.streak >= perks.feverThreshold) {
        this.feverActive = true;
        this.feverShield = true;
      }
      const comboMult = Math.min(this.streak, MAX_COMBO_MULTIPLIER);
      gained = (this.feverActive ? 2 : 1) + Math.min(comboMult, 3);
      if (wasTurbo) gained *= 2;
      if (triggerWarp) gained += 5 + perks.shardWarpBonus;
      else if (skipped > 0) gained += skipped * 4;
      this.addScore(gained);
      this.hitStopTimer = HITSTOP_PERFECT_SECONDS;
      this.triggerShake(0.15, triggerWarp ? 8 : this.feverActive ? 6.5 : 4.5);
      const burstColor = triggerWarp ? WARP_RING_COLOR : wasTurbo ? TURBO_RING_COLOR : this.feverActive ? FEVER_COLOR : this.palette.accent;
      this.spawnParticles(ring.x, ring.y, triggerWarp ? 40 : this.feverActive ? 34 : 24, burstColor, 100, 340);
      this.shockwaves.push({
        x: ring.x,
        y: ring.y,
        radius: 6,
        maxRadius: ring.radius * (triggerWarp ? 2.9 : this.feverActive ? 2.5 : 2.1),
        color: burstColor,
        lineWidth: triggerWarp ? 4.5 : this.feverActive ? 4 : 3,
        age: 0,
        maxAge: 0.48
      });
      const label = triggerWarp ? "WARP SKIP!" : wasTurbo ? "TURBO PERFECT!" : skipped > 0 ? "HYPER SKIP!" : this.feverActive ? `FEVER \xD7${this.streak}` : "PERFECT!";
      this.floatingTexts.push({
        x: ring.x,
        y: ring.y - ring.radius - 12,
        vy: -64,
        text: label,
        subtext: `+${gained}`,
        color: burstColor,
        scale: triggerWarp || this.feverActive ? 1.25 : 1.12,
        age: 0,
        maxAge: 0.98
      });
      if (triggerWarp) {
        this.flashAlpha = 0.25;
        this.flashColor = WARP_RING_COLOR;
        this.emit({ type: "warp", streak: this.streak, score: this.score, isFirstJump: wasFirstJump });
      } else if (!wasFever && this.feverActive) {
        this.flashAlpha = 0.24;
        this.flashColor = FEVER_COLOR;
        this.emit({ type: "feverStart", streak: this.streak, score: this.score, isFirstJump: wasFirstJump });
      } else {
        this.emit({ type: "perfect", streak: this.streak, score: this.score, isFirstJump: wasFirstJump });
      }
    } else {
      this.streak = 0;
      this.feverActive = false;
      if (wasFever) {
        this.feverShield = false;
      }
      gained = (wasTurbo ? 2 : 1) + skipped * 3;
      this.addScore(gained);
      const snapColor = wasTurbo ? TURBO_RING_COLOR : this.palette.primary;
      this.spawnParticles(snapX, snapY, 14, snapColor, 60, 190);
      this.shockwaves.push({
        x: ring.x,
        y: ring.y,
        radius: ring.radius * 0.75,
        maxRadius: ring.radius * 1.55,
        color: snapColor,
        lineWidth: 2,
        age: 0,
        maxAge: 0.34
      });
      this.floatingTexts.push({
        x: ring.x,
        y: ring.y - ring.radius - 10,
        vy: -48,
        text: wasTurbo ? `TURBO +${gained}` : skipped > 0 ? `SKIP +${gained}` : `+${gained}`,
        color: snapColor,
        scale: 0.95,
        age: 0,
        maxAge: 0.72
      });
      this.emit({ type: "snap", score: this.score, isFirstJump: wasFirstJump });
    }
    while (this.rings.length - 1 - this.currentRingIndex < 4) {
      this.spawnNextRing();
    }
    this.pruneHistory();
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
  }
  addScore(points) {
    const prevTier = this.tier;
    this.score += points;
    this.tier = getTierForScore(this.score);
    this.palette = getPaletteForScore(this.score);
    if (this.tier > prevTier) {
      this.runShards += 1;
      this.stats.shards += 1;
      this.stats.lifetimeShardsCollected += 1;
      if (this.persist) saveStats(this.stats);
      if (!this.usesEndlessCourseCurve()) {
        for (let i = this.currentRingIndex + 1; i < this.rings.length; i++) {
          const forceSpecial = this.tier === 2 && i === this.currentRingIndex + 1;
          upgradeRingForScore(this.rings[i], this.score, this.rng, forceSpecial);
        }
        const currUpgrade = this.getCurrentRing();
        const nextUpgrade = this.getNextRing();
        if (currUpgrade && nextUpgrade) {
          if (this.tier === 3) {
            this.laserGates.push(
              createLaserGateBetween(currUpgrade, nextUpgrade, nextUpgrade.id * 1e3 + 35, this.tier, this.rng, true)
            );
          } else if (this.tier === 4) {
            this.gravityWells.push(
              createGravityWellBetween(currUpgrade, nextUpgrade, nextUpgrade.id * 1e3 + 55, this.tier, this.rng)
            );
          }
        }
      }
      const curr = this.getCurrentRing();
      const tierLabel = getTierLabel(this.tier);
      this.flashAlpha = Math.max(this.flashAlpha, 0.2);
      this.flashColor = this.palette.primary;
      this.shockwaves.push({
        x: curr.x,
        y: curr.y,
        radius: 14,
        maxRadius: 210,
        color: this.palette.primary,
        lineWidth: 3.5,
        age: 0,
        maxAge: 0.62
      });
      this.floatingTexts.push({
        x: curr.x,
        y: curr.y - curr.radius - 68,
        vy: -46,
        text: `ROUND ${this.tier + 1}`,
        subtext: tierLabel,
        color: this.palette.primary,
        scale: 1.22,
        age: 0,
        maxAge: 1.4
      });
      this.emit({
        type: "tierUp",
        tier: this.tier,
        tierLabel,
        score: this.score,
        shardAmount: 1,
        shardSource: "round_up"
      });
    }
    if (this.revivesUsedThisRun === 0 && this.tier + 1 > this.stats.highestRoundReached) {
      this.stats.highestRoundReached = this.tier + 1;
    }
    if (this.mode === "challenge" || this.revivesUsedThisRun > 0) {
      return;
    }
    const activeBest = this.getActiveBestScore();
    if (this.score > activeBest) {
      if (this.mode === "daily") {
        this.stats.dailyBestScore = this.score;
        this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      } else {
        this.stats.bestScore = this.score;
        this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      }
      this.isNewBest = true;
      if (this.persist) saveStats(this.stats);
      if (!this.pbCueNewBestFired && this.runStartBestScore > 0) {
        this.pbCueNewBestFired = true;
        this.pbCueOneFired = true;
        this.pbCueFiveFired = true;
        const ring = this.getCurrentRing();
        this.flashAlpha = 0.22;
        this.flashColor = "#ffe156";
        this.shockwaves.push({
          x: ring.x,
          y: ring.y,
          radius: 12,
          maxRadius: 190,
          color: "#ffe156",
          lineWidth: 3.5,
          age: 0,
          maxAge: 0.65
        });
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 44,
          vy: -54,
          text: this.mode === "daily" ? "\u2605 DAILY BEST \u2605" : "\u2605 NEW BEST \u2605",
          color: "#ffe156",
          scale: 1.25,
          age: 0,
          maxAge: 1.25
        });
        this.emit({ type: "newBest", score: this.score });
      }
      return;
    }
    if (this.runStartBestScore > 0) {
      const remaining = this.runStartBestScore - this.score;
      if (remaining === 1 && !this.pbCueOneFired) {
        this.pbCueOneFired = true;
        this.pbCueFiveFired = true;
        const ring = this.getCurrentRing();
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 42,
          vy: -44,
          text: "1 TO BEST!",
          color: "#ffe156",
          scale: 1.05,
          age: 0,
          maxAge: 0.95
        });
        this.emit({ type: "pbClose1", score: this.score, pbRemaining: 1 });
      } else if (remaining >= 2 && remaining <= 5 && !this.pbCueFiveFired) {
        this.pbCueFiveFired = true;
        const ring = this.getCurrentRing();
        this.floatingTexts.push({
          x: ring.x,
          y: ring.y - ring.radius - 42,
          vy: -42,
          text: `${remaining} TO BEST`,
          color: "#ffe156",
          scale: 0.96,
          age: 0,
          maxAge: 0.9
        });
        this.emit({ type: "pbClose5", score: this.score, pbRemaining: remaining });
      }
    }
  }
  pruneHistory() {
    const keepBehind = 2;
    if (this.currentRingIndex > keepBehind + 2) {
      const removeCount = this.currentRingIndex - keepBehind;
      this.rings.splice(0, removeCount);
      this.currentRingIndex -= removeCount;
    }
    const maxY = this.getCurrentRing().y + 380;
    this.shards = this.shards.filter((s) => !s.collected && s.y < maxY);
    this.chronoCrystals = this.chronoCrystals.filter((c) => !c.collected && c.y < maxY);
    this.laserGates = this.laserGates.filter((g) => g.alive && g.y < maxY);
    this.gravityWells = this.gravityWells.filter((w) => w.y < maxY);
  }
  triggerFreeRecovery(reason) {
    this.freeRecoveryAvailable = false;
    this.freeRecoveryUsedThisRun = true;
    this.stats.firstRunRecoveryUsed = true;
    if (this.persist) saveStats(this.stats);
    const ring = this.getCurrentRing();
    const next = this.getNextRing();
    ring.decayRemaining = ring.decayTotal;
    this.decayWarnTick = -1;
    this.bulletTimeTimer = 0;
    this.timeScale = 1;
    this.grazeEdgeFlash = 0;
    let safeAngle = -Math.PI * 0.6;
    if (next) {
      const perfectAngle = computePerfectLaunchAngle(
        ring.x,
        ring.y,
        ring.radius,
        ring.direction,
        next.x,
        next.y
      );
      if (perfectAngle !== null) {
        safeAngle = perfectAngle - ring.direction * 1.25;
      }
    }
    const pos = getOrbitPosition(ring.x, ring.y, ring.radius, safeAngle);
    this.orb.mode = "orbit";
    this.orb.alive = true;
    this.orb.x = pos.x;
    this.orb.y = pos.y;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.angle = safeAngle;
    this.orb.ringId = ring.id;
    this.orb.snapFromRadius = ring.radius * 1.2;
    this.orb.snapTimer = 0;
    this.orb.snapDuration = SNAP_EASE_DURATION;
    this.orb.enteredRingId = null;
    this.orb.minDistToEnteredRing = Number.POSITIVE_INFINITY;
    this.orb.minFlightDistToNext = Number.POSITIVE_INFINITY;
    this.orb.trail = [];
    this.flashAlpha = 0.24;
    this.flashColor = AIM_GREEN_COLOR;
    this.triggerShake(0.16, 5);
    this.spawnParticles(ring.x, ring.y, 24, AIM_GREEN_COLOR, 70, 220);
    this.shockwaves.push({
      x: ring.x,
      y: ring.y,
      radius: 10,
      maxRadius: ring.radius * 2.4,
      color: AIM_GREEN_COLOR,
      lineWidth: 3.5,
      age: 0,
      maxAge: 0.48
    });
    const headline = this.wasAlmostMiss && reason === "too_early" ? "ALMOST! TOO EARLY" : this.wasAlmostMiss && reason === "too_late" ? "ALMOST! TOO LATE" : reason === "too_early" ? "TOO EARLY!" : reason === "too_late" ? "TOO LATE!" : this.wasAlmostMiss ? "ALMOST!" : "FREE RECOVERY!";
    this.wasAlmostMiss = false;
    this.floatingTexts.push({
      x: ring.x,
      y: ring.y - ring.radius - 28,
      vy: -36,
      text: headline,
      subtext: "FREE SAVE \u2022 TAP IN GREEN",
      color: AIM_GREEN_COLOR,
      scale: 1.08,
      age: 0,
      maxAge: 1.35
    });
    this.emit({ type: "freeRecovery", failReason: reason, snapshot: this.getSnapshot() });
    this.emit({ type: "stateChange", snapshot: this.getSnapshot() });
  }
  crash(reason) {
    if (!this.orb.alive || this.phase === "gameover") return;
    if (this.freeRecoveryAvailable && !this.freeRecoveryUsedThisRun) {
      this.triggerFreeRecovery(reason);
      return;
    }
    if (this.chronoTrackingActive) {
      const jumpsAfter = this.chronoJumpsSincePickup;
      this.chronoTrackingActive = false;
      this.emit({
        type: "chronoDeathAfter",
        failReason: reason,
        tier: this.tier,
        score: this.score,
        jumpsAfterPickup: jumpsAfter
      });
    }
    this.orb.alive = false;
    this.phase = "gameover";
    this.paused = false;
    this.failReason = reason;
    this.shotHistory.push("crash");
    this.gameOverTimer = 0;
    this.hitStopTimer = HITSTOP_CRASH_SECONDS;
    this.bulletTimeTimer = 0;
    this.timeScale = 1;
    this.grazeEdgeFlash = 0;
    this.feverActive = false;
    this.feverShield = false;
    this.streak = 0;
    this.chronoJumpsRemaining = 0;
    this.chronoPendingLand = false;
    this.chronoCrystals = [];
    if (this.mode === "endless" && this.enableFirstRunRecovery && !this.stats.firstRunRecoveryUsed) {
      this.stats.firstRunRecoveryUsed = true;
    }
    this.triggerShake(0.32, 11);
    this.flashAlpha = 0.34;
    this.flashColor = reason === "gravity" ? GRAVITY_WELL_COLOR : this.palette.danger;
    const crashX = clamp(this.orb.x, -OUT_OF_BOUNDS_X + 20, OUT_OF_BOUNDS_X - 20);
    const crashY = this.orb.y;
    const burstColor = reason === "gravity" ? GRAVITY_WELL_COLOR : this.palette.danger;
    this.spawnParticles(crashX, crashY, 40, burstColor, 90, 360);
    this.spawnParticles(crashX, crashY, 16, "#ffffff", 60, 220);
    this.shockwaves.push({
      x: crashX,
      y: crashY,
      radius: 6,
      maxRadius: 115,
      color: burstColor,
      lineWidth: 4,
      age: 0,
      maxAge: 0.45
    });
    if (reason === "too_early" || reason === "too_late" || reason === "missed" && this.wasAlmostMiss) {
      const curr = this.getCurrentRing();
      const label = this.wasAlmostMiss && reason === "too_early" ? "ALMOST! TOO EARLY" : this.wasAlmostMiss && reason === "too_late" ? "ALMOST! TOO LATE" : reason === "too_early" ? "TOO EARLY!" : reason === "too_late" ? "TOO LATE!" : "ALMOST!";
      this.floatingTexts.push({
        x: curr.x,
        y: curr.y - curr.radius - 22,
        vy: -32,
        text: label,
        color: "#ffb830",
        scale: 1.15,
        age: 0,
        maxAge: 0.95
      });
    }
    if (!this.trialConsumedThisRun) {
      this.consumeActiveTrialsOnce();
      this.trialConsumedThisRun = true;
    }
    const today = this.todayFn();
    const effectiveOrb = getEffectiveOrbId(this.stats);
    const snapNickname = sanitizeGuestNickname(this.stats.guestNickname);
    if (this.mode !== "challenge" && this.score > 0) {
      if (this.revivesUsedThisRun === 0) {
        if (!this.classicRecordedThisRun) {
          this.classicRecordedThisRun = true;
          this.classicRunScore = this.score;
          const entry = {
            score: this.score,
            date: this.mode === "daily" ? this.stats.dailyDate : today,
            orb: effectiveOrb,
            round: this.tier + 1,
            bestStreak: this.maxRunStreak,
            nickname: snapNickname ? snapNickname : null
          };
          if (this.mode === "daily") {
            if (this.score > this.stats.dailyBestScore) {
              this.stats.dailyBestScore = this.score;
              if (this.runGhostTimeline.length >= 2 && this.getAssistReasons().length === 0) {
                this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
              }
            }
            const curList = this.stats.dailyTopByDate[this.stats.dailyDate] ?? [];
            const res = insertLeaderboardEntry(curList, entry);
            this.stats.dailyTopByDate[this.stats.dailyDate] = res.entries;
            this.stats.dailyTopByDate = pruneDailyTopMap(this.stats.dailyTopByDate);
            this.runRank = res.rank;
          } else {
            if (this.score > this.stats.bestScore) {
              this.stats.bestScore = this.score;
              if (this.runGhostTimeline.length >= 2 && this.getAssistReasons().length === 0) {
                this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
              }
            }
            const res = insertLeaderboardEntry(this.stats.topEndless, entry);
            this.stats.topEndless = res.entries;
            this.runRank = res.rank;
          }
        }
      } else if (this.mode === "endless") {
        const revivedEntry = {
          score: this.score,
          date: today,
          orb: effectiveOrb,
          round: this.tier + 1,
          bestStreak: this.maxRunStreak,
          nickname: snapNickname ? snapNickname : null,
          revivesUsed: this.revivesUsedThisRun,
          classicScore: this.classicRunScore ?? 0,
          runToken: this.currentRunToken
        };
        const res = insertLeaderboardEntry(this.stats.topRevivedEndless, revivedEntry);
        this.stats.topRevivedEndless = res.entries;
        this.revivedRunRank = res.rank;
      }
    }
    const isRevivedCrash = this.revivesUsedThisRun > 0;
    const deltaJumps = Math.max(0, this.successfulJumps - this.appliedProgJumps);
    const deltaPerfects = Math.max(0, this.runPerfects - this.appliedProgPerfects);
    const deltaGrazes = Math.max(0, this.runGrazes - this.appliedProgGrazes);
    const deltaShards = Math.max(0, this.runMidflightShards - this.appliedProgShards);
    const deltaScore = Math.max(0, this.score - this.appliedProgScore);
    const currentRound = this.tier + 1;
    const prog = applyRunProgression(
      this.stats,
      {
        mode: this.mode,
        score: deltaScore,
        round: currentRound,
        successfulJumps: deltaJumps,
        runPerfects: deltaPerfects,
        maxRunStreak: this.maxRunStreak,
        runGrazes: deltaGrazes,
        runMidflightShards: deltaShards,
        countRunMission: !isRevivedCrash,
        priorRoundRewarded: this.appliedProgRound
      },
      today
    );
    this.appliedProgJumps = this.successfulJumps;
    this.appliedProgPerfects = this.runPerfects;
    this.appliedProgGrazes = this.runGrazes;
    this.appliedProgShards = this.runMidflightShards;
    this.appliedProgScore = this.score;
    this.appliedProgRound = Math.max(this.appliedProgRound, currentRound);
    this.lastRunProgression = {
      runBaseXp: prog.runBaseXp,
      missionXp: prog.missionXp,
      achievementXp: prog.achievementXp,
      totalXpGained: prog.totalXpGained,
      levelBefore: prog.levelBefore,
      levelAfter: prog.levelAfter,
      leveledUp: prog.leveledUp,
      newlyUnlockedAuras: prog.newlyUnlockedAuras,
      completedMissionTitles: prog.completedMissions.map((m) => m.title),
      unlockedAchievementNames: prog.unlockedAchievements.map((a) => a.name)
    };
    if (this.isNewBest && this.mode !== "challenge" && this.revivesUsedThisRun === 0) {
      if (this.mode === "daily") {
        this.stats.dailyBestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      } else {
        this.stats.bestGhost = this.runGhostTimeline.map((pt) => ({ ...pt }));
      }
    }
    if (this.persist) saveStats(this.stats);
    const endSnapshot = this.getSnapshot();
    if (prog.totalXpGained > 0 || prog.completedMissions.length > 0 || prog.unlockedAchievements.length > 0) {
      this.emit({
        type: "progressionUpdated",
        progression: this.lastRunProgression,
        completedMissionIds: prog.completedMissions.map((m) => m.id),
        unlockedAchievementIds: prog.unlockedAchievements.map((a) => a.id),
        snapshot: endSnapshot
      });
    }
    this.emit({ type: "crash", score: this.score, failReason: reason, snapshot: endSnapshot });
    this.emit({ type: "stateChange", snapshot: endSnapshot });
  }
  /** Interpolates the persisted Best-Run Ghost position at the current run elapsed time */
  getGhostState() {
    const timeline = this.activeGhostTimeline;
    if (timeline.length < 2 || this.phase === "title") return null;
    const t = this.runElapsed;
    const first = timeline[0];
    if (t <= first.t) {
      return { x: first.x, y: first.y, ringIndex: first.ringIndex, finished: false };
    }
    const last = timeline[timeline.length - 1];
    if (t >= last.t) {
      return { x: last.x, y: last.y, ringIndex: last.ringIndex, finished: true };
    }
    for (let i = 0; i < timeline.length - 1; i++) {
      const a = timeline[i];
      const b = timeline[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = Math.max(1e-4, b.t - a.t);
        const u = clamp((t - a.t) / span, 0, 1);
        const smooth = u * u * (3 - 2 * u);
        return {
          x: lerp(a.x, b.x, smooth),
          y: lerp(a.y, b.y, smooth),
          ringIndex: u < 0.5 ? a.ringIndex : b.ringIndex,
          finished: false
        };
      }
    }
    return { x: last.x, y: last.y, ringIndex: last.ringIndex, finished: true };
  }
  /** Computes signed pace split (+ahead / -behind in seconds) vs Best-Run Ghost at ringIndex */
  computePaceDelta(ringIndex, elapsed) {
    const timeline = this.activeGhostTimeline;
    if (timeline.length < 2 || ringIndex <= 0) return null;
    const last = timeline[timeline.length - 1];
    if (ringIndex > last.ringIndex) {
      const avgPerRing = Math.max(0.4, last.t / Math.max(1, last.ringIndex));
      const projectedGhostTime = last.t + (ringIndex - last.ringIndex) * avgPerRing;
      return Math.max(0.1, projectedGhostTime - elapsed);
    }
    for (let i = 0; i < timeline.length; i++) {
      const curr = timeline[i];
      if (curr.ringIndex === ringIndex) {
        return curr.t - elapsed;
      }
      if (curr.ringIndex > ringIndex && i > 0) {
        const prev = timeline[i - 1];
        const frac = (ringIndex - prev.ringIndex) / Math.max(1, curr.ringIndex - prev.ringIndex);
        const ghostTime = lerp(prev.t, curr.t, frac);
        return ghostTime - elapsed;
      }
    }
    return null;
  }
  triggerShake(duration, magnitude) {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
  }
  recordTrail(dt) {
    this.ageTrail(dt);
    this.orb.trail.push({
      x: this.orb.x,
      y: this.orb.y,
      age: 0,
      maxAge: this.orb.mode === "flying" ? 0.25 : 0.16,
      fever: this.feverActive,
      hue: this.elapsed * 180 % 360
    });
    if (this.orb.trail.length > 30) {
      this.orb.trail.shift();
    }
  }
  ageTrail(dt) {
    for (let i = this.orb.trail.length - 1; i >= 0; i--) {
      const pt = this.orb.trail[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.orb.trail.splice(i, 1);
      }
    }
  }
  spawnParticles(x, y, count, color, minSpeed, maxSpeed, biasX = 0, biasY = 0, spread = Math.PI * 2) {
    const scaledCount = Math.max(2, Math.round(count * this.particleScale));
    const hasBias = biasX !== 0 || biasY !== 0;
    const baseAngle = hasBias ? Math.atan2(biasY, biasX) : 0;
    for (let i = 0; i < scaledCount; i++) {
      const angle = hasBias ? baseAngle + (this.baseRng() - 0.5) * spread * 2 : this.baseRng() * Math.PI * 2;
      const speed = lerp(minSpeed, maxSpeed, this.baseRng());
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.8 + this.baseRng() * 3.4,
        color,
        alpha: 1,
        age: 0,
        maxAge: 0.32 + this.baseRng() * 0.38,
        drag: 3.4
      });
    }
    if (this.particles.length > this.maxParticles) {
      this.particles.splice(0, this.particles.length - this.maxParticles);
    }
  }
  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = 1 - p.age / p.maxAge;
    }
  }
  updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.age / sw.maxAge;
      const eased = 1 - Math.pow(1 - t, 3);
      sw.radius = lerp(6, sw.maxRadius, eased);
    }
  }
  updateWarpBeams(dt) {
    for (let i = this.warpBeams.length - 1; i >= 0; i--) {
      const wb = this.warpBeams[i];
      wb.age += dt;
      if (wb.age >= wb.maxAge) {
        this.warpBeams.splice(i, 1);
      }
    }
  }
  updateFloatingTexts(dt) {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += dt;
      if (ft.age >= ft.maxAge) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-2.2 * dt);
    }
  }
};

// server/replay.ts
function validCourse(t) {
  return typeof t.seed === "string" && VALID_ORB_IDS.has(t.orb) && (t.mode === "daily" ? t.seed === "daily-" + getUtcDateString(new Date(t.issued)) && isRealUtcCalendarDate(t.seed.slice(6)) : t.mode === "endless" && /^[a-z0-9]{3,12}$/.test(t.seed));
}
function replay(t, steps, now) {
  const age = now - t.issued;
  if (!Number.isFinite(age) || age < 0 || age > 12e5 || !validCourse(t) || !Array.isArray(steps) || steps.length === 0 || steps.length > 72e3) return null;
  let elapsed = 0;
  let taps = 0;
  for (const v of steps) {
    if (v === -1) {
      if (++taps > 1e3) return null;
    } else if (typeof v === "number" && v > 0 && v <= 0.05) elapsed += v;
    else return null;
  }
  if (!taps || elapsed < 0.2 || elapsed * 1e3 > age + 3e3) return null;
  const date = getUtcDateString(new Date(t.issued));
  const game = new OrbitSnapEngine({
    persist: false,
    enableStartInputGuard: true,
    enableFirstRunRecovery: false,
    replaySeed: t.seed,
    todayFn: () => date
  });
  game.stats.onboardingCompleted = true;
  game.stats.selectedSkin = t.orb;
  game.startRunInMode(t.mode);
  for (const step of steps) {
    if (game.phase !== "playing") return null;
    if (step === -1) {
      if (game.orb.mode !== "orbit" || game.startGuardTimer > 0) return null;
      game.handleTap();
    } else game.update(step);
  }
  if (game.phase !== "gameover" || game.score <= 0 || game.getAssistReasons().length) return null;
  return { board: getGlobalBoardId(t.mode, date), score: game.score };
}

// server/service.ts
async function execute(db2, uid, body, now) {
  const profile = db2.collection("rankProfiles").doc(uid);
  const entry = (board, id) => db2.collection("leaderboards").doc(board).collection("entries").doc(id);
  const op = body.op;
  if (!["begin", "finish", "remove"].includes(String(op)) || body.version !== 1) return "invalid";
  return db2.runTransaction(async (tx) => {
    const saved = (await tx.get(profile)).data();
    const state = saved ?? { last: 0, ids: {}, tickets: {} };
    if (op === "remove") {
      for (const [b, id2] of Object.entries(state.ids)) tx.delete(entry(b, id2));
      tx.delete(profile);
      return "removed";
    }
    if (body.consent !== true) return "private";
    if (op === "begin") {
      const course = { seed: body.seed, mode: body.mode, orb: body.orb, issued: now };
      if (!validCourse(course) || now - state.last < 1500) return "unavailable";
      for (const [key3, val] of Object.entries(state.tickets)) if (now - val.issued > 12e5) delete state.tickets[key3];
      const keys = Object.keys(state.tickets);
      if (keys.length >= 5) delete state.tickets[keys.sort((a, b) => state.tickets[a].issued - state.tickets[b].issued)[0]];
      const key2 = randomUUID();
      state.tickets[key2] = course;
      state.last = now;
      tx.set(profile, state);
      return key2;
    }
    const key = body.ticket;
    if (op !== "finish" || typeof key !== "string" || !Object.hasOwn(state.tickets, key)) return "expired";
    const ticket = state.tickets[key];
    delete state.tickets[key];
    const result = replay(ticket, body.steps, now);
    if (!result || result.score !== body.score) {
      tx.set(profile, state);
      return "invalid";
    }
    const { board, score } = result;
    const id = state.ids[board] ?? randomUUID();
    const ref = entry(board, id);
    const previous = (await tx.get(ref)).data();
    if (previous && previous.score >= score) {
      tx.set(profile, state);
      return "unchanged";
    }
    const daily = Object.keys(state.ids).filter((k) => k.startsWith("daily_")).sort();
    if (!state.ids[board] && board.startsWith("daily_") && daily.length >= 90) {
      tx.delete(entry(daily[0], state.ids[daily[0]]));
      delete state.ids[daily[0]];
    }
    state.ids[board] = id;
    const name = sanitizePublicDisplayName(body.name);
    tx.set(ref, {
      boardId: board,
      score,
      displayName: name === uid ? "PILOT" : name,
      countryCode: sanitizeCountryCode(body.country),
      achievedAt: new Date(now).toISOString(),
      sortKey: [String(1e5 - score).padStart(6, "0"), new Date(now).toISOString(), id].join("|"),
      verified: true
    });
    tx.set(profile, state);
    return "accepted";
  });
}

// server/handler.ts
var db;
function rankings() {
  const number = process.env.ORBIT_RANK_PROJECT_NUMBER;
  if (!number || !/^\d{6,16}$/.test(number)) throw Error("Missing rankings project number");
  const authClient = new IdentityPoolClient({
    audience: "//iam.googleapis.com/projects/" + number + "/locations/global/workloadIdentityPools/orbit-prod/providers/vercel",
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    subject_token_supplier: { getSubjectToken: async () => getVercelOidcToken() }
  });
  return db ??= new Firestore({ projectId: "orbit-snap-rankings", authClient });
}
async function handler(req, res) {
  const origin = req.headers.origin;
  const reply = (status, result) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ result }));
  };
  if (origin && !["https://localhost", "https://orbit-snap-nine.vercel.app"].includes(origin)) return reply(403, "origin");
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (process.env.VERCEL_ENV !== "production" || process.env.ORBIT_RANK_ENABLED !== "1") return reply(503, "disabled");
  if (req.method === "GET") {
    const board = new URL(req.url ?? "/", "https://localhost").searchParams.get("board");
    if (!board || !["classic_endless", "daily_" + getUtcDateString(/* @__PURE__ */ new Date())].includes(board)) return reply(400, "invalid");
    try {
      const data = await rankings().collection("leaderboards").doc(board).collection("entries").orderBy("sortKey").limit(10).get();
      const rows = data.docs.map((doc) => doc.data()).filter((d) => d.verified === true).map((d) => ({
        displayName: d.displayName,
        score: d.score,
        countryCode: d.countryCode,
        verified: true
      }));
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "public, s-maxage=15" });
      return res.end(JSON.stringify(rows));
    } catch {
      return reply(503, "unavailable");
    }
  }
  if (req.method !== "POST") return reply(405, "method");
  if (!req.headers.authorization?.startsWith("Bearer ")) return reply(401, "login");
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Buffer.byteLength(JSON.stringify(req.body)) > 18e5) return reply(400, "invalid");
  try {
    const app = getApps().find((a) => a.name === "orbit-ranking") ?? initializeApp({ projectId: "orbit-snap-f64ee" }, "orbit-ranking");
    const token = await getAuth(app).verifyIdToken(req.headers.authorization.slice(7)).catch(() => null);
    if (!token || token.firebase.sign_in_provider !== "google.com") return reply(401, "login");
    const result = await execute(rankings(), token.uid, req.body, Date.now());
    return reply(200, result);
  } catch {
    return reply(503, "unavailable");
  }
}
export {
  handler as default
};
