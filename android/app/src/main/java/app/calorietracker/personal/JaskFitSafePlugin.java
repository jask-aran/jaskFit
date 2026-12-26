package app.calorietracker.personal;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Keeps the jaskFit account's sign-in and key (src/services/account.ts), sealed with a key this phone's Keystore holds and
 * never gives out. Android's backup can carry what's kept here to another phone, where nothing can open it: that phone
 * signs in for itself. The log is in the web view's storage and still goes with the backup.
 */
@CapacitorPlugin(name = "JaskFitSafe")
public class JaskFitSafePlugin extends Plugin {
    private static final String NAME = "jaskfit_account", STORE = "AndroidKeyStore", HOW = "AES/GCM/NoPadding";
    private static final int IV = 12;

    private SharedPreferences kept() { return getContext().getSharedPreferences(NAME, Context.MODE_PRIVATE); }

    private static SecretKey key(boolean make) throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(NAME, null);
        if (key != null || !make) return key;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(new KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return maker.generateKey();
    }

    /** value: null when there's nothing, or nothing this phone can open. */
    @PluginMethod
    public void get(PluginCall call) {
        String text = kept().getString("v", null), value = null;
        if (text != null) try {
            byte[] all = Base64.decode(text, Base64.NO_WRAP);
            SecretKey key = key(false);
            if (key != null) {
                Cipher c = Cipher.getInstance(HOW);
                c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, all, 0, IV));
                value = new String(c.doFinal(all, IV, all.length - IV), StandardCharsets.UTF_8);
            }
        } catch (Exception e) { /* from another phone, or the Keystore was emptied: sign in again */ }
        call.resolve(new JSObject().put("value", value == null ? org.json.JSONObject.NULL : value));
    }

    /** Without a value, it's emptied. */
    @PluginMethod
    public void set(PluginCall call) {
        String value = call.getString("value");
        if (value == null) { kept().edit().clear().commit(); call.resolve(); return; }
        try {
            Cipher c = Cipher.getInstance(HOW);
            c.init(Cipher.ENCRYPT_MODE, key(true));
            byte[] iv = c.getIV(), sealed = c.doFinal(value.getBytes(StandardCharsets.UTF_8)), all = Arrays.copyOf(iv, iv.length + sealed.length);
            System.arraycopy(sealed, 0, all, iv.length, sealed.length);
            if (!kept().edit().putString("v", Base64.encodeToString(all, Base64.NO_WRAP)).commit()) throw new Exception("not written");
            call.resolve();
        } catch (Exception e) { call.reject("Couldn't keep it: " + e.getMessage()); }
    }
}
