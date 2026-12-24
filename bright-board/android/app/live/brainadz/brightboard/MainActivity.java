package live.brainadz.brightboard;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.provider.MediaStore;
import android.text.InputType;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Bright Board on an Android tablet or classroom panel. The pages are inside the app and work with
 * no connection; or it shows an organisation's own server. No Google services are used.
 */
public class MainActivity extends Activity {
    private static final int FILES = 1, MEDIA = 2;
    private static final String SERVER = "server", PAGE = "page";

    private FrameLayout frame;
    private WebView web;
    private String home; // the one origin this window shows
    private ValueCallback<Uri[]> choosing;
    private PermissionRequest asking;
    private final Bridge bridge = new Bridge();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.paper));
        setContentView(frame);
        boolean telephone = getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY);
        if (Rules.phone(getResources().getConfiguration().smallestScreenWidthDp, telephone)) {
            tooSmall();
            return;
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // The board fills the screen. The keyboard and a camera cut-out still push it aside.
        frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
                Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(s.left, s.top, s.right, s.bottom);
                return WindowInsets.CONSUMED;
            }
        });
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        home = prefs().getString(SERVER, Rules.LOCAL);
        if (Build.VERSION.SDK_INT >= 33) Back33.listen(this);
        // Android may close an app that waits behind another; the page that was open opens again.
        String page = state == null ? null : state.getString(PAGE);
        openWeb(Rules.own(page, home) ? page : home + "/");
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (web != null && web.getUrl() != null) state.putString(PAGE, web.getUrl());
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("bright-board", Context.MODE_PRIVATE);
    }

    private void tooSmall() {
        TextView t = new TextView(this);
        int pad = (int) (32 * getResources().getDisplayMetrics().density);
        t.setPadding(pad, pad, pad, pad);
        t.setGravity(Gravity.CENTER);
        t.setTextSize(18);
        t.setTextColor(Color.rgb(20, 35, 74));
        t.setText("Bright Board needs a tablet or a larger screen.\n\nTo join a live class on this phone, open the class link in its browser.");
        frame.addView(t);
    }

    // ---------- the window ----------

    private void openWeb(String page) {
        if (web != null) {
            frame.removeView(web);
            web.destroy();
        }
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.paper));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // a class's sound starts when the class does
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setTextZoom(100); // the app has its own sizes for each display
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener(new Downloads());
        web.addJavascriptInterface(bridge, "BrightBoardApp");
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.requestFocus();
        web.loadUrl(page);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused || web == null) return;
        WindowInsetsController c = getWindow().getInsetsController();
        if (c == null) return;
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsets.Type.systemBars());
    }

    /** Android 13 and later tell the app of Back in this way, and 16 in no other. Apart, for Android 11 and 12 lack these classes. */
    private static final class Back33 {
        static void listen(final MainActivity a) {
            a.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                @Override
                public void onBackInvoked() {
                    a.back();
                }
            });
        }
    }

    @Override
    public void onBackPressed() {
        back();
    }

    private void back() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // never lose a board to a stray Back
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        boolean telephone = getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY);
        // A foldable that is opened or closed. The web page, once open, stays: it has someone's work.
        if (web == null && !Rules.phone(c.smallestScreenWidthDp, telephone)) recreate();
    }

    @Override
    protected void onDestroy() {
        bridge.dropAll();
        if (web != null) {
            frame.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void leave(String url) {
        if (!Rules.outside(url)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            say("There is no app on this device to open that link.");
        }
    }

    private void say(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private final class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            String url = r.getUrl().toString();
            if (Rules.own(url, home)) return false;
            if (r.isForMainFrame()) leave(url);
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            return bundled(r.getUrl());
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame() && !home.equals(Rules.LOCAL)) unreachable();
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // The page ran out of memory. Every stroke is kept as it is made, so open it again.
            if (v == web) {
                openWeb(home + "/");
                say("Bright Board opened again. Your board was kept.");
            }
            return true;
        }
    }

    /** The answer for the app's own address, from inside the app; null lets a request go out. */
    WebResourceResponse bundled(Uri u) {
        if (!Rules.HOST.equalsIgnoreCase(u.getHost())) return null;
        String file = Rules.asset(u.getPath());
        Map<String, String> head = new HashMap<>();
        head.put("Content-Security-Policy", Rules.CSP);
        head.put("X-Content-Type-Options", "nosniff");
        head.put("Referrer-Policy", "no-referrer");
        head.put("Cache-Control", "no-store"); // already on the device, and an update must show
        try {
            if (file == null) throw new IOException(u.getPath());
            InputStream in = getAssets().open("web/" + file);
            return new WebResourceResponse(Rules.mime(file), file.matches(".*\\.(html|js|mjs|css|json|svg|txt)") ? "utf-8" : null, 200, "OK", head, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", head, new ByteArrayInputStream(new byte[0]));
        }
    }

    private final class Chrome extends WebChromeClient {
        /** A link meant for a new window goes to the device's browser. */
        @Override
        public boolean onCreateWindow(WebView v, boolean dialog, boolean byHand, Message to) {
            final WebView pass = new WebView(MainActivity.this);
            pass.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView p, WebResourceRequest r) {
                    leave(r.getUrl().toString());
                    p.post(new Runnable() {
                        @Override
                        public void run() {
                            pass.destroy();
                        }
                    });
                    return true;
                }
            });
            ((WebView.WebViewTransport) to.obj).setWebView(pass);
            to.sendToTarget();
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (choosing != null) choosing.onReceiveValue(null);
            choosing = done;
            // The page checks what it is given; Android knows no type for .brightboard or .dxf.
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(i, FILES);
            } catch (ActivityNotFoundException e) {
                choosing = null;
                say("There is no file manager on this device.");
                return false;
            }
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest r) {
            List<String> need = new ArrayList<>();
            boolean known = Rules.own(String.valueOf(r.getOrigin()), home);
            for (String what : r.getResources()) {
                if (what.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) need.add(Manifest.permission.CAMERA);
                else if (what.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) need.add(Manifest.permission.RECORD_AUDIO);
                else known = false;
            }
            if (!known) {
                r.deny();
                return;
            }
            List<String> missing = new ArrayList<>();
            for (String n : need) if (checkSelfPermission(n) != PackageManager.PERMISSION_GRANTED) missing.add(n);
            if (missing.isEmpty()) {
                r.grant(r.getResources());
                return;
            }
            if (asking != null) asking.deny();
            asking = r;
            requestPermissions(missing.toArray(new String[0]), MEDIA);
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest r) {
            if (r == asking) asking = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != MEDIA || asking == null) return;
        PermissionRequest r = asking;
        asking = null;
        boolean all = results.length > 0;
        for (int x : results) all &= x == PackageManager.PERMISSION_GRANTED;
        if (all) r.grant(r.getResources());
        else r.deny();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != FILES || choosing == null) return;
        ValueCallback<Uri[]> done = choosing;
        choosing = null;
        List<Uri> picked = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) for (int i = 0; i < many.getItemCount(); i++) picked.add(many.getItemAt(i).getUri());
            else if (data.getData() != null) picked.add(data.getData());
        }
        // Another app may answer with anything: only its shared files, never a path in this app.
        List<Uri> safe = new ArrayList<>();
        for (Uri u : picked) if (u != null && ContentResolver.SCHEME_CONTENT.equals(u.getScheme())) safe.add(u);
        done.onReceiveValue(safe.isEmpty() ? null : safe.toArray(new Uri[0]));
    }

    // ---------- saving ----------

    /** Files the server sends, such as a recording. Those the page makes come through Bridge. */
    private final class Downloads implements DownloadListener {
        @Override
        public void onDownloadStart(String url, String agent, String disposition, String mime, long length) {
            if (!Rules.own(url, home) || home.equals(Rules.LOCAL)) return;
            String name = Rules.fileName(URLUtil.guessFileName(url, disposition, mime));
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url)).setTitle(name).setMimeType(mime)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) r.addRequestHeader("Cookie", cookie);
            getSystemService(DownloadManager.class).enqueue(r);
            say("Downloading " + name);
        }
    }

    /**
     * What the page may ask of the device, on any thread: put a new file in Downloads, and open the
     * dialog that chooses the server. It cannot read, replace or list anything. The page holds no
     * frames from elsewhere (its content policy forbids them), so only Bright Board can call this.
     */
    final class Bridge {
        private final class Save {
            Uri uri;
            OutputStream out;
        }

        private final Map<Integer, Save> open = new HashMap<>();
        private int last;

        @JavascriptInterface
        public synchronized int saveStart(String name, String mime) {
            if (open.size() >= 8) return 0;
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, Rules.fileName(name));
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime != null && mime.matches("[\\w.+-]+/[\\w.+-]+") ? mime : "application/octet-stream");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Bright Board");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Save s = new Save();
            try {
                s.uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                s.out = s.uri == null ? null : getContentResolver().openOutputStream(s.uri);
                if (s.out == null) throw new IOException("no file");
            } catch (Exception e) {
                drop(s);
                return 0;
            }
            open.put(++last, s);
            return last;
        }

        @JavascriptInterface
        public synchronized boolean savePiece(int id, String base64) {
            Save s = open.get(id);
            if (s == null) return false;
            try {
                s.out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean saveEnd(int id) {
            Save s = open.remove(id);
            if (s == null) return false;
            try {
                s.out.close();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                getContentResolver().update(s.uri, v, null, null);
            } catch (Exception e) {
                drop(s);
                return false;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    say("Saved in Downloads, Bright Board");
                }
            });
            return true;
        }

        @JavascriptInterface
        public synchronized void saveCancel(int id) {
            Save s = open.remove(id);
            if (s != null) drop(s);
        }

        @JavascriptInterface
        public void menu() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    choose(null);
                }
            });
        }

        private void drop(Save s) {
            try {
                if (s.out != null) s.out.close();
            } catch (IOException e) {
                // it is deleted next
            }
            try {
                if (s.uri != null) getContentResolver().delete(s.uri, null, null);
            } catch (Exception e) {
                // Android clears unfinished files itself after a week
            }
        }

        synchronized void dropAll() {
            for (Save s : open.values()) drop(s);
            open.clear();
        }
    }

    // ---------- which Bright Board ----------

    private void choose(String problem) {
        if (isFinishing() || isDestroyed()) return;
        final EditText address = new EditText(this);
        address.setSingleLine(true);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("board.my-school.org");
        if (!home.equals(Rules.LOCAL)) address.setText(home);
        FrameLayout box = new FrameLayout(this);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);
        box.addView(address);
        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle("Connect to your organisation")
                .setMessage((problem == null ? "" : problem + "\n\n") + "Type the address of its Bright Board server. Boards you made on this device stay here.")
                .setView(box)
                .setPositiveButton("Connect", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int w) {
                        connect(address.getText().toString());
                    }
                })
                .setNegativeButton("Cancel", null);
        if (!home.equals(Rules.LOCAL)) b.setNeutralButton("Use this device alone", new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int w) {
                use(Rules.LOCAL);
            }
        });
        b.show();
    }

    private void unreachable() {
        if (isFinishing() || isDestroyed()) return;
        web.loadUrl("about:blank");
        new AlertDialog.Builder(this).setCancelable(false).setTitle("Your organisation's server did not answer")
                .setMessage(home.substring("https://".length()) + "\n\nCheck this device's connection. You can write on this device alone in the meantime; your organisation's boards stay on the server.")
                .setPositiveButton("Try again", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int w) {
                        openWeb(home + "/");
                    }
                })
                .setNeutralButton("Use this device alone", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface d, int w) {
                        use(Rules.LOCAL);
                    }
                }).show();
    }

    void use(String origin) {
        if (origin.equals(Rules.LOCAL)) prefs().edit().remove(SERVER).apply();
        else prefs().edit().putString(SERVER, origin).apply();
        home = origin;
        openWeb(home + "/");
    }

    private void connect(final String typed) {
        final String server = Rules.server(typed);
        if (server == null) {
            choose("That is not an address this app can use. It has to be a secure (https) address.");
            return;
        }
        say("Looking for Bright Board…");
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String problem = check(server);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (isDestroyed()) return;
                        if (problem == null) use(server);
                        else choose(problem);
                    }
                });
            }
        }).start();
    }

    /** Null when a Bright Board server answers there. */
    private static String check(String server) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(server + "/api/health").openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            c.setInstanceFollowRedirects(false);
            if (c.getResponseCode() != 200) return "There is no Bright Board at that address.";
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] part = new byte[1024];
            InputStream in = c.getInputStream();
            for (int n; (n = in.read(part)) > 0 && all.size() < 8192;) all.write(part, 0, n);
            return "bright-board".equals(new JSONObject(all.toString("UTF-8")).optString("service")) ? null : "There is no Bright Board at that address.";
        } catch (javax.net.ssl.SSLException e) {
            return "That address does not have a certificate this device trusts.";
        } catch (org.json.JSONException e) {
            return "There is no Bright Board at that address.";
        } catch (IOException e) {
            return "Nothing answered at that address. Check it, and this device's connection.";
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
