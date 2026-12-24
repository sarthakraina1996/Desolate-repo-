# Google Play and EDLA panels

**EDLA is not a certificate for an app.** It is Google's Enterprise Devices Licensing Agreement: a licence for the
maker of a panel to ship it with Google Play and Google's services. Bright Board cannot hold it. What makes it
welcome on an EDLA panel is being installable from Google Play and meeting Google's rules for large screens. This
page says which of those the app meets, how that was checked, and what only a person at BrainADZ Live can do.

## What BrainADZ Live has to do

| Step | Why the app cannot do it |
|---|---|
| Open a Play Console account for the organisation, with its identity checked | It is a contract, and has a fee |
| Make the signing key, keep it outside this repository, and build with it (`android/build.js`) | An app is updated only by the same key. The builds here use a throw-away test key |
| Put the privacy notice at a public address, reviewed by a lawyer (`docs/privacy.md` is the starting point) | Play asks for the address |
| Fill in Data safety, App access, Content rating and Target audience | They are declarations by the publisher. If children are in the target audience, Google's Families rules apply as well |
| Run the closed test that Play asks for, and the device checklist on real panels | No real device has been tried |
| Ask panel makers to try it, or to preinstall it | Each maker decides what goes on its own EDLA panels |

Facts for the Data safety form, for the app alone (no organisation connected): boards stay on the device, nothing is
collected or shared, there are no ads, analytics or Google services in it. Connected to an organisation's server, that
server keeps what `docs/data-map.md` lists, over https, and a person can ask for it to be erased.

## Google's technical rules

| Rule | State | Checked by |
|---|---|---|
| Target API 36 (new apps and updates since 31 August 2026) | Met; Android 11 (API 30) and later | The manifest inside the built bundle |
| An app bundle (.aab), not an .apk | Built, validated by Google's bundletool, and turned into a package again | `android/build.js` with `BB_BUNDLETOOL` |
| 64-bit, and 16 KB memory pages | Nothing to meet: there is no native code in it | List of files in the package |
| Only the permissions it needs | Internet, camera, microphone. The last two are asked for when used, and can be refused | `android/test.js` |
| No unencrypted connections | Refused, by the system setting and by the app | `android/test.js` |
| Back on Android 16 | The new way of telling the app is used from Android 13; the old one before | `android/test.js` on 11, 15 and 16 |
| Edge to edge | The board fills the screen; bars, cut-outs and the keyboard push it aside | Code, not seen on a device |
| Icon that takes the wallpaper's colours, and a banner for TV-style home screens | Present | The built package |

## Google's list for large screens

From the [adaptive app quality guidelines](https://developer.android.com/docs/quality-guidelines/adaptive-app-quality).
"Browser" means tested automatically in Chromium, the engine of Android's own WebView, at that window size; it is not a
test on a tablet.

| Guideline | State | Checked by |
|---|---|---|
| Fills the window, never letterboxed, any orientation (tier 3) | Met by design: no fixed orientation or shape | `android/test.js`, browser from 600 × 960 to 3840 × 2160 |
| Keeps its state when turned, folded or resized | The page is never reloaded; if Android closes the app, the same page opens again | `android/test.js` |
| Works beside another app | Layouts from 600 wide; narrower, the board asks for more room | Browser |
| Gives up the camera and microphone to the app in front | Left to Android; not tried | – |
| Keyboard, mouse and trackpad: type, click, select, scroll (tier 3) | Met | Browser |
| Pen: draw, erase with its other end, pressure, palm (stylus, tier 1) | Built; needs real pens | Browser with stand-in pens; `docs/device-checklist.md`, part P |
| Writing by hand into a text field | Android 14 does this in its own fields; in a WebView it depends on its version. Not tried | – |
| Layouts for each size; dialogs and buttons not full width (tier 2) | Met | Browser |
| Touch targets of 48 dp (tier 2) | Met: no smaller target found | Every browser suite, by rule |
| Keys: Tab and arrows, undo, redo, copy, paste, Escape, Enter to send (tier 2) | Met | `e2e/m5-keyboard.js` |
| Zoom with Ctrl and the wheel, or a pinch (tier 2) | Met on boards | Browser |
| Right-click opens a menu (tier 2) | On the board it opens B. Elsewhere every menu has its button | `e2e/m6-simple.js` |
| Shows that something can be pressed when the mouse is over it (tier 2) | Met | Style rules |

Building the bundle, with the tools named in `android/build.js`:

```bash
BB_BUNDLETOOL=bundletool.jar npm run package:android
```
