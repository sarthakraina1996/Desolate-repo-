# Roster: influencer PR demo for BrainADZ

Roster is a monthly-subscription app for a brand's PR manager. A creator's WhatsApp message or email arrives in one inbox. The manager links it to a campaign, reviews the creator's draft, follows up, and records the published result.

This folder is a **working demo app for iOS and Android**, built with React Native, Expo SDK 58 and TypeScript, so both platforms share one codebase. It opens in the fictional **June Street Café** workspace with the **Winter Coffee Edit** campaign and four creators. All accounts are fictional and message delivery is simulated.

The production scope and budget are in [PRODUCTION-PLAN.md](PRODUCTION-PLAN.md).

## Run it on a phone

You need Node.js 22 or newer.

```bash
cd roster
npm install
npx expo start
```

- **iPhone:** install **Expo Go** from the App Store, then scan the QR code with the Camera app.
- **Android:** install **Expo Go** from Google Play, then scan the QR code from inside Expo Go.

The phone and the computer must be on the same Wi-Fi network. If they are not, run `npx expo start --tunnel` instead. The Expo Go version must support Expo SDK 58.

To try it in a browser, run `npx expo start --web`.

To make one shareable file that opens in any browser, run `npm run preview:web`. It writes `dist-preview/roster-demo.html`, with everything inlined. On a laptop the app sits in a phone frame, with the presenter steps alongside.

## Demo video with voiceover and music

The walkthrough video (1080p MP4, about 3 minutes) is recorded from that preview file. It has captions, a dot on every tap, and an optional British English voiceover and background music.

1. **Voice (optional).** The narration lines are in `scripts/demo-narration.json`. Generate one clip per scene with the Kokoro neural voice:
   ```bash
   pip install kokoro-onnx soundfile
   ```
   ```bash
   python scripts/make-voiceover.py <model-dir> <voice-dir>
   ```
   `<model-dir>` holds `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the Hugging Face repository `fastrtc/kokoro-onnx`. The voice is `bf_emma`; `bm_george` is a male British alternative.
2. **Music (optional).** `scripts/make-music.py` composes an original, upbeat launch-style track (112 BPM, D major) entirely in code, so there's nothing to license:
   ```bash
   pip install numpy scipy soundfile
   ```
   ```bash
   python scripts/make-music.py <music.wav> 200
   ```
3. **Record.** Serve `dist-preview/roster-demo.html`, then:
   ```bash
   npm run video -- <url> <out.mp4> <voice-dir> <music.wav>
   ```
   - Leave out the last two arguments for a captions-only video, or pass `-` as `<voice-dir>` for music without a voice.
   - Each scene lasts as long as its spoken line.
   - The music fades in, dips under the voice and fades out at the end, and the mix is levelled to about −16 LUFS.
   - This needs Playwright with Chromium, and ffmpeg.

## Install it without Expo Go

Use EAS Build, Expo's cloud build service. It needs a free Expo account.

```bash
npx eas-cli@latest build --profile preview --platform android
```

This produces an `.apk` link that installs on any Android phone.

```bash
npx eas-cli@latest build --profile preview --platform ios
```

For iPhone you need an Apple Developer account (USD 99 a year), with each test iPhone registered for internal distribution. Alternatively, use the `production` profile and share the build through TestFlight.

## Five-minute presenter script

The app opens on the **sign-in** screen. Tap **Fill in** on the demo line, then **Sign in**. The demo account is `priya@junestreetcafe.in`, and any password with 6 or more characters works. **Continue with Google** offers the workspace's two team members. An email that isn't on the team shows an error. Account → **Sign out** returns to sign-in; your demo data stays on the device.

After sign-in, the demo opens on **Today**, Wed 9 Dec 2026, 10:24 am (a demo clock, so the story always lines up). **Inbox** shows a badge with 2 unread.

1. **Aanya's draft (WhatsApp).**
   - Go to Inbox and open **Aanya Shah**. Her message reads "My reel draft is ready." and includes a draft card.
   - Tap **Add to draft review**. One review task is created, attached to that message, and shown in Today.
   - Approve the draft, then tap **Reply to Aanya on WhatsApp**. The approval reply is pre-filled. Send it and watch it go from sending to sent to delivered.
2. **Published result.**
   - Today now shows **Add live link for Aanya**. Open it and paste any `https://` link.
   - Optionally type in reach and engagements. They are labelled as entered manually.
   - Open **Campaigns → Winter Coffee Edit → Report**. It now shows 1/4 published, with spend and results.
3. **Kabir's email.**
   - Go to Inbox and open **Kabir Mehta**. It opens as an email thread, with the subject, sender and recipients.
   - Reply in the **Reply by email** composer.
   - Tap **Set follow-up**. It defaults to Fri, 11 Dec, 10:00 AM. Tap **Add to Today**.
   - Go to Today. Under **Coming up**, tap the follow-up. Kabir's original email thread opens.
4. **Reopen from the campaign.** Campaign → **Conversations** lists both original conversations.
5. **Live arrivals.**
   - Go to Account → Demo controls and tap **Simulate incoming WhatsApp**, then **Simulate incoming email**.
   - Each one shows a banner and raises the unread badge. Tap the banner to open the message and reply on the same channel.
6. **Customer loyalty (Reelo-style).** Tap the **Customer loyalty** card on Today.
   - **Record a bill:** type `9811120456` (Rohan Gupta) and ₹560. The screen shows "This bill earns 560 pts"; save it to open Rohan's page, then **Redeem** a reward.
   - **New customer:** a new mobile number joins with 100 welcome points. A bill under ₹100 earns nothing.
   - **Edit program:** the same four steps as Reelo (type → earning → rewards → review). Switch to **Visit based** or **Cashback**, add a reward level, and save. Points and the cashback wallet are kept apart, so switching never turns points into rupees.
7. **Studio Pro (the premium plan, ₹4,999 a month).** The demo starts on Studio Monthly, where Pro features are shown locked with a short explanation.
   - Go to Account and tap **Upgrade to Studio Pro**. The plan page lists what Pro adds. Tap through to checkout (₹4,999 + GST = ₹5,898.82, simulated) and pay.
   - **Creator codes:** Record a bill for `9811120456` (Rohan, Gold tier, so ₹560 earns 700 pts) and enter code `AANYA10`. The visit counts for Aanya, and a Google review request is queued if that nudge is on.
   - **Footfall:** Campaigns → **Monsoon Chai Week** → Report shows 23 visits and the return on spend per creator.
   - **Scorecard:** Creators → **Sara Ali** shows on-time rate, cost per engagement and café visits, with "Worth booking again".
   - **Reply assistant:** open **Kabir Mehta** in Inbox. Tap a suggested reply above the composer, or ··· → **Summarise conversation**.
   - **Instagram results and reminders:** after Aanya's post is published, tap **Fetch from Instagram**. On Kabir's deliverable, turn on **Deadline reminders**.
   - **Loyalty Pro:** Customer loyalty → **Loyalty Pro** shows tiers, birthdays this week and customers to win back. Send the offers.

### Demo controls (Account tab)

| Control | What it shows |
|---|---|
| Simulate incoming WhatsApp | Arrivals in this order: Dev Khanna (a known creator, auto-linked to his campaign), then an unknown number (offers **Link to creator** or **Create creator**), then Sara Ali. |
| Simulate incoming email | Arrivals in this order: Sara Ali, then an unknown sender, then a reply in Kabir's existing thread. |
| Make the next reply fail | The next reply shows **Not delivered · Retry**. Retry sends the same message without duplicating it. |
| Demo date · Next day | Moves the demo clock forward, so a follow-up becomes due in Today's work queue. |
| Studio Pro features | Switches the workspace between Studio Monthly and Studio Pro without going through checkout. |
| Reset demo | Restores the walkthrough. Demo data otherwise persists between launches. |

Under **Connected channels** you can also disconnect and reconnect the WhatsApp number or the PR mailbox. While a channel is disconnected, replies on it fail with a clear message.

## What is real and what is simulated

| Real in the demo | Simulated |
|---|---|
| All screens and flows, on iOS and Android | WhatsApp and Gmail delivery (no provider is called) |
| Matching a message to a creator by saved phone number or email | Payment at checkout (nothing is charged) |
| One review task per draft, follow-ups by due date, campaign spend | Sign-in to Google and Meta when you reconnect a channel |
| Data saved on the device between launches | Creator draft and post links (fictional) |
| Sign-in screen, field checks, staying signed in, sign out | Password check and Google sign-in (any team member's email works) |
| Studio Pro locks, upgrade and downgrade | Instagram results (worked out from the creator's follower count) |
| Creator codes, footfall, scorecards, loyalty tiers and win-back counts | Reply assistant (rules on the latest message; production uses an AI model) |
| | Birthday, win-back, review and reminder WhatsApp messages (logged, not sent) |

The creator portraits and café photos are placeholders taken from the design mockups. Replace them with licensed images before any public release.

## Project layout

```
src/app/            screens (Expo Router: one file per screen)
  login.tsx         sign-in (shown until someone signs in)
  (app)/            everything behind sign-in
    (tabs)/         Today, Creators, Campaigns, Inbox, Account
    conversation/   WhatsApp chat or email thread
    review/         draft review
    followup/       set follow-up
    link/           link a conversation to a creator and campaign
    creator/        creator profile, add creator
    campaign/       new campaign, campaign detail, choose creators, PR kits, report
    collab/         one creator in one campaign: workflow, agreement, kit tracking
    channels.tsx    connected channels
    subscribe.tsx   simulated checkout (Studio Monthly or Studio Pro)
    pro.tsx         Studio Pro plan page
    loyalty/        customer loyalty: home, setup steps (edit/types…), record a bill, customers
src/store/          data types, seed walkthrough, selectors, loyalty rules, state and simulated delivery
src/components/     shared UI (header, tab bar, buttons, dialogs)
src/lib/            Indian number and date formatting, images
```

Check types with `npm run typecheck`.
