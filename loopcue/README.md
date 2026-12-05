# LoopCue by BrainADZ Live

Digital signage with billing built in. One Node server runs four connected interfaces:

| Interface | Address | For |
| --- | --- | --- |
| **BrainADZ Control Hub** | `/hub` | BrainADZ staff: clients, screens, subscriptions, invoices, reminders, audit |
| **Client web studio** | `/studio` | Clients: pair screens, design, schedule, publish, approve, pay |
| **Mobile controller** | `/m` (installable as an app) | Quick Publish from the shop floor, screen controls, Pay Now |
| **Display player** | `/player` (browser) and `android-player/` (Android Lite APK) | The screens themselves |

Clients pay through a private invoice link (`/pay/<token>`) that every reminder carries.

## Run it

You need Node 22 or newer. For media conversion you also need `ffmpeg` and `poppler-utils`
(`pdftoppm`) on the PATH.

```bash
npm install
```

```bash
npm run loopcue:dev      # API on :3100 and the Vite dev server on :5174, both reload on change
```

For a production-style run:

```bash
npm run loopcue:build
```

```bash
npm run loopcue:start    # serves everything on http://localhost:3100
```

```bash
npm run loopcue:test     # release-demo tests: publishing, billing with a test clock, roles
```

The first start creates `data/loopcue/` (database, media, renditions, captures) and loads demo
data. Set `DATA_DIR` to keep data elsewhere, or `SEED=empty` to start with only an
administrator account (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).

### Demo sign-ins

Every demo account uses the password **`LoopCue@2026`**. In sandbox mode the sign-in page also
has one-tap buttons for each account.

| Who | Email | Sees |
| --- | --- | --- |
| BrainADZ admin | `admin@brainadzlive.com` | Everything |
| BrainADZ operations | `ops@brainadzlive.com` | Players, failed publishes, alerts |
| BrainADZ finance | `finance@brainadzlive.com` | Ledger, invoices, receipts, references |
| Brew & Bake head-office admin | `anita@brewbake.in` | Their whole chain; approves publishes; pays |
| Brew & Bake head-office editor | `meera@brewbake.in` | Designs and publishing; chain-wide publishes need approval |
| Brew & Bake branch manager | `rohan@brewbake.in` | Connaught Place outlet only |
| Brew & Bake billing contact | `accounts@brewbake.in` | Invoices for their own subscription only |
| Sunrise School principal | `principal@sunrise.edu.in` | A second client, fully isolated from Brew & Bake |

## Release demos

### 1. The phone publishes the ₹180 iced latte offer

1. On a phone, or a narrow browser window, open `/m` and sign in as `anita@brewbake.in`.
2. Tap **Quick Publish**, choose the design **Iced latte offer · ₹180**, and check the offer price.
   This is also where you can mark items sold out or change the offer strip.
3. **Preview** shows the landscape and portrait versions and their download sizes.
4. **Target**: pick the screens, or scan the QR code a screen shows when you tap Identify. Choose
   **Now, for a while** and set an end time.
5. **Send**: publish, then watch each screen go *Waiting → Downloading → Saved → Playing*, with
   last contact shown for offline screens.

To watch it on a real browser screen, go to **Studio → Screens**, open a screen and choose
**Open as web player** (sandbox). You can also open `/player` in another window and pair it from
the phone with **Screens → Pair**.

Automated: `loopcue/tests/publish.test.js`.

### 2. Physical hardware test: not demonstrated here

This needs a real 512 MB / 2 GB Android box running the APK from `android-player/`. That APK has
not been built or run on hardware in this repository. Covered so far:

- the Kotlin schedule and manifest logic, by JVM unit tests;
- the full player protocol (pairing, resumable downloads with checksums, atomic switch, offline
  playback, proof of play), end to end by the browser player and the server tests.

Still to do on a device: install, power-cut recovery, sustained playback within 512 MB, and
storage pressure with 2 GB.

### 3. Billing with a test clock

Sign in as `admin@brainadzlive.com` and open **Settings**. The **Test clock** moves the server's
time forward (+2 hours, +1 day, +7 days) and runs the reminder worker. Watch the results in:

- **Finance**: the ledger shows balance due, last and next reminder, and delivery result. Click a
  row to see its payment and message history.
- **Reminders → Deliveries**: every email, WhatsApp and in-app message.
- **Settings → Sandbox outbox**: the messages exactly as they would have been sent.

Pay an invoice through its pay link with the sandbox checkout. The invoice changes to paid only
when the signed webhook arrives, and exactly one receipt is sent.

Automated: `loopcue/tests/billing.test.js`.

### 4. Roles and client isolation

Sign in as each demo account above. Every request is checked on the server, not just hidden in
the interface. A user asking for another client's screen, media, design, publish or invoice gets
*not found*, and actions outside a role get *forbidden*.

Automated: `loopcue/tests/roles.test.js`.

## How the reminder engine works

- Invoices are issued before each billing period starts, as a snapshot of the subscription's
  quantity, period, currency, taxes, due date and amount, stored in paise.
- Reminders go out 7 days before the due date, on the due date, then daily while a balance
  remains, with no cutoff. BrainADZ can change the cadence and send time under
  **Reminders → Cadence**.
- Only the **next** reminder is stored. After downtime, only the latest missed reminder is sent.
- The balance is checked again just before sending. Messages are de-duplicated, and failed sends
  are retried with back-off, at most 5 attempts.
- A payment settles an invoice only after a verified provider callback. Bank or UPI references
  submitted by clients wait for finance to confirm them.

## Going live

Sandbox mode is on by default: email, WhatsApp and payments go to built-in test providers, and
two virtual players keep the demo screens online. To use real providers, set:

| Variable | Purpose |
| --- | --- |
| `LOOPCUE_SANDBOX=false` | Turns off sandbox sign-in buttons, sandbox checkout and virtual players |
| `PUBLIC_URL` | The public address, used in pay links and QR codes |
| `COOKIE_SECURE=true`, `TRUST_PROXY=1` | When served over HTTPS behind a proxy |
| `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Payments; point the Razorpay webhook to `/api/webhooks/razorpay` |
| `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | Email reminders and receipts |
| `WHATSAPP_PROVIDER=meta`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | WhatsApp Cloud API reminders |

**Control Hub → Settings** shows which providers are ready.

## Deploy

```bash
docker build -f loopcue/Dockerfile -t loopcue .
```

```bash
docker run -p 3100:3100 -v loopcue-data:/data loopcue
```

The image includes ffmpeg, poppler and the fonts used to render designs, including Devanagari
for Hindi. All data lives in the `/data` volume. A Render blueprint is in `loopcue/render.yaml`;
the repository's root `render.yaml` belongs to a different app.

## Layout

```
loopcue/
  server/          Express API, SQLite (node:sqlite), media pipeline, reminder worker
  shared/          Code used by both server and player: schedule resolver, money, time, templates
  client/          React app (Hub, Studio, phone controller, pay page) and the web player
  android-player/  Kotlin Android Lite player (see its README)
  tests/           Release-demo tests (node:test)
```
