# Collavue: influencer PR demo for BrainADZ

Collavue is a monthly-subscription app for a brand's PR manager who books creators **through influencer and talent agencies**, not one by one. The manager checks and compares agencies by the creators on their rosters, books creators through an agency, and works every WhatsApp message and email from the agency's talent manager in one inbox: linking it to a campaign, reviewing the creator's draft, following up, and recording the published result.

This folder is a **working demo app for iOS and Android**, built with React Native, Expo SDK 58 and TypeScript, so both platforms share one codebase. It opens in the fictional **June Street Café** workspace with three fictional agencies (**Plate & Pixel Talent**, **Northbound Collective** and **Buzzline Influence**, 11 creators between them) and the **Winter Coffee Edit** campaign, with four creators booked through two of them. All accounts are fictional, prices are illustrative, and message delivery is simulated.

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

## Pitch video (powered by BrainADZ Live)

A 4-minute pitch for brands that book creators through influencer agencies (1080p MP4 with soft English subtitles). It covers the problem, the six product areas shown in the app (Today and the inbox, agency checks, campaigns, results, Collavue Guide and loyalty), Studio Pro (paying, every Pro feature unlocking, and the tour through each one), what agencies get, "Powered by BrainADZ Live" and a "Book a free demo" call to action. Everything is in `scripts/pitch/`:

| File | What it holds |
|---|---|
| `narration.json` | The spoken lines, one per scene |
| `scenes.json` | The on-screen text, with cues that make each item appear when the voice reaches it, and the website shown at the end |
| `record-clips.cjs` | Records the app clips shown on the phone |
| `pitch.html` | Draws every scene |
| `render.cjs` | Renders the frames, mixes voice and music, and writes the MP4 and an `.srt` |
| `brainadz-live-logo.png` | The BrainADZ Live logo |

Steps, with `<work>` as any scratch folder:

1. Make the voice:
   ```bash
   python scripts/make-voiceover.py <model-dir> <work>/voice scripts/pitch/narration.json
   ```
2. Serve `dist-preview/roster-demo.html`, then record the app clips:
   ```bash
   node scripts/pitch/record-clips.cjs <url> <work>
   ```
   To redo one clip, add its name, for example `inbox`. Make the voice first: the `pro` clip waits for each phrase of its line, so the app shows each feature as it is named.
3. Check a few frames, then render:
   ```bash
   node scripts/pitch/render.cjs <work> --review
   ```
   ```bash
   node scripts/pitch/render.cjs <work> <work>/Collavue-pitch.mp4
   ```
   The music is made in `<work>/music.wav` if it isn't there already, with `python3` or the Python named in `PYTHON` (it needs numpy, scipy and soundfile). Delete it when the video's length changes.

Each scene lasts as long as its spoken line or its app clip, whichever is longer, and scenes crossfade. To change a line, edit `narration.json`, then remake the voice and render again (and re-record the `pro` clip if its line changed). In `scenes.json`, `proTag` on a scene or `pro: true` on a bullet marks Studio Pro features with a gold tag. On-screen text changes only need a new render.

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

0. **Agencies.** Open the **Agencies** tab.
   - Three agencies, each with its fit for June Street Café: **Plate & Pixel Talent** 95/100 Strong fit, **Northbound Collective** 57 Maybe, **Buzzline Influence** 38 Not a fit. Search "aanya" to see which agency represents her.
   - Open **Plate & Pixel Talent**: the talent manager (Ira Chopra) with WhatsApp and email, the 15% fee and terms, your notes, the roster of four creators with their fit, bookings and messages. On Studio Pro it adds the agency's scorecard.
   - Tap the fit card for **Check an agency**: Collavue reads every creator on the roster and shows who to book (Meher and Sara) and the expected quote. Check **Buzzline** too: Rohan (@thebrewbro) is flagged for bought followers and a betting brand.
   - **Compare agencies** puts all three side by side on fit, followers near the café, flagged creators, fee and past bookings.
   - Tap any creator on a roster for their profile, with **Represented by** the agency.
1. **Aanya's draft (WhatsApp from her agency).**
   - Go to Inbox. Each row shows the agency and who it's about. Open **Plate & Pixel Talent · Ira about Aanya**. Ira's message reads "Aanya’s reel draft is ready." and includes a draft card.
   - Tap **Add to draft review**. One review task is created, attached to that message, and shown in Today.
   - Approve the draft, then tap **Reply on WhatsApp**. The approval reply to Ira is pre-filled. Send it and watch it go from sending to sent to delivered.
2. **Published result.**
   - Today now shows **Add live link for Aanya**. Open it and paste any `https://` link.
   - Optionally type in reach and engagements. They are labelled as entered manually.
   - Open **Campaigns → Winter Coffee Edit → Report**. It now shows 1/4 published, with spend and results.
3. **Kabir's booking (email from Northbound).**
   - Go to Inbox and open **Northbound Collective · Karan about Kabir**. It opens as an email thread, with the subject, sender and recipients.
   - Reply in the **Reply by email** composer.
   - Tap **Set follow-up**. It defaults to "Follow up with Karan about Kabir", Fri, 11 Dec, 10:00 AM. Tap **Add to Today**.
   - Go to Today. Under **Coming up**, tap the follow-up. Karan's original email thread opens.
4. **Book through an agency.** Campaigns → **Winter Coffee Edit** groups the bookings by agency. Tap **Book through an agency**, choose an agency, and pick creators from its roster: each shows its fit, and creators whose followers look bought are flagged. Booking opens the **Booking agreement** with the agency's quote. **Conversations** lists the original threads.
5. **Live arrivals.**
   - Go to Account → Demo controls and tap **Simulate incoming WhatsApp**, then **Simulate incoming email**.
   - Each one shows a banner and raises the unread badge, and is matched to the agency by its contact's number or email, and to the creator it names. Tap the banner to open the message and reply on the same channel.
   - The second email is from an agency you don't have yet (Kettle & Co. Talent): the chat offers **Link to agency** or **Add agency**.
6. **Customer loyalty (Reelo-style).** Tap the **Customer loyalty** card on Today.
   - **Record a bill:** type `9811120456` (Rohan Gupta) and ₹560. The screen shows "This bill earns 560 pts"; save it to open Rohan's page, then **Redeem** a reward.
   - **New customer:** a new mobile number joins with 100 welcome points. A bill under ₹100 earns nothing.
   - **Edit program:** the same four steps as Reelo (type → earning → rewards → review). Switch to **Visit based** or **Cashback**, add a reward level, and save. Points and the cashback wallet are kept apart, so switching never turns points into rupees.
7. **Studio Pro (the premium plan, ₹4,999 a month).** The demo starts on Studio Monthly, where Pro features are shown locked with a short explanation.
   - Go to Account and tap **Upgrade to Studio Pro**. The plan page lists what Pro adds. Tap through to checkout (₹4,999 + GST = ₹5,898.82, simulated), pick UPI, Card or Net banking, and pay.
   - **Payment:** the checkout shows each step the payment goes through (for a card: card details checked → one-time password confirmed → payment received → turning on Studio Pro). Leaving checkout part-way cancels it.
   - **Welcome:** "You’re on Studio Pro" shows the receipt, then unlocks the six Pro features one by one. Tap any unlocked row to open that feature.
   - **Pro tour:** tap **Take the tour**. It opens each feature in your own data, scrolls to it and highlights it, with a bar to go Back, Next or close. Try **Fetch from Instagram** on step 3. Start it again any time from Account → Studio Pro → **Take the tour ›**.
   - Or explore each feature yourself:
     - **Creator codes:** Record a bill for `9811120456` (Rohan, Gold tier, so ₹560 earns 700 pts) and enter code `AANYA10`. The visit counts for Aanya, and a Google review request is queued if that nudge is on.
     - **Footfall:** Campaigns → **Monsoon Chai Week** → Report shows 23 visits and the return on spend per creator.
     - **Scorecards:** Agencies → **Plate & Pixel Talent** shows the agency's scorecard; tap **Sara Ali** on its roster for her on-time rate, cost per engagement and café visits, with "Worth booking again".
     - **Reply assistant:** open **Karan about Kabir** in Inbox. Tap a suggested reply above the composer, or ··· → **Summarise conversation**.
     - **Instagram results and reminders:** after Aanya's post is published, tap **Fetch from Instagram**. On Kabir's deliverable, turn on **Deadline reminders**.
     - **Loyalty Pro:** Customer loyalty → **Loyalty Pro** shows tiers, birthdays this week and customers to win back. Send the offers.
8. **Collavue Guide (AI help, on every plan).** Tap **Ask Guide** at the top of any screen, or a question on the Today card.
   - Ask "How much should I pay a micro creator?" or, in Hinglish, "kya creator ko #ad likhna zaroori hai?". The answer names the guide notes it used, and buttons jump to the right screen.
   - Ask "Which agency is best for us?" (also on the Today card), "Is Buzzline right for us?" or "Compare Plate & Pixel and Northbound": the Guide checks each roster and answers with who to book and fit cards. "Brief me on Plate & Pixel" gives the agency's contact, terms, bookings, spend and next steps.
   - Switch to **For agencies** and ask "What makes a good café reel?". Tap **Send to an agency** and pick Ira about Aanya: the tip lands in the WhatsApp composer, ready to pass on.
   - Ask it anything, like Claude: "Write a caption for our hazelnut cold coffee", "What is Blinkit?", "How does the Instagram algorithm work?". It looks things up on the web when it needs to (you see "Searching the web…" and then the pages it used under **From the web**), and the square **Stop** button ends a long answer.
   - The same help shows up in context: **How do I write a good brief?** on New campaign, **What should I check in a draft?** on draft review, and **What should an agency agreement include?** on the booking agreement.
9. **Guide briefs, learning and auto-replies (every plan).**
   - On Today, tap **Brief me on today**: the work queue, the running campaign's spend and posts, with exact numbers. Tap the follow-up **Brief me on Winter Coffee Edit** (each booking shows its agency), then ask "Write a creator brief for Winter Coffee Edit" and send it to Karan to pass on to Kabir.
   - Ask "Draft a reply": the Guide asks who ("Ira Chopra about Aanya"), then drafts it to the agency in the team's style. **Use this reply** fills the chat.
   - Teach it: type "We never pay more than ₹10,000 for a reel." and "Sign off emails as Priya, June Street Café". Tap 👎 on any answer and write the team's own; ask again and the Guide uses it. Open the 🎓 button to see **What Guide has learned**, with forget buttons.
   - Let it learn by itself: tap **What have you noticed in our data?**. The Guide lists what it worked out from the workspace (which agency gets most of the spend, how much of the quotes is agency fees, on-time posts by agency, what agencies usually quote, the busiest loyalty day, the average bill; on Studio Pro, which creator brings customers in for the least). In 🎓, **How Guide trains itself** shows its self-check on the guide notes and how often the team liked its answers. A question it couldn't answer goes under **Still to learn**; **Study now** looks it up by itself, and the answer waits under **Studied by itself** for **Keep** or **Discard**.
   - Account → **Auto-replies**: switch on. Simulate incoming WhatsApp twice: Ira's request to move Dev's date is held with a note, and Nisha's pitch from Buzzline gets an instant reply asking for their roster with rates, labelled **Auto-reply · Collavue Guide**. Switch to **Draft for me to check** and simulate email twice: the reply to Neha (a new agency) waits in the message box, signed off as Priya.
10. **Check an agency, or one creator, before you book (every plan).**
   - Agencies → **Check an agency** lists the agencies by fit. Under **Check one creator**, type **@delhifoodwalks**: the Guide shows its digging steps, then the report. It has the fit score for June Street Café (92/100, Strong fit) with the reasons, followers and growth, the brands and products they've posted about (paid, gifted or unlabelled), where the audience lives, recent posts, what to check before booking, a suggested offer, and the agency whose roster they're on.
   - Check **@thebrewbro** (on Buzzline's roster): 30/100, Not a fit. A follower spike, generic comments, half the audience outside India and a betting brand all hold it down.
   - **What June Street Café looks for** sets what fit is judged on: what you sell, your cities, customer ages, budget and categories to avoid. Agency checks use it too.
   - Open **Dev Khanna** from Plate & Pixel's roster: **Right for June Street Café?** shows 68/100, Good fit, with checks, because he recently posted for a rival café.
   - In the Guide, tap **Is @delhifoodwalks right for us?** or ask "Compare Aanya and Tara for our brunch launch".

### Demo controls (Account tab)

| Control | What it shows |
|---|---|
| Simulate incoming WhatsApp | Arrivals in this order: Ira at Plate & Pixel about Dev (matched to the agency by her number and to Dev's booking), then Nisha pitching Buzzline Influence, then Ira about Sara. |
| Simulate incoming email | Arrivals in this order: Ira about Sara's story plan, then Neha from Kettle & Co. Talent, an agency you don't have yet (offers **Link to agency** or **Add agency**), then Karan's reply in the Kabir thread. |
| Make the next reply fail | The next reply shows **Not delivered · Retry**. Retry sends the same message without duplicating it. |
| Demo date · Next day | Moves the demo clock forward, so a follow-up becomes due in Today's work queue. |
| Studio Pro features | Switches the workspace between Studio Monthly and Studio Pro without going through checkout. |
| Reset demo | Restores the walkthrough. Demo data otherwise persists between launches. |

Under **Connected channels** you can also disconnect and reconnect the WhatsApp number or the PR mailbox. While a channel is disconnected, replies on it fail with a clear message.

## Collavue Guide and its training notes

Collavue Guide works like Claude inside the app: it answers any question, grounded in the brand's own data, a knowledge base of 47 guide notes, what the team taught it, what it worked out and studied by itself, and the live web. It knows the brand books creators through agencies, so messages, briefs, quotes and agreements go to the agency's contact, about the creator on their roster.

The notes cover influencer basics and trends in India, finding and checking influencer agencies, what agencies charge (commissions of about 10–30%, 20% the usual norm), working with an agency, the first message to an agency, the booking agreement, picking creators from a roster, pricing and barter, briefs and drafts, partnership ads, creator events, a festive content calendar, how Instagram decides reach, India's rules (ASCI disclosure, the 2023 Endorsements Know-hows, the 2026 IT Rules on AI content, the DPDP data protection law, and fake-review rules), tax basics (GST, TDS under section 194R), results, tips to pass on to creators, and how to use Collavue. The notes researched on the web in December 2026 list their sources; the eight newest cover giveaways and contests, UGC, platforms beyond Instagram, regional-language creators, negative comments, ambassador and affiliate programmes, tracking links and codes, and the Google Business Profile.

- **Where the notes live:** Google Drive, in the folder [Collavue Guide · training data](https://drive.google.com/drive/folders/1JHdgn9zOmDCKeu3q5lyiSVBt7ghxr240). There is one Google Doc per note, a "How to train Collavue Guide" doc, and `articles.json`. The same notes are in `knowledge/` here.
- **Training = editing notes.** The AI model is not retrained. The Guide finds the closest notes (English and Hinglish, with synonyms) and answers from them. Add wording people really use to a note's `questions` line to make it easier to find.
- **Rebuilding the app's copy:** after editing, save the notes into `knowledge/` and run `npm run knowledge`. That rewrites `src/knowledge/articles.json`, which the app ships with.
- **Briefs:** questions about the workspace itself ("Brief me on today", "How is Winter Coffee Edit doing?", "Brief me on Plate & Pixel", "How much have we spent with Northbound?", "Brief me on Aanya", "Write a creator brief", "Draft a reply to Karan") are answered from the app's data, so the numbers are exact with or without AI. If something is missing, the Guide asks back with choices.
- **Self-check:** when the app starts, the Guide asks itself every note's sample questions (178 in 47 notes) and learns the wording of any that don't find their own note first (5 today), so they're answered right too (`SELF_CHECK` in `guide.ts`).
- **Learning in each workspace:** the Guide remembers what the team tells it, reuses answers the team teaches (👎) or likes (👍), keeps what it finds on the web for three days (with the pages it used) so the next person gets it at once, and learns the team's reply style (greeting, names, tone, emoji, sign-off) from replies they send. It is all listed, and can be deleted, under **What Guide has learned**. This is memory kept with the workspace, not retraining: the model itself never changes. In the demo it is saved on the device; in production it is stored per workspace on the BrainADZ backend.
- **Learning by itself:** questions it couldn't answer, and ones whose answer got 👎 (with the answer to avoid), go on its study list. Between questions it studies them: with Claude and the web where it can (only once AI has already answered that visit, so it never asks for permission by itself), otherwise the closest note or the web's short answer. What it finds is saved as **Studied by itself** for the team to keep or discard, and reused meanwhile with a note saying so. 👍 on a note opened after a miss teaches it that wording; 👎 drops a saved answer and re-studies the question. It counts 👍 and 👎 and shows how often the team liked its answers.
- **Worked out from the data:** `src/store/insights.ts` works out patterns from the workspace's own records each time, so they keep up as the team works: which agency gets most of the spend, how much of the quotes is agency fees, on-time posts by agency, cheapest footfall per creator and new customers from codes (Studio Pro), engagement for the money, posts on time, what agencies usually quote and the barter share, reply speed, drafts approved first time, the busiest loyalty day, average bill and favourite reward. Each has its evidence and how sure it is, and can be hidden. The Guide answers "What have you noticed?", adds what it noticed to agency, creator, campaign and daily briefs, and gives Claude the ones that bear on a question.
- **Auto-replies:** routine messages from agencies (draft received, kit arrived, a new agency's pitch, hashtag question) get a reply in the team's style, sent or left as a draft. Anything about money, a date change, a problem, the contract, or a specific date is held for a person, with a note in the chat. Every action is logged on the Auto-replies screen.
- **AI answers:** in the shared Claude preview, every real question goes to Claude (greetings and thanks get an instant reply). Claude gets the matching notes, the workspace's data (campaigns, creators, plan), what the team taught it and earlier web finds, and answers like Claude does: any topic, length to fit the question, honest about what it doesn't know. It runs on the model the viewer uses in Claude where the viewer allows that, otherwise Claude's everyday model. While answering it can call page tools: `search_web` and `read_web_page` for the live web, `get_brief` for exact figures, `remember` to save a fact the person states, `check_agency` to check an agency's roster against the business, `research_creator` to look into a creator and judge their fit, and `search_guide_notes`. For questions about agencies, `check_agency` comes right after web search. The first question asks the viewer's permission and uses their Claude account.
- **The live web:** `src/store/web.ts` searches Wikipedia and DuckDuckGo (free, no key) and reads Wikipedia pages and, in the app, other pages. The answer shows the pages it used under **From the web**. The Guide checks once whether the web can be reached; the Claude viewer closes the page's network, so in the shared preview Claude answers from what it already knows and says when something may be out of date. In the native app the web works. Without AI (the native demo), a question no note covers gets the web's short answer when a result clearly matches, with its source. In production the BrainADZ backend gives Claude its own web search tool, which can read any site, and reads the Drive folder directly.
- **Agency checks:** "Is Buzzline right for us?", "Which agency is best for us?", "Compare Plate & Pixel and Northbound", or **Check an agency** on the Agencies tab. `src/store/agencies.ts` researches every creator on the agency's roster (below) and scores the agency out of 100: the best two creators' fit counts most, then the share of the roster that fits you, minus points for creators flagged for bought followers or brands you avoid, and for a fee over 20%, plus your own on-time record with them. It says who to book and the expected quote. With AI, Claude writes the verdict from the check; without AI, the check is the answer. Fit cards for the creators to book sit under it.
- **Creator research:** "Is @handle right for us?", "What brands has Aanya worked with?", a pasted Instagram link, or **Check one creator** under Agencies → Check an agency. `src/store/research.ts` reads the creator's public profile and recent posts. It finds the brands they've posted with from captions (#ad, #collab, #gifted, "use code", "ft. @brand") and the products and categories they promote. It also covers follower growth and spikes, engagement for their size, generic comments, audience cities and ages, a fee estimate, and your own history with them. It then scores fit for the business out of 100: how relevant they are (followers in your cities, posts about what you sell, customer ages) times their quality (engagement, real followers, brand safety, value for money). Hard limits apply: a category the business avoids caps the score at 35, signs of bought followers at 40, and under 15% of followers in your cities at 50. Each point comes with its reason. With AI, Claude writes the verdict from the research (it can also call `research_creator` itself, for example to compare two creators), and the fit card sits under the answer. Without AI, the report itself is the answer. The demo has public profiles for 11 fictional sample creators, labelled as sample data. In production, the BrainADZ backend reads any public Instagram professional account through Instagram's Business Discovery API (followers, posts, captions, likes and comments). Audience cities and ages come from Instagram Insights once a creator connects their account.

## What is real and what is simulated

| Real in the demo | Simulated |
|---|---|
| All screens and flows, on iOS and Android | WhatsApp and Gmail delivery (no provider is called) |
| Matching a message to an agency by its contact's phone number or email, and to the creator it names | Payment at checkout (nothing is charged) |
| One review task per draft, follow-ups by due date, campaign spend | Sign-in to Google and Meta when you reconnect a channel |
| Data saved on the device between launches | Creator draft and post links (fictional) |
| Sign-in screen, field checks, staying signed in, sign out | Password check and Google sign-in (any team member's email works) |
| Studio Pro locks, upgrade and downgrade | Instagram results (worked out from the creator's follower count) |
| Creator codes, footfall, scorecards, loyalty tiers and win-back counts | Reply assistant (rules on the latest message; production uses an AI model) |
| Collavue Guide search over the 47 guide notes, its self-check, study list and insights from the data, sources, actions, Send to an agency | Collavue Guide AI answers in the native demo app (the shared Claude preview uses Claude; production uses the BrainADZ backend) |
| Guide web lookups (Wikipedia and DuckDuckGo) in the app, with sources | Live web search inside the shared Claude preview (the viewer blocks the page's network) |
| Guide briefs from the workspace data, memory, taught and liked answers, reply style | Auto-reply delivery (same simulated WhatsApp and email as manual replies) |
| Auto-reply rules, the money and dates safety check, draft mode, activity log | |
| Agency checks and comparison from their rosters, booking through an agency, agency scorecards | Agencies, their contacts, fees and rosters (3 fictional sample agencies) |
| Creator research: brands and products found from captions, follower checks, fit score with reasons, suggested offer, what the business looks for | Creators' public profiles, posts and audiences (11 fictional sample creators; production reads Instagram) |
| | Birthday, win-back, review and reminder WhatsApp messages (logged, not sent) |

The creator portraits and café photos are placeholders taken from the design mockups. Replace them with licensed images before any public release.

## Project layout

```
src/app/            screens (Expo Router: one file per screen)
  login.tsx         sign-in (shown until someone signs in)
  (app)/            everything behind sign-in
    (tabs)/         Today, Agencies, Campaigns, Inbox, Account
    conversation/   WhatsApp chat or email thread
    review/         draft review
    followup/       set follow-up
    link/           link a conversation to an agency, the creator it's about, and a campaign
    agency/         agency profile, agency check, compare agencies, add agency
    creator/        creator profile (with the agency that represents them), add a creator to a roster
    campaign/       new campaign, campaign detail, book through an agency, PR kits, report
    collab/         one creator in one campaign: workflow, agreement, kit tracking
    channels.tsx    connected channels
    subscribe.tsx   simulated checkout (Studio Monthly or Studio Pro)
    pro.tsx         Studio Pro plan page
    pro-welcome.tsx after paying for Studio Pro: receipt, features unlocking, start the tour
    guide/          Collavue Guide chat, and What Guide has learned
    research/       Check an agency or one creator, a creator's research report, what the business looks for
    auto-replies.tsx  auto-reply settings and activity
    loyalty/        customer loyalty: home, setup steps (edit/types…), record a bill, customers
src/store/          data types, seed walkthrough, selectors, loyalty rules, state and simulated delivery,
                    Collavue Guide search and chat (guide.ts, guideChat.ts), briefs (briefs.ts),
                    learning and self-study (learning.ts), insights from the data (insights.ts),
                    suggested and auto-replies (assistant.ts),
                    creator research and fit (research.ts) with sample public profiles (profiles.ts),
                    agency checks and comparison (agencies.ts)
knowledge/          Collavue Guide notes, one Markdown file each (also kept in Google Drive)
src/knowledge/      articles.json, built from knowledge/ by `npm run knowledge`
src/components/     shared UI (header, tab bar, buttons, dialogs); brand.tsx draws the logo;
                    tour.tsx runs the Studio Pro tour
src/lib/            Indian number and date formatting, images
scripts/pitch/      the pitch video: narration, on-screen text, clip recorder and renderer
assets/             app icons (icon.png, android-icon-*.png, favicon.png) and splash-icon.png
assets/images/      logo.png (full logo), logo-mark.png and logo-word.png (header), demo photos
```

### Brand

The app's colours come from the logo: navy text like the wordmark, indigo buttons and links like the people in the mark, the logo's blue for badges and highlights, and its blue → indigo → violet gradient on brand surfaces (all tokens are in `src/theme.ts`). Studio Pro keeps its gold so the paid plan stands out.

The phone icon (iOS, Android and the web favicon) comes from the dark Collavue app icon. The logo inside the app, on sign-in, in the header and on the loading screen, comes from the light Collavue logo, cut out on a transparent background. Both logo files are meant for light screens.

Only the name people see changed from Roster to Collavue. The internal identifiers are unchanged: the app ID `com.brainadz.roster`, the link scheme `roster://`, the `roster/` folder and the saved-data key. Change the app ID before the first store release if the listing should read Collavue, because it can't be changed once the app is published.

Check types with `npm run typecheck`.
