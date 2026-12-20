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
| M1 local end-to-end path | Done for laptop (web/PWA); Android is PWA + touch emulation only | 25/25 E2E steps, 54/54 unit tests |
| M2 admin, cloud saves, conflicts, documents | Not started | Next |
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

Configuration (environment, see `server/config.js`): `BB_ENV`, `BB_PORT`,
`BB_PUBLIC_URL`, `BB_DATA_DIR`, `BB_SECRET`, `BB_MAIL_TRANSPORT`, and the
optional OIDC client settings. Without `BB_SECRET` in development a random
secret is used per process, so MFA secrets and sessions don't survive a
restart. `npm run demo` keeps a persistent secret in `data/demo/.secret`
(gitignored).

## Evidence (last run 2026-12-20)

- `npm test`: 54 tests, 54 pass (server accounts 13, OIDC 11, shared engine 30).
- `npm run build`: succeeds. Main chunk 317 KB (103 KB gzip); pdf.js and
  ExcelJS are split and loaded on demand.
- `npm run e2e`: 25/25 steps pass against an in-process server with capture
  mail. Screenshots and `results.json` go to `e2e/output/` (gitignored). The
  run covers 1366×768, 1920×1080, 3840×2160 and a 1280×800 touch tablet.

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
exceljs, express, fflate, jose, perfect-freehand, react, react-dom, vite,
@vitejs/plugin-react: MIT. The BR mark and icons come from
`reference/Assets/` (BrainADZ Live).

## Known gaps

- Shape correction thresholds were tuned on synthetic strokes; they need real
  pen samples from the target panels.
- Google and Microsoft sign-in are tested only with the fake OIDC provider.
- Google Drive and OneDrive saving are not connected; the save screen shows
  them as unavailable.
- PDF panes have no text layer (no text selection or search yet).
- PNG/SVG export covers whiteboard pages only, not PDF page images; PNG export
  of handwriting-font text uses fallback fonts.
- DOCX, PPTX, RVT and other conversions are refused with an explanation; no
  converter exists yet (M2).
- The demo's MFA step needs an authenticator app (or `oathtool --totp -b`).
- No Windows installer or Android package (M5).

## Next task

Start M2: admin controls (roles, grants, device locks, audit export), multi-device
save conflicts, further layouts, and document conversion with honest progress.
Resume with:

```bash
cd bright-board && npm install && npm test && npm run e2e
```
