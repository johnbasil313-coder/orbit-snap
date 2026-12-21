# Orbit Snap — Android & Capacitor Build Guide

Orbit Snap's architecture (Vite + HTML5 2D Canvas + Web Audio API + localStorage + zero runtime CDN dependencies) is **100% compatible with Capacitor 6/7** for Android and iOS.

## Native Capabilities Already Wired
- **Immersive Fullscreen**: `android-template/MainActivity.java` enables edge-to-edge layout (`WindowCompat.setDecorFitsSystemWindows(window, false)`) with sticky swipe-to-reveal system bars (`BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`) and `FLAG_KEEP_SCREEN_ON`, paired with `src/game/native.ts` (`StatusBar.hide()`).
- **Native Haptics**: `src/game/haptics.ts` uses Capacitor's `Haptics` plugin (`ImpactStyle.Light`, `ImpactStyle.Medium`, `NotificationType.Success`, `NotificationType.Error`) on Android/iOS with automatic Web Vibration API fallback.
- **Backgrounding, Calls & Resume**: `src/game/native.ts` + `src/main.ts` listen to Capacitor `appStateChange`, `visibilitychange`, `blur`, and `pagehide` to freeze physics and ring decay, suspend Web Audio, flush analytics/saves, and display the `GAME PAUSED — TAP TO RESUME` overlay on return. Android hardware `backButton` closes modals, pauses active runs, or minimizes cleanly.
- **Deep Links (Challenge a Friend)**: `android-template/AndroidManifest.deep-links.xml` registers both custom scheme (`orbitsnap://challenge/<token>`) and HTTPS App Links (`https://orbit-snap-nine.vercel.app/challenge/<token>`), handled via Capacitor `appUrlOpen` + `getLaunchUrl()`.
- **Offline & 60 FPS Optimization**: Zero external network dependencies, Service Worker caching (`public/sw.js`), capped particle pool (`MAX_PARTICLES = 120`), and adaptive quality scaling (`src/game/performance.ts`) targeting stable 60 FPS on budget and mid-range Android GPUs.

## Option A — Automatic Debug APK via GitHub Actions (Recommended)
Push to `main` or trigger **Actions → Build Android Debug APK** (`.github/workflows/android-debug.yml`).
GitHub Actions installs Capacitor, scaffolds `android/`, applies `MainActivity.java` and deep-link manifest filters, compiles `app-debug.apk`, and uploads it as the **`orbit-snap-debug-apk`** artifact.

## Option B — Local Android Debug APK Build
Prerequisites:
- Node.js 20+ with trusted TLS access to `registry.npmjs.org`
- JDK 17 or 21 (`JAVA_HOME` set)
- Android Studio / Android SDK Platform 34+ (`ANDROID_HOME` set)

```bash
npm ci
npm test
npm run build
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android @capacitor/app @capacitor/haptics @capacitor/status-bar
npx cap add android
cp android-template/MainActivity.java android/app/src/main/java/com/orbitsnap/game/MainActivity.java
# Merge android-template/AndroidManifest.deep-links.xml into android/app/src/main/AndroidManifest.xml
npx cap sync android
cd android
./gradlew assembleDebug
```

Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`
Install on a USB-connected Android device:
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```
