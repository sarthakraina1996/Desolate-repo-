// A minimal stand-in for the AndroidX test hook of this name, which Robolectric expects and
// Bright Board does not use. Test code only; never in the app.
package androidx.test.internal.runner.lifecycle;

public final class ActivityLifecycleMonitorImpl implements androidx.test.runner.lifecycle.ActivityLifecycleMonitor {
    public void signalLifecycleChange(androidx.test.runner.lifecycle.Stage s, android.app.Activity a) { }
}
