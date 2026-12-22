// A minimal stand-in for the AndroidX test hook of this name, which Robolectric expects and
// Bright Board does not use. Test code only; never in the app.
package androidx.test.runner.lifecycle;

public final class ActivityLifecycleMonitorRegistry {
    public static void registerInstance(ActivityLifecycleMonitor m) { }
}
