package live.brainadz.brightboard;

import java.net.URI;
import java.util.Locale;

/** The app's decisions, kept apart from Android so that they can be tested anywhere. */
final class Rules {
    private Rules() {}

    /** The address the bundled pages are served under. Google keeps this name for that use: it leads nowhere on the internet. */
    static final String HOST = "appassets.androidplatform.net";
    static final String LOCAL = "https://" + HOST;

    static final String CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; "
            + "connect-src 'self' blob: data:; frame-src 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

    /** A short side under 480 is always a phone. Up to 600 it may be a classroom panel, so there a telephone decides. */
    static boolean phone(int smallestWidthDp, boolean telephone) {
        return smallestWidthDp > 0 && (smallestWidthDp < 480 || (smallestWidthDp < 600 && telephone));
    }

    /** The bundled file for a path, or null. Paths without an extension are pages. */
    static String asset(String path) {
        if (path == null || path.isEmpty() || path.equals("/")) return "index.html";
        if (path.contains("..") || path.contains("\\") || path.indexOf('\0') >= 0 || !path.startsWith("/")) return null;
        String name = path.substring(path.lastIndexOf('/') + 1);
        return name.indexOf('.') < 0 ? "index.html" : path.substring(1);
    }

    static String mime(String file) {
        String ext = file.substring(file.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "wasm": return "application/wasm"; // WebAssembly refuses to stream any other type
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }

    /** scheme://host[:port] in small letters, or null for anything that is not a plain https address. */
    static String origin(String url) {
        try {
            URI u = new URI(url);
            if (u.getHost() == null || u.getRawUserInfo() != null || !"https".equalsIgnoreCase(u.getScheme())) return null;
            int port = u.getPort();
            return "https://" + u.getHost().toLowerCase(Locale.ROOT) + (port < 0 || port == 443 ? "" : ":" + port);
        } catch (Exception e) {
            return null;
        }
    }

    /** What someone typed as their organisation's address, as an origin; null if it cannot be one. */
    static String server(String typed) {
        String t = typed == null ? "" : typed.trim();
        if (t.isEmpty() || t.matches("(?i)http://.*")) return null;
        String o = origin(t.contains("://") ? t : "https://" + t);
        return o == null || o.equals(LOCAL) ? null : o;
    }

    /** Whether a page may use the camera, stay in the window and so on: only the one this app opened. */
    static boolean own(String url, String home) {
        String o = origin(url);
        return o != null && o.equals(home);
    }

    /** Links that may be handed to another app. Never intent:, file: or content:. */
    static boolean outside(String url) {
        return url != null && url.matches("(?is)(https?://|mailto:|tel:).+");
    }

    static String fileName(String wanted) {
        String n = wanted == null ? "" : wanted.replaceAll("[\\p{Cntrl}/\\\\:*?\"<>|]+", " ").replaceAll("^[. ]+", "").trim();
        if (n.length() > 120) {
            int dot = n.lastIndexOf('.');
            String ext = dot > 0 && n.length() - dot <= 14 ? n.substring(dot) : "";
            n = n.substring(0, 120 - ext.length()).trim() + ext;
        }
        return n.isEmpty() ? "Bright Board" : n;
    }
}
