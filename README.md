# Orbit Snap

A vibrant neon minimalist one-tap mobile arcade game (PWA). Tap at the exact moment to slingshot tangentially from one glowing orbit ring to the next, chain **Perfect Snaps** for **Fever Mode**, collect **Energy Shards**, dodge orbiting crimson blockers, and beat your personal record.

## Features
- **One-Tap Controls**: Instant touch (`pointerdown`) and keyboard (`Space` / `Enter` / `Up`) input with zero-friction sub-second retry.
- **Guaranteed-Solvable Procedural Ascent**: Smooth difficulty curve introducing ring decay tension, bonus shards, drifting rings, and orbiting crimson blockers.
- **Combo & Fever System**: 3+ consecutive Perfect Snaps unlock Fever Mode (2x score, wider magnetic halo, and a 1-hit blocker shield).
- **Dynamic Neon Palettes & Medals**: Color themes shift every 10 points; earn Bronze (10), Silver (25), Gold (50), and Prism (100) medals.
- **Procedural Web Audio Synth**: Zero external audio files — ascending pentatonic chimes, launch whooshes, fever swells, and crash bass drops with mute persistence.
- **Installable Mobile PWA**: Full `manifest.webmanifest`, offline Service Worker, and custom 192px/512px icons.

## Local Development & Testing
```bash
npm install
npm run dev      # Start dev server (accessible on local Wi-Fi for phone testing)
npm test         # Run Vitest unit & physics suite
npm run build    # Typecheck + build production bundle into dist/
npm run package:itch  # Package dist/ into release/orbit-snap-itch.zip
```

## Publishing Options

### 1. itch.io (Fastest — 1 Minute, Free)
1. Run `npm run build` and `npm run package:itch`.
2. Go to [itch.io/game/new](https://itch.io/game/new) and set **Kind of project** to **HTML**.
3. Upload `release/orbit-snap-itch.zip` and check **"This file will be played in the browser"**.
4. Recommended viewport: `450 x 800` (check **Mobile friendly** and **Fullscreen button**).
5. Save & Publish!

### 2. Vercel (Instant Global HTTPS PWA — Free)
1. Push this folder to a GitHub repository (or use the Vercel CLI: `npx vercel --prod`).
2. Vercel auto-detects `vercel.json` (`npm run build` -> `dist/`).
3. Players can open the URL on iOS/Android and tap **Add to Home Screen** to install as a full-screen mobile app.

### 3. GitHub Pages (Free)
1. Push this folder to GitHub on branch `main`.
2. In repository **Settings -> Pages**, set Source to **GitHub Actions**.
3. The included `.github/workflows/deploy-pages.yml` automatically tests, builds, and deploys on every push.
