// Astra web research with a fake Google endpoint (no real request is made): only an approved,
// public query leaves the server; organisation opt-in, server credentials and the daily cap are
// enforced; citations come from grounding metadata; links are checked; without live lookup an
// Open Google Search link is offered and the answer says lookup was unavailable.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { sanitiseQuery, markCitations, publicHttpsUrl } from '../../server/astra/web.js';

const calls = [];
let mode = 'ok';
const ANSWER = 'Light travels at about 299,792 km per second in a vacuum. Glass slows it to about two thirds of that. See https://made-up.example/light for more.';
const seg = (text) => { const start = Buffer.byteLength(ANSWER.slice(0, ANSWER.indexOf(text))); return { startIndex: start, endIndex: start + Buffer.byteLength(text), text }; };
async function fakeFetch(url, init = {}) {
  calls.push({ url: String(url), init });
  const u = new URL(url);
  if (u.hostname === 'vertexaisearch.cloud.google.com') {
    const target = { '/r/1': 'https://www.nist.gov/si-redefinition/meter', '/r/2': 'https://en.wikipedia.org/wiki/Speed_of_light', '/r/3': 'http://192.168.1.10/admin' }[u.pathname];
    return new Response(null, { status: 302, headers: target ? { location: target } : {} });
  }
  if (u.hostname === 'generativelanguage.googleapis.com') {
    if (mode === '429') return new Response('{}', { status: 429 });
    return Response.json({
      modelVersion: 'fake-grounded-model',
      candidates: [{
        content: { parts: [{ text: ANSWER }] },
        groundingMetadata: {
          webSearchQueries: ['speed of light in vacuum'],
          searchEntryPoint: { renderedContent: '<div class="chips"><a href="https://www.google.com/search?q=speed+of+light">speed of light</a></div>' },
          groundingChunks: [
            { web: { uri: 'https://vertexaisearch.cloud.google.com/r/1', title: 'nist.gov' } },
            { web: { uri: 'https://vertexaisearch.cloud.google.com/r/2', title: 'wikipedia.org' } },
            { web: { uri: 'https://vertexaisearch.cloud.google.com/r/3', title: 'intranet' } },
          ],
          groundingSupports: [
            { segment: seg('Light travels at about 299,792 km per second in a vacuum.'), groundingChunkIndices: [0, 1], confidenceScores: [0.9, 0.8] },
            { segment: seg('Glass slows it to about two thirds of that.'), groundingChunkIndices: [1, 7] },
          ],
        },
      }],
    });
  }
  throw new Error(`unexpected fetch ${url}`);
}

let srv; let owner; let tara; let student;
before(async () => {
  srv = await startServer({ env: { BB_GEMINI_API_KEY: 'test-key-not-a-real-key', BB_ASTRA_WEB_MODEL: 'fake-grounded-model', BB_ASTRA_WEB_DAILY: '3' } }, { fetchImpl: fakeFetch });
  ({ c: owner } = await makeOwner(srv, 'web-org', 'owner@web.test', 'Olu'));
  ({ c: tara } = await makeMember(srv, owner, { email: 'tara@web.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara Singh' }));
  ({ c: student } = await makeMember(srv, owner, { email: 'sam@web.test', memberId: 'S-1', role: 'student', displayName: 'Sam' }));
});
after(async () => { await srv.close(); });

test('the public query drops names, contacts, IDs and money but keeps ordinary facts', () => {
  const r = sanitiseQuery('Tara Singh asked: is ₹3,30,000 enough? email tara@web.test or +91 98765 43210, S-1, acct 12345678. COVID-19 cases 2020-2024 and speed 299,792 km/s', { names: ['Tara Singh', 'S-1'] });
  assert.equal(r.query, 'asked: is enough? email or , , acct . COVID-19 cases 2020-2024 and speed 299,792 km/s');
  assert.deepEqual(r.removed.sort(), ['email address', 'long number', 'money amount', 'name', 'phone number']);
  assert.equal(sanitiseQuery('x'.repeat(500)).query.length <= 200, true);
  assert.equal(publicHttpsUrl('http://example.org'), null);
  assert.equal(publicHttpsUrl('https://10.0.0.2/x'), null);
  assert.equal(publicHttpsUrl('https://user:pw@example.org/'), null);
  assert.ok(publicHttpsUrl('https://example.org/a'));
  assert.equal(markCitations('नमस्ते दुनिया', [{ segment: { endIndex: Buffer.byteLength('नमस्ते') }, groundingChunkIndices: [0] }], ['w1']), 'नमस्ते [w1] दुनिया');
});

test('prepare shows the exact query and sends nothing; without the organisation’s opt-in only a Google link is offered', async () => {
  const p = await tara.post('/api/astra/web/prepare', { prompt: 'Tara Singh wants the speed of light in glass' });
  assert.equal(p.status, 200);
  assert.equal(p.data.query, 'wants the speed of light in glass');
  assert.deepEqual(p.data.removed, ['name']);
  assert.equal(p.data.live, false);
  assert.equal(p.data.reason, 'org_off');
  assert.equal(p.data.openUrl, 'https://www.google.com/search?q=wants%20the%20speed%20of%20light%20in%20glass&safe=active');
  const s = await tara.post('/api/astra/web/search', { query: p.data.query });
  assert.equal(s.data.mode, 'unavailable');
  assert.match(s.data.answer, /^Live lookup was not available\./);
  assert.equal(calls.length, 0, 'nothing was sent to Google');
  assert.equal((await student.post('/api/astra/web/prepare', { prompt: 'speed of light' })).status, 403);
});

test('with opt-in, an approved query is answered with grounded citations and checked links', async () => {
  await owner.put('/api/admin/settings', { astraWeb: true });
  const bad = await tara.post('/api/astra/web/search', { query: 'speed of light for Tara Singh' });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error, 'query_not_public');
  assert.equal(calls.length, 0);

  const r = await tara.post('/api/astra/web/search', { query: 'speed of light in vacuum and glass', language: 'en' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.mode, 'live');
  const sent = calls.find((c) => c.url.includes('generativelanguage'));
  assert.equal(sent.url, 'https://generativelanguage.googleapis.com/v1beta/models/fake-grounded-model:generateContent');
  assert.equal(sent.init.headers['x-goog-api-key'], 'test-key-not-a-real-key');
  const body = JSON.parse(sent.init.body);
  assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: 'speed of light in vacuum and glass' }] }]);
  assert.deepEqual(body.tools, [{ googleSearch: {} }]);
  assert.equal(r.data.answer, 'Light travels at about 299,792 km per second in a vacuum. [w1] [w2] Glass slows it to about two thirds of that. [w2] See [link removed] for more.');
  assert.deepEqual(r.data.cited, ['w1', 'w2']);
  assert.deepEqual(r.data.sources.map((s) => [s.id, s.url, s.publisher]), [
    ['w1', 'https://www.nist.gov/si-redefinition/meter', 'nist.gov'],
    ['w2', 'https://en.wikipedia.org/wiki/Speed_of_light', 'en.wikipedia.org'],
    ['w3', null, 'intranet'],
  ]);
  assert.equal(r.data.sources[2].via, 'https://vertexaisearch.cloud.google.com/r/3', 'a private target is never shown as the link');
  assert.ok(r.data.sources.every((s) => s.published === null && s.retrievedAt));
  assert.ok(r.data.notes.some((n) => /link that was not one of the search results/.test(n)));
  assert.ok(r.data.suggestionsHtml.includes('chips'));
  const a = srv.db.prepare("SELECT detail FROM audit_events WHERE action = 'astra.web' ORDER BY rowid DESC LIMIT 1").get();
  assert.ok(!/speed|light/i.test(a.detail), 'the audit log keeps no query text');
});

test('Google errors and the daily cap fall back to the Google link without another request', async () => {
  mode = '429';
  let r = await tara.post('/api/astra/web/search', { query: 'refractive index of water' });
  assert.equal(r.data.mode, 'unavailable');
  assert.match(r.data.answer, /quota/);
  mode = 'ok';
  r = await tara.post('/api/astra/web/search', { query: 'refractive index of diamond' });
  assert.equal(r.data.mode, 'live');
  const before = calls.length;
  r = await tara.post('/api/astra/web/search', { query: 'refractive index of glass' });
  assert.equal(r.data.mode, 'unavailable');
  assert.match(r.data.answer, /today’s web lookups/);
  assert.equal(calls.length, before);
  assert.equal((await tara.post('/api/astra/web/prepare', { prompt: 'x y' })).data.reason, 'cap');
});

test('a server without Google credentials says so and still offers the link', async () => {
  const bare = await startServer({}, { fetchImpl: fakeFetch });
  const { c: o } = await makeOwner(bare, 'web-bare', 'owner@bare.test', 'Bo');
  const { c: t } = await makeMember(bare, o, { email: 't@bare.test', memberId: 'T-1', role: 'teacher', displayName: 'Tim' });
  await o.put('/api/admin/settings', { astraWeb: true });
  const p = await t.post('/api/astra/web/prepare', { prompt: 'speed of light' });
  assert.equal(p.data.reason, 'not_configured');
  assert.ok(p.data.openUrl.startsWith('https://www.google.com/search?q='));
  assert.equal((await t.post('/api/astra/web/search', { query: 'speed of light' })).data.mode, 'unavailable');
  await bare.close();
});
