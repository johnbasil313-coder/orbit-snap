# Orbit Snap — Firebase Auth, Cloud Backup & Global Top 10 Setup Guide (Alpha 1.9)

Orbit Snap runs **100% offline as an instant guest** by default. When no Firebase env config is provided at build time:
- Pilot **CLOUD** stays in an honest **LOCAL-ONLY** state and keeps the native Android Credential Manager bridge inactive.
- **GLOBAL TOP 10** stays in an honest **LOCAL-ONLY / NOT CONFIGURED** state with zero network calls and zero fake scores, while **LOCAL TOP 3** continues working offline unchanged.

---

## 1. Existing Auth, Cloud Backup & Leaderboard Wiring Audit

| Component | File | Audited Status |
|---|---|---|
| Build-time env config gate | `src/game/cloudConfig.ts` | Requires all 5 `VITE_*` keys; rejects empty or placeholder strings (`YOUR_*`, `<...>`, `example.firebaseapp.com`, etc.). |
| Native Android Credential Manager bridge | `android/app/src/main/java/com/orbitsnap/game/OrbitSnapGoogleAuthPlugin.java` | Compiled into APK with `androidx.credentials:credentials:1.5.0`, `credentials-play-services-auth:1.5.0`, `googleid:1.1.1`; registered in `MainActivity.java` before `super.onCreate`. |
| Firebase Auth + Private Backup REST adapter | `src/game/cloudSync.ts` | Calls `OrbitSnapGoogleAuth.signIn({ webClientId })` -> exchanges ID token at `accounts:signInWithIdp` -> reads/writes `/playerSaves/{uid}` with `Authorization: Bearer <idToken>`, `?currentDocument.exists=false` (create) and `?currentDocument.updateTime=<ts>` (update). |
| Owner-only + Stale-write + Read-only Global Rules | `firebase/firestore.rules` | `/playerSaves/{uid}` enforces `request.auth.uid == uid`, `ownerUid == uid`, schema v1, and `request.resource.data.revision > resource.data.revision`. `/leaderboards/{boardId}/entries/{entryId}` allows read-only queries (`limit <= 10`) on `classic_endless` and `daily_YYYY-MM-DD`, and **denies all client writes (`create, update, delete: if false`)**. |
| Composite index for Global Top 10 query | `firebase/firestore.indexes.json` | Defines `entries` index `(score DESC, achievedAt ASC, tieKey ASC)` required by `FirestoreGlobalLeaderboardProvider.fetchGlobalTop10`. |
| Config-gated Global Top 10 reader | `src/game/leaderboardFoundation.ts` | Reads `/leaderboards/{boardId}:runQuery` only when configured & online; surfaces `not_configured`, `offline`, `unavailable`, `empty`, or `ready`; strips emails/UIDs/profileIds; rejects direct client writes. |
| Trusted-side ranking engine | `src/game/leaderboardRanking.ts` | Pure, zero-paid-dependency ranking module accepting ONLY server-verified runs (`verifiedByServer === true && source === 'server_verified_run'`), requiring explicit `optInPublic === true`, partitioning by `classic_endless` vs `daily_YYYY-MM-DD` (UTC), keeping best per user, deterministic tie-breaks, rejecting assisted/revived/challenge runs, and projecting zero PII/internal IDs. |

---

## 2. Exact Firebase Console Inputs & Android Fingerprints Needed

No live Firebase project, account access, paid services, or live player data were created during local development. When configuring your Firebase Console project manually:

### A. Firebase Project & Auth
1. **Create / select your Firebase project** (Spark free tier is sufficient for Auth + Firestore reads/writes within free quotas).
2. **Authentication → Sign-in method → Google**:
   - Enable **Google** sign-in.
   - Copy the **Web Client ID** (`*.apps.googleusercontent.com`) → use as `VITE_GOOGLE_WEB_CLIENT_ID`.
   - Under **Authentication → Settings → Authorized domains**, ensure `localhost` (default, used by Capacitor WebView `https://localhost`) and your web domain (e.g. `orbit-snap-nine.vercel.app`) are listed.
3. **Project Settings → Your apps → Web App**:
   - Register a Web app (for REST config values) and copy:
     - `apiKey` → `VITE_FIREBASE_API_KEY`
     - `authDomain` → `VITE_FIREBASE_AUTH_DOMAIN`
     - `projectId` → `VITE_FIREBASE_PROJECT_ID`
     - `appId` → `VITE_FIREBASE_APP_ID`

### B. Android App Registration & Exact Signing Fingerprints
Add an Android app in Firebase Console (**Project Settings → Your apps → Add Android app**) so Google Play Services / Android Credential Manager can mint Google ID tokens for `VITE_GOOGLE_WEB_CLIENT_ID`:

- **Local Test APK Package Name**: `com.orbitsnap.game.alpha15test`
  - **Debug Signer SHA-1**: `EB:27:D9:FB:5F:22:81:E6:40:13:C6:47:EB:99:D9:9B:F0:88:80:2A`
  - **Debug Signer SHA-256**: `73:EE:47:CE:5D:27:4F:6E:59:99:5D:55:B6:72:B7:EF:39:04:B9:12:AD:64:8D:F2:8B:66:CC:1C:89:61:38:51`
- **Production Release Package Name (future store build)**: `com.orbitsnap.game`
  - Add both your **Upload Key** SHA-1/SHA-256 and **Google Play App Signing** SHA-1/SHA-256 once created.

*(Note: `OrbitSnapGoogleAuthPlugin` passes `VITE_GOOGLE_WEB_CLIENT_ID` directly via AndroidX Credential Manager `setServerClientId`, so `google-services.json` is not required for Google ID Sign-In, though registering the package + SHA-1/SHA-256 in the same Firebase/Google Cloud project is mandatory for Play Services to issue tokens.)*

### C. Cloud Firestore Database, Rules & Composite Index
1. Create a **Cloud Firestore** database in production mode (Spark free tier).
2. Publish rules from [`firebase/firestore.rules`](../firebase/firestore.rules).
3. Create the composite index from [`firebase/firestore.indexes.json`](../firebase/firestore.indexes.json):
   - Collection ID: `entries` (Scope: Collection)
   - Fields: `score` (`Descending`), `achievedAt` (`Ascending`), `tieKey` (`Ascending`)

### D. Local Build-Time Environment File (`.env.local` — never commit)
```dotenv
VITE_FIREBASE_API_KEY=<Firebase Web API Key>
VITE_FIREBASE_AUTH_DOMAIN=<your-project-id>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<your-project-id>
VITE_FIREBASE_APP_ID=<Firebase Web App ID>
VITE_GOOGLE_WEB_CLIENT_ID=<OAuth 2.0 Web Client ID>.apps.googleusercontent.com
```
Then rebuild (`vite build`) and sync web assets into Android to activate live Auth, Private Backup, and Global Top 10 reads.

---

## 3. Remaining Server-Side Verification Needed for Live Global Top 10 Submissions (No Paid Dependencies Required)

Because client writes to `/leaderboards/{boardId}/entries/{entryId}` are **permanently denied** in Firestore rules, publishing new Global Top 10 entries requires a small trusted verification endpoint in a future sprint:

1. **Zero-Paid-Dependency Hosting Options**:
   - Any free-tier stateless HTTPS runtime (e.g., Vercel Serverless Function on existing project, Cloudflare Worker, or Firebase Functions if/when Blaze is chosen) using a Google Service Account JWT / Firestore REST API (no paid third-party services required).
2. **Server Verification Pipeline**:
   1. Verify the caller's **Firebase Auth ID token** (derive `userId` strictly from the verified JWT `sub` claim — never trust a client-supplied UID).
   2. Require explicit **`optInPublic === true`** from the player.
   3. Validate the submitted run's **mode** (`endless` or `daily` only; reject `challenge`), **UTC date** (`YYYY-MM-DD`), **zero assists/revives**, and **server-side run plausibility / deterministic seed + shot-log replay** (recomputing/validating `verifiedScore`, jump count, elapsed time bounds, and non-assisted physics so client-forged scores or edited `/playerSaves/{uid}` snapshots are NEVER accepted).
   4. Pass the verified `VerifiedRunRecord` through **`TrustedLeaderboardRanker`** (`src/game/leaderboardRanking.ts`) to enforce best-per-user, UTC date & mode partitioning, deterministic tie-breaking, and PII-free projection (`displayName`, `score`, `countryCode`, `achievedAt`, `tieKey`, `boardId`, `verified: true`).
   5. Write the verified user's best document to `/leaderboards/{boardId}/entries/{opaqueUserHashOrUid}` using server credentials (never exposing raw UIDs or emails inside the document fields).
   6. Optional scheduled cleanup / Top-10 pruning if desired (queries already cap at `limit <= 10`).
