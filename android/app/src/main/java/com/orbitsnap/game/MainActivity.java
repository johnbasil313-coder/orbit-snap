package com.orbitsnap.game;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

/**
 * Orbit Snap Android MainActivity
 * Uses AndroidX SplashScreen for instant unified Android 12+ and pre-12 native splash handoff
 * (zero duplicate splash, zero artificial delay, zero white flash) and edge-to-edge fullscreen.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(OrbitSnapGoogleAuthPlugin.class);
        registerPlugin(OrbitSnapSharePlugin.class);
        registerAdMobBetaPluginIfPresent();
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enableImmersiveFullscreen();
    }

    /**
     * Beta 2.0: the AdMob TEST-ad plugin only exists in the explicit `adsBeta` build type. In every other
     * build the class is absent, nothing is registered, and no ad SDK is ever touched.
     */
    @SuppressWarnings("unchecked")
    private void registerAdMobBetaPluginIfPresent() {
        try {
            Class<?> cls = Class.forName("com.orbitsnap.game.OrbitSnapAdMobBetaPlugin");
            registerPlugin((Class<? extends Plugin>) cls);
        } catch (ClassNotFoundException ignored) {
            // Not an adsBeta build: simulated ads / no ads, exactly as before.
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    private void enableImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View decorView = getWindow().getDecorView();
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), decorView);
        if (controller != null) {
            controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
