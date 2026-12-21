# Bright Board build status

Last updated: 2026-12-21. Branch `claude/affectionate-einstein-c1o5qh`.

The source of truth for requirements is `reference/Bright-Board-Master-Prompt.md`
(sections §1–§11) with `reference/START-HERE.txt`. Visual references live in
`reference/References/*.png`, `reference/UI-reference.html` and
`reference/Assets/`.

## Milestones

| Milestone | Status | Notes |
|---|---|---|
| M0 baseline | Done | Workspace, pinned deps, tokens, secure config, SQL migrations, test harness, compatibility matrix below |
| M1 local end-to-end path | Done for laptop (web/PWA); Android is PWA + touch emulation only | 25/25 E2E steps |
| M2 admin, cloud saves, conflicts, documents | Done except work that needs outside accounts or converters: Drive/OneDrive, live Google/Microsoft tests, PPTX/ODT/old Office, CAD/BIM | E2E 9/9 sync, 12/12 documents, 10/10 admin; `npm audit` clean |
| M3 live studio | In progress. Done: rooms, roles, waiting room, signed links, guests, chat, Q&A, polls, hands, moderation, verified attendance (register, thresholds, in-person QR, corrections, reports, CSV/XLSX), the audience stage (presented page as data, live ink, laser, separate audience renderer, clean share window), camera/mic/screen over a WebRTC mesh, local recording with consent and review, recording delivery (expiring links, email, QR, WhatsApp compose). Not done: breakout groups, translation, server recording or broadcast (YouTube RTMPS), an SFU, non-board panes on the stage | 12 live + 9 attendance + 5 stage + 3 scene + 5 media + 4 recordings unit tests; E2E 13/13 live, 13/13 attendance, 13/13 stage, 13/13 media |
| M4 Astra | Not started | Launcher tab is disabled and labelled |
| M5 hardening and packaging | Not started | |

## M1 requirement checklist

| Requirement (master prompt) | Status | Where |
|---|---|---|
| Protected admin bootstrap (§3) | Done. One owner per org; a second bootstrap is refused | `server/cli/bootstrap-admin.js`, `services/accounts.js` |
| Create member ID, with or without email (§3) | Done. Without email shows a one-time activation secret | `client/src/pages/Admin.jsx` |
| Invite through local test mail (§3) | Done. Capture transport, `/dev/mailbox` (loopback only, off in production) | `server/mail.js` |
| Accept and authenticate: email code, org ID activation, org ID sign-in (§3) | Done | `pages/Invite.jsx`, `pages/SignIn.jsx` |
| Admin MFA (TOTP + 10 recovery codes) (§3) | Done | `pages/Mfa.jsx` |
| Google / Microsoft sign-in adapters, callback handling (§3) | Adapters built (PKCE, nonce, ID-token verification). Tested only against a fake OIDC provider; no real client IDs configured | `services/oidc.js`, `tests/server/oidc.test.js` |
| Profile (§8) | Done | `pages/Setup.jsx` |
| Display calibration: diagonal, scale, layout fit check, BR reach, test stroke with input type/pressure/sample rate (§8) | Done | `pages/Setup.jsx` |
| Two-pane board with adaptive split and fit check (§8) | Done. Layouts that don't fit step down with a reason | `shared/layout.js`, `board/BoardScreen.jsx` |
| Drag BR launcher, docking, position saved per user and device, keyboard moves (§2) | Done | `board/Launcher.jsx` |
| Pen, highlighter, eraser, select, text, hand; per-pane undo/redo (§4) | Done | `board/Surface.jsx`, `board/useBoard.js` |
| Four quick colours + expanded palette (SV field, hue, HEX/RGB, opacity, width, pen kind, recent) (§4) | Done | `board/Palette.jsx` |
| Hold-to-correct shape detection, one undo restores the original stroke (§4) | Done. Thresholds tuned on synthetic strokes only | `shared/shapes.js` |
| Palm rejection, pinch zoom, two-finger pan (§4) | Done, verified with CDP touch emulation | `board/Surface.jsx` |
| Import image and PDF (§9) | Done (pdf.js render, annotate over pages) | `board/importers.js`, `board/Panes.jsx` |
| Open real XLSX with tabs, formulas, formatting (§9) | Done. Formula cells verified against a subset evaluator, badge shows result | `shared/workbook.js`, `board/Panes.jsx` |
| Save editable session (`.brightboard`) (§5) | Done. Zip with manifest, SHA-256 per file, path allow-list, sanitised objects | `shared/package.js`, `board/SaveSession.jsx` |
| Close and reopen offline (§5) | Done. Service worker shell, IndexedDB, journal replay, cached signed-in state with lease | `public/sw.js`, `lib/idb.js`, `App.jsx` |
| Local demo script (§11) | Done | `scripts/demo.js` |

## M2 requirement checklist

| Requirement (master prompt §3, §5, §8, §9) | Status | Where |
|---|---|---|
| Cloud saves to the organisation server: versions, idempotent retries, restore, quotas, view/edit grants | Done. Content-addressed blobs per tenant, written atomically; quota counts distinct blobs per owner | `server/services/storage.js`, `server/migrations/002_storage.sql` |
| Multi-device conflict handling | Done. A stale save gets 409; the device keeps its edits as a copy titled "(this device, …)" and opens the server head. No automatic merge | `client/src/lib/sync.js`, `board/BoardScreen.jsx` |
| Sync status, offline queue, retry with backoff | Done (saved locally / syncing / synced / offline / conflict / failed) | `lib/sync.js`, `board/SaveSession.jsx` |
| Other layouts | Done: single, two, three, four panes; side-by-side or stacked; 50/50, 60/40, 40/60; swap, maximise, lock a pane. Layouts that don't fit are refused with a reason | `shared/layout.js`, `board/BoardScreen.jsx` |
| Documents and books | Done for DOCX (mammoth), EPUB 2/3 (DRM refused, font obfuscation allowed), Markdown, text, CSV/TSV. All HTML sanitised with DOMPurify; scripts, handlers and remote resources removed; contents and search; notes per section; progress shown | `shared/documents.js`, `client/src/board/documents.js`, `board/Panes.jsx` |
| Conversion progress, never a stubbed success | Done for the formats above, with Cancel (stops between steps; a Word conversion already running finishes and is discarded). DOC, ODT, PPTX, PPT, ODP, XLS, ODS, CAD and RVT are refused with a reason; nothing pretends to convert them | `board/importers.js`, `board/documents.js` |
| Admin: edit role, class/team, workspace, expiry, storage limit, feature switches (off only) | Done. Applies on the next request; owner and self protected | `server/services/admin.js`, `pages/Admin.jsx` |
| Admin: see and end a member's signed-in devices | Done (one or all). Offline devices stop at next connection or lease end | same |
| Admin: resend, pause, reactivate, remove, reset access | Done. Org-ID reset issues a new one-time secret and kills the old password | same |
| Admin MFA with an audited recovery process | Done. Authenticator codes are single-use (the last accepted 30-second step is stored per person). Another admin with fresh verification resets an admin's MFA; the owner's is reset only with `npm run reset-owner-mfa` on the server. Both audited | `services/admin.js`, `server/cli/reset-owner-mfa.js` |
| Audited owner handover with fresh authentication and verified acceptance, never ownerless | Done. Owner proposes to an active admin with MFA; both sides need verification from the last 10 minutes; the swap is one transaction under a one-owner index; 72-hour expiry; decline/cancel | `services/admin.js`, `migrations/003_admin.sql` |
| Organisation settings: server storage on/off, default storage per person | Done | `services/admin.js`, Organisation tab |
| Cross-tenant tests for guessed IDs | Done for members, boards, handover | `tests/server/admin.test.js`, `tests/server/storage.test.js` |
| Reassign work | Done. Moves every server board a member owns to another member (with all versions); the previous owner can keep view or edit access; refused if the receiver lacks storage permission or room. Audited | `services/admin.js`, member dialog |
| Assigned boards on Create ID | Done. An admin shares boards they own (view or edit) as part of creating the ID; nothing is created if a board is refused | `services/admin.js`, Create member ID form |
| Audit export | Done. CSV with date range, formula-looking cells neutralised, scoped to the organisation, the export itself audited | `services/admin.js`, Audit log tab |
| Spreadsheets without vulnerable dependencies | Done. ExcelJS replaced by `shared/xlsx.js` (fflate + a small XML parser that refuses DOCTYPE): values, cached results, formula text with shared formulas translated, number formats, dates (1900 and 1904), bold/italic, alignment, fills, merges, widths, frozen panes, hidden sheets, zip-bomb limits. Reads a file written by ExcelJS identically (`tests/fixtures/written-by-exceljs.xlsx`) | `shared/xlsx.js`, `shared/xlsx-writer.js` |
| Google/Microsoft integration tests where configured | Not done: nothing is configured; only the fake OIDC provider is tested | |
| Google Drive / OneDrive saves | Not done; shown as unavailable | |
| CAD/BIM adapters | Not done; refused with a reason | |

## M3 requirement checklist

| Requirement (master prompt §7, §5, §3) | Status | Where |
|---|---|---|
| Private classroom and meeting rooms, host/co-host roles | Done. Hosts need `session.run`. Audience: named classes/teams, the whole organisation, or link only. The host chooses co-hosts from the same organisation; co-hosts admit, moderate and run polls but cannot end the session | `server/services/live.js`, `server/migrations/005_live.sql`, `client/src/pages/Live.jsx` |
| Short-lived room tokens | Done. The socket at `/api/live/ws` opens only with a 60-second, single-use, HMAC-signed ticket for one person in one session, from an authorised REST call; same-origin check on upgrade | `services/live.js` |
| Signed join links | Done. 256-bit random tokens, only a keyed hash stored, one session each, 15 min to 30 days, revocable, shown once with a QR code. Member links need sign-in with the same organisation; guest links need the organisation's policy and the session's setting, and end with the session | same, Manage dialog |
| Waiting room and moderation | Done. Waiting before the start and until admitted; guests always wait; admit/deny/admit all; pause a person's chat; remove (cannot rejoin, audited); suspended members leave at the next heartbeat | same, `client/src/live/LivePanel.jsx` |
| Side chat: public messages, host announcements, moderated Q&A, polls, raise hand, pinned messages, reporting | Done. Questions reach hosts first and appear when approved; hidden messages vanish for participants; reports notify hosts and are audited (metadata only); per-person burst limit | same |
| Private chat, and turning it off between minors | Done. Off, with hosts only (default), or between participants only if the organisation allows it (off by default) | `services/live.js`, Admin → Organisation |
| Separate presenter and audience render trees; publish only the audience scene | Done for whiteboard panes. The host's page is sent as data built from an allow-list (strokes, shapes, text, images; the area being viewed), never a screen capture, so the dock, launcher, panel, chat, people, attendance and notifications cannot be in it. The audience draws it with its own read-only renderer (`AudienceStage`), which cleans everything again. Only admitted people and the host's share window receive it | `client/src/live/scene.js`, `client/src/live/AudienceStage.jsx`, `services/live.js` |
| Preview before going live | Done. Live studio and the Audience dialog draw the preview with the same renderer and the same scene the room receives | `live/Studio.jsx`, `live/ShareOut.jsx` |
| Live ink, laser pointer, reframing | Done. Ink in progress is sent about 20 times a second and replaced by the finished stroke (or the shape it snapped to) at pen-up; the laser follows the pen or mouse and hides when it leaves; zoom and pan reframe the audience view; images up to 4 MB (PNG, JPEG, WebP, GIF) are sent once. Per-connection rate limit; only hosts may publish; anything over 32 KB from anyone else closes the socket | `board/Surface.jsx`, `board/BoardScreen.jsx`, `services/live.js` |
| Clean share window; guided Discord Go Live; window sharing for Teams/Zoom/Meet | Done as a share window plus written steps. `/live/<id>/share` shows only the audience view (no controls, no cursor), is host-only, is not a person and adds no attendance. Bright Board is not connected to these apps: the host picks the window there | `live/ShareWindow.jsx`, `live/ShareOut.jsx` |
| PDF, image, spreadsheet and document panes in the audience view | Not done: only whiteboard panes are presented in this build | |
| Verified attendance: authorised join/leave, reconnects, server time | Done. One interval per admitted connection, timed by the server; reconnects and second devices add intervals that are merged per person, so time is never counted twice; open intervals end at the last heartbeat after a crash | `services/live.js`, `services/attendance.js` |
| Late and partial thresholds | Done. Organisation defaults (late after 10 min, partial below 75 %) with per-session overrides; partial is judged once the session ends; time outside the session is clipped | `services/attendance.js`, Admin → Organisation, Room rules |
| Rotating in-person QR | Done. HMAC code per 30-second step (current and previous accepted), only while live, only for people allowed in the session, once per person; a signed-out scan returns to the check-in after sign-in | `services/attendance.js`, `client/src/live/Attendance.jsx` |
| Manual corrections, audited | Done. Need a reason; keep the calculated status beside the correction; newest wins, all kept; audit records metadata only | same |
| Join, leave, duration and status; participation separate | Done. Messages, questions and poll votes are counted apart and never change the status. Nothing is inferred from a camera | same |
| Class, team, person and date-range reports; protected export | Done. Hosts see their own sessions, admins with audit permission see the organisation. CSV (UTF-8 BOM, formula-looking cells neutralised) and XLSX (values only, no formulas); every export is audited | `services/attendance.js`, `server/csv.js`, Admin → Attendance, Live → Attendance |
| Guests and public viewers | Guests are listed apart as not verified and never counted. Public stream views do not exist yet | same |
| Breakout groups, translation | Not done | |
| Camera, microphone, screen sharing | Done as a peer-to-peer WebRTC mesh signalled over the live socket (perfect negotiation). The server decides who may send: hosts always, participants only when the session allows "everyone", screen sharing hosts only, never guests or viewers, and never when the account's feature switch is off. It relays only sanitised signalling and tells every receiver which streams are on, so a client shows only what the server declared. Hosts can turn off a participant's mic or camera (never the main host's) | `services/live.js`, `client/src/live/media.js`, `client/src/live/MediaUI.jsx` |
| Device selector, permission checks, mic level, test sound, mute, camera switch, screen preview, echo suppression, low bandwidth, reconnection, audio-only fallback | Done. Choose mic, camera and speaker (where the browser allows it); a blocked or missing camera shows the reason and the rest keeps working; echo cancellation, noise suppression and auto gain are requested; "Low bandwidth" lowers the video bitrates for that person; "Audio only" stops receiving video; after the socket reconnects, the device re-announces what it sends and peer connections are rebuilt (covered by code, not by the browser test). A screen is shown to the host as a preview before it is shared, and Bright Board's own tab is excluded from the picker | same |
| STUN/TURN | `BB_STUN_URLS`, `BB_TURN_URLS`, `BB_TURN_SECRET` (coturn `use-auth-secret`, short-lived HMAC credentials per connection, `BB_TURN_TTL_SECONDS`). None is configured by default, so without a TURN server only devices that can reach each other directly connect | `server/config.js`, `services/live.js` |
| Recording: consent, persistent indicator for everyone, pause/resume/stop, post-session review | Done for local recording by a host or co-host (`media.record` permission and the organisation's switch). The host confirms a consent list (what is and is never recorded); everyone in the room sees "Recording" or "Recording paused" and a notice; recording stops if the host leaves for more than 30 s or the session ends. Stop opens a review with a player, length, size, Save to session, Download and Delete | `services/live.js`, `client/src/live/Recording.jsx` |
| What a recording can contain | Only the audience view: the audience scene drawn by the audience renderer (or the shared screen) plus camera tiles that are on, and the mixed voices. Admin controls, private notes, chat (public or private), people, attendance, answer keys and notifications are not drawn into it, because the recording is composed from the audience scene, not the screen | `client/src/live/recorder.js` |
| Crash-tolerant local recording, storage checks, finalisation | Done. 1-second chunks are written to IndexedDB as they arrive; recording needs about 300 MB free to start and stops below 100 MB (checked every 15 s); after a crash or reload the next visit offers to recover the recording from its chunks | same |
| Saved recordings | Upload is streamed and checked server-side (WebM/MP4 signature, size limit `BB_MAX_RECORDING_MB`, organisation quota `BB_RECORDING_QUOTA_MB`), idempotent per device recording, private by default, range requests for playback, deletion removes the file and turns off its links; all audited | `server/services/recordings.js`, `server/migrations/006_recordings.sql` |
| Delivery: secure expiring links, QR, OS share sheet, WhatsApp, email | Done for recordings. Before sending, a preview shows the audience, what is shared, the permissions and the expiry. Links are 256-bit, only a keyed hash is stored, 1 hour to 30 days, revocable, view counts shown; "Anyone with the link" is off unless the organisation turns on share links, otherwise only invited signed-in members can open them. Download is off unless chosen. Sharing uses the OS share sheet where available, a QR code, a WhatsApp compose link the user sends themselves (wa.me), and a mailto compose. "Email the invited people" sends one message per person through the configured mail transport (capture in development), tracks queued/sent/failed with Retry failed, never sends the same link twice to one person, and never lists recipients to each other or stores addresses in the audit. The dialog says downloaded copies cannot be recalled | `services/recordings.js`, `client/src/live/Delivery.jsx`, `client/src/live/Replay.jsx` |
| WhatsApp Business templates, notes and homework delivery, broadcast | Not done. WhatsApp is compose-only (no Business API account). Only recordings are delivered. YouTube RTMPS (the guide points to an encoder the host controls, such as OBS) and an SFU such as LiveKit are not integrated | |

## Commands

```bash
cd bright-board && npm install
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run e2e
```

```bash
npm run demo
```

`npm run dev` runs the API with `--watch` and Vite on http://localhost:5180.
`npm run bootstrap-admin -- --org-code <code> --org-name "<name>" --name "<owner>" --email <owner email>`
creates an organisation and its owner invitation in `BB_DATA_DIR`.
`npm run reset-owner-mfa -- --org-code <code> --member-id <owner ID> --confirm`
clears the primary owner's two-step verification after an out-of-band identity
check; it signs them out everywhere and is audited.
`npm run samples` regenerates the sample workbook, Word, EPUB and Markdown files
(the workbook with `shared/xlsx-writer.js`).

Live rooms use WebSockets on the same port (`/api/live/ws`; the Vite dev proxy
forwards them). `BB_LIVE_HEARTBEAT_MS` (default 15000) sets how often sockets
are checked; attendance ends at the last answered check.

Storage settings: `BB_STORAGE_QUOTA_MB` (default 1024 MB per person) and
`BB_MAX_PACKAGE_MB` (default 200 MB per upload). Blobs live under
`BB_DATA_DIR/blobs/<tenant>/`.

Configuration (environment, see `server/config.js`): `BB_ENV`, `BB_PORT`,
`BB_PUBLIC_URL`, `BB_DATA_DIR`, `BB_SECRET`, `BB_MAIL_TRANSPORT`, and the
optional OIDC client settings. Without `BB_SECRET` in development a random
secret is used per process, so MFA secrets and sessions don't survive a
restart. `npm run demo` keeps a persistent secret in `data/demo/.secret`
(gitignored).

## Evidence (last run 2026-12-21)

- `npm test`: 129 tests, 129 pass (accounts incl. TOTP replay, OIDC with a fake
  provider, organisation storage, admin incl. reassignment, assigned boards and
  audit export, live rooms, attendance, the audience stage and scene cleaning,
  media signalling and permissions, TURN credentials, recording rules, recording
  upload/links/email/delete, documents, XLSX reader, layouts, package, shapes).
- `npm audit`: 0 vulnerabilities (exceljs removed; Vite bumped to 6.4.6 for
  the dev-server advisories).
- `npm run build`: succeeds. pdf.js, mammoth and the EPUB reader are split and
  loaded on demand; the 940 KB ExcelJS chunk is gone.
- `npm run e2e` runs eight browser checks against in-process servers with
  capture mail; screenshots and results go to `e2e/output/` (gitignored):
  - `e2e/m1-flow.js`: 25/25 (bootstrap to offline reopen, including the
    sample XLSX opened with the new reader and its total verified).
  - `e2e/m2-sync.js`: 9/9 (laptop and panel save the same board, conflict
    keeps both, versions and restore).
  - `e2e/m2-documents.js`: 12/12 (Word, EPUB, Markdown, protected EPUB
    refused, a 1,500-chapter conversion cancelled, layouts, swap and lock,
    package round trip).
  - `e2e/m2-admin.js` (member edit, device sign-out, new activation
    secret, settings, board sharing at Create ID, moving boards, handover with
    single-use re-verification on both sides, audit CSV download, live policy,
    empty attendance tab): 11/11.
  - `e2e/m3-live.js`: 13/13 (schedule for 7A with a member link and QR, 7B
    cannot see or open it, early waiting, Live studio preview and start,
    admission, chat, announcement, approved question, poll, raised hand,
    member link join, removal blocks return, guest by name, dropped socket
    reconnects with a new attendance interval, end closes everything, dock
    fits beside the panel at 1366 px).
  - `e2e/m3-attendance.js`: 13/13 (one student joins online, one checks in
    on a phone with the rotating code and again shows "already checked in", a
    wrong code is refused, a signed-out student scans, signs in and lands
    checked in, the live register, late and partial after the session,
    correction with a reason, CSV and Excel downloads, the date-range report
    filtered to one person, students refused the register).
  - `e2e/m3-stage.js`: 13/13 (Studio preview through the audience renderer,
    a waiting student sees nothing, the admitted student's room draws the
    page, ink appears while the pen is still down and is not doubled after
    pen-up, board text arrives while a private message stays out of the
    stage, laser pointer shows and hides, zoom reframes, an image is sent,
    Audience dialog with app guides, share window with no controls, no extra
    person or attendance, end clears every view).
  - `e2e/m3-media.js`: 13/13 with Chromium's fake camera and microphone
    (`--use-fake-device-for-media-stream`): the teacher's camera and mic reach
    a student peer to peer and the student's reach the teacher; the host turns
    a student's camera off; a blocked camera (simulated with a
    `NotAllowedError`, since headless Chromium shows no real prompt) is
    explained and the mic still works; device dialog with level meter and test
    sound; a screen is previewed then shared and stopped; consent, the
    indicator for every student, a private message sent during recording is
    absent from what is recorded; pause and resume; the recorded WebM decodes
    to a 1280×720 frame showing the board and its ink; saved; share preview
    ("7A (2 with email)"), link, QR and WhatsApp compose; two capture emails
    to the two students; a student watches through the link, download stays
    off; revocation blocks it; an interrupted recording is recovered.

These are fake-provider and local tests. No real Google, Microsoft, Drive,
OneDrive, mail, TURN or WhatsApp service was called, and no real camera was used.

## Compatibility matrix

| Target | Status |
|---|---|
| Chromium desktop (Windows 11 laptop / OPS class) | Tested in headless Chromium at 1366×768, 1920×1080, 3840×2160 |
| Android 11+ panel | Installable PWA; touch, pen and palm rejection tested by emulation only. No native wrapper and no device test |
| Firefox, Safari | Not tested |
| Physical pen latency, 60 Hz ink | Not measured; needs hardware |

## Licences

Manrope and Caveat: SIL OFL 1.1. pdfjs-dist: Apache-2.0. nodemailer: MIT-0.
mammoth: BSD-2-Clause. dompurify: MPL-2.0 OR Apache-2.0. marked,
express, fflate, jose, perfect-freehand, qrcode, react, react-dom, ws, vite,
@vitejs/plugin-react: MIT. The BR mark and icons come from
`reference/Assets/` (BrainADZ Live).

## Known gaps

- Not possible without outside accounts or converters, so not done: Google
  Drive / OneDrive saving, sign-in tests against real Google and Microsoft
  tenants, and conversion of DOC, ODT, PPTX, PPT, ODP, XLS, ODS, CAD and RVT
  (all refused with a reason).
- Conflicts keep both copies; there is no automatic merge of strokes.
- Cancel can't interrupt a Word conversion that is already running inside
  mammoth; it finishes in the background and the result is thrown away.
- The XLSX reader shows formulas and saved values only; it does not
  recalculate (by design) and ignores conditional formats, charts, images and
  comments.
- Shape correction thresholds were tuned on synthetic strokes; they need real
  pen samples from the target panels.
- PDF panes have no text layer (no text selection or search yet).
- PNG/SVG export covers whiteboard pages only, not PDF page images; PNG export
  of handwriting-font text uses fallback fonts.
- Chromium logs a CSP report when DOMPurify's parser meets inline `onclick` in
  an EPUB chapter. Nothing runs: the handler is stripped and the CSP blocks
  inline script anyway.
- The demo's MFA step needs an authenticator app (or `oathtool --totp -b`).
- No Windows installer or Android package (M5).
- Live media is a mesh: every person connects to every sender, which suits a
  class with a few cameras on, not a large one. No SFU (such as LiveKit) and no
  TURN server are set up; without TURN, devices behind strict NAT do not
  connect. Who may send is decided by the server, but in a mesh the receiving
  browsers enforce it (they ignore undeclared streams).
- Recordings are made in the host's browser. A WebM from MediaRecorder has no
  duration in its header, so some players show the length only after loading.
  Only the Latin 600/700 Manrope weights are embedded into recorded text.
- A link's URL is shown once, when it is made; emailing it later needs that
  URL (only its hash is stored).
- Breakout groups, translation, captions, transcripts, chapters, server
  recording and YouTube RTMPS broadcast are not built.

## Next task

The rest of M3 (breakout groups, translation and captions, server-side
recording or broadcast through an SFU, PDF and document panes on the audience
stage) or M4 Astra, as the owner decides. Then M5 hardening. Resume with:

```bash
cd bright-board && npm install && npm run build && npm test && npm run e2e
```
