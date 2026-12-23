package com.orbitsnap.game;

import android.app.Activity;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * Orbit Snap Native Android Google ID Bridge (AndroidX Credential Manager + Google ID).
 *
 * Strictly config-gated: `signIn` requires a non-empty `webClientId` supplied by the
 * configured TypeScript adapter. When Firebase/Google env configuration is absent,
 * this plugin is never invoked and local-only offline guest saves remain active.
 */
@CapacitorPlugin(name = "OrbitSnapGoogleAuth")
public class OrbitSnapGoogleAuthPlugin extends Plugin {

    @PluginMethod
    public void isAvailable(PluginCall call) {
        Activity activity = getActivity();
        JSObject ret = new JSObject();
        ret.put("available", activity != null);
        ret.put("provider", "androidx.credentials.googleid");
        call.resolve(ret);
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        String webClientId = call.getString("webClientId");
        if (webClientId == null || webClientId.trim().isEmpty()) {
            call.reject("Missing Google Web Client ID configuration", "MISSING_WEB_CLIENT_ID");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Android activity unavailable", "NO_ACTIVITY");
            return;
        }

        boolean filterByAuthorized = Boolean.TRUE.equals(call.getBoolean("filterByAuthorizedAccounts", false));
        String nonce = call.getString("nonce");

        GetGoogleIdOption.Builder optionBuilder = new GetGoogleIdOption.Builder()
                .setServerClientId(webClientId.trim())
                .setFilterByAuthorizedAccounts(filterByAuthorized)
                .setAutoSelectEnabled(false);

        if (nonce != null && !nonce.trim().isEmpty()) {
            optionBuilder.setNonce(nonce.trim());
        }

        GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(optionBuilder.build())
                .build();

        CredentialManager credentialManager = CredentialManager.create(activity);
        credentialManager.getCredentialAsync(
                activity,
                request,
                null,
                ContextCompat.getMainExecutor(activity),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        Credential credential = result.getCredential();
                        if (credential instanceof CustomCredential
                                && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                            try {
                                GoogleIdTokenCredential googleCred =
                                        GoogleIdTokenCredential.createFrom(credential.getData());
                                String idToken = googleCred.getIdToken();
                                if (idToken == null || idToken.trim().isEmpty()) {
                                    call.reject("Google Credential Manager returned an empty ID token", "EMPTY_TOKEN");
                                    return;
                                }
                                JSObject ret = new JSObject();
                                ret.put("idToken", idToken);
                                ret.put("displayName", googleCred.getDisplayName());
                                ret.put("googleId", googleCred.getId());
                                call.resolve(ret);
                            } catch (Exception e) {
                                call.reject("Invalid Google ID token response: " + e.getMessage(), "PARSE_ERROR", e);
                            }
                        } else {
                            call.reject(
                                    "Unexpected credential type: " + credential.getType(),
                                    "UNEXPECTED_CREDENTIAL"
                            );
                        }
                    }

                    @Override
                    public void onError(@NonNull GetCredentialException e) {
                        if (e instanceof GetCredentialCancellationException) {
                            call.reject("Google sign-in cancelled", "CANCELLED", e);
                        } else if (e instanceof NoCredentialException) {
                            call.reject("No Google account credentials available on device", "NO_CREDENTIAL", e);
                        } else {
                            String msg = e.getErrorMessage() != null
                                    ? e.getErrorMessage().toString()
                                    : (e.getMessage() != null ? e.getMessage() : "Google sign-in failed");
                            call.reject(msg, "CREDENTIAL_ERROR", e);
                        }
                    }
                }
        );
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
            return;
        }

        CredentialManager credentialManager = CredentialManager.create(activity);
        credentialManager.clearCredentialStateAsync(
                new ClearCredentialStateRequest(),
                null,
                ContextCompat.getMainExecutor(activity),
                new CredentialManagerCallback<Void, ClearCredentialException>() {
                    @Override
                    public void onResult(Void result) {
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onError(@NonNull ClearCredentialException e) {
                        // Treat clear-state failure as non-fatal after clearing app session
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        call.resolve(ret);
                    }
                }
        );
    }

    private static final String SESSION_KEY = "orbit.firebase.session.v1";
    private AtomicFile sessionFile() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "firebase-session-v1"));
    }
    private SecretKey sessionKey(boolean create) throws Exception {
        KeyStore keys = KeyStore.getInstance("AndroidKeyStore");
        keys.load(null);
        SecretKey key = (SecretKey) keys.getKey(SESSION_KEY, null);
        if (key != null || !create) return key;
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(SESSION_KEY,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    @PluginMethod
    public synchronized void storeSession(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.length() > 32768) { call.reject("Invalid session"); return; }
        AtomicFile file = sessionFile();
        FileOutputStream out = null;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, sessionKey(true));
            byte[] iv = c.getIV();
            if (iv.length != 12) throw new IllegalStateException();
            byte[] encrypted = c.doFinal(data.getBytes(StandardCharsets.UTF_8));
            out = file.startWrite();
            out.write(iv);
            out.write(encrypted);
            file.finishWrite(out);
            call.resolve();
        } catch (Exception failure) {
            if (out != null) file.failWrite(out);
            call.reject("Unable to remember sign-in");
        }
    }
    @PluginMethod
    public synchronized void loadSession(PluginCall call) {
        AtomicFile file = sessionFile();
        JSObject result = new JSObject();
        try {
            if (file.getBaseFile().exists()) {
                byte[] bytes = file.readFully();
                Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
                c.init(Cipher.DECRYPT_MODE, sessionKey(false), new GCMParameterSpec(128, bytes, 0, 12));
                result.put("data", new String(c.doFinal(bytes, 12, bytes.length - 12), StandardCharsets.UTF_8));
            }
            call.resolve(result);
        } catch (Exception failure) { call.reject("Unable to restore sign-in"); }
    }
    @PluginMethod
    public synchronized void clearSession(PluginCall call) {
        AtomicFile file = sessionFile();
        file.delete();
        if (file.getBaseFile().exists()) { call.reject("Unable to remove sign-in"); return; }
        call.resolve();
    }
}
