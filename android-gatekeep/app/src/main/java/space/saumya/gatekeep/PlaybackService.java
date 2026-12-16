package space.saumya.gatekeep;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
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
import android.os.IBinder;

public final class PlaybackService extends Service {
    static final String ACTION_CONTROL = "space.saumya.gatekeep.CONTROL";
    static final String CONTROL_PERMISSION = "space.saumya.gatekeep.CONTROL_PLAYBACK";
    static boolean running;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable expire = this::stopSelf;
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

    @Override
    public void onCreate() {
        super.onCreate();
        audio = getSystemService(AudioManager.class);
        if (Build.VERSION.SDK_INT >= 31) removeModeListener = listenForCalls();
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
                    publish();
                });
            });
        }
        duration = Math.max(0L, intent.getLongExtra("duration", 0));
        long position = Math.max(0L, intent.getLongExtra("position", 0));
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP
                        | (duration > 0 ? PlaybackState.ACTION_SEEK_TO : 0L))
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        duration > 0 ? Math.min(position, duration) : position, playing ? 1f : 0f)
                .build());
        session.setActive(true);

        publish();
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

    private void control(String command) {
        if (!"pause".equals(command) && inCall(audio.getMode())) return;
        sendBroadcast(new Intent(ACTION_CONTROL).setPackage(getPackageName())
                .putExtra("control", command), CONTROL_PERMISSION);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        running = false;
        playing = false;
        handler.removeCallbacks(checkCall);
        if (removeModeListener != null) removeModeListener.run();
        generation++;
        covers.shutdownNow();
        handler.removeCallbacks(expire);
        session.release();
        super.onDestroy();
    }
}
