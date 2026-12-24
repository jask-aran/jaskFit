package app.calorietracker.personal;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.OutputStream;

/**
 * Saves a file where you say (src/services/saveFile.ts): the phone's own "Save to" page, then the bytes a piece at a time,
 * so a backup with every photo in it is never all in memory. A file that didn't finish is removed, never left half there.
 */
@CapacitorPlugin(name = "JaskFitFiles")
public class JaskFitFilesPlugin extends Plugin {
    private Uri at;
    private OutputStream out;

    @PluginMethod
    public void begin(PluginCall call) {
        abandon();
        Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("type", "application/octet-stream")).putExtra(Intent.EXTRA_TITLE, call.getString("name", "jaskfit"));
        try { startActivityForResult(call, pick, "picked"); } catch (android.content.ActivityNotFoundException e) { call.reject("This phone has nowhere to save files"); }
    }

    /** open: false when the page was closed without choosing. */
    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri == null) { call.resolve(new JSObject().put("open", false)); return; }
        try {
            at = uri; out = getContext().getContentResolver().openOutputStream(uri, "w");
            if (out == null) throw new IOException("No stream");
            call.resolve(new JSObject().put("open", true));
        } catch (IOException | SecurityException e) { abandon(); call.reject("The file couldn't be written there"); }
    }

    @PluginMethod
    public void write(PluginCall call) {
        if (out == null) { call.reject("No file is open"); return; }
        try { out.write(Base64.decode(call.getString("data", ""), Base64.NO_WRAP)); call.resolve(); }
        catch (IOException | IllegalArgumentException e) { abandon(); call.reject("The file couldn't be written. The phone may be out of space."); }
    }

    @PluginMethod
    public void end(PluginCall call) {
        if (out == null) { call.reject("No file is open"); return; }
        if (!Boolean.TRUE.equals(call.getBoolean("whole", false))) { abandon(); call.resolve(); return; }
        try { out.close(); out = null; at = null; call.resolve(); } catch (IOException e) { abandon(); call.reject("The file couldn't be written. The phone may be out of space."); }
    }

    private void abandon() {
        if (out != null) try { out.close(); } catch (IOException ignored) { }
        if (at != null) try { DocumentsContract.deleteDocument(getContext().getContentResolver(), at); } catch (Exception ignored) { /* some places don't allow it */ }
        out = null; at = null;
    }
    @Override protected void handleOnDestroy() { abandon(); }
}
