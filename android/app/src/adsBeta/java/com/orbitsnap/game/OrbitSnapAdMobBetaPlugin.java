package com.orbitsnap.game;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.NonNull;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;

/**
 * Orbit Snap Beta 2.0 — Google AdMob REWARDED *TEST* ad bridge.
 *
 * This class lives ONLY in the explicit {@code adsBeta} Gradle build type source set
 * ({@code android/app/src/adsBeta}); no other build compiles, registers or links it, so no other build
 * ever initializes the Mobile Ads SDK or issues an ad request.
 *
 * Safety rules enforced here (not just in JS):
 *  - Only Google's public sample app id and sample rewarded unit id are used; both are compile-time
 *    constants and the manifest app id must match, otherwise nothing is requested.
 *  - The SDK is initialized lazily on the first explicit, user-initiated {@code showRewarded} call.
 *  - Nothing is ever pre-loaded or auto-shown.
 *  - One session at a time; every callback is guarded by a per-session {@code finished} flag so late,
 *    duplicate or post-cancel callbacks can never double-resolve or grant a reward.
 *  - The call resolves ONLY after the ad is dismissed (or fails), with {@code earned=true} iff Google's
 *    OnUserEarnedRewardListener fired, so JS grants exactly once and resumes after the ad is gone.
 */
@CapacitorPlugin(name = "OrbitSnapAdMobBeta")
public class OrbitSnapAdMobBetaPlugin extends Plugin {

    private static final String TAG = "OrbitSnapAdMobBeta";

    /** Google's public sample Android app id (NOT a live id). */
    static final String TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713";
    /** Google's public sample rewarded ad unit id (NOT a live id). */
    static final String TEST_REWARDED_UNIT_ID = "ca-app-pub-3940256099942544/5224354917";

    private static final String MODE = "google-test-beta";
    private static final long DEFAULT_LOAD_TIMEOUT_MS = 20000L;
    private static final long SHOW_START_TIMEOUT_MS = 8000L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    // Main-thread only state
    private boolean sdkInitStarted = false;
    private boolean sdkInitDone = false;
    private Session active = null;

    private static final class Session {
        final String id;
        final PluginCall call;
        RewardedAd ad;
        boolean earned = false;
        boolean shown = false;
        boolean finished = false;
        Runnable loadTimeout;
        Runnable showTimeout;

        Session(String id, PluginCall call) {
            this.id = id;
            this.call = call;
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", true);
        ret.put("mode", MODE);
        ret.put("appId", readManifestAppId());
        ret.put("adUnitId", TEST_REWARDED_UNIT_ID);
        ret.put("initialized", sdkInitDone);
        call.resolve(ret);
    }

    @PluginMethod
    public void showRewarded(final PluginCall call) {
        final Activity activity = getActivity();
        final String sessionId = call.getString("sessionId", "native-test-ad");
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            call.resolve(result(sessionId, "failed", false, "show_failed", -1, "Activity unavailable"));
            return;
        }
        activity.runOnUiThread(() -> startSession(activity, call, sessionId));
    }

    @PluginMethod
    public void cancel(final PluginCall call) {
        final String sessionId = call.getString("sessionId", "");
        mainHandler.post(() -> {
            Session s = active;
            if (s != null && !s.finished && s.id.equals(sessionId) && !s.shown) {
                finish(s, "cancelled", null, -1, "Cancelled by user");
            }
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            Session s = active;
            if (s != null && !s.finished) {
                finish(s, "failed", "show_failed", -1, "Activity destroyed");
            }
        });
        super.handleOnDestroy();
    }

    // ---------------------------------------------------------------------------------------------

    private void startSession(Activity activity, PluginCall call, String sessionId) {
        if (active != null && !active.finished) {
            call.resolve(result(sessionId, "busy", false, "busy", -1, "Another test ad is in progress"));
            return;
        }
        if (!TEST_APP_ID.equals(readManifestAppId())) {
            // Refuse to touch the SDK with anything except Google's sample app id.
            call.resolve(result(sessionId, "failed", false, "unsafe_config", -1,
                    "Manifest app id is not Google's sample id"));
            return;
        }

        final Session session = new Session(sessionId, call);
        active = session;

        long timeoutMs = DEFAULT_LOAD_TIMEOUT_MS;
        Integer requested = call.getInt("loadTimeoutMs");
        if (requested != null && requested >= 1000 && requested <= 60000) {
            timeoutMs = requested.longValue();
        }
        session.loadTimeout = () -> {
            if (!session.finished && !session.shown) {
                finish(session, "timeout", "timeout", -1, "Ad load timed out");
            }
        };
        mainHandler.postDelayed(session.loadTimeout, timeoutMs);

        if (sdkInitDone) {
            loadAd(activity, session);
            return;
        }
        emit(session, "initializing");
        if (!sdkInitStarted) {
            sdkInitStarted = true;
            // Lazy init: only after the user explicitly opted in to this ad.
            MobileAds.initialize(activity.getApplicationContext(), initializationStatus -> mainHandler.post(() -> {
                sdkInitDone = true;
                Session s = active;
                Activity a = getActivity();
                if (s != null && !s.finished && a != null && !a.isFinishing()) {
                    loadAd(a, s);
                }
            }));
        } else {
            // Init already in flight from an earlier (cancelled/timed-out) session; wait for its callback.
            Log.i(TAG, "SDK init already in progress; waiting");
        }
    }

    private void loadAd(Activity activity, final Session session) {
        if (session.finished) return;
        emit(session, "loading");
        RewardedAd.load(activity, TEST_REWARDED_UNIT_ID, new AdRequest.Builder().build(),
                new RewardedAdLoadCallback() {
                    @Override
                    public void onAdLoaded(@NonNull RewardedAd ad) {
                        mainHandler.post(() -> onLoaded(session, ad));
                    }

                    @Override
                    public void onAdFailedToLoad(@NonNull LoadAdError error) {
                        Log.w(TAG, "RewardedAd failed to load: " + error.toString());
                        mainHandler.post(() -> {
                            if (session.finished) return;
                            String detail = error.getMessage();
                            if (error.getCause() != null) {
                                detail = detail + " (cause: " + error.getCause().getMessage() + ", code=" + error.getCause().getCode() + ")";
                            }
                            finish(session, "failed", classifyLoadError(error.getCode()),
                                    error.getCode(), detail);
                        });
                    }
                });
    }

    private void onLoaded(final Session session, RewardedAd ad) {
        if (session.finished) {
            // Cancelled / timed out while loading: never show it.
            return;
        }
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            finish(session, "failed", "show_failed", -1, "Activity unavailable");
            return;
        }
        session.ad = ad;
        emit(session, "loaded");
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdShowedFullScreenContent() {
                mainHandler.post(() -> {
                    if (session.finished) return;
                    session.shown = true;
                    cancelTimers(session);
                    emit(session, "shown");
                });
            }

            @Override
            public void onAdDismissedFullScreenContent() {
                mainHandler.post(() -> {
                    if (session.finished) return;
                    finish(session, session.earned ? "earned" : "dismissed", null, -1, null);
                });
            }

            @Override
            public void onAdFailedToShowFullScreenContent(@NonNull AdError adError) {
                mainHandler.post(() -> {
                    if (session.finished) return;
                    finish(session, "failed", "show_failed", adError.getCode(), adError.getMessage());
                });
            }
        });
        // If Google never reports the ad as shown, fail safely (no reward).
        session.showTimeout = () -> {
            if (!session.finished && !session.shown) {
                finish(session, "failed", "show_failed", -1, "Ad did not start in time");
            }
        };
        mainHandler.postDelayed(session.showTimeout, SHOW_START_TIMEOUT_MS);
        ad.show(activity, rewardItem -> mainHandler.post(() -> {
            // Earned callback is the ONLY place reward eligibility is set; ignored after the session ended.
            if (!session.finished) {
                session.earned = true;
            }
        }));
    }

    private void cancelTimers(Session s) {
        if (s.loadTimeout != null) {
            mainHandler.removeCallbacks(s.loadTimeout);
            s.loadTimeout = null;
        }
        if (s.showTimeout != null) {
            mainHandler.removeCallbacks(s.showTimeout);
            s.showTimeout = null;
        }
    }

    /** Single exit point: resolves the JS call exactly once. */
    private void finish(Session s, String outcome, String failureKind, int code, String message) {
        if (s.finished) return;
        s.finished = true;
        cancelTimers(s);
        if (active == s) active = null;
        s.ad = null;
        boolean earned = "earned".equals(outcome) && s.earned;
        String finalOutcome = ("earned".equals(outcome) && !earned) ? "dismissed" : outcome;
        JSObject ev = new JSObject();
        ev.put("sessionId", s.id);
        ev.put("state", ("failed".equals(finalOutcome) || "timeout".equals(finalOutcome)) ? "failed" : "dismissed");
        notifyListeners("adState", ev);
        s.call.resolve(result(s.id, finalOutcome, earned, failureKind, code, message));
    }

    private void emit(Session s, String state) {
        if (s.finished) return;
        JSObject ev = new JSObject();
        ev.put("sessionId", s.id);
        ev.put("state", state);
        notifyListeners("adState", ev);
    }

    private static JSObject result(String sessionId, String outcome, boolean earned, String failureKind,
                                   int code, String message) {
        JSObject r = new JSObject();
        r.put("sessionId", sessionId);
        r.put("outcome", outcome);
        r.put("earned", earned);
        if (failureKind != null) r.put("failureKind", failureKind);
        if (code != -1) r.put("errorCode", code);
        if (message != null) r.put("errorMessage", message);
        return r;
    }

    private static String classifyLoadError(int code) {
        if (code == AdRequest.ERROR_CODE_NETWORK_ERROR) return "network";
        if (code == AdRequest.ERROR_CODE_NO_FILL) return "no_fill";
        return "unknown";
    }

    private String readManifestAppId() {
        try {
            ApplicationInfo info = getContext().getPackageManager()
                    .getApplicationInfo(getContext().getPackageName(), PackageManager.GET_META_DATA);
            Bundle meta = info.metaData;
            if (meta == null) return "";
            String id = meta.getString("com.google.android.gms.ads.APPLICATION_ID");
            return id == null ? "" : id;
        } catch (Exception e) {
            return "";
        }
    }
}
