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
    static final String ACTION_PAUSE_WEB = "space.saumya.gatekeep.PAUSE_WEB";
    static final String CONTROL_PERMISSION = "space.saumya.gatekeep.CONTROL_PLAYBACK";
    private static final String ACTION_PAUSE = "space.saumya.gatekeep.PAUSE";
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
            @Override public void onPause() { pause(); }
            @Override public void onStop() { pause(); }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_PAUSE.equals(intent.getAction())) {
            pause();
            return START_NOT_STICKY;
        }
        String title = intent.getStringExtra("title");
        String artist = intent.getStringExtra("artist");
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_STOP)
                .setState(PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1)
                .build());
        session.setActive(true);

        PendingIntent pause = PendingIntent.getService(this, 1,
                new Intent(this, PlaybackService.class).setAction(ACTION_PAUSE), PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(title)
                .setContentText(artist)
                .setContentIntent(openPlayer)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause, "Pause", pause).build())
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0))
                .build();
        startForeground(1, notification);
        return START_NOT_STICKY;
    }

    private void pause() {
        sendBroadcast(new Intent(ACTION_PAUSE_WEB).setPackage(getPackageName()), CONTROL_PERMISSION);
        stopSelf();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        session.release();
        super.onDestroy();
    }
}
