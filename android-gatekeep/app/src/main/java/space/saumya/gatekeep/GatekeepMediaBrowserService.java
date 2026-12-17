package space.saumya.gatekeep;

import android.app.SearchManager;
import android.content.Intent;
import android.media.MediaDescription;
import android.media.browse.MediaBrowser;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.provider.MediaStore;
import android.service.media.MediaBrowserService;

import java.util.Collections;
import java.util.List;

/**
 * Exposes a lightweight system MediaBrowserService so Google Assistant, Android Auto,
 * and system media controllers can discover Gatekeep and route voice search queries.
 */
public final class GatekeepMediaBrowserService extends MediaBrowserService {
    private static final String ROOT_ID = "gatekeep_root";
    private MediaSession session;

    @Override
    public void onCreate() {
        super.onCreate();
        session = new MediaSession(this, "GatekeepBrowser");
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                        | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
                        | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_PLAY_FROM_SEARCH
                        | PlaybackState.ACTION_PREPARE_FROM_SEARCH)
                .setState(PlaybackState.STATE_NONE, 0L, 1f)
                .build());
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                forwardSearch("");
            }

            @Override
            public void onPlayFromSearch(String query, Bundle extras) {
                forwardSearch(PlaybackService.buildVoiceSearchQuery(query, extras));
            }

            @Override
            public void onPrepareFromSearch(String query, Bundle extras) {
                forwardSearch(PlaybackService.buildVoiceSearchQuery(query, extras));
            }

            @Override
            public void onPlayFromMediaId(String mediaId, Bundle extras) {
                forwardSearch("");
            }
        });
        setSessionToken(session.getSessionToken());
    }

    private void forwardSearch(String query) {
        if (PlaybackService.running) {
            if (query.isEmpty()) {
                PlaybackService.dispatchControl(this, "play", null);
            } else {
                PlaybackService.dispatchControl(this, "play_search", query);
            }
            return;
        }
        Intent launch = new Intent(this, GatekeepActivity.class)
                .setAction(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(SearchManager.QUERY, query);
        startActivity(launch);
    }

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        return new BrowserRoot(ROOT_ID, null);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        if (!ROOT_ID.equals(parentId)) {
            result.sendResult(Collections.emptyList());
            return;
        }
        String label = LivingState.title != null && !LivingState.title.isEmpty()
                ? LivingState.title
                : "Resume Gatekeep";
        MediaDescription description = new MediaDescription.Builder()
                .setMediaId("gatekeep_resume")
                .setTitle(label)
                .setSubtitle(LivingState.artist != null ? LivingState.artist : "Gatekeep")
                .build();
        result.sendResult(Collections.singletonList(
                new MediaBrowser.MediaItem(description, MediaBrowser.MediaItem.FLAG_PLAYABLE)
        ));
    }

    @Override
    public void onDestroy() {
        if (session != null) session.release();
        super.onDestroy();
    }
}
