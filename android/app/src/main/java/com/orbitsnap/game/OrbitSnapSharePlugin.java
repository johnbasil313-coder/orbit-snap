package com.orbitsnap.game;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Orbit Snap Native Android Share Sheet Plugin.
 *
 * Launches Android's native ACTION_SEND chooser with full intact text (no trimming of long
 * ghost challenge URLs) and tracks actual target selection via Intent.createChooser's
 * IntentSender callback so cancelling the share sheet reports status="cancelled" honestly
 * instead of pretending the share succeeded.
 */
@CapacitorPlugin(name = "OrbitSnapShare")
public class OrbitSnapSharePlugin extends Plugin {

    private static final AtomicInteger REQUEST_SEQ = new AtomicInteger(7100);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private BroadcastReceiver activeReceiver;
    private AtomicBoolean targetChosen = new AtomicBoolean(false);
    private boolean trackingChooserCallback = false;

    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isEmpty()) {
            call.reject("Missing share text", "MISSING_TEXT");
            return;
        }

        Activity activity = getActivity();
        Context context = getContext();
        if (activity == null || context == null) {
            call.reject("Android activity unavailable", "NO_ACTIVITY");
            return;
        }

        String title = call.getString("title", "Orbit Snap");
        String dialogTitle = call.getString("dialogTitle", title);

        Intent sendIntent = new Intent(Intent.ACTION_SEND);
        sendIntent.setType("text/plain");
        sendIntent.putExtra(Intent.EXTRA_TEXT, text);
        if (title != null && !title.trim().isEmpty()) {
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, title.trim());
        }

        unregisterActiveReceiver();
        targetChosen = new AtomicBoolean(false);
        trackingChooserCallback = false;

        Intent chooser;
        try {
            int reqCode = REQUEST_SEQ.incrementAndGet();
            String action = context.getPackageName() + ".ORBIT_SNAP_SHARE_CHOSEN_" + reqCode;

            BroadcastReceiver receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context ctx, Intent intent) {
                    targetChosen.set(true);
                }
            };
            IntentFilter filter = new IntentFilter(action);
            ContextCompat.registerReceiver(
                    context,
                    receiver,
                    filter,
                    ContextCompat.RECEIVER_NOT_EXPORTED
            );
            activeReceiver = receiver;

            Intent chosenIntent = new Intent(action);
            chosenIntent.setPackage(context.getPackageName());

            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                flags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getBroadcast(
                    context,
                    reqCode,
                    chosenIntent,
                    flags
            );
            chooser = Intent.createChooser(sendIntent, dialogTitle, pendingIntent.getIntentSender());
            trackingChooserCallback = true;
        } catch (Exception ignored) {
            unregisterActiveReceiver();
            trackingChooserCallback = false;
            chooser = Intent.createChooser(sendIntent, dialogTitle);
        }

        try {
            startActivityForResult(call, chooser, "handleShareResult");
        } catch (Exception err) {
            unregisterActiveReceiver();
            trackingChooserCallback = false;
            call.reject("Could not open Android share sheet", "SHARE_LAUNCH_FAILED", err);
        }
    }

    @ActivityCallback
    private void handleShareResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            unregisterActiveReceiver();
            return;
        }

        final boolean useCallbackTracking = trackingChooserCallback;
        final AtomicBoolean chosenFlag = targetChosen;
        final int resultCode = result != null ? result.getResultCode() : Activity.RESULT_CANCELED;

        // Wait briefly for EXTRA_CHOSEN_COMPONENT broadcast if Android delivers it right after chooser exit
        mainHandler.postDelayed(() -> {
            unregisterActiveReceiver();
            JSObject ret = new JSObject();
            if (useCallbackTracking) {
                ret.put("status", chosenFlag.get() ? "shared" : "cancelled");
            } else {
                ret.put("status", resultCode == Activity.RESULT_OK ? "shared" : "cancelled");
            }
            call.resolve(ret);
        }, 220);
    }

    @Override
    protected void handleOnDestroy() {
        unregisterActiveReceiver();
        super.handleOnDestroy();
    }

    private void unregisterActiveReceiver() {
        BroadcastReceiver receiver = activeReceiver;
        activeReceiver = null;
        if (receiver != null) {
            try {
                Context context = getContext();
                if (context != null) {
                    context.unregisterReceiver(receiver);
                }
            } catch (Exception ignored) {
                // Already unregistered
            }
        }
    }
}
