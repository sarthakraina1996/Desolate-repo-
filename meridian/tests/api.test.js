import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, startServer, client } from './helpers.js';

process.env.MERIDIAN_AI = 'off';
let srv;
before(async () => {
  freshDb();
  srv = await startServer();
});
after(() => srv.close());

test('sign-in is required and wrong passwords are refused', async () => {
  const c = client(srv.base);
  assert.equal((await c.get('/api/dashboard')).status, 401);
  assert.equal((await c.login('ceo@meridian.demo', 'wrong-password1')).status, 401);
  const ok = await c.login('ceo@meridian.demo');
  assert.equal(ok.status, 200);
  assert.equal((await c.get('/api/auth/me')).data.user.role, 'owner');
});

test('requests without the CSRF header are rejected', async () => {
  const res = await fetch(`${srv.base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ceo@meridian.demo', password: 'Meridian@2026' }) });
  assert.equal(res.status, 403);
});

test('dashboard has KPIs, comparisons, forecast and alerts', async () => {
  const c = client(srv.base);
  await c.login('ceo@meridian.demo');
  const { data } = await c.get('/api/dashboard');
  assert.ok(data.month.current.revenue > 0);
  assert.ok(data.lastFull.current.complete);
  assert.ok(data.forecast.points.length > 0);
  assert.ok(Array.isArray(data.alerts));
  assert.ok(data.months.at(-1).partial || data.months.at(-1).revenue > 0);
});

test('reports build for every period type and download as PDF and CSV', async () => {
  const c = client(srv.base);
  await c.login('cfo@meridian.demo');
  for (const type of ['daily', 'weekly', 'monthly', 'quarterly', 'yearly']) {
    const periods = (await c.get(`/api/reports/periods?type=${type}`)).data;
    const key = periods.find((p) => p.complete)?.key || periods[0].key;
    const r = await c.get(`/api/reports/${type}/${key}`);
    assert.equal(r.status, 200, type);
    assert.ok(r.data.kpis.length > 0, type);
    const pdf = await c.get(`/api/reports/${type}/${key}/pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
    const csv = await c.get(`/api/reports/${type}/${key}/csv`);
    assert.match(csv.data, /Revenue/);
  }
  assert.equal((await c.get('/api/reports/hourly/x')).status, 404);
});

test('records are validated and viewers cannot change data', async () => {
  const c = client(srv.base);
  await c.login('cfo@meridian.demo');
  const bad = await c.post('/api/records/risks', { title: 'Bad', likelihood: 9 });
  assert.equal(bad.status, 400);
  const made = await c.post('/api/records/risks', { title: 'FX exposure', likelihood: 3, impact: 4 });
  assert.equal(made.status, 200);
  const upd = await c.put(`/api/records/risks/${made.data.id}`, { status: 'Mitigating' });
  assert.equal(upd.data.status, 'Mitigating');
  const deal = await c.post('/api/records/deals', { name: 'Test', stage: 'Proposal', value: 100 });
  assert.equal(deal.data.probability, 50);
  const moved = await c.put(`/api/records/deals/${deal.data.id}`, { stage: 'Won' });
  assert.equal(moved.data.probability, 100);

  const v = client(srv.base);
  await v.login('board@meridian.demo');
  assert.equal((await v.get('/api/records/risks')).status, 200);
  assert.equal((await v.post('/api/records/risks', { title: 'Nope' })).status, 403);
  assert.equal((await v.get('/api/users')).status, 403);
});

test('figures import from CSV (daily and monthly rows)', async () => {
  const c = client(srv.base);
  await c.login('ceo@meridian.demo');
  const csv = 'Date,Revenue,Cash\n2030-01,3100000,1000\n2030-02-01,5000,900\n';
  const out = await c.post('/api/daily/import', { csv });
  assert.equal(out.status, 200);
  assert.equal(out.data.months, 1);
  const days = (await c.get('/api/daily?start=2030-01-01&end=2030-02-01')).data.rows;
  assert.equal(days.length, 32);
  const jan = days.filter((d) => d.date.startsWith('2030-01')).reduce((s, d) => s + d.revenue, 0);
  assert.equal(jan, 3100000);
  for (const d of days) await c.del(`/api/daily/${d.date}`);
});

test('scenario and forecast endpoints', async () => {
  const c = client(srv.base);
  await c.login('ceo@meridian.demo');
  const base = (await c.get('/api/scenario/baseline')).data;
  assert.ok(base.revenue > 0 && base.cash > 0);
  const s = await c.post('/api/scenario/run', { startRevenue: base.revenue, startOpex: base.opex, startCash: base.cash, revenueGrowth: 3, grossMargin: base.grossMargin, months: 12 });
  assert.equal(s.data.months.length, 12);
  const f = await c.get('/api/forecast?metric=customers&horizon=6');
  assert.equal(f.data.points.length, 6);
});

test('the built-in assistant streams an answer and can create a task', async () => {
  const c = client(srv.base);
  const login = await c.login('ceo@meridian.demo');
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const res = await fetch(`${srv.base}/api/assistant/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'meridian', Cookie: cookie },
    body: JSON.stringify({ message: 'Create a task to call the bank tomorrow' }),
  });
  const text = await res.text();
  const events = text.split('\n\n').filter(Boolean).map((e) => JSON.parse(e.replace(/^data: /, '')));
  assert.equal(events[0].type, 'conversation');
  const done = events.find((e) => e.type === 'done');
  assert.match(done.text, /Call the bank/);
  assert.equal(done.actions[0].type, 'tasks');
  const tasks = (await c.get('/api/records/tasks?q=bank')).data;
  assert.ok(tasks.some((t) => t.title === 'Call the bank'));
  const conv = (await c.get(`/api/assistant/conversations/${events[0].id}`)).data;
  assert.equal(conv.messages.length, 2);
});
