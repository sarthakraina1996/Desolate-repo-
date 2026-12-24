package live.brainadz.brightboard;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.AlertDialog;
import android.content.ContentProvider;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.File;
import java.io.FileNotFoundException;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;

/**
 * Runs the real activity on Android's own framework code, on this computer (Robolectric). Its
 * WebView is a stand-in that shows no pages, so this does not replace a run on a tablet.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {30, 35, 36}, qualifiers = "w1280dp-h800dp")
public class AppTest {
    private static MainActivity start(ActivityController<MainActivity> c) {
        MainActivity a = c.setup().get();
        shadowOf(Looper.getMainLooper()).idle();
        return a;
    }

    private static MainActivity start() {
        return start(Robolectric.buildActivity(MainActivity.class));
    }

    private static android.view.View shown(MainActivity a) {
        return ((FrameLayout) ((FrameLayout) a.findViewById(android.R.id.content)).getChildAt(0)).getChildAt(0);
    }

    private static WebResourceRequest request(final String url, final boolean main) {
        return new WebResourceRequest() {
            public Uri getUrl() { return Uri.parse(url); }
            public boolean isForMainFrame() { return main; }
            public boolean isRedirect() { return false; }
            public boolean hasGesture() { return true; }
            public String getMethod() { return "GET"; }
            public Map<String, String> getRequestHeaders() { return Collections.emptyMap(); }
        };
    }

    private static void phone(boolean yes) {
        shadowOf(RuntimeEnvironment.getApplication().getPackageManager()).setSystemFeature(PackageManager.FEATURE_TELEPHONY, yes);
    }

    @Test
    public void aTabletOpensTheBoardInsideTheApp() {
        MainActivity a = start();
        WebView w = (WebView) shown(a);
        assertEquals("https://appassets.androidplatform.net/", shadowOf(w).getLastLoadedUrl());
        WebSettings s = w.getSettings();
        assertTrue(s.getJavaScriptEnabled() && s.getDomStorageEnabled());
        assertFalse(s.getAllowFileAccess());
        assertFalse(s.getAllowContentAccess());
        assertEquals(WebSettings.MIXED_CONTENT_NEVER_ALLOW, s.getMixedContentMode());
        assertNotNull(shadowOf(w).getJavascriptInterface("BrightBoardApp"));
        assertTrue((a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0);
    }

    @Test
    @Config(qualifiers = "w411dp-h915dp")
    public void aPhoneIsToldToUseATablet() {
        phone(true);
        android.view.View v = shown(start());
        assertFalse(v instanceof WebView);
        assertTrue(((TextView) v).getText().toString().contains("needs a tablet"));
    }

    @Test
    @Config(qualifiers = "w960dp-h540dp")
    public void aPanelThatReports540IsNotAPhone() {
        phone(false);
        assertTrue(shown(start()) instanceof WebView);
    }

    @Test
    public void everyBundledFileIsServedAndNothingElse() throws Exception {
        MainActivity a = start();
        String root = System.getProperty("bb.assets");
        List<String> files = new ArrayList<>();
        list(new File(root), "", files);
        assertTrue(files.size() > 50);
        for (String f : files) {
            WebResourceResponse r = a.bundled(Uri.parse(Rules.LOCAL + "/" + f));
            assertEquals(f, 200, r.getStatusCode());
            assertNotEquals(f, "application/octet-stream", f.matches(".*\\.(js|css|html|wasm|woff2|png|json|svg)") ? r.getMimeType() : "");
            assertEquals(f, new File(root, f).length(), size(r));
            assertTrue(r.getResponseHeaders().get("Content-Security-Policy").contains("frame-src 'none'"));
        }
        assertEquals("text/html", a.bundled(Uri.parse(Rules.LOCAL + "/")).getMimeType());
        for (String bad : new String[]{"/nothing.js", "/../AndroidManifest.xml", "/%2e%2e/classes.dex", "/assets/..%2f..%2findex.html"}) assertEquals(bad, 404, a.bundled(Uri.parse(Rules.LOCAL + bad)).getStatusCode());
        assertNull(a.bundled(Uri.parse("https://board.my-school.org/index.html")));
    }

    private static long size(WebResourceResponse r) throws Exception {
        long n = 0;
        byte[] b = new byte[65536];
        for (int k; (k = r.getData().read(b)) > 0;) n += k;
        return n;
    }

    private static void list(File d, String at, List<String> to) {
        for (File f : d.listFiles()) {
            if (f.isDirectory()) list(f, at + f.getName() + "/", to);
            else to.add(at + f.getName());
        }
    }

    @Test
    public void linksElsewhereLeaveTheApp() {
        MainActivity a = start();
        WebView w = (WebView) shown(a);
        assertFalse(w.getWebViewClient().shouldOverrideUrlLoading(w, request(Rules.LOCAL + "/board/1", true)));
        assertTrue(w.getWebViewClient().shouldOverrideUrlLoading(w, request("https://www.google.com/search?q=prisms", true)));
        Intent i = shadowOf(a).getNextStartedActivity();
        assertEquals(Intent.ACTION_VIEW, i.getAction());
        assertEquals("www.google.com", i.getData().getHost());
        for (String bad : new String[]{"intent://x#Intent;scheme=y;end", "file:///data/data/live.brainadz.brightboard/x", "content://x/y", "javascript:alert(1)"}) assertTrue(bad, w.getWebViewClient().shouldOverrideUrlLoading(w, request(bad, true)));
        assertTrue(w.getWebViewClient().shouldOverrideUrlLoading(w, request("https://ads.example/frame", false)));
        assertNull("nothing else was started", shadowOf(a).getNextStartedActivity());
    }

    private static final class Ask extends PermissionRequest {
        final Uri from;
        final String[] what;
        Boolean answer;

        Ask(String from, String... what) {
            this.from = Uri.parse(from);
            this.what = what;
        }

        public Uri getOrigin() { return from; }
        public String[] getResources() { return what; }
        public void grant(String[] r) { answer = true; }
        public void deny() { answer = false; }
    }

    @Test
    public void onlyBrightBoardMayUseTheCameraAndOnlyIfThePersonAgrees() {
        MainActivity a = start();
        WebChromeClient c = ((WebView) shown(a)).getWebChromeClient();
        Ask other = new Ask("https://elsewhere.example/", PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        c.onPermissionRequest(other);
        assertEquals(false, other.answer);
        Ask odd = new Ask(Rules.LOCAL + "/", PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID);
        c.onPermissionRequest(odd);
        assertEquals(false, odd.answer);
        Ask no = new Ask(Rules.LOCAL + "/", PermissionRequest.RESOURCE_VIDEO_CAPTURE, PermissionRequest.RESOURCE_AUDIO_CAPTURE);
        c.onPermissionRequest(no);
        assertNull("Android asks first", no.answer);
        a.onRequestPermissionsResult(2, new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO}, new int[]{0, -1});
        assertEquals(false, no.answer);
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO);
        Ask yes = new Ask(Rules.LOCAL + "/", PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        c.onPermissionRequest(yes);
        assertEquals(true, yes.answer);
    }

    @Test
    public void aPickedFileReachesThePageButAPathFromAnotherAppDoesNot() {
        MainActivity a = start();
        WebView w = (WebView) shown(a);
        WebChromeClient.FileChooserParams many = new WebChromeClient.FileChooserParams() {
            public int getMode() { return MODE_OPEN_MULTIPLE; }
            public String[] getAcceptTypes() { return new String[]{".brightboard"}; }
            public boolean isCaptureEnabled() { return false; }
            public CharSequence getTitle() { return null; }
            public String getFilenameHint() { return null; }
            public Intent createIntent() { return null; }
        };
        final List<Uri[]> got = new ArrayList<>();
        ValueCallback<Uri[]> done = new ValueCallback<Uri[]>() {
            public void onReceiveValue(Uri[] v) { got.add(v); }
        };
        assertTrue(w.getWebChromeClient().onShowFileChooser(w, done, many));
        Intent i = shadowOf(a).getNextStartedActivityForResult().intent;
        assertEquals(Intent.ACTION_GET_CONTENT, i.getAction());
        assertTrue(i.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false));
        a.onActivityResult(1, -1, new Intent().setData(Uri.parse("content://files/7")));
        assertEquals("content://files/7", got.get(0)[0].toString());
        w.getWebChromeClient().onShowFileChooser(w, done, many);
        a.onActivityResult(1, -1, new Intent().setData(Uri.parse("file:///data/data/live.brainadz.brightboard/shared_prefs/x.xml")));
        assertNull(got.get(1));
        w.getWebChromeClient().onShowFileChooser(w, done, many);
        a.onActivityResult(1, 0, null);
        assertNull("cancelled", got.get(2));
    }

    /** As the device sends it: to the window's own listener from Android 13 on, by the old call before. */
    private static void pressBack(MainActivity a) throws Exception {
        if (android.os.Build.VERSION.SDK_INT < 33) {
            a.onBackPressed();
        } else {
            java.lang.reflect.Field window = a.getOnBackInvokedDispatcher().getClass().getDeclaredField("mActualDispatcher");
            window.setAccessible(true);
            Object d = window.get(a.getOnBackInvokedDispatcher());
            ((android.window.OnBackInvokedCallback) d.getClass().getMethod("getTopCallback").invoke(d)).onBackInvoked();
        }
        shadowOf(Looper.getMainLooper()).idle();
    }

    @Test
    public void backGoesBackAPageAndNeverClosesABoard() throws Exception {
        MainActivity a = start();
        WebView w = (WebView) shown(a);
        shadowOf(w).pushEntryToHistory(Rules.LOCAL + "/");
        shadowOf(w).pushEntryToHistory(Rules.LOCAL + "/board/7");
        assertTrue(w.canGoBack());
        pressBack(a);
        assertEquals(1, shadowOf(w).getGoBackInvocations());
        assertFalse(w.canGoBack());
        pressBack(a);
        assertEquals("nothing further back", 1, shadowOf(w).getGoBackInvocations());
        assertFalse("the app waits behind the others", a.isFinishing());
        assertSame(w, shown(a));
    }

    @Test
    public void turningTheTabletOrSharingTheScreenKeepsThePage() {
        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class);
        MainActivity a = start(c);
        android.view.View w = shown(a);
        for (String size : new String[]{"w800dp-h1280dp-port", "w600dp-h800dp-port", "w480dp-h800dp-port-night", "w1280dp-h800dp-land-notnight-keysexposed-qwerty"}) {
            RuntimeEnvironment.setQualifiers(size);
            c.configurationChange();
            shadowOf(Looper.getMainLooper()).idle();
            assertSame(size, a, c.get());
            assertSame(size, w, shown(a));
        }
        assertEquals(Rules.LOCAL + "/", shadowOf((WebView) w).getLastLoadedUrl());
    }

    @Test
    public void afterAndroidClosesTheAppTheSamePageOpensAgain() {
        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class);
        MainActivity a = start(c);
        ((WebView) shown(a)).loadUrl(Rules.LOCAL + "/board/7");
        android.os.Bundle kept = new android.os.Bundle();
        c.pause().stop().saveInstanceState(kept).destroy();
        MainActivity b = Robolectric.buildActivity(MainActivity.class).create(kept).start().restoreInstanceState(kept).resume().visible().get();
        assertEquals(Rules.LOCAL + "/board/7", shadowOf((WebView) shown(b)).getLastLoadedUrl());
        kept.putString("page", "https://evil.example/");
        MainActivity d = Robolectric.buildActivity(MainActivity.class).create(kept).start().resume().visible().get();
        assertEquals("only Bright Board's own", Rules.LOCAL + "/", shadowOf((WebView) shown(d)).getLastLoadedUrl());
    }

    @Test
    public void aServerIsRememberedAndCanBeLeft() {
        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class);
        MainActivity a = start(c);
        a.use("https://board.my-school.org");
        assertEquals("https://board.my-school.org/", shadowOf((WebView) shown(a)).getLastLoadedUrl());
        c.pause().stop().destroy();
        MainActivity b = start();
        assertEquals("https://board.my-school.org/", shadowOf((WebView) shown(b)).getLastLoadedUrl());
        ((MainActivity.Bridge) shadowOf((WebView) shown(b)).getJavascriptInterface("BrightBoardApp")).menu();
        shadowOf(Looper.getMainLooper()).idle();
        AlertDialog d = ShadowAlertDialog.getLatestAlertDialog();
        assertEquals("Connect to your organisation", shadowOf(d).getTitle().toString());
        d.getButton(AlertDialog.BUTTON_NEUTRAL).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(Rules.LOCAL + "/", shadowOf((WebView) shown(b)).getLastLoadedUrl());
    }

    @Test
    public void anUnencryptedAddressIsRefused() {
        MainActivity a = start();
        ((MainActivity.Bridge) shadowOf((WebView) shown(a)).getJavascriptInterface("BrightBoardApp")).menu();
        shadowOf(Looper.getMainLooper()).idle();
        AlertDialog d = ShadowAlertDialog.getLatestAlertDialog();
        ((EditText) ((FrameLayout) shadowOf(d).getView()).getChildAt(0)).setText("http://board.my-school.org");
        d.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(shadowOf(ShadowAlertDialog.getLatestAlertDialog()).getMessage().toString().contains("secure (https)"));
        assertEquals(Rules.LOCAL + "/", shadowOf((WebView) shown(a)).getLastLoadedUrl());
    }

    /** Stands in for Android's Downloads: keeps one real file per row. */
    public static class Downloads extends ContentProvider {
        static final Map<Long, ContentValues> rows = new HashMap<>();
        static File dir;
        static boolean full, broken;

        public boolean onCreate() { return true; }
        public Uri insert(Uri u, ContentValues v) { if (full) return null; long id = rows.size() + 1; rows.put(id, new ContentValues(v)); return ContentUris.withAppendedId(u, id); }
        public int update(Uri u, ContentValues v, String w, String[] a) { rows.get(ContentUris.parseId(u)).putAll(v); return 1; }
        public int delete(Uri u, String w, String[] a) { rows.remove(ContentUris.parseId(u)); return 1; }
        public Cursor query(Uri u, String[] p, String w, String[] a, String o) { return null; }
        public String getType(Uri u) { return null; }
        public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
            // Linux's own full disk: every write is refused with "no space left".
            File f = broken ? new File("/dev/full") : new File(dir, "f" + ContentUris.parseId(u));
            return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_READ_WRITE);
        }
    }

    @Test
    public void aSavedBoardArrivesWholeAndAnUnfinishedOneIsRemoved() throws Exception {
        Downloads.rows.clear();
        Downloads.full = Downloads.broken = false;
        Downloads.dir = RuntimeEnvironment.getApplication().getCacheDir();
        Robolectric.setupContentProvider(Downloads.class, "media");
        MainActivity a = start();
        MainActivity.Bridge b = (MainActivity.Bridge) shadowOf((WebView) shown(a)).getJavascriptInterface("BrightBoardApp");
        byte[] all = new byte[900_000];
        new java.util.Random(7).nextBytes(all);
        int id = b.saveStart("../Lesson 4: light?.brightboard", "application/vnd.brainadz.brightboard+zip");
        assertTrue(id > 0);
        ContentValues row = Downloads.rows.get(1L);
        assertFalse(row.getAsString("_display_name").matches(".*[/:?].*"));
        assertTrue(row.getAsString("_display_name").endsWith(".brightboard"));
        assertEquals("Download/Bright Board", row.getAsString("relative_path"));
        assertEquals(1, (int) row.getAsInteger("is_pending"));
        int piece = 384 * 1024;
        for (int at = 0; at < all.length; at += piece) assertTrue(b.savePiece(id, Base64.getEncoder().encodeToString(Arrays.copyOfRange(all, at, Math.min(all.length, at + piece)))));
        assertTrue(b.saveEnd(id));
        assertEquals(0, (int) Downloads.rows.get(1L).getAsInteger("is_pending"));
        assertArrayEquals(all, Files.readAllBytes(new File(Downloads.dir, "f1").toPath()));
        assertFalse("a finished file takes no more", b.savePiece(id, "AAAA"));
        int stopped = b.saveStart("x.pdf", "application/pdf");
        assertEquals(2, Downloads.rows.size());
        b.saveCancel(stopped);
        assertEquals(1, Downloads.rows.size());
        Downloads.broken = true;
        int failing = b.saveStart("z.pdf", "application/pdf");
        assertFalse("the page is told", b.savePiece(failing, "AAAA"));
        b.saveCancel(failing);
        Downloads.broken = false;
        Downloads.full = true;
        assertEquals(0, b.saveStart("y.pdf", "application/pdf"));
        assertEquals("nothing half made is left", 1, Downloads.rows.size());
    }

    @Test
    public void rules() {
        assertTrue(Rules.phone(411, false));
        assertTrue(Rules.phone(527, true));
        assertFalse(Rules.phone(540, false));
        assertFalse(Rules.phone(600, true));
        assertFalse(Rules.phone(0, true));
        assertEquals("https://board.my-school.org", Rules.server(" Board.My-School.org/ "));
        assertEquals("https://10.0.0.5:4443", Rules.server("https://10.0.0.5:4443/live"));
        for (String bad : new String[]{"", "http://a.org", "ftp://a.org", "javascript:alert(1)", "https://me:pw@a.org", "a b", Rules.LOCAL}) assertNull(bad, Rules.server(bad));
        assertFalse(Rules.own("https://board.my-school.org.evil.example/", "https://board.my-school.org"));
        assertFalse(Rules.own("https://board.my-school.org@evil.example/", "https://board.my-school.org"));
        assertFalse(Rules.own("http://board.my-school.org/", "https://board.my-school.org"));
        assertEquals("a b.pdf", Rules.fileName("../a/b.pdf").replaceAll(" +", " "));
        assertEquals("Bright Board", Rules.fileName("///"));
        String longName = Rules.fileName(new String(new char[300]).replace('\0', 'x') + ".brightboard");
        assertTrue(longName.length() <= 120 && longName.endsWith(".brightboard"));
    }
}
