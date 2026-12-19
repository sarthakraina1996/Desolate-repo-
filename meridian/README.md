# Meridian: the AI command centre for CEOs

Meridian gives a CEO or business head one place for the numbers, the strategy, the forecast and the follow-through. It also includes an AI chief of staff that reads your live data, uses proven playbooks, and gets work done for you.

It runs as one Node.js app with a built-in SQLite database. You need no external database, and you can use it without an AI key. Add a key to turn on the full assistant.

## What's inside

| Area | What you get |
|---|---|
| **Dashboard** | Eight KPI tiles (revenue, gross margin, EBITDA, cash, runway, customers, churn, LTV:CAC) with a day/month/quarter/year switch. Also: alerts, revenue and EBITDA trend, a business health check, a forecast, pipeline, OKRs, today's tasks and meetings, top risks, initiatives and the KPI scorecard. |
| **Financials** | P&L by period, plan vs actual against the budget (editable), and the daily data with CSV import/export. A monthly total in a CSV row is spread across the month's days. |
| **Forecast & scenarios** | A forecast for any metric (linear, Holt or seasonal Holt-Winters; *Auto* picks the most accurate on a holdout) with 80% ranges. A driver-based scenario planner covers growth, price, churn, margin, hiring, spend and fundraising, with runway and a comparison to baseline. Scenarios can be saved. |
| **Reports** | Daily, weekly, monthly, quarterly and yearly reports, each downloadable as **PDF** or **CSV**. Each has an AI executive summary and an archive of past reports. Years and quarters follow your fiscal year. |
| **Strategy** | OKRs with key results, strategic initiatives, SWOT, a decision log and a custom KPI scorecard. |
| **Growth** | A pipeline kanban, unit economics (LTV, CAC, payback, NRR) and customer trends. |
| **Market** | Competitor tracking with threat levels, and research the assistant can run on the web. |
| **Risks** | A risk register with a likelihood × impact heat map, owners and mitigations. |
| **My desk** | Tasks, meetings and a daily briefing. |
| **Ask Meridian** | The AI assistant, as a full page and as a drawer on every screen (Ctrl/⌘ K). |
| **Knowledge** | 45 CEO playbooks, plus your company's own notes. The assistant uses both. |
| **Documents** | AI drafts of board memos, investor updates, strategy one-pagers, business plans, all-hands memos, press releases, hiring plans and more. Download them as PDF, Word or Markdown. |
| **Settings** | Company profile (currency, fiscal year, industry, stage), team and roles, data import/reset, AI status, and an activity log. |

Light and dark themes, a phone layout, and roles. An **Owner** has full control. An **Executive** can edit. A **Viewer** (for board members or investors) can only read.

## The assistant, and how it is "trained"

A model like Claude isn't trained on your company. Fine-tuning isn't available for it, and wouldn't keep up with numbers that change every day. Instead Meridian **grounds** the assistant on every question:

1. **A CEO playbook library**: 45 practical playbooks in `server/knowledge/playbooks.js`. Each gives the steps, the questions to ask, the metrics and the pitfalls.
   - **Strategy** (11): Strategy on a page, SWOT/TOWS, Five Forces, PESTLE for 2026+, Blue Ocean/ERRC, Ansoff and adjacencies, Three Horizons/BCG, scenario planning, Jobs-to-be-Done positioning, 7 Powers moats, business model canvas.
   - **Growth & go-to-market** (6): pricing, GTM plan, pipeline and forecasting discipline, retention and expansion, international expansion, CAC payback.
   - **Finance & capital** (8): unit economics, cash and runway, driver-based budgeting and rolling forecasts, cost optimisation, fundraising, Rule of 40, M&A (build/buy/partner), working capital.
   - **Execution & operations** (6): OKRs, operating cadence, decision-making, process excellence, supply chain resilience, strategy offsites.
   - **People & leadership** (5): org design and hiring, culture and retention, the leadership team, CEO time management, leading change.
   - **AI & technology** (4): AI transformation roadmap, AI governance and regulation, becoming data-driven, cybersecurity for boards.
   - **Risk & governance** (5): enterprise risk, crisis management (first 72 hours), working with your board, investor updates, ESG.
2. **Your company's knowledge**: the profile in Settings and the notes in Knowledge (strategy, customers, pricing, policies, anything you write down). The assistant can also save new notes when you ask it to remember something.
3. **Live data through tools**: it reads and acts on the database with 20 tools. It can:
   - read the overview and any metric series;
   - forecast and run scenarios;
   - search the playbooks and notes;
   - prepare reports;
   - list records;
   - create tasks, OKRs, initiatives, risks, decisions, SWOT items, competitors, deals and meetings;
   - update records;
   - save documents.
   Every change it makes shows up as an action card with a link, and goes into the activity log. Viewers get read-only tools.
4. **Web search** (optional) for market and competitor questions.

To teach it more about your business, add notes in **Knowledge → Company notes**, or tell it "remember that …". To add a playbook, add an entry to `server/knowledge/playbooks.js`.

**Without an AI key**, Meridian uses a built-in assistant. It answers the common questions (the briefing, cash and runway, revenue, the pipeline, risks, OKRs, forecasts), prepares reports, and creates tasks and risks from plain sentences. So the app still works fully offline.

### How it calls Claude

`server/assistant/agent.js` runs its own tool loop on the Claude Messages API and streams it to the browser. The loop runs in the app because its tools work on the app's own database, it logs and checks every change, and it falls back to the built-in assistant when AI is off.

- **Model**: `claude-opus-5-5` (change it with `MERIDIAN_AI_MODEL`). Adaptive thinking, effort `medium`, prompt caching.
- **Refusal fallback** is on (`fallbacks: "default"`). If the model declines a request, the API retries it on a suitable fallback model instead of returning nothing.
- **Web search** is on by default. Set `MERIDIAN_WEB_SEARCH=off` to turn it off.
- Each tool input is checked against its schema before it runs. A bad input goes back to the model as an error, and nothing is written.

## Run it

You need **Node.js 22.13 or later** (it uses the built-in `node:sqlite`).

```bash
cd meridian
npm install
npm run build
npm start
```

Open http://localhost:3000. The first start loads a demo company, *Kestrel Analytics (demo)*, with three years of daily data. All three demo users have the password `Meridian@2026`:

| Login | Role |
|---|---|
| ceo@meridian.demo | Owner (Aditi Rao, CEO) |
| cfo@meridian.demo | Executive (Kabir Shah, CFO) |
| board@meridian.demo | Viewer (Meera Iyer, board member) |

For development with hot reload (API on :3000, UI on :5173):

```bash
npm run dev
```

Other commands:

```bash
npm test             # API, forecasting, dates and the AI agent loop (against a local stand-in API)
npm run reset-demo   # wipe the database and reload the demo company
```

### Turn on the AI assistant

Do one of the following.

- **Sign in with the Anthropic CLI.** Run `ant auth login`, then start Meridian with `MERIDIAN_AI=on`. No key is needed.
- **Use an API key.** Copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`. `npm start` reads `.env` automatically.

**Settings → AI** shows whether the assistant is on.

### Start with your own company instead of the demo

Set these before the **first** start (with an empty `data/` folder):

```bash
SEED=empty ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='a-long-password-1' COMPANY_NAME='Your Company' npm start
```

Then fill in **Settings → Company**, and load your history in **Financials → Data**. You can download a CSV template there, and daily, weekly or monthly rows all work.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Where the server listens |
| `DATA_DIR` | `./data` | Folder for the SQLite database |
| `ANTHROPIC_API_KEY` | none | Turns on the AI assistant |
| `MERIDIAN_AI` | auto | `on` to use an `ant auth login` profile; `off` to force the built-in assistant |
| `MERIDIAN_AI_MODEL` | `claude-opus-5-5` | Claude model for the assistant |
| `MERIDIAN_WEB_SEARCH` | on | `off` turns off web research |
| `COOKIE_SECURE` | `false` | `true` when served over HTTPS |
| `TRUST_PROXY` | none | Proxy hops to trust behind a load balancer (for example `1`) |
| `SEED` | `demo` | `empty` starts with no data and your own admin login (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `COMPANY_NAME`) |
| `MERIDIAN_TODAY` | today | Pins "today" (YYYY-MM-DD), for demos and tests |

## Deploy

**Docker**

```bash
docker build -t meridian ./meridian
```

```bash
docker run -p 3000:3000 -v meridian-data:/app/data -e ANTHROPIC_API_KEY=... meridian
```

Keep `/app/data` on a volume, because it holds the database.

**Render (free)**: `meridian/render.yaml` is a Blueprint for a free Docker web service.

1. Sign up at [render.com](https://render.com) with your GitHub account. The free tier needs no paid plan.
2. Choose **New → Blueprint** and connect this repository.
3. Set **Branch** to the branch that holds `meridian/`, and **Blueprint Path** to `meridian/render.yaml`.
4. When asked for `ANTHROPIC_API_KEY`, leave it blank to use the built-in assistant, then choose **Apply**.

The first build takes a few minutes. The app is then at `https://meridian-ceo.onrender.com`, or a similar address that Render shows you.

On the free tier the app sleeps after 15 minutes without visitors, and the next visit takes about a minute to wake it. Its disk isn't kept either, so every restart reloads the demo company. That suits a demo. To keep real data, switch the service to a paid instance and add a disk; the commented lines in `render.yaml` show how.

The demo logins are shown on the sign-in page, so anyone with the link can sign in and make changes. Don't put real company data, or an Anthropic API key, on a public demo. For real use, start with `SEED=empty` and your own admin login.

**On Claude (no server)**: `npm run build:claude` builds a version that runs entirely in the browser, as a Claude artifact. Its output goes to `dist-claude/`.

- The same route handlers, services and SQLite database run in the page. SQLite is sql.js, loaded from a CDN.
- The company's data is saved in the artifact's storage, so everyone who can open the page shares it.
- The assistant uses Claude through the viewer's own claude.ai account, so it needs no API key. It has the same 20 tools, but no web search.
- Reports download through the artifact.
- There are no logins: the page acts as the company's owner. Anyone you share it with as a Viewer can look but not save changes.

The code is in `client/src/claude/`, and `client/vite.claude.config.js` swaps in the browser stand-ins.

## Security notes

- Passwords are hashed with scrypt. Sessions use an HTTP-only, SameSite cookie.
- Every write needs a CSRF header.
- Content-Security-Policy and other security headers are set.
- CSV exports are protected against spreadsheet formula injection.
- Roles are enforced on the server, for the API and for the assistant's tools.

## Project layout

```
meridian/
  server/
    index.js, app.js          server start-up and Express app
    db.js, seed.js            schema and demo data
    auth.js                   passwords, sessions, roles, CSRF
    lib/                      dates and fiscal periods, metrics, forecasting, formatting, PDF writer
    services/                 business data, reports, knowledge, records, AI helpers
    assistant/                agent loop, tools, built-in (offline) assistant
    knowledge/playbooks.js    the CEO playbook library
    routes/                   the API
  client/src/
    pages/                    one file per screen
    components/               UI kit, charts, assistant, layout
    lib/                      API client, formatting, hooks
  tests/                      node:test suites
```
