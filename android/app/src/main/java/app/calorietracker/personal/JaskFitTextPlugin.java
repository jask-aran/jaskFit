package app.calorietracker.personal;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Point;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Task;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONException;

/**
 * Reads the text in a photo on the phone itself (ML Kit, its model inside the app): no network, no account, no charge.
 * It answers with every word and where it is, as [text, x, y of its four corners clockwise from the top left]; what
 * the words mean is the web side's work (src/domain/labelText.ts).
 */
@CapacitorPlugin(name = "JaskFitText")
public class JaskFitTextPlugin extends Plugin {
    private TextRecognizer recognizer;

    static TextRecognizer open() { return TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS); }

    static Task<Text> read(TextRecognizer recognizer, Bitmap photo) { return recognizer.process(InputImage.fromBitmap(photo, 0)); }

    static JSONArray words(Text text) throws JSONException {
        JSONArray words = new JSONArray();
        for (Text.TextBlock block : text.getTextBlocks()) for (Text.Line line : block.getLines()) for (Text.Element word : line.getElements()) {
            Point[] corners = word.getCornerPoints();
            if (corners == null || corners.length != 4) continue;
            JSONArray row = new JSONArray().put(word.getText());
            for (Point corner : corners) row.put(corner.x).put(corner.y);
            words.put(row);
        }
        return words;
    }

    @PluginMethod
    public void read(PluginCall call) {
        String jpeg = call.getString("jpeg");
        Bitmap photo = null;
        try {
            byte[] bytes = jpeg == null ? new byte[0] : Base64.decode(jpeg, Base64.DEFAULT);
            photo = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException ignored) {}
        if (photo == null) { call.reject("Could not open the photo"); return; }
        if (recognizer == null) recognizer = open();
        read(recognizer, photo).addOnSuccessListener(text -> {
            try {
                JSObject result = new JSObject();
                result.put("words", words(text));
                call.resolve(result);
            } catch (JSONException error) { call.reject("Could not read the photo"); }
        }).addOnFailureListener(error -> call.reject(error.getMessage() == null ? "Could not read the photo" : error.getMessage()));
    }

    @Override protected void handleOnDestroy() {
        if (recognizer != null) recognizer.close();
        recognizer = null;
    }
}
