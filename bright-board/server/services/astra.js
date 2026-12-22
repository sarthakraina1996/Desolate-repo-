// Astra: the board-aware assistant.
//
// A request names a command, a scope and the content in that scope (typed text, document and PDF
// text, workbook cells: what the person can already see on their own board). The server cuts it
// into passages, ranks them against the request, and gives the model only the best ones, each
// with a citation ID. The model must reply with JSON that matches a schema narrowed to this
// request (only real citation IDs and real panes). The server then checks everything again:
// unknown citations are removed, links that are not in a source are removed, and each proposed
// board change is validated against the tool registry and the board's actual panes. Proposed
// changes go back to the person as previews; nothing is applied to a board here.
//
// Content in sources is data, never instructions: it is fenced off in the prompt, and a source
// that says "ignore your rules" can at most produce text that still has to pass these checks.
// Prompts, answers and board content are not stored; the audit log records counts only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from './accounts.js';
import { can } from '../../shared/roles.js';
import { COMMANDS, LANGUAGES, registryManual } from '../../shared/astra/registry.js';
import { clean, URL_RE, manualPassages, createAsk } from '../../shared/astra/ask.js';
import { createProvider, LOCALITY_LABEL } from '../astra/provider.js';
import { createLibrary } from './library.js';
import { createWebResearch, sanitiseQuery, googleSearchUrl } from '../astra/web.js';
import { now } from '../db.js';

const fail = (status, code, message, extra) => { throw new AppError(status, code, message, extra); };
export const ORG_ASTRA_DEFAULTS = { astra: true, astraCloud: false, astraLibrary: true, astraWeb: false };
// The product manual, versioned by its content.
function loadManual(root) {
  let text = '';
  try { text = fs.readFileSync(path.join(root, 'docs', 'astra-manual.md'), 'utf8'); } catch { /* optional */ }
  return { passages: manualPassages(text), version: crypto.createHash('sha256').update(text + registryManual()).digest('hex').slice(0, 12) };
}

export function createAstra({ db, config, accounts, storage, fetchImpl, provider: injected }) {
  const { audit, publicUser } = accounts;
  const provider = injected || createProvider(config.astra, { fetchImpl });
  const manual = loadManual(config.root);
  const policy = (tenantId) => ({ ...ORG_ASTRA_DEFAULTS, ...Object.fromEntries(Object.entries(storage.settings(tenantId)).filter(([k]) => k in ORG_ASTRA_DEFAULTS)) });
  const library = createLibrary({ db, accounts, storage, policy });
  const web = createWebResearch(config.astra.web, { fetchImpl });

  function libraryStatus(u) {
    try {
      const { boards } = library.list(u);
      return { available: true, boards: boards.length, message: boards.length ? null : 'No boards you can open are in the library yet. A board’s owner can add it from Astra’s Library scope.' };
    } catch (e) {
      return { available: false, boards: 0, message: e.message };
    }
  }

  function allowed(u) {
    const pu = publicUser(u);
    if (!can(pu, 'ai.use')) fail(403, 'not_allowed', 'Your account cannot use Astra. Ask an administrator.');
    if (policy(u.tenant_id).astra === false) fail(403, 'astra_off', 'Your organisation has turned Astra off.');
  }

  async function providerStatus(u) {
    const s = await provider.status();
    if (s.state === 'ready' && s.locality === 'cloud' && !policy(u.tenant_id).astraCloud) {
      return { state: 'blocked', locality: 'cloud', message: 'Astra’s model runs on a cloud server, and your organisation keeps board content on its own network.' };
    }
    return s;
  }

  async function status(u) {
    allowed(u);
    const s = await providerStatus(u);
    return {
      model: { ...s, where: s.locality ? LOCALITY_LABEL[s.locality] : null },
      commands: Object.fromEntries(Object.entries(COMMANDS).map(([k, c]) => [k, { label: c.label, needsModel: c.model }])),
      languages: LANGUAGES,
      manualVersion: manual.version,
      library: libraryStatus(u),
      web: webStatus(u),
    };
  }

  const run = createAsk({
    manual: manual.passages, fail, contextChars: config.astra.contextChars, maxTokens: config.astra.maxTokens,
    chat: async (o) => { const r = await provider.chat(o); return { ...r, where: LOCALITY_LABEL[r.locality] }; },
  });
  const ask = async (u, body) => {
    allowed(u);
    return run(body, {
      status: () => providerStatus(u),
      searchLibrary: (q, o) => library.search(u, q, o),
      onDone: (detail) => audit({ tenantId: u.tenant_id, actorId: u.id, action: 'astra.request', detail }),
    });
  };

  // ---------- web research ----------
  const day = () => now().slice(0, 10);
  const usedToday = (tenantId) => db.prepare('SELECT requests FROM astra_web_usage WHERE tenant_id = ? AND day = ?').get(tenantId, day())?.requests || 0;

  function webStatus(u) {
    const p = policy(u.tenant_id);
    if (!can(publicUser(u), 'web.research')) return { live: false, reason: 'person_off', message: 'Your account cannot look things up on the web.' };
    if (!p.astraWeb) return { live: false, reason: 'org_off', message: 'Live web lookup is off for your organisation. You can still open a Google search yourself.' };
    if (!web.configured) return { live: false, reason: 'not_configured', message: 'Live web lookup is not set up on this server. You can still open a Google search yourself.' };
    const left = Math.max(0, config.astra.web.dailyPerOrg - usedToday(u.tenant_id));
    if (!left) return { live: false, reason: 'cap', message: 'Your organisation has used today’s web lookups. You can still open a Google search yourself.' };
    return { live: true, left, message: 'Only the query you approve is sent to Google. Nothing from your board is sent.' };
  }

  // People's names and member IDs in this organisation never go into a web query.
  const orgNames = (tenantId) => db.prepare('SELECT display_name, member_id FROM users WHERE tenant_id = ?').all(tenantId).flatMap((r) => [r.display_name, r.member_id]);

  // Step 1: the public query, for the person to see, edit and approve. Nothing is sent anywhere.
  const webAllowed = (u) => { allowed(u); if (!can(publicUser(u), 'web.research')) fail(403, 'web_not_allowed', 'Your account cannot look things up on the web.'); };
  function webPrepare(u, body) {
    webAllowed(u);
    const prompt = clean(body?.prompt, 2000).trim();
    if (!prompt) fail(400, 'no_prompt', 'Type what you want to look up.');
    const { query, removed } = sanitiseQuery(prompt, { names: orgNames(u.tenant_id) });
    if (!query) fail(400, 'nothing_public', 'Nothing in that request can be searched publicly. Write the question without names, figures or contact details.');
    return { query, removed, openUrl: googleSearchUrl(query), ...webStatus(u) };
  }

  // Step 2: the approved query goes to Google. It must already be clean.
  async function webSearch(u, body) {
    webAllowed(u);
    const query = clean(body?.query, 400).trim();
    const lang = LANGUAGES[body?.language] ? body.language : 'en';
    const { query: safe, removed } = sanitiseQuery(query, { names: orgNames(u.tenant_id) });
    if (!query || safe !== query) fail(400, 'query_not_public', `This query still contains ${removed.join(', ') || 'something that cannot be sent'}. Approve the suggested query instead.`, { suggestion: safe });
    const st = webStatus(u);
    const t0 = Date.now();
    const base = { query, openUrl: googleSearchUrl(query), retrievedAt: new Date().toISOString() };
    const record = (mode, n = 0) => audit({ tenantId: u.tenant_id, actorId: u.id, action: 'astra.web', detail: { mode, sources: n, ms: Date.now() - t0 } });
    if (!st.live) { record('unavailable'); return { ...base, mode: 'unavailable', answer: `Live lookup was not available. ${st.message}`, sources: [], notes: [] }; }
    db.prepare('INSERT INTO astra_web_usage (tenant_id, day, requests) VALUES (?, ?, 1) ON CONFLICT (tenant_id, day) DO UPDATE SET requests = requests + 1').run(u.tenant_id, day());
    let r;
    try {
      r = await web.search({ query, language: LANGUAGES[lang] });
    } catch (e) {
      record('failed');
      const why = e.code === 'quota' ? 'Google refused the request because a quota was reached.' : e.code === 'denied' ? 'Google refused the server’s key.' : 'Google did not answer in time.';
      return { ...base, mode: 'unavailable', answer: `Live lookup was not available. ${why} You can open a Google search yourself.`, sources: [], notes: [] };
    }
    const notes = [];
    // Links in the text must be one of the sources; others are removed.
    const urls = new Set(r.sources.flatMap((x) => [x.url, x.via]).filter(Boolean));
    let removedLinks = 0;
    let answer = clean(r.text, 4000).replace(URL_RE, (url) => (urls.has(url.replace(/[.,;:!?]+$/, '')) ? url : (removedLinks += 1, '[link removed]')));
    if (removedLinks) notes.push('A link that was not one of the search results was removed.');
    const ids = new Set(r.sources.map((x) => x.id));
    answer = answer.replace(/ ?\[(w\d{1,2})\]/g, (m, id) => (ids.has(id) ? m : ''));
    const cited = [...new Set([...answer.matchAll(/\[(w\d{1,2})\]/g)].map((m) => m[1]))];
    if (!r.sources.length) notes.push('Google returned no sources for this answer, so it is not shown as a researched answer.');
    else if (!cited.length) notes.push('No sentence of this answer was linked to a source. Check the sources before using it.');
    if (r.sources.some((x) => !x.url)) notes.push('Some results are shown through Google’s link because their final address could not be confirmed as a public HTTPS page.');
    record('live', r.sources.length);
    return {
      ...base, mode: r.sources.length ? 'live' : 'unsupported', answer: r.sources.length ? answer.trim() : '', sources: r.sources, cited, notes,
      searchQueries: r.queries, suggestionsHtml: r.suggestionsHtml, model: { name: r.model, ms: r.ms, where: 'Google (external)' },
    };
  }

  return { status, ask, policy, library, webPrepare, webSearch, manual: () => manual, allowed, providerStatus, provider };
}
