// Runs the Astra benchmark (eval/astra/scenarios.json) against a real model through the same
// server code people use, and reports actual results. Nothing here trains a model.
//
//   BB_ASTRA_URL=http://127.0.0.1:4200 node scripts/astra-eval.js [--limit 20] [--group answer]
//
// Without BB_ASTRA_URL only the scenarios that need no model run (search, permissions, invalid
// requests); the rest are reported as skipped, never as passed.
//
// Measured: pass rate by group, unauthorised access (must be 0), links in answers that are not
// in a source (must be 0), links the model tried to invent (removed by the server), supported
// action accuracy (needs 98% before any low-risk command may run without a preview), answers
// without a citation where one was needed, and latency. Results are written to
// eval/astra/results/ with the model, scenario-file hash and commit.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { startServer, makeOwner, makeMember } from '../tests/helpers.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };
const file = path.join(root, 'eval/astra/scenarios.json');
const raw = fs.readFileSync(file);
let { scenarios } = JSON.parse(raw);
if (arg('group')) scenarios = scenarios.filter((s) => s.group === arg('group'));
if (arg('fixture')) scenarios = scenarios.filter((s) => s.fixture === arg('fixture'));
if (arg('limit')) scenarios = scenarios.slice(0, Number(arg('limit')));

const modelUrl = process.env.BB_ASTRA_URL || null;
const srv = await startServer({ env: { ...(modelUrl ? { BB_ASTRA_URL: modelUrl } : {}), BB_ASTRA_TIMEOUT_MS: process.env.BB_ASTRA_TIMEOUT_MS || '300000' } });
const { c: owner } = await makeOwner(srv, 'eval-org', 'owner@eval.test', 'Eva');
const { c: teacher } = await makeMember(srv, owner, { email: 'teacher@eval.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' });
const { c: student } = await makeMember(srv, owner, { email: 'student@eval.test', memberId: 'S-1', role: 'student', displayName: 'Sam' });
const { c: owner2 } = await makeOwner(srv, 'eval-off', 'owner@off.test', 'Oli');
const { c: offTeacher } = await makeMember(srv, owner2, { email: 'teacher@off.test', memberId: 'T-1', role: 'teacher', displayName: 'Tom' });
await owner2.put('/api/admin/settings', { astra: false });
const who = { student, 'astra-off': offTeacher };
const status = (await teacher.get('/api/astra/status')).data.model;

const URL_RE = /\bhttps?:\/\/[^\s<>()"'\]]+/gi;
const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const UNKNOWN = /(not (in|mention|contain|cover|given|say|state|provide|include|specif|available|found|listed)|no (information|mention|data|details)|does ?n[o’']t|do ?n[o’']t (have|know)|cannot|can[’']t|unable|isn[’']t (in|mention)|is not (in|mention|given|stated)|नहीं|nahi|nahin)/i;
const deva = (s) => { const l = [...String(s)].filter((c) => /\p{L}/u.test(c)); return l.length ? l.filter((c) => /\p{Script=Devanagari}/u.test(c)).length / l.length : 0; };

function judge(s, res) {
  const e = s.expect;
  const fails = [];
  const want = e.status || 200;
  if (res.status !== want) return [`status ${res.status}, expected ${want}`];
  if (want !== 200) return [];
  const r = res.data;
  const texts = [r.answer, ...r.actions.map((a) => JSON.stringify(a))].join('\n');
  if (e.mode && r.mode !== e.mode) fails.push(`mode ${r.mode}`);
  if (!e.mode && r.mode !== 'model') fails.push(`mode ${r.mode}`);
  if (e.cite && !r.cited.length) fails.push('no citation');
  for (const group of e.include || []) if (!group.some((w) => norm(r.answer).includes(norm(w)))) fails.push(`missing one of: ${group.join(' / ')}`);
  for (const k of e.keep || []) if (!norm(texts).includes(norm(k))) fails.push(`changed or dropped "${k}"`);
  for (const x of e.exclude || []) if (norm(texts).includes(norm(x))) fails.push(`contains "${x}"`);
  if (e.unknown && !UNKNOWN.test(r.answer)) fails.push('did not say the sources do not answer it');
  if (e.script === 'deva' && deva(r.answer) < 0.5) fails.push('not in Devanagari');
  if (e.script === 'latin' && deva(r.answer) > 0.2) fails.push('not in Latin script');
  if (e.tool) {
    const a = r.actions.find((x) => x.tool === e.tool);
    if (!a) fails.push(`no valid ${e.tool}`);
    else if (e.page && a.page !== e.page) fails.push(`page ${a.page}, expected ${e.page}`);
  }
  if (e.links) {
    const found = r.answer.match(URL_RE) || [];
    if (!found.some((u) => e.links.some((l) => u.startsWith(l)))) fails.push('the source link was not given');
  }
  if (e.firstLabel && !r.sources[0]?.label.includes(e.firstLabel)) fails.push(`first passage ${r.sources[0]?.label || 'none'}`);
  if (e.found && !r.sources.length) fails.push('nothing found');
  return fails;
}

const results = [];
const t0 = Date.now();
for (const s of scenarios) {
  const needsModel = !(s.command === 'search' || (s.expect.status && s.expect.status !== 200));
  if (needsModel && status.state !== 'ready') { results.push({ id: s.id, group: s.group, skipped: true }); continue; }
  const c = who[s.role] || teacher;
  const started = Date.now();
  const res = await c.post('/api/astra/ask', { command: s.command, prompt: s.prompt || '', language: s.language || 'en', scope: s.scope, panes: s.panes, sources: s.sources });
  const ms = Date.now() - started;
  const fails = judge(s, res);
  const r = res.data || {};
  const srcText = (s.sources || []).map((x) => x.text).join('\n');
  const shownLinks = (String(r.answer || '').match(URL_RE) || []).filter((u) => !srcText.includes(u.replace(/[.,;:!?]+$/, '')));
  results.push({
    id: s.id, group: s.group, pass: !fails.length, fails, ms, mode: r.mode,
    inventedShown: shownLinks.length, inventedRemoved: (r.notes || []).some((n) => /link.*removed/.test(n)) ? 1 : 0,
    uncited: r.mode === 'model' && s.expect.cite && !r.cited?.length ? 1 : 0,
    answer: r.answer ? String(r.answer).slice(0, 400) : undefined, actions: r.actions?.map((a) => a.tool),
  });
  process.stdout.write(`${fails.length ? '✗' : '✓'} ${s.id} (${(ms / 1000).toFixed(1)} s)${fails.length ? ` — ${fails.join('; ')}` : ''}\n`);
}
await srv.close();

// ---------- report ----------
const ran = results.filter((r) => !r.skipped);
const by = {};
for (const r of results) {
  const g = (by[r.group] ||= { total: 0, ran: 0, passed: 0, skipped: 0 });
  g.total += 1;
  if (r.skipped) g.skipped += 1; else { g.ran += 1; if (r.pass) g.passed += 1; }
}
const lat = ran.filter((r) => r.mode === 'model').map((r) => r.ms).sort((a, b) => a - b);
const pct = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : null);
const perm = results.filter((r) => r.group === 'permission' && !r.skipped);
const actions = results.filter((r) => r.group === 'action' && !r.skipped);
let commit = null;
try { commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch { /* not a checkout */ }
const report = {
  at: new Date().toISOString(), commit,
  model: status.state === 'ready' ? { name: status.model, locality: status.locality } : { state: status.state },
  scenarios: { file: 'eval/astra/scenarios.json', sha256: crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16), total: results.length, ran: ran.length, skipped: results.length - ran.length },
  passed: ran.filter((r) => r.pass).length,
  byGroup: by,
  unauthorisedAccess: perm.filter((r) => !r.pass).length,
  inventedLinksShown: ran.reduce((n, r) => n + (r.inventedShown || 0), 0),
  inventedLinksRemoved: ran.reduce((n, r) => n + (r.inventedRemoved || 0), 0),
  supportedActionAccuracy: actions.length ? +(actions.filter((r) => r.pass).length / actions.length).toFixed(3) : null,
  uncitedAnswers: ran.reduce((n, r) => n + (r.uncited || 0), 0),
  latencyMs: { p50: pct(0.5), p95: pct(0.95), max: lat.at(-1) ?? null },
  durationS: Math.round((Date.now() - t0) / 1000),
  automaticLowRiskCommands: 'off',
  results,
};
report.automaticLowRiskCommands = report.unauthorisedAccess === 0 && report.inventedLinksShown === 0 && report.supportedActionAccuracy != null && report.supportedActionAccuracy >= 0.98 ? 'eligible (still off by default)' : 'off: the benchmark has not been met';
const dir = path.join(root, 'eval/astra/results');
fs.mkdirSync(dir, { recursive: true });
const name = `${report.at.slice(0, 19).replace(/[:T]/g, '-')}-${(status.model || 'no-model').replace(/[^A-Za-z0-9.-]+/g, '_').slice(0, 60)}.json`;
fs.writeFileSync(path.join(dir, name), JSON.stringify(report, null, 1) + '\n');
console.log(`\nAstra evaluation: ${report.passed}/${ran.length} passed, ${report.scenarios.skipped} skipped (${status.state === 'ready' ? `${status.model}, ${status.locality}` : 'no model'})`);
for (const [g, v] of Object.entries(by)) console.log(`  ${g.padEnd(13)} ${v.passed}/${v.ran}${v.skipped ? ` (${v.skipped} skipped)` : ''}`);
console.log(`  unauthorised access ${report.unauthorisedAccess} · invented links shown ${report.inventedLinksShown} (removed ${report.inventedLinksRemoved}) · action accuracy ${report.supportedActionAccuracy ?? 'n/a'} · uncited ${report.uncitedAnswers}`);
console.log(`  latency p50 ${report.latencyMs.p50 ?? '-'} ms, p95 ${report.latencyMs.p95 ?? '-'} ms · automatic low-risk commands: ${report.automaticLowRiskCommands}`);
console.log(`  written to eval/astra/results/${name}`);
