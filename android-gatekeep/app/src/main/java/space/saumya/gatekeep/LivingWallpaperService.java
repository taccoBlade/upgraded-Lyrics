package space.saumya.gatekeep;

import android.Manifest;
import android.app.KeyguardManager;
import android.app.WallpaperManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.media.audiofx.Visualizer;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;

/**
 * Live audio-reactive (deterministic Beat-Grid + theme-native synced lyrics + optional Pro FFT)
 * wallpaper service. No playback metadata or access token is restored after process death.
 */
public final class LivingWallpaperService extends WallpaperService {
    private static final Set<Scene> scenes = new HashSet<>();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    static void refreshAll() {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            for (Scene scene : new ArrayList<>(scenes)) scene.refresh();
        } else {
            MAIN.post(() -> {
                for (Scene scene : new ArrayList<>(scenes)) scene.refresh();
            });
        }
    }

    @Override
    public Engine onCreateEngine() {
        return new Scene();
    }

    private final class Scene extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final Runnable next = this::refresh;
        private final WallpaperThemeRenderer.RenderState renderState = new WallpaperThemeRenderer.RenderState();
        private final float[] fftBands = new float[16];

        private KeyguardManager keyguardManager;
        private boolean visible;
        private int width, height;
        private long lastDrawElapsedMs = 0L;

        // Parallax & gestures
        private float targetOffsetX = 0f;
        private long lastTapMs = 0L;
        private float lastTapX = 0f, lastTapY = 0f;
        private long peekUntilMs = 0L;
        private long hintUntilMs = 0L;
        private String statusHint = "";
        private Runnable pendingSingleTap;

        // Optional Pro FFT
        private Visualizer visualizer;
        private byte[] fftBuffer;

        @Override
        public void onCreate(SurfaceHolder holder) {
            super.onCreate(holder);
            keyguardManager = getSystemService(KeyguardManager.class);
            scenes.add(this);
        }

        @Override
        public void onVisibilityChanged(boolean active) {
            visible = active;
            if (!active) {
                handler.removeCallbacks(next);
                cancelPendingTap();
                releaseVisualizer();
                return;
            }
            syncVisualizer();
            refresh();
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder holder, int format, int w, int h) {
            width = w;
            if (height != h) WallpaperThemeRenderer.resetCaches(renderState);
            height = h;
            refresh();
        }

        @Override
        public void onOffsetsChanged(float xOffset, float yOffset, float xOffsetStep, float yOffsetStep, int xPixelOffset, int yPixelOffset) {
            targetOffsetX = Math.max(-0.5f, Math.min(0.5f, xOffset - 0.5f));
            if (!visible || LivingState.liteMode) return;
            long now = SystemClock.elapsedRealtime();
            if (!LivingState.playing || (now - lastDrawElapsedMs) >= 24L) {
                refresh();
            }
        }

        @Override
        public Bundle onCommand(String action, int x, int y, int z, Bundle extras, boolean resultRequested) {
            if (WallpaperManager.COMMAND_TAP.equals(action)) {
                handleTap(x, y);
            }
            return super.onCommand(action, x, y, z, extras, resultRequested);
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(next);
            cancelPendingTap();
            releaseVisualizer();
            WallpaperThemeRenderer.resetCaches(renderState);
            super.onSurfaceDestroyed(holder);
        }

        @Override
        public void onDestroy() {
            scenes.remove(this);
            handler.removeCallbacks(next);
            cancelPendingTap();
            releaseVisualizer();
            WallpaperThemeRenderer.resetCaches(renderState);
            super.onDestroy();
        }

        private void cancelPendingTap() {
            if (pendingSingleTap != null) {
                handler.removeCallbacks(pendingSingleTap);
                pendingSingleTap = null;
            }
        }

        private void handleTap(int x, int y) {
            if (!LivingState.isSessionAllowed()) return;
            String doubleTapMode = LivingState.getDoubleTapAction(LivingWallpaperService.this);
            if ("off".equals(doubleTapMode)) {
                cancelPendingTap();
                lastTapMs = 0L;
                executeSingleTap(x, y);
                return;
            }
            long now = SystemClock.elapsedRealtime();
            float unit = Math.min(width, height);
            float dist = (float) Math.hypot(x - lastTapX, y - lastTapY);
            if (pendingSingleTap != null && (now - lastTapMs) <= 250L && dist <= Math.max(80f, unit * 0.16f)) {
                cancelPendingTap();
                lastTapMs = 0L;
                executeDoubleTap();
                return;
            }
            lastTapMs = now;
            lastTapX = x;
            lastTapY = y;
            cancelPendingTap();
            pendingSingleTap = () -> {
                pendingSingleTap = null;
                executeSingleTap(x, y);
            };
            handler.postDelayed(pendingSingleTap, 250L);
        }

        private void executeSingleTap(int x, int y) {
            if (!LivingState.isSessionAllowed()) return;
            float distToHit = (float) Math.hypot(x - renderState.hitCenterX, y - renderState.hitCenterY);
            if (renderState.hitRadius > 0f && distToHit <= renderState.hitRadius) {
                if (!LivingState.nextTitle.isEmpty()) {
                    peekUntilMs = SystemClock.elapsedRealtime() + 3600L;
                } else {
                    statusHint = "End of queue";
                    hintUntilMs = SystemClock.elapsedRealtime() + 1600L;
                }
            } else if (LivingState.hasLyrics()) {
                boolean shown = LivingState.toggleLyricsVisible(LivingWallpaperService.this);
                statusHint = shown ? "Lyrics on" : "Lyrics hidden";
                hintUntilMs = SystemClock.elapsedRealtime() + 1400L;
            } else {
                statusHint = "No synced lyrics";
                hintUntilMs = SystemClock.elapsedRealtime() + 1400L;
            }
            refresh();
        }

        private void executeDoubleTap() {
            if (!PlaybackService.running) return;
            String mode = LivingState.getDoubleTapAction(LivingWallpaperService.this);
            if ("off".equals(mode)) return;
            String cmd = "next".equals(mode) ? "next" : (LivingState.playing ? "pause" : "play");
            try {
                startService(new Intent(LivingWallpaperService.this, PlaybackService.class).putExtra("control", cmd));
            } catch (IllegalStateException ignored) {
                // Service may have just stopped.
            }
        }

        private void syncVisualizer() {
            boolean want = visible
                    && LivingState.isProFftEnabled(LivingWallpaperService.this)
                    && LivingState.isSessionAllowed()
                    && LivingState.playing
                    && !LivingState.liteMode
                    && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            if (!want) {
                releaseVisualizer();
                return;
            }
            if (visualizer != null) return;
            try {
                Visualizer vis = new Visualizer(0);
                int[] sizes = Visualizer.getCaptureSizeRange();
                int minSize = sizes.length >= 1 && sizes[0] > 0 ? sizes[0] : 128;
                int maxSize = sizes.length >= 2 && sizes[1] >= minSize ? sizes[1] : Math.max(minSize, 256);
                int target = Math.max(minSize, Math.min(256, maxSize));
                int cap = Integer.highestOneBit(target);
                if (cap < minSize) cap = minSize;
                vis.setCaptureSize(cap);
                vis.setEnabled(true);
                visualizer = vis;
                fftBuffer = new byte[cap];
            } catch (Throwable ignored) {
                releaseVisualizer();
            }
        }

        private void releaseVisualizer() {
            if (visualizer != null) {
                try {
                    visualizer.setEnabled(false);
                } catch (Throwable ignored) {}
                try {
                    visualizer.release();
                } catch (Throwable ignored) {}
                visualizer = null;
                fftBuffer = null;
            }
            for (int i = 0; i < fftBands.length; i++) fftBands[i] = 0f;
        }

        private void sampleFft() {
            if (visualizer == null || fftBuffer == null) return;
            try {
                if (visualizer.getFft(fftBuffer) != Visualizer.SUCCESS) return;
                int bins = Math.min(fftBands.length, (fftBuffer.length / 2) - 1);
                for (int i = 0; i < bins; i++) {
                    int idx = (i + 1) * 2;
                    float re = fftBuffer[idx];
                    float im = fftBuffer[idx + 1];
                    float mag = (float) Math.hypot(re, im) / 128f;
                    float target = Math.max(0f, Math.min(1f, mag * 1.4f));
                    fftBands[i] = fftBands[i] * 0.6f + target * 0.4f;
                }
            } catch (Throwable ignored) {
                releaseVisualizer();
            }
        }

        void refresh() {
            handler.removeCallbacks(next);
            boolean allowed = isPreview() ? LivingState.isPreviewAllowed() : LivingState.isSessionAllowed();
            String theme = LivingState.themeId == null ? "constellation" : LivingState.themeId;
            boolean onLockScreen = !isPreview() && keyguardManager != null && keyguardManager.isKeyguardLocked();

            syncVisualizer();

            SurfaceHolder holder = getSurfaceHolder();
            if (!visible || !holder.getSurface().isValid() || width <= 0 || height <= 0) return;

            boolean hasFft = visualizer != null && LivingState.playing && !LivingState.liteMode;
            if (hasFft) sampleFft();

            lastDrawElapsedMs = SystemClock.elapsedRealtime();
            Canvas canvas = null;
            try {
                canvas = holder.lockCanvas();
                if (canvas != null) {
                    if (allowed) {
                        WallpaperThemeRenderer.drawSong(
                                LivingWallpaperService.this,
                                renderState,
                                canvas,
                                width,
                                height,
                                theme,
                                targetOffsetX,
                                onLockScreen,
                                fftBands,
                                hasFft,
                                peekUntilMs,
                                hintUntilMs,
                                statusHint);
                    } else {
                        WallpaperThemeRenderer.drawIdle(
                                renderState,
                                canvas,
                                width,
                                height,
                                theme,
                                isPreview(),
                                onLockScreen);
                    }
                }
            } catch (IllegalArgumentException | IllegalStateException ignored) {
                // Surface destroyed concurrently.
            } finally {
                if (canvas != null) {
                    try {
                        holder.unlockCanvasAndPost(canvas);
                    } catch (IllegalArgumentException | IllegalStateException ignored) {}
                }
            }

            if (!visible) return;
            if (!allowed) {
                if (isPreview() && !LivingState.liteMode) {
                    handler.postDelayed(next, 45L);
                }
                return;
            }

            long rtNow = SystemClock.elapsedRealtime();
            long overlayExpiryDelay = -1L;
            long overlayUntil = Math.max(peekUntilMs, hintUntilMs);
            if (overlayUntil > rtNow) {
                overlayExpiryDelay = (overlayUntil - rtNow) + 32L;
            }

            if (!LivingState.playing) {
                if (!LivingState.liteMode && Math.abs(targetOffsetX - renderState.smoothOffsetX) > 0.004f) {
                    handler.postDelayed(next, 33L);
                } else if (overlayExpiryDelay > 0L) {
                    handler.postDelayed(next, Math.min(overlayExpiryDelay, 5000L));
                }
                return;
            }

            if (LivingState.liteMode) {
                long lyricNow = LivingState.currentLyricPositionMs();
                long delay = LivingState.nextLyricTransitionDelayMs(lyricNow);
                if (overlayExpiryDelay > 0L && (delay <= 0L || overlayExpiryDelay < delay)) {
                    delay = overlayExpiryDelay;
                }
                if (delay > 0L) {
                    handler.postDelayed(next, Math.min(delay, 30_000L));
                }
            } else {
                handler.postDelayed(next, 33L);
            }
        }
    }
}
