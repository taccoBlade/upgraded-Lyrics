package space.saumya.gatekeep;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * In-process shared playback, beat-grid, theme and synced-lyric snapshot for
 * LivingWallpaperService and GatekeepWidgetProvider.
 * No playback metadata or access token is persisted across process death.
 */
final class LivingState {
    private static final String PREFS = "living-wallpaper";
    private static final String KEY_DOUBLE_TAP = "doubleTap";
    private static final String KEY_PRO_FFT = "proFft";
    private static final String KEY_LYRICS_VISIBLE = "lyricsVisible";

    private static final int[] DEFAULT_PALETTE = {
            0xff05050a, 0xff1e1b4b, 0xff50578c, 0xffe6d6ba
    };

    private static final Set<String> SHORT_WORDS = new HashSet<>();
    static {
        Collections.addAll(SHORT_WORDS,
                "i", "a", "an", "the", "to", "in", "it", "at", "on",
                "my", "me", "of", "so", "we", "he", "as", "and", "is", "be");
    }

    static final class LyricWord {
        final long startMs;
        final long endMs;
        final String text;

        LyricWord(long startMs, long endMs, String text) {
            this.startMs = startMs;
            this.endMs = Math.max(startMs + 40L, endMs);
            this.text = text;
        }
    }

    static final class LyricLine {
        final long timeMs;
        final String text;
        final List<LyricWord> words;

        LyricLine(long timeMs, String text, List<LyricWord> words) {
            this.timeMs = timeMs;
            this.text = text;
            this.words = words;
        }
    }

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService ARTWORK_EXEC = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "gatekeep-art");
        t.setDaemon(true);
        return t;
    });
    private static Future<?> loadingArtwork;

    static boolean active;
    static boolean playing;
    static boolean buffering;
    static boolean liteMode;
    static boolean favourite;
    static boolean loggedOut;

    static String trackId = "";
    static String title = "";
    static String artist = "";
    static String cover = "";
    static String video = "";
    static String themeId = "constellation";
    static String nextTitle = "";
    static String nextArtist = "";

    static int[] palette = DEFAULT_PALETTE.clone();
    static long positionMs;
    static long wallAnchorMs;
    static long durationMs;
    static long syncOffsetMs;
    static float rate = 1.0f;

    static float bpm = 110f;
    static long firstBeatMs = 0L;
    static float energy = 0.55f;

    static List<LyricLine> lyrics = Collections.emptyList();
    static Bitmap coverBitmap;
    static String artworkKey = "";
    static int revision;
    static int coverRevision;
    static long lastSnapshotElapsedMs;

    private static int cachedWordRev = -1;
    private static int cachedWordLine = -1;
    private static List<LyricWord> cachedWords = Collections.emptyList();

    private LivingState() {}

    static boolean isSessionAllowed() {
        return PlaybackService.running && active && !loggedOut && !title.isEmpty();
    }

    static boolean isPreviewAllowed() {
        return !loggedOut && !title.isEmpty() && (PlaybackService.running || active);
    }

    static boolean hasLyrics() {
        return lyrics != null && !lyrics.isEmpty();
    }

    static long currentPositionMs() {
        long pos = positionMs;
        if (playing && !buffering) {
            long elapsed = Math.max(0L, SystemClock.elapsedRealtime() - wallAnchorMs);
            pos = positionMs + Math.round(elapsed * rate);
        }
        if (durationMs > 0L) {
            return Math.max(0L, Math.min(durationMs, pos));
        }
        return Math.max(0L, pos);
    }

    static long currentLyricPositionMs() {
        return Math.max(0L, currentPositionMs() + syncOffsetMs);
    }

    static float beatPhase(long nowMs) {
        double safeBpm = Math.max(40.0, Math.min(240.0, bpm > 0f ? bpm : 110f));
        double periodMs = 60000.0 / safeBpm;
        double rel = nowMs - firstBeatMs;
        double mod = ((rel % periodMs) + periodMs) % periodMs;
        return (float) (mod / periodMs);
    }

    static float beatKick(long nowMs) {
        float phase = beatPhase(nowMs);
        double env = Math.pow(Math.max(0.0, 1.0 - phase), 3.0);
        return (float) Math.max(0.0, Math.min(1.0, env));
    }

    static int findActiveLineIndex(long lyricNowMs) {
        List<LyricLine> list = lyrics;
        if (list == null || list.isEmpty()) return -1;
        int low = 0;
        int high = list.size() - 1;
        int best = -1;
        while (low <= high) {
            int mid = (low + high) >>> 1;
            if (list.get(mid).timeMs <= lyricNowMs) {
                best = mid;
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }
        return best;
    }

    static long nextLyricTransitionDelayMs(long lyricNowMs) {
        List<LyricLine> list = lyrics;
        if (list == null || list.isEmpty()) return -1L;
        int activeIdx = findActiveLineIndex(lyricNowMs);
        int nextIdx = activeIdx + 1;
        if (nextIdx >= list.size()) return -1L;
        long delta = list.get(nextIdx).timeMs - lyricNowMs;
        if (delta <= 0L) return 60L;
        float r = Math.max(0.5f, Math.min(2.0f, rate));
        return Math.max(60L, Math.round(delta / r));
    }

    static String activeOrPlaceholderLyric() {
        if (!isSessionAllowed()) return "Tap to open Gatekeep";
        List<LyricLine> list = lyrics;
        if (list == null || list.isEmpty()) {
            return artist.isEmpty() ? "Listening on Gatekeep" : artist;
        }
        long lyricNowMs = currentLyricPositionMs();
        int idx = findActiveLineIndex(lyricNowMs);
        if (idx < 0) {
            return list.get(0).text;
        }
        return list.get(idx).text;
    }

    static List<LyricWord> resolveWordsForLine(int lineIndex) {
        List<LyricLine> list = lyrics;
        if (list == null || lineIndex < 0 || lineIndex >= list.size()) {
            return Collections.emptyList();
        }
        if (cachedWordRev == revision && cachedWordLine == lineIndex) {
            return cachedWords;
        }
        LyricLine line = list.get(lineIndex);
        if (line.words != null && !line.words.isEmpty()) {
            cachedWordRev = revision;
            cachedWordLine = lineIndex;
            cachedWords = line.words;
            return cachedWords;
        }

        String text = line.text == null ? "" : line.text.trim();
        if (text.isEmpty()) {
            cachedWordRev = revision;
            cachedWordLine = lineIndex;
            cachedWords = Collections.emptyList();
            return cachedWords;
        }

        String[] rawTokens = text.split("\\s+");
        List<String> tokens = new ArrayList<>(rawTokens.length);
        for (String tok : rawTokens) {
            if (!tok.isEmpty()) tokens.add(tok);
        }
        if (tokens.isEmpty()) {
            cachedWordRev = revision;
            cachedWordLine = lineIndex;
            cachedWords = Collections.emptyList();
            return cachedWords;
        }

        long lineStart = line.timeMs;
        long nextLineMs = lineIndex + 1 < list.size() ? list.get(lineIndex + 1).timeMs : -1L;
        long lineGap = 4200L;
        if (nextLineMs > lineStart) {
            lineGap = nextLineMs - lineStart;
        } else if (durationMs > lineStart) {
            lineGap = Math.min(6000L, durationMs - lineStart);
        }

        long onsetMargin = Math.min(380L, Math.max(260L, Math.round(lineGap * 0.075)));
        long vocalStart = lineStart + onsetMargin;
        long vocalSpan;
        if (lineGap <= 7500L) {
            vocalSpan = Math.max(900L, lineGap - onsetMargin - 320L);
        } else {
            vocalSpan = Math.min(lineGap - onsetMargin - 700L,
                    Math.min(3200L, Math.max(1500L, tokens.size() * 520L)));
        }
        if (vocalSpan < 400L) vocalSpan = 400L;

        double[] weights = new double[tokens.size()];
        double totalWeight = 0.0;
        for (int i = 0; i < tokens.size(); i++) {
            String word = tokens.get(i);
            String clean = word.replaceAll("[^\\p{L}\\p{N}]", "").toLowerCase(Locale.ROOT);
            double w = Math.max(1.0, clean.length());
            if (SHORT_WORDS.contains(clean)) {
                w = Math.min(w, 1.6);
            } else if (clean.length() >= 7) {
                w = w * 1.25;
            }
            if (word.matches(".*[.!?][\"')\\]}]*$")) w += 2.4;
            else if (word.matches(".*[,;:][\"')\\]}]*$")) w += 1.6;
            weights[i] = w;
            totalWeight += w;
        }
        if (totalWeight <= 0.0) totalWeight = tokens.size();

        List<LyricWord> built = new ArrayList<>(tokens.size());
        double cursor = vocalStart;
        for (int i = 0; i < tokens.size(); i++) {
            double dur = (weights[i] / totalWeight) * vocalSpan;
            long s = Math.round(cursor);
            long e = Math.round(cursor + dur);
            built.add(new LyricWord(s, e, tokens.get(i)));
            cursor += dur;
        }

        cachedWordRev = revision;
        cachedWordLine = lineIndex;
        cachedWords = Collections.unmodifiableList(built);
        return cachedWords;
    }

    static void updateFromPlayback(
            Context context,
            boolean nextActive,
            boolean nextPlaying,
            long nextPositionMs,
            long nextDurationMs,
            String nextTrackTitle,
            String nextTrackArtist,
            String nextCoverUrl,
            String nextVideoId,
            long intentSeqTimeMs) {
        loggedOut = false;
        if (intentSeqTimeMs > 0L && lastSnapshotElapsedMs > 0L && intentSeqTimeMs < lastSnapshotElapsedMs) {
            // A newer GatekeepCreative visual/clock snapshot already arrived on the main thread.
            return;
        }
        String safeTitle = nextTrackTitle == null ? "" : nextTrackTitle;
        String safeArtist = nextTrackArtist == null ? "" : nextTrackArtist;
        String safeCover = nextCoverUrl == null ? "" : nextCoverUrl;
        String safeVideo = nextVideoId == null ? "" : nextVideoId;

        boolean trackChanged = !safeTitle.equals(title) || !safeVideo.equals(video);
        boolean recentSnapshotForSameTrack = !trackChanged
                && lastSnapshotElapsedMs > 0L
                && Math.abs(SystemClock.elapsedRealtime() - lastSnapshotElapsedMs) < 400L;
        active = nextActive;
        playing = nextPlaying;
        durationMs = Math.max(0L, nextDurationMs);

        if (trackChanged) {
            positionMs = Math.max(0L, nextPositionMs);
            wallAnchorMs = SystemClock.elapsedRealtime();
            buffering = false;
            title = safeTitle;
            artist = safeArtist;
            cover = safeCover;
            video = safeVideo;
            lyrics = Collections.emptyList();
            nextTitle = "";
            nextArtist = "";
            favourite = false;
            bpm = 110f;
            firstBeatMs = 0L;
            energy = 0.55f;
            revision++;
        } else {
            if (!recentSnapshotForSameTrack) {
                positionMs = Math.max(0L, nextPositionMs);
                wallAnchorMs = SystemClock.elapsedRealtime();
            }
            if (!safeArtist.isEmpty()) artist = safeArtist;
            if (!safeCover.isEmpty()) cover = safeCover;
        }

        ensureArtwork(context, safeCover, safeVideo);
    }

    static void updateFromSnapshot(Context context, JSONObject data) {
        if (data == null) return;
        loggedOut = false;
        String newTrackId = data.optString("trackId", "");
        JSONObject meta = data.optJSONObject("metadata");
        JSONObject clock = data.optJSONObject("clock");
        JSONObject grid = data.optJSONObject("beatGrid");
        JSONObject next = data.optJSONObject("nextTrack");

        if (meta != null) {
            String nextT = meta.optString("title", "");
            boolean changed = !newTrackId.equals(trackId) || !nextT.equals(title);
            trackId = newTrackId;
            title = nextT;
            artist = meta.optString("artist", "");
            cover = meta.optString("cover", "");
            video = meta.optString("video", "");
            themeId = meta.optString("themeId", "constellation");
            liteMode = meta.optBoolean("liteMode", false);
            favourite = meta.optBoolean("favourite", false);
            JSONArray pal = meta.optJSONArray("palette");
            if (pal != null && pal.length() >= 4) {
                for (int i = 0; i < 4; i++) {
                    palette[i] = parseColor(pal.optString(i), DEFAULT_PALETTE[i]);
                }
            }
            if (changed) {
                lyrics = Collections.emptyList();
            }
        } else {
            // Legacy CreativeBridge "track" fallback
            title = data.optString("title", title);
            artist = data.optString("artist", artist);
            cover = data.optString("cover", cover);
            video = data.optString("video", video);
            playing = data.optBoolean("playing", playing);
            liteMode = data.optBoolean("lite", liteMode);
            palette[2] = parseColor(data.optString("base"), DEFAULT_PALETTE[2]);
            palette[3] = parseColor(data.optString("accent"), DEFAULT_PALETTE[3]);
        }

        if (next != null) {
            nextTitle = next.optString("title", "");
            nextArtist = next.optString("artist", "");
        } else if (meta != null) {
            nextTitle = "";
            nextArtist = "";
        }

        if (clock != null) {
            active = clock.optBoolean("active", active);
            playing = clock.optBoolean("playing", playing);
            buffering = clock.optBoolean("buffering", false);
            durationMs = Math.max(0L, clock.optLong("durationMs", durationMs));
            positionMs = Math.max(0L, clock.optLong("positionMs", positionMs));
            syncOffsetMs = Math.max(-2000L, Math.min(2000L, clock.optLong("syncOffsetMs", syncOffsetMs)));
            double r = clock.optDouble("rate", 1.0);
            rate = (float) Math.max(0.5, Math.min(2.0, Double.isFinite(r) ? r : 1.0));
            wallAnchorMs = SystemClock.elapsedRealtime();
        }

        if (grid != null) {
            double b = grid.optDouble("bpm", 110.0);
            bpm = (float) Math.max(40.0, Math.min(240.0, Double.isFinite(b) && b > 0 ? b : 110.0));
            firstBeatMs = Math.max(0L, grid.optLong("firstBeatMs", 0L));
            double e = grid.optDouble("energy", 0.55);
            energy = (float) Math.max(0.0, Math.min(1.0, Double.isFinite(e) ? e : 0.55));
        }

        JSONArray rawLyrics = data.optJSONArray("lyrics");
        if (rawLyrics != null) {
            int count = Math.min(rawLyrics.length(), 300);
            List<LyricLine> parsed = new ArrayList<>(count);
            for (int i = 0; i < count; i++) {
                JSONObject lineObj = rawLyrics.optJSONObject(i);
                if (lineObj == null) continue;
                String lineText = lineObj.optString("text", "").trim();
                if (lineText.isEmpty()) continue;
                long tMs = Math.max(0L, lineObj.optLong("t", 0L));
                JSONArray rawWords = lineObj.optJSONArray("words");
                List<LyricWord> wordList = Collections.emptyList();
                if (rawWords != null && rawWords.length() > 0) {
                    int wCount = Math.min(rawWords.length(), 48);
                    List<LyricWord> tmpWords = new ArrayList<>(wCount);
                    for (int w = 0; w < wCount; w++) {
                        JSONArray wArr = rawWords.optJSONArray(w);
                        if (wArr != null && wArr.length() >= 3) {
                            String wText = wArr.optString(2, "").trim();
                            if (!wText.isEmpty()) {
                                long ws = Math.max(0L, wArr.optLong(0, tMs));
                                long we = Math.max(ws + 40L, wArr.optLong(1, ws + 300L));
                                tmpWords.add(new LyricWord(ws, we, wText));
                            }
                        } else {
                            JSONObject wObj = rawWords.optJSONObject(w);
                            if (wObj != null) {
                                String wText = wObj.optString("text", "").trim();
                                if (!wText.isEmpty()) {
                                    long ws = Math.max(0L, wObj.optLong("startMs", tMs));
                                    long we = Math.max(ws + 40L, wObj.optLong("endMs", ws + 300L));
                                    tmpWords.add(new LyricWord(ws, we, wText));
                                }
                            }
                        }
                    }
                    if (!tmpWords.isEmpty()) {
                        wordList = Collections.unmodifiableList(tmpWords);
                    }
                }
                parsed.add(new LyricLine(tMs, lineText, wordList));
            }
            lyrics = Collections.unmodifiableList(parsed);
        }

        revision++;
        lastSnapshotElapsedMs = SystemClock.elapsedRealtime();
        ensureArtwork(context, cover, video);
    }

    static void updateClock(JSONObject data) {
        if (data == null) return;
        String msgTrackId = data.optString("trackId", "");
        if (!msgTrackId.isEmpty() && !trackId.isEmpty() && !msgTrackId.equals(trackId)) {
            return;
        }
        active = data.optBoolean("active", active);
        playing = data.optBoolean("playing", playing);
        buffering = data.optBoolean("buffering", false);
        durationMs = Math.max(0L, data.optLong("durationMs", durationMs));
        positionMs = Math.max(0L, data.optLong("positionMs", positionMs));
        syncOffsetMs = Math.max(-2000L, Math.min(2000L, data.optLong("syncOffsetMs", syncOffsetMs)));
        double r = data.optDouble("rate", 1.0);
        rate = (float) Math.max(0.5, Math.min(2.0, Double.isFinite(r) ? r : 1.0));
        wallAnchorMs = SystemClock.elapsedRealtime();
        lastSnapshotElapsedMs = wallAnchorMs;
    }

    static void setArtwork(String key, Bitmap bmp) {
        if (key == null || bmp == null || !key.equals(artworkKey)) return;
        coverBitmap = bmp;
        coverRevision++;
    }

    private static void ensureArtwork(Context context, String coverUrl, String videoId) {
        String key = (videoId == null ? "" : videoId) + "|" + (coverUrl == null ? "" : coverUrl);
        if (key.equals(artworkKey)) return;
        artworkKey = key;
        coverBitmap = null;
        coverRevision++;
        if (loadingArtwork != null) loadingArtwork.cancel(true);
        if ((coverUrl == null || coverUrl.isEmpty()) && (videoId == null || videoId.isEmpty())) {
            return;
        }
        final int targetRev = coverRevision;
        final Context appCtx = context.getApplicationContext();
        loadingArtwork = ARTWORK_EXEC.submit(() -> {
            Bitmap result = CoverArt.load(coverUrl, videoId);
            if (result == null) return;
            MAIN.post(() -> {
                if (coverRevision != targetRev || !key.equals(artworkKey)) return;
                coverBitmap = result;
                coverRevision++;
                LivingWallpaperService.refreshAll();
                if (GatekeepWidgetProvider.hasAnyWidgets(appCtx)) {
                    GatekeepWidgetProvider.syncIfInteractive(appCtx);
                }
            });
        });
    }

    static void clearSession(Context context, boolean isLogout) {
        loggedOut = isLogout;
        active = false;
        playing = false;
        buffering = false;
        favourite = false;
        trackId = "";
        title = "";
        artist = "";
        cover = "";
        video = "";
        nextTitle = "";
        nextArtist = "";
        positionMs = 0L;
        wallAnchorMs = 0L;
        durationMs = 0L;
        lyrics = Collections.emptyList();
        artworkKey = "";
        coverBitmap = null;
        if (loadingArtwork != null) loadingArtwork.cancel(true);
        lastSnapshotElapsedMs = 0L;
        revision++;
        coverRevision++;
        LivingWallpaperService.refreshAll();
        if (context != null && GatekeepWidgetProvider.hasAnyWidgets(context.getApplicationContext())) {
            GatekeepWidgetProvider.sync(context.getApplicationContext());
        }
    }

    static int parseColor(String value, int fallback) {
        if (value == null || value.isEmpty()) return fallback;
        String v = value.trim();
        try {
            if (v.startsWith("#") && v.length() == 4) {
                char r = v.charAt(1), g = v.charAt(2), b = v.charAt(3);
                v = "#" + r + r + g + g + b + b;
            } else if (v.startsWith("rgb(") && v.endsWith(")")) {
                String[] parts = v.substring(4, v.length() - 1).trim().split("[,\\s]+");
                if (parts.length >= 3) {
                    int r = Math.max(0, Math.min(255, Integer.parseInt(parts[0].trim())));
                    int g = Math.max(0, Math.min(255, Integer.parseInt(parts[1].trim())));
                    int b = Math.max(0, Math.min(255, Integer.parseInt(parts[2].trim())));
                    return Color.rgb(r, g, b);
                }
            }
            return Color.parseColor(v) | 0xff000000;
        } catch (IllegalArgumentException e) {
            return fallback;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String getDoubleTapAction(Context context) {
        String val = prefs(context).getString(KEY_DOUBLE_TAP, "play_pause");
        if ("next".equals(val) || "off".equals(val)) return val;
        return "play_pause";
    }

    static void setDoubleTapAction(Context context, String action) {
        String safe = ("next".equals(action) || "off".equals(action)) ? action : "play_pause";
        prefs(context).edit().putString(KEY_DOUBLE_TAP, safe).apply();
    }

    static boolean isProFftEnabled(Context context) {
        return prefs(context).getBoolean(KEY_PRO_FFT, false);
    }

    static void setProFftEnabled(Context context, boolean enabled) {
        prefs(context).edit().putBoolean(KEY_PRO_FFT, enabled).apply();
    }

    static boolean isLyricsVisible(Context context) {
        return prefs(context).getBoolean(KEY_LYRICS_VISIBLE, true);
    }

    static boolean toggleLyricsVisible(Context context) {
        boolean next = !isLyricsVisible(context);
        prefs(context).edit().putBoolean(KEY_LYRICS_VISIBLE, next).apply();
        return next;
    }
}
