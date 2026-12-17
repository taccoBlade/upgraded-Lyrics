package space.saumya.gatekeep;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.SearchManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.UUID;

public final class GatekeepActivity extends Activity {
    static final String ORIGIN = "https://gatekeep.saumya.space";
    private static final Uri SITE = Uri.parse(ORIGIN);
    private static final long SIGN_IN_WINDOW_MS = 600_000;

    private WebView player;
    private final CreativeBridge creative = new CreativeBridge(this);
    private boolean fullscreen = true;
    private final AppUpdate update = new AppUpdate(this);
    private SharedPreferences signIn;
    private String pendingVoiceSearch;
    private boolean hasPendingVoiceSearch;
    private boolean controlReceiverRegistered;
    private final BroadcastReceiver controlReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String url = player == null ? null : player.getUrl();
            if (url != null && isGatekeep(Uri.parse(url))) {
                String action = intent.getStringExtra("control");
                if ("seek".equals(action)) {
                    long position = intent.getLongExtra("position", -1);
                    if (position >= 0) player.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('gatekeep-android-seek',{detail:" + position + "}))", null);
                } else if ("play_search".equals(action)) {
                    dispatchVoiceSearch(intent.getStringExtra("query"));
                } else if (action != null && action.matches("play|pause|next|previous|favorite")) {
                    player.evaluateJavascript("window.dispatchEvent(new Event('gatekeep-android-" + action + "'))", null);
                }
            } else if ("play_search".equals(intent.getStringExtra("control"))) {
                pendingVoiceQuery(sanitizeVoiceQuery(intent.getStringExtra("query")));
            }
        }
    };

    // Before API 33 the receiver is protected by the app's signature permission.
    @android.annotation.SuppressLint("UnspecifiedRegisterReceiverFlag")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Older Adreno WebViews can leave stale GPU tiles under app-drawn system bars.
        // Let the system own those surfaces and keep the WebView inside the content area.
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
            getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS
                    | android.view.WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                    | android.view.WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        }
        signIn = getSharedPreferences("sign-in", MODE_PRIVATE);

        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            new AlertDialog.Builder(this)
                    .setMessage("Update Android System WebView to use Gatekeep.")
                    .setPositiveButton("Close", (dialog, which) -> finish())
                    .setOnCancelListener(dialog -> finish())
                    .show();
            return;
        }

        player = new WebView(this) {
            @Override protected void onWindowVisibilityChanged(int visibility) {
                // Keep the audio host attached while the foreground media session
                // owns playback. Android stops drawing the hidden window itself.
                if (visibility != View.VISIBLE && PlaybackService.running) return;
                super.onWindowVisibilityChanged(visibility);
            }
        };
        player.setBackgroundColor(Color.rgb(8, 8, 8));
        WebSettings settings = player.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // Gatekeep only creates a player in response to its own Play controls.
        settings.setMediaPlaybackRequiresUserGesture(false);

        WebViewCompat.addWebMessageListener(player, "GatekeepAndroidFullscreen", Collections.singleton(ORIGIN),
                (view, message, origin, isMainFrame, reply) -> {
                    if (!isMainFrame || !isGatekeep(origin)) return;
                    String command = message.getData();
                    if ("enter".equals(command) || "exit".equals(command)) {
                        fullscreen = "enter".equals(command);
                        applyFullscreen();
                    }
                    reply.postMessage(fullscreen ? "entered" : "exited");
                });
        WebViewCompat.addWebMessageListener(player, "GatekeepAndroidSignIn", Collections.singleton(ORIGIN),
                (view, message, origin, isMainFrame, reply) -> {
                    if (isMainFrame && isGatekeep(origin)) startSignIn(message.getData());
                });
        WebViewCompat.addWebMessageListener(player, "GatekeepCreative", Collections.singleton(ORIGIN),
                (view, message, origin, isMainFrame, reply) -> {
                    if (isMainFrame && isGatekeep(origin)) creative.handle(message.getData(), reply);
                });
        WebViewCompat.addWebMessageListener(player, "GatekeepAndroidPlayback", Collections.singleton(ORIGIN),
                (view, message, origin, isMainFrame, reply) -> {
                    if (isMainFrame && isGatekeep(origin)) updatePlayback(message.getData());
                });
        WebViewCompat.addDocumentStartJavaScript(player, EmbedVisibility.SCRIPT,
                Collections.singleton("https://www.youtube.com"));
        android.app.ActivityManager manager = getSystemService(android.app.ActivityManager.class);
        android.app.ActivityManager.MemoryInfo memory = new android.app.ActivityManager.MemoryInfo();
        manager.getMemoryInfo(memory);
        boolean lightGraphics = manager.isLowRamDevice() || memory.totalMem <= 2560L * 1024 * 1024;
        WebViewCompat.addDocumentStartJavaScript(player,
                "window.gatekeepVersionCode=" + BuildConfig.VERSION_CODE
                        + ";window.gatekeepLightGraphics=" + lightGraphics, Collections.singleton(ORIGIN));
        player.setAlpha(0f);
        player.setWebViewClient(new WebViewClient() {
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                // A terminated renderer cannot be reused, even for saveState().
                if (view != player) return true;
                creative.close();
                player = null;
                setContentView(new android.widget.FrameLayout(GatekeepActivity.this));
                view.destroy();
                stopService(new Intent(GatekeepActivity.this, PlaybackService.class));
                if (isFinishing() || isDestroyed()) return true;
                long now = android.os.SystemClock.elapsedRealtime();
                long previous = getIntent().getLongExtra("rendererRestart", -60000);
                getIntent().putExtra("rendererRestart", now);
                if (now - previous >= 60000) {
                    recreate();
                } else {
                    new AlertDialog.Builder(GatekeepActivity.this)
                            .setMessage("The player stopped responding.")
                            .setPositiveButton("Reload", (dialog, which) -> recreate())
                            .setNegativeButton("Close", (dialog, which) -> finish())
                            .setCancelable(false).show();
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                creative.lock();
            }
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                view.animate().alpha(1f).setDuration(280).start();
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                if (view.getAlpha() == 0f) view.setAlpha(1f);
                if (hasPendingVoiceSearch && url != null && isGatekeep(Uri.parse(url))) {
                    String query = pendingVoiceSearch;
                    hasPendingVoiceSearch = false;
                    pendingVoiceSearch = null;
                    dispatchVoiceSearch(query);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return false;
                if (isGatekeep(uri)) {
                    if (!AppUpdate.matches(uri)) return false;
                    if (request.hasGesture() && view.getUrl() != null && isGatekeep(Uri.parse(view.getUrl()))) {
                        update.begin(uri);
                    }
                    return true;
                }
                if ("https".equals(uri.getScheme()) && request.hasGesture()) openBrowser(uri);
                return true;
            }
        });

        IntentFilter controlFilter = new IntentFilter(PlaybackService.ACTION_CONTROL);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(controlReceiver, controlFilter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(controlReceiver, controlFilter, PlaybackService.CONTROL_PERMISSION, null);
        controlReceiverRegistered = true;
        setContentView(player);
        captureVoiceSearchIntent(getIntent(), false);
        if (!finishSignIn(getIntent()) && (savedInstanceState == null || player.restoreState(savedInstanceState) == null)) {
            player.loadUrl(ORIGIN);
        }
    }

    private void captureVoiceSearchIntent(Intent intent, boolean immediateIfReady) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = intent.getData();
        boolean isVoiceAction = MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH.equals(action);
        boolean isDeepLinkPlay = Intent.ACTION_VIEW.equals(action)
                && uri != null && "gatekeepapp".equals(uri.getScheme()) && "play".equals(uri.getHost());
        if (!isVoiceAction && !isDeepLinkPlay) return;

        String rawQuery = isDeepLinkPlay
                ? uri.getQueryParameter("q")
                : PlaybackService.buildVoiceSearchQuery(intent.getStringExtra(SearchManager.QUERY), intent.getExtras());
        String safeQuery = sanitizeVoiceQuery(rawQuery);

        String url = player == null ? null : player.getUrl();
        if (immediateIfReady && url != null && isGatekeep(Uri.parse(url))) {
            dispatchVoiceSearch(safeQuery);
        } else {
            pendingVoiceQuery(safeQuery);
        }
    }

    private void pendingVoiceQuery(String safeQuery) {
        pendingVoiceSearch = safeQuery;
        hasPendingVoiceSearch = true;
    }

    private static String sanitizeVoiceQuery(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("[\\p{Cntrl}]+", " ").trim();
        return cleaned.length() > 160 ? cleaned.substring(0, 160).trim() : cleaned;
    }

    private void dispatchVoiceSearch(String rawQuery) {
        if (player == null) return;
        String safeQuery = sanitizeVoiceQuery(rawQuery);
        String quoted = JSONObject.quote(safeQuery);
        player.evaluateJavascript(
                "window.__gatekeepPendingVoiceSearch=" + quoted + ";"
                        + "window.dispatchEvent(new CustomEvent('gatekeep-android-play-search',{detail:" + quoted + "}))",
                null);
    }

    private static boolean isGatekeep(Uri uri) {
        return "https".equals(uri.getScheme()) && "gatekeep.saumya.space".equals(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443) && uri.getUserInfo() == null;
    }

    private void updatePlayback(String message) {
        if (message == null || message.length() > 4096) return;
        try {
            JSONObject state = new JSONObject(message);
            Intent service = new Intent(this, PlaybackService.class);
            boolean playing = state.optBoolean("playing");
            if (!playing && !(state.optBoolean("active") && PlaybackService.running)) {
                stopService(service);
                return;
            }
            service.putExtra("active", state.optBoolean("active", true));
            service.putExtra("playing", playing);
            service.putExtra("position", state.optLong("position", 0));
            service.putExtra("duration", state.optLong("duration", 0));
            service.putExtra("title", state.optString("title", "Gatekeep"));
            service.putExtra("artist", state.optString("artist"));
            service.putExtra("cover", state.optString("cover"));
            service.putExtra("video", state.optString("video"));
            service.putExtra("seqTimeMs", android.os.SystemClock.elapsedRealtime());
            if (PlaybackService.running) startService(service);
            else startForegroundService(service);
        } catch (JSONException | IllegalStateException ignored) {
            // Android may restrict restarting a stopped service after the app goes into the background.
        }
    }

    private void startSignIn(String authorize) {
        if (authorize == null || authorize.length() > 2048) return;
        String state = UUID.randomUUID().toString().replace("-", "");
        signIn.edit().putString("state", state)
                .putLong("createdAt", System.currentTimeMillis()).apply();
        Uri browserUrl = SITE.buildUpon().path("/account/android-start")
                .appendQueryParameter("state", state)
                .appendQueryParameter("authorize", authorize)
                .build();
        openBrowser(browserUrl);
    }

    private void openBrowser(Uri url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException ignored) {
            new AlertDialog.Builder(this)
                    .setMessage("A browser is required to open this link.")
                    .setPositiveButton("OK", null)
                    .show();
        }
    }

    private boolean finishSignIn(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !"gatekeepapp".equals(uri.getScheme())
                || !"auth".equals(uri.getHost()) || !"/complete".equals(uri.getPath())) return false;
        // The OAuth verifier stays in the WebView. Accept a callback only for this app's active flow.
        String state = signIn.getString("state", null);
        long age = System.currentTimeMillis() - signIn.getLong("createdAt", 0);
        if (state == null || age < 0 || age > SIGN_IN_WINDOW_MS || !state.equals(uri.getQueryParameter("state"))) {
            return false;
        }
        String code = uri.getQueryParameter("code");
        if (!"canceled".equals(uri.getQueryParameter("error"))
                && (code == null || !code.matches("[A-Za-z0-9_.-]{16,512}"))) return false;
        signIn.edit().clear().apply();

        Uri.Builder callback = SITE.buildUpon().path("/account/callback");
        if (code != null && code.matches("[A-Za-z0-9_.-]{16,512}")) callback.appendQueryParameter("code", code);
        else callback.appendQueryParameter("error", "canceled");
        player.loadUrl(callback.build().toString());
        return true;
    }

    @SuppressWarnings("deprecation")
    private void applyFullscreen() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (fullscreen) bars.hide(WindowInsets.Type.systemBars());
            else bars.show(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(fullscreen
                    ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    : View.SYSTEM_UI_FLAG_VISIBLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && player != null) applyFullscreen();
    }

    @Override
    protected void onStop() {
        setPlayerBackground(true);
        super.onStop();
    }

    private void setPlayerBackground(boolean background) {
        if (player == null || player.getUrl() == null || !isGatekeep(Uri.parse(player.getUrl()))) return;
        player.evaluateJavascript("window.gatekeepInBackground=" + background
                + ";window.dispatchEvent(new Event('gatekeep-playback-visibility'))", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        update.resume();
        setPlayerBackground(false);
    }

    @Override
    protected void onPause() {
        update.visible = false;
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (player != null) {
            if (!finishSignIn(intent)) {
                captureVoiceSearchIntent(intent, true);
            }
        } else {
            captureVoiceSearchIntent(intent, false);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (player != null) player.saveState(outState);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && player != null && player.canGoBack()) {
            player.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == CreativeBridge.SAVE) creative.saved(result, data);
    }

    @Override
    protected void onDestroy() {
        creative.close();
        if (controlReceiverRegistered) unregisterReceiver(controlReceiver);
        stopService(new Intent(this, PlaybackService.class));
        if (player != null) {
            setContentView(new android.widget.FrameLayout(this));
            player.destroy();
            player = null;
        }
        super.onDestroy();
    }
}
