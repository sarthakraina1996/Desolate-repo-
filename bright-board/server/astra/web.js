// Web research for Astra through Grounding with Google Search on the Gemini API.
//
// Only a short public query leaves this server: never board content, files, names of people in
// the organisation, email addresses, phone numbers, IDs or money amounts. The person sees the
// exact query and approves it first. The server calls Google with its own key (never a person's
// Google sign-in), with a timeout, an output cap and a daily cap per organisation. Nothing from
// the reply is stored on the server.
//
// Request and response shapes follow the official @google/genai SDK types (generateContent with
// the googleSearch tool; groundingMetadata with groundingChunks, groundingSupports and
// searchEntryPoint). Google's pages on terms, display and retention could not be read from the
// build environment, so they must be checked before this is turned on (docs/ASTRA.md).
import { publicHttpsUrl } from '../../shared/astra/query.js';

export { sanitiseQuery, googleSearchUrl, publicHttpsUrl } from '../../shared/astra/query.js';

export const REDIRECT_HOSTS = new Set(['vertexaisearch.cloud.google.com']);

// Inserts [w1]-style markers after each supported segment. Segment offsets are UTF-8 bytes.
export function markCitations(text, supports, chunkIds) {
  const bytes = Buffer.from(text, 'utf8');
  const marks = new Map();
  for (const s of supports || []) {
    const end = s?.segment?.endIndex;
    const ids = (s?.groundingChunkIndices || []).map((i) => chunkIds[i]).filter(Boolean);
    if (!Number.isInteger(end) || end < 0 || end > bytes.length || !ids.length) continue;
    marks.set(end, [...new Set([...(marks.get(end) || []), ...ids])]);
  }
  let out = '';
  let pos = 0;
  for (const end of [...marks.keys()].sort((a, b) => a - b)) {
    // Never split a multi-byte character.
    let e = end;
    while (e < bytes.length && (bytes[e] & 0xc0) === 0x80) e += 1;
    out += bytes.subarray(pos, e).toString('utf8') + marks.get(end).map((id) => ` [${id}]`).join('');
    pos = e;
  }
  return out + bytes.subarray(pos).toString('utf8');
}

export function createWebResearch(cfg, { fetchImpl = globalThis.fetch } = {}) {
  const configured = Boolean(cfg?.key && cfg?.model);

  async function resolve(uri) {
    const u = publicHttpsUrl(uri);
    if (!u) return null;
    if (!REDIRECT_HOSTS.has(u.hostname)) return u.href;
    // Google returns links through its own redirect; read where it points without following it.
    try {
      const res = await fetchImpl(u.href, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(cfg.resolveTimeoutMs || 4000) });
      const loc = res.headers.get('location');
      const target = loc && publicHttpsUrl(new globalThis.URL(loc, u).href);
      return target ? target.href : null;
    } catch {
      return null;
    }
  }

  async function search({ query, language }) {
    if (!configured) { const e = new Error('not configured'); e.code = 'not_configured'; throw e; }
    const system = [
      'Answer the question from current Google Search results.',
      'Prefer primary and official sources. Check dates and say how recent the information is.',
      'If sources disagree or the evidence is weak, say so plainly. Do not guess.',
      'Keep it short: at most about 120 words.',
      `Answer in ${language}.`,
      'Do not include links in the answer text; sources are shown separately.',
    ].join(' ');
    const t0 = Date.now();
    const res = await fetchImpl(`${cfg.endpoint}/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(cfg.timeoutMs || 20000),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: query }] }],
        systemInstruction: { parts: [{ text: system }] },
        tools: [{ googleSearch: {} }],
        generationConfig: { maxOutputTokens: cfg.maxTokens || 700, temperature: 0.2 },
      }),
    });
    if (!res.ok) {
      const e = new Error(`Google answered ${res.status}`);
      e.code = res.status === 429 ? 'quota' : res.status === 401 || res.status === 403 ? 'denied' : 'failed';
      throw e;
    }
    const data = await res.json();
    const cand = data?.candidates?.[0];
    const text = (cand?.content?.parts || []).map((p) => (typeof p.text === 'string' ? p.text : '')).join('');
    const gm = cand?.groundingMetadata || {};
    const chunks = (gm.groundingChunks || []).slice(0, 10);
    const retrievedAt = new Date().toISOString();
    const resolved = await Promise.all(chunks.map((c) => (c?.web?.uri ? resolve(c.web.uri) : null)));
    const ids = chunks.map((_, i) => `w${i + 1}`);
    const sources = chunks.map((c, i) => {
      const via = publicHttpsUrl(c?.web?.uri || '');
      const url = resolved[i];
      const host = url ? new globalThis.URL(url).hostname.replace(/^www\./, '') : null;
      return {
        id: ids[i],
        title: String(c?.web?.title || host || 'Untitled result').slice(0, 200),
        publisher: host || String(c?.web?.domain || c?.web?.title || '').slice(0, 120) || null,
        url,
        via: via ? via.href : null,
        published: null,
        retrievedAt,
      };
    }).filter((s) => s.url || s.via);
    const keep = new Set(sources.map((s) => s.id));
    const supports = (gm.groundingSupports || []).map((s) => ({ ...s, groundingChunkIndices: (s.groundingChunkIndices || []).filter((i) => keep.has(ids[i])) }));
    return {
      text: markCitations(text, supports, ids),
      sources,
      queries: (gm.webSearchQueries || []).filter((q) => typeof q === 'string').slice(0, 8),
      suggestionsHtml: typeof gm.searchEntryPoint?.renderedContent === 'string' ? gm.searchEntryPoint.renderedContent.slice(0, 100_000) : null,
      model: String(data?.modelVersion || cfg.model),
      ms: Date.now() - t0,
    };
  }

  return { configured, search };
}
