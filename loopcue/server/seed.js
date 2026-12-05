// Demo data: BrainADZ staff, a café chain with two subscriptions, three displays (one offline)
// and an overdue invoice, plus a school as a second client to show that clients are isolated.
// All dates are relative to "today", so the demo always looks current.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hashPassword, sha256 } from './auth.js';
import { now, nowIso, setSetting } from './core.js';
import { zonedParts, zonedToUtc, addDays, addMonths } from '../shared/time.js';
import { templateByKey } from '../shared/templates.js';
import { createInvoice, applyPayment } from './services/billing.js';
import { ART, drawArt } from './seed/art.js';
import { processMedia } from './services/library.js';
import { warmCue, publish } from './services/signage.js';
import { DEFAULT_CAPS } from './services/prepare.js';

export const DEMO_PASSWORD = 'LoopCue@2026';
const TZ = 'Asia/Kolkata';

const gst = [
  { name: 'CGST', rate: 9 },
  { name: 'SGST', rate: 9 },
];

function user(db, { email, name, role, orgId = null, branches = [], phone = null }) {
  const id = db.insert('users', {
    email,
    name,
    role,
    org_id: orgId,
    phone,
    password_hash: hashPassword(DEMO_PASSWORD),
  });
  for (const b of branches)
    db.run('INSERT INTO user_branches (user_id, branch_id) VALUES (?, ?)', id, b);
  return id;
}

export function seedEmpty(ctx) {
  const { db } = ctx;
  const email = (process.env.ADMIN_EMAIL || 'admin@brainadzlive.com').toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url') + '7a';
  db.insert('users', {
    email,
    name: 'Administrator',
    role: 'admin',
    password_hash: hashPassword(pw),
  });
  if (!process.env.ADMIN_PASSWORD) console.log(`\n  First admin login: ${email} / ${pw}\n`);
  seedPlans(db);
}

function seedPlans(db) {
  db.insert('plans', {
    name: 'Screen · Monthly',
    billing_period: 'monthly',
    pricing_basis: 'per_screen',
    list_price_paise: 149900,
    taxes: gst,
    description: 'Per display, billed monthly',
  });
  db.insert('plans', {
    name: 'Chain · Annual',
    billing_period: 'annual',
    pricing_basis: 'per_account',
    list_price_paise: 4800000,
    taxes: gst,
    description: 'Whole account, billed yearly',
  });
  db.insert('plans', {
    name: 'Lite screen · Monthly',
    billing_period: 'monthly',
    pricing_basis: 'per_screen',
    list_price_paise: 99900,
    taxes: gst,
    description: 'Static-image screens on Lite players',
  });
}

// Builds the demo. Database rows are written straight away; illustrations and renders follow
// asynchronously (the returned promise resolves when they are ready).
export function seedDemo(ctx) {
  const { db, dataDir } = ctx;
  const t = now(db);
  const today = zonedParts(t, TZ).ymd;
  const at = (ymd, hm = '10:00') => new Date(zonedToUtc(ymd, hm, TZ)).toISOString();

  const media = [];
  db.tx(() => {
    // ---- BrainADZ staff ----
    user(db, { email: 'admin@brainadzlive.com', name: 'Sarthak Raina', role: 'admin' });
    user(db, { email: 'ops@brainadzlive.com', name: 'Rakesh Singh', role: 'operations' });
    user(db, { email: 'finance@brainadzlive.com', name: 'Anand Upadhyay', role: 'finance' });
    seedPlans(db);

    // ---- Client 1: café chain ----
    const org = db.insert('orgs', {
      name: 'Brew & Bake Cafés',
      legal_name: 'Brew and Bake Hospitality Pvt Ltd',
      gstin: '07AABCB1234C1Z9',
      industry: 'Café chain',
      preferred_language: 'en',
      timezone: TZ,
      state: 'Delhi',
      notes: 'Pilot started with Connaught Place; Cyber Hub joined on the annual plan.',
    });
    const cp = db.insert('branches', {
      org_id: org,
      name: 'Connaught Place',
      city: 'New Delhi',
      address: 'N-12, Inner Circle, Connaught Place',
      timezone: TZ,
    });
    const ch = db.insert('branches', {
      org_id: org,
      name: 'Cyber Hub',
      city: 'Gurugram',
      address: 'Ground Floor, Building 10, DLF Cyber Hub',
      timezone: TZ,
    });
    user(db, {
      email: 'anita@brewbake.in',
      name: 'Anita Kapoor',
      role: 'client_admin',
      orgId: org,
    });
    user(db, { email: 'meera@brewbake.in', name: 'Meera Iyer', role: 'hq_editor', orgId: org });
    user(db, {
      email: 'rohan@brewbake.in',
      name: 'Rohan Mehta',
      role: 'branch_manager',
      orgId: org,
      branches: [cp],
    });
    const kavitaUser = user(db, {
      email: 'accounts@brewbake.in',
      name: 'Kavita Arora',
      role: 'billing_contact',
      orgId: org,
      phone: '+91 98110 45210',
    });

    const kavita = db.insert('billing_contacts', {
      org_id: org,
      name: 'Kavita Arora',
      email: 'accounts@brewbake.in',
      phone: '+91 98110 45210',
      whatsapp_opt_in: 1,
      language: 'en',
      user_id: kavitaUser,
    });
    const rakesh = db.insert('billing_contacts', {
      org_id: org,
      name: 'Rakesh Jain (old accounts inbox)',
      email: 'rakesh.jain@bounce.brewbake.in',
      language: 'en',
    });
    const sanjay = db.insert('billing_contacts', {
      org_id: org,
      name: 'Sanjay Gupta',
      email: 'sanjay.gupta@brewbake.in',
      phone: '+91 98990 11223',
      whatsapp_opt_in: 0,
      language: 'hi',
    });

    // Subscription A: monthly, per screen, three screens; the current period is overdue.
    const startA = addMonths(addDays(today, -4), -3);
    const subA = db.insert('subscriptions', {
      org_id: org,
      plan_id: 1,
      name: 'Café Screens · Connaught Place',
      billing_period: 'monthly',
      pricing_basis: 'per_screen',
      unit_price_paise: 149900,
      screen_quantity: 3,
      taxes: gst,
      start_date: startA,
      next_period_start: startA,
      payment_terms_days: 0,
    });
    for (const c of [kavita, rakesh])
      db.run('INSERT INTO subscription_contacts VALUES (?, ?)', subA, c);
    // Subscription B: annual, per account, negotiated rate, its own contact and renewal date.
    const startB = addDays(today, 6);
    const subB = db.insert('subscriptions', {
      org_id: org,
      plan_id: 2,
      name: 'Menu Board Annual · Cyber Hub',
      billing_period: 'annual',
      pricing_basis: 'per_account',
      unit_price_paise: 3600000,
      screen_quantity: 1,
      taxes: gst,
      start_date: startB,
      next_period_start: startB,
      payment_terms_days: 0,
    });
    db.run('INSERT INTO subscription_contacts VALUES (?, ?)', subB, sanjay);

    // Three past/current invoices for A: two paid, the last overdue with its reminder history.
    const staffFinance = { id: 3, name: 'Anand Upadhyay' };
    for (let i = 0; i < 4; i++) {
      const sub = db.get('SELECT * FROM subscriptions WHERE id = ?', subA);
      const issue = addDays(sub.next_period_start, -10);
      const invId = createInvoice(db, sub, { issueDate: issue });
      db.run('UPDATE invoices SET created_at = ? WHERE id = ?', at(issue, '09:00'), invId);
      const inv = db.get('SELECT * FROM invoices WHERE id = ?', invId);
      if (i < 3) {
        // Old periods: paid (one online, others by bank transfer reconciled by finance).
        applyPayment(
          db,
          i === 0
            ? {
                invoiceId: invId,
                amountPaise: inv.total_paise,
                method: 'online',
                provider: 'sandbox',
                providerPaymentId: `pay_sbx_seed${i}`,
                reference: `pay_sbx_seed${i}`,
              }
            : {
                invoiceId: invId,
                amountPaise: inv.total_paise,
                method: i === 1 ? 'bank_transfer' : 'upi',
                reference: i === 1 ? 'NEFT HDFCN52026103112345' : 'UPI 4512 8890 1123',
                user: staffFinance,
                receivedAt: at(addDays(inv.due_date, 2)),
              },
        );
        db.run(
          'UPDATE payments SET received_at = ?, created_at = ? WHERE invoice_id = ?',
          at(addDays(inv.due_date, i)),
          at(addDays(inv.due_date, i)),
          invId,
        );
        db.run('UPDATE invoices SET paid_at = ? WHERE id = ?', at(addDays(inv.due_date, i)), invId);
        // Their receipts went out at the time.
        db.run(
          "UPDATE reminders SET status = 'sent', scheduled_at = ?, processed_at = ? WHERE invoice_id = ? AND kind = 'receipt'",
          at(addDays(inv.due_date, i)),
          at(addDays(inv.due_date, i)),
          invId,
        );
        for (const [cid, email] of [[kavita, 'accounts@brewbake.in']]) {
          const rem = db.get(
            "SELECT id FROM reminders WHERE invoice_id = ? AND kind = 'receipt'",
            invId,
          );
          db.insert('message_deliveries', {
            dedupe_key: `${invId}|receipt|${cid}|email`,
            reminder_id: rem.id,
            invoice_id: invId,
            org_id: org,
            contact_id: cid,
            recipient: email,
            channel: 'email',
            kind: 'receipt',
            subject: `Receipt: invoice ${inv.number} is paid`,
            body: `Thank you, Kavita. We have received full payment for invoice ${inv.number}.`,
            status: 'sent',
            attempts: 1,
            provider: 'sandbox',
            created_at: at(addDays(inv.due_date, i)),
            sent_at: at(addDays(inv.due_date, i)),
          });
        }
      } else {
        // Current period: overdue. History of reminders sent so far (the worker continues it).
        const hist = [
          ['before-7', 'upcoming', addDays(inv.due_date, -7)],
          ['due', 'due_today', inv.due_date],
        ];
        for (let d = 1; d < 4; d++)
          hist.push([`overdue-${addDays(inv.due_date, d)}`, 'overdue', addDays(inv.due_date, d)]);
        for (const [occ, kind, day] of hist) {
          const remId = db.insert('reminders', {
            invoice_id: invId,
            occurrence: occ,
            kind,
            scheduled_at: at(day),
            status: 'partial',
            processed_at: at(day, '10:01'),
            balance_quoted_paise: inv.balance_paise,
          });
          for (const [cid, ch, rcpt, ok] of [
            [kavita, 'email', 'accounts@brewbake.in', true],
            [kavita, 'whatsapp', '+91 98110 45210', true],
            [kavita, 'inapp', 'accounts@brewbake.in', true],
            [rakesh, 'email', 'rakesh.jain@bounce.brewbake.in', false],
            [rakesh, 'inapp', 'rakesh.jain@bounce.brewbake.in', true],
          ]) {
            const body = `Hi ${cid === kavita ? 'Kavita' : 'Rakesh'}, ₹${(inv.balance_paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ${kind === 'overdue' ? 'is outstanding' : kind === 'due_today' ? 'is due today' : 'will be due'} on your LoopCue ${inv.subscription_name} subscription. Invoice ${inv.number} ${kind === 'overdue' ? 'was due' : 'is due'} on ${inv.due_date}. — BrainADZ Live`;
            db.insert('message_deliveries', {
              dedupe_key: `${invId}|${occ}|${cid}|${ch}`,
              reminder_id: remId,
              invoice_id: invId,
              org_id: org,
              contact_id: cid,
              recipient: rcpt,
              channel: ch,
              kind,
              subject: ch === 'email' ? `Invoice ${inv.number}` : null,
              body,
              balance_quoted_paise: inv.balance_paise,
              status: ok ? (ch === 'email' ? 'sent' : 'delivered') : 'failed',
              attempts: 1,
              last_error: ok ? null : 'Mailbox does not exist (550 5.1.1)',
              provider: ch === 'inapp' ? 'inapp' : 'sandbox',
              created_at: at(day),
              sent_at: ok ? at(day, '10:01') : null,
              delivered_at: ok && ch !== 'email' ? at(day, '10:02') : null,
            });
            if (ch === 'inapp' && ok)
              db.insert('inbox_messages', {
                org_id: org,
                contact_id: cid,
                invoice_id: invId,
                subject:
                  kind === 'overdue' ? `Overdue: invoice ${inv.number}` : `Invoice ${inv.number}`,
                body,
                created_at: at(day, '10:01'),
                read_at: day < addDays(today, -2) ? at(day, '12:00') : null,
              });
          }
        }
      }
    }
    db.insert('client_notes', {
      org_id: org,
      channel: 'call',
      body: 'Kavita said the December payment is with their CFO for approval. Follow up on Monday.',
      user_id: 3,
      at: at(addDays(today, -1), '16:20'),
    });

    // ---- Signage for client 1 ----
    const groupPortrait = db.insert('screen_groups', { org_id: org, name: 'Portrait standees' });
    const groupMenus = db.insert('screen_groups', { org_id: org, name: 'Menu boards' });
    const s1 = db.insert('screens', {
      org_id: org,
      branch_id: cp,
      name: 'CP Counter Menu',
      code: 'CPM101',
      orientation: 'landscape',
      width: 1920,
      height: 1080,
      timezone: TZ,
    });
    const s2 = db.insert('screens', {
      org_id: org,
      branch_id: cp,
      name: 'CP Entrance Standee',
      code: 'CPS102',
      orientation: 'portrait',
      width: 1080,
      height: 1920,
      timezone: TZ,
    });
    const s3 = db.insert('screens', {
      org_id: org,
      branch_id: ch,
      name: 'Cyber Hub Menu Wall',
      code: 'CHM201',
      orientation: 'landscape',
      width: 1920,
      height: 1080,
      timezone: TZ,
    });
    for (const [g, s] of [
      [groupMenus, s1],
      [groupPortrait, s2],
      [groupMenus, s3],
    ])
      db.run('INSERT INTO screen_group_members VALUES (?, ?)', g, s);
    // Players. Two online "virtual" players stand in for hardware in the demo; a real player
    // that pairs to the same screen replaces them. The Cyber Hub player is offline.
    const lite = { ...DEFAULT_CAPS, video720: true, capture: true };
    const mkPlayer = (screenId, over) =>
      db.insert('players', {
        token_hash: sha256(`demo-player-${screenId}-${crypto.randomBytes(8).toString('hex')}`),
        screen_id: screenId,
        model: 'BrainADZ Lite A64 (virtual)',
        os: 'Android 9 (Go edition)',
        app_version: '1.0.0',
        player_kind: 'virtual',
        resolution_w: 1920,
        resolution_h: 1080,
        ram_mb: 512,
        storage_total_mb: 2048,
        storage_free_mb: 910,
        app_storage_mb: 140,
        capabilities: lite,
        tier: 'lite',
        last_seen_at: nowIso(db),
        cache_ready: 1,
        created_at: nowIso(db),
        ...over,
      });
    mkPlayer(s1, {});
    mkPlayer(s2, { resolution_w: 1080, resolution_h: 1920, storage_free_mb: 640 });
    mkPlayer(s3, {
      player_kind: 'android-lite',
      model: 'BrainADZ Lite A64',
      last_seen_at: new Date(t - 26 * 3600000).toISOString(),
      storage_free_mb: 1210,
    });

    // Media library (files drawn after the transaction).
    const addMedia = (name, art, opts = {}) => {
      const file = `seed-${crypto.randomBytes(6).toString('hex')}.${opts.png ? 'png' : 'jpg'}`;
      const id = db.insert('media', {
        org_id: opts.org || org,
        kind: 'image',
        name,
        file,
        mime: opts.png ? 'image/png' : 'image/jpeg',
        status: 'processing',
        focal_x: opts.fx ?? 0.5,
        focal_y: opts.fy ?? 0.5,
        created_by_name: 'Anita Kapoor',
        created_at: nowIso(db),
      });
      media.push({ id, file, art, png: opts.png });
      return id;
    };
    const mLatte = addMedia('Iced latte', ART.icedLatte(), { fy: 0.55 });
    const mCap = addMedia('Cappuccino', ART.cappuccino());
    const mCroissant = addMedia('Butter croissant', ART.croissant());
    const mBreakfast = addMedia('Breakfast plate', ART.breakfast());
    const mLunch = addMedia('Lunch bowl', ART.lunch());
    const mEver = addMedia('Evergreen · Brew & Bake', ART.evergreen('Brew &amp; Bake'));
    const mLogo = addMedia('Brew & Bake logo', ART.logo('Brew &amp; Bake'), { png: true });

    // Designs.
    const design = (name, key, mutate, branch = null) => {
      const t0 = templateByKey(key);
      const doc = t0.doc();
      mutate(doc);
      return db.insert('designs', {
        org_id: org,
        branch_id: branch,
        name,
        template_key: key,
        doc,
        locked: t0.locked,
        updated_by_name: 'Anita Kapoor',
        updated_at: nowIso(db),
        created_at: nowIso(db),
      });
    };
    const dMenu = design('Café menu · all-day', 'cafe_menu', (d) => {
      d.theme.logoMediaId = mLogo;
      d.theme.brandName = 'Brew & Bake';
      d.zones[0].mediaId = mCap;
    });
    const dBreakfast = design('Breakfast menu', 'cafe_menu', (d) => {
      d.theme.logoMediaId = mLogo;
      d.header.title = 'Breakfast · 7 to 11 am';
      d.header.title_hi = 'नाश्ता · सुबह 7 से 11';
      d.zones[0].mediaId = mBreakfast;
      d.zones[1].heading = 'Breakfast';
      d.zones[1].items = [
        { name: 'Masala omelette', name_hi: 'मसाला ऑमलेट', price_paise: 22000, sku: 'BOM' },
        { name: 'Butter croissant', name_hi: 'बटर क्रोसां', price_paise: 9500, sku: 'BCR' },
        { name: 'Poha bowl', name_hi: 'पोहा', price_paise: 12000, sku: 'POH' },
        { name: 'Cappuccino', name_hi: 'कैपुचीनो', price_paise: 16000, sku: 'CAP' },
      ];
      d.ticker.text = 'Breakfast combo: any plate + cappuccino for ₹299';
    });
    const dLunch = design('Lunch menu', 'cafe_menu', (d) => {
      d.theme.logoMediaId = mLogo;
      d.header.title = 'Lunch · 12 to 3:30 pm';
      d.header.title_hi = 'दोपहर का भोजन';
      d.zones[0].mediaId = mLunch;
      d.zones[1].heading = 'Lunch';
      d.zones[1].items = [
        { name: 'Paneer sandwich', name_hi: 'पनीर सैंडविच', price_paise: 26000, sku: 'PTS' },
        { name: 'Harvest grain bowl', name_hi: 'ग्रेन बाउल', price_paise: 32000, sku: 'HGB' },
        { name: 'Tomato basil soup', name_hi: 'टमाटर बेसिल सूप', price_paise: 18000, sku: 'TBS' },
        { name: 'Iced Latte', name_hi: 'आइस्ड लाटे', price_paise: 18000, sku: 'ICL' },
      ];
      d.ticker.text = 'Lunch for two: 2 bowls + 2 iced lattes for ₹899';
    });
    design('Iced latte offer · ₹180', 'cafe_offer', (d) => {
      d.zones[0].mediaId = mLatte;
      d.zones[0].protect = { x: 0.3, y: 0.22, w: 0.4, h: 0.68 };
    });
    design('Croissant morning offer', 'bakery_offer', (d) => {
      d.zones[0].mediaId = mCroissant;
      d.zones[2].url = 'https://brewbake.in/order';
    });

    // Publish history: the all-day menu everywhere, then breakfast and lunch dayparts.
    const owner = { id: 4, name: 'Anita Kapoor', role: 'client_admin', orgId: org };
    const base = publish(
      ctx,
      owner,
      org,
      {
        title: 'All-day café menu',
        items: [{ type: 'design', designId: dMenu, durationMs: 15000 }],
        mode: 'now',
        target: { all: true },
        targetSummary: 'Whole chain · 3 screens',
      },
      { skipApproval: true, noWarm: true },
    );
    db.run(
      'UPDATE cues SET created_at = ?, starts_at = ? WHERE id = ?',
      at(addDays(today, -12), '08:00'),
      at(addDays(today, -12), '08:00'),
      base.cueId,
    );
    db.run(
      "UPDATE cue_targets SET state = 'playing', detail = 'Playing', updated_at = ? WHERE cue_id = ? AND screen_id != ?",
      at(addDays(today, -12), '08:05'),
      base.cueId,
      s3,
    );
    db.run(
      "UPDATE cue_targets SET state = 'playing', detail = 'Playing', updated_at = ? WHERE cue_id = ? AND screen_id = ?",
      at(addDays(today, -12), '08:07'),
      base.cueId,
      s3,
    );
    const bf = publish(
      ctx,
      owner,
      org,
      {
        title: 'Breakfast daypart',
        items: [{ type: 'design', designId: dBreakfast, durationMs: 15000 }],
        mode: 'schedule',
        recurrence: { days: [0, 1, 2, 3, 4, 5, 6], start: '07:00', end: '11:00' },
        target: { screenIds: [s1, s3] },
        targetSummary: 'Menu boards · 2 screens',
      },
      { skipApproval: true, noWarm: true },
    );
    const ln = publish(
      ctx,
      owner,
      org,
      {
        title: 'Lunch daypart',
        items: [{ type: 'design', designId: dLunch, durationMs: 15000 }],
        mode: 'schedule',
        recurrence: { days: [1, 2, 3, 4, 5, 6], start: '12:00', end: '15:30' },
        target: { screenIds: [s1, s3] },
        targetSummary: 'Menu boards · 2 screens',
      },
      { skipApproval: true, noWarm: true },
    );
    for (const c of [bf, ln]) {
      db.run(
        'UPDATE cues SET created_at = ?, starts_at = ? WHERE id = ?',
        at(addDays(today, -6), '18:00'),
        at(addDays(today, -6), '18:00'),
        c.cueId,
      );
      db.run(
        "UPDATE cue_targets SET state = 'saved', detail = 'Saved on player, ready to play', updated_at = ? WHERE cue_id = ?",
        at(addDays(today, -6), '18:03'),
        c.cueId,
      );
    }
    for (const sid of [s1, s2])
      db.run("UPDATE players SET active_version = 'seed' WHERE screen_id = ?", sid);

    // Playback history for proof-of-play (the last 3 days, every 15 minutes in opening hours).
    for (let d = 3; d >= 1; d--) {
      const day = addDays(today, -d);
      for (let m = 8 * 60; m < 22 * 60; m += 15) {
        const hm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        for (const sid of [s1, s2, s3]) {
          if (sid === s3 && d === 1 && m > 13 * 60) continue; // went offline
          const creative =
            sid !== s2 && m >= 7 * 60 && m < 11 * 60
              ? 'Breakfast menu'
              : sid !== s2 && m >= 12 * 60 && m < 15.5 * 60
                ? 'Lunch menu'
                : 'Café menu · all-day';
          db.run(
            'INSERT OR IGNORE INTO playback_events (org_id, screen_id, cue_id, creative, started_at, duration_ms, event_key) VALUES (?,?,?,?,?,?,?)',
            org,
            sid,
            base.cueId,
            creative,
            at(day, hm),
            15000,
            `${sid}:seed:${day}:${hm}`,
          );
        }
      }
    }

    // Data feed for the café's POS (prices and stock), bound to the all-day menu.
    const feed = db.insert('data_feeds', {
      org_id: org,
      name: 'Scran POS · Connaught Place',
      source: 'scran_pos',
      token: crypto.randomBytes(12).toString('hex'),
      last_refreshed_at: at(today, '08:15'),
    });
    for (const [sku, name, p] of [
      ['CAP', 'Cappuccino', 16000],
      ['ICL', 'Iced Latte', 18000],
      ['CBR', 'Cold Brew', 22000],
      ['CHA', 'Masala Chai', 9000],
    ])
      db.insert('feed_items', {
        feed_id: feed,
        sku,
        name,
        price_paise: p,
        in_stock: 1,
        updated_at: at(today, '08:15'),
      });
    const menuDoc = JSON.parse(db.value('SELECT doc FROM designs WHERE id = ?', dMenu));
    menuDoc.zones[1].feedId = feed;
    db.run('UPDATE designs SET doc = ? WHERE id = ?', JSON.stringify(menuDoc), dMenu);
    db.insert('menu_sets', {
      org_id: org,
      name: 'CP three-panel menu',
      panels: [
        { screenId: s1, designId: dBreakfast },
        { screenId: s2, designId: dMenu },
        { screenId: s3, designId: dLunch },
      ],
    });

    // ---- Client 2: school ----
    const org2 = db.insert('orgs', {
      name: 'Sunrise Public School',
      legal_name: 'Sunrise Education Trust',
      industry: 'School',
      preferred_language: 'hi',
      timezone: TZ,
      state: 'Uttar Pradesh',
    });
    const b2 = db.insert('branches', {
      org_id: org2,
      name: 'Main campus',
      city: 'Noida',
      timezone: TZ,
    });
    user(db, {
      email: 'principal@sunrise.edu.in',
      name: 'Dr. Neelam Verma',
      role: 'client_admin',
      orgId: org2,
    });
    const cSchool = db.insert('billing_contacts', {
      org_id: org2,
      name: 'Office Accounts',
      email: 'accounts@sunrise.edu.in',
      language: 'hi',
    });
    const sub2 = db.insert('subscriptions', {
      org_id: org2,
      plan_id: 3,
      name: 'Notice Boards · Main campus',
      billing_period: 'monthly',
      pricing_basis: 'per_screen',
      unit_price_paise: 99900,
      screen_quantity: 1,
      taxes: gst,
      start_date: addDays(today, -20),
      next_period_start: addDays(today, -20),
    });
    db.run('INSERT INTO subscription_contacts VALUES (?, ?)', sub2, cSchool);
    const inv2 = createInvoice(db, db.get('SELECT * FROM subscriptions WHERE id = ?', sub2), {
      issueDate: addDays(today, -28),
    });
    db.run('UPDATE invoices SET created_at = ? WHERE id = ?', at(addDays(today, -28)), inv2);
    applyPayment(db, {
      invoiceId: inv2,
      amountPaise: db.value('SELECT total_paise FROM invoices WHERE id = ?', inv2),
      method: 'upi',
      reference: 'UPI 9988 1100',
      user: staffFinance,
    });
    db.run(
      "UPDATE reminders SET status = 'sent', processed_at = scheduled_at WHERE invoice_id = ? AND kind = 'receipt'",
      inv2,
    );
    db.insert('screens', {
      org_id: org2,
      branch_id: b2,
      name: 'Reception Notice Board',
      code: 'SPS301',
      orientation: 'landscape',
      width: 1920,
      height: 1080,
      timezone: TZ,
    });
    const mSchool = addMedia('School building', ART.school(), { org: org2 });
    void mSchool;
  });

  // Draw files, finish processing, then pre-render published content.
  return (async () => {
    fs.mkdirSync(path.join(dataDir, 'media'), { recursive: true });
    for (const m of media)
      await drawArt(m.art, path.join(dataDir, 'media', m.file), { png: m.png });
    for (const m of media) {
      db.run(
        'UPDATE media SET bytes = ? WHERE id = ?',
        fs.statSync(path.join(dataDir, 'media', m.file)).size,
        m.id,
      );
      await processMedia(ctx, m.id);
    }
    await Promise.all(
      db.all("SELECT id FROM cues WHERE status = 'active'").map((c) => warmCue(ctx, c.id)),
    );
    setSetting(db, 'seeded_at', new Date().toISOString());
  })();
}
