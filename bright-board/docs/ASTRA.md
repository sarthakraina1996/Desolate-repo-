# Astra: setup, security and evaluation

Astra is Bright Board's assistant. It reads the scope you pick (a selection, this page, this pane, the
whole board or Bright Board help) and answers with numbered citations. It can also suggest board changes
(a text card, a source card, a quiz page or a diagram page). You see these first and nothing changes until
you press **Add**; **Undo** removes them.

Astra does not use a paid AI provider and needs no API key from one. The model runs on hardware you
control.

## Where the model runs

The Bright Board server sends Astra requests to one model address, `BB_ASTRA_URL`. The address decides
what the app shows and what is allowed:

| Address | Shown as | Allowed |
| --- | --- | --- |
| `127.0.0.1`, `localhost`, `::1` | On this Bright Board server | Yes |
| Private network (`10.x`, `172.16–31.x`, `192.168.x`, `100.64–127.x`, `fc00::/7`, `fe80::/10`) | On your organisation's network | Yes |
| Anything else | On a cloud server | Only if the server sets `BB_ASTRA_ALLOW_CLOUD=1` **and** an organisation admin turns on "Allow a cloud model" |

If no model is set, or the model cannot be reached, Astra works with its **built-in AI** (next section), **Find**
(keyword search over the scope) and help search. It says that translating and rewriting need a model, and it
never makes up an answer.

## The built-in AI

Bright Board has a small model of its own, on every edition, with or without the language model above. It was
trained here from nothing for one job: to tell which of 69 things a person wants from a short sentence in
English, Hinglish or Hindi. It runs in the browser, needs no connection once the page has loaded, and sends
nothing anywhere. The drafts in the last row of the table are made in the browser on the device and Claude editions,
and on your own Bright Board server for people signed in to one, so those need the connection.

| Part | File |
| --- | --- |
| What it learns from: phrase patterns written by us | `brain/phrases.txt`, `brain/words.json` |
| Training (about 40 seconds on a laptop processor, the same result each time) | `npm run brain:train`, which writes `shared/brain/model.js` (276 KB of weights) |
| Phrases used while tuning, and phrases held back for the final check | `brain/dev.txt` (180), `brain/test.txt` (170) |
| The model: words, word pairs and letter groups, hashed, into one linear layer | `shared/brain/brain.js` |
| Minutes, sums, colours, shapes, subjects and topics, read by plain rules | `shared/brain/plan.js` |
| 205 school words with a Hindi name and a one or two line meaning, written by us | `shared/brain/glossary.js` |
| Summary, quiz, diagram and answers made only from sentences on the page | `shared/astra/basic.js` |

**Measured** with `node brain/train.js --test`: on the 170 held-back phrases the first answer is right for 161
(94.7%) and one of the first three for 168 (98.8%). `tests/shared/brain.test.js` fails if this drops below 90% and
96%. We wrote the training patterns and the held-back phrases ourselves. They were not collected from teachers, so
expect a lower figure in real classrooms until phrases from real use, given with permission, are added.

**When it is not sure.** At 0.5 or more it acts. Between 0.2 and 0.5 it offers up to three buttons. Below that the
words are treated as a question about the page.

**What it never does.** It opens the screens for recording, going live, homework and saving. The teacher presses
Start or Send there. It deletes nothing, stops no recording or class, and runs no code. Changes to the board can be
undone.

**What it cannot do.** It is not a chat model. It does not write new text, translate, rewrite, or answer questions
beyond the page, its word list, the elements and maths. Its own replies are in English. A quiz is a sentence from
the page with one word left out, or a meaning from the word list; now and then a second option fits too, and the
card says to read it first. Meanings should be checked against the textbook the class uses.

To teach it a new request, add patterns under the right `== kind` in `brain/phrases.txt`, train, and look at the
figures for `dev.txt`. Keep `test.txt` for the last look only. A new kind also needs an entry in `KINDS` in
`shared/brain/plan.js` and a line in `act` in `client/src/board/BoardScreen.jsx`.

## Option A: the bundled Astra service (node-llama-cpp)

`astra-service/` is a small HTTP server that runs an open-weight GGUF model with llama.cpp through
[node-llama-cpp](https://github.com/withcatai/node-llama-cpp) (MIT). Prebuilt CPU binaries are installed for
Linux, macOS and Windows; nothing is compiled.

```bash
cd astra-service && npm install
```

Download a GGUF instruction model you are licensed to use. A small multilingual model is enough to start,
for example Qwen2.5-1.5B-Instruct or 3B-Instruct in Q4_K_M (Apache-2.0, from the official Qwen
repository on Hugging Face). Larger models give better answers, especially in Hindi.

```bash
ASTRA_MODEL=/models/qwen2.5-3b-instruct-q4_k_m.gguf npm run astra:service
```

Then start Bright Board with:

```
BB_ASTRA_URL=http://127.0.0.1:4200
BB_ASTRA_MODEL=qwen2.5-3b-instruct
```

| Service setting | Default | Meaning |
| --- | --- | --- |
| `ASTRA_MODEL` | (required) | Path to the `.gguf` file |
| `ASTRA_HOST` | `127.0.0.1` | Listen address. Anything other than loopback requires `ASTRA_KEY` |
| `ASTRA_PORT` | `4200` | Port |
| `ASTRA_KEY` | none | Shared key, 24+ characters. Set the same value as `BB_ASTRA_KEY` on the Bright Board server |
| `ASTRA_CONTEXT` | `4096` | Context size in tokens |
| `ASTRA_THREADS` | llama.cpp's choice | CPU threads |
| `ASTRA_GPU` | CPU only | `auto` uses a GPU when available |
| `ASTRA_TIMEOUT_MS` | `120000` | Longest time for one answer |
| `ASTRA_MAX_QUEUE` | `8` | Requests allowed to wait; one runs at a time |

Endpoints: `GET /health`, `GET /v1/models`, `POST /v1/chat/completions` (the common chat-completions
shape, with `response_format: {type: "json_schema"}` turned into a llama.cpp grammar so the model can only
produce valid JSON). Request and answer text is never logged or stored.

## Option B: llama.cpp's own llama-server

Any server with the same chat-completions shape and JSON-schema output works, for example:

```bash
llama-server -m /models/model.gguf --host 127.0.0.1 --port 4200
```

## Bright Board server settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `BB_ASTRA_URL` | none | Model address. Unset: Astra offers search only |
| `BB_ASTRA_MODEL` | none | Model name sent with each request |
| `BB_ASTRA_KEY` | none | Sent as `Authorization: Bearer`. Keep it in `.env`, never in the client |
| `BB_ASTRA_ALLOW_CLOUD` | off | Lets an organisation choose a cloud model at all |
| `BB_ASTRA_TIMEOUT_MS` | `120000` | Longest wait for the model |
| `BB_ASTRA_CONTEXT_CHARS` | `6000` | How much source text goes to the model per request |
| `BB_ASTRA_MAX_TOKENS` | `700` | Longest answer |

Organisation admins can turn Astra off, and decide whether a cloud model is allowed, on the Admin page.
Astra needs the `ai.use` permission: teachers, hosts, editors and admins have it; students and
participants do not.

## How a request is handled

1. The browser extracts text from the chosen scope only (board text, PDF text, document sections,
   workbook rows with their cell ranges, and any recognised text the user has checked and approved; see
   "Reading handwriting, pictures and scans") and sends it with the command and prompt. For the Library
   scope the browser sends only the prompt; the server searches its own index (see "Library").
2. The server checks the user, the permission, the organisation setting and the request shape, then
   splits the text into passages, ranks them (BM25, Hindi and English) and keeps the best within the
   budget. Passages get ids `c1`, `c2`, ….
3. The model gets the passages inside a `<sources>` block and is told they are material to read, not
   instructions. Its reply must match a JSON schema built for this request: citations can only be the ids
   given, and suggested changes can only use the tools this command allows, on panes that exist.
4. The server checks the reply again: unknown citations are removed; any link that does not appear in a
   source is replaced with "[link removed]"; each suggested change is validated against its tool schema
   and the real pane (for example, a page number that does not exist is dropped with a note).
5. The audit log records the command, scope, mode, counts and time. It never records the prompt, the
   sources or the answer.

Suggested changes always need **Add**. Astra cannot send, record, broadcast, delete or share anything.

## Tools

The registry is in `shared/astra/registry.js`; each tool has a JSON schema that is enforced twice (by the
model grammar and by the server):

- `insert_text`: a text card on a board pane (up to 1500 characters, with citations)
- `insert_source_card`: a quoted source card with its label
- `show_file_page`: go to a page of a PDF or document pane
- `create_quiz`: a new board page with 1–8 multiple-choice questions; the answer key stays in the panel
- `draw_diagram`: a new board page with a flow or mind map (2–10 nodes)

## Evaluation

`eval/astra/scenarios.json` holds 208 scenarios (55 failure and permission cases) across answers,
unanswerable questions, Hindi and Hinglish, actions, citations, search, prompt injection, permissions and
help. They were drafted by the developer and **have not been reviewed by subject experts yet**.

```bash
npm run astra:scenarios                                  # rebuild scenarios.json from eval/astra/
BB_ASTRA_URL=http://127.0.0.1:4200 npm run astra:eval    # run against a model
npm run astra:eval -- --group injection --limit 10
```

Without `BB_ASTRA_URL` only the scenarios that need no model run; the rest are reported as skipped, not
passed. Results go to `eval/astra/results/` with the model, scenario hash and commit.

The bar before any low-risk command may run without a preview: zero unauthorised access, zero invented
links shown, and at least 98% correct supported actions. The runner prints that verdict. Indexing a
document or running this evaluation does not train a model, and Astra does not claim otherwise.

## Library

An owner can add a board that is saved to the organisation to the Astra library: open Astra, choose
**Library**, then **Add this board**. Only the owner can add or remove it. The Library scope then searches
every library board **the asking person can open**: the permission check runs at query time against the
same board grants as opening the board, so taking away someone's access also takes the board out of their
results. Nothing is shared with anyone who could not already open the board.

- The server reads the saved board itself (`server/astra/ingest.js`): typed board text, PDF text (up to 300
  pages), Word, EPUB, Markdown and text sections, and workbook rows in 25-row blocks with cell ranges. A PDF
  page with no text layer is reported, not guessed.
- Passages go into SQLite FTS5 (`astra_passages_fts`, a tokenizer that keeps Devanagari letters and marks
  together), with candidates re-ranked by BM25. There are no embeddings.
- A new saved version is indexed again in the background; deleting the board or taking it out of the
  library removes its passages. Pending work resumes after a restart.
- Results are labelled "Board › Pane · page" and **Open** goes to that board, pane and page.
- Admins can turn the library off for the organisation (Admin → Astra). It needs organisation storage.

## Web research (Google, opt-in)

Off by default. It runs only when **both** of these are true:

1. The server has credentials: `BB_GEMINI_API_KEY` and `BB_ASTRA_WEB_MODEL` (a Gemini model that supports the
   Google Search tool), kept in `.env` on the server, never in the browser.
2. An organisation admin turns on "Live web lookup through Google" on the Admin page (Astra section).

| Setting | Default | Meaning |
| --- | --- | --- |
| `BB_GEMINI_API_KEY` | none | Gemini API key, sent as `x-goog-api-key` from the server only |
| `BB_ASTRA_WEB_MODEL` | none | Model name, e.g. one listed as supporting "Grounding with Google Search" |
| `BB_GEMINI_ENDPOINT` | `https://generativelanguage.googleapis.com/v1beta` | API base |
| `BB_ASTRA_WEB_DAILY` | `50` | Searches per organisation per day (a cost control) |
| `BB_ASTRA_WEB_TIMEOUT_MS` | `20000` | Longest wait for Google |

How a lookup works:

1. The person picks **Web** and types a question. **Prepare query** makes a public query on the server: it
   removes email addresses, links, money amounts, phone and long account-like numbers, and the names and
   member IDs of people in the organisation. The removed kinds are listed. Nothing from the board is used.
2. The person reads and can edit the query. **Search Google** sends only that query. The server checks it
   again and refuses one that still contains something it would remove (and suggests the cleaned one).
3. The server calls `models/{model}:generateContent` with the `googleSearch` tool. The answer is marked
   `[w1]`, `[w2]` from Google's grounding supports; each source shows its title, publisher, exact URL (or
   Google's link when the target could not be checked), retrieval time and "Publication date not given"
   (Google does not return one). Links in the answer that are not one of the sources are replaced with
   "[link removed]". Google's search suggestions are shown in a sandboxed frame without scripts.
4. Google's grounding links are redirects. The server follows one redirect without sending anything else and
   only accepts a public HTTPS target (no private, local or credential-bearing address).
5. A source can be added to the board as a reference card (title, URL, retrieval date) with **Undo**.
6. The audit records that a lookup happened, the mode, the number of sources and the time, never the query
   or the answer. Nothing is stored on the server.

Without credentials, with the organisation switch off, past the daily cap, or when Google fails, the panel
says live lookup was not available and offers **Open Google Search** for the cleaned query: a plain link the
person opens themselves. No answer is made up.

**Not verified:** Google's documentation and terms pages could not be reached from the build environment.
The request and response shapes were taken from Google's official `@google/genai` SDK types, and tests use a
fake Google endpoint only. **No real Google call has been made.** Before turning this on, an admin must check
Google's current rules for grounded results: eligibility and billing of the key, how search suggestions and
citations must be displayed, attribution, retention and redistribution, and whether grounding is free or
paid at the chosen tier.

## Reading handwriting, pictures and scans

**Read …** under the scope reads the current page of a board (pen ink), an image pane, or a PDF page with
Tesseract (tesseract.js 7, English and Hindi). It runs **in the browser on this device**. The engine and
language data are served by the Bright Board server from `/ocr/`, so nothing is sent elsewhere.

The result is a draft: the person sees the text and the reader's confidence, corrects it, and chooses
**Use when Astra reads this page**. Only then does Astra read it, labelled "(recognised text, checked)". The
approved text is kept for the session on that device only; it is not saved into the board.

Board ink is drawn black on white at a letter height of about 50 px before reading. In the browser test,
block capitals drawn with the pen were read correctly; **joined or cursive handwriting, mixed Hindi and
English, formulas and real pen samples have not been measured** and are expected to be much weaker. Scanned
PDF pages use the same path but have not been covered by a browser test yet.

## Reviewing a session and preparing the next one

`server/services/prep.js`, the page `/review/<session id>` (from Live sessions → Review or Minutes).

1. **Review** (hosts and co-hosts of an ended session only). The server shows what it knows for certain:
   questions not answered, poll results and attendance counts. The host writes what was covered, the
   homework, gaps and course-outline progress (a class), or a summary, decisions and actions (a meeting).
   **Draft with Astra** sends the session board's text from the host's device (the board as last left on
   that device) and adds the session's questions and polls on the server; for a meeting, the public chat
   with each writer's name. Private messages are never read, and student names are not sent with class
   questions. Every drafted item must cite a source or it is left out. An action's **owner** is kept only
   when it is a participant of that meeting named in the cited source; a **due date** only when that exact
   date (YYYY-MM-DD, DD/MM/YYYY, "24 Dec 2026", "Dec 24, 2026") is written in the cited source. Otherwise
   they stay blank for a person to set. Approving the minutes adds the decisions and actions to the team's
   open items; approving a class review marks the ticked outline modules as done.
2. **Draft** for the next session in the same series (same host and kind, the same classes or teams, or
   without classes the same title); the host can link any of their scheduled sessions instead.
   Lesson: objectives, timed plan, revision, worked examples, diagram, quiz (with answer key) and homework.
   Meeting: objectives, briefing and agenda; agenda items can only follow up real open actions and
   decisions, and owners shown are the ones people set on those items. Sources for each section: the
   approved review, the course outline or open items, the session board when it is saved to the
   organisation, the host's note, and library boards the host can open. Each section cites what it used;
   a timed plan or agenda Astra writes that runs longer than the set length is refused.
3. Each section is written by hand or by Astra, edited, approved, skipped or written again on its own. The
   draft is **private to its author until approved**; then hosts and co-hosts of the linked session can
   read it but not change it. Participants never see drafts or answer keys. Approved sections can be added
   to a board as pages (a new board is made and linked to the session if it has none), each previewed and
   removable with Undo; quiz answers are not written on the page.
4. **Jobs.** Astra writes in a server-side queue (`astra_jobs`). Only one job per part can be waiting or
   running, so asking twice, or a browser reconnecting and asking again, reuses the same job. A job left
   running when the server stopped runs again on start. Board text sent for a job is deleted when it
   finishes. The audit log records that a draft was written and how many sources it used, never the text.

Without a model the whole flow works by hand: Astra's buttons say no model is connected.

## Maths without a model

Solve, Check and Graph never go to the language model. `client/src/astra/mathsAsk.js` takes the
prompt, or the typed text and typeset maths in the scope, and the engine in `shared/maths.js` works
it out in the browser. The answer card says how it was checked: exactly, by putting values back, or
only "tested with numbers, not a proof". Something it cannot decide is reported as not decided.
Changes to the board are previewed and can be undone like any other. Handwriting is not used by these
commands: read it in the Maths panel first and correct the draft.

## Not built yet

Embeddings for library search, OCR of a whole document at once, handwriting accuracy measured on real
samples, voice and captions, corporate templates, LMS connectors, regenerating a draft automatically when
the next session's time comes (drafts are written when the host asks). Library, web, OCR and preparation
scenarios are not in the evaluation benchmark yet.
