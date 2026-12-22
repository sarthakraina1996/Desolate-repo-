// A morning at a busy school, against a real server in a process of its own:
//   node scripts/load.js [people=300] [boards=40]
// Everyone comes from one internet address, as a school does, with the shipped rate limits.
// It measures and prints; `--check` also fails when a limit in LIMITS is passed.
import { fork } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { freePort } from '../e2e/port.js';

const self = fileURLToPath(import.meta.url);
const ORG = 'load-school', PASSWORD = 'correct horse battery';

// ---------- the server's side ----------
if (process.argv[2] === '--server') {
  const { loadConfig } = await import('../server/config.js');
  const { createApp } = await import('../server/app.js');
  const { hashPassword } = await import('../server/security.js');
  const { tx } = await import('../server/db.js');
  const { monitorEventLoopDelay, performance } = await import('node:perf_hooks');
  const [, , , dataDir, port, people] = process.argv;
  const base = `http://localhost:${port}`;
  const app = createApp({ config: loadConfig({ BB_ENV: 'production', BB_PORT: port, BB_PUBLIC_URL: base, BB_DATA_DIR: dataDir, BB_SECRET: 'load-'.padEnd(64, 'x'), BB_MAIL_TRANSPORT: 'none' }) });
  const { db } = app.locals;
  const tenant = 'load', hash = await hashPassword(PASSWORD), at = new Date().toISOString();
  db.prepare("INSERT INTO tenants (id, code, name, kind, created_at) VALUES (?, ?, 'Load School', 'education', ?)").run(tenant, ORG, at);
  const add = db.prepare("INSERT INTO users (id, tenant_id, member_id, display_name, role, group_name, workspace, status, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'education', 'active', ?, ?, ?)");
  tx(db, () => {
    for (let i = 0; i < 40; i++) add.run(`t${i}`, tenant, `T-${i}`, `Teacher ${i}`, 'teacher', null, hash, at, at);
    for (let i = 0; i < Number(people); i++) add.run(`s${i}`, tenant, `S-${i}`, `Student ${i}`, 'student', '7A', hash, at, at);
  });
  const lag = monitorEventLoopDelay({ resolution: 5 }); lag.enable();
  let cpu = process.cpuUsage(), t = performance.now();
  process.on('message', (m) => {
    if (m === 'stop') process.exit(0);
    const used = process.cpuUsage(cpu), ms = performance.now() - t;
    process.send({ lagP99: lag.percentile(99) / 1e6 - 5, lagMax: lag.max / 1e6 - 5, cpu: (used.user + used.system) / 1000 / ms * 100, rss: process.memoryUsage().rss / 1048576 });
    lag.reset(); cpu = process.cpuUsage(); t = performance.now();
  });
  app.listen(Number(port), () => process.send('ready'));
} else await main();

// ---------- the school's side ----------
async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-')).map(Number);
  const PEOPLE = args[0] || 300, BOARDS = args[1] || 40, check = process.argv.includes('--check');
  // What the app has to manage for `--check`, in ms unless it says otherwise.
  const LIMITS = { 'sign-in refused': 0, 'joins refused': 0, 'ink p95': 100, 'chat p95': 250, 'boards refused': 0, 'attendance missing': 0, 'server memory MB': 700 };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-load-')), port = await freePort(), base = `http://localhost:${port}`;
  const child = fork(self, ['--server', dataDir, String(port), String(PEOPLE)], { execArgv: ['--disable-warning=ExperimentalWarning'] });
  const next = () => new Promise((r) => { child.once('message', r); });
  child.once('exit', (code) => { if (code) { console.error('The server stopped.'); process.exit(1); } });
  const measured = {};
  const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? NaN; };
  const row = (name, text, values = {}) => { Object.assign(measured, values); console.log(`  ${name.padEnd(26)}${text}`); };
  const load = async () => { const n = next(); child.send('measure'); const m = await n; return `server ${m.cpu.toFixed(0)}% of a core, stalls p99 ${m.lagP99.toFixed(0)} ms, longest ${m.lagMax.toFixed(0)} ms, ${m.rss.toFixed(0)} MB${void (measured['server memory MB'] = Math.max(m.rss, measured['server memory MB'] || 0)) || ''}`; };
  const call = async (method, url, cookie, body, headers = {}) => {
    const raw = body instanceof Uint8Array;
    const res = await fetch(base + url, { method, headers: { 'x-bright-board': '1', ...(cookie ? { cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw ? body : body && JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, data: text && /json/.test(res.headers.get('content-type')) ? JSON.parse(text) : null, cookie: res.headers.getSetCookie()[0]?.split(';')[0] };
  };
  const timed = async (fn) => { const t = performance.now(); const r = await fn(); return { r, ms: performance.now() - t }; };
  const refusals = (all) => all.filter((x) => x.r.status >= 400).length;
  const why = (all) => { const bad = all.find((x) => x.r.status >= 400); return bad ? ` (${bad.r.status} ${bad.r.data?.error})` : ''; };
  // Boards of handwriting with a photo that does not compress, as a real page has.
  const boards = async (size) => {
    const { newBoard } = await import('../shared/board-model.js'), { writePackage, sha256 } = await import('../shared/package.js');
    return Promise.all(Array.from({ length: BOARDS }, async (_, n) => {
      const b = newBoard({ title: `Lesson ${n}` }), photo = crypto.randomBytes(size), hash = await sha256(photo);
      b.panes[0].pages[0].objects = [{ id: 'o_photo000', type: 'image', x: 0, y: 0, w: 900, h: 600, media: hash },
        ...Array.from({ length: 400 }, (_, i) => ({ id: `o_${String(i).padStart(8, '0')}`, type: 'stroke', tool: 'pen', color: '#223F86', size: 4, points: Array.from({ length: 40 }, (_, k) => [i + k * 2.13, n + k * 1.71, 0.5, k * 16]) }))];
      return { id: b.id, bytes: await writePackage(b, { media: new Map([[hash, { bytes: photo, mime: 'image/png', name: 'photo.png' }]]) }) };
    }));
  };
  try {
    await next();
    console.log(`\n${PEOPLE} students and ${BOARDS} teachers from one address, ${os.cpus().length} cores here.\n`);
    await load();

    // Everyone signs in within a few seconds of the bell.
    const login = (id) => timed(() => call('POST', '/api/auth/org/login', null, { orgCode: ORG, memberId: id, password: PASSWORD }));
    const teachers = await Promise.all(Array.from({ length: BOARDS }, (_, i) => login(`T-${i}`)));
    const students = await Promise.all(Array.from({ length: PEOPLE }, (_, i) => new Promise((r) => { setTimeout(r, i * 5000 / PEOPLE); }).then(() => login(`S-${i}`))));
    const signIns = [...teachers, ...students];
    row('Sign-in', `${refusals(signIns)} of ${signIns.length} refused${why(signIns)}, p50 ${pct(signIns.map((x) => x.ms), 0.5).toFixed(0)} ms, p95 ${pct(signIns.map((x) => x.ms), 0.95).toFixed(0)} ms`, { 'sign-in refused': refusals(signIns) });
    row('', await load());
    const host = teachers[0].r.cookie;

    // One class opens and everybody joins it.
    const s = (await call('POST', '/api/live/sessions', host, { title: 'Assembly', groups: ['7A'], settings: { waitingRoom: false } })).data.session;
    await call('POST', `/api/live/sessions/${s.id}/start`, host);
    let bytes = 0; const ink = [], chat = [], welcomed = [];
    const join = async (cookie, onMessage) => {
      const t = await call('POST', `/api/live/sessions/${s.id}/ticket`, cookie);
      if (t.status >= 400) return { status: t.status, data: t.data };
      const ws = new WebSocket(`ws://localhost:${port}/api/live/ws?brief=1&ticket=${encodeURIComponent(t.data.ticket)}`, { origin: base });
      await new Promise((resolve, reject) => {
        ws.on('error', reject);
        ws.on('message', (d) => { bytes += d.length; const at = performance.now(), m = JSON.parse(d); if (m.t === 'welcome') resolve(); onMessage?.(m, at); });
      });
      return { status: 200, ws };
    };
    const watch = (m, at) => {
      if (m.t === 'ink') ink.push(at - Number(m.stroke.id)); else if (m.t === 'message') chat.push(at - Number(m.message.text.split(' ')[1]));
    };
    const teacher = await join(host);
    const joined = await Promise.all(students.filter((x) => x.r.cookie).map((x, i) => new Promise((r) => { setTimeout(r, i * 5000 / PEOPLE); }).then(() => timed(() => join(x.r.cookie, watch)))));
    const missing = PEOPLE - joined.length + refusals(joined);
    for (const j of joined) if (j.r.ws) welcomed.push(j.r.ws);
    row('Joining one class', `${missing} of ${PEOPLE} refused${why(joined)}, p50 ${pct(joined.map((x) => x.ms), 0.5).toFixed(0)} ms, p95 ${pct(joined.map((x) => x.ms), 0.95).toFixed(0)} ms, ${(bytes / 1048576).toFixed(1)} MB sent`, { 'joins refused': missing });
    row('', await load());

    // The teacher writes at 30 updates a second while students chat.
    bytes = 0;
    const points = Array.from({ length: 60 }, (_, i) => [i * 3.1, i * 2.2, 0.5, i * 16]);
    const writing = 8000, from = performance.now();
    let sent = 0; const talkers = welcomed.slice(0, 20);
    while (performance.now() - from < writing) {
      teacher.ws.send(JSON.stringify({ t: 'ink', stroke: { id: String(performance.now()), color: '#223F86', size: 4, points } })); sent += 1;
      if (sent % 6 === 0) talkers[(sent / 6) % talkers.length]?.send(JSON.stringify({ t: 'chat', text: `at ${performance.now()}` }));
      await new Promise((r) => { setTimeout(r, 33); });
    }
    await new Promise((r) => { setTimeout(r, 500); });
    row('Writing to the class', `${sent} updates to ${welcomed.length} screens, ${ink.length === sent * welcomed.length ? 'all arrived' : `${ink.length} of ${sent * welcomed.length} arrived`}, p50 ${pct(ink, 0.5).toFixed(0)} ms, p95 ${pct(ink, 0.95).toFixed(0)} ms, p99 ${pct(ink, 0.99).toFixed(0)} ms`, { 'ink p95': pct(ink, 0.95) });
    row('Chat meanwhile', `${chat.length} messages delivered, p95 ${pct(chat, 0.95).toFixed(0)} ms`, { 'chat p95': pct(chat, 0.95) });
    row('', `${(bytes / 1048576 / writing * 1000).toFixed(1)} MB a second. ${await load()}`);

    // Meanwhile the other teachers all save a board to the school's storage.
    const pkg = await boards(2 * 1024 * 1024);
    ink.length = 0;
    const pen = setInterval(() => teacher.ws.send(JSON.stringify({ t: 'ink', stroke: { id: String(performance.now()), color: '#223F86', size: 4, points } })), 33);
    const saves = await Promise.all(teachers.filter((x) => x.r.cookie).map((x, i) => timed(async () => {
      const { id, bytes } = pkg[i];
      return call('PUT', `/api/boards/${id}/package`, x.r.cookie, bytes, { 'content-type': 'application/octet-stream', 'x-bb-base-version': '0', 'x-bb-op': `load-op-${i}-0001` });
    })));
    clearInterval(pen); await new Promise((r) => { setTimeout(r, 300); });
    row('Saving boards at once', `${refusals(saves)} of ${saves.length} refused${why(saves)}, ${(pkg[0].bytes.length / 1048576).toFixed(1)} MB each, p50 ${pct(saves.map((x) => x.ms), 0.5).toFixed(0)} ms, p95 ${pct(saves.map((x) => x.ms), 0.95).toFixed(0)} ms`, { 'boards refused': refusals(saves) });
    row('Writing during saves', `p95 ${pct(ink, 0.95).toFixed(0)} ms, longest ${Math.max(...ink).toFixed(0)} ms`, { 'ink during saves p95': pct(ink, 0.95) });
    row('', await load());

    // The bell again: everyone leaves at once and the report is asked for.
    const left = await timed(async () => { for (const w of welcomed) w.close(); teacher.ws.close(); await new Promise((r) => { setTimeout(r, 1500); }); return call('POST', `/api/live/sessions/${s.id}/end`, host); });
    const report = await timed(() => call('GET', `/api/live/sessions/${s.id}/attendance`, host));
    const present = (report.r.data?.rows || report.r.data?.people || []).filter((p) => /present|late|partial/.test(p.status)).length;
    row('Attendance report', `${present} of ${PEOPLE} students in it, ${report.ms.toFixed(0)} ms (ended ${left.r.status})`, { 'attendance missing': PEOPLE - present });
    row('', await load());
    const over = Object.entries(LIMITS).filter(([k, v]) => !(measured[k] <= v));
    console.log(over.length ? `\nOver the limit: ${over.map(([k, v]) => `${k} ${Number(measured[k]).toFixed(0)} (limit ${v})`).join(', ')}` : '\nEverything within its limit.');
    if (check && over.length) process.exitCode = 1;
    fs.mkdirSync('e2e/output', { recursive: true }); fs.writeFileSync('e2e/output/load.json', JSON.stringify(measured, null, 2));
  } finally { child.send('stop'); child.once('exit', () => fs.rmSync(dataDir, { recursive: true, force: true })); }
}
