package space.saumya.gatekeep;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Bundle;
import android.os.PowerManager;
import android.widget.RemoteViews;

/**
 * Pure-Java RemoteViews Home Screen Widget supporting 4x1 Compact Pill and 4x2 Lyric Stage Card.
 * Transport actions route directly to PlaybackService via PendingIntent.getService when running.
 */
public class GatekeepWidgetProvider extends AppWidgetProvider {
    private static final int REQ_OPEN = 200;
    private static final int REQ_PLAY_PAUSE = 201;
    private static final int REQ_NEXT = 202;
    private static final int REQ_PREV = 203;
    private static final int REQ_FAV = 204;

    private static int cachedCoverRev = -1;
    private static boolean cachedCoverActive;
    private static Bitmap cachedRoundedCover;

    private static int cachedStageBase = 0;
    private static int cachedStageAccent = 0;
    private static boolean cachedStageActive = false;
    private static Bitmap cachedStageBg;

    private static int cachedCompactBase = 0;
    private static boolean cachedCompactActive = false;
    private static Bitmap cachedCompactBg;

    boolean defaultStageLayout() {
        return false;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetManager == null || appWidgetIds == null) return;
        for (int id : appWidgetIds) {
            updateOne(context, appWidgetManager, id, defaultStageLayout());
        }
        PlaybackService.rescheduleWidgetLyrics();
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        if (appWidgetManager != null) {
            updateOne(context, appWidgetManager, appWidgetId, defaultStageLayout());
        }
        PlaybackService.rescheduleWidgetLyrics();
    }

    static boolean hasAnyWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return false;
        int[] compact = manager.getAppWidgetIds(new ComponentName(context, GatekeepWidgetProvider.class));
        if (compact != null && compact.length > 0) return true;
        int[] stage = manager.getAppWidgetIds(new ComponentName(context, GatekeepStageWidgetProvider.class));
        return stage != null && stage.length > 0;
    }

    static void syncIfInteractive(Context context) {
        if (context == null) return;
        PowerManager pm = context.getSystemService(PowerManager.class);
        if (pm != null && !pm.isInteractive()) return;
        sync(context);
    }

    static void sync(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        int[] compactIds = manager.getAppWidgetIds(new ComponentName(context, GatekeepWidgetProvider.class));
        if (compactIds != null) {
            for (int id : compactIds) {
                updateOne(context, manager, id, false);
            }
        }
        int[] stageIds = manager.getAppWidgetIds(new ComponentName(context, GatekeepStageWidgetProvider.class));
        if (stageIds != null) {
            for (int id : stageIds) {
                updateOne(context, manager, id, true);
            }
        }
    }

    private static void updateOne(Context context, AppWidgetManager manager, int widgetId, boolean defaultStage) {
        Bundle opts = manager.getAppWidgetOptions(widgetId);
        int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;
        boolean useStage = defaultStage ? (minH == 0 || minH >= 90) : (minH >= 105);

        RemoteViews views = new RemoteViews(
                context.getPackageName(),
                useStage ? R.layout.widget_stage : R.layout.widget_compact);

        boolean sessionActive = LivingState.isSessionAllowed();
        boolean playing = sessionActive && LivingState.playing;

        PendingIntent openPlayer = PendingIntent.getActivity(
                context,
                REQ_OPEN,
                new Intent(context, GatekeepActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        views.setOnClickPendingIntent(R.id.widget_root, openPlayer);

        PendingIntent playPauseIntent = PlaybackService.running
                ? serviceControl(context, REQ_PLAY_PAUSE, playing ? "pause" : "play")
                : openPlayer;
        PendingIntent nextIntent = PlaybackService.running
                ? serviceControl(context, REQ_NEXT, "next")
                : openPlayer;

        views.setOnClickPendingIntent(R.id.widget_btn_play, playPauseIntent);
        views.setOnClickPendingIntent(R.id.widget_btn_next, nextIntent);
        views.setImageViewResource(R.id.widget_btn_play,
                playing ? R.drawable.ic_widget_pause : R.drawable.ic_widget_play);

        Bitmap roundedCover = getRoundedCover(sessionActive);
        if (roundedCover != null) {
            views.setImageViewBitmap(R.id.widget_cover, roundedCover);
        } else {
            views.setImageViewResource(R.id.widget_cover, R.drawable.gatekeep);
        }

        if (sessionActive) {
            String compactHeader = LivingState.artist.isEmpty()
                    ? LivingState.title
                    : (LivingState.title + " · " + LivingState.artist);
            views.setTextViewText(R.id.widget_title, useStage ? LivingState.title : compactHeader);
            String lyricText = useStage && !LivingState.hasLyrics()
                    ? "Listening on Gatekeep"
                    : LivingState.activeOrPlaceholderLyric();
            views.setTextViewText(R.id.widget_lyric, lyricText);
        } else {
            views.setTextViewText(R.id.widget_title, "Gatekeep");
            views.setTextViewText(R.id.widget_lyric, useStage ? "Nothing playing" : "Tap to open player");
        }

        if (useStage) {
            PendingIntent prevIntent = PlaybackService.running
                    ? serviceControl(context, REQ_PREV, "previous")
                    : openPlayer;
            PendingIntent favIntent = PlaybackService.running
                    ? serviceControl(context, REQ_FAV, "favorite")
                    : openPlayer;

            views.setOnClickPendingIntent(R.id.widget_btn_prev, prevIntent);
            views.setOnClickPendingIntent(R.id.widget_btn_fav, favIntent);
            views.setImageViewResource(
                    R.id.widget_btn_fav,
                    sessionActive && LivingState.favourite
                            ? R.drawable.ic_widget_heart_filled
                            : R.drawable.ic_widget_heart_outline);

            if (sessionActive) {
                views.setTextViewText(R.id.widget_artist,
                        LivingState.artist.isEmpty() ? "Gatekeep" : LivingState.artist);
                views.setTextViewText(R.id.widget_meta,
                        Math.round(LivingState.bpm) + " BPM · " + (playing ? "LIVE" : "PAUSED"));
            } else {
                views.setTextViewText(R.id.widget_artist, "Tap to open player");
                views.setTextViewText(R.id.widget_meta, "GATEKEEP");
            }

            Bitmap stageBg = getStageBackground(sessionActive);
            if (stageBg != null) {
                views.setImageViewBitmap(R.id.widget_bg, stageBg);
            } else {
                views.setImageViewResource(R.id.widget_bg, R.drawable.widget_stage_bg_fallback);
            }
        } else {
            Bitmap compactBg = getCompactBackground(sessionActive);
            if (compactBg != null) {
                views.setImageViewBitmap(R.id.widget_bg, compactBg);
            } else {
                views.setImageViewResource(R.id.widget_bg, R.drawable.widget_compact_bg);
            }
        }

        manager.updateAppWidget(widgetId, views);
    }

    private static PendingIntent serviceControl(Context context, int requestCode, String command) {
        Intent intent = new Intent(context, PlaybackService.class).putExtra("control", command);
        return PendingIntent.getService(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static Bitmap getRoundedCover(boolean sessionActive) {
        Bitmap src = sessionActive ? LivingState.coverBitmap : null;
        if (src == null || src.isRecycled() || src.getWidth() <= 0 || src.getHeight() <= 0) return null;
        if (cachedRoundedCover != null && cachedCoverRev == LivingState.coverRevision && cachedCoverActive == sessionActive) {
            return cachedRoundedCover;
        }
        int size = 160;
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        BitmapShader shader = new BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        float scale = size / (float) Math.min(src.getWidth(), src.getHeight());
        Matrix m = new Matrix();
        m.setScale(scale, scale);
        m.postTranslate((size - src.getWidth() * scale) * 0.5f, (size - src.getHeight() * scale) * 0.5f);
        shader.setLocalMatrix(m);
        p.setShader(shader);
        RectF rect = new RectF(0, 0, size, size);
        canvas.drawRoundRect(rect, 24f, 24f, p);
        cachedCoverRev = LivingState.coverRevision;
        cachedCoverActive = sessionActive;
        cachedRoundedCover = out;
        return out;
    }

    private static Bitmap getStageBackground(boolean sessionActive) {
        int base = sessionActive ? LivingState.palette[2] : 0xff1c2035;
        int accent = sessionActive ? LivingState.palette[3] : 0xff50578c;
        if (cachedStageBg != null && cachedStageBase == base && cachedStageAccent == accent && cachedStageActive == sessionActive) {
            return cachedStageBg;
        }
        int w = 320, h = 186;
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        RectF rect = new RectF(1.5f, 1.5f, w - 1.5f, h - 1.5f);

        int topColor = blendDark(base, 0.56f);
        p.setShader(new LinearGradient(0, 0, 0, h, topColor, 0xff090a10, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(rect, 32f, 32f, p);
        p.setShader(null);

        p.setShader(new RadialGradient(w * 0.2f, h * 0.12f, w * 0.65f,
                withAlpha(accent, sessionActive ? 68 : 34), 0x00090a10, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(rect, 32f, 32f, p);
        p.setShader(null);

        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(2f);
        p.setColor(0x2effffff);
        canvas.drawRoundRect(rect, 32f, 32f, p);

        cachedStageBase = base;
        cachedStageAccent = accent;
        cachedStageActive = sessionActive;
        cachedStageBg = out;
        return out;
    }

    private static Bitmap getCompactBackground(boolean sessionActive) {
        int base = sessionActive ? LivingState.palette[2] : 0xff161926;
        if (cachedCompactBg != null && cachedCompactBase == base && cachedCompactActive == sessionActive) {
            return cachedCompactBg;
        }
        int w = 320, h = 96;
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        RectF rect = new RectF(1.5f, 1.5f, w - 1.5f, h - 1.5f);

        int leftColor = blendDark(base, 0.42f);
        p.setShader(new LinearGradient(0, 0, w, h, leftColor, 0xff090a10, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(rect, 28f, 28f, p);
        p.setShader(null);

        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(2f);
        p.setColor(0x29ffffff);
        canvas.drawRoundRect(rect, 28f, 28f, p);

        cachedCompactBase = base;
        cachedCompactActive = sessionActive;
        cachedCompactBg = out;
        return out;
    }

    private static int blendDark(int color, float factor) {
        int r = Math.min(255, Math.round(Color.red(color) * factor));
        int g = Math.min(255, Math.round(Color.green(color) * factor));
        int b = Math.min(255, Math.round(Color.blue(color) * factor));
        return Color.argb(244, Math.max(10, r), Math.max(11, g), Math.max(18, b));
    }

    private static int withAlpha(int color, int alpha) {
        return (color & 0x00ffffff) | (Math.max(0, Math.min(255, alpha)) << 24);
    }
}
