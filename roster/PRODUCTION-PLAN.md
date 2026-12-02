# Roster: production scope and budget

This plan turns the Roster demo into a production app for iOS and Android. It keeps three kinds of money separate:

1. **Development:** a one-time build cost.
2. **Operating costs:** recurring, paid to providers.
3. **The client's subscription price:** what each brand pays to use Roster.

## Summary

| | Amount |
|---|---|
| Core production MVP (development) | **₹70,000** |
| Live WhatsApp and Gmail add-on, itemised below, approved separately | ₹19,000 |
| **Proposed development scope, if both add-ons are approved** | **₹89,000**, under the ₹90,000 ceiling |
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
| 3 | Creators: add, search, filter, profile, private notes, campaign history, linked messages | 5,000 |
| 4 | Campaigns: brief, budget, dates, agreements per creator, workflow from Shortlisted to Published, draft review, published URL | 12,000 |
| 5 | PR kits (dispatch and delivery, gift and courier costs) and campaign report (spend, posts, manually entered reach and engagements) | 5,000 |
| 6 | Today work queue, follow-ups by due date, push notifications | 6,000 |
| 7 | Inbox core: conversation storage, email threading, matching by phone or email, Link to creator / Create creator, private notes, unread / sending / sent / failed states, retry without duplicates, a duplicate-safe message intake endpoint, tested against a simulated provider | 10,000 |
| 8 | Account and subscription state: plan, trial, renewal, cancellation date, locking features when a plan lapses | 4,000 |
| 9 | Testing on real iPhones and Android phones, App Store and Play Store submission | 6,000 |
| | **Total** | **70,000** |

With the core alone, the inbox works end to end against the simulated provider. Connecting a real WhatsApp number and a real mailbox is the add-on below.

## Add-on: live WhatsApp and email, ₹19,000 (approve before committing)

| # | Work | ₹ |
|---|---|---|
| A1 | **WhatsApp Business** through Meta's WhatsApp Business Platform (Cloud API), directly or through a Business Solution Provider. Covers: receiving messages by webhook with signature checks; ignoring duplicate events by provider message ID; delivery and read receipts; the 24-hour reply window (outside it, only pre-approved template messages can be sent, and Roster says so in the composer); media links; disconnect and reconnect. | 10,000 |
| A2 | **Gmail / Google Workspace PR mailbox.** Covers: Google sign-in and consent; token refresh and revoked access; new-mail notifications (push, or polling as a fallback); keeping replies in the original thread with the same subject; Google's sending limits; disconnect and reconnect. | 9,000 |
| | **Total** | **19,000** |

Both rest on the same rules, which the demo already models:
- One WhatsApp number and one mailbox per brand workspace.
- Every reply goes out on the channel it came in on.
- The same provider event arriving twice is stored once.
- A retry re-sends the same message with the same ID, so the creator never gets two copies.

### Gmail risk to settle first

Reading and modifying Gmail through Google's API uses **restricted** permission scopes. For an app used by many outside brands, Google requires app verification, and where restricted data is handled on servers, an **annual third-party security assessment**. That assessment is paid separately to the assessor and can cost more than item A2 itself.

Before committing to A2, choose one of these:

- **(a) Accept the Google review.** It adds time and an annual fee.
- **(b) Forwarding-based mailbox.** The brand's PR mailbox auto-forwards to a Roster address, and replies go out through a sending service from the brand's verified domain. No Gmail scopes are needed. The trade-off is weaker threading with the original mailbox.
- **(c) Google Workspace admin approval.** The brand's Workspace administrator grants Roster access for their own domain.

Confirm the requirements against Google's current policy at that point. Options (b) and (c) may change the A2 estimate.

## Separate cost and dependency items (not in the ₹89,000)

| Item | Type | Notes |
|---|---|---|
| Live account onboarding | Dependency, plus an optional per-brand service fee | Each brand sets up its WhatsApp Business number and PR mailbox. BrainADZ can do it for the brand as a paid service, quoted per brand. |
| Provider verification | Dependency, takes calendar time | Meta Business verification and WhatsApp display-name approval, and Google OAuth verification (see the Gmail risk above). Start in week 1, because these often take one to several weeks. |
| Hosting | Operating cost | Managed database, server functions, file storage and push notifications. |
| Messaging fees | Operating cost | Meta charges per template message at its India rates. Replies inside the 24-hour customer service window are currently free under Meta's pricing; confirm the rate card at onboarding. Some providers add their own fee. |
| Subscription billing | Development, quoted separately | The MVP tracks plan state (item 8). Taking payments is a choice to make first: (1) sell on the web with Razorpay subscriptions and have the app sign in to a paid workspace, about ₹8,000 extra; or (2) sell inside the apps with Apple and Google in-app subscriptions, where the stores take 15–30%. Check current App Store and Play rules before choosing. |
| App store accounts | Operating cost | Apple Developer Program, USD 99 a year. Google Play, USD 25 once. |

## Operating costs (recurring)

These are indicative and should be confirmed with each provider at the time.

| Cost | Typical range |
|---|---|
| Backend hosting (managed Postgres and functions) | Free tier for a pilot, then about ₹2,000–4,000 a month |
| WhatsApp messaging | Pay per template message; free-form replies within 24 hours are currently free |
| WhatsApp provider fee, if using a provider instead of Meta directly | Varies by provider, often a monthly fee |
| Google Workspace mailbox | Brand's existing plan, per user per month |
| Gmail security assessment, if option (a) | Annual, priced by the assessor |
| Payment gateway | About 2% per transaction plus GST (Razorpay-type gateway) |
| App Store / Play | USD 99 a year (Apple); USD 25 once (Google) |
| EAS Build (Expo's cloud builds) | Free tier is usually enough; paid plans exist for more builds |

## Production architecture (how the demo's rules carry over)

- **App:** this codebase. On-device demo data is replaced by the API.
- **API and database:** each brand workspace sees only its own data. Team members sign in, and roles decide who can change agreements and billing.
- **Incoming messages:** webhooks from Meta, and Google push notifications or polling. Each event is checked as genuine, then stored with a unique key (workspace, provider, provider message ID), so duplicates are ignored. Matching uses the creator's saved phone number or email. With no single match, the conversation is flagged for Link to creator / Create creator.
- **Outgoing replies:** queued with a client-generated ID. Retries reuse that ID, so a creator never receives two copies. Status moves from sending to sent to delivered or failed, and failures show the provider's reason.
- **Tokens:** WhatsApp and Google access tokens are encrypted and stored on the server only, never on the phone. They are scoped to one workspace and can be revoked.
- **Disconnected accounts:** an expired or revoked token marks the channel disconnected, alerts the workspace admins, and fails outgoing replies with a clear message until someone reconnects.
- **Provider limits:** outside WhatsApp's 24-hour window the composer asks for an approved template. Gmail sending limits are respected.

## Timeline

| Week | Work |
|---|---|
| 1 | Backend, sign-in, data model. Start Meta and Google verification. |
| 2–3 | Creators, campaigns, agreements, workflow, draft review |
| 4 | Inbox core, Today, follow-ups, notifications |
| 5 | PR kits, report, subscription state |
| 6 | Device testing, store submission |
| 7–8 (add-on) | Live WhatsApp and Gmail, once verification is through |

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
| Unknown sender offers Link to creator / Create creator | Passed |
| Failed reply offers Retry without a duplicate | Passed |
| Subscription activation and cancellation, with the effective date shown | Passed |
| Demo data persists between launches; Reset demo restores it | Passed |
