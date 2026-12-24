package app.calorietracker.personal;

import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * App (APK) updates, after Conduit's ConduitUpdaterPlugin. The APK is downloaded ahead of time and checked against the
 * release's SHA-256; taking the update only opens Android's installer on it, which asks first and refuses an APK not
 * signed with the running app's key. A download is written as `.part` and renamed once whole and checked, so a file
 * under its final name is always the release.
 */
@CapacitorPlugin(name = "JaskFitUpdater")
public class JaskFitUpdaterPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private File directory() {
        File dir = new File(getContext().getCacheDir(), "updates");
        dir.mkdirs();
        return dir;
    }

    private File apk(String version) {
        return new File(directory(), "jaskfit-" + version.replaceAll("[^0-9A-Za-z.\\-]", "") + ".apk");
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String version = call.getString("version");
        String sha256 = call.getString("sha256");
        if (url == null || version == null || sha256 == null || !url.startsWith("https://") || !sha256.matches("[0-9a-f]{64}")) {
            call.reject("An https URL, a version and a SHA-256 are required");
            return;
        }
        File target = apk(version);
        if (target.isFile()) { call.resolve(ready(true)); return; }
        // A background check waits for Wi-Fi rather than spend mobile data.
        ConnectivityManager connectivity = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (call.getBoolean("unmeteredOnly", false) && (connectivity == null || connectivity.isActiveNetworkMetered())) {
            call.resolve(ready(false));
            return;
        }
        worker.execute(() -> {
            File part = new File(directory(), target.getName() + ".part");
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(15_000);
                connection.setReadTimeout(30_000);
                if (connection.getResponseCode() != 200) throw new IllegalStateException("Download failed: HTTP " + connection.getResponseCode());
                MessageDigest sha = MessageDigest.getInstance("SHA-256");
                try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                    byte[] buffer = new byte[64 * 1024];
                    for (int read; (read = in.read(buffer)) > 0; ) { out.write(buffer, 0, read); sha.update(buffer, 0, read); }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : sha.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equals(sha256)) throw new IllegalStateException("Download did not match the release");
                File[] old = directory().listFiles();
                if (old != null) for (File file : old) if (!file.equals(part)) file.delete();
                if (!part.renameTo(target)) throw new IllegalStateException("Could not keep the download");
                call.resolve(ready(true));
            } catch (Exception error) {
                part.delete();
                call.reject(error.getMessage() == null ? "Download failed" : error.getMessage());
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        String version = call.getString("version");
        File target = version == null ? null : apk(version);
        if (target == null || !target.isFile()) { call.reject("No downloaded update for " + version); return; }
        Context context = getContext();
        // Sideloaded apps need the "Install unknown apps" grant once; Android shows it, and the update stays ready.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.getPackageManager().canRequestPackageInstalls()) {
            Intent grant = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
            grant.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(grant);
            JSObject result = new JSObject();
            result.put("needsPermission", true);
            call.resolve(result);
            return;
        }
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", target);
        Intent install = new Intent(Intent.ACTION_VIEW);
        install.setDataAndType(uri, "application/vnd.android.package-archive");
        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(install);
        call.resolve(new JSObject());
    }

    private static JSObject ready(boolean ready) {
        JSObject result = new JSObject();
        result.put("ready", ready);
        return result;
    }
}
