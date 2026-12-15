package space.saumya.gatekeep;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.IBinder;

public final class PlaybackService extends Service {
    static final String ACTION_CONTROL = "space.saumya.gatekeep.CONTROL";
    static final String CONTROL_PERMISSION = "space.saumya.gatekeep.CONTROL_PLAYBACK";
    static boolean running;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable expire = this::stopSelf;
    private static final String CHANNEL = "gatekeep-playback";

    private MediaSession session;
    private PendingIntent openPlayer;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Playback", NotificationManager.IMPORTANCE_LOW);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        openPlayer = PendingIntent.getActivity(this, 0, new Intent(this, GatekeepActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession(this, "Gatekeep");
        session.setSessionActivity(openPlayer);
        session.setCallback(new MediaSession.Callback() {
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
        boolean playing = intent.getBooleanExtra("playing", true);
        handler.removeCallbacks(expire);
        if (!playing) handler.postDelayed(expire, 300_000);
        String title = intent.getStringExtra("title");
        String artist = intent.getStringExtra("artist");
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f)
                .build());
        session.setActive(true);

        Notification notification = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(openPlayer)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(action(android.R.drawable.ic_media_previous, "Previous", "previous", 1))
                .addAction(playing ? action(android.R.drawable.ic_media_pause, "Pause", "pause", 2)
                        : action(android.R.drawable.ic_media_play, "Play", "play", 3))
                .addAction(action(android.R.drawable.ic_media_next, "Next", "next", 4))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
                .build();
        startForeground(1, notification);
        return START_NOT_STICKY;
    }

    private Notification.Action action(int icon, String label, String command, int id) {
        Intent intent = new Intent(this, PlaybackService.class).putExtra("control", command);
        return new Notification.Action.Builder(icon, label,
                PendingIntent.getService(this, id, intent, PendingIntent.FLAG_IMMUTABLE)).build();
    }

    private void control(String command) {
        sendBroadcast(new Intent(ACTION_CONTROL).setPackage(getPackageName())
                .putExtra("control", command), CONTROL_PERMISSION);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        running = false;
        handler.removeCallbacks(expire);
        session.release();
        super.onDestroy();
    }
}
