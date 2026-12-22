// A minimal stand-in for the AndroidX test hook of this name, which Robolectric expects and
// Bright Board does not use. Test code only; never in the app.
package androidx.test.runner.intent;

public interface IntentStubber {
    android.app.Instrumentation.ActivityResult getActivityResultForIntent(android.content.Intent i);
}
