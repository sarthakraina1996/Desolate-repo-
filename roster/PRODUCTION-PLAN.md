# Collavue: production scope and budget

This plan turns the Collavue demo into a production app for iOS and Android. It keeps three kinds of money separate:

1. **Development:** a one-time build cost.
2. **Operating costs:** recurring, paid to providers.
3. **The client's subscription price:** what each brand pays to use Collavue.

## Summary

| | Amount |
|---|---|
| Core production MVP (development) | **₹70,000** |
| Live WhatsApp and Gmail add-on, itemised below, approved separately | ₹19,000 |
| Customer loyalty module (Reelo-style), added at the client's request, itemised below | ₹22,000 |
| Everything together | **₹1,11,000**, above the ₹90,000 ceiling |
| **To stay under ₹90,000** | Choose one of the two phasings in [Fitting the ceiling](#fitting-the-₹90000-ceiling) |
| **Client offer, budget under ₹1 lakh** | **₹99,000 Complete Collavue** bundle: everything except the customer balance page (L5, ₹4,000, later). That is a ₹1,07,000 list price, less ₹5,000 of shared work and a ₹3,000 discount for the full scope. Also offered: ₹89,000 (PR app only) and ₹85,000 (loyalty first). |
| Collavue Guide, AI help on every plan: answers, briefs, learning and auto-replies, itemised below | ₹35,000, optional, can join phase 1 or phase 2 (₹18,000 for answers only, G1–G4) |
| Recurring operating costs | Separate; see [Operating costs](#operating-costs-recurring) |
| Suggested client price | ₹2,499 per brand workspace per month (illustrative, configurable) |

**Approach.** One React Native (Expo) codebase produces the native iOS and Android apps. This is how the demo is built, so the screens carry straight over. Building two separate native apps (Swift and Kotlin) would roughly double the app work and cannot fit this budget.

**Assumptions:**
- One developer, with QA, over about six weeks for the core and two more weeks for live channels.
- The screens follow the approved demo.
- The client provides brand assets, store accounts and provider accounts (see [Dependencies](#dependencies-the-client-arranges)).

## Core production MVP: ₹70,000

| # | Work | ₹ |
|---|---|---|
| 1 | Production app from the demo screens: polish, loading, empty and error states, accessibility, real data instead of on-device demo data | 8,000 |
| 2 | Backend and database: brand workspaces, team sign-in, roles, secure API, per-workspace data separation | 14,000 |
| 3 | Agencies and their creator rosters: add, search, filter, agency profile with contact, fee and terms, roster, private notes, booking history, linked messages; compare agencies side by side | 5,000 |
| 4 | Campaigns: brief, budget, dates, creators booked through their agency, agreements per booking, workflow from Shortlisted to Published, draft review, published URL | 12,000 |
| 5 | PR kits (dispatch and delivery, gift and courier costs) and campaign report (spend, posts, manually entered reach and engagements) | 5,000 |
| 6 | Today work queue, follow-ups by due date, push notifications | 6,000 |
| 7 | Inbox core: conversation storage, email threading, matching by phone or email to an agency contact, Link to agency / Create agency, which creator a thread is about, private notes, unread / sending / sent / failed states, retry without duplicates, a duplicate-safe message intake endpoint, tested against a simulated provider | 10,000 |
| 8 | Account and subscription state: plan, trial, renewal, cancellation date, locking features when a plan lapses | 4,000 |
| 9 | Testing on real iPhones and Android phones, App Store and Play Store submission | 6,000 |
| | **Total** | **70,000** |

With the core alone, the inbox works end to end against the simulated provider. Connecting a real WhatsApp number and a real mailbox is the add-on below.

## Add-on: live WhatsApp and email, ₹19,000 (approve before committing)

| # | Work | ₹ |
|---|---|---|
| A1 | **WhatsApp Business** through Meta's WhatsApp Business Platform (Cloud API), directly or through a Business Solution Provider. Covers: receiving messages by webhook with signature checks; ignoring duplicate events by provider message ID; delivery and read receipts; the 24-hour reply window (outside it, only pre-approved template messages can be sent, and Collavue says so in the composer); media links; disconnect and reconnect. | 10,000 |
| A2 | **Gmail / Google Workspace PR mailbox.** Covers: Google sign-in and consent; token refresh and revoked access; new-mail notifications (push, or polling as a fallback); keeping replies in the original thread with the same subject; Google's sending limits; disconnect and reconnect. | 9,000 |
| | **Total** | **19,000** |

Both rest on the same rules, which the demo already models:
- One WhatsApp number and one mailbox per brand workspace.
- Every reply goes out on the channel it came in on.
- The same provider event arriving twice is stored once.
- A retry re-sends the same message with the same ID, so the agency never gets two copies.

### Gmail risk to settle first

Reading and modifying Gmail through Google's API uses **restricted** permission scopes. For an app used by many outside brands, Google requires app verification, and where restricted data is handled on servers, an **annual third-party security assessment**. That assessment is paid separately to the assessor and can cost more than item A2 itself.

Before committing to A2, choose one of these:

- **(a) Accept the Google review.** It adds time and an annual fee.
- **(b) Forwarding-based mailbox.** The brand's PR mailbox auto-forwards to a Collavue address, and replies go out through a sending service from the brand's verified domain. No Gmail scopes are needed. The trade-off is weaker threading with the original mailbox.
- **(c) Google Workspace admin approval.** The brand's Workspace administrator grants Collavue access for their own domain.

Confirm the requirements against Google's current policy at that point. Options (b) and (c) may change the A2 estimate.

## Add-on: customer loyalty, ₹22,000 (added at the client's request)

The client asked for loyalty like Reelo's: the brand picks **points based**, **visit based** or **cashback**, sets earning rules and reward levels, then rewards its own customers at the counter. The demo includes all of this under Today → Customer loyalty, at the same `/loyalty/edit/types` path Reelo uses.

| # | Work | ₹ |
|---|---|---|
| L1 | Program setup: type, earning rules, reward levels, review, pause and resume | 5,000 |
| L2 | Customer records and the counter flow: find by mobile number, enrol, record a bill, redeem a reward or cashback, history | 7,000 |
| L3 | Loyalty dashboard: members, points or cashback issued, rewards redeemed, repeat-visit rate | 3,000 |
| L4 | WhatsApp updates to customers (welcome, points earned, reward unlocked) through approved templates. Needs A1. | 3,000 |
| L5 | Customer-facing balance page on the web (mobile number and OTP) | 4,000 |
| | **Total** | **22,000** |

In the demo the café types each bill into the app. Importing bills automatically from the billing software (POS) is a separate integration, quoted per POS provider; see the dependency table.

## Fitting the ₹90,000 ceiling

| Phasing | Phase 1 (development) | Moves to phase 2 |
|---|---|---|
| **A. Loyalty first** | Core ₹70,000 + loyalty L1–L3 ₹15,000 = **₹85,000** | Live WhatsApp and Gmail (₹19,000), then loyalty L4–L5 (₹7,000) |
| **B. Live inbox first** | Core ₹70,000 + live WhatsApp and Gmail ₹19,000 = **₹89,000** | Customer loyalty (₹22,000) |

Phasing A gives the client the Reelo-style loyalty they asked for straight away. The inbox stays on the simulated provider until phase 2. Phasing B makes the influencer PR inbox fully live first. L4 needs live WhatsApp, so under A it moves with A1.

## Phase 2: Studio Pro, ₹65,000 (optional premium plan)

Studio Pro is a second plan that brands buy at ₹4,999 a month, next to Studio Monthly at ₹2,499. It answers the question brands ask after a campaign: which agencies and creators actually brought customers in? Every item below works in the demo (Account → **Upgrade to Studio Pro**, or the **Studio Pro features** demo control). It is built after the phase 1 launch, at the same day rate.

| # | Work | Days | ₹ |
|---|---|---|---|
| P1 | Pro plan, upgrade and downgrade, and locked Pro features on Studio Monthly | 2 | 4,000 |
| P2 | Creator codes: one per creator per campaign, entered with a bill; footfall, new customers and bill value per creator in the campaign report | 5 | 11,000 |
| P3 | Agency and creator scorecards: on-time rate, cost per engagement, café visits and bills from the code, across campaigns | 3 | 6,000 |
| P4 | Deadline reminders to agencies on WhatsApp, two days before and on the day. Needs A1. | 1 | 3,000 |
| P5 | Results from Instagram: creators connect their professional account; reach and engagements are fetched for the published post. Needs Meta app review. | 5 | 12,000 |
| P6 | Reply assistant: suggested replies and thread summaries from a hosted AI model. A person always sends. | 6 | 14,000 |
| P7 | Loyalty Pro: Silver, Gold and Platinum tiers, birthday rewards, win-back offers, Google review requests. Needs A1 for sending. | 7 | 15,000 |
| | **Total** | **29** | **65,000** |

It can be split into **step A, prove results** (P1–P4, ₹24,000) and **step B, automate** (P5–P7, ₹41,000). Each extra brand on Pro brings in ₹2,500 a month over Studio Monthly, so 10 brands on Pro cover phase 2 in about 3 months.

New running costs: AI model usage per request (estimated under ₹500 a month for a typical brand), and Meta's per-message charge for birthday, win-back, review and reminder templates. Instagram's API has no fee, but Meta's app review takes calendar time, so start it at the beginning of phase 2.

Planned after Studio Pro, not priced yet: inviting many creators at once, e-signed agreements, UPI payouts with TDS, branded PDF reports, Instagram DMs in the inbox, team roles and approvals, and more than one outlet per brand.

## Add-on: Collavue Guide, ₹35,000 (AI help on every plan)

Collavue Guide is a help assistant for brand teams that book creators through influencer agencies. It is included in Studio Monthly and Studio Pro. It answers from guide notes kept in Google Drive ([Collavue Guide · training data](https://drive.google.com/drive/folders/1JHdgn9zOmDCKeu3q5lyiSVBt7ghxr240)), so BrainADZ can improve it by editing docs, without an app update. It also checks and compares agencies, briefs the team on their own data, learns from each workspace, and answers routine agency messages. The demo has all of this, with 47 notes; production adds the server side.

| # | Work | Days | ₹ |
|---|---|---|---|
| G1 | Guide screen, Ask Guide in the header, Today card, help links on briefs, drafts and agreements, Send to an agency (from the demo) | 2 | 4,000 |
| G2 | Drive sync: the backend reads the Drive folder on a schedule, checks each note and re-indexes; a Refresh button for admins | 2 | 5,000 |
| G3 | AI answers from a hosted model, using the matching notes and the workspace's own data; answers stream in, show their sources, and fall back to the note if the model is unavailable; rate limits and a monthly cap per workspace | 3 | 7,000 |
| G4 | Notes review with the BrainADZ team: rules and numbers checked, Hinglish wording added, first 30 days of questions reviewed for gaps | 1 | 2,000 |
| G5 | Learning per workspace, stored on the server: things the team tells it, taught (👎) and liked (👍) answers reused for similar questions, unanswered questions logged, reply style learned from sent replies; What Guide has learned screen with forget controls. No model retraining. | 3 | 7,000 |
| G6 | Briefs from live data: today, a campaign, an agency, a creator, a ready-to-send creator brief for the agency to pass on, and reply drafts; choice chips and follow-up questions; the model can call the same briefs as tools | 2 | 5,000 |
| G7 | Auto-replies on live WhatsApp and Gmail: four routine rules, send or draft mode, the money and dates safety check, labels in the chat and an activity log; respects WhatsApp's 24-hour reply window | 2 | 5,000 |
| | **Total** | **15** | **35,000** |

Running cost: model usage per question, estimated under ₹1 with a small, fast model, so a few hundred rupees a month for a busy brand. Confirm current model pricing when choosing the provider. The monthly cap in G3 keeps it predictable. Briefs and the auto-reply rules run without the model, so they add no model cost. Guide notes are general guidance, not legal or tax advice, and the app says so under every answer.

## Separate cost and dependency items (not in the development totals)

| Item | Type | Notes |
|---|---|---|
| Live account onboarding | Dependency, plus an optional per-brand service fee | Each brand sets up its WhatsApp Business number and PR mailbox. BrainADZ can do it for the brand as a paid service, quoted per brand. |
| Provider verification | Dependency, takes calendar time | Meta Business verification and WhatsApp display-name approval, and Google OAuth verification (see the Gmail risk above). Start in week 1, because these often take one to several weeks. |
| Hosting | Operating cost | Managed database, server functions, file storage and push notifications. |
| Messaging fees | Operating cost | Meta charges per template message at its India rates. Replies inside the 24-hour customer service window are currently free under Meta's pricing; confirm the rate card at onboarding. Some providers add their own fee. |
| Subscription billing | Development, quoted separately | The MVP tracks plan state (item 8). Taking payments is a choice to make first: (1) sell on the web with Razorpay subscriptions and have the app sign in to a paid workspace, about ₹8,000 extra; or (2) sell inside the apps with Apple and Google in-app subscriptions, where the stores take 15–30%. Check current App Store and Play rules before choosing. |
| App store accounts | Operating cost | Apple Developer Program, USD 99 a year. Google Play, USD 25 once. |
| POS bill import (loyalty) | Development, quoted per POS provider | Depends on the café's billing software and whether its provider offers API access. Without it, staff enter bills in the app, as in the demo. |
| Customer consent (loyalty) | Dependency | Customer mobile numbers are personal data. Show a consent notice at enrolment under India's Digital Personal Data Protection Act, and collect WhatsApp opt-in before sending updates. |

## Operating costs (recurring)

These are indicative and should be confirmed with each provider at the time.

| Cost | Typical range |
|---|---|
| Backend hosting (managed Postgres and functions) | Free tier for a pilot, then about ₹2,000–4,000 a month |
| WhatsApp messaging | Pay per template message; free-form replies within 24 hours are currently free. Loyalty updates to customers (L4) are template messages, so each one costs. |
| WhatsApp provider fee, if using a provider instead of Meta directly | Varies by provider, often a monthly fee |
| Google Workspace mailbox | Brand's existing plan, per user per month |
| Gmail security assessment, if option (a) | Annual, priced by the assessor |
| Payment gateway | About 2% per transaction plus GST (Razorpay-type gateway) |
| App Store / Play | USD 99 a year (Apple); USD 25 once (Google) |
| EAS Build (Expo's cloud builds) | Free tier is usually enough; paid plans exist for more builds |
| Collavue Guide AI answers | Per question, estimated under ₹1 with a small, fast model; capped per workspace |

## Production architecture (how the demo's rules carry over)

- **App:** this codebase. On-device demo data is replaced by the API.
- **API and database:** each brand workspace sees only its own data. Team members sign in, and roles decide who can change agreements and billing.
- **Incoming messages:** webhooks from Meta, and Google push notifications or polling. Each event is checked as genuine, then stored with a unique key (workspace, provider, provider message ID), so duplicates are ignored. Matching uses the agency contact's saved phone number or email. With no single match, the conversation is flagged for Link to agency / Create agency.
- **Outgoing replies:** queued with a client-generated ID. Retries reuse that ID, so an agency never receives two copies. Status moves from sending to sent to delivered or failed, and failures show the provider's reason.
- **Tokens:** WhatsApp and Google access tokens are encrypted and stored on the server only, never on the phone. They are scoped to one workspace and can be revoked.
- **Disconnected accounts:** an expired or revoked token marks the channel disconnected, alerts the workspace admins, and fails outgoing replies with a clear message until someone reconnects.
- **Provider limits:** outside WhatsApp's 24-hour window the composer asks for an approved template. Gmail sending limits are respected.

## Timeline

| Week | Work |
|---|---|
| 1 | Backend, sign-in, data model. Start Meta and Google verification. |
| 2–3 | Agencies and rosters, campaigns, agreements, workflow, draft review |
| 4 | Inbox core, Today, follow-ups, notifications |
| 5 | PR kits, report, subscription state |
| 6 | Device testing, store submission |
| 7–8 (add-on) | Live WhatsApp and Gmail, once verification is through |
| +2 weeks (loyalty) | Customer loyalty, in phase 1 under phasing A or phase 2 under phasing B |

## Demo acceptance checklist

These checks were run automatically against the demo's browser build, at iPhone screen size. Repeat them on real iPhones and Android phones before sign-off.

| Check | Result |
|---|---|
| Receive one message from each channel on demand (banner, unread badge) | Passed |
| Reply through the correct channel (WhatsApp chat or email thread, labelled composer) | Passed |
| Turn Aanya's WhatsApp draft link into one review task, attached to the source message, shown in Today, never duplicated | Passed |
| Approve and reply to Aanya; saving the published URL updates the campaign report | Passed |
| Turn Kabir's email into a Friday follow-up that appears in Today and opens his original thread | Passed |
| Reopen both original conversations from the campaign without re-entering anything | Passed |
| Unknown sender offers Link to agency / Create agency | Passed |
| Failed reply offers Retry without a duplicate | Passed |
| Subscription activation and cancellation, with the effective date shown | Passed |
| Demo data persists between launches; Reset demo restores it | Passed |
| Sign-in: field checks, unknown email error, demo account, Google sign-in, sign out, app unreachable when signed out | Passed |
| Loyalty: record a bill by mobile number (Rohan +560 points), redeem a reward, enrol a new number with welcome bonus, minimum bill enforced | Passed |
| Loyalty setup: switch to visit based (150 points a visit), add a reward, switch to cashback (separate ₹ wallet), cancel discards changes, pause and resume | Passed |
