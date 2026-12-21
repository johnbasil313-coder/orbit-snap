# Orbit Snap — Endless Difficulty Curve Proposal & Run Telemetry Spec (Proposal Only)

> **Status**: Proposal / Design Spec Only — **NOT implemented** in code (core gameplay freeze, physics, spawns, XP, and economy remain untouched in `1.2.1`).

---

## 1. Proposal: Smoother Jump-Based Endless Difficulty Curve

### Problem With Current Score-Threshold Curve
Currently, `getTierForScore(score)` and `getDifficultyForIndex(ringIndex, score)` advance difficulty tiers every **10 points** (`score >= 10, 20, 30, 40`). Because Perfect Streaks (`+2..+4` per jump) and Fever (`×2` points) multiply score rapidly:
- A skilled new player who lands 3–4 consecutive Perfects can hit `score >= 10` by **Jump 4** — immediately hitting Round 2's moving orbits, faster angular speed, and blockers all at once!
- Conversely, a player landing standard snaps takes 10 jumps to hit Round 2.
- Introducing **drift**, **higher spin speed**, and **orbiting blockers** simultaneously at the same threshold causes an abrupt early-R2 death spike.

### Proposed Staggered Curve (Keyed Strictly to `successfulJumps`, Not Score)

Keep scoring, Perfect multipliers, Fever, and Shards **100% intact** for high-score excitement, while decoupling physical ring hazard progression to **successful jumps landed (`J`)** and introducing one new skill dimension at a time:

| Jump Window (`J`) | Primary Focus | Orbital Spin Speed (`rad/s`) | Ring Drift (`driftAmp`) | Orbiting Blockers | Ring Size (`radius`) |
|---|---|---|---|---|---|
| **J = 0–3** | Core rhythm & slingshot timing | Gentle ramp `1.75 → 1.90` | `0` (static) | `0` | Generous `56 → 53` |
| **J = 4–7** | **Stage 1: Speed ramp** | Smooth linear `1.92 → 2.18` | `0` (static) | `0` | `53 → 50` |
| **J = 8–12** | **Stage 2: Introduce Drift** | Hold plateau `2.18 → 2.26` | Gentle horizontal drift `14 → 28 px` (35% → 65% of rings) | `0` | `50 → 48` |
| **J = 13–18** | **Stage 3: Introduce Blockers** | Hold plateau `2.26 → 2.38` | `26 → 38 px` (never max drift + blocker on same ring yet) | **1 blocker** on 25% → 45% of rings (static rings first!) | `48 → 45` |
| **J = 19–26** | **Stage 4: Combined Mechanics** | `2.38 → 2.65` | `32 → 48 px` (+ subtle vertical bob on 20% rings) | 1 blocker on 50% of rings; special rings (Turbo/Glitch/Warp) | `45 → 42` |
| **J = 27+** | **Stage 5: Mastery Endurance** | Asymptotic cap `2.65 → 3.05` (smooth `1 - e^-k` curve) | `44 → 56 px` | 1–2 blockers, laser gates & gravity wells on staggered cooldowns | Floor `40` |

### Why This Solves the Cliff
1. **Predictable pacing**: Good Perfect aim is rewarded with higher score and faster Fever — **never punished** with premature Round 2 hazards on Jump 4.
2. **One new mechanic at a time**: Speed (`J4`) → Drift (`J8`) → Blockers (`J13`) → Combined (`J19`), holding spin speed flat briefly whenever a new hazard class enters.
3. **Chrono Crystal synergy (future follow-up)**: Decoupling Chrono eligibility to `J >= 8` (and evaluating eligibility on ring approach rather than 4-ring pre-spawn) would also eliminate off-screen wasted spawns.

---

## 2. Measurement Spec: Active Run Duration, % Reaching 30s, and Failure by Jump

To evaluate retention and difficulty fairness accurately without polluting telemetry with backgrounded tabs, pause menus, or title-screen idle time:

### A. Active Run Duration (Excluding Pauses & Idle)
- **What NOT to use**: `Date.now() - runStartTimestamp` (includes pause time, backgrounded app time, and pre-first-launch hesitation on Ring 0).
- **Accurate Definition**: Track two separate accumulators inside the simulation tick (`engine.update(dt)` — which already short-circuits when `this.paused === true` and clamps `dt <= 0.05s`):
  1. `activeFlightAndOrbitSec`: Increments by `dt` ONLY while `this.phase === 'playing' && !this.paused && this.orb.alive && this.firstLaunchFiredThisRun === true` (starts ticking on the player's **first launch**, excluding pre-start idle on Ring 0, pause overlays, and backgrounded tabs!).
  2. `preFirstLaunchIdleSec`: Separately tracks time spent on Ring 0 before the first tap (useful to spot onboarding hesitation without inflating active survival duration).
- **Pause Exclusion Guarantee**: Because `engine.update(dt)` returns immediately when `this.paused === true` AND `handleAppBackground()` pauses immediately on `visibilitychange` / `blur` / `freeze` / Capacitor `appStateChange`, paused and backgrounded wall-clock seconds add **0.00s** to `activeFlightAndOrbitSec`.

### B. Percent of Runs Reaching 30 Seconds (`pctReaching30s`)
- On `run_end`, record boolean `reached30s = activeFlightAndOrbitSec >= 30.0` (and increment local counter `runsReaching30s += 1` alongside `totalRuns` / per-mode `endlessRunsReaching30s`).
- Formula:
  $$\text{pctReaching30s} = \frac{\text{runsReaching30s}}{\text{totalCompletedRuns}} \times 100\%$$
- Slice separately by `mode` (`endless` vs `daily`) and exclude 0-launch aborts (`MAIN MENU` / `RESTART` from pause before first launch) so restarts don't artificially drag down the 30s survival rate.

### C. Failure Breakdown by Jump Index (`failByJump`)
- On every crash (`crash(reason)`), record:
  - `jumpIndex = this.successfulJumps` (`0` = died on first jump, `1` = died attempting 2nd jump, ..., `k` = died attempting jump `k + 1`)
  - `failReason` (`too_early | too_late | missed | blocker | decay | laser | gravity`)
  - `activeDurationSec = Math.round(activeFlightAndOrbitSec * 10) / 10`
- Aggregate locally into compact buckets (zero PII, bounded memory):
  - Exact jump buckets for early-to-mid runs: `J0, J1, J2, J3, J4, J5, J6, J7, J8, J9, J10..14, J15..19, J20+`
  - Per-bucket `{ deaths, byReason: { too_early, too_late, missed, blocker, decay, laser, gravity } }`
- **Diagnostic Power**: Immediately reveals exact drop-off cliffs (e.g., if `J5–J7` suddenly spikes in `blocker` or `missed` deaths, we know the exact jump where hazard stacking is too steep) and lets us A/B compare `1.2.1` vs the proposed jump-based curve cleanly.
