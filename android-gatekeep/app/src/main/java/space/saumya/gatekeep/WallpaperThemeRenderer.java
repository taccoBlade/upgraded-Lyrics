package space.saumya.gatekeep;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.text.TextPaint;
import android.text.TextUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Renders each of Gatekeep's 11 visual themes natively onto LivingWallpaperService's Canvas:
 * lyrics, backgrounds, typography, and motion match each theme's identity rather than plain text.
 * Uses pre-allocated per-scene scratch state and layout caches to avoid GC churn at 30 FPS.
 */
final class WallpaperThemeRenderer {
    // Flora rose, leaf & butterfly vector paths mirrored from floraMotifs.ts (100-unit rose / 44-unit butterfly)
    private static final float[] ROSE_PETALS_XY = {
            -22f, -14f, 0f, -24f, 20f, -12f, 24f, 10f, 4f, 22f, -18f, 14f, -6f, -2f, 10f, -4f
    };

    private static final String[] TERMINAL_HEADERS = {
            "await runtime.emit(frame)",
            "const [pulse, echo] = parseTokens()",
            "vocalBus.decode().commit()",
            "return frame[idx]",
            "onTick((frame) => speak(frame))",
            "type LyricFrame = Tokens",
            "if (gate.open) yield frame",
    };

    static final class StarNode {
        final LivingState.LyricWord word;
        final float baseX;
        final float baseY;
        final float cp1X;
        final float cp1Y;
        final float cp2X;
        final float cp2Y;
        final float size;
        final float phaseX;
        final float phaseY;
        final boolean elevated;

        StarNode(
                LivingState.LyricWord word,
                float baseX,
                float baseY,
                float cp1X,
                float cp1Y,
                float cp2X,
                float cp2Y,
                float size,
                float phaseX,
                float phaseY,
                boolean elevated) {
            this.word = word;
            this.baseX = baseX;
            this.baseY = baseY;
            this.cp1X = cp1X;
            this.cp1Y = cp1Y;
            this.cp2X = cp2X;
            this.cp2Y = cp2Y;
            this.size = size;
            this.phaseX = phaseX;
            this.phaseY = phaseY;
            this.elevated = elevated;
        }
    }

    static final class WordBox {
        final LivingState.LyricWord word;
        final float x;
        final float y;
        final float width;

        WordBox(LivingState.LyricWord word, float x, float y, float width) {
            this.word = word;
            this.x = x;
            this.y = y;
            this.width = width;
        }
    }

    static final class RenderState {
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        final TextPaint text = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        final Path pathA = new Path();
        final Path pathB = new Path();
        final RectF rectTmp = new RectF();
        final Matrix matrixTmp = new Matrix();

        int cachedRev = -1;
        int cachedCoverRev = -1;
        int cachedWidth = -1;
        int cachedHeight = -1;
        int cachedBase = -1;
        String cachedTheme = "";
        Bitmap cachedCover;
        BitmapShader coverShader;
        RadialGradient radialGlow;
        LinearGradient overworldSky;
        LinearGradient euphonicaSpot;

        String cachedFontTheme = "";
        Typeface boldFace;
        Typeface normalFace;
        Typeface italicBoldFace;

        // Constellation layout cache (keyed by revision + activeIdx + viewport + lockScreen)
        int starRev = -1;
        int starLineIdx = -99;
        int starW = -1;
        int starH = -1;
        boolean starLocked = false;
        final List<StarNode> starNodes = new ArrayList<>();

        // Smooth animation trackers
        int lastLineIdx = -99;
        long lineTransitionStartMs = 0L;
        float smoothKick = 0f;
        float smoothOffsetX = 0f;

        // Exposed cover/card hit region for tap ("UP NEXT" / "Lyrics")
        float hitCenterX = 0f;
        float hitCenterY = 0f;
        float hitRadius = 0f;
    }

    private WallpaperThemeRenderer() {}

    static void resetCaches(RenderState s) {
        s.coverShader = null;
        s.radialGlow = null;
        s.overworldSky = null;
        s.euphonicaSpot = null;
        s.cachedCover = null;
        s.starNodes.clear();
        s.starLineIdx = -99;
    }

    static void drawIdle(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            String theme,
            boolean isPreview,
            boolean onLockScreen) {
        int bg = "void".equals(theme) ? 0xff000000 : resolveThemeBackground(theme, 0xff08090e);
        canvas.drawColor(bg);
        if (!isPreview) return;

        float unit = Math.min(width, height);
        float phase = (SystemClock.elapsedRealtime() % 120_000L) * (float) Math.PI / 60_000f;
        int accent = resolveThemeAccent(theme, 0xffe6d6ba);

        // Render rich live preview world in Android's wallpaper picker even before music starts
        drawThemeBackdrop(s, canvas, width, height, unit, theme, 0xff50578c, accent, phase, 0.25f, 0f, onLockScreen, false);

        ensureFonts(s, theme);
        float centerY = height * (onLockScreen ? 0.50f : 0.48f);
        s.text.setTypeface(s.boldFace);
        s.text.setTextAlign(Paint.Align.CENTER);
        s.text.setColor(Color.WHITE);
        s.text.setAlpha(235);
        s.text.setTextSize(unit * 0.048f);
        s.text.setShadowLayer(10, 0, 2, Color.BLACK);
        canvas.drawText("GATEKEEP.", width * 0.5f, centerY, s.text);

        s.text.setTypeface(s.normalFace);
        s.text.setColor(accent);
        s.text.setAlpha(200);
        s.text.setTextSize(unit * 0.030f);
        canvas.drawText("Play any song · Live " + themeLabel(theme) + " lyrics", width * 0.5f, centerY + unit * 0.056f, s.text);
    }

    static void drawSong(
            Context context,
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            String theme,
            float targetOffsetX,
            boolean onLockScreen,
            float[] fftBands,
            boolean hasFft,
            long peekUntilMs,
            long hintUntilMs,
            String statusHint) {
        float unit = Math.min(width, height);
        boolean compactH = height < width * 1.15f;
        boolean lite = LivingState.liteMode;
        boolean playing = LivingState.playing;
        long nowMs = LivingState.currentPositionMs();
        long lyricNowMs = LivingState.currentLyricPositionMs();

        if (!playing || lite) {
            s.smoothKick = 0f;
        } else {
            float rawKick = LivingState.beatKick(nowMs) * (0.55f + 0.45f * LivingState.energy);
            s.smoothKick = rawKick > s.smoothKick ? rawKick : (s.smoothKick * 0.72f + rawKick * 0.28f);
        }
        float kick = (playing && !lite) ? s.smoothKick : 0f;

        if (lite) {
            s.smoothOffsetX = 0f;
        } else {
            s.smoothOffsetX += (targetOffsetX - s.smoothOffsetX) * 0.22f;
            if (Math.abs(targetOffsetX - s.smoothOffsetX) <= 0.002f) s.smoothOffsetX = targetOffsetX;
        }
        float pxShift = s.smoothOffsetX * unit * 0.10f;

        int palBg = LivingState.palette[0];
        int palBase = LivingState.palette[2];
        int palAccent = LivingState.palette[3];

        int bgColor = resolveThemeBackground(theme, palBg);
        int accentColor = resolveThemeAccent(theme, palAccent);
        canvas.drawColor(bgColor);

        float wallPhase = lite ? 0f : ((SystemClock.elapsedRealtime() % 120_000L) * (float) Math.PI / 60_000f);

        // Refresh cached cover shader when artwork changes
        if (s.cachedRev != LivingState.revision || s.cachedCoverRev != LivingState.coverRevision
                || s.cachedWidth != width || s.cachedHeight != height || s.cachedCover != LivingState.coverBitmap
                || s.cachedBase != palBase || !s.cachedTheme.equals(theme)) {
            s.coverShader = null;
            s.radialGlow = null;
            if (s.cachedWidth != width || s.cachedHeight != height) {
                s.overworldSky = null;
                s.euphonicaSpot = null;
            }
            s.cachedCover = LivingState.coverBitmap;
            s.cachedRev = LivingState.revision;
            s.cachedCoverRev = LivingState.coverRevision;
            s.cachedWidth = width;
            s.cachedHeight = height;
            s.cachedBase = palBase;
            s.cachedTheme = theme;
        }

        ensureFonts(s, theme);

        // 1. Background world + subtle atmospheric cover art
        drawThemeBackdrop(s, canvas, width, height, unit, theme, palBase, accentColor, wallPhase, kick, pxShift, onLockScreen, lite);

        // Keep top lock-screen clock zone softly shaded when locked so system clock/date stay legible
        if (onLockScreen && !"void".equals(theme)) {
            s.paint.setStyle(Paint.Style.FILL);
            s.paint.setColor(bgColor);
            s.paint.setAlpha(115);
            canvas.drawRect(0, 0, width, height * 0.24f, s.paint);
        }

        boolean showLyrics = LivingState.isLyricsVisible(context) && LivingState.hasLyrics();
        List<LivingState.LyricLine> lines = LivingState.lyrics;
        int activeIdx = showLyrics ? LivingState.findActiveLineIndex(lyricNowMs) : -1;
        if (activeIdx != s.lastLineIdx) {
            s.lastLineIdx = activeIdx;
            s.lineTransitionStartMs = SystemClock.elapsedRealtime();
        }
        float slideProgress = lite ? 1f : Math.min(1f, (SystemClock.elapsedRealtime() - s.lineTransitionStartMs) / 260f);
        float ease = 1f - (float) Math.pow(1f - slideProgress, 3f);

        // 2. Dispatch to theme-specific full composition
        switch (theme) {
            case "constellation":
                drawConstellationScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, accentColor, lite);
                break;
            case "type-garden":
                drawFloraScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, accentColor, lite);
                break;
            case "js-terminal":
                drawTerminalScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, lite);
                break;
            case "thermal-flir":
                drawPyraxisScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, nowMs, wallPhase, kick, pxShift, ease, lite);
                break;
            case "swiss-editorial":
                drawAxiomScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, lite);
                break;
            case "spotify-card-3d":
                drawEuphoniaScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, accentColor, lite);
                break;
            case "xerox-89":
                drawEchoScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, lite);
                break;
            case "overworld":
                drawOverworldScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, lite);
                break;
            case "depth-flow":
                drawDepthScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, accentColor, lite);
                break;
            case "unsent":
                drawUnsentScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, accentColor, lite);
                break;
            case "void":
            default:
                drawVoidScene(s, canvas, width, height, unit, compactH, onLockScreen, showLyrics, lines, activeIdx, lyricNowMs, wallPhase, kick, pxShift, ease, accentColor, lite);
                break;
        }

        // 3. Optional Pro Sub-Bass FFT bars along bottom edge
        if (hasFft && playing && !lite) {
            drawProFftBars(s, canvas, width, height, unit, fftBands, accentColor);
        }

        // 4. Peek Up Next / Tap Hint pill
        long rtNow = SystemClock.elapsedRealtime();
        String pill = null;
        if (rtNow < peekUntilMs && !LivingState.nextTitle.isEmpty()) {
            pill = "UP NEXT · " + LivingState.nextTitle;
        } else if (rtNow < hintUntilMs && !statusHint.isEmpty()) {
            pill = statusHint;
        }
        if (pill != null) {
            drawBottomPill(s, canvas, width, height, unit, pill, accentColor);
        }
    }

    // -------------------------------------------------------------------------
    // 1. STELLAR (constellation) — Word-Stars, Bezier Curves & Shooting Star
    // -------------------------------------------------------------------------
    private static void drawConstellationScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            int accentColor,
            boolean lite) {
        // Subtle glowing celestial cover mist in deep center (never a plain solid circle!)
        float mistX = width * 0.5f + pxShift * 0.35f;
        float mistY = height * (onLockScreen ? 0.50f : 0.45f);
        float mistR = unit * (compactH ? 0.34f : 0.42f);
        s.hitCenterX = mistX;
        s.hitCenterY = mistY;
        s.hitRadius = mistR * 0.55f;

        drawFeatheredAlbumMist(s, canvas, mistX, mistY, mistR, lite ? 38 : (56 + (int) (kick * 28)), 0xff030308);

        if (!showLyrics || lines.isEmpty() || activeIdx < 0) {
            // Intro or instrumental: draw drifting celestial chart + luminous title star
            int previewCount = 6;
            float[] cx = new float[previewCount];
            float[] cy = new float[previewCount];
            float span = unit * 0.58f;
            for (int i = 0; i < previewCount; i++) {
                double ang = (i / (double) previewCount) * Math.PI * 1.65 + phase * 0.15;
                cx[i] = mistX + (float) Math.cos(ang) * span * (0.28f + (i % 2) * 0.16f);
                cy[i] = mistY + (float) Math.sin(ang) * span * (0.22f + ((i + 1) % 2) * 0.12f);
            }
            s.paint.setStyle(Paint.Style.STROKE);
            s.paint.setStrokeWidth(Math.max(1.5f, unit * 0.0022f));
            s.paint.setColor(accentColor);
            s.paint.setAlpha(135);
            for (int i = 0; i < previewCount - 1; i++) {
                canvas.drawLine(cx[i], cy[i], cx[i + 1], cy[i + 1], s.paint);
            }
            for (int i = 0; i < previewCount; i++) {
                drawCelestialStar(s, canvas, cx[i], cy[i], unit * (i == 0 ? 0.022f : 0.013f),
                        i == 0 ? accentColor : Color.WHITE, 220, phase + i);
            }
            drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, accentColor, pxShift * 0.2f);
            return;
        }

        // Build deterministic word-star constellation for active lyric line
        List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
        ensureConstellationNodes(s, activeIdx, words, width, height, onLockScreen);
        List<StarNode> nodes = s.starNodes;
        if (nodes.isEmpty()) {
            drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, accentColor, pxShift * 0.2f);
            return;
        }

        // Find active word index and fractional progression
        int activeWordIdx = -1;
        float activeWordProg = 0f;
        for (int i = 0; i < nodes.size(); i++) {
            LivingState.LyricWord w = nodes.get(i).word;
            if (lyricNowMs >= w.startMs) {
                activeWordIdx = i;
                if (lyricNowMs < w.endMs) {
                    activeWordProg = (lyricNowMs - w.startMs) / (float) Math.max(40L, w.endMs - w.startMs);
                } else {
                    activeWordProg = 1f;
                }
            }
        }

        // Compute drifted coordinates
        float[] nx = new float[nodes.size()];
        float[] ny = new float[nodes.size()];
        for (int i = 0; i < nodes.size(); i++) {
            StarNode n = nodes.get(i);
            float driftX = lite ? 0f : (float) Math.sin(phase * 4.5f + n.phaseX) * unit * 0.008f;
            float driftY = lite ? 0f : (float) Math.cos(phase * 3.8f + n.phaseY) * unit * 0.008f;
            nx[i] = n.baseX + driftX + pxShift * (0.45f + (i % 3) * 0.15f);
            ny[i] = n.baseY + driftY;
        }

        // Draw connecting Bezier constellation hairlines + astronomical midpoint ticks
        s.paint.setStyle(Paint.Style.STROKE);
        for (int i = 0; i < nodes.size() - 1; i++) {
            StarNode a = nodes.get(i);
            StarNode b = nodes.get(i + 1);
            boolean litEdge = i < activeWordIdx;
            s.paint.setColor(litEdge ? accentColor : 0xff93c5fd);
            s.paint.setAlpha(litEdge ? 200 : 75);
            s.paint.setStrokeWidth(unit * (litEdge ? 0.0028f : 0.0016f));

            s.pathA.reset();
            s.pathA.moveTo(nx[i], ny[i]);
            s.pathA.cubicTo(
                    a.cp1X + pxShift * 0.5f, a.cp1Y,
                    b.cp2X + pxShift * 0.5f, b.cp2Y,
                    nx[i + 1], ny[i + 1]);
            canvas.drawPath(s.pathA, s.paint);

            // Tiny perpendicular astronomical tick at edge midpoint
            float mx = 0.125f * nx[i] + 0.375f * (a.cp1X + pxShift * 0.5f)
                    + 0.375f * (b.cp2X + pxShift * 0.5f) + 0.125f * nx[i + 1];
            float my = 0.125f * ny[i] + 0.375f * a.cp1Y + 0.375f * b.cp2Y + 0.125f * ny[i + 1];
            float dx = nx[i + 1] - nx[i];
            float dy = ny[i + 1] - ny[i];
            float len = Math.max(1f, (float) Math.hypot(dx, dy));
            float tickLen = unit * 0.008f;
            float tx = -dy / len * tickLen;
            float ty = dx / len * tickLen;
            s.paint.setAlpha(litEdge ? 140 : 50);
            canvas.drawLine(mx - tx, my - ty, mx + tx, my + ty, s.paint);
        }

        // Draw luminous shooting-star comet traveling between previous star and active star
        if (!lite && activeWordIdx > 0 && activeWordIdx < nodes.size()) {
            float t = Math.min(1f, activeWordProg * 1.4f);
            float cometX = nx[activeWordIdx - 1] + (nx[activeWordIdx] - nx[activeWordIdx - 1]) * t;
            float cometY = ny[activeWordIdx - 1] + (ny[activeWordIdx] - ny[activeWordIdx - 1]) * t;
            drawCelestialStar(s, canvas, cometX, cometY, unit * 0.012f, Color.WHITE, 210, phase * 3f);
        }

        // Draw each star + word label attached to its star!
        s.text.setTextAlign(Paint.Align.CENTER);
        s.text.setShadowLayer(lite ? 0 : 12, 0, 2, Color.BLACK);
        float labelOffset = unit * 0.038f;
        for (int i = 0; i < nodes.size(); i++) {
            StarNode n = nodes.get(i);
            boolean isActive = i == activeWordIdx;
            boolean isPast = i < activeWordIdx;
            int starColor = isActive ? accentColor : (isPast ? adjustAlpha(accentColor, 225) : 0xffe2e8f0);
            int starAlpha = isActive ? 255 : (isPast ? 225 : 135);
            float starSize = n.size * (isActive ? (1.38f + kick * 0.35f) : (isPast ? 1.05f : 0.85f));

            drawCelestialStar(s, canvas, nx[i], ny[i], starSize, starColor, starAlpha, phase + i);

            s.text.setTypeface(isActive ? s.boldFace : s.normalFace);
            s.text.setTextSize(unit * (isActive ? (compactH ? 0.038f : 0.044f) : (compactH ? 0.031f : 0.035f)));
            s.text.setColor(isActive ? Color.WHITE : (isPast ? accentColor : 0xffcbd5e1));
            s.text.setAlpha(isActive ? 255 : (isPast ? 230 : 140));
            String wordText = TextUtils.ellipsize(n.word.text, s.text, width * 0.42f, TextUtils.TruncateAt.END).toString();
            float wordW = s.text.measureText(wordText);
            float padX = unit * 0.04f;
            float wordX = Math.max(wordW * 0.5f + padX, Math.min(width - wordW * 0.5f - padX, nx[i]));
            float wordY = n.elevated ? (ny[i] - labelOffset * 0.85f) : (ny[i] + labelOffset + unit * 0.012f);
            canvas.drawText(wordText, wordX, wordY, s.text);
        }

        // Faint next line horizon preview at bottom of star stage
        if (activeIdx + 1 < lines.size()) {
            float nextY = height * (onLockScreen ? 0.725f : 0.755f);
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * 0.026f);
            s.text.setColor(0xff94a3b8);
            s.text.setAlpha(95);
            String preview = TextUtils.ellipsize(lines.get(activeIdx + 1).text, s.text, width * 0.78f, TextUtils.TruncateAt.END).toString();
            canvas.drawText("✧  " + preview, width * 0.5f + pxShift * 0.2f, nextY, s.text);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, accentColor, pxShift * 0.2f);
    }

    private static void ensureConstellationNodes(
            RenderState s,
            int lineIdx,
            List<LivingState.LyricWord> words,
            int width,
            int height,
            boolean onLockScreen) {
        if (s.starRev == LivingState.revision && s.starLineIdx == lineIdx
                && s.starW == width && s.starH == height && s.starLocked == onLockScreen
                && !s.starNodes.isEmpty()) {
            return;
        }
        s.starRev = LivingState.revision;
        s.starLineIdx = lineIdx;
        s.starW = width;
        s.starH = height;
        s.starLocked = onLockScreen;
        s.starNodes.clear();
        if (words.isEmpty()) return;

        int seed = (lineIdx + 1) * 31 + LivingState.trackId.hashCode();
        for (LivingState.LyricWord w : words) {
            seed = seed * 31 + w.text.hashCode();
        }
        int rng = seed | 1;

        float safeXMin = width * 0.14f;
        float safeXMax = width * 0.86f;
        float safeYMin = height * (onLockScreen ? 0.30f : 0.22f);
        float safeYMax = height * (onLockScreen ? 0.65f : 0.68f);
        float spanX = Math.max(1f, safeXMax - safeXMin);
        float spanY = Math.max(1f, safeYMax - safeYMin);
        float centerX = width * 0.5f;
        float centerY = (safeYMin + safeYMax) * 0.5f;
        float unit = Math.min(width, height);

        int n = Math.min(words.size(), 10);
        boolean orbit = (rng & 1) == 0;
        rng = nextRng(rng);
        float phase = (rng & 0xffff) / 65535f * (float) (Math.PI * 2.0);
        rng = nextRng(rng);
        float tilt = (((rng & 0xffff) / 65535f) - 0.5f) * (float) Math.PI;
        float sweep = (float) (Math.PI * (0.9 + ((rng >>> 16) & 0xff) / 255.0));

        for (int i = 0; i < n; i++) {
            float t = n == 1 ? 0.5f : (i / (float) (n - 1));
            float ang = phase + sweep * t;
            float u = orbit ? (float) Math.cos(ang) * 0.84f : (t * 2f - 1f) * 0.86f;
            float v = (float) Math.sin(ang * (orbit ? 1f : 1.55f)) * 0.55f;
            float ax = centerX + (u * (float) Math.cos(tilt) - v * (float) Math.sin(tilt)) * spanX * 0.42f;
            float ay = centerY + (u * (float) Math.sin(tilt) + v * (float) Math.cos(tilt)) * spanY * 0.42f;

            float bestX = Math.max(safeXMin, Math.min(safeXMax, ax));
            float bestY = Math.max(safeYMin, Math.min(safeYMax, ay));
            float bestClearance = -1f;
            for (int attempt = 0; attempt < 28; attempt++) {
                rng = nextRng(rng);
                float rx = (((rng & 0xffff) / 65535f) - 0.5f) * spanX * (0.14f + attempt / 34f);
                float ry = ((((rng >>> 16) & 0xffff) / 65535f) - 0.5f) * spanY * (0.14f + attempt / 34f);
                float cx = Math.max(safeXMin, Math.min(safeXMax, ax + rx));
                float cy = Math.max(safeYMin, Math.min(safeYMax, ay + ry));
                float minClear = 999f;
                for (StarNode prev : s.starNodes) {
                    float d = Math.max(Math.abs(cx - prev.baseX) / (unit * 0.22f),
                            Math.abs(cy - prev.baseY) / (unit * 0.12f));
                    if (d < minClear) minClear = d;
                }
                if (minClear > bestClearance) {
                    bestClearance = minClear;
                    bestX = cx;
                    bestY = cy;
                }
                if (minClear >= 1.0f) break;
            }

            rng = nextRng(rng);
            float cp1X = bestX + (((rng & 0xff) / 255f) - 0.5f) * unit * 0.14f;
            float cp1Y = bestY + ((((rng >>> 8) & 0xff) / 255f) - 0.5f) * unit * 0.12f;
            float cp2X = bestX - ((((rng >>> 16) & 0xff) / 255f) - 0.5f) * unit * 0.14f;
            float cp2Y = bestY - ((((rng >>> 24) & 0xff) / 255f) - 0.5f) * unit * 0.12f;

            s.starNodes.add(new StarNode(
                    words.get(i),
                    bestX,
                    bestY,
                    cp1X,
                    cp1Y,
                    cp2X,
                    cp2Y,
                    unit * (0.011f + (i % 3) * 0.0025f),
                    (rng & 0xff) * 0.04f,
                    ((rng >>> 8) & 0xff) * 0.04f,
                    (i % 2 == 0) && bestY > (safeYMin + unit * 0.06f)));
        }
    }

    private static int nextRng(int state) {
        int s = state + 0x6d2b79f5;
        int t = (s ^ (s >>> 15)) * (1 | s);
        t = (t + (t ^ (t >>> 7)) * (61 | t)) ^ t;
        return t ^ (t >>> 14);
    }

    private static void drawCelestialStar(
            RenderState s,
            Canvas canvas,
            float x,
            float y,
            float size,
            int color,
            int alpha,
            float twinklePhase) {
        float pulse = 0.88f + 0.16f * (float) Math.sin(twinklePhase * 5f);
        float len = size * 1.45f * pulse;
        float coreR = size * 0.24f;

        // Soft outer glow halo
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(color);
        s.paint.setAlpha(Math.max(12, Math.round(alpha * 0.24f)));
        canvas.drawCircle(x, y, len * 1.25f, s.paint);

        // 4-point primary celestial starburst
        s.pathA.reset();
        s.pathA.moveTo(x, y - len);
        s.pathA.lineTo(x + coreR, y);
        s.pathA.lineTo(x, y + len);
        s.pathA.lineTo(x - coreR, y);
        s.pathA.close();
        s.pathA.moveTo(x - len, y);
        s.pathA.lineTo(x, y - coreR);
        s.pathA.lineTo(x + len, y);
        s.pathA.lineTo(x, y + coreR);
        s.pathA.close();
        s.paint.setAlpha(Math.max(0, Math.min(255, alpha)));
        canvas.drawPath(s.pathA, s.paint);

        // Crisp bright white star core
        s.paint.setColor(Color.WHITE);
        s.paint.setAlpha(Math.max(0, Math.min(255, alpha)));
        canvas.drawCircle(x, y, size * 0.20f, s.paint);
    }

    // -------------------------------------------------------------------------
    // 2. FLORA (type-garden) — Blooming Serif Lyrics, Stems, Crimson Roses & Butterfly
    // -------------------------------------------------------------------------
    private static void drawFloraScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            int accentColor,
            boolean lite) {
        float centerX = width * 0.5f + pxShift * 0.25f;
        float stageY = height * (onLockScreen ? 0.50f : 0.48f);

        // Subtle botanical cover medallion near top-center (below lock clock)
        float discY = height * (onLockScreen ? 0.30f : 0.25f);
        float discR = unit * (compactH ? 0.085f : 0.105f);
        s.hitCenterX = centerX;
        s.hitCenterY = discY;
        s.hitRadius = discR * 1.4f;
        drawFramedCircularCover(s, canvas, centerX, discY, discR, 0xff385bff, kick, lite);

        if (!showLyrics || lines.isEmpty() || activeIdx < 0) {
            drawRoseBloom(s, canvas, centerX, stageY, unit * 0.095f * (1f + kick * 0.12f), 235);
            if (!lite) {
                float bx = centerX + (float) Math.cos(phase * 3f) * unit * 0.16f;
                float by = stageY - unit * 0.08f + (float) Math.sin(phase * 5f) * unit * 0.04f;
                drawButterfly(s, canvas, bx, by, unit * 0.048f, phase, 1f);
            }
            drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffff4757, pxShift * 0.2f);
            return;
        }

        List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
        float activeSize = unit * (compactH ? 0.046f : 0.054f);
        float lineH = unit * (compactH ? 0.062f : 0.072f);
        s.text.setTypeface(s.italicBoldFace);
        s.text.setTextSize(activeSize);
        List<List<WordBox>> wrapped = wrapWords(s.text, words, width * 0.84f, lineH);
        float totalH = wrapped.size() * lineH;
        float topY = stageY - totalH * 0.5f + (lite ? 0f : (1f - ease) * unit * 0.036f);

        // Previous line above
        if (activeIdx > 0) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * 0.032f);
            s.text.setTextAlign(Paint.Align.CENTER);
            s.text.setColor(0xfff5f2ee);
            s.text.setAlpha(68);
            String prev = TextUtils.ellipsize(lines.get(activeIdx - 1).text, s.text, width * 0.80f, TextUtils.TruncateAt.END).toString();
            canvas.drawText(prev, centerX, topY - unit * 0.045f, s.text);
        }

        // Draw royal-blue stems, crimson roses on stressed words, and perched butterfly!
        s.text.setTypeface(s.italicBoldFace);
        s.text.setTextSize(activeSize);
        s.text.setTextAlign(Paint.Align.LEFT);
        s.text.setShadowLayer(lite ? 0 : 12, 0, 2, Color.BLACK);
        Paint.FontMetrics fm = s.text.getFontMetrics();

        float butterflyX = centerX;
        float butterflyY = topY - unit * 0.04f;
        boolean butterflyPlaced = false;
        int wordGlobalIdx = 0;

        for (int rowIdx = 0; rowIdx < wrapped.size(); rowIdx++) {
            List<WordBox> row = wrapped.get(rowIdx);
            if (row.isEmpty()) continue;
            float rowW = row.get(row.size() - 1).x + row.get(row.size() - 1).width;
            float rowX = centerX - rowW * 0.5f;
            boolean bloomUp = rowIdx == 0 && wrapped.size() > 1;

            for (WordBox box : row) {
                float wx = rowX + box.x;
                float wy = topY + box.y - fm.ascent;
                boolean past = lyricNowMs >= box.word.endMs;
                boolean active = lyricNowMs >= box.word.startMs && lyricNowMs < box.word.endMs;

                // Royal-blue stem + crimson rose sprouting cleanly away from neighboring rows
                boolean outerRow = rowIdx == 0 || rowIdx == wrapped.size() - 1;
                boolean bloomWord = outerRow && (wordGlobalIdx % 3 == 1 || box.word.text.length() >= 6) && (past || active);
                if (bloomWord) {
                    float stemBaseX = wx + box.width * 0.5f;
                    float stemBaseY = bloomUp ? (wy + fm.ascent * 0.82f) : (wy + fm.descent + unit * 0.004f);
                    float stemTipX = stemBaseX + ((wordGlobalIdx % 2 == 0) ? 1 : -1) * unit * 0.025f;
                    float stemTipY = bloomUp ? (stemBaseY - unit * 0.046f) : (stemBaseY + unit * 0.044f);
                    s.paint.setStyle(Paint.Style.STROKE);
                    s.paint.setColor(0xff385bff);
                    s.paint.setStrokeWidth(Math.max(2f, unit * 0.0032f));
                    s.paint.setAlpha(205);
                    s.pathA.reset();
                    s.pathA.moveTo(stemBaseX, stemBaseY);
                    s.pathA.quadTo(stemBaseX, (stemBaseY + stemTipY) * 0.5f, stemTipX, stemTipY);
                    canvas.drawPath(s.pathA, s.paint);
                    drawRoseBloom(s, canvas, stemTipX, stemTipY, unit * (active ? 0.024f : 0.019f), active ? 255 : 210);
                }

                if (active) {
                    float p = Math.max(0f, Math.min(1f,
                            (lyricNowMs - box.word.startMs) / (float) Math.max(40L, box.word.endMs - box.word.startMs)));
                    butterflyX = wx + box.width * p;
                    butterflyY = wy + fm.ascent * 0.9f;
                    butterflyPlaced = true;
                }

                s.text.setColor(active ? 0xffff4757 : (past ? 0xfff5f2ee : 0xffcbd5e1));
                s.text.setAlpha(active ? 255 : (past ? 245 : 120));
                canvas.drawText(box.word.text, wx, wy, s.text);
                wordGlobalIdx++;
            }
        }

        if (!lite) {
            drawButterfly(s, canvas, butterflyX, butterflyY, unit * 0.042f, phase, butterflyPlaced ? 0.45f : 1.0f);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffff4757, pxShift * 0.2f);
    }

    private static void drawRoseBloom(RenderState s, Canvas canvas, float x, float y, float radius, int alpha) {
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xffff1c09);
        s.paint.setAlpha(alpha);
        for (int i = 0; i < ROSE_PETALS_XY.length; i += 2) {
            float px = x + (ROSE_PETALS_XY[i] / 50f) * radius;
            float py = y + (ROSE_PETALS_XY[i + 1] / 50f) * radius;
            canvas.drawCircle(px, py, radius * 0.42f, s.paint);
        }
        s.paint.setColor(0xff7f0912);
        s.paint.setAlpha(Math.min(255, alpha));
        canvas.drawCircle(x, y, radius * 0.28f, s.paint);
    }

    private static void drawButterfly(RenderState s, Canvas canvas, float x, float y, float size, float time, float flight) {
        float flap = 0.5f * (1f + (float) Math.sin(time * 28f));
        float spread = 0.26f + flight * (0.16f + 0.58f * flap);
        canvas.save();
        canvas.translate(x, y);
        canvas.rotate((float) Math.sin(time * 3f) * 0.22f);
        float sc = size / 44f;
        canvas.scale(sc, sc);
        for (int dir = -1; dir <= 1; dir += 2) {
            canvas.save();
            canvas.scale(dir * spread, 1f);
            s.paint.setStyle(Paint.Style.FILL);
            s.paint.setColor(0xffbbcbff);
            s.paint.setAlpha(235);
            s.rectTmp.set(1, -2, 18, 14);
            canvas.drawOval(s.rectTmp, s.paint);
            s.paint.setColor(0xfffffdf3);
            s.paint.setAlpha(245);
            s.rectTmp.set(0, -21, 22, 3);
            canvas.drawOval(s.rectTmp, s.paint);
            s.paint.setStyle(Paint.Style.STROKE);
            s.paint.setColor(0xff385bff);
            s.paint.setStrokeWidth(1.8f);
            canvas.drawLine(2, -4, 14, -12, s.paint);
            canvas.restore();
        }
        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setColor(0xff8ba6ff);
        s.paint.setStrokeWidth(2.4f);
        canvas.drawLine(0, -6, 0, 10, s.paint);
        canvas.restore();
    }

    // -------------------------------------------------------------------------
    // 3. GHOST (js-terminal) — Live V8 Execution Trace & Code Formations
    // -------------------------------------------------------------------------
    private static void drawTerminalScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            boolean lite) {
        float boxLeft = width * 0.08f + pxShift * 0.25f;
        float boxRight = width * 0.92f + pxShift * 0.25f;
        float boxTop = height * (onLockScreen ? 0.29f : 0.23f);
        float boxBottom = height * (onLockScreen ? 0.72f : 0.74f);
        s.hitCenterX = (boxLeft + boxRight) * 0.5f;
        s.hitCenterY = boxTop + unit * 0.08f;
        s.hitRadius = unit * 0.14f;

        // Terminal pane card with emerald border
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xff0b0f15);
        s.paint.setAlpha(225);
        s.rectTmp.set(boxLeft, boxTop, boxRight, boxBottom);
        float rad = unit * 0.025f;
        canvas.drawRoundRect(s.rectTmp, rad, rad, s.paint);

        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setColor(0xff00ff66);
        s.paint.setStrokeWidth(Math.max(1.5f, unit * (0.002f + kick * 0.002f)));
        s.paint.setAlpha(95 + (int) (kick * 90));
        canvas.drawRoundRect(s.rectTmp, rad, rad, s.paint);

        // Terminal window header bar
        float headerH = unit * 0.072f;
        float dotY = boxTop + headerH * 0.5f;
        float dotR = unit * 0.009f;
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xffff5f56);
        s.paint.setAlpha(220);
        canvas.drawCircle(boxLeft + unit * 0.038f, dotY, dotR, s.paint);
        s.paint.setColor(0xffffbd2e);
        canvas.drawCircle(boxLeft + unit * 0.068f, dotY, dotR, s.paint);
        s.paint.setColor(0xff27c93f);
        canvas.drawCircle(boxLeft + unit * 0.098f, dotY, dotR, s.paint);

        s.text.setTypeface(s.normalFace);
        s.text.setTextAlign(Paint.Align.RIGHT);
        s.text.setTextSize(unit * 0.024f);
        s.text.setColor(0xff00ff66);
        s.text.setAlpha(185);
        s.text.setShadowLayer(0, 0, 0, 0);
        String ts = formatClockStamp(lyricNowMs) + " · " + Math.round(LivingState.bpm) + " BPM";
        canvas.drawText(ts, boxRight - unit * 0.032f, dotY + unit * 0.008f, s.text);

        // Divider rule
        s.paint.setColor(0xff00ff66);
        s.paint.setAlpha(42);
        canvas.drawLine(boxLeft, boxTop + headerH, boxRight, boxTop + headerH, s.paint);

        float padX = boxLeft + unit * 0.04f;
        float maxW = (boxRight - boxLeft) - unit * 0.08f;
        s.text.setTextAlign(Paint.Align.LEFT);

        if (!showLyrics || lines.isEmpty() || activeIdx < 0) {
            float y = boxTop + headerH + unit * 0.09f;
            s.text.setTypeface(s.boldFace);
            s.text.setTextSize(unit * 0.034f);
            s.text.setColor(0xff00ff66);
            s.text.setAlpha(220);
            canvas.drawText("$ gatekeep --attach audio_bus", padX, y, s.text);
            y += unit * 0.055f;
            s.text.setTypeface(s.normalFace);
            s.text.setColor(0xffe2e8f0);
            s.text.setAlpha(190);
            canvas.drawText("track: \"" + TextUtils.ellipsize(LivingState.title, s.text, maxW * 0.72f, TextUtils.TruncateAt.END) + "\"", padX, y, s.text);
            y += unit * 0.050f;
            s.text.setColor(0xff94a3b8);
            canvas.drawText("artist: \"" + TextUtils.ellipsize(LivingState.artist, s.text, maxW * 0.72f, TextUtils.TruncateAt.END) + "\"", padX, y, s.text);
            return;
        }

        // Previous line console log
        float curY = boxTop + headerH + unit * 0.068f;
        if (activeIdx > 0) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * 0.025f);
            s.text.setColor(0xff64748b);
            s.text.setAlpha(185);
            String prev = "// " + TextUtils.ellipsize(lines.get(activeIdx - 1).text, s.text, maxW - unit * 0.05f, TextUtils.TruncateAt.END);
            canvas.drawText(prev, padX, curY, s.text);
        }

        // Code formation header
        curY += unit * 0.055f;
        String header = TERMINAL_HEADERS[Math.max(0, activeIdx) % TERMINAL_HEADERS.length].replace("idx", String.valueOf(activeIdx + 1));
        s.text.setTypeface(s.normalFace);
        s.text.setTextSize(unit * 0.027f);
        s.text.setColor(0xff38bdf8);
        s.text.setAlpha(210);
        canvas.drawText("> " + header, padX, curY, s.text);

        // Active lyric tokens with blinking cursor
        curY += unit * 0.068f;
        List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
        float tokSize = unit * (compactH ? 0.036f : 0.042f);
        float tokLineH = unit * (compactH ? 0.052f : 0.060f);
        s.text.setTypeface(s.boldFace);
        s.text.setTextSize(tokSize);
        List<List<WordBox>> wrapped = wrapWords(s.text, words, maxW, tokLineH);

        float cursorX = padX;
        float cursorY = curY;
        boolean foundCursor = false;
        Paint.FontMetrics fm = s.text.getFontMetrics();

        for (List<WordBox> row : wrapped) {
            for (WordBox box : row) {
                float wx = padX + box.x;
                float wy = curY + box.y - fm.ascent * 0.2f;
                boolean active = lyricNowMs >= box.word.startMs && lyricNowMs < box.word.endMs;
                boolean past = lyricNowMs >= box.word.endMs;
                s.text.setColor(active ? 0xff00ff66 : (past ? 0xffa7f3d0 : 0xff64748b));
                s.text.setAlpha(active ? 255 : (past ? 235 : 155));
                canvas.drawText(box.word.text, wx, wy, s.text);
                if (active) {
                    cursorX = wx + box.width + unit * 0.008f;
                    cursorY = wy;
                    foundCursor = true;
                }
            }
        }
        if (!foundCursor && !wrapped.isEmpty()) {
            List<WordBox> lastR = wrapped.get(wrapped.size() - 1);
            WordBox lastB = lastR.get(lastR.size() - 1);
            cursorX = padX + lastB.x + lastB.width + unit * 0.008f;
            cursorY = curY + lastB.y - fm.ascent * 0.2f;
        }
        if (lite || ((SystemClock.elapsedRealtime() / 420L) % 2L == 0L)) {
            s.paint.setStyle(Paint.Style.FILL);
            s.paint.setColor(0xff00ff66);
            s.paint.setAlpha(230);
            canvas.drawRect(cursorX, cursorY + fm.ascent * 0.78f, cursorX + unit * 0.018f, cursorY + fm.descent * 0.4f, s.paint);
        }

        // Next line preview
        if (activeIdx + 1 < lines.size()) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * 0.025f);
            s.text.setColor(0xff475569);
            s.text.setAlpha(185);
            String nxt = "next: \"" + TextUtils.ellipsize(lines.get(activeIdx + 1).text, s.text, maxW - unit * 0.12f, TextUtils.TruncateAt.END) + "\"";
            canvas.drawText(nxt, padX, boxBottom - unit * 0.036f, s.text);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xff00ff66, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 4. PYRAXIS (thermal-flir) — Ironbow Thermal Heat Signature & Shockwaves
    // -------------------------------------------------------------------------
    private static void drawPyraxisScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            long nowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            boolean lite) {
        float cx = width * 0.5f + pxShift * 0.35f;
        float cy = height * (onLockScreen ? 0.49f : 0.46f);
        s.hitCenterX = cx;
        s.hitCenterY = cy;
        s.hitRadius = unit * 0.20f;

        drawFeatheredAlbumMist(s, canvas, cx, cy, unit * 0.38f, lite ? 38 : (62 + (int) (kick * 32)), 0xff020418);

        // Beat-locked Ironbow thermal shockwave ring
        if (!lite && LivingState.playing) {
            float beatP = LivingState.beatPhase(nowMs);
            s.paint.setStyle(Paint.Style.STROKE);
            s.paint.setColor(0xffff7800);
            s.paint.setStrokeWidth(unit * (0.0035f + kick * 0.002f));
            s.paint.setAlpha((int) ((1f - beatP) * 165));
            canvas.drawCircle(cx, cy, unit * (0.14f + beatP * 0.48f), s.paint);
        }

        // FLIR thermal reticle ticks in corners of stage
        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setColor(0xffffe66d);
        s.paint.setStrokeWidth(Math.max(1.5f, unit * 0.002f));
        s.paint.setAlpha(110);
        float rx1 = width * 0.10f, rx2 = width * 0.90f;
        float ry1 = height * (onLockScreen ? 0.28f : 0.22f), ry2 = height * (onLockScreen ? 0.72f : 0.74f);
        float arm = unit * 0.032f;
        canvas.drawLine(rx1, ry1, rx1 + arm, ry1, s.paint);
        canvas.drawLine(rx1, ry1, rx1, ry1 + arm, s.paint);
        canvas.drawLine(rx2 - arm, ry1, rx2, ry1, s.paint);
        canvas.drawLine(rx2, ry1, rx2, ry1 + arm, s.paint);
        canvas.drawLine(rx1, ry2, rx1 + arm, ry2, s.paint);
        canvas.drawLine(rx1, ry2 - arm, rx1, ry2, s.paint);
        canvas.drawLine(rx2 - arm, ry2, rx2, ry2, s.paint);
        canvas.drawLine(rx2, ry2 - arm, rx2, ry2, s.paint);

        s.text.setTypeface(s.normalFace);
        s.text.setTextSize(unit * 0.022f);
        s.text.setTextAlign(Paint.Align.LEFT);
        s.text.setColor(0xffffe66d);
        s.text.setAlpha(150);
        s.text.setShadowLayer(0, 0, 0, 0);
        canvas.drawText("PYRAXIS · IRONBOW", rx1 + unit * 0.014f, ry1 + unit * 0.034f, s.text);

        if (showLyrics && !lines.isEmpty() && activeIdx >= 0) {
            drawStandardWordSweepStage(s, canvas, width, unit, compactH, lines, activeIdx, lyricNowMs,
                    cx, cy, 0xffffffff, 0xffffe66d, 0xffff7800, 0xffe11d48, ease, lite, false);
        } else {
            drawCenteredTrackShowcase(s, canvas, cx, cy, unit, 0xffffe66d);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffff7800, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 5. AXIOM (swiss-editorial) — 12-Column Modernist Grid & Vermillion Accent
    // -------------------------------------------------------------------------
    private static void drawAxiomScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            boolean lite) {
        float left = width * 0.10f + pxShift * 0.22f;
        float right = width * 0.90f + pxShift * 0.22f;
        float topY = height * (onLockScreen ? 0.28f : 0.21f);
        float bottomY = height * (onLockScreen ? 0.72f : 0.74f);
        s.hitCenterX = right - unit * 0.08f;
        s.hitCenterY = topY + unit * 0.08f;
        s.hitRadius = unit * 0.12f;

        // Monumental cropped background index numeral
        String idxLabel = String.format(Locale.ROOT, "%02d", Math.max(1, activeIdx + 1));
        s.text.setTypeface(s.boldFace);
        s.text.setTextAlign(Paint.Align.RIGHT);
        s.text.setColor(Color.WHITE);
        s.text.setAlpha(24);
        s.text.setTextSize(unit * 0.40f);
        s.text.setShadowLayer(0, 0, 0, 0);
        canvas.drawText(idxLabel, right + unit * 0.02f, bottomY - unit * 0.02f, s.text);

        // Vermillion square badge + architectural rule header
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xffff3b30);
        s.paint.setAlpha(235);
        float sq = unit * 0.024f;
        canvas.drawRect(left, topY, left + sq, topY + sq, s.paint);

        s.text.setTextAlign(Paint.Align.LEFT);
        s.text.setTypeface(s.boldFace);
        s.text.setTextSize(unit * 0.025f);
        s.text.setColor(Color.WHITE);
        s.text.setAlpha(215);
        canvas.drawText("SWISS TYPOGRAPHY  //  § " + idxLabel, left + sq + unit * 0.022f, topY + sq * 0.85f, s.text);

        // Animated vermillion bar under header
        float ruleY = topY + sq + unit * 0.028f;
        s.paint.setColor(Color.WHITE);
        s.paint.setAlpha(45);
        canvas.drawRect(left, ruleY, right, ruleY + 2f, s.paint);
        s.paint.setColor(0xffff3b30);
        s.paint.setAlpha(220);
        canvas.drawRect(left, ruleY - 1f, left + (right - left) * (0.18f + kick * 0.25f), ruleY + 3f, s.paint);

        // Small crisp square album plate on top-right
        float plateSize = unit * 0.115f;
        drawFramedSquareCover(s, canvas, right - plateSize, ruleY + unit * 0.025f, plateSize, 4f, 0x40ffffff);

        float stageCenterY = (ruleY + bottomY) * 0.52f;
        if (showLyrics && !lines.isEmpty() && activeIdx >= 0) {
            List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
            float sz = unit * (compactH ? 0.048f : 0.058f);
            float lh = unit * (compactH ? 0.060f : 0.070f);
            s.text.setTypeface(s.boldFace);
            s.text.setTextSize(sz);
            List<List<WordBox>> wrapped = wrapWords(s.text, words, (right - left) * 0.92f, lh);
            float totalH = wrapped.size() * lh;
            float startY = stageCenterY - totalH * 0.5f + (lite ? 0f : (1f - ease) * unit * 0.028f);

            s.text.setTextAlign(Paint.Align.LEFT);
            Paint.FontMetrics fm = s.text.getFontMetrics();
            for (List<WordBox> row : wrapped) {
                for (WordBox box : row) {
                    float wx = left + box.x;
                    float wy = startY + box.y - fm.ascent;
                    boolean active = lyricNowMs >= box.word.startMs && lyricNowMs < box.word.endMs;
                    boolean past = lyricNowMs >= box.word.endMs;
                    if (active) {
                        s.paint.setStyle(Paint.Style.FILL);
                        s.paint.setColor(0xffff3b30);
                        s.paint.setAlpha(235);
                        canvas.drawRect(wx - 4f, wy + fm.ascent * 0.92f, wx + box.width + 6f, wy + fm.descent * 0.5f, s.paint);
                        s.text.setColor(Color.WHITE);
                        s.text.setAlpha(255);
                    } else {
                        s.text.setColor(past ? Color.WHITE : 0xff71717a);
                        s.text.setAlpha(past ? 240 : 145);
                    }
                    canvas.drawText(box.word.text, wx, wy, s.text);
                }
            }
        } else {
            s.text.setTypeface(s.boldFace);
            s.text.setTextAlign(Paint.Align.LEFT);
            s.text.setTextSize(unit * 0.062f);
            s.text.setColor(Color.WHITE);
            s.text.setAlpha(245);
            canvas.drawText(TextUtils.ellipsize(LivingState.title, s.text, right - left - plateSize - unit * 0.04f, TextUtils.TruncateAt.END).toString(),
                    left, stageCenterY, s.text);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffff3b30, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 6. EUPHONIA (spotify-card-3d) — 3D Foil Sleeve, Peeking Vinyl & Spotlight
    // -------------------------------------------------------------------------
    private static void drawEuphoniaScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            int accentColor,
            boolean lite) {
        // Warm overhead spotlight cone
        if (!lite) {
            if (s.euphonicaSpot == null) {
                s.euphonicaSpot = new LinearGradient(0, 0, 0, height * 0.72f,
                        adjustAlpha(accentColor, 62), 0x00000000, Shader.TileMode.CLAMP);
            }
            s.paint.setStyle(Paint.Style.FILL);
            s.paint.setShader(s.euphonicaSpot);
            canvas.drawRect(0, 0, width, height * 0.72f, s.paint);
            s.paint.setShader(null);
        }

        float sleeveSize = unit * (showLyrics ? (compactH ? 0.26f : 0.30f) : (compactH ? 0.34f : 0.38f));
        float cx = width * 0.45f + pxShift * 0.5f;
        float cy = height * (showLyrics ? (onLockScreen ? 0.40f : 0.33f) : (onLockScreen ? 0.47f : 0.44f));
        s.hitCenterX = cx;
        s.hitCenterY = cy;
        s.hitRadius = sleeveSize * 0.65f;

        // Spinning vinyl record peeking out from right side of sleeve
        float vinylX = cx + sleeveSize * (0.42f + kick * 0.04f);
        float vinylR = sleeveSize * 0.47f;
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xff0b0c10);
        s.paint.setAlpha(245);
        canvas.drawCircle(vinylX, cy, vinylR, s.paint);
        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setColor(0x33ffffff);
        s.paint.setStrokeWidth(1.5f);
        canvas.drawCircle(vinylX, cy, vinylR * 0.78f, s.paint);
        canvas.drawCircle(vinylX, cy, vinylR * 0.56f, s.paint);
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(accentColor);
        s.paint.setAlpha(220);
        canvas.drawCircle(vinylX, cy, vinylR * 0.24f, s.paint);

        // 3D Foil Record Sleeve with subtle beat scale + sheen sweep
        canvas.save();
        float scale = 1f + kick * 0.025f;
        canvas.scale(scale, scale, cx, cy);
        float left = cx - sleeveSize * 0.5f;
        float top = cy - sleeveSize * 0.5f;
        drawFramedSquareCover(s, canvas, left, top, sleeveSize, unit * 0.024f, adjustAlpha(accentColor, 150));

        // Foil glare sweep across sleeve
        if (!lite) {
            float sheenFrac = ((SystemClock.elapsedRealtime() % 3800L) / 3800f);
            float sx = left + sheenFrac * sleeveSize;
            s.paint.setStyle(Paint.Style.STROKE);
            s.paint.setColor(Color.WHITE);
            s.paint.setAlpha(36);
            s.paint.setStrokeWidth(sleeveSize * 0.16f);
            canvas.save();
            s.rectTmp.set(left, top, left + sleeveSize, top + sleeveSize);
            canvas.clipRect(s.rectTmp);
            canvas.drawLine(sx - sleeveSize * 0.25f, top, sx + sleeveSize * 0.25f, top + sleeveSize, s.paint);
            canvas.restore();
        }
        canvas.restore();

        float lyricY = cy + sleeveSize * 0.5f + unit * (compactH ? 0.14f : 0.175f);
        if (showLyrics && !lines.isEmpty() && activeIdx >= 0) {
            drawStandardWordSweepStage(s, canvas, width, unit, compactH, lines, activeIdx, lyricNowMs,
                    width * 0.5f + pxShift * 0.25f, lyricY, Color.WHITE, accentColor, accentColor, 0xff94a3b8, ease, lite, false);
        } else {
            drawCenteredTrackShowcase(s, canvas, width * 0.5f + pxShift * 0.25f, lyricY - unit * 0.04f, unit, accentColor);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, accentColor, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 7. ECHO (xerox-89) — Darkroom Contact Proof & Character-by-Character Typewriter
    // -------------------------------------------------------------------------
    private static void drawEchoScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            boolean lite) {
        float left = width * 0.10f + pxShift * 0.25f;
        float right = width * 0.90f + pxShift * 0.25f;
        float cardTop = height * (onLockScreen ? 0.29f : 0.23f);
        float cardBottom = height * (onLockScreen ? 0.72f : 0.74f);
        s.hitCenterX = right - unit * 0.10f;
        s.hitCenterY = cardTop + unit * 0.10f;
        s.hitRadius = unit * 0.14f;

        // Dark archival Xerox card backdrop with worn edge frame
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xff191815);
        s.paint.setAlpha(235);
        s.rectTmp.set(left, cardTop, right, cardBottom);
        canvas.drawRect(s.rectTmp, s.paint);
        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setColor(0xffe6dfd0);
        s.paint.setStrokeWidth(2f);
        s.paint.setAlpha(75);
        canvas.drawRect(s.rectTmp, s.paint);

        // Tilted 35mm contact proof artwork on top-right
        float proofSize = unit * 0.14f;
        float px = right - proofSize - unit * 0.04f;
        float py = cardTop + unit * 0.04f;
        canvas.save();
        canvas.rotate(4.5f, px + proofSize * 0.5f, py + proofSize * 0.5f);
        drawFramedSquareCover(s, canvas, px, py, proofSize, 2f, 0xffd6cfc0);
        canvas.restore();

        // 35 MM frame stamp
        s.text.setTypeface(s.normalFace);
        s.text.setTextAlign(Paint.Align.LEFT);
        s.text.setTextSize(unit * 0.023f);
        s.text.setColor(0xffd6cfc0);
        s.text.setAlpha(165);
        s.text.setShadowLayer(0, 0, 0, 0);
        String stamp = "35 MM / FRAME " + String.format(Locale.ROOT, "%02d", Math.max(1, activeIdx + 1));
        canvas.drawText(stamp, left + unit * 0.036f, cardTop + unit * 0.056f, s.text);

        float stageY = (cardTop + cardBottom) * 0.54f;
        float maxW = (right - left) - unit * 0.08f;

        if (!showLyrics || lines.isEmpty() || activeIdx < 0) {
            s.text.setTypeface(s.boldFace);
            s.text.setTextSize(unit * 0.040f);
            s.text.setColor(0xfff4efe4);
            s.text.setAlpha(235);
            canvas.drawText(TextUtils.ellipsize(LivingState.title, s.text, maxW - proofSize, TextUtils.TruncateAt.END).toString(),
                    left + unit * 0.036f, stageY, s.text);
            drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffe6dfd0, pxShift * 0.2f);
            return;
        }

        // Previous line carbon impression
        if (activeIdx > 0) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * 0.026f);
            s.text.setColor(0xffa8a29e);
            s.text.setAlpha(110);
            String prev = TextUtils.ellipsize(lines.get(activeIdx - 1).text, s.text, maxW, TextUtils.TruncateAt.END).toString();
            canvas.drawText(prev, left + unit * 0.036f, stageY - unit * 0.085f, s.text);
        }

        // Character-by-character typewriter progression
        List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
        String fullText = lines.get(activeIdx).text;
        int revealChars = fullText.length();
        if (!lite && !words.isEmpty()) {
            revealChars = 0;
            int cursor = 0;
            for (LivingState.LyricWord w : words) {
                int found = fullText.indexOf(w.text, cursor);
                int start = found >= 0 ? found : cursor;
                if (lyricNowMs >= w.endMs) {
                    revealChars = start + w.text.length();
                    cursor = revealChars;
                } else if (lyricNowMs > w.startMs) {
                    float p = (lyricNowMs - w.startMs) / (float) Math.max(40L, w.endMs - w.startMs);
                    revealChars = start + Math.max(1, Math.round(w.text.length() * p));
                    break;
                } else {
                    break;
                }
            }
            revealChars = Math.max(1, Math.min(fullText.length(), revealChars));
        }

        s.text.setTypeface(s.boldFace);
        s.text.setTextSize(unit * (compactH ? 0.036f : 0.042f));
        float lineH = unit * 0.056f;
        List<String> rows = wrapPlainText(s.text, fullText, maxW);
        int remaining = revealChars;
        float rowY = stageY - ((rows.size() - 1) * lineH * 0.5f);
        for (String row : rows) {
            if (remaining <= 0) break;
            int take = Math.min(row.length(), remaining);
            String typed = row.substring(0, take);
            s.text.setColor(0xfff4f0e6);
            s.text.setAlpha(245);
            canvas.drawText(typed, left + unit * 0.036f, rowY, s.text);
            if (take == remaining && remaining < fullText.length()) {
                float tw = s.text.measureText(typed);
                s.paint.setStyle(Paint.Style.FILL);
                s.paint.setColor(0xffe6dfd0);
                s.paint.setAlpha(220);
                canvas.drawRect(left + unit * 0.036f + tw + 4f, rowY - unit * 0.030f,
                        left + unit * 0.036f + tw + unit * 0.015f, rowY + 4f, s.paint);
            }
            remaining -= row.length();
            if (remaining > 0) remaining--; // space
            rowY += lineH;
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffe6dfd0, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 8. DREAM (overworld) — Pixel Night Sky, Skyline & Blocky Minecraft Lyrics
    // -------------------------------------------------------------------------
    private static void drawOverworldScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            boolean lite) {
        float cx = width * 0.5f + pxShift * 0.25f;
        float cy = height * (onLockScreen ? 0.50f : 0.48f);

        // Pixel square moon in upper-right corner
        float moonSz = unit * 0.075f;
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xfffef9c3);
        s.paint.setAlpha(onLockScreen ? 150 : 210);
        float mx = width * 0.78f + pxShift * 0.2f;
        float my = height * (onLockScreen ? 0.28f : 0.18f);
        canvas.drawRect(mx, my, mx + moonSz, my + moonSz, s.paint);

        // Mini pixel cover block in top-left of stage
        float blk = unit * 0.105f;
        s.hitCenterX = width * 0.14f + blk * 0.5f;
        s.hitCenterY = my + blk * 0.5f;
        s.hitRadius = blk * 0.9f;
        drawFramedSquareCover(s, canvas, width * 0.12f, my, blk, 0f, 0xff55ff55);

        if (showLyrics && !lines.isEmpty() && activeIdx >= 0) {
            drawStandardWordSweepStage(s, canvas, width, unit, compactH, lines, activeIdx, lyricNowMs,
                    cx, cy, 0xfff9fafb, 0xff55ff55, 0xfffacc15, 0xff94a3b8, ease, lite, true);
        } else {
            drawCenteredTrackShowcase(s, canvas, cx, cy, unit, 0xff55ff55);
        }

        // Pixel hotbar / XP-bar accent strip above footer
        float barW = width * 0.56f;
        float barX = (width - barW) * 0.5f;
        float barY = height * (onLockScreen ? 0.72f : 0.75f);
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xff14532d);
        s.paint.setAlpha(180);
        canvas.drawRect(barX, barY, barX + barW, barY + unit * 0.009f, s.paint);
        float prog = LivingState.durationMs > 0 ? Math.min(1f, LivingState.currentPositionMs() / (float) LivingState.durationMs) : 0.35f;
        s.paint.setColor(0xff55ff55);
        s.paint.setAlpha(235);
        canvas.drawRect(barX, barY, barX + barW * prog, barY + unit * 0.009f, s.paint);

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xff55ff55, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 9. DEPTH (depth-flow) — Blurred Cover Backdrop & 3D Z-Axis Word Cascade
    // -------------------------------------------------------------------------
    private static void drawDepthScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            int accentColor,
            boolean lite) {
        float cx = width * 0.5f + pxShift * 0.25f;
        float cy = height * (onLockScreen ? 0.50f : 0.48f);
        s.hitCenterX = cx;
        s.hitCenterY = cy;
        s.hitRadius = unit * 0.22f;

        if (!showLyrics || lines.isEmpty() || activeIdx < 0) {
            drawCenteredTrackShowcase(s, canvas, cx, cy, unit, Color.WHITE);
            drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, Color.WHITE, pxShift * 0.2f);
            return;
        }

        // Far background upcoming line descending from upper haze
        if (activeIdx + 2 < lines.size()) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextAlign(Paint.Align.CENTER);
            s.text.setTextSize(unit * 0.025f);
            s.text.setColor(Color.WHITE);
            s.text.setAlpha(62);
            s.text.setShadowLayer(0, 0, 0, 0);
            String far = TextUtils.ellipsize(lines.get(activeIdx + 2).text, s.text, width * 0.68f, TextUtils.TruncateAt.END).toString();
            canvas.drawText(far, cx, cy - unit * 0.165f, s.text);
        }

        // Mid-depth next line descending into view
        if (activeIdx + 1 < lines.size()) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextAlign(Paint.Align.CENTER);
            s.text.setTextSize(unit * 0.033f);
            s.text.setColor(Color.WHITE);
            s.text.setAlpha(115);
            String mid = TextUtils.ellipsize(lines.get(activeIdx + 1).text, s.text, width * 0.78f, TextUtils.TruncateAt.END).toString();
            canvas.drawText(mid, cx, cy - unit * 0.112f, s.text);
        }

        // Foreground active lyric in large bold-italic crystal focus
        List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
        float sz = unit * (compactH ? 0.048f : 0.058f);
        float lh = unit * (compactH ? 0.062f : 0.072f);
        s.text.setTypeface(s.italicBoldFace);
        s.text.setTextSize(sz);
        List<List<WordBox>> wrapped = wrapWords(s.text, words, width * 0.84f, lh);
        float totalH = wrapped.size() * lh;
        float topY = cy - totalH * 0.5f + unit * 0.02f;
        s.text.setTextAlign(Paint.Align.LEFT);
        s.text.setShadowLayer(lite ? 0 : 14, 0, 3, Color.BLACK);
        Paint.FontMetrics fm = s.text.getFontMetrics();

        for (List<WordBox> row : wrapped) {
            if (row.isEmpty()) continue;
            float rw = row.get(row.size() - 1).x + row.get(row.size() - 1).width;
            float rx = cx - rw * 0.5f;
            for (WordBox box : row) {
                boolean active = lyricNowMs >= box.word.startMs && lyricNowMs < box.word.endMs;
                boolean past = lyricNowMs >= box.word.endMs;
                s.text.setColor(active ? Color.WHITE : (past ? 0xffe2e8f0 : 0xff94a3b8));
                s.text.setAlpha(active ? 255 : (past ? 225 : 120));
                canvas.drawText(box.word.text, rx + box.x, topY + box.y - fm.ascent, s.text);
            }
        }

        // Drifted fading previous line below foreground plane
        if (activeIdx > 0) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextAlign(Paint.Align.CENTER);
            s.text.setTextSize(unit * 0.028f);
            s.text.setColor(0xffcbd5e1);
            s.text.setAlpha(72);
            String past = TextUtils.ellipsize(lines.get(activeIdx - 1).text, s.text, width * 0.72f, TextUtils.TruncateAt.END).toString();
            canvas.drawText(past, cx, topY + totalH + unit * 0.055f, s.text);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, accentColor, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // 10. UNSENT. (unsent) — Late-Night 2 AM Chat Bubbles & Typing Indicator
    // -------------------------------------------------------------------------
    private static void drawUnsentScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            int accentColor,
            boolean lite) {
        float leftMargin = width * 0.08f + pxShift * 0.2f;
        float rightMargin = width * 0.92f + pxShift * 0.2f;
        float headerY = height * (onLockScreen ? 0.29f : 0.22f);

        // Contact header pill (mini circular cover + track/artist + active dot)
        float avatarR = unit * 0.040f;
        float avatarX = width * 0.5f + pxShift * 0.2f - unit * 0.14f;
        s.hitCenterX = width * 0.5f + pxShift * 0.2f;
        s.hitCenterY = headerY;
        s.hitRadius = unit * 0.16f;
        drawFramedCircularCover(s, canvas, avatarX, headerY, avatarR, 0xff2b7fff, kick * 0.5f, lite);

        s.text.setTypeface(s.boldFace);
        s.text.setTextAlign(Paint.Align.LEFT);
        s.text.setTextSize(unit * 0.030f);
        s.text.setColor(Color.WHITE);
        s.text.setAlpha(240);
        s.text.setShadowLayer(0, 0, 0, 0);
        canvas.drawText(TextUtils.ellipsize(LivingState.title, s.text, width * 0.50f, TextUtils.TruncateAt.END).toString(),
                avatarX + avatarR + unit * 0.024f, headerY - unit * 0.004f, s.text);
        s.text.setTypeface(s.normalFace);
        s.text.setTextSize(unit * 0.023f);
        s.text.setColor(0xff94a3b8);
        s.text.setAlpha(210);
        canvas.drawText(TextUtils.ellipsize(LivingState.artist, s.text, width * 0.50f, TextUtils.TruncateAt.END).toString(),
                avatarX + avatarR + unit * 0.024f, headerY + unit * 0.028f, s.text);

        if (!showLyrics || lines.isEmpty() || activeIdx < 0) {
            drawUnsentTypingBubble(s, canvas, leftMargin, height * (onLockScreen ? 0.50f : 0.46f), unit, phase);
            drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xff2b7fff, pxShift * 0.2f);
            return;
        }

        // Show up to 3 recent lyric bubbles stacked cleanly inside [0.36..0.71]
        int startIdx = Math.max(0, activeIdx - 2);
        float maxBubbleW = (rightMargin - leftMargin) * 0.76f;
        float bubblePadX = unit * 0.034f;
        float bubblePadY = unit * 0.020f;
        float gapY = unit * 0.022f;
        float lineH = unit * (compactH ? 0.044f : 0.050f);
        s.text.setTextSize(unit * (compactH ? 0.033f : 0.038f));

        // Measure bubbles bottom-up from stage bottom so latest bubble always sits cleanly in view
        float bottomAnchor = height * (onLockScreen ? 0.695f : 0.725f);
        float curBottom = bottomAnchor;
        int seedBias = Math.abs(LivingState.trackId.hashCode());

        for (int idx = activeIdx; idx >= startIdx; idx--) {
            boolean isCurrent = idx == activeIdx;
            boolean outgoing = ((idx / 2 + seedBias) % 2) == 1;
            String msgText = lines.get(idx).text;
            s.text.setTypeface(isCurrent ? s.boldFace : s.normalFace);
            List<String> rows = wrapPlainText(s.text, msgText, maxBubbleW - bubblePadX * 2f);
            if (rows.size() > 3) rows = rows.subList(0, 3);

            float textW = 0f;
            for (String r : rows) {
                float w = s.text.measureText(r);
                if (w > textW) textW = w;
            }
            float bw = Math.max(unit * 0.14f, Math.min(maxBubbleW, textW + bubblePadX * 2f));
            float bh = rows.size() * lineH + bubblePadY * 2f;
            float bTop = curBottom - bh;
            if (bTop < headerY + avatarR + unit * 0.035f) break;

            float bLeft = outgoing ? (rightMargin - bw) : leftMargin;
            float bRight = bLeft + bw;

            s.paint.setStyle(Paint.Style.FILL);
            s.paint.setColor(outgoing ? 0xff2b7fff : 0xff1b2234);
            s.paint.setAlpha(isCurrent ? 245 : 165);
            s.rectTmp.set(bLeft, bTop, bRight, curBottom);
            float br = unit * 0.036f;
            canvas.drawRoundRect(s.rectTmp, br, br, s.paint);

            if (isCurrent) {
                s.paint.setStyle(Paint.Style.STROKE);
                s.paint.setColor(outgoing ? 0xff93c5fd : 0x44ffffff);
                s.paint.setStrokeWidth(1.5f);
                s.paint.setAlpha(150);
                canvas.drawRoundRect(s.rectTmp, br, br, s.paint);
            }

            s.text.setTextAlign(Paint.Align.LEFT);
            s.text.setColor(Color.WHITE);
            s.text.setAlpha(isCurrent ? 255 : 185);
            Paint.FontMetrics fm = s.text.getFontMetrics();
            float ty = bTop + bubblePadY - fm.ascent;
            for (String r : rows) {
                canvas.drawText(r, bLeft + bubblePadX, ty, s.text);
                ty += lineH;
            }

            if (isCurrent && outgoing) {
                s.text.setTypeface(s.normalFace);
                s.text.setTextAlign(Paint.Align.RIGHT);
                s.text.setTextSize(unit * 0.020f);
                s.text.setColor(0xff94a3b8);
                s.text.setAlpha(165);
                canvas.drawText("Delivered", rightMargin - unit * 0.01f, curBottom + unit * 0.026f, s.text);
                s.text.setTextSize(unit * (compactH ? 0.033f : 0.038f));
            }

            curBottom = bTop - gapY;
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xff2b7fff, pxShift * 0.2f);
    }

    private static void drawUnsentTypingBubble(RenderState s, Canvas canvas, float left, float centerY, float unit, float phase) {
        float bw = unit * 0.16f;
        float bh = unit * 0.075f;
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xff1b2234);
        s.paint.setAlpha(235);
        s.rectTmp.set(left, centerY - bh * 0.5f, left + bw, centerY + bh * 0.5f);
        canvas.drawRoundRect(s.rectTmp, bh * 0.5f, bh * 0.5f, s.paint);

        s.paint.setColor(0xffcbd5e1);
        for (int i = 0; i < 3; i++) {
            float bounce = (float) Math.sin(phase * 14f - i * 0.9f);
            s.paint.setAlpha(135 + Math.round(Math.max(0f, bounce) * 110f));
            canvas.drawCircle(left + bw * (0.28f + i * 0.22f), centerY - Math.max(0f, bounce) * unit * 0.008f, unit * 0.009f, s.paint);
        }
    }

    // -------------------------------------------------------------------------
    // 11. VOID (void) — Pure AMOLED Negative Space & Wide-Tracked Gallery Serif
    // -------------------------------------------------------------------------
    private static void drawVoidScene(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean compactH,
            boolean onLockScreen,
            boolean showLyrics,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float phase,
            float kick,
            float pxShift,
            float ease,
            int accentColor,
            boolean lite) {
        float cx = width * 0.5f + pxShift * 0.2f;
        float cy = height * (onLockScreen ? 0.50f : 0.48f);
        s.hitCenterX = cx;
        s.hitCenterY = cy;
        s.hitRadius = unit * 0.20f;

        if (showLyrics && !lines.isEmpty() && activeIdx >= 0) {
            s.text.setLetterSpacing(0.11f);
            drawStandardWordSweepStage(s, canvas, width, unit, compactH, lines, activeIdx, lyricNowMs,
                    cx, cy, Color.WHITE, 0xffe2e8f0, Color.WHITE, 0xff52525b, ease, lite, false);
            s.text.setLetterSpacing(0f);
        } else {
            // Single calm planetary hairline mark
            s.paint.setStyle(Paint.Style.STROKE);
            s.paint.setColor(0xffe2e8f0);
            s.paint.setStrokeWidth(1.5f);
            s.paint.setAlpha(75);
            canvas.drawCircle(cx, cy - unit * 0.08f, unit * (0.045f + kick * 0.008f), s.paint);
            drawCenteredTrackShowcase(s, canvas, cx, cy + unit * 0.04f, unit, 0xffe2e8f0);
        }

        drawMinimalTrackFooter(s, canvas, width, height, unit, onLockScreen, 0xffe2e8f0, pxShift * 0.2f);
    }

    // -------------------------------------------------------------------------
    // Shared Theme Backdrop & Drawing Primitives
    // -------------------------------------------------------------------------
    private static void drawThemeBackdrop(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            String theme,
            int palBase,
            int accentColor,
            float phase,
            float kick,
            float pxShift,
            boolean onLockScreen,
            boolean lite) {
        float cx = width * 0.5f + pxShift;
        float cy = height * (onLockScreen ? 0.46f : 0.42f);

        switch (theme) {
            case "void": {
                s.paint.setStyle(Paint.Style.FILL);
                s.paint.setColor(accentColor);
                for (int i = 1; i <= 18; i++) {
                    s.paint.setAlpha(30 + (int) (28 * Math.sin(phase * 7f + i)));
                    float px = width * ((i * 197 % 101) / 101f) + pxShift * (0.3f + (i % 3) * 0.2f);
                    float py = height * ((i * 251 % 103) / 103f) + unit * 0.01f * (float) Math.cos(phase * 3f + i);
                    canvas.drawCircle(px, py, unit * 0.0014f, s.paint);
                }
                break;
            }
            case "constellation": {
                // Descending cosmic cyan/sapphire nebula plumes + deep starfield + shooting meteor
                if (!lite) {
                    RadialGradient neb = new RadialGradient(cx, height * 0.25f, unit * 0.95f,
                            new int[] {adjustAlpha(0xff0f50f0, 70 + (int) (kick * 40)), adjustAlpha(palBase, 45), 0x00030308},
                            new float[] {0f, 0.45f, 1f}, Shader.TileMode.CLAMP);
                    s.paint.setStyle(Paint.Style.FILL);
                    s.paint.setShader(neb);
                    canvas.drawCircle(cx, height * 0.25f, unit * 0.95f, s.paint);
                    s.paint.setShader(null);
                }
                int count = lite ? 24 : 58;
                s.paint.setStyle(Paint.Style.FILL);
                for (int i = 1; i <= count; i++) {
                    float depth = 0.45f + (i % 4) * 0.3f;
                    int alpha = Math.max(25, Math.min(245, 95 + (int) (80 * Math.sin(phase * 12f + i)) + (int) (kick * 45)));
                    s.paint.setColor(i % 5 == 0 ? accentColor : (i % 3 == 0 ? 0xffbae6fd : Color.WHITE));
                    s.paint.setAlpha(alpha);
                    float sx = width * ((i * 173 % 101) / 101f) + pxShift * depth + (float) Math.sin(phase * 3f + i) * unit * 0.008f;
                    float sy = height * ((i * 239 % 103) / 103f) + (float) Math.cos(phase * 2.5f + i) * unit * 0.010f;
                    canvas.drawCircle(sx, sy, unit * (0.0011f + (i % 3) * 0.0007f) * (1f + kick * 0.3f), s.paint);
                }
                break;
            }
            case "type-garden": {
                RadialGradient g = new RadialGradient(cx, cy, unit * 0.9f,
                        adjustAlpha(0xff8f1d2c, 125 + (int) (kick * 55)), 0x00060204, Shader.TileMode.CLAMP);
                s.paint.setStyle(Paint.Style.FILL);
                s.paint.setShader(g);
                canvas.drawCircle(cx, cy, unit * 0.9f, s.paint);
                s.paint.setShader(null);

                if (!lite) {
                    s.paint.setStyle(Paint.Style.STROKE);
                    s.paint.setStrokeWidth(unit * 0.003f);
                    s.paint.setColor(0xff385bff);
                    s.paint.setAlpha(120);
                    float sway = (float) Math.sin(phase * 5f) * unit * 0.025f + kick * unit * 0.015f;
                    s.pathA.reset();
                    s.pathA.moveTo(width * 0.06f, height);
                    s.pathA.quadTo(width * 0.14f + sway, height * 0.84f, width * 0.22f - sway * 0.5f, height * 0.76f);
                    canvas.drawPath(s.pathA, s.paint);
                    s.pathA.reset();
                    s.pathA.moveTo(width * 0.94f, height);
                    s.pathA.quadTo(width * 0.86f - sway, height * 0.84f, width * 0.78f + sway * 0.5f, height * 0.76f);
                    canvas.drawPath(s.pathA, s.paint);

                    s.paint.setStyle(Paint.Style.FILL);
                    for (int i = 1; i <= 18; i++) {
                        float t = ((phase * 0.85f + i * 0.137f) % 1f);
                        float px = width * ((i * 173 % 101) / 101f) + (float) Math.sin(phase * 7f + i) * unit * 0.03f + pxShift * 1.2f;
                        float py = (height * t + i * 47f) % height;
                        s.paint.setColor(i % 3 == 0 ? 0xffff1400 : 0xffb81d32);
                        s.paint.setAlpha(105 + (int) (kick * 85));
                        canvas.save();
                        canvas.translate(px, py);
                        canvas.rotate((phase * 120f + i * 37f) % 360f);
                        float pr = unit * (0.005f + (i % 3) * 0.002f);
                        s.pathB.reset();
                        s.pathB.moveTo(0, -pr);
                        s.pathB.quadTo(pr * 0.9f, 0, 0, pr);
                        s.pathB.quadTo(-pr * 0.9f, 0, 0, -pr);
                        canvas.drawPath(s.pathB, s.paint);
                        canvas.restore();
                    }
                }
                break;
            }
            case "thermal-flir": {
                int[] heatColors = new int[] {
                        adjustAlpha(0xffffe66d, 100 + (int) (kick * 90)),
                        adjustAlpha(0xffff7800, 140 + (int) (kick * 75)),
                        adjustAlpha(0xff9b1b5a, 115),
                        0x00020418
                };
                RadialGradient g = new RadialGradient(cx, cy, unit * (0.88f + kick * 0.16f),
                        heatColors, new float[] {0f, 0.28f, 0.62f, 1f}, Shader.TileMode.CLAMP);
                s.paint.setStyle(Paint.Style.FILL);
                s.paint.setShader(g);
                canvas.drawCircle(cx, cy, unit * 1.05f, s.paint);
                s.paint.setShader(null);
                break;
            }
            case "js-terminal": {
                if (!lite) {
                    s.paint.setStyle(Paint.Style.STROKE);
                    s.paint.setStrokeWidth(1f);
                    s.paint.setColor(0xff00ff66);
                    s.paint.setAlpha(18);
                    float step = unit * 0.085f;
                    for (float gx = (pxShift * 0.4f) % step; gx < width; gx += step) {
                        canvas.drawLine(gx, 0, gx, height, s.paint);
                    }
                    for (float gy = 0; gy < height; gy += step) {
                        canvas.drawLine(0, gy, width, gy, s.paint);
                    }
                    s.paint.setStyle(Paint.Style.FILL);
                    s.paint.setAlpha(45 + (int) (kick * 55));
                    float scanY = ((SystemClock.elapsedRealtime() % 4200L) / 4200f) * height;
                    canvas.drawRect(0, scanY, width, scanY + unit * 0.004f, s.paint);
                }
                break;
            }
            case "swiss-editorial": {
                s.paint.setStyle(Paint.Style.STROKE);
                s.paint.setStrokeWidth(1f);
                s.paint.setColor(Color.WHITE);
                s.paint.setAlpha(16);
                for (int col = 1; col < 6; col++) {
                    float gx = width * (col / 6f) + pxShift * 0.22f;
                    canvas.drawLine(gx, 0, gx, height, s.paint);
                }
                break;
            }
            case "overworld": {
                s.paint.setStyle(Paint.Style.FILL);
                if (s.overworldSky == null) {
                    s.overworldSky = new LinearGradient(0, 0, 0, height,
                            new int[] {0xff07101c, 0xff112824, 0xff090d12}, null, Shader.TileMode.CLAMP);
                }
                s.paint.setShader(s.overworldSky);
                canvas.drawRect(0, 0, width, height, s.paint);
                s.paint.setShader(null);

                float pxSize = Math.max(3f, unit * 0.006f);
                for (int i = 1; i <= 28; i++) {
                    s.paint.setColor(i % 5 == 0 ? 0xff55ff55 : 0xfffef08a);
                    int starAlpha = Math.max(0, Math.min(255, 80 + (int) (100 * Math.sin(phase * 10f + i)) + (int) (kick * 55)));
                    s.paint.setAlpha(starAlpha);
                    float px = width * ((i * 167 % 97) / 97f) + pxShift * (0.7f + (i % 3) * 0.3f);
                    float py = height * 0.65f * ((i * 211 % 89) / 89f);
                    canvas.drawRect(px, py, px + pxSize, py + pxSize, s.paint);
                }
                s.paint.setColor(0xff05080b);
                s.paint.setAlpha(230);
                int cols = 12;
                float colW = width / (float) cols;
                for (int c = 0; c < cols; c++) {
                    float bh = unit * (0.08f + ((c * 37) % 5) * 0.025f);
                    canvas.drawRect(c * colW, height - bh, (c + 1) * colW + 1f, height, s.paint);
                }
                break;
            }
            case "depth-flow": {
                Bitmap bgBmp = LivingState.coverBitmap;
                if (bgBmp != null && !bgBmp.isRecycled() && bgBmp.getWidth() > 0 && bgBmp.getHeight() > 0) {
                    canvas.save();
                    s.paint.setStyle(Paint.Style.FILL);
                    s.paint.setAlpha(lite ? 44 : (58 + (int) (kick * 28)));
                    float sc = Math.max(width / (float) bgBmp.getWidth(), height / (float) bgBmp.getHeight()) * 1.15f;
                    canvas.translate(width * 0.5f - bgBmp.getWidth() * sc * 0.5f + pxShift * 0.65f,
                            height * 0.5f - bgBmp.getHeight() * sc * 0.5f);
                    canvas.scale(sc, sc);
                    canvas.drawBitmap(bgBmp, 0, 0, s.paint);
                    canvas.restore();
                    s.paint.setAlpha(185);
                    s.paint.setColor(0xff05060a);
                    canvas.drawRect(0, 0, width, height, s.paint);
                }
                if (!lite) drawAmbientMotes(s, canvas, width, height, unit, palBase, accentColor, phase, kick, pxShift);
                break;
            }
            default: {
                if (!lite) drawAmbientMotes(s, canvas, width, height, unit, palBase, accentColor, phase, kick, pxShift);
                break;
            }
        }
    }

    private static void drawAmbientMotes(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            int palBase,
            int accentColor,
            float phase,
            float kick,
            float pxShift) {
        float drift = (float) Math.sin(phase * 6f);
        if (s.radialGlow == null) {
            s.radialGlow = new RadialGradient(0, 0, unit * 0.94f, palBase, 0x0008090e, Shader.TileMode.CLAMP);
        }
        canvas.save();
        canvas.translate(width * 0.5f + pxShift + unit * 0.08f * drift, height * 0.42f);
        float glowScale = 1f + kick * 0.14f;
        canvas.scale(glowScale, glowScale);
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setShader(s.radialGlow);
        s.paint.setAlpha(135 + (int) (kick * 60));
        canvas.drawCircle(0, 0, unit, s.paint);
        s.paint.setShader(null);
        canvas.restore();

        s.paint.setColor(accentColor);
        for (int i = 1; i <= 36; i++) {
            int alpha = Math.max(25, Math.min(240, 80 + (int) (55 * Math.sin(phase * 13f + i)) + (int) (kick * 50)));
            s.paint.setAlpha(alpha);
            float depth = 0.55f + (i % 4) * 0.35f;
            float px = width * ((i * 173 % 101) / 101f) + drift * unit * 0.015f + pxShift * depth;
            float py = height * ((i * 239 % 103) / 103f) + unit * 0.02f * (float) Math.cos(i + phase * 4f);
            canvas.drawCircle(px, py, unit * (0.0011f + (i % 3) * 0.0007f) * (1f + kick * 0.25f), s.paint);
        }
    }

    private static void drawFeatheredAlbumMist(
            RenderState s, Canvas canvas, float cx, float cy, float radius, int maxAlpha, int bgEdgeColor) {
        Bitmap bmp = LivingState.coverBitmap;
        if (bmp == null || bmp.isRecycled() || bmp.getWidth() <= 0 || bmp.getHeight() <= 0) return;
        if (s.coverShader == null) {
            s.coverShader = new BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        }
        float sc = (radius * 2f) / Math.min(bmp.getWidth(), bmp.getHeight());
        s.matrixTmp.reset();
        s.matrixTmp.setScale(sc, sc);
        s.matrixTmp.postTranslate(cx - bmp.getWidth() * sc * 0.5f, cy - bmp.getHeight() * sc * 0.5f);
        s.coverShader.setLocalMatrix(s.matrixTmp);

        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setShader(s.coverShader);
        s.paint.setAlpha(maxAlpha);
        canvas.drawCircle(cx, cy, radius, s.paint);
        s.paint.setShader(null);

        // Soft feathered edge mask fading smoothly into background
        RadialGradient mask = new RadialGradient(cx, cy, radius,
                0x00000000, bgEdgeColor, Shader.TileMode.CLAMP);
        s.paint.setShader(mask);
        s.paint.setAlpha(255);
        canvas.drawCircle(cx, cy, radius + 2f, s.paint);
        s.paint.setShader(null);
    }

    private static void drawFramedCircularCover(
            RenderState s, Canvas canvas, float cx, float cy, float radius, int ringColor, float kick, boolean lite) {
        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setColor(ringColor);
        s.paint.setStrokeWidth(Math.max(2f, radius * 0.04f));
        s.paint.setAlpha(155 + (int) (kick * 85));
        canvas.drawCircle(cx, cy, radius + radius * (0.14f + kick * 0.08f), s.paint);

        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setAlpha(255);
        s.paint.setColor(0xff171922);
        Bitmap bmp = LivingState.coverBitmap;
        if (bmp != null && !bmp.isRecycled() && bmp.getWidth() > 0 && bmp.getHeight() > 0) {
            if (s.coverShader == null) {
                s.coverShader = new BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            }
            float sc = (radius * 2f) / Math.min(bmp.getWidth(), bmp.getHeight());
            s.matrixTmp.reset();
            s.matrixTmp.setScale(sc, sc);
            s.matrixTmp.postTranslate(cx - bmp.getWidth() * sc * 0.5f, cy - bmp.getHeight() * sc * 0.5f);
            s.coverShader.setLocalMatrix(s.matrixTmp);
            s.paint.setShader(s.coverShader);
        }
        canvas.drawCircle(cx, cy, radius, s.paint);
        s.paint.setShader(null);
    }

    private static void drawFramedSquareCover(
            RenderState s, Canvas canvas, float left, float top, float size, float cornerRadius, int borderColor) {
        s.rectTmp.set(left, top, left + size, top + size);
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setAlpha(255);
        s.paint.setColor(0xff171922);
        Bitmap bmp = LivingState.coverBitmap;
        if (bmp != null && !bmp.isRecycled() && bmp.getWidth() > 0 && bmp.getHeight() > 0) {
            if (s.coverShader == null) {
                s.coverShader = new BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            }
            float sc = size / Math.min(bmp.getWidth(), bmp.getHeight());
            s.matrixTmp.reset();
            s.matrixTmp.setScale(sc, sc);
            s.matrixTmp.postTranslate(left + (size - bmp.getWidth() * sc) * 0.5f,
                    top + (size - bmp.getHeight() * sc) * 0.5f);
            s.coverShader.setLocalMatrix(s.matrixTmp);
            s.paint.setShader(s.coverShader);
        }
        if (cornerRadius > 0f) {
            canvas.drawRoundRect(s.rectTmp, cornerRadius, cornerRadius, s.paint);
        } else {
            canvas.drawRect(s.rectTmp, s.paint);
        }
        s.paint.setShader(null);

        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setStrokeWidth(2f);
        s.paint.setColor(borderColor);
        s.paint.setAlpha(185);
        if (cornerRadius > 0f) {
            canvas.drawRoundRect(s.rectTmp, cornerRadius, cornerRadius, s.paint);
        } else {
            canvas.drawRect(s.rectTmp, s.paint);
        }
    }

    private static void drawStandardWordSweepStage(
            RenderState s,
            Canvas canvas,
            int width,
            float unit,
            boolean compactH,
            List<LivingState.LyricLine> lines,
            int activeIdx,
            long lyricNowMs,
            float centerX,
            float centerY,
            int activeBaseColor,
            int sungAccentColor,
            int secondaryPunctColor,
            int dimColor,
            float ease,
            boolean lite,
            boolean hardShadow) {
        float maxW = width * 0.84f;
        List<LivingState.LyricWord> words = LivingState.resolveWordsForLine(activeIdx);
        float activeSize = unit * (compactH ? 0.044f : 0.052f);
        float lineH = unit * (compactH ? 0.058f : 0.068f);
        s.text.setTypeface(s.boldFace);
        s.text.setTextSize(activeSize);
        List<List<WordBox>> wrapped = wrapWords(s.text, words, maxW, lineH);
        float totalH = wrapped.size() * lineH;
        float topY = centerY - totalH * 0.5f + (lite ? 0f : (1f - ease) * unit * 0.036f);

        if (activeIdx > 0) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * (compactH ? 0.030f : 0.035f));
            s.text.setTextAlign(Paint.Align.CENTER);
            s.text.setColor(dimColor);
            s.text.setAlpha(95);
            String prev = TextUtils.ellipsize(lines.get(activeIdx - 1).text, s.text, maxW, TextUtils.TruncateAt.END).toString();
            canvas.drawText(prev, centerX, topY - unit * (compactH ? 0.036f : 0.046f), s.text);
        }

        s.text.setTypeface(s.boldFace);
        s.text.setTextSize(activeSize);
        s.text.setTextAlign(Paint.Align.LEFT);
        if (hardShadow) s.text.setShadowLayer(0, 3, 3, 0xff09090b);
        else s.text.setShadowLayer(lite ? 0 : 12, 0, 2, Color.BLACK);
        Paint.FontMetrics fm = s.text.getFontMetrics();

        for (List<WordBox> row : wrapped) {
            if (row.isEmpty()) continue;
            float rw = row.get(row.size() - 1).x + row.get(row.size() - 1).width;
            float rx = centerX - rw * 0.5f;
            for (WordBox box : row) {
                float wx = rx + box.x;
                float wy = topY + box.y - fm.ascent;
                boolean isPunct = box.word.text.endsWith(",") || box.word.text.endsWith("!") || box.word.text.endsWith("?");
                int wordAccent = isPunct ? secondaryPunctColor : sungAccentColor;
                if (lite || lyricNowMs >= box.word.endMs) {
                    s.text.setColor(wordAccent);
                    s.text.setAlpha(255);
                    canvas.drawText(box.word.text, wx, wy, s.text);
                } else if (lyricNowMs <= box.word.startMs) {
                    s.text.setColor(activeBaseColor);
                    s.text.setAlpha(135);
                    canvas.drawText(box.word.text, wx, wy, s.text);
                } else {
                    float p = Math.max(0f, Math.min(1f,
                            (lyricNowMs - box.word.startMs) / (float) Math.max(40L, box.word.endMs - box.word.startMs)));
                    s.text.setColor(activeBaseColor);
                    s.text.setAlpha(135);
                    canvas.drawText(box.word.text, wx, wy, s.text);
                    canvas.save();
                    canvas.clipRect(wx, wy + fm.ascent - 4f, wx + box.width * p, wy + fm.descent + 4f);
                    s.text.setColor(wordAccent);
                    s.text.setAlpha(255);
                    canvas.drawText(box.word.text, wx, wy, s.text);
                    canvas.restore();
                }
            }
        }

        if (activeIdx + 1 < lines.size()) {
            s.text.setTypeface(s.normalFace);
            s.text.setTextSize(unit * (compactH ? 0.028f : 0.033f));
            s.text.setTextAlign(Paint.Align.CENTER);
            s.text.setColor(dimColor);
            s.text.setAlpha(72);
            String nxt = TextUtils.ellipsize(lines.get(activeIdx + 1).text, s.text, maxW, TextUtils.TruncateAt.END).toString();
            canvas.drawText(nxt, centerX, topY + totalH + unit * (compactH ? 0.042f : 0.054f), s.text);
        }
    }

    private static void drawCenteredTrackShowcase(
            RenderState s, Canvas canvas, float cx, float cy, float unit, int accentColor) {
        s.text.setTypeface(s.boldFace);
        s.text.setTextAlign(Paint.Align.CENTER);
        s.text.setColor(Color.WHITE);
        s.text.setAlpha(242);
        s.text.setTextSize(unit * 0.048f);
        s.text.setShadowLayer(10, 0, 2, Color.BLACK);
        canvas.drawText(TextUtils.ellipsize(LivingState.title, s.text, unit * 0.80f, TextUtils.TruncateAt.END).toString(),
                cx, cy, s.text);
        s.text.setTypeface(s.normalFace);
        s.text.setColor(accentColor);
        s.text.setAlpha(205);
        s.text.setTextSize(unit * 0.032f);
        canvas.drawText(TextUtils.ellipsize(LivingState.artist, s.text, unit * 0.78f, TextUtils.TruncateAt.END).toString(),
                cx, cy + unit * 0.052f, s.text);
    }

    private static void drawMinimalTrackFooter(
            RenderState s,
            Canvas canvas,
            int width,
            int height,
            float unit,
            boolean onLockScreen,
            int accentColor,
            float shiftX) {
        float y = height * (onLockScreen ? 0.768f : 0.805f);
        s.text.setTypeface(s.normalFace);
        s.text.setTextAlign(Paint.Align.CENTER);
        s.text.setTextSize(unit * 0.024f);
        s.text.setColor(accentColor);
        s.text.setAlpha(185);
        s.text.setShadowLayer(6, 0, 1, Color.BLACK);
        String label = LivingState.artist.isEmpty()
                ? LivingState.title
                : (LivingState.title + " · " + LivingState.artist);
        String clipped = TextUtils.ellipsize(label, s.text, width * 0.78f, TextUtils.TruncateAt.END).toString();
        canvas.drawText(clipped, width * 0.5f + shiftX, y, s.text);
    }

    private static void drawProFftBars(
            RenderState s, Canvas canvas, int width, int height, float unit, float[] fftBands, int accentColor) {
        int count = fftBands.length;
        float barAreaW = width * 0.64f;
        float startX = (width - barAreaW) * 0.5f;
        float step = barAreaW / count;
        float barW = step * 0.54f;
        float baseY = height * 0.90f;
        float maxBarH = unit * 0.075f;
        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(accentColor);
        s.paint.setAlpha(150);
        for (int i = 0; i < count; i++) {
            float bh = Math.max(unit * 0.005f, fftBands[i] * maxBarH);
            float bx = startX + i * step + (step - barW) * 0.5f;
            s.rectTmp.set(bx, baseY - bh, bx + barW, baseY);
            canvas.drawRoundRect(s.rectTmp, barW * 0.5f, barW * 0.5f, s.paint);
        }
    }

    private static void drawBottomPill(
            RenderState s, Canvas canvas, int width, int height, float unit, String label, int accentColor) {
        s.text.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        s.text.setTextSize(unit * 0.028f);
        s.text.setTextAlign(Paint.Align.CENTER);
        s.text.setShadowLayer(0, 0, 0, 0);
        String clipped = TextUtils.ellipsize(label, s.text, width * 0.72f, TextUtils.TruncateAt.END).toString();
        float w = s.text.measureText(clipped) + unit * 0.08f;
        float h = unit * 0.068f;
        float cx = width * 0.5f;
        float cy = height * 0.855f;

        s.paint.setStyle(Paint.Style.FILL);
        s.paint.setColor(0xff0b0d14);
        s.paint.setAlpha(215);
        s.rectTmp.set(cx - w * 0.5f, cy - h * 0.5f, cx + w * 0.5f, cy + h * 0.5f);
        canvas.drawRoundRect(s.rectTmp, h * 0.5f, h * 0.5f, s.paint);

        s.paint.setStyle(Paint.Style.STROKE);
        s.paint.setStrokeWidth(1.5f);
        s.paint.setColor(accentColor);
        s.paint.setAlpha(140);
        canvas.drawRoundRect(s.rectTmp, h * 0.5f, h * 0.5f, s.paint);

        s.text.setColor(Color.WHITE);
        s.text.setAlpha(235);
        Paint.FontMetrics fm = s.text.getFontMetrics();
        canvas.drawText(clipped, cx, cy - (fm.ascent + fm.descent) * 0.5f, s.text);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    static List<List<WordBox>> wrapWords(TextPaint paint, List<LivingState.LyricWord> words, float maxWidth, float lineHeight) {
        List<List<WordBox>> rows = new ArrayList<>();
        if (words == null || words.isEmpty()) return rows;
        float spaceW = paint.measureText(" ");
        List<WordBox> currentRow = new ArrayList<>();
        float cursorX = 0f;
        float cursorY = 0f;
        boolean truncated = false;

        outer:
        for (LivingState.LyricWord word : words) {
            float w = paint.measureText(word.text);
            if (w > maxWidth && word.text.length() > 1) {
                if (!currentRow.isEmpty()) {
                    if (rows.size() >= 2) { truncated = true; break outer; }
                    rows.add(currentRow);
                    currentRow = new ArrayList<>();
                    cursorX = 0f;
                    cursorY += lineHeight;
                }
                int offset = 0;
                int len = word.text.length();
                long span = Math.max(40L, word.endMs - word.startMs);
                while (offset < len) {
                    int count = Math.max(1, paint.breakText(word.text, offset, len, true, maxWidth, null));
                    String slice = word.text.substring(offset, offset + count);
                    float sliceW = paint.measureText(slice);
                    long ws = word.startMs + Math.round((offset / (double) len) * span);
                    long we = word.startMs + Math.round(((offset + count) / (double) len) * span);
                    currentRow.add(new WordBox(new LivingState.LyricWord(ws, we, slice), 0f, cursorY, sliceW));
                    cursorX = sliceW;
                    offset += count;
                    if (offset < len) {
                        if (rows.size() >= 2) { truncated = true; break outer; }
                        rows.add(currentRow);
                        currentRow = new ArrayList<>();
                        cursorX = 0f;
                        cursorY += lineHeight;
                    }
                }
                continue;
            }
            if (!currentRow.isEmpty() && cursorX + spaceW + w > maxWidth) {
                if (rows.size() >= 2) { truncated = true; break outer; }
                rows.add(currentRow);
                currentRow = new ArrayList<>();
                cursorX = 0f;
                cursorY += lineHeight;
            }
            if (!currentRow.isEmpty()) cursorX += spaceW;
            currentRow.add(new WordBox(word, cursorX, cursorY, w));
            cursorX += w;
        }
        if (!currentRow.isEmpty()) rows.add(currentRow);
        if (truncated && !rows.isEmpty()) {
            List<WordBox> lastRow = rows.get(rows.size() - 1);
            if (!lastRow.isEmpty()) {
                WordBox tail = lastRow.get(lastRow.size() - 1);
                String ellipsized = tail.word.text.endsWith("…") ? tail.word.text : (tail.word.text + "…");
                float ew = paint.measureText(ellipsized);
                lastRow.set(lastRow.size() - 1, new WordBox(
                        new LivingState.LyricWord(tail.word.startMs, tail.word.endMs, ellipsized),
                        tail.x, tail.y, ew));
            }
        }
        return rows;
    }

    private static List<String> wrapPlainText(TextPaint paint, String text, float maxWidth) {
        List<String> out = new ArrayList<>();
        if (text == null || text.trim().isEmpty()) return out;
        String[] words = text.trim().split("\\s+");
        StringBuilder cur = new StringBuilder();
        for (String w : words) {
            String candidate = cur.length() == 0 ? w : (cur + " " + w);
            if (cur.length() > 0 && paint.measureText(candidate) > maxWidth) {
                out.add(cur.toString());
                cur.setLength(0);
                cur.append(w);
            } else {
                cur.setLength(0);
                cur.append(candidate);
            }
        }
        if (cur.length() > 0) out.add(cur.toString());
        return out;
    }

    private static void ensureFonts(RenderState s, String theme) {
        if (s.boldFace != null && s.normalFace != null && s.italicBoldFace != null && s.cachedFontTheme.equals(theme)) {
            return;
        }
        s.cachedFontTheme = theme;
        Typeface base = resolveThemeTypeface(theme);
        s.boldFace = Typeface.create(base, Typeface.BOLD);
        s.normalFace = Typeface.create(base, Typeface.NORMAL);
        s.italicBoldFace = Typeface.create(base, Typeface.BOLD_ITALIC);
    }

    private static Typeface resolveThemeTypeface(String theme) {
        if ("void".equals(theme) || "type-garden".equals(theme) || "constellation".equals(theme)) {
            return Typeface.SERIF;
        }
        if ("js-terminal".equals(theme) || "xerox-89".equals(theme) || "overworld".equals(theme)) {
            return Typeface.MONOSPACE;
        }
        return Typeface.SANS_SERIF;
    }

    static String themeLabel(String theme) {
        switch (theme) {
            case "constellation": return "STELLAR";
            case "type-garden": return "FLORA";
            case "thermal-flir": return "PYRAXIS";
            case "js-terminal": return "GHOST";
            case "swiss-editorial": return "AXIOM";
            case "spotify-card-3d": return "EUPHONIA";
            case "xerox-89": return "ECHO";
            case "overworld": return "DREAM";
            case "depth-flow": return "DEPTH";
            case "unsent": return "UNSENT.";
            case "void": return "VOID";
            default: return "GATEKEEP";
        }
    }

    static int resolveThemeBackground(String theme, int palBg) {
        switch (theme) {
            case "void": return 0xff000000;
            case "constellation": return 0xff030308;
            case "type-garden": return 0xff060204;
            case "thermal-flir": return 0xff020418;
            case "js-terminal": return 0xff0d1117;
            case "swiss-editorial": return 0xff060606;
            case "xerox-89": return 0xff111110;
            case "unsent": return 0xff04050a;
            case "depth-flow": return 0xff050508;
            default: return adjustDarkness(palBg, 0xff08090e);
        }
    }

    static int resolveThemeAccent(String theme, int palAccent) {
        switch (theme) {
            case "type-garden": return 0xffff4757;
            case "constellation": return 0xffe2b857;
            case "thermal-flir": return 0xffff7800;
            case "js-terminal": return 0xff00ff66;
            case "swiss-editorial": return 0xffff3b30;
            case "spotify-card-3d": return 0xff1db954;
            case "overworld": return 0xff55ff55;
            case "unsent": return 0xff2b7fff;
            case "void": return 0xffe2e8f0;
            case "xerox-89": return 0xffe6dfd0;
            default: return palAccent;
        }
    }

    private static String formatClockStamp(long ms) {
        long safe = Math.max(0L, ms);
        long mins = safe / 60000L;
        long secs = (safe / 1000L) % 60L;
        long tenths = (safe % 1000L) / 100L;
        return String.format(Locale.ROOT, "[%02d:%02d.%d]", mins, secs, tenths);
    }

    static int adjustAlpha(int color, int alpha) {
        int a = Math.max(0, Math.min(255, alpha));
        return (color & 0x00ffffff) | (a << 24);
    }

    private static int adjustDarkness(int color, int fallback) {
        int r = Color.red(color);
        int g = Color.green(color);
        int b = Color.blue(color);
        if (r + g + b > 140) return fallback;
        return Color.rgb(Math.min(22, r), Math.min(24, g), Math.min(34, b));
    }
}
