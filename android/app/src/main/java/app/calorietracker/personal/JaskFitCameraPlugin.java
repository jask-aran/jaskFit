package app.calorietracker.personal;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.drawable.GradientDrawable;
import android.hardware.camera2.CameraCharacteristics;
import android.media.Image;
import android.os.SystemClock;
import android.util.Size;
import android.util.SizeF;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.widget.FrameLayout;

import androidx.annotation.OptIn;
import androidx.camera.camera2.interop.Camera2CameraInfo;
import androidx.camera.camera2.interop.ExperimentalCamera2Interop;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ExperimentalGetImage;
import androidx.camera.core.FocusMeteringAction;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.core.ZoomState;
import androidx.camera.core.resolutionselector.AspectRatioStrategy;
import androidx.camera.core.resolutionselector.ResolutionSelector;
import androidx.camera.core.resolutionselector.ResolutionStrategy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * The live camera of the page's LiveCam (src/ui/LiveCam.tsx), drawn natively over the place the page keeps for it, after
 * Conduit's ConduitCameraPlugin. The WebView's own camera doesn't keep small print in focus; this one focuses all the
 * time, on what you tap, and before a photo. Pinch zooms. It reads barcodes from the frames. The page says where it
 * goes, when something covers it, and when it closes; every call carries the id of the view it's for, so a camera that
 * is closing can't take the next one with it.
 */
@CapacitorPlugin(name = "JaskFitCamera", permissions = { @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }) })
public class JaskFitCameraPlugin extends Plugin {
    // A label is about this wide, in mm: the picture starts zoomed in enough that it fills it from where the lens can focus.
    private static final float LABEL_MM = 100, NEAR = 1.2f, MOST_ZOOM = 2;
    private static final long BETWEEN_CODES_MS = 90;
    private String id;
    private FrameLayout card;
    private PreviewView preview;
    private View ring, flash;
    private Camera camera;
    private ProcessCameraProvider provider;
    private ImageCapture capture;
    private BarcodeScanner scanner;
    private ExecutorService frames;
    private volatile long lastCode;
    private boolean taking;

    private int dp(float value) { return Math.round(value * getContext().getResources().getDisplayMetrics().density); }

    @PluginMethod
    public void open(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) { requestPermissionForAlias("camera", call, "permitted"); return; }
        show(call);
    }

    @PermissionCallback
    private void permitted(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) show(call);
        else call.reject("The camera isn't allowed");
    }

    private void show(PluginCall call) {
        String wanted = call.getString("id");
        if (wanted == null) { call.reject("An id is required"); return; }
        getActivity().runOnUiThread(() -> {
            clear();
            id = wanted;
            build(call.getFloat("radius", 0f));
            position(call);
            bind(call);
        });
    }

    @SuppressLint("ClickableViewAccessibility")
    private void build(float radius) {
        Context context = getActivity();
        card = new FrameLayout(context);
        card.setBackgroundColor(Color.BLACK);
        card.setContentDescription("Camera");
        card.setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) { outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), radius); }
        });
        card.setClipToOutline(true);
        // Unseen until there's a picture, so the page's own placeholder shows meanwhile.
        card.setAlpha(0);

        preview = new PreviewView(context);
        // A TextureView, so the rounded clip holds (a SurfaceView draws past it).
        preview.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        preview.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        card.addView(preview, fill());

        flash = new View(context);
        flash.setBackgroundColor(Color.WHITE);
        flash.setAlpha(0);
        card.addView(flash, fill());

        ring = new View(context);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setStroke(dp(1.5f), Color.WHITE);
        ring.setBackground(circle);
        ring.setAlpha(0);
        card.addView(ring, new FrameLayout.LayoutParams(dp(64), dp(64)));

        GestureDetector taps = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(MotionEvent event) { return true; }
            @Override public boolean onSingleTapUp(MotionEvent event) { focus(event.getX(), event.getY()); return true; }
        });
        ScaleGestureDetector pinch = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override public boolean onScale(ScaleGestureDetector detector) {
                ZoomState zoom = camera == null ? null : camera.getCameraInfo().getZoomState().getValue();
                if (zoom != null) zoomTo(zoom.getZoomRatio() * detector.getScaleFactor());
                return true;
            }
        });
        card.setOnTouchListener((view, event) -> { pinch.onTouchEvent(event); if (!pinch.isInProgress()) taps.onTouchEvent(event); return true; });

        View web = getBridge().getWebView();
        ViewGroup parent = getActivity().findViewById(android.R.id.content);
        parent.addView(card, new FrameLayout.LayoutParams(web.getWidth(), web.getHeight()));
    }

    private static FrameLayout.LayoutParams fill() { return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT); }

    /** x, y, w and h are the page's place for it, in the screen's own pixels from the corner of the WebView. */
    private void position(PluginCall call) {
        View web = getBridge().getWebView(), parent = (View) card.getParent();
        int[] a = new int[2], b = new int[2];
        web.getLocationInWindow(a);
        parent.getLocationInWindow(b);
        FrameLayout.LayoutParams place = (FrameLayout.LayoutParams) card.getLayoutParams();
        int w = Math.max(1, Math.round(call.getFloat("w", 1f))), h = Math.max(1, Math.round(call.getFloat("h", 1f)));
        if (place.width != w || place.height != h) { place.width = w; place.height = h; card.setLayoutParams(place); }
        card.setTranslationX(call.getFloat("x", 0f) + a[0] - b[0]);
        card.setTranslationY(call.getFloat("y", 0f) + a[1] - b[1]);
        // Covered by something on the page: out of sight, and touches go to the page.
        card.setVisibility(call.getBoolean("covered", false) ? View.INVISIBLE : View.VISIBLE);
    }

    @PluginMethod
    public void place(PluginCall call) {
        getActivity().runOnUiThread(() -> { if (card != null && id.equals(call.getString("id"))) position(call); call.resolve(); });
    }

    private void bind(PluginCall call) {
        String mine = id;
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(getContext());
        future.addListener(() -> {
            if (!mine.equals(id)) { call.reject("Closed"); return; }
            try {
                provider = future.get();
                provider.unbindAll();
                int turn = getActivity().getWindowManager().getDefaultDisplay().getRotation();
                ResolutionSelector full = new ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY).build();
                Preview stage = new Preview.Builder().setResolutionSelector(full).setTargetRotation(turn).build();
                stage.setSurfaceProvider(preview.getSurfaceProvider());
                // Quality: it waits for focus before the picture is taken.
                capture = new ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY).setJpegQuality(95).setResolutionSelector(full).setTargetRotation(turn).build();
                CameraSelector back = CameraSelector.DEFAULT_BACK_CAMERA;
                if (Boolean.TRUE.equals(call.getBoolean("codes", false))) camera = provider.bindToLifecycle(getActivity(), back, stage, capture, codes(mine, turn));
                else camera = provider.bindToLifecycle(getActivity(), back, stage, capture);
                zoomTo(startZoom());
                preview.getPreviewStreamState().observe(getActivity(), state -> {
                    if (state == PreviewView.StreamState.STREAMING && card != null && mine.equals(id)) card.animate().alpha(1).setDuration(150).start();
                });
                call.resolve();
            } catch (Exception error) {
                clear();
                call.reject(error.getMessage() == null ? "The camera didn't open" : error.getMessage());
            }
        }, ContextCompat.getMainExecutor(getContext()));
    }

    private void zoomTo(float ratio) {
        ZoomState zoom = camera == null ? null : camera.getCameraInfo().getZoomState().getValue();
        if (zoom != null) camera.getCameraControl().setZoomRatio(Math.max(zoom.getMinZoomRatio(), Math.min(zoom.getMaxZoomRatio(), ratio)));
    }

    /** At 1x a label only fills the picture closer than some lenses can focus. */
    @OptIn(markerClass = ExperimentalCamera2Interop.class)
    private float startZoom() {
        try {
            Camera2CameraInfo info = Camera2CameraInfo.from(camera.getCameraInfo());
            Float nearest = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE);
            SizeF sensor = info.getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
            float[] lengths = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
            if (nearest == null || nearest <= 0 || sensor == null || lengths == null || lengths.length == 0) return 1;
            float away = 1000 / nearest * NEAR, seen = Math.min(sensor.getWidth(), sensor.getHeight()) / lengths[0] * away;
            return Math.max(1, Math.min(MOST_ZOOM, seen / LABEL_MM));
        } catch (Exception unknown) { return 1; }
    }

    private void focus(float x, float y) {
        if (camera == null || card == null) return;
        FocusMeteringAction action = new FocusMeteringAction.Builder(preview.getMeteringPointFactory().createPoint(x, y), FocusMeteringAction.FLAG_AF | FocusMeteringAction.FLAG_AE)
            .setAutoCancelDuration(5, TimeUnit.SECONDS).build();
        View mark = ring;
        mark.animate().cancel();
        mark.setX(x - mark.getWidth() / 2f);
        mark.setY(y - mark.getHeight() / 2f);
        mark.setAlpha(1); mark.setScaleX(1.3f); mark.setScaleY(1.3f);
        mark.animate().scaleX(1).scaleY(1).setDuration(200).start();
        camera.getCameraControl().startFocusAndMetering(action)
            .addListener(() -> mark.animate().alpha(0).setStartDelay(400).setDuration(200).withEndAction(() -> mark.animate().setStartDelay(0)).start(), ContextCompat.getMainExecutor(getContext()));
    }

    private ImageAnalysis codes(String mine, int turn) {
        scanner = BarcodeScanning.getClient(new BarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E, Barcode.FORMAT_CODE_128).build());
        frames = Executors.newSingleThreadExecutor();
        ImageAnalysis analysis = new ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).setTargetRotation(turn)
            .setResolutionSelector(new ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
                .setResolutionStrategy(new ResolutionStrategy(new Size(1280, 960), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build()).build();
        BarcodeScanner reader = scanner;
        analysis.setAnalyzer(frames, frame -> look(mine, reader, frame));
        return analysis;
    }

    @OptIn(markerClass = ExperimentalGetImage.class)
    private void look(String mine, BarcodeScanner reader, ImageProxy frame) {
        Image image = frame.getImage();
        long now = SystemClock.elapsedRealtime();
        if (image == null || !mine.equals(id) || now - lastCode < BETWEEN_CODES_MS) { frame.close(); return; }
        lastCode = now;
        // Answers with null too: the page needs to know when a barcode has gone, to take the same one again later.
        try {
            reader.process(InputImage.fromMediaImage(image, frame.getImageInfo().getRotationDegrees())).addOnCompleteListener(done -> {
                frame.close();
                if (!mine.equals(id)) return;
                String code = done.isSuccessful() && !done.getResult().isEmpty() ? done.getResult().get(0).getRawValue() : null;
                notifyListeners("code", new JSObject().put("id", mine).put("code", code == null ? "" : code));
            });
        } catch (RuntimeException closed) { frame.close(); }
    }

    @PluginMethod
    public void shot(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (capture == null || taking || !id.equals(call.getString("id"))) { call.reject("The camera isn't ready"); return; }
            taking = true;
            File directory = new File(getContext().getCacheDir(), "camera");
            File[] older = directory.listFiles();
            if (older != null) for (File file : older) file.delete();
            directory.mkdirs();
            File target = new File(directory, "photo-" + System.currentTimeMillis() + ".jpg");
            View light = flash;
            capture.takePicture(new ImageCapture.OutputFileOptions.Builder(target).build(), ContextCompat.getMainExecutor(getContext()), new ImageCapture.OnImageSavedCallback() {
                @Override public void onCaptureStarted() { light.setAlpha(.6f); light.animate().alpha(0).setDuration(250).start(); }
                @Override public void onImageSaved(ImageCapture.OutputFileResults results) { taking = false; call.resolve(new JSObject().put("path", target.getAbsolutePath())); }
                @Override public void onError(ImageCaptureException error) { taking = false; call.reject(error.getMessage() == null ? "No photo was taken" : error.getMessage()); }
            });
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        getActivity().runOnUiThread(() -> { if (id != null && id.equals(call.getString("id"))) clear(); call.resolve(); });
    }

    private void clear() {
        id = null;
        if (provider != null) provider.unbindAll();
        if (scanner != null) scanner.close();
        if (frames != null) frames.shutdown();
        if (card != null && card.getParent() != null) ((ViewGroup) card.getParent()).removeView(card);
        card = null; preview = null; camera = null; capture = null; scanner = null; frames = null; taking = false;
    }

    @Override protected void handleOnDestroy() { clear(); }
}
