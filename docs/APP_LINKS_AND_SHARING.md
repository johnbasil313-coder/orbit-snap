# Orbit Snap — Sharing, Ghost Challenges & Android App Links (Alpha 1.9.3)

## 1. Canonical Public URLs

All outbound share actions strictly use the canonical public web origin:

- **Score Share Card (`SHARE SCORE`)**: includes `https://orbit-snap-nine.vercel.app/` (never `window.location.origin`, `window.location.href`, `localhost`, `127.0.0.1`, query parameters, or preview hosts).
- **Ghost Challenge (`CHALLENGE FRIEND WITH GHOST` / `CHALLENGE BACK`)**: includes **one** canonical link `https://orbit-snap-nine.vercel.app/challenge/<token>` (never trimmed, including long ~3,800-character 350-ring tokens).
- Challenger nicknames are sanitized to strip emails (`@`), internal IDs (`osp_*`, `uid*`), and URLs before embedding.

## 2. Native Android Share Sheet (`OrbitSnapSharePlugin`)

- Implemented in `android/app/src/main/java/com/orbitsnap/game/OrbitSnapSharePlugin.java` and registered in `MainActivity.java`.
- Launches Android's native `Intent.ACTION_SEND` chooser (`text/plain`) with full intact text (zero truncation).
- Tracks actual target selection via `Intent.createChooser(..., PendingIntent.getIntentSender())` with an explicit package-scoped `BroadcastReceiver` (`RECEIVER_NOT_EXPORTED` + `FLAG_MUTABLE` on Android 12+/14+/15) so dismissing/cancelling the chooser reports `status: "cancelled"` honestly instead of faking a share.
- Falls back cleanly to clipboard copy if the native share sheet is unavailable or fails to open.

## 3. Ghost Challenge Interoperability & Same-Course Reproduction

- Token wire format remains **v1** (`CHALLENGE_VERSION = 1`), preserving full token decoding interoperability with currently live Alpha 1.9.1 on `https://orbit-snap-nine.vercel.app/`.
- **Same-course curve fix (Alpha 1.9.3)**: Friend Challenge mirrors the exact ring-generation curve of its source run using the existing seed pattern (`daily-YYYY-MM-DD` -> Daily curve; Endless seeds -> Endless jump-based curve), including newly spawned rings after opening rings, Round 2+ transitions, and Challenge-Back counter-runs, while keeping neutral perks, no Chrono Crystals, no Free Save, and no revives frozen.
- **Note on live Alpha 1.9.1 web fallback**: Currently deployed Alpha 1.9.1 decodes v1 challenge links cleanly, but until Alpha 1.9.3+ is promoted to production, Endless-seeded challenges opened on the older 1.9.1 live web build will use the 1.9.1 Daily ring curve (Daily-seeded challenges already match).

## 4. Android App Links (`public/.well-known/assetlinks.json`)

### Current Alpha Test Configuration (Checked In)
`public/.well-known/assetlinks.json` currently authorizes **ONLY** the active alpha test package and verified local debug signing certificate:

- **Package Name**: `com.orbitsnap.game.alpha15test`
- **Certificate SHA-256**: `73:EE:47:CE:5D:27:4F:6E:59:99:5D:55:B6:72:B7:EF:39:04:B9:12:AD:64:8D:F2:8B:66:CC:1C:89:61:38:51`

### Production Google Play App Signing Migration (Before Store Release)
Before releasing `com.orbitsnap.game` on Google Play:

1. Open **Google Play Console -> Setup -> App signing** for `com.orbitsnap.game` and copy the **App signing key certificate SHA-256 fingerprint** (NOT the upload key).
2. Add a production entry (or replace the alpha test entry) in `public/.well-known/assetlinks.json`:
   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "com.orbitsnap.game",
         "sha256_cert_fingerprints": [
           "<GOOGLE_PLAY_APP_SIGNING_SHA256_COLON_HEX>"
         ]
       }
     }
   ]
   ```
3. Deploy `public/.well-known/assetlinks.json` to `https://orbit-snap-nine.vercel.app/.well-known/assetlinks.json` and confirm HTTP 200 with `Content-Type: application/json; charset=utf-8` and zero redirects.
4. Verify on an Android 12+ device with:
   ```bash
   adb shell pm get-app-links com.orbitsnap.game
   ```
   Confirm `orbit-snap-nine.vercel.app: verified`.
