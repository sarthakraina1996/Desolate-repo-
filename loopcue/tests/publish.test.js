// Release demonstration 1: from the phone, publish a ₹180 iced latte offer to a landscape menu,
// a portrait standee and an offline player; per-screen status; the offline player skips the
// offer when it reconnects after expiry.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, as, player } from './helpers.js';
import { resolve } from '../shared/schedule.js';

let ctx;
before(async () => {
  ctx = await boot();
});
after(() => ctx.close());

test('phone publish reaches each screen separately and the offline one skips the expired offer', async () => {
  const phone = await as(ctx.base, 'anita@brewbake.in');
  const screens = (await phone.get('/studio/screens')).body;
  const menu = screens.find((s) => s.code === 'CPM101');
  const standee = screens.find((s) => s.code === 'CPS102');
  const offline = screens.find((s) => s.code === 'CHM201');
  assert.equal(offline.status.online, false, 'Cyber Hub player is offline');
  assert.ok(offline.last_seen_at, 'offline screen keeps its last contact time');

  // Real players take over the two online screens (pair with an expiring code).
  const p1 = player(ctx.base);
  const p2 = player(ctx.base, { resolution: { w: 1080, h: 1920 } });
  for (const [p, s] of [
    [p1, menu],
    [p2, standee],
  ]) {
    const reg = await p.register();
    assert.match(reg.pairing.code, /^[A-Z0-9]{6}$/);
    const r = await phone.post('/studio/screens/pair', {
      code: reg.pairing.code,
      screenId: s.id,
      orientation: s.orientation,
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.tier, 'lite', '512 MB player is a Lite player');
    await p.sync();
  }

  // Quick Publish: the approved café offer template with the price changed to ₹180.
  const design = (await phone.get('/studio/designs')).body.find((d) =>
    d.name.startsWith('Iced latte offer'),
  );
  const doc = structuredClone(design.doc);
  doc.zones[1].price_paise = 18000;
  const items = [{ type: 'design', designId: design.id, doc, durationMs: 12000 }];
  const target = { screenIds: [menu.id, standee.id, offline.id] };

  const est = await phone.post('/studio/publish/estimate', { items, target });
  assert.equal(est.status, 200, JSON.stringify(est.body));
  assert.equal(est.body.targetCount, 3);
  const byScreen = Object.fromEntries(est.body.screens.map((s) => [s.screenId, s]));
  assert.ok(byScreen[menu.id].downloadBytes > 0, 'shows a download size');
  // Landscape and portrait get their own prepared versions.
  assert.notEqual(byScreen[menu.id].preview[0].id, byScreen[standee.id].preview[0].id);

  const expiresAt = new Date(Date.now() + 60 * 60000).toISOString();
  const pub = await phone.post('/studio/publish', {
    title: 'Iced latte ₹180',
    items,
    mode: 'override',
    expiresAt,
    target,
    via: 'mobile',
  });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(pub.body.needsApproval, false);
  const cueId = pub.body.cueId;

  // The phone is now "closed": nothing else from it. The players collect on their own.
  const m1 = await p1.sync();
  const m2 = await p2.sync();
  const e1 = m1.entries.find((e) => e.cueId === cueId);
  const e2 = m2.entries.find((e) => e.cueId === cueId);
  assert.ok(e1 && e2, 'both online players received the offer');
  const a1 = ctx.db.get('SELECT width, height FROM renditions WHERE key = ?', e1.items[0].assetId);
  const a2 = ctx.db.get('SELECT width, height FROM renditions WHERE key = ?', e2.items[0].assetId);
  assert.deepEqual([a1.width, a1.height], [1920, 1080], 'landscape menu gets the landscape layout');
  assert.deepEqual(
    [a2.width, a2.height],
    [1080, 1920],
    'portrait standee gets the portrait layout',
  );
  // The players' own schedule evaluation puts the offer on screen now.
  assert.equal(resolve(m1.entries, Date.now(), 'Asia/Kolkata').entry.cueId, cueId);
  await p1.report({
    cues: [{ cueId, state: 'playing' }],
    playback: [
      {
        key: 'k1',
        cueId,
        creative: 'Iced latte',
        startedAt: new Date().toISOString(),
        durationMs: 12000,
      },
    ],
  });
  await p2.report({ cues: [{ cueId, state: 'playing' }] });

  const detail = (await phone.get(`/studio/cues/${cueId}`)).body;
  const state = Object.fromEntries(detail.targets.map((t) => [t.screen_id, t.state]));
  assert.equal(state[menu.id], 'playing');
  assert.equal(state[standee.id], 'playing');
  assert.equal(state[offline.id], 'queued');
  assert.ok(
    detail.targets.find((t) => t.screen_id === offline.id).last_seen_at,
    'last contact visible for the offline screen',
  );

  // Two hours later (test clock) the offline player reconnects: the offer is skipped.
  const admin = await as(ctx.base, 'admin@brainadzlive.com');
  assert.equal((await admin.post('/hub/clock', { hours: 2 })).status, 200);
  const p3 = player(ctx.base);
  const reg3 = await p3.register();
  await phone.post('/studio/screens/pair', { code: reg3.pairing.code, screenId: offline.id });
  const m3 = await p3.sync();
  assert.equal(
    m3.entries.some((e) => e.cueId === cueId),
    false,
    'expired offer not delivered',
  );
  const after = (await phone.get(`/studio/cues/${cueId}`)).body.targets.find(
    (t) => t.screen_id === offline.id,
  );
  assert.equal(after.state, 'expired');
  assert.match(after.detail, /Skipped/);
  // The menu screen resumed its regular programming once the override ended.
  const m1b = (await p1.manifest()).body;
  assert.notEqual(
    resolve(m1b.entries, Date.parse(m1b.serverTime), 'Asia/Kolkata').entry?.cueId,
    cueId,
  );
});

test('schedule: breakfast and lunch dayparts, and override resumes the valid schedule', () => {
  const entries = [
    { cueId: 1, mode: 'now', createdAt: '2026-01-01T00:00:00Z', items: [] },
    {
      cueId: 2,
      mode: 'schedule',
      recurrence: { start: '07:00', end: '11:00' },
      createdAt: '2026-01-02T00:00:00Z',
      items: [],
    },
    {
      cueId: 3,
      mode: 'schedule',
      recurrence: { start: '12:00', end: '15:30' },
      createdAt: '2026-01-02T00:00:00Z',
      items: [],
    },
    {
      cueId: 4,
      mode: 'override',
      startsAt: '2026-12-05T05:00:00Z',
      expiresAt: '2026-12-05T07:00:00Z',
      createdAt: '2026-12-05T04:00:00Z',
      items: [],
    },
  ];
  const at = (hm) => Date.parse(`2026-12-05T${hm}:00+05:30`);
  assert.equal(resolve(entries, at('08:00'), 'Asia/Kolkata').entry.cueId, 2);
  assert.equal(
    resolve(entries, at('11:30'), 'Asia/Kolkata').entry.cueId,
    4,
    'override wins while active',
  );
  assert.equal(
    resolve(entries, at('12:31'), 'Asia/Kolkata').entry.cueId,
    3,
    'after the override, lunch (valid then) resumes',
  );
  assert.equal(resolve(entries, at('17:00'), 'Asia/Kolkata').entry.cueId, 1);
  assert.equal(resolve([], at('17:00'), 'Asia/Kolkata', { cueId: 0 }).layer, 'fallback');
});
