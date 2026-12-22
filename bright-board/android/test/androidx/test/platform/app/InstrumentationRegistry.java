// A minimal stand-in for the AndroidX test hook of this name, which Robolectric expects and
// Bright Board does not use. Test code only; never in the app.
package androidx.test.platform.app;

public final class InstrumentationRegistry {
    private static android.app.Instrumentation now;

    public static void registerInstance(android.app.Instrumentation i, android.os.Bundle b) { now = i; }

    public static android.app.Instrumentation getInstrumentation() { return now; }
}
