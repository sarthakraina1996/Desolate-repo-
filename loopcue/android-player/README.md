# LoopCue Android Lite player

The display player for Android signage boxes and TV sticks. It targets **Lite hardware:
512 MB RAM and 2 GB storage, Android 5.0 (API 21) or newer**. It speaks the same player
protocol as the browser player at `/player` (`loopcue/server/routes/player.js`).

## What it does

| Area | How |
| --- | --- |
| Registration | Measures RAM, storage, resolution and H.264 decode limits (`Device.kt`) and sends them; the server assigns the Lite, Standard or Pro tier and prepares content to match. |
| Pairing | Shows an expiring 6-character code and a QR code. The phone app scans it, or someone types the code in. |
| Downloads | Resumable: partial files are kept as `.part` and continued with HTTP `Range`. Every file is checked against its SHA-256 before it is used (`Api.kt`). |
| Version switch | Atomic: a new manifest replaces the active one by a file rename only after **every** file is saved (`Store.activate`). Until then the old version keeps playing. |
| Offline | Plays from the saved manifest with no network. The schedule (overrides, dayparts, play now, evergreen fallback) is evaluated on the device (`Schedule.kt`, a port of `shared/schedule.js`). |
| Proof of play | One event per showing, in a bounded on-disk queue (newest 2,000), sent with each report and removed only after the server confirms it. |
| Memory | Images are decoded at screen size in RGB_565, one video stream at a time, and no support libraries. The only dependency is ZXing core, for the QR code. |
| Remote commands | Identify (name, code and a QR for phone targeting), capture, re-sync (re-checks every file) and restart. |
| Power cuts | Starts on boot (`BootReceiver`), and can also be set as the home app. |

## Build

You need Android Studio, or the Android SDK with JDK 17.

```bash
cd loopcue/android-player
gradle wrapper --gradle-version 8.10.2   # once, to create ./gradlew
./gradlew assembleRelease -PloopcueServer=https://your-loopcue-server.example.com
```

The APK is written to `app/build/outputs/apk/release/`. Sign it with your release key before
installing it on devices.

`Schedule.kt` and `Manifest.kt` contain no Android code, so their unit tests also run on a
plain JVM: `./gradlew test`.

## Status

The APK has not been built or run on physical hardware in this repository. The schedule and
manifest logic is covered by JVM unit tests. The full protocol is exercised end to end by the
browser player and the server tests. Release demo 2 (a physical 512 MB box) needs a device.
