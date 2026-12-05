// Industry modules built on the core publish flow:
//   - POS and spreadsheet feeds: prices and stock change once, affected menus re-render.
//   - Three-screen menu sets: one coordinated publish, a different panel per screen.
//   - Sponsor campaigns: a share of airtime per venue, exported against actual plays.
//   - Event and rental mode: preload, organiser access for a time window, automatic restore.
//   - Venue integrations: banquet calendars, school schedules and directories into designs.
import crypto from 'node:crypto';
import { json } from '../db.js';
import {
  fail,
  str,
  num,
  oneOf,
  id,
  ids,
  orgFor,
  assertOrg,
  requirePerm,
  isStaff,
  audit,
  nowIso,
  now,
  email,
  isoTime,
  date,
  sendCsv,
} from '../core.js';
import { hashPassword, randomToken } from '../auth.js';
import { publish, warmCue, resolveTargets } from '../services/signage.js';
import { toPaise } from '../../shared/money.js';
import { zonedToUtc, addDays } from '../../shared/time.js';

// Active cues whose designs read a feed; they re-render with the new values.
export function cuesUsingFeed(db, feedId, kind = 'feedId') {
  return db
    .all("SELECT id FROM cues WHERE status = 'active' AND items LIKE ?", `%"${kind}":${feedId}%`)
    .map((c) => c.id);
}

export function upsertFeedItems(ctx, feed, items) {
  const { db } = ctx;
  const at = nowIso(db);
  let changed = 0;
  db.tx(() => {
    for (const it of items.slice(0, 2000)) {
      const sku = str(it.sku, { required: true, max: 40, name: 'SKU' });
      const price = it.price_paise != null ? Math.round(Number(it.price_paise)) : toPaise(it.price);
      const inStock =
        it.in_stock === undefined
          ? 1
          : ['0', 'false', 'no', 'sold out', 'n'].includes(String(it.in_stock).toLowerCase())
            ? 0
            : 1;
      const cur = db.get('SELECT * FROM feed_items WHERE feed_id = ? AND sku = ?', feed.id, sku);
      if (
        cur &&
        cur.price_paise === price &&
        cur.in_stock === inStock &&
        cur.name === (it.name || cur.name)
      )
        continue;
      db.run(
        'INSERT INTO feed_items (feed_id, sku, name, price_paise, in_stock, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(feed_id, sku) DO UPDATE SET name = excluded.name, price_paise = excluded.price_paise, in_stock = excluded.in_stock, updated_at = excluded.updated_at',
        feed.id,
        sku,
        str(it.name, { max: 80 }) || cur?.name || sku,
        price,
        inStock,
        at,
      );
      changed++;
    }
    db.run(
      'UPDATE data_feeds SET last_refreshed_at = ?, last_error = NULL WHERE id = ?',
      at,
      feed.id,
    );
  });
  const affected = changed ? cuesUsingFeed(db, feed.id) : [];
  for (const c of affected) warmCue(ctx, c);
  return { changed, affectedPublishes: affected.length };
}

// Minimal CSV reader for published spreadsheets (sku,name,price,in_stock).
export function parseCsv(text) {
  const rows = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q && ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = !q;
      else if (ch === ',' && !q) {
        cells.push(cur);
        cur = '';
      } else cur += ch;
    }
    cells.push(cur);
    rows.push(cells.map((c) => c.trim()));
  }
  const [head, ...body] = rows;
  if (!head) return [];
  const idx = (n) => head.findIndex((h) => h.toLowerCase().replace(/[^a-z]/g, '') === n);
  const [si, ni, pi, ki] = [idx('sku'), idx('name'), idx('price'), idx('instock')];
  if (si < 0) throw new Error('The sheet needs a "sku" column');
  return body
    .map((r) => ({
      sku: r[si],
      name: ni >= 0 ? r[ni] : undefined,
      price: pi >= 0 ? r[pi] : undefined,
      in_stock: ki >= 0 ? r[ki] : undefined,
    }))
    .filter((r) => r.sku);
}

// Today's events from an iCalendar feed (banquet bookings, school timetables).
export function parseIcsForDay(text, ymd, tz) {
  const out = [];
  const unfolded = String(text).replace(/\r?\n[ \t]/g, '');
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const get = (k) => (block.match(new RegExp(`\\n${k}(?:;[^:\\n]*)?:([^\\n\\r]*)`)) || [])[1];
    const start = get('DTSTART');
    if (!start) continue;
    const m = start.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?(Z)?/);
    if (!m) continue;
    let ms;
    if (m[6]) ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    else ms = zonedToUtc(`${m[1]}-${m[2]}-${m[3]}`, `${m[4] || '00'}:${m[5] || '00'}`, tz);
    const local = new Date(ms).toLocaleString('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hourCycle: 'h23',
    });
    const [d, t] = local.split(', ');
    const [dd, mm, yy] = d.split('/');
    if (`${yy}-${mm}-${dd}` !== ymd) continue;
    out.push({
      time: t,
      title: (get('SUMMARY') || 'Event').replace(/\\,/g, ','),
      place: (get('LOCATION') || '').replace(/\\,/g, ','),
    });
  }
  return out.sort((a, b) => (a.time < b.time ? -1 : 1));
}

export default function moduleRoutes(r, ctx) {
  const { db } = ctx;
  const org = (req) => {
    if (!isStaff(req.user)) requirePerm(req, 'modules');
    return orgFor(req, req.query.org || req.body?.orgId, 'publish.all');
  };

  // ---------- data feeds ----------
  r.get('/modules/feeds', (req, res) => {
    const orgId = org(req);
    res.json(
      db.all('SELECT * FROM data_feeds WHERE org_id = ? ORDER BY name', orgId).map((f) => ({
        ...f,
        items: db.all('SELECT * FROM feed_items WHERE feed_id = ? ORDER BY name', f.id),
        usedBy: cuesUsingFeed(db, f.id).length,
        webhook: `/api/webhooks/feeds/${f.token}`,
      })),
    );
  });
  r.post('/modules/feeds', (req, res) => {
    const orgId = org(req);
    const fid = db.insert('data_feeds', {
      org_id: orgId,
      name: str(req.body.name, { required: true, max: 80, name: 'Name' }),
      source: oneOf(req.body.source, ['scran_pos', 'spreadsheet_url', 'manual'], {
        required: true,
        name: 'Source',
      }),
      url: str(req.body.url, { max: 500 }),
      token: crypto.randomBytes(12).toString('hex'),
    });
    audit(db, req.user, 'feed.created', 'feed', fid, { name: req.body.name }, orgId);
    res.json({ id: fid });
  });
  r.post('/modules/feeds/:id/items', (req, res) => {
    const f = db.get('SELECT * FROM data_feeds WHERE id = ?', id(req.params.id));
    if (!f) fail(404, 'Feed not found');
    assertOrg(req, f.org_id, 'publish.all');
    const out = upsertFeedItems(ctx, f, Array.isArray(req.body.items) ? req.body.items : []);
    audit(db, req.user, 'feed.updated', 'feed', f.id, out, f.org_id);
    res.json(out);
  });
  r.post('/modules/feeds/:id/refresh', async (req, res) => {
    const f = db.get('SELECT * FROM data_feeds WHERE id = ?', id(req.params.id));
    if (!f) fail(404, 'Feed not found');
    assertOrg(req, f.org_id, 'publish.all');
    if (f.source !== 'spreadsheet_url' || !f.url)
      fail(
        400,
        'Only spreadsheet feeds with a CSV link can be refreshed here. POS feeds push updates to their webhook.',
      );
    try {
      const resp = await fetch(f.url);
      if (!resp.ok) throw new Error(`The sheet returned ${resp.status}`);
      res.json(upsertFeedItems(ctx, f, parseCsv(await resp.text())));
    } catch (e) {
      db.run('UPDATE data_feeds SET last_error = ? WHERE id = ?', e.message, f.id);
      fail(502, `Couldn't read the sheet: ${e.message}`);
    }
  });

  // ---------- menu sets ----------
  r.get('/modules/menu-sets', (req, res) => {
    const orgId = org(req);
    res.json(
      db.all('SELECT * FROM menu_sets WHERE org_id = ?', orgId).map((m) => {
        const panels = json(m.panels, []);
        const last = db.get(
          "SELECT * FROM cues WHERE menu_set_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1",
          m.id,
        );
        return {
          ...m,
          panels: panels.map((p, i) => {
            const s = db.get(
              'SELECT s.id, s.name, s.orientation, s.width, s.height, p.last_seen_at FROM screens s LEFT JOIN players p ON p.screen_id = s.id WHERE s.id = ?',
              p.screenId,
            );
            const t =
              last &&
              db.get(
                'SELECT state, detail, updated_at FROM cue_targets WHERE cue_id = ? AND screen_id = ?',
                last.id,
                p.screenId,
              );
            const current = t && ['saved', 'playing'].includes(t.state);
            return {
              position: i + 1,
              ...p,
              screen: s,
              design: db.get('SELECT id, name FROM designs WHERE id = ?', p.designId),
              delivery: t || null,
              onLatest: Boolean(current),
              olderVersion: Boolean(last) && !current,
            };
          }),
          lastPublish: last ? { id: last.id, title: last.title, at: last.created_at } : null,
        };
      }),
    );
  });
  r.post('/modules/menu-sets', (req, res) => {
    const orgId = org(req);
    const panels = (req.body.panels || [])
      .slice(0, 6)
      .map((p) => ({ screenId: id(p.screenId), designId: id(p.designId) }));
    for (const p of panels)
      if (
        !db.get('SELECT 1 FROM screens WHERE id = ? AND org_id = ?', p.screenId, orgId) ||
        !db.get('SELECT 1 FROM designs WHERE id = ? AND org_id = ?', p.designId, orgId)
      )
        fail(400, 'Choose your own screens and designs');
    res.json({
      id: db.insert('menu_sets', {
        org_id: orgId,
        name: str(req.body.name, { required: true, max: 80, name: 'Name' }),
        panels,
        synced_motion: Boolean(req.body.synced_motion),
      }),
    });
  });
  r.put('/modules/menu-sets/:id', (req, res) => {
    const m = db.get('SELECT * FROM menu_sets WHERE id = ?', id(req.params.id));
    if (!m) fail(404, 'Menu set not found');
    assertOrg(req, m.org_id, 'publish.all');
    const panels = (req.body.panels || json(m.panels, []))
      .slice(0, 6)
      .map((p) => ({ screenId: id(p.screenId), designId: id(p.designId) }));
    db.update('menu_sets', m.id, { name: str(req.body.name, { max: 80 }) || m.name, panels });
    res.json({ ok: true });
  });
  r.post('/modules/menu-sets/:id/publish', (req, res) => {
    const m = db.get('SELECT * FROM menu_sets WHERE id = ?', id(req.params.id));
    if (!m) fail(404, 'Menu set not found');
    assertOrg(req, m.org_id, 'publish.all');
    requirePerm(req, 'publish', 'publish.all');
    const panels = json(m.panels, []);
    const per = {};
    for (const p of panels) {
      const d = db.get('SELECT * FROM designs WHERE id = ? AND org_id = ?', p.designId, m.org_id);
      if (!d) fail(400, 'A panel design is missing');
      per[p.screenId] = [
        {
          type: 'design',
          designId: d.id,
          doc: json(d.doc, {}),
          durationMs: 15000,
          label: d.name,
          creative: d.name,
        },
      ];
    }
    const first = Object.values(per)[0];
    const out = publish(
      ctx,
      req.user,
      m.org_id,
      {
        title: `${m.name} (menu set)`,
        itemsSnapshot: first,
        perScreenItems: per,
        screenIdsResolved: panels.map((p) => p.screenId),
        mode: 'now',
        targetSummary: `Menu set · ${panels.length} panels`,
      },
      { kind: 'content', menuSetId: m.id },
    );
    res.json(out);
  });

  // ---------- sponsors ----------
  r.get('/modules/sponsors', (req, res) => {
    const orgId = org(req);
    res.json(
      db
        .all('SELECT * FROM sponsors WHERE org_id = ? ORDER BY start_date DESC', orgId)
        .map((s) => ({
          ...s,
          branch_ids: json(s.branch_ids, []),
          actualPlays: db.value('SELECT COUNT(*) FROM playback_events WHERE sponsor_id = ?', s.id),
        })),
    );
  });
  r.post('/modules/sponsors', (req, res) => {
    const orgId = org(req);
    requirePerm(req, 'publish.any', 'publish.all');
    const b = req.body;
    const start = date(b.start_date, { required: true, name: 'Start date' });
    const end = date(b.end_date, { required: true, name: 'End date' });
    if (end < start) fail(400, 'The end date is before the start date');
    const branchIds = ids(b.branch_ids);
    const sid = db.insert('sponsors', {
      org_id: orgId,
      advertiser: str(b.advertiser, { required: true, max: 80, name: 'Advertiser' }),
      share_percent: num(b.share_percent, {
        min: 1,
        max: 50,
        int: true,
        required: true,
        name: 'Share of airtime',
      }),
      branch_ids: branchIds,
      media_id: b.media_id ? id(b.media_id) : null,
      duration_ms: Math.round((num(b.duration_seconds, { min: 3, max: 120 }) || 10) * 1000),
      start_date: start,
      end_date: end,
      booked_plays: num(b.booked_plays, { min: 0, int: true }),
      created_at: nowIso(db),
    });
    const tz = db.value('SELECT timezone FROM orgs WHERE id = ?', orgId);
    const target = branchIds.length ? { branchIds } : { all: true };
    const cue = publish(
      ctx,
      req.user,
      orgId,
      {
        title: `Sponsor · ${b.advertiser}`,
        items: [
          {
            type: 'media',
            mediaId: b.media_id,
            durationMs: (Number(b.duration_seconds) || 10) * 1000,
            creative: `Sponsor: ${b.advertiser}`,
          },
        ],
        mode: 'now',
        startsAt: new Date(Math.max(zonedToUtc(start, '00:00', tz), now(db))).toISOString(),
        expiresAt: new Date(zonedToUtc(addDays(end, 1), '00:00', tz)).toISOString(),
        target,
        targetSummary: branchIds.length ? `${branchIds.length} venue(s)` : 'All venues',
      },
      { kind: 'sponsor', sponsorId: sid, skipApproval: true },
    );
    db.update('sponsors', sid, { cue_id: cue.cueId });
    res.json({ id: sid, cueId: cue.cueId, screens: resolveTargets(db, orgId, target).length });
  });
  r.get('/modules/sponsors/:id/report.csv', (req, res) => {
    const s = db.get('SELECT * FROM sponsors WHERE id = ?', id(req.params.id));
    if (!s) fail(404, 'Not found');
    assertOrg(req, s.org_id, 'publish.all');
    const rows = db.all(
      `SELECT sc.name AS screen, substr(e.started_at,1,10) AS day, COUNT(*) AS plays, SUM(e.duration_ms) AS ms FROM playback_events e JOIN screens sc ON sc.id = e.screen_id WHERE e.sponsor_id = ? GROUP BY sc.id, day ORDER BY day, sc.name`,
      s.id,
    );
    sendCsv(res, `sponsor-${s.id}-plays.csv`, rows, [
      { label: 'Advertiser', value: () => s.advertiser },
      { label: 'Screen', key: 'screen' },
      { label: 'Date (UTC)', key: 'day' },
      { label: 'Recorded plays', key: 'plays' },
      { label: 'Seconds', value: (r0) => Math.round(r0.ms / 1000) },
      { label: 'Booked share %', value: () => s.share_percent },
      { label: 'Booked plays (campaign)', value: () => s.booked_plays ?? '' },
    ]);
  });

  // ---------- events / rentals ----------
  r.get('/modules/events', (req, res) => {
    const orgId = org(req);
    const t = nowIso(db);
    res.json(
      db.all('SELECT * FROM events WHERE org_id = ? ORDER BY starts_at DESC', orgId).map((e) => ({
        ...e,
        screen_ids: json(e.screen_ids, []),
        state:
          e.status === 'cancelled'
            ? 'cancelled'
            : t < e.starts_at
              ? 'upcoming'
              : t < e.ends_at
                ? 'live'
                : 'ended (venue playlist restored)',
        delivery: e.cue_id
          ? db.all(
              'SELECT s.name, t.state FROM cue_targets t JOIN screens s ON s.id = t.screen_id WHERE t.cue_id = ?',
              e.cue_id,
            )
          : [],
      })),
    );
  });
  r.post('/modules/events', (req, res) => {
    const orgId = org(req);
    requirePerm(req, 'publish.any', 'publish.all');
    const b = req.body;
    const startsAt = isoTime(b.starts_at, { required: true, name: 'Start' });
    const endsAt = isoTime(b.ends_at, { required: true, name: 'End' });
    if (endsAt <= startsAt) fail(400, 'The event must end after it starts');
    const screenIds = ids(b.screen_ids).filter((s) =>
      db.get('SELECT 1 FROM screens WHERE id = ? AND org_id = ?', s, orgId),
    );
    if (!screenIds.length) fail(400, 'Choose the displays for this event');
    const out = db.tx(() => {
      const eid = db.insert('events', {
        org_id: orgId,
        name: str(b.name, { required: true, max: 100, name: 'Event name' }),
        organiser_name: str(b.organiser_name, { max: 80 }),
        organiser_email: email(b.organiser_email),
        screen_ids: screenIds,
        starts_at: startsAt,
        ends_at: endsAt,
        created_at: nowIso(db),
      });
      // Preloaded now, takes over at the start, gives the screens back at the end.
      const cue = publish(
        ctx,
        req.user,
        orgId,
        {
          title: `Event · ${b.name}`,
          items: b.items,
          mode: 'override',
          startsAt,
          expiresAt: endsAt,
          screenIdsResolved: screenIds,
          targetSummary: `${screenIds.length} event display(s)`,
        },
        { kind: 'content', eventId: eid, skipApproval: true },
      );
      let temp = null;
      let guestId = null;
      const ge = email(b.organiser_email);
      if (ge && !db.get('SELECT 1 FROM users WHERE email = ?', ge)) {
        temp = `Ev${randomToken(6)}7`;
        guestId = db.insert('users', {
          email: ge,
          name: str(b.organiser_name, { max: 80 }) || 'Event organiser',
          role: 'event_guest',
          org_id: orgId,
          password_hash: hashPassword(temp),
          access_expires_at: endsAt,
        });
        for (const s of screenIds) db.run('INSERT INTO user_screens VALUES (?, ?)', guestId, s);
      }
      db.update('events', eid, { cue_id: cue.cueId, guest_user_id: guestId });
      audit(
        db,
        req.user,
        'event.created',
        'event',
        eid,
        { name: b.name, screens: screenIds.length, organiser: ge },
        orgId,
      );
      return {
        id: eid,
        cueId: cue.cueId,
        organiserLogin: temp ? { email: ge, tempPassword: temp, expiresAt: endsAt } : null,
      };
    });
    res.json(out);
  });

  // ---------- venue integrations ----------
  r.get('/modules/venue-feeds', (req, res) => {
    const orgId = org(req);
    res.json(
      db
        .all('SELECT * FROM venue_feeds WHERE org_id = ?', orgId)
        .map((v) => ({ ...v, entries: json(v.entries, []) })),
    );
  });
  r.post('/modules/venue-feeds', (req, res) => {
    const orgId = org(req);
    const vid = db.insert('venue_feeds', {
      org_id: orgId,
      kind: oneOf(req.body.kind, ['banquet_calendar', 'school_schedule', 'directory'], {
        required: true,
      }),
      name: str(req.body.name, { required: true, max: 80, name: 'Name' }),
      ics_url: str(req.body.ics_url, { max: 500 }),
      entries: Array.isArray(req.body.entries) ? req.body.entries.slice(0, 40) : [],
      design_id: req.body.design_id ? id(req.body.design_id) : null,
      last_refreshed_at: nowIso(db),
    });
    res.json({ id: vid });
  });
  r.put('/modules/venue-feeds/:id', (req, res) => {
    const v = db.get('SELECT * FROM venue_feeds WHERE id = ?', id(req.params.id));
    if (!v) fail(404, 'Not found');
    assertOrg(req, v.org_id, 'publish.all');
    const entries = (req.body.entries || [])
      .slice(0, 40)
      .map((e) => ({
        time: str(e.time, { max: 12 }) || '',
        title: str(e.title, { max: 100 }) || '',
        place: str(e.place, { max: 100 }) || '',
        direction: str(e.direction, { max: 4 }) || '',
      }));
    db.update('venue_feeds', v.id, { entries, last_refreshed_at: nowIso(db) });
    for (const c of cuesUsingFeed(db, v.id, 'venueFeedId')) warmCue(ctx, c);
    res.json({ ok: true });
  });
  r.post('/modules/venue-feeds/:id/refresh', async (req, res) => {
    const v = db.get('SELECT * FROM venue_feeds WHERE id = ?', id(req.params.id));
    if (!v) fail(404, 'Not found');
    assertOrg(req, v.org_id, 'publish.all');
    if (!v.ics_url) fail(400, 'Add a calendar (iCal) link first');
    const tz = db.value('SELECT timezone FROM orgs WHERE id = ?', v.org_id);
    const resp = await fetch(v.ics_url).catch((e) =>
      fail(502, `Couldn't reach the calendar: ${e.message}`),
    );
    if (!resp.ok) fail(502, `The calendar returned ${resp.status}`);
    const today = new Date(now(db)).toLocaleDateString('en-CA', { timeZone: tz });
    const entries = parseIcsForDay(await resp.text(), today, tz);
    db.update('venue_feeds', v.id, { entries, last_refreshed_at: nowIso(db) });
    for (const c of cuesUsingFeed(db, v.id, 'venueFeedId')) warmCue(ctx, c);
    res.json({ entries });
  });
}
