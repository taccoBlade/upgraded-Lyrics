package space.saumya.gatekeep;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import android.provider.MediaStore;

public final class PlaybackService extends Service {
    static final String ACTION_CONTROL = "space.saumya.gatekeep.CONTROL";
    static final String CONTROL_PERMISSION = "space.saumya.gatekeep.CONTROL_PLAYBACK";
    static boolean running;
    private static PlaybackService activeInstance;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable expire = this::stopSelf;
    private final Runnable widgetLyricTick = () -> {
        if (!running) return;
        if (GatekeepWidgetProvider.hasAnyWidgets(this)) {
            GatekeepWidgetProvider.sync(this);
        }
        scheduleNextWidgetLyricTick();
    };
    private static final String CHANNEL = "gatekeep-playback";

    private final ExecutorService covers = Executors.newSingleThreadExecutor();
    private Future<?> loading;
    private Bitmap art, placeholder;
    private String artworkKey, title, artist;
    private boolean playing;
    private long duration;
    private int generation;
    private MediaSession session;
    private PendingIntent openPlayer;
    private AudioManager audio;
    private PowerManager powerManager;
    private boolean screenReceiverRegistered;
    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            String action = intent == null ? null : intent.getAction();
            if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                handler.removeCallbacks(widgetLyricTick);
            } else if (Intent.ACTION_SCREEN_ON.equals(action)
                    || PowerManager.ACTION_POWER_SAVE_MODE_CHANGED.equals(action)) {
                if (running && GatekeepWidgetProvider.hasAnyWidgets(PlaybackService.this)) {
                    GatekeepWidgetProvider.sync(PlaybackService.this);
                }
                scheduleNextWidgetLyricTick();
            }
        }
    };
    private Runnable removeModeListener;
    private final Runnable checkCall = new Runnable() {
        @Override public void run() {
            if (!playing) return;
            if (inCall(audio.getMode())) control("pause");
            else handler.postDelayed(this, 500);
        }
    };

    static boolean inCall(int mode) {
        if (Build.VERSION.SDK_INT >= 33 && (mode == AudioManager.MODE_CALL_REDIRECT
                || mode == AudioManager.MODE_COMMUNICATION_REDIRECT)) return true;
        if (Build.VERSION.SDK_INT >= 30 && mode == AudioManager.MODE_CALL_SCREENING) return true;
        return mode == AudioManager.MODE_RINGTONE || mode == AudioManager.MODE_IN_CALL
                || mode == AudioManager.MODE_IN_COMMUNICATION;
    }

    // WebView owns media focus. Observe the phone's audio mode without competing
    // for focus or requesting access to the user's phone state or call history.
    @android.annotation.TargetApi(31)
    private Runnable listenForCalls() {
        AudioManager.OnModeChangedListener listener = mode -> {
            if (playing && inCall(mode)) control("pause");
        };
        audio.addOnModeChangedListener(getMainExecutor(), listener);
        return () -> audio.removeOnModeChangedListener(listener);
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        audio = getSystemService(AudioManager.class);
        powerManager = getSystemService(PowerManager.class);
        if (Build.VERSION.SDK_INT >= 31) removeModeListener = listenForCalls();
        IntentFilter powerFilter = new IntentFilter();
        powerFilter.addAction(Intent.ACTION_SCREEN_ON);
        powerFilter.addAction(Intent.ACTION_SCREEN_OFF);
        powerFilter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenReceiver, powerFilter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(screenReceiver, powerFilter);
        screenReceiverRegistered = true;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Playback", NotificationManager.IMPORTANCE_LOW);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        openPlayer = PendingIntent.getActivity(this, 0, new Intent(this, GatekeepActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        placeholder = BitmapFactory.decodeResource(getResources(), R.drawable.gatekeep);
        session = new MediaSession(this, "Gatekeep");
        session.setSessionActivity(openPlayer);
        session.setCallback(new MediaSession.Callback() {
            @Override public void onSeekTo(long position) {
                if (duration <= 0) return;
                sendBroadcast(new Intent(ACTION_CONTROL).setPackage(getPackageName())
                        .putExtra("control", "seek").putExtra("position", Math.max(0L, Math.min(duration, position))),
                        CONTROL_PERMISSION);
            }
            @Override public void onPause() { control("pause"); }
            @Override public void onPlay() { control("play"); }
            @Override public void onSkipToNext() { control("next"); }
            @Override public void onSkipToPrevious() { control("previous"); }
            @Override public void onStop() { control("pause"); }
            @Override public void onPlayFromSearch(String query, Bundle extras) {
                dispatchControl(PlaybackService.this, "play_search", buildVoiceSearchQuery(query, extras));
            }
            @Override public void onPrepareFromSearch(String query, Bundle extras) {
                dispatchControl(PlaybackService.this, "play_search", buildVoiceSearchQuery(query, extras));
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent.hasExtra("control")) {
            control(intent.getStringExtra("control"));
            if (!running) stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        playing = intent.getBooleanExtra("playing", true);
        handler.removeCallbacks(checkCall);
        if (playing && inCall(audio.getMode())) {
            playing = false;
            control("pause");
        } else if (playing && removeModeListener == null) {
            handler.postDelayed(checkCall, 500);
        }
        handler.removeCallbacks(expire);
        if (!playing) handler.postDelayed(expire, 300_000);
        title = intent.getStringExtra("title");
        artist = intent.getStringExtra("artist");
        String cover = intent.getStringExtra("cover");
        String video = intent.getStringExtra("video");
        String key = video + "|" + cover;
        if (!key.equals(artworkKey)) {
            artworkKey = key;
            art = null;
            int request = ++generation;
            if (loading != null) loading.cancel(true);
            loading = covers.submit(() -> {
                Bitmap result = CoverArt.load(cover, video);
                handler.post(() -> {
                    if (generation != request || result == null) return;
                    art = result;
                    LivingState.setArtwork(key, result);
                    publish();
                    if (GatekeepWidgetProvider.hasAnyWidgets(PlaybackService.this)) {
                        GatekeepWidgetProvider.syncIfInteractive(PlaybackService.this);
                    }
                });
            });
        }
        duration = Math.max(0L, intent.getLongExtra("duration", 0));
        long position = Math.max(0L, intent.getLongExtra("position", 0));
        long seqTimeMs = intent.getLongExtra("seqTimeMs", 0L);
        LivingState.updateFromPlayback(
                this,
                intent.getBooleanExtra("active", true),
                playing,
                position,
                duration,
                title,
                artist,
                cover,
                video,
                seqTimeMs);
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP
                        | PlaybackState.ACTION_PLAY_FROM_SEARCH | PlaybackState.ACTION_PREPARE_FROM_SEARCH
                        | (duration > 0 ? PlaybackState.ACTION_SEEK_TO : 0L))
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        duration > 0 ? Math.min(position, duration) : position, playing ? 1f : 0f)
                .build());
        session.setActive(true);

        publish();
        if (GatekeepWidgetProvider.hasAnyWidgets(this)) {
            GatekeepWidgetProvider.syncIfInteractive(this);
        }
        scheduleNextWidgetLyricTick();
        return START_NOT_STICKY;
    }

    private void publish() {
        Bitmap image = art != null ? art : placeholder;
        session.setMetadata(new MediaMetadata.Builder()
                .putLong(MediaMetadata.METADATA_KEY_DURATION, duration)
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, image)
                .putBitmap(MediaMetadata.METADATA_KEY_ART, image)
                .build());
        Notification notification = new Notification.Builder(this, CHANNEL)
                .setLargeIcon(image)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(openPlayer)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(action(android.R.drawable.ic_media_previous, "Previous", "previous", 1))
                .addAction(playing ? action(android.R.drawable.ic_media_pause, "Pause", "pause", 2)
                        : action(android.R.drawable.ic_media_play, "Play", "play", 3))
                .addAction(action(android.R.drawable.ic_media_next, "Next", "next", 4))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
                .build();
        startForeground(1, notification);
    }

    private Notification.Action action(int icon, String label, String command, int id) {
        Intent intent = new Intent(this, PlaybackService.class).putExtra("control", command);
        return new Notification.Action.Builder(icon, label,
                PendingIntent.getService(this, id, intent, PendingIntent.FLAG_IMMUTABLE)).build();
    }

    static void rescheduleWidgetLyrics() {
        PlaybackService instance = activeInstance;
        if (instance != null) {
            instance.handler.post(instance::scheduleNextWidgetLyricTick);
        }
    }

    private void scheduleNextWidgetLyricTick() {
        handler.removeCallbacks(widgetLyricTick);
        if (!running || !LivingState.playing || LivingState.buffering || powerManager == null
                || !powerManager.isInteractive() || powerManager.isPowerSaveMode()
                || !GatekeepWidgetProvider.hasAnyWidgets(this) || !LivingState.hasLyrics()) {
            return;
        }
        long delay = LivingState.nextLyricTransitionDelayMs(LivingState.currentLyricPositionMs());
        if (delay > 0L) {
            handler.postDelayed(widgetLyricTick, delay);
        }
    }

    static String buildVoiceSearchQuery(String query, Bundle extras) {
        String base = query == null ? "" : query.trim();
        if (extras != null) {
            String title = extras.getString(MediaStore.EXTRA_MEDIA_TITLE, "").trim();
            String artist = extras.getString(MediaStore.EXTRA_MEDIA_ARTIST, "").trim();
            if (!title.isEmpty() && !artist.isEmpty()) {
                if (base.isEmpty() || !base.toLowerCase(java.util.Locale.ROOT).contains(artist.toLowerCase(java.util.Locale.ROOT))) {
                    base = title + " " + artist;
                }
            } else if (base.isEmpty()) {
                if (!title.isEmpty()) base = title;
                else if (!artist.isEmpty()) base = artist;
            }
        }
        return base.replaceAll("[\\p{Cntrl}]+", " ").trim();
    }

    static void dispatchControl(Context context, String command, String query) {
        Intent intent = new Intent(ACTION_CONTROL).setPackage(context.getPackageName())
                .putExtra("control", command);
        if (query != null) intent.putExtra("query", query);
        context.sendBroadcast(intent, CONTROL_PERMISSION);
    }

    private void control(String command) {
        if (!"pause".equals(command) && !"favorite".equals(command) && !"play_search".equals(command) && inCall(audio.getMode())) return;
        dispatchControl(this, command, null);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        activeInstance = null;
        running = false;
        playing = false;
        handler.removeCallbacks(widgetLyricTick);
        if (screenReceiverRegistered) unregisterReceiver(screenReceiver);
        handler.removeCallbacks(checkCall);
        if (removeModeListener != null) removeModeListener.run();
        generation++;
        covers.shutdownNow();
        handler.removeCallbacks(expire);
        session.release();
        LivingState.clearSession(this, false);
        super.onDestroy();
    }
}
