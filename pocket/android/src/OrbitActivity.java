package io.github.calvinxhk.orbit;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class OrbitActivity extends Activity {
    private static final int CAMERA = 11, PICTURE = 12, ALERTS = 13;
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String PAGE = ORIGIN + "/index.html";
    private static final String CHANNEL = "orbit.progress";
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private FrameLayout root;
    private WebView browser;
    private WebMessagePort port;
    private ProfileStore profiles;
    private PermissionRequest pendingCamera;
    private ValueCallback<Uri[]> pendingPicture;
    private int pendingAlert;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        profiles = new ProfileStore(getApplicationContext());
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.midnight));
        root.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, all) -> {
                Insets edge = all.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edge.left, edge.top, edge.right, edge.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            setRecentsScreenshotEnabled(false);
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        setContentView(root);
        open();
    }

    private void open() {
        root.removeAllViews();
        try {
            browser = new WebView(this);
            browser.setSaveEnabled(false);
            browser.setBackgroundColor(getColor(R.color.midnight));
            WebSettings settings = browser.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setGeolocationEnabled(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            CookieManager.getInstance().setAcceptCookie(false);
            browser.setWebViewClient(new LocalPage());
            browser.setWebChromeClient(new Media());
            root.addView(browser);
            browser.loadUrl(PAGE);
        } catch (RuntimeException missingWebView) {
            fallback();
        }
    }

    private void dispose() {
        if (port != null) port.close();
        port = null;
        pendingCamera = null;
        pendingPicture = null;
        pendingAlert = 0;
        if (browser != null) {
            root.removeView(browser);
            browser.destroy();
            browser = null;
        }
    }

    private void fallback() {
        dispose();
        Button retry = new Button(this);
        retry.setText("显示服务已中断。点按重新打开星港。\n若仍然失败，请更新 Android 系统 WebView。");
        retry.setOnClickListener(v -> open());
        root.addView(retry);
    }

    private static String contentType(String name) {
        if ("index.html".equals(name)) return "text/html";
        if ("credits.txt".equals(name)) return "text/plain";
        if ("pocket.css".equals(name)) return "text/css";
        if (name.endsWith(".js")) return "text/javascript";
        if (name.endsWith(".jpg")) return "image/jpeg";
        if ("orbit.png".equals(name)) return "image/png";
        return null;
    }

    // Only flat, bundled assets may become documents, scripts, images or text.
    // The JS CSP separately limits live WebSocket destinations.
    private final class LocalPage extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String file = uri.getLastPathSegment();
            if ("GET".equals(request.getMethod()) && file != null
                && uri.toString().equals(ORIGIN + "/" + file)
                && file.matches("[a-zA-Z0-9_-]+[.][a-z]+") && contentType(file) != null) {
                try {
                    return new WebResourceResponse(contentType(file), file.endsWith(".jpg")
                        || file.endsWith(".png") ? null : "UTF-8", 200, "OK",
                        Collections.singletonMap("X-Content-Type-Options", "nosniff"), getAssets().open(file));
                } catch (IOException missing) {
                    // Never fall through to a public network fetch.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true;
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (browser != view || !PAGE.equals(url) || !PAGE.equals(view.getUrl())) return;
            if (port != null) port.close();
            WebMessagePort[] ports = view.createWebMessageChannel();
            port = ports[0];
            port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort source, WebMessage message) {
                    if (source != port || browser == null || !PAGE.equals(browser.getUrl())) return;
                    try { receive(source, new JSONObject(message.getData())); }
                    catch (Exception malformed) { /* Never log pairing data. */ }
                }
            });
            view.postWebMessage(new WebMessage("orbit-native-1", new WebMessagePort[]{ports[1]}),
                Uri.parse(ORIGIN));
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (browser == view) fallback();
            return true;
        }
    }

    private static boolean isLocalOrigin(Uri origin) {
        return ORIGIN.equals(origin.toString()) || (ORIGIN + "/").equals(origin.toString());
    }

    private final class Media extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request) {
            String[] resources = request.getResources();
            if (!isLocalOrigin(request.getOrigin()) || pendingCamera != null
                || resources.length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])) {
                request.deny();
                return;
            }
            if (granted(Manifest.permission.CAMERA)) {
                request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingCamera = request;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
            }
        }

        @Override public void onPermissionRequestCanceled(PermissionRequest request) {
            if (pendingCamera == request) pendingCamera = null;
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                   FileChooserParams params) {
            if (!PAGE.equals(view.getUrl()) || pendingPicture != null) return false;
            pendingPicture = callback;
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/png", "image/jpeg", "image/webp"});
            try { startActivityForResult(pick, PICTURE); }
            catch (RuntimeException unavailable) { pendingPicture = null; callback.onReceiveValue(null); }
            return true;
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        if (code != PICTURE || pendingPicture == null) return;
        Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        ValueCallback<Uri[]> callback = pendingPicture;
        pendingPicture = null;
        callback.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
    }

    private boolean granted(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == CAMERA && pendingCamera != null) {
            if (granted(Manifest.permission.CAMERA)) {
                pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else pendingCamera.deny();
            pendingCamera = null;
        }
        if (code == ALERTS && pendingAlert != 0) {
            reply(port, pendingAlert, notificationEnabled());
            pendingAlert = 0;
        }
    }

    private void receive(WebMessagePort source, JSONObject msg) throws Exception {
        int id = msg.getInt("id");
        String method = msg.getString("method");
        String data = msg.optString("data", "");
        switch (method) {
            case "load":
            case "save":
                disk.execute(() -> {
                    try {
                        Object result = "load".equals(method) ? profiles.load() : profiles.save(data);
                        runOnUiThread(() -> reply(source, id, result));
                    } catch (Exception failure) {
                        runOnUiThread(() -> reply(source, id, JSONObject.NULL));
                    }
                });
                return;
            case "notifyPermission":
                if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
                    if (pendingAlert != 0) { reply(source, id, false); return; }
                    pendingAlert = id;
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ALERTS);
                    return;
                }
                reply(source, id, notificationEnabled());
                return;
            case "notify":
                if (notificationEnabled() && ("done".equals(data) || "attention".equals(data))) {
                    notifyUpdate("attention".equals(data));
                }
                break;
            case "minimize":
                moveTaskToBack(true);
                break;
            default:
                reply(source, id, JSONObject.NULL);
                return;
        }
        reply(source, id, true);
    }

    private boolean notificationEnabled() {
        return getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    private void notifyUpdate(boolean attention) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,
            "会话状态", NotificationManager.IMPORTANCE_DEFAULT));
        Intent activity = new Intent(this, OrbitActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent action = PendingIntent.getActivity(this, 0, activity,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notice = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.orbit_notification)
            .setContentTitle("星港 ORBIT")
            .setContentText(attention ? "有会话需要你应答。" : "有会话已靠港。")
            .setContentIntent(action).setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE).build();
        manager.notify(attention ? 1 : 2, notice);
    }

    private void reply(WebMessagePort source, int id, Object result) {
        if (source == null || source != port) return;
        try { source.postMessage(new WebMessage(new JSONObject().put("id", id).put("value", result).toString())); }
        catch (Exception disconnected) { /* The original document is no longer present. */ }
    }

    private void event(String name) {
        if (port != null) port.postMessage(new WebMessage("{\"event\":\"" + name + "\"}"));
    }

    private void back() {
        if (port == null) moveTaskToBack(true);
        else event("back");
    }
    @Override public void onBackPressed() { back(); }
    @Override protected void onResume() {
        super.onResume();
        if (browser != null) browser.onResume();
        event("resume");
    }
    @Override protected void onPause() {
        if (browser != null) browser.onPause();
        super.onPause();
    }
    @Override protected void onDestroy() {
        dispose();
        disk.shutdown();
        super.onDestroy();
    }
}
