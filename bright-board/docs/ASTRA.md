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

If no model is set, or the model cannot be reached, Astra stays available for **Find** (keyword search over
the scope) and help search, and says that answers need a model. It never makes up an answer.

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

The registry is in `server/astra/registry.js`; each tool has a JSON schema that is enforced twice (by the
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

## Not built yet

Embeddings for library search, OCR of a whole document at once, handwriting accuracy measured on real
samples, voice and captions, next-session preparation, specialist tools, LMS connectors. Library, web and
OCR scenarios are not in the evaluation benchmark yet.
