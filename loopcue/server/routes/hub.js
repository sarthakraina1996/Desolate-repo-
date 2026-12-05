// BrainADZ Control Hub (staff only): home, clients, plans, subscriptions, players, audit,
// settings and the sandbox test clock.
import { json } from '../db.js';
import { hashPassword, randomToken } from '../auth.js';
import {
  fail,
  str,
  num,
  oneOf,
  date,
  email,
  id,
  ids,
  requirePerm,
  getSettings,
  setSetting,
  audit,
  now,
  nowIso,
  isSandbox,
  isStaff,
  CLIENT_ROLES,
  can,
} from '../core.js';
import { ledgerRow, rescheduleAll, createInvoice, periodLabel } from '../services/billing.js';
import { screenStatus, warmCue } from '../services/signage.js';
import { providerConfig } from '../services/messaging.js';
import { tools } from '../lib/media.js';
import { toPaise } from '../../shared/money.js';
import { zonedParts, addDays, daysBetween } from '../../shared/time.js';

const SCREEN_SQL = `SELECT s.*, o.name AS org_name, b.name AS branch_name, b.city, p.id AS player_id, p.model, p.os, p.player_kind, p.tier, p.last_seen_at, p.storage_free_mb,
  p.storage_total_mb, p.app_storage_mb, p.cache_ready, p.cache_note, p.active_version, p.capabilities, p.ram_mb, p.resolution_w, p.resolution_h, p.last_playback, p.app_version
  FROM screens s JOIN orgs o ON o.id = s.org_id LEFT JOIN branches b ON b.id = s.branch_id LEFT JOIN players p ON p.screen_id = s.id`;

export function screenRows(db, where = '', ...params) {
  const settings = getSettings(db);
  const t = now(db);
  return db.all(`${SCREEN_SQL} ${where} ORDER BY o.name, s.name`, ...params).map((s) => ({
    ...s,
    capabilities: json(s.capabilities, {}),
    last_playback: json(s.last_playback, null),
    status: screenStatus(db, s, settings, t),
    groups: db.all(
      'SELECT g.id, g.name FROM screen_groups g JOIN screen_group_members m ON m.group_id = g.id WHERE m.screen_id = ?',
      s.id,
    ),
  }));
}

function taxes(v) {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 5)
    .map((t) => ({
      name: str(t.name, { required: true, max: 30, name: 'Tax name' }),
      rate: num(t.rate, { min: 0, max: 50, required: true, name: 'Tax rate' }),
    }));
}

export default function hubRoutes(r, ctx) {
  const { db } = ctx;
  const hub = (req, ...p) => {
    if (!isStaff(req.user)) fail(403, 'The Control Hub is for BrainADZ staff');
    if (p.length) requirePerm(req, ...p);
  };

  // ---------- home: the four questions ----------
  r.get('/hub/home', (req, res) => {
    hub(req, 'hub');
    const t = now(db);
    const today = zonedParts(t, 'Asia/Kolkata').ymd;
    const out = { today };
    if (can(req.user, 'screens.all')) {
      const screens = screenRows(db);
      out.screens = {
        total: screens.length,
        online: screens.filter((s) => s.status.online).length,
        attention: screens
          .filter((s) => s.status.issues.length)
          .map((s) => ({
            id: s.id,
            name: s.name,
            org: s.org_name,
            orgId: s.org_id,
            branch: s.branch_name,
            issues: s.status.issues,
            lastSeenAt: s.last_seen_at,
            freeMb: s.storage_free_mb,
          })),
      };
      out.failedPublishes = db.all(
        `SELECT t.cue_id, t.screen_id, t.detail, t.updated_at, c.title, s.name AS screen, o.name AS org FROM cue_targets t JOIN cues c ON c.id = t.cue_id JOIN screens s ON s.id = t.screen_id JOIN orgs o ON o.id = s.org_id
         WHERE t.state = 'failed' ORDER BY t.updated_at DESC LIMIT 20`,
      );
      out.alerts = db.all(
        'SELECT a.*, o.name AS org FROM alerts a LEFT JOIN orgs o ON o.id = a.org_id WHERE a.resolved_at IS NULL ORDER BY a.at DESC LIMIT 12',
      );
    }
    if (can(req.user, 'billing.all')) {
      const open = db.all(
        "SELECT i.*, o.name AS org FROM invoices i JOIN orgs o ON o.id = i.org_id WHERE i.status IN ('open','partially_paid')",
      );
      const overdue = open.filter((i) => i.due_date < today);
      out.outstanding = {
        totalPaise: open.reduce((s, i) => s + i.balance_paise, 0),
        overduePaise: overdue.reduce((s, i) => s + i.balance_paise, 0),
        openCount: open.length,
        overdueCount: overdue.length,
        byClient: Object.values(
          open.reduce((m, i) => {
            m[i.org_id] = m[i.org_id] || {
              orgId: i.org_id,
              org: i.org,
              balancePaise: 0,
              overduePaise: 0,
              invoices: 0,
            };
            m[i.org_id].balancePaise += i.balance_paise;
            m[i.org_id].invoices++;
            if (i.due_date < today) m[i.org_id].overduePaise += i.balance_paise;
            return m;
          }, {}),
        ).sort((a, b) => b.balancePaise - a.balancePaise),
      };
      out.renewals = db
        .all(
          "SELECT s.*, o.name AS org FROM subscriptions s JOIN orgs o ON o.id = s.org_id WHERE s.status = 'active' AND s.next_period_start <= ? ORDER BY s.next_period_start",
          addDays(today, 45),
        )
        .map((s) => ({
          id: s.id,
          orgId: s.org_id,
          org: s.org,
          name: s.name,
          renewsOn: s.next_period_start,
          inDays: daysBetween(today, s.next_period_start),
          billingPeriod: s.billing_period,
          unitPricePaise: s.unit_price_paise,
          quantity: s.screen_quantity,
          basis: s.pricing_basis,
        }));
      out.dueSoon = open
        .filter((i) => i.due_date >= today && i.due_date <= addDays(today, 14))
        .map((i) => ({
          id: i.id,
          number: i.number,
          org: i.org,
          orgId: i.org_id,
          subscription: i.subscription_name,
          dueDate: i.due_date,
          balancePaise: i.balance_paise,
        }));
      out.failedReminders = db.all(
        `SELECT d.id, d.channel, d.recipient, d.last_error, d.created_at, d.kind, i.number, i.id AS invoice_id, i.subscription_name, o.name AS org, o.id AS org_id, c.name AS contact
         FROM message_deliveries d JOIN invoices i ON i.id = d.invoice_id JOIN orgs o ON o.id = d.org_id LEFT JOIN billing_contacts c ON c.id = d.contact_id
         WHERE d.status = 'failed' ORDER BY d.created_at DESC LIMIT 20`,
      );
      out.pendingSubmissions = db.value(
        "SELECT COUNT(*) FROM payment_submissions WHERE status = 'pending'",
      );
    }
    out.counts = {
      clients: db.value("SELECT COUNT(*) FROM orgs WHERE status = 'active'"),
      subscriptions: db.value("SELECT COUNT(*) FROM subscriptions WHERE status = 'active'"),
    };
    res.json(out);
  });

  // ---------- clients ----------
  r.get('/hub/clients', (req, res) => {
    hub(req, 'clients.read');
    const t = now(db);
    const today = zonedParts(t, 'Asia/Kolkata').ymd;
    const screens = screenRows(db);
    res.json(
      db.all('SELECT * FROM orgs ORDER BY name').map((o) => {
        const s = screens.filter((x) => x.org_id === o.id);
        return {
          ...o,
          screens: s.length,
          online: s.filter((x) => x.status.online).length,
          branches: db.value('SELECT COUNT(*) FROM branches WHERE org_id = ?', o.id),
          subscriptions: db.value(
            "SELECT COUNT(*) FROM subscriptions WHERE org_id = ? AND status = 'active'",
            o.id,
          ),
          outstandingPaise: db.value(
            "SELECT COALESCE(SUM(balance_paise),0) FROM invoices WHERE org_id = ? AND status IN ('open','partially_paid')",
            o.id,
          ),
          overduePaise: db.value(
            "SELECT COALESCE(SUM(balance_paise),0) FROM invoices WHERE org_id = ? AND status IN ('open','partially_paid') AND due_date < ?",
            o.id,
            today,
          ),
          nextRenewal: db.value(
            "SELECT MIN(next_period_start) FROM subscriptions WHERE org_id = ? AND status = 'active'",
            o.id,
          ),
        };
      }),
    );
  });

  r.post('/hub/clients', (req, res) => {
    hub(req, 'clients.write');
    const b = req.body;
    const name = str(b.name, { required: true, max: 120, name: 'Client name' });
    const adminEmail = email(b.admin?.email, { required: true });
    if (db.get('SELECT id FROM users WHERE email = ?', adminEmail))
      fail(409, 'That email already has a LoopCue login');
    const temp = `Lc${randomToken(6)}9`;
    const out = db.tx(() => {
      const org = db.insert('orgs', {
        name,
        legal_name: str(b.legal_name, { max: 160 }),
        gstin: str(b.gstin, { max: 20 }),
        industry: str(b.industry, { max: 60 }),
        preferred_language: oneOf(b.preferred_language || 'en', ['en', 'hi']),
        timezone: str(b.timezone, { max: 60 }) || 'Asia/Kolkata',
        state: str(b.state, { max: 60 }),
      });
      for (const br of (b.branches || []).filter((x) => x && x.name))
        db.insert('branches', {
          org_id: org,
          name: str(br.name, { max: 80 }),
          city: str(br.city, { max: 60 }),
          timezone: str(b.timezone, { max: 60 }) || 'Asia/Kolkata',
        });
      const uid = db.insert('users', {
        email: adminEmail,
        name: str(b.admin?.name, { required: true, max: 80, name: 'Admin name' }),
        role: 'client_admin',
        org_id: org,
        password_hash: hashPassword(temp),
      });
      if (b.contact?.name)
        db.insert('billing_contacts', {
          org_id: org,
          name: str(b.contact.name, { max: 80 }),
          email: email(b.contact.email),
          phone: str(b.contact.phone, { max: 30 }),
          whatsapp_opt_in: Boolean(b.contact.whatsapp),
          language: oneOf(b.preferred_language || 'en', ['en', 'hi']),
        });
      audit(db, req.user, 'client.created', 'org', org, { name }, org);
      return { id: org, adminUserId: uid };
    });
    res.json({ ...out, tempPassword: temp });
  });

  r.get('/hub/clients/:id', (req, res) => {
    hub(req, 'clients.read');
    const orgId = id(req.params.id);
    const org = db.get('SELECT * FROM orgs WHERE id = ?', orgId);
    if (!org) fail(404, 'Client not found');
    const showBilling = can(req.user, 'billing.all') || can(req.user, 'clients.write');
    const subs = db
      .all(
        'SELECT s.*, p.name AS plan_name FROM subscriptions s LEFT JOIN plans p ON p.id = s.plan_id WHERE s.org_id = ? ORDER BY s.id',
        orgId,
      )
      .map((s) => ({
        ...s,
        taxes: json(s.taxes, []),
        contacts: db.all(
          'SELECT c.id, c.name, c.email FROM billing_contacts c JOIN subscription_contacts sc ON sc.contact_id = c.id WHERE sc.subscription_id = ?',
          s.id,
        ),
      }));
    res.json({
      org,
      branches: db.all('SELECT * FROM branches WHERE org_id = ? ORDER BY name', orgId),
      users: db
        .all(
          'SELECT id, name, email, role, last_login, active, access_expires_at FROM users WHERE org_id = ? ORDER BY role, name',
          orgId,
        )
        .map((u) => ({
          ...u,
          branches: db
            .all(
              'SELECT b.name FROM user_branches ub JOIN branches b ON b.id = ub.branch_id WHERE ub.user_id = ?',
              u.id,
            )
            .map((x) => x.name),
        })),
      contacts: db.all('SELECT * FROM billing_contacts WHERE org_id = ? ORDER BY name', orgId),
      screens: screenRows(db, 'WHERE s.org_id = ?', orgId),
      groups: db.all('SELECT * FROM screen_groups WHERE org_id = ?', orgId),
      subscriptions: showBilling ? subs : [],
      invoices: showBilling
        ? db
            .all('SELECT * FROM invoices WHERE org_id = ? ORDER BY due_date DESC', orgId)
            .map((i) => ledgerRow(db, i))
        : [],
      payments: showBilling
        ? db.all(
            'SELECT p.*, i.number, i.subscription_name FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.org_id = ? ORDER BY p.received_at DESC',
            orgId,
          )
        : [],
      communications: showBilling
        ? [
            ...db.all(
              `SELECT d.id, 'message' AS type, d.channel, d.kind, d.status, d.recipient, d.subject, d.body, d.last_error, COALESCE(d.sent_at, d.created_at) AS at, c.name AS contact, i.number, i.subscription_name
               FROM message_deliveries d LEFT JOIN billing_contacts c ON c.id = d.contact_id LEFT JOIN invoices i ON i.id = d.invoice_id WHERE d.org_id = ? ORDER BY at DESC LIMIT 200`,
              orgId,
            ),
            ...db.all(
              "SELECT n.id, 'note' AS type, n.channel, n.body, n.at, u.name AS by_name FROM client_notes n LEFT JOIN users u ON u.id = n.user_id WHERE n.org_id = ?",
              orgId,
            ),
          ].sort((a, b) => (b.at > a.at ? 1 : -1))
        : [],
      audit: db
        .all('SELECT * FROM audit_log WHERE org_id = ? ORDER BY at DESC LIMIT 100', orgId)
        .map((a) => ({ ...a, detail: json(a.detail, null) })),
      plans: db.all('SELECT * FROM plans WHERE active = 1'),
    });
  });

  r.put('/hub/clients/:id', (req, res) => {
    hub(req, 'clients.write');
    const orgId = id(req.params.id);
    const b = req.body;
    const row = {};
    for (const k of ['name', 'legal_name', 'gstin', 'industry', 'state', 'timezone', 'notes'])
      if (k in b)
        row[k] = str(b[k], { max: k === 'notes' ? 2000 : 160, required: k === 'name', name: k });
    if ('preferred_language' in b)
      row.preferred_language = oneOf(b.preferred_language, ['en', 'hi'], { required: true });
    if ('branch_publish_needs_approval' in b)
      row.branch_publish_needs_approval = b.branch_publish_needs_approval ? 1 : 0;
    db.update('orgs', orgId, row);
    audit(db, req.user, 'client.updated', 'org', orgId, row, orgId);
    res.json({ ok: true });
  });

  r.post('/hub/clients/:id/branches', (req, res) => {
    hub(req, 'clients.write');
    const orgId = id(req.params.id);
    const bid = db.insert('branches', {
      org_id: orgId,
      name: str(req.body.name, { required: true, max: 80, name: 'Branch name' }),
      city: str(req.body.city, { max: 60 }),
      address: str(req.body.address, { max: 200 }),
      timezone:
        str(req.body.timezone, { max: 60 }) ||
        db.value('SELECT timezone FROM orgs WHERE id = ?', orgId),
    });
    audit(db, req.user, 'branch.created', 'branch', bid, { name: req.body.name }, orgId);
    res.json({ id: bid });
  });

  r.post('/hub/clients/:id/users', (req, res) => {
    hub(req, 'clients.write');
    const orgId = id(req.params.id);
    const role = oneOf(
      req.body.role,
      CLIENT_ROLES.filter((x) => x !== 'event_guest'),
      { required: true, name: 'Role' },
    );
    const e = email(req.body.email, { required: true });
    const temp = `Lc${randomToken(6)}9`;
    const uid = db.insert('users', {
      email: e,
      name: str(req.body.name, { required: true, max: 80, name: 'Name' }),
      role,
      org_id: orgId,
      phone: str(req.body.phone, { max: 30 }),
      password_hash: hashPassword(temp),
    });
    for (const b of ids(req.body.branchIds))
      if (db.get('SELECT 1 FROM branches WHERE id = ? AND org_id = ?', b, orgId))
        db.run('INSERT INTO user_branches VALUES (?, ?)', uid, b);
    if (role === 'billing_contact') {
      const c = db.get('SELECT id FROM billing_contacts WHERE org_id = ? AND email = ?', orgId, e);
      if (c) db.run('UPDATE billing_contacts SET user_id = ? WHERE id = ?', uid, c.id);
      else
        db.insert('billing_contacts', {
          org_id: orgId,
          name: req.body.name,
          email: e,
          user_id: uid,
          language: db.value('SELECT preferred_language FROM orgs WHERE id = ?', orgId),
        });
    }
    audit(db, req.user, 'user.created', 'user', uid, { email: e, role }, orgId);
    res.json({ id: uid, tempPassword: temp });
  });

  const contactRow = (b) => ({
    name: str(b.name, { required: true, max: 80, name: 'Name' }),
    email: email(b.email),
    phone: str(b.phone, { max: 30 }),
    whatsapp_opt_in: Boolean(b.whatsapp_opt_in),
    language: oneOf(b.language || 'en', ['en', 'hi']),
  });
  r.post('/hub/clients/:id/contacts', (req, res) => {
    hub(req, 'clients.write');
    const orgId = id(req.params.id);
    const cid = db.insert('billing_contacts', { org_id: orgId, ...contactRow(req.body) });
    audit(db, req.user, 'contact.created', 'contact', cid, { name: req.body.name }, orgId);
    res.json({ id: cid });
  });
  r.put('/hub/contacts/:id', (req, res) => {
    hub(req, 'clients.write');
    const c = db.get('SELECT * FROM billing_contacts WHERE id = ?', id(req.params.id));
    if (!c) fail(404, 'Contact not found');
    db.update('billing_contacts', c.id, contactRow({ ...c, ...req.body }));
    audit(db, req.user, 'contact.updated', 'contact', c.id, req.body, c.org_id);
    res.json({ ok: true });
  });
  r.post('/hub/clients/:id/notes', (req, res) => {
    hub(req, 'clients.read');
    const orgId = id(req.params.id);
    db.insert('client_notes', {
      org_id: orgId,
      channel: oneOf(req.body.channel || 'note', ['note', 'call', 'email', 'meeting', 'whatsapp']),
      body: str(req.body.body, { required: true, max: 2000, name: 'Note' }),
      user_id: req.user.id,
      at: nowIso(db),
    });
    res.json({ ok: true });
  });

  // ---------- plans & subscriptions ----------
  r.get('/hub/plans', (req, res) => {
    hub(req, 'hub');
    res.json(
      db
        .all('SELECT * FROM plans ORDER BY active DESC, name')
        .map((p) => ({
          ...p,
          taxes: json(p.taxes, []),
          subscribers: db.value('SELECT COUNT(*) FROM subscriptions WHERE plan_id = ?', p.id),
        })),
    );
  });
  const planRow = (b) => ({
    name: str(b.name, { required: true, max: 80, name: 'Plan name' }),
    billing_period: oneOf(b.billing_period, ['monthly', 'annual'], {
      required: true,
      name: 'Billing period',
    }),
    pricing_basis: oneOf(b.pricing_basis, ['per_screen', 'per_account'], {
      required: true,
      name: 'Charge basis',
    }),
    list_price_paise: toPaise(b.list_price) ?? fail(400, 'Price is required'),
    currency: oneOf(b.currency || 'INR', ['INR', 'USD', 'AED']),
    taxes: taxes(b.taxes),
    description: str(b.description, { max: 300 }),
    active: b.active === false ? 0 : 1,
  });
  r.post('/hub/plans', (req, res) => {
    hub(req, 'plans');
    const row = planRow(req.body);
    const pid = db.insert('plans', row);
    audit(db, req.user, 'plan.created', 'plan', pid, row, null);
    res.json({ id: pid });
  });
  r.put('/hub/plans/:id', (req, res) => {
    hub(req, 'plans');
    const p = db.get('SELECT * FROM plans WHERE id = ?', id(req.params.id));
    if (!p) fail(404, 'Plan not found');
    const row = planRow(req.body);
    db.update('plans', p.id, row);
    audit(
      db,
      req.user,
      'plan.changed',
      'plan',
      p.id,
      { before: { ...p, taxes: json(p.taxes, []) }, after: row },
      null,
    );
    res.json({ ok: true });
  });

  const subRow = (b, orgId) => {
    const row = {
      plan_id: b.plan_id ? id(b.plan_id) : null,
      name: str(b.name, { required: true, max: 100, name: 'Subscription name' }),
      billing_period: oneOf(b.billing_period, ['monthly', 'annual'], {
        required: true,
        name: 'Billing period',
      }),
      pricing_basis: oneOf(b.pricing_basis, ['per_screen', 'per_account'], {
        required: true,
        name: 'Charge basis',
      }),
      unit_price_paise: toPaise(b.unit_price) ?? fail(400, 'Enter the negotiated rate'),
      currency: oneOf(b.currency || 'INR', ['INR', 'USD', 'AED']),
      screen_quantity: num(b.screen_quantity ?? 1, {
        min: 1,
        max: 10000,
        int: true,
        name: 'Screen quantity',
      }),
      taxes: taxes(b.taxes),
      payment_terms_days: num(b.payment_terms_days ?? 0, {
        min: 0,
        max: 90,
        int: true,
        name: 'Payment terms',
      }),
    };
    if (row.unit_price_paise <= 0) fail(400, 'The rate must be above zero');
    void orgId;
    return row;
  };
  const setContacts = (subId, orgId, contactIds) => {
    db.run('DELETE FROM subscription_contacts WHERE subscription_id = ?', subId);
    for (const c of ids(contactIds))
      if (db.get('SELECT 1 FROM billing_contacts WHERE id = ? AND org_id = ?', c, orgId))
        db.run('INSERT INTO subscription_contacts VALUES (?, ?)', subId, c);
  };
  r.post('/hub/clients/:id/subscriptions', (req, res) => {
    hub(req, 'billing.all');
    const orgId = id(req.params.id);
    const start = date(req.body.start_date, { required: true, name: 'Start date' });
    const row = subRow(req.body, orgId);
    const sid = db.tx(() => {
      const s = db.insert('subscriptions', {
        ...row,
        org_id: orgId,
        start_date: start,
        next_period_start: start,
      });
      setContacts(s, orgId, req.body.contact_ids);
      audit(db, req.user, 'subscription.created', 'subscription', s, row, orgId);
      return s;
    });
    ctx.tick?.();
    res.json({ id: sid });
  });
  r.put('/hub/subscriptions/:id', (req, res) => {
    hub(req, 'billing.all');
    const s = db.get('SELECT * FROM subscriptions WHERE id = ?', id(req.params.id));
    if (!s) fail(404, 'Subscription not found');
    const row = subRow(
      { ...s, unit_price: s.unit_price_paise / 100, taxes: json(s.taxes, []), ...req.body },
      s.org_id,
    );
    if (req.body.status) row.status = oneOf(req.body.status, ['active', 'paused', 'cancelled']);
    if (req.body.next_period_start)
      row.next_period_start = date(req.body.next_period_start, { name: 'Next renewal date' });
    db.tx(() => {
      db.update('subscriptions', s.id, row);
      if (req.body.contact_ids) setContacts(s.id, s.org_id, req.body.contact_ids);
      audit(
        db,
        req.user,
        'plan.changed',
        'subscription',
        s.id,
        {
          before: {
            name: s.name,
            unit_price_paise: s.unit_price_paise,
            screen_quantity: s.screen_quantity,
            billing_period: s.billing_period,
            pricing_basis: s.pricing_basis,
            taxes: json(s.taxes, []),
          },
          after: row,
        },
        s.org_id,
      );
    });
    res.json({ ok: true, note: 'Existing invoices keep their original terms.' });
  });
  r.post('/hub/subscriptions/:id/invoice-now', (req, res) => {
    hub(req, 'billing.all');
    const s = db.get(
      'SELECT s.*, o.timezone FROM subscriptions s JOIN orgs o ON o.id = s.org_id WHERE s.id = ?',
      id(req.params.id),
    );
    if (!s) fail(404, 'Subscription not found');
    const invId = db.tx(() =>
      createInvoice(db, s, { issueDate: zonedParts(now(db), s.timezone).ymd, user: req.user }),
    );
    ctx.tick?.();
    res.json({ id: invId });
  });

  // ---------- operations: players & publishes ----------
  r.get('/hub/screens', (req, res) => {
    hub(req, 'screens.all');
    res.json(screenRows(db));
  });
  r.get('/hub/publishes', (req, res) => {
    hub(req, 'publish.all');
    const state = req.query.state || 'failed';
    res.json(
      db.all(
        `SELECT t.*, c.title, c.created_by_name, c.created_at AS published_at, c.expires_at, s.name AS screen, o.name AS org, o.id AS org_id FROM cue_targets t JOIN cues c ON c.id = t.cue_id JOIN screens s ON s.id = t.screen_id JOIN orgs o ON o.id = s.org_id
         WHERE (? = 'all' OR t.state = ?) ORDER BY t.updated_at DESC LIMIT 200`,
        state,
        state,
      ),
    );
  });
  r.post('/hub/targets/retry', (req, res) => {
    hub(req, 'publish.all');
    const t = db.get(
      'SELECT * FROM cue_targets WHERE cue_id = ? AND screen_id = ?',
      id(req.body.cueId),
      id(req.body.screenId),
    );
    if (!t) fail(404, 'Delivery not found');
    db.run(
      "UPDATE cue_targets SET state = 'queued', detail = 'Retry requested by BrainADZ operations', updated_at = ? WHERE cue_id = ? AND screen_id = ?",
      nowIso(db),
      t.cue_id,
      t.screen_id,
    );
    db.run(
      'UPDATE alerts SET resolved_at = ? WHERE cue_id = ? AND screen_id = ? AND resolved_at IS NULL',
      nowIso(db),
      t.cue_id,
      t.screen_id,
    );
    audit(
      db,
      req.user,
      'publish.retry',
      'cue',
      t.cue_id,
      { screen_id: t.screen_id },
      db.value('SELECT org_id FROM cues WHERE id = ?', t.cue_id),
    );
    warmCue(ctx, t.cue_id);
    res.json({ ok: true });
  });
  r.post('/hub/alerts/:id/resolve', (req, res) => {
    hub(req, 'screens.all');
    db.run('UPDATE alerts SET resolved_at = ? WHERE id = ?', nowIso(db), id(req.params.id));
    res.json({ ok: true });
  });

  // ---------- audit ----------
  r.get('/hub/audit', (req, res) => {
    hub(req, 'hub');
    const rows = db.all(
      `SELECT a.*, o.name AS org FROM audit_log a LEFT JOIN orgs o ON o.id = a.org_id WHERE (? IS NULL OR a.org_id = ?) AND (? IS NULL OR a.action LIKE ?) ORDER BY a.at DESC LIMIT 300`,
      req.query.org || null,
      req.query.org || null,
      req.query.action || null,
      req.query.action ? `${req.query.action}%` : null,
    );
    res.json(rows.map((a) => ({ ...a, detail: json(a.detail, null) })));
  });

  // ---------- settings, providers, test clock ----------
  r.get('/hub/settings', async (req, res) => {
    hub(req, 'hub');
    const s = getSettings(db);
    res.json({
      reminders: s.reminders,
      seller: s.seller,
      offlineAfterMinutes: s.offlineAfterMinutes,
      lowStorageMb: s.lowStorageMb,
      providers: providerConfig(),
      tools: await tools(),
      sandbox: isSandbox(),
      clockOffsetMs: Number(
        db.value("SELECT value FROM settings WHERE key = 'clock_offset_ms'") || 0,
      ),
      serverTime: new Date(now(db)).toISOString(),
    });
  });
  r.put('/hub/settings/reminders', (req, res) => {
    hub(req, 'billing.all');
    const b = req.body;
    const before = getSettings(db).reminders;
    const days = (
      Array.isArray(b.beforeDays) ? b.beforeDays : String(b.beforeDays || '').split(',')
    )
      .map((x) => Number(String(x).trim()))
      .filter((x) => Number.isInteger(x) && x >= 0 && x <= 60);
    if (!/^\d{2}:\d{2}$/.test(b.sendTime || '')) fail(400, 'Send time must be HH:MM');
    const channels = (b.channels || []).filter((c) => ['email', 'inapp', 'whatsapp'].includes(c));
    if (!channels.length) fail(400, 'Choose at least one channel');
    const value = {
      invoiceLeadDays: num(b.invoiceLeadDays ?? before.invoiceLeadDays, {
        min: 0,
        max: 60,
        int: true,
        name: 'Invoice lead time',
      }),
      beforeDays: [...new Set(days)].sort((a, c) => c - a),
      sendTime: b.sendTime,
      overdueEveryDays: num(b.overdueEveryDays, {
        min: 1,
        max: 30,
        int: true,
        required: true,
        name: 'Overdue interval',
      }),
      channels,
    };
    setSetting(db, 'reminders', value);
    rescheduleAll(db);
    audit(
      db,
      req.user,
      'reminders.cadence_changed',
      'settings',
      null,
      { before, after: value },
      null,
    );
    res.json({ ok: true, reminders: value });
  });
  r.post('/hub/clock', async (req, res) => {
    hub(req, 'hub');
    if (!isSandbox()) fail(400, 'The test clock is only available in sandbox mode');
    if (!['admin', 'finance'].includes(req.user.role))
      fail(403, 'Only administrators and finance can move the test clock');
    const cur = Number(db.value("SELECT value FROM settings WHERE key = 'clock_offset_ms'") || 0);
    const next = req.body.reset
      ? 0
      : cur + (Number(req.body.days) || 0) * 86400000 + (Number(req.body.hours) || 0) * 3600000;
    if (next < 0) fail(400, 'The test clock cannot go back before real time');
    setSetting(db, 'clock_offset_ms', next);
    audit(
      db,
      req.user,
      'test_clock.moved',
      'settings',
      null,
      { offset_days: next / 86400000 },
      null,
    );
    await ctx.tick();
    res.json({ ok: true, clockOffsetMs: next, serverTime: new Date(now(db)).toISOString() });
  });
  r.post('/hub/worker/run', async (req, res) => {
    hub(req, 'hub');
    await ctx.tick();
    res.json({ ok: true });
  });
  r.get('/hub/outbox', (req, res) => {
    hub(req, 'billing.all');
    res.json(db.all('SELECT * FROM sandbox_outbox ORDER BY id DESC LIMIT 100'));
  });

  void periodLabel;
}
