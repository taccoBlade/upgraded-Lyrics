package space.saumya.somera;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser;
import android.media.session.MediaController;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.*;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public final class Notebook extends Activity {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final List<Button> transport = new ArrayList<>();
    private Shelf shelf;
    private MediaBrowser browser;
    private MediaController controller;
    private LinearLayout page, rows, tabs;
    private TextView heading, artist, time, notice;
    private ImageView cover;
    private SeekBar seek;
    private Button play, favorite, repeat;
    private String group = "library", query = "";
    private boolean visible, unlocked, dragging, pairing, importing, checking;
    private int generation;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setStatusBarColor(RoadSketch.INK);
        getWindow().setNavigationBarColor(RoadSketch.INK);
        shelf = new Shelf(this);
        gate("Verify your Gatekeep account to open this notebook.");
        receive(getIntent());
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        receive(intent);
    }
    private void receive(Intent intent) {
        if (android.provider.MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH.equals(intent.getAction())) {
            String requested = intent.getStringExtra(android.app.SearchManager.QUERY);
            if (requested != null) {
                query = requested.trim().toLowerCase(Locale.ROOT);
                group = "library";
                if (unlocked && OwnerAccess.ready()) { screen(); library(); }
            }
            intent.setAction(null);
            return;
        }
        Uri uri = intent.getData();
        if (uri == null) return;
        intent.setData(null);
        pairing = true;
        OwnerAccess.accept(this, uri, ok -> {
            pairing = false;
            if (isDestroyed()) return;
            if (ok) open();
            else gate("Pairing could not finish. Start a new pairing from this phone.");
        });
    }
    @Override protected void onResume() {
        super.onResume();
        visible = true;
        main.post(tick);
    }
    @Override protected void onPause() {
        visible = false;
        main.removeCallbacks(tick);
        super.onPause();
    }
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!visible) return;
            if (!pairing && !checking && !OwnerAccess.ready() && (unlocked || OwnerAccess.enrolled(Notebook.this))) {
                checking = true;
                if (unlocked) gate("Verifying the owner session…");
                OwnerAccess.check(Notebook.this, ok -> {
                    checking = false;
                    if (isDestroyed()) return;
                    if (ok) open();
                    else if (notice != null) notice.setText("Pair again, or check your connection to Gatekeep.");
                });
            } else if (!unlocked && !pairing && OwnerAccess.ready()) open();
            else if (unlocked) updateTime();
            main.postDelayed(this, unlocked ? 500 : 5000);
        }
    };
    private void open() {
        if (!OwnerAccess.ready() || isDestroyed()) return;
        if (!unlocked) {
            unlocked = true;
            screen();
            library();
        }
        if (browser != null) return;
        browser = new MediaBrowser(this, new ComponentName(this, CarLibrary.class), new MediaBrowser.ConnectionCallback() {
            @Override public void onConnected() {
                if (!unlocked || browser == null || !browser.isConnected() || !OwnerAccess.ready()) return;
                controller = new MediaController(Notebook.this, browser.getSessionToken());
                controller.registerCallback(events, main);
                metadata(controller.getMetadata());
                state(controller.getPlaybackState());
            }
            @Override public void onConnectionSuspended() { disconnected(); }
            @Override public void onConnectionFailed() { disconnected(); }
            private void disconnected() {
                disconnect();
                if (unlocked) {
                    notice.setText("Playback service disconnected. Tap Reconnect to try again.");
                    state(null);
                }
            }
        }, null);
        browser.connect();
    }
    private void disconnect() {
        if (controller != null) controller.unregisterCallback(events);
        controller = null;
        if (browser != null) browser.disconnect();
        browser = null;
    }
    private final MediaController.Callback events = new MediaController.Callback() {
        @Override public void onMetadataChanged(MediaMetadata m) { if (unlocked && OwnerAccess.ready()) metadata(m); }
        @Override public void onPlaybackStateChanged(PlaybackState s) { if (unlocked && OwnerAccess.ready()) state(s); }
    };
    private void gate(String message) {
        if (unlocked) { generation++; importing = false; }
        unlocked = false;
        disconnect();
        base();
        label(page, "Somera", 40, true);
        sketch();
        notice = label(page, message, 17, false);
        button(page, "Pair this phone", () -> {
            try {
                Uri url = OwnerAccess.begin(this);
                new AlertDialog.Builder(this).setTitle("Match this code in Gatekeep")
                    .setMessage(url.getFragment().substring(0, 6)).setNegativeButton("Cancel", null)
                    .setPositiveButton("Open Gatekeep", (d, w) -> {
                        try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                        catch (RuntimeException failure) { notice.setText("Install a browser to finish pairing."); }
                    }).show();
            } catch (Exception failure) { notice.setText("The device could not start pairing."); }
        });
        if (OwnerAccess.enrolled(this)) button(page, "Forget this phone", this::confirmForget);
    }
    private void confirmForget() {
        new AlertDialog.Builder(this).setTitle("Unpair this phone?")
            .setMessage("This clears Somera’s library, saved moments and file access on this device.")
            .setNegativeButton("Cancel", null).setPositiveButton("Unpair", (dialog, which) -> {
                generation++;
                disconnect();
                OwnerAccess.forget(this);
                shelf.clear();
                gate("This notebook is closed.");
            }).show();
    }
    private void base() {
        transport.clear();
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(RoadSketch.PAPER);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        page.setPadding(pad, pad, pad, pad);
        scroll.addView(page);
        setContentView(scroll);
    }
    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private TextView label(LinearLayout to, String text, int sp, boolean title) {
        TextView v = new TextView(this);
        v.setText(text);
        v.setTextSize(sp);
        v.setTextColor(RoadSketch.INK);
        v.setTypeface(Typeface.create(title ? "serif" : "sans-serif", title ? Typeface.ITALIC : Typeface.NORMAL));
        v.setPadding(0, dp(4), 0, dp(3));
        to.addView(v);
        return v;
    }
    private Button button(LinearLayout to, String text, Runnable click) {
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextColor(RoadSketch.INK);
        b.setMinHeight(dp(48));
        b.setMinimumWidth(0);
        b.setTextSize(14);
        b.setPadding(dp(12), 0, dp(12), 0);
        GradientDrawable fill = new GradientDrawable();
        fill.setColor(0xffeee2c6);
        fill.setStroke(dp(1), RoadSketch.FAINT);
        fill.setCornerRadius(dp(4));
        b.setBackground(new android.graphics.drawable.RippleDrawable(ColorStateList.valueOf(0x44728374), fill, null));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            to.getOrientation() == LinearLayout.HORIZONTAL ? -2 : -1, -2);
        lp.setMargins(0, dp(3), dp(5), dp(3));
        to.addView(b, lp);
        b.setOnClickListener(v -> click.run());
        return b;
    }
    private void sketch() { page.addView(new RoadSketch(this), new LinearLayout.LayoutParams(-1, dp(138))); }
    private LinearLayout strip() {
        HorizontalScrollView scroller = new HorizontalScrollView(this);
        scroller.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        scroller.addView(row);
        page.addView(scroller);
        return row;
    }
    private void screen() {
        base();
        label(page, "Somera", 40, true);
        sketch();
        LinearLayout now = new LinearLayout(this);
        now.setGravity(Gravity.CENTER_VERTICAL);
        page.addView(now);
        cover = new ImageView(this);
        cover.setContentDescription("Album cover");
        cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        now.addView(cover, dp(62), dp(62));
        LinearLayout titles = new LinearLayout(this);
        titles.setPadding(dp(9), 0, 0, 0);
        titles.setOrientation(LinearLayout.VERTICAL);
        now.addView(titles, new LinearLayout.LayoutParams(0, -2, 1));
        heading = label(titles, "Choose a track", 24, true);
        artist = label(titles, "", 14, false);
        seek = new SeekBar(this);
        seek.setContentDescription("Track position");
        seek.setProgressTintList(ColorStateList.valueOf(RoadSketch.RUST));
        seek.setThumbTintList(ColorStateList.valueOf(RoadSketch.RUST));
        page.addView(seek);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onStartTrackingTouch(SeekBar bar) { dragging = true; }
            @Override public void onProgressChanged(SeekBar bar, int value, boolean user) {
                if (user) time.setText(Shelf.clock(value) + " / " + Shelf.clock(bar.getMax()));
            }
            @Override public void onStopTrackingTouch(SeekBar bar) {
                dragging = false;
                if (available()) controller.getTransportControls().seekTo(bar.getProgress());
            }
        });
        time = label(page, "0:00", 12, false);
        LinearLayout nav = strip();
        transport.add(button(nav, "Previous", () -> { if (available()) controller.getTransportControls().skipToPrevious(); }));
        play = button(nav, "Play", () -> {
            if (!available()) return;
            PlaybackState s = controller.getPlaybackState();
            if (playing(s)) controller.getTransportControls().pause(); else controller.getTransportControls().play();
        });
        transport.add(play);
        transport.add(button(nav, "Next", () -> { if (available()) controller.getTransportControls().skipToNext(); }));
        LinearLayout actions = strip();
        favorite = button(actions, "Favorite", () -> custom(CarLibrary.STAR));
        transport.add(favorite);
        transport.add(button(actions, "Save moment", () -> custom(CarLibrary.MARK)));
        repeat = button(actions, "Repeat off", () -> custom(CarLibrary.REPEAT));
        transport.add(repeat);
        label(page, "Library", 25, true);
        tabs = strip();
        rows = new LinearLayout(this);
        rows.setOrientation(LinearLayout.VERTICAL);
        for (int i = 0; i < Shelf.SHELVES.length; i++) {
            String key = Shelf.SHELVES[i];
            button(tabs, Shelf.LABELS[i], () -> { group = key; library(); });
        }
        EditText search = new EditText(this);
        search.setSingleLine();
        search.setTextColor(RoadSketch.INK);
        search.setHint("Find title, artist or album");
        search.setText(query);
        search.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            public void onTextChanged(CharSequence s, int start, int before, int count) { query = s.toString().toLowerCase(Locale.ROOT); library(); }
            public void afterTextChanged(Editable value) {}
        });
        page.setFocusableInTouchMode(true);
        page.addView(search);
        notice = label(page, "", 14, false);
        LinearLayout imports = strip();
        button(imports, "Add audio files", this::chooseFiles);
        button(imports, "Refresh Vault", this::syncVault);
        page.addView(rows);
        button(page, "Reconnect playback", this::open);
        button(page, "Unpair this phone", this::confirmForget);
        metadata(null);
        state(null);
    }
    private boolean available() { return unlocked && OwnerAccess.ready() && controller != null; }
    private boolean playing(PlaybackState s) {
        return s != null && (s.getState() == PlaybackState.STATE_PLAYING || s.getState() == PlaybackState.STATE_BUFFERING);
    }
    private void metadata(MediaMetadata m) {
        heading.setText(m == null ? "Choose a track" : m.getString(MediaMetadata.METADATA_KEY_TITLE));
        artist.setText(m == null ? "" : m.getString(MediaMetadata.METADATA_KEY_ARTIST));
        Bitmap image = m == null ? null : m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
        cover.setImageBitmap(image);
        cover.setVisibility(image == null ? android.view.View.GONE : android.view.View.VISIBLE);
        seek.setMax(m == null ? 1 : (int)Math.min(Integer.MAX_VALUE, Math.max(1, m.getLong(MediaMetadata.METADATA_KEY_DURATION))));
        updateTime();
    }
    private void state(PlaybackState s) {
        boolean active = available() && controller.getMetadata() != null;
        for (Button b : transport) b.setEnabled(active || (b == play && available()));
        seek.setEnabled(active);
        play.setText(playing(s) ? "Pause" : "Play");
        repeat.setText("Repeat " + shelf.db.getString("repeat", "off"));
        String id = active ? controller.getMetadata().getString(MediaMetadata.METADATA_KEY_MEDIA_ID) : "";
        favorite.setText(shelf.favorite(id) ? "Unfavorite" : "Favorite");
        if (s != null && s.getErrorMessage() != null) notice.setText(s.getErrorMessage());
        if (!"library".equals(group)) library();
        updateTime();
    }
    private void updateTime() {
        if (!available() || dragging) return;
        PlaybackState s = controller.getPlaybackState();
        if (s == null) return;
        long at = Math.max(0, s.getPosition());
        if (s.getState() == PlaybackState.STATE_PLAYING) at += (long)((SystemClock.elapsedRealtime() - s.getLastPositionUpdateTime()) * s.getPlaybackSpeed());
        at = Math.min(at, seek.getMax());
        seek.setProgress((int)at);
        time.setText(Shelf.clock(at) + " / " + Shelf.clock(seek.getMax()));
    }
    private void custom(String action) {
        if (available()) {
            controller.getTransportControls().sendCustomAction(action, null);
            if (CarLibrary.MARK.equals(action)) notice.setText("Saved this moment.");
        }
    }
    private void library() {
        if (!unlocked || !OwnerAccess.ready() || rows == null) return;
        rows.removeAllViews();
        for (int i = 0; i < Shelf.SHELVES.length; i++) {
            boolean selected = group.equals(Shelf.SHELVES[i]);
            Button tab = (Button)tabs.getChildAt(i);
            tab.setSelected(selected);
            tab.setTextColor(selected ? RoadSketch.RUST : RoadSketch.INK);
        }
        if ("moments".equals(group)) {
            JSONArray marks = shelf.rows("marks");
            for (int i = 0; i < marks.length(); i++) {
                JSONObject mark = marks.optJSONObject(i);
                JSONObject t = shelf.track(mark.optString("id"));
                if (t != null) item(t, mark.optString("key"), Shelf.clock(mark.optLong("at")) + " · ");
            }
        } else for (JSONObject t : shelf.list(group)) item(t, group + "|" + t.optString("id"), "");
        if (rows.getChildCount() == 0) label(rows, query.isEmpty() ? "No tracks on this shelf yet." : "No matching tracks.", 15, false);
    }
    private void item(JSONObject track, String key, String prefix) {
        if (!Shelf.searchText(track).contains(query)) return;
        Button b = button(rows, prefix + track.optString("title") + "  ·  " + track.optString("artist"), () -> {
            if (available()) { notice.setText(""); controller.getTransportControls().playFromMediaId(key, null); }
            else notice.setText("Reconnect playback first.");
        });
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
    }
    private void chooseFiles() {
        if (importing || !OwnerAccess.ready()) return;
        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(pick, 71);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 71 || result != RESULT_OK || data == null || importing || !OwnerAccess.ready()) return;
        LinkedHashSet<Uri> files = new LinkedHashSet<>();
        if (data.getData() != null) files.add(data.getData());
        ClipData clip = data.getClipData();
        if (clip != null) for (int i = 0; i < clip.getItemCount() && files.size() < 50; i++) files.add(clip.getItemAt(i).getUri());
        importing = true;
        notice.setText("Reading audio files…");
        int attempt = generation;
        worker.execute(() -> {
            List<JSONObject> found = new ArrayList<>();
            for (Uri uri : files) {
                if (Thread.currentThread().isInterrupted()) return;
                try { found.add(shelf.readAudio(uri)); } catch (Exception ignored) {}
            }
            main.post(() -> {
                if (!validResult(attempt)) return;
                int count = 0;
                for (JSONObject track : found) {
                    Uri uri = Uri.parse(track.optString("uri"));
                    try {
                        getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        shelf.add(track);
                        count++;
                    } catch (RuntimeException ignored) {}
                }
                changed(count + " of " + files.size() + " audio files available.");
            });
        });
    }
    private void syncVault() {
        if (importing || !OwnerAccess.ready()) return;
        importing = true;
        notice.setText("Reading your Vault…");
        int attempt = generation;
        worker.execute(() -> {
            try {
                JSONArray catalog = OwnerAccess.library(this);
                main.post(() -> {
                    if (!validResult(attempt)) return;
                    shelf.vault(catalog);
                    changed(shelf.rows("vault").length() + " Vault tracks available.");
                });
            } catch (Exception failure) {
                main.post(() -> { if (validResult(attempt)) changed("Vault could not refresh. Check your connection and pairing."); });
            }
        });
    }
    private boolean validResult(int attempt) { return !isDestroyed() && unlocked && OwnerAccess.ready() && generation == attempt; }
    private void changed(String message) {
        importing = false;
        notice.setText(message);
        if (available()) controller.getTransportControls().sendCustomAction(CarLibrary.REFRESH, null);
        library();
    }
    @Override protected void onDestroy() {
        generation++;
        disconnect();
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
