// Release demonstration 4: branch manager, billing contact and finance workflows, head-office
// approval, and client isolation. Every check is made against the server, not the UI.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, as } from './helpers.js';

let ctx;
before(async () => {
  ctx = await boot();
});
after(() => ctx.close());

const offer = async (who) => {
  const d = (await who.get('/studio/designs')).body.find((x) =>
    x.name.startsWith('Iced latte offer'),
  );
  return d;
};

test('branch manager publishes within their outlet only and edits approved fields only', async () => {
  const rohan = await as(ctx.base, 'rohan@brewbake.in');
  const screens = (await rohan.get('/studio/screens')).body;
  assert.deepEqual(
    screens.map((s) => s.code).sort(),
    ['CPM101', 'CPS102'],
    'sees only Connaught Place screens',
  );
  const cyber = ctx.db.get("SELECT id FROM screens WHERE code = 'CHM201'");
  const d = await offer(rohan);
  const doc = structuredClone(d.doc);
  doc.zones[1].price_paise = 16000;
  const items = [{ type: 'design', designId: d.id, doc, durationMs: 10000 }];

  const ok = await rohan.post('/studio/publish', {
    title: 'CP latte',
    items,
    target: { screenIds: screens.map((s) => s.id) },
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.needsApproval, false);
  const out = await rohan.post('/studio/publish', {
    title: 'Sneaky',
    items,
    target: { screenIds: [cyber.id] },
  });
  assert.equal(out.status, 403);
  assert.equal((await rohan.get(`/studio/screens/${cyber.id}`)).status, 404);

  // The theme is locked by head office: changing it is refused; a price change is fine.
  const themed = structuredClone(d.doc);
  themed.theme = { ...(themed.theme || {}), font: 'DejaVu Serif', accent: '#00ff00' };
  assert.equal((await rohan.put(`/studio/designs/${d.id}`, { doc: themed })).status, 403);
  const priced = await rohan.put(`/studio/designs/${d.id}`, { doc });
  assert.equal(priced.status, 200);
  assert.equal(priced.body.copied, true, 'branch edits become a branch copy');

  assert.equal((await rohan.get('/my/billing')).status, 403);
  assert.equal((await rohan.get('/hub/home')).status, 403);
});

test('head-office editor needs approval for a chain-wide campaign', async () => {
  const meera = await as(ctx.base, 'meera@brewbake.in');
  const anita = await as(ctx.base, 'anita@brewbake.in');
  const d = await offer(meera);
  const pub = await meera.post('/studio/publish', {
    title: 'Chain-wide latte week',
    items: [{ type: 'design', designId: d.id, doc: d.doc, durationMs: 10000 }],
    target: { all: true },
  });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(pub.body.needsApproval, true);
  const pending = (await anita.get('/studio/approvals')).body;
  assert.ok(pending.some((c) => c.id === pub.body.cueId));
  assert.equal(
    (await meera.post(`/studio/cues/${pub.body.cueId}/approve`)).status,
    403,
    'editors cannot approve their own campaign',
  );
  assert.equal((await anita.post(`/studio/cues/${pub.body.cueId}/approve`)).status, 200);
  const detail = (await anita.get(`/studio/cues/${pub.body.cueId}`)).body;
  assert.equal(detail.cue.status, 'active');
  assert.ok(detail.targets.every((t) => t.state !== 'awaiting_approval'));
  assert.ok(
    ctx.db.value(
      "SELECT COUNT(*) FROM audit_log WHERE action LIKE 'publish.approved%' AND entity_id = ?",
      pub.body.cueId,
    ) >= 1,
  );
});

test('billing contact sees only their subscription and can report a payment, not publish', async () => {
  const kav = await as(ctx.base, 'accounts@brewbake.in');
  const mine = (await kav.get('/my/billing')).body;
  assert.ok(mine.invoices.length > 0);
  assert.ok(
    mine.invoices.every((i) => i.subscription_name.startsWith('Café Screens')),
    'only Subscription A',
  );
  const other = ctx.db.get("SELECT * FROM invoices WHERE subscription_name LIKE 'Menu Board%'");
  if (other)
    assert.equal(
      (await kav.post(`/my/invoices/${other.id}/reference`, { amount: 1, reference: 'X' })).status,
      404,
    );
  const open = mine.invoices.find((i) => i.balance_paise > 0);
  assert.equal(
    (
      await kav.post(`/my/invoices/${open.id}/reference`, {
        amount: 500,
        method: 'upi',
        reference: 'UPI REF 42',
      })
    ).status,
    200,
  );
  const d = ctx.db.get('SELECT id FROM designs LIMIT 1');
  assert.equal(
    (
      await kav.post('/studio/publish', {
        title: 'x',
        items: [{ type: 'design', designId: d.id }],
        target: { all: true },
      })
    ).status,
    403,
  );
});

test('finance reaches invoices and receipts, not players or publishing', async () => {
  const fin = await as(ctx.base, 'finance@brainadzlive.com');
  assert.equal((await fin.get('/billing/ledger')).status, 200);
  assert.equal((await fin.get('/billing/submissions')).status, 200);
  assert.equal((await fin.get('/hub/screens')).status, 403);
  const orgId = ctx.db.value("SELECT id FROM orgs WHERE name LIKE 'Brew%'");
  assert.equal(
    (await fin.post('/studio/publish', { orgId, title: 'x', items: [], target: { all: true } }))
      .status,
    403,
  );
  const ops = await as(ctx.base, 'ops@brainadzlive.com');
  assert.equal((await ops.get('/hub/screens')).status, 200);
  assert.equal((await ops.get('/billing/ledger')).status, 403);
});

test('one client cannot see another client’s screens, invoices, media or contacts', async () => {
  const school = await as(ctx.base, 'principal@sunrise.edu.in');
  const brew = ctx.db.value("SELECT id FROM orgs WHERE name LIKE 'Brew%'");
  const screen = ctx.db.get('SELECT id FROM screens WHERE org_id = ? LIMIT 1', brew);
  const inv = ctx.db.get('SELECT id FROM invoices WHERE org_id = ? LIMIT 1', brew);
  const media = ctx.db.get('SELECT id FROM media WHERE org_id = ? LIMIT 1', brew);
  const cue = ctx.db.get('SELECT id FROM cues WHERE org_id = ? LIMIT 1', brew);
  const design = ctx.db.get('SELECT id FROM designs WHERE org_id = ? LIMIT 1', brew);
  assert.equal((await school.get(`/studio/screens/${screen.id}`)).status, 404);
  assert.equal((await school.get(`/studio/files/media/${media.id}`)).status, 404);
  assert.equal((await school.get(`/studio/cues/${cue.id}`)).status, 404);
  assert.equal((await school.get(`/studio/designs/${design.id}`)).status, 404);
  assert.equal((await school.get(`/studio/screens?org=${brew}`)).status, 404);
  assert.equal(
    (await school.post(`/my/invoices/${inv.id}/reference`, { amount: 1, reference: 'x' })).status,
    404,
  );
  assert.equal((await school.get(`/hub/clients/${brew}`)).status, 403);
  const own = (await school.get('/studio/screens')).body;
  assert.ok(own.length >= 1 && own.every((s) => s.org_id !== brew));
  const bill = (await school.get('/my/billing')).body;
  assert.ok(bill.invoices.every((i) => i.org_id !== brew));
});
