// Astra inference service: a small, self-hosted HTTP server that runs an open-weight GGUF model
// with llama.cpp (through node-llama-cpp) on this machine. Bright Board talks to it with the
// common chat-completions request shape, so any compatible self-hosted server (llama.cpp's own
// llama-server, for example) can stand in for it. No paid or cloud provider is involved.
//
//   ASTRA_MODEL=/models/model.gguf npm start
//
// Settings (environment):
//   ASTRA_MODEL        path to a .gguf model file (required)
//   ASTRA_HOST         address to listen on (default 127.0.0.1: this machine only)
//   ASTRA_PORT         port (default 4200)
//   ASTRA_KEY          shared key; required when ASTRA_HOST is not a loopback address, so other
//                      devices on the network cannot use the model without it
//   ASTRA_CONTEXT      context size in tokens (default 4096)
//   ASTRA_THREADS      CPU threads (default: what llama.cpp picks)
//   ASTRA_GPU          "auto" to use a GPU when one is available (default: CPU only)
//   ASTRA_TIMEOUT_MS   longest time for one answer (default 120000)
//   ASTRA_MAX_QUEUE    requests allowed to wait (default 8)
//
// One request runs at a time; others wait in a short queue. Requests and answers are not logged
// or stored. The model is constrained to the JSON schema a request sends, when it sends one.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { getLlama, LlamaChatSession } from 'node-llama-cpp';

const env = process.env;
const int = (v, d) => (v == null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const HOST = env.ASTRA_HOST || '127.0.0.1';
const PORT = int(env.ASTRA_PORT, 4200);
const KEY = env.ASTRA_KEY || '';
const CONTEXT = int(env.ASTRA_CONTEXT, 4096);
const TIMEOUT = int(env.ASTRA_TIMEOUT_MS, 120_000);
const MAX_QUEUE = int(env.ASTRA_MAX_QUEUE, 8);
const MAX_BODY = 1024 * 1024;
const loopback = (h) => h === 'localhost' || h === '::1' || /^127\./.test(h);

if (!env.ASTRA_MODEL || !fs.existsSync(env.ASTRA_MODEL)) {
  console.error('Set ASTRA_MODEL to the path of a .gguf model file. See docs/ASTRA.md.');
  process.exit(1);
}
if (!loopback(HOST) && KEY.length < 24) {
  console.error('Listening beyond this machine needs ASTRA_KEY (24+ random characters).');
  process.exit(1);
}

const modelName = path.basename(env.ASTRA_MODEL);
const started = Date.now();
const llama = await getLlama({ gpu: env.ASTRA_GPU === 'auto' ? 'auto' : false });
const model = await llama.loadModel({ modelPath: env.ASTRA_MODEL });
const context = await model.createContext({ contextSize: CONTEXT, sequences: 1, ...(env.ASTRA_THREADS ? { threads: int(env.ASTRA_THREADS, 0) } : {}) });
const sequence = context.getSequence();
console.log(`Astra service: ${modelName} loaded in ${((Date.now() - started) / 1000).toFixed(1)} s (${llama.gpu || 'CPU'}, context ${context.contextSize}).`);

const grammars = new Map();
async function grammarFor(schema) {
  const k = JSON.stringify(schema);
  if (!grammars.has(k)) {
    if (grammars.size > 32) grammars.clear();
    grammars.set(k, await llama.createGrammarForJsonSchema(schema));
  }
  return grammars.get(k);
}

// Requests run one at a time.
let chain = Promise.resolve();
let waiting = 0;
function queued(fn) {
  if (waiting >= MAX_QUEUE) { const e = new Error('Astra is busy. Try again in a moment.'); e.status = 503; throw e; }
  waiting += 1;
  const run = chain.then(fn, fn);
  chain = run.catch(() => {}).finally(() => { waiting -= 1; });
  return run;
}

async function complete(body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length || messages.length > 40) throw Object.assign(new Error('messages must hold 1 to 40 items.'), { status: 400 });
  const text = (m) => (typeof m?.content === 'string' ? m.content : '');
  const last = messages[messages.length - 1];
  if (last.role !== 'user') throw Object.assign(new Error('The last message must come from the user.'), { status: 400 });
  const history = [];
  for (const m of messages.slice(0, -1)) {
    if (m.role === 'system') history.push({ type: 'system', text: text(m) });
    else if (m.role === 'user') history.push({ type: 'user', text: text(m) });
    else if (m.role === 'assistant') history.push({ type: 'model', response: [text(m)] });
  }
  const schema = body.response_format?.type === 'json_schema' ? body.response_format.json_schema?.schema : null;
  const grammar = schema ? await grammarFor(schema) : undefined;
  const maxTokens = Math.min(Math.max(int(body.max_tokens, 512), 1), 2048);
  const temperature = Math.min(Math.max(Number(body.temperature ?? 0.2), 0), 1.5);

  return queued(async () => {
    sequence.clearHistory();
    const session = new LlamaChatSession({ contextSequence: sequence, autoDisposeSequence: false });
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT);
    const t0 = Date.now();
    try {
      session.setChatHistory(history);
      let finish = 'stop';
      const out = await session.prompt(text(last), {
        grammar, maxTokens, temperature, signal: ac.signal, stopOnAbortSignal: true,
        onTextChunk: undefined,
      }).catch((e) => { if (ac.signal.aborted) { finish = 'timeout'; return ''; } throw e; });
      const promptTokens = sequence.tokenMeter?.usedInputTokens ?? null;
      const completionTokens = model.tokenize(out).length;
      if (completionTokens >= maxTokens) finish = 'length';
      return {
        id: `astra-${crypto.randomUUID()}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: modelName,
        choices: [{ index: 0, message: { role: 'assistant', content: out }, finish_reason: finish }],
        usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens }, timing_ms: Date.now() - t0,
      };
    } finally {
      clearTimeout(timer);
      session.dispose({ disposeSequence: false });
    }
  });
}

function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
function authorised(req) {
  if (!KEY) return true;
  const got = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(KEY);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

const server = http.createServer(async (req, res) => {
  try {
    if (!authorised(req)) return send(res, 401, { error: { message: 'Missing or wrong key.' } });
    const url = new URL(req.url, 'http://astra');
    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, { ok: true, service: 'astra', model: modelName, contextSize: context.contextSize, gpu: llama.gpu || false, busy: waiting });
    }
    if (req.method === 'GET' && url.pathname === '/v1/models') return send(res, 200, { object: 'list', data: [{ id: modelName, object: 'model', owned_by: 'local' }] });
    if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
      let size = 0;
      const chunks = [];
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY) return send(res, 413, { error: { message: 'Request too large.' } });
        chunks.push(c);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: { message: 'Body must be JSON.' } }); }
      return send(res, 200, await complete(body));
    }
    send(res, 404, { error: { message: 'Not found.' } });
  } catch (e) {
    send(res, e.status || 500, { error: { message: e.status ? e.message : 'The model could not answer.' } });
    if (!e.status) console.error('Astra service error:', e.message);
  }
});
server.requestTimeout = TIMEOUT + 30_000;
server.listen(PORT, HOST, () => console.log(`Astra service listening on http://${HOST}:${PORT}${KEY ? ' (key required)' : ''}`));
const stop = async () => { server.close(); await context.dispose(); await model.dispose(); await llama.dispose(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
