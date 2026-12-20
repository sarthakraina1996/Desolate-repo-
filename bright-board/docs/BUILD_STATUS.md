# Bright Board build status

Last updated: 2026-12-20. Branch `claude/affectionate-einstein-c1o5qh`.

The source of truth for requirements is `reference/Bright-Board-Master-Prompt.md`
(sections §1–§11) with `reference/START-HERE.txt`. Visual references live in
`reference/References/*.png`, `reference/UI-reference.html` and
`reference/Assets/`.

## Milestones

| Milestone | Status | Notes |
|---|---|---|
| M0 baseline | Done | Workspace, pinned deps, tokens, secure config, SQL migrations, test harness, compatibility matrix below |
| M1 local end-to-end path | Done for laptop (web/PWA); Android is PWA + touch emulation only | 25/25 E2E steps |
| M2 admin, cloud saves, conflicts, documents | Partly done: organisation server storage, conflicts, layouts, Word/EPUB/Markdown/text, admin controls and handover. Drive/OneDrive, Google/Microsoft live tests, PPTX/ODT, CAD/BIM and work reassignment not done | 83/83 unit tests; E2E 9/9 sync, 11/11 documents, 9/9 admin |
| M3 live studio | Not started | UI entry points are disabled and labelled |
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
| Conversion progress, never a stubbed success | Done for the formats above. DOC, ODT, PPTX, PPT, ODP, XLS, ODS, CAD and RVT are refused with a reason; nothing pretends to convert them | `board/importers.js` |
| Admin: edit role, class/team, workspace, expiry, storage limit, feature switches (off only) | Done. Applies on the next request; owner and self protected | `server/services/admin.js`, `pages/Admin.jsx` |
| Admin: see and end a member's signed-in devices | Done (one or all). Offline devices stop at next connection or lease end | same |
| Admin: resend, pause, reactivate, remove, reset access | Done. Org-ID reset issues a new one-time secret and kills the old password | same |
| Admin MFA with an audited recovery process | Done. Another admin with fresh verification resets an admin's MFA; the owner's is reset only with `npm run reset-owner-mfa` on the server. Both audited | `services/admin.js`, `server/cli/reset-owner-mfa.js` |
| Audited owner handover with fresh authentication and verified acceptance, never ownerless | Done. Owner proposes to an active admin with MFA; both sides need verification from the last 10 minutes; the swap is one transaction under a one-owner index; 72-hour expiry; decline/cancel | `services/admin.js`, `migrations/003_admin.sql` |
| Organisation settings: server storage on/off, default storage per person | Done | `services/admin.js`, Organisation tab |
| Cross-tenant tests for guessed IDs | Done for members, boards, handover | `tests/server/admin.test.js`, `tests/server/storage.test.js` |
| Reassign work, assigned boards on Create ID, audit export | Not done | |
| Google/Microsoft integration tests where configured | Not done: nothing is configured; only the fake OIDC provider is tested | |
| Google Drive / OneDrive saves | Not done; shown as unavailable | |
| CAD/BIM adapters | Not done; refused with a reason | |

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
`npm run samples` regenerates the sample workbook, Word, EPUB and Markdown files.

Storage settings: `BB_STORAGE_QUOTA_MB` (default 1024 MB per person) and
`BB_MAX_PACKAGE_MB` (default 200 MB per upload). Blobs live under
`BB_DATA_DIR/blobs/<tenant>/`.

Configuration (environment, see `server/config.js`): `BB_ENV`, `BB_PORT`,
`BB_PUBLIC_URL`, `BB_DATA_DIR`, `BB_SECRET`, `BB_MAIL_TRANSPORT`, and the
optional OIDC client settings. Without `BB_SECRET` in development a random
secret is used per process, so MFA secrets and sessions don't survive a
restart. `npm run demo` keeps a persistent secret in `data/demo/.secret`
(gitignored).

## Evidence (last run 2026-12-20)

- `npm test`: 83 tests, 83 pass (accounts, OIDC with a fake provider,
  organisation storage, admin, documents, layouts, package, shapes, workbook).
- `npm run build`: succeeds. pdf.js, ExcelJS, mammoth and the EPUB reader are
  split and loaded on demand.
- `npm run e2e` runs four browser checks against in-process servers with
  capture mail; screenshots and results go to `e2e/output/` (gitignored):
  - `e2e/m1-flow.js`: 25/25 (bootstrap to offline reopen; 1366×768,
    1920×1080, 3840×2160, 1280×800 touch).
  - `e2e/m2-sync.js`: 9/9 (laptop and panel save the same board, conflict
    keeps both, versions and restore).
  - `e2e/m2-documents.js`: 11/11 (Word, EPUB, Markdown, protected EPUB
    refused, layouts, swap and lock, package round trip).
  - `e2e/m2-admin.js`: 9/9 (member edit, device sign-out, new activation
    secret, settings, handover with re-verification on both sides, audit).

These are fake-provider and local tests. No real Google, Microsoft, Drive,
OneDrive or mail provider was called.

## Compatibility matrix

| Target | Status |
|---|---|
| Chromium desktop (Windows 11 laptop / OPS class) | Tested in headless Chromium at 1366×768, 1920×1080, 3840×2160 |
| Android 11+ panel | Installable PWA; touch, pen and palm rejection tested by emulation only. No native wrapper and no device test |
| Firefox, Safari | Not tested |
| Physical pen latency, 60 Hz ink | Not measured; needs hardware |

## Licences

Manrope and Caveat: SIL OFL 1.1. pdfjs-dist: Apache-2.0. nodemailer: MIT-0.
mammoth: BSD-2-Clause. dompurify: MPL-2.0 OR Apache-2.0. marked, exceljs,
express, fflate, jose, perfect-freehand, react, react-dom, vite,
@vitejs/plugin-react: MIT. The BR mark and icons come from
`reference/Assets/` (BrainADZ Live).

## Known gaps

- `npm audit` reports 8 advisories (2 high, 6 moderate) in `unzipper`, `glob`
  and `uuid`, all pulled in by exceljs 4.4.0's Node-side streaming reader.
  Bright Board reads workbooks in the browser from an in-memory buffer and
  never calls that path, but the packages ship in `node_modules`. The fix is
  to replace exceljs or wait for an upstream release; `npm audit fix --force`
  would downgrade exceljs to 1.7.0 and is not applied.
- TOTP codes are not yet single-use within their 30-second window (no replay
  record). Add a last-used step per user before production.
- Conflicts keep both copies; there is no automatic merge of strokes.
- Boards shared view-only can be annotated locally, but those edits are not
  pushed.
- Reassigning a removed member's boards, assigning boards at Create ID and
  audit export are not built.
- Shape correction thresholds were tuned on synthetic strokes; they need real
  pen samples from the target panels.
- Google and Microsoft sign-in are tested only with the fake OIDC provider.
- Google Drive and OneDrive saving are not connected; the save screen shows
  them as unavailable.
- PDF panes have no text layer (no text selection or search yet).
- PNG/SVG export covers whiteboard pages only, not PDF page images; PNG export
  of handwriting-font text uses fallback fonts.
- DOC, ODT, PPTX, PPT, ODP, XLS, ODS, CAD and RVT are refused with an
  explanation. Conversions can't be cancelled midway yet.
- Chromium logs a CSP report when DOMPurify's parser meets inline `onclick` in
  an EPUB chapter. Nothing runs: the handler is stripped and the CSP blocks
  inline script anyway.
- The demo's MFA step needs an authenticator app (or `oathtool --totp -b`).
- No Windows installer or Android package (M5).

## Next task

M3 live studio (sessions, invitations through capture mail, camera and
microphone with explicit permission, chat, roll call), then M4 Astra. Before
production, close the M2 gaps above: TOTP replay protection, work
reassignment, audit export and a replacement for exceljs's vulnerable
dependencies. Resume with:

```bash
cd bright-board && npm install && npm run build && npm test && npm run e2e
```
