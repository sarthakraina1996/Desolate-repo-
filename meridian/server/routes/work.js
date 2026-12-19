// Records (tasks, initiatives, OKRs, risks, ...), reports and downloads, documents,
// the playbook library, the AI assistant, and administration (users, data).
import { Router } from 'express';
import { get, all, run, tx, company, logActivity } from '../db.js';
import { requireUser, requireRole, canWrite, hashPassword, passwordProblem } from '../auth.js';
import { PERIOD_TYPES, today } from '../lib/dates.js';
import { PdfDoc, COLORS } from '../lib/pdf.js';
import { ENTITIES, listRecords, getRecord, createRecord, updateRecord, deleteRecord, createObjective } from '../services/records.js';
import { objectivesWithProgress } from '../services/business.js';
import { buildReport, reportPdf, reportCsv, availablePeriods, savedNarrative, saveNarrative, archiveList, archiveLatest } from '../services/reports.js';
import { searchKnowledge } from '../services/knowledge.js';
import { PLAYBOOKS, CATEGORIES, getPlaybook } from '../knowledge/playbooks.js';
import { aiEnabled, writeWithClaude, aiErrorMessage, MODEL } from '../services/ai.js';
import { runAgent, listConversations, conversationFor, conversationView, startConversation, storeOfflineExchange } from '../assistant/agent.js';
import { offlineAnswer } from '../assistant/offline.js';
import { seedDemo, clearBusinessData } from '../seed.js';
import { wrap } from './core.js';

const r = Router();

// ---------- Objectives with key results ----------

r.get('/objectives', requireUser, (req, res) => res.json(objectivesWithProgress()));
r.post('/objectives', requireRole('executive'), (req, res) => {
  const o = createObjective(req.body || {});
  logActivity(req.user.id, 'Created objective', o.title);
  res.json(o);
});

// ---------- Generic records ----------

const typeOk = (req, res, next) => (ENTITIES[req.params.type] ? next() : res.status(404).json({ error: 'Unknown record type.' }));

r.get('/records/:type', requireUser, typeOk, (req, res) => res.json(listRecords(req.params.type, { status: req.query.status, q: req.query.q, limit: req.query.limit })));
r.get('/records/:type/:id', requireUser, typeOk, (req, res) => {
  const rec = getRecord(req.params.type, req.params.id);
  return rec ? res.json(rec) : res.status(404).json({ error: 'Not found.' });
});
r.post('/records/:type', requireRole('executive'), typeOk, (req, res) => {
  const rec = createRecord(req.params.type, req.body || {});
  logActivity(req.user.id, `Created ${ENTITIES[req.params.type].label}`, rec.title || rec.name || rec.text);
  res.json(rec);
});
r.put('/records/:type/:id', requireRole('executive'), typeOk, (req, res) => {
  const rec = updateRecord(req.params.type, req.params.id, req.body || {});
  res.json(rec);
});
r.delete('/records/:type/:id', requireRole('executive'), typeOk, (req, res) => {
  const ok = deleteRecord(req.params.type, req.params.id);
  if (ok) logActivity(req.user.id, `Deleted ${ENTITIES[req.params.type].label}`, `#${req.params.id}`);
  res.json({ ok });
});

// ---------- Reports ----------

const reportType = (req, res, next) => (PERIOD_TYPES.includes(req.params.type) ? next() : res.status(404).json({ error: 'Unknown report type.' }));
const fileName = (rep, ext) => `${rep.company.replace(/[^A-Za-z0-9]+/g, '-')}-${rep.type}-report-${rep.key}.${ext}`.replace(/-+/g, '-');

r.get('/reports/periods', requireUser, (req, res) => {
  const type = PERIOD_TYPES.includes(req.query.type) ? req.query.type : 'monthly';
  res.json(availablePeriods(type, type === 'daily' ? 60 : type === 'weekly' ? 26 : 24));
});
r.get('/reports/archive', requireUser, (req, res) => res.json(archiveList()));
r.get('/reports/:type/:key', requireUser, reportType, (req, res) => {
  const rep = buildReport(req.params.type, req.params.key);
  const saved = savedNarrative(req.params.type, rep.key);
  res.json({ ...rep, savedNarrative: saved?.narrative_source === 'ai' ? saved : null });
});
r.get('/reports/:type/:key/pdf', requireUser, reportType, (req, res) => {
  const rep = buildReport(req.params.type, req.params.key);
  const saved = savedNarrative(req.params.type, rep.key);
  const pdf = reportPdf(rep, saved?.narrative_source === 'ai' ? saved.narrative : null);
  logActivity(req.user.id, 'Downloaded report', `${rep.type} ${rep.key}`);
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `${req.query.inline ? 'inline' : 'attachment'}; filename="${fileName(rep, 'pdf')}"`);
  res.send(pdf);
});
r.get('/reports/:type/:key/csv', requireUser, reportType, (req, res) => {
  const rep = buildReport(req.params.type, req.params.key);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${fileName(rep, 'csv')}"`);
  res.send(`\uFEFF${reportCsv(rep)}`);
});
// Executive summary written by Claude from the report data; saved with the period.
r.post('/reports/:type/:key/narrative', requireRole('executive'), reportType, wrap(async (req, res) => {
  if (!aiEnabled()) return res.status(400).json({ error: 'Set an Anthropic API key to write summaries with AI.' });
  const rep = buildReport(req.params.type, req.params.key);
  if (!rep.hasData) return res.status(400).json({ error: 'No data for this period.' });
  const c = company();
  const facts = JSON.stringify({ period: rep.period.label, complete: rep.complete, highlights: rep.highlights, kpis: rep.kpis.map((k) => ({ metric: k.label, value: k.value, change_pct: k.change, yoy_pct: k.yoy })), pnl: rep.pnl, vs_budget: rep.vsBudget, okrs: rep.okrs, initiatives: rep.initiatives, risks: rep.risks, pipeline: { open: rep.pipeline.openValue, weighted: rep.pipeline.weighted, winRate: rep.pipeline.winRate }, alerts: rep.alerts.map((a) => a.text), forecast: rep.forecast });
  try {
    const text = await writeWithClaude({
      system: `You are the chief of staff at ${c.name} (${c.industry || 'company'}; currency ${c.currency}). Write the executive summary of a ${rep.typeLabel.toLowerCase()} business report for the CEO and board. Plain text only: no Markdown, no headings, no bullet symbols. 4 short paragraphs, under 280 words: (1) overall performance vs previous period, last year and plan; (2) cash, burn and runway; (3) customers, pipeline and strategy progress; (4) the 3 most important actions for next period. Use only the facts given; write money in ${c.currency === 'INR' ? 'lakh (L) and crore (Cr) with ₹' : `${c.currency} using K/M`}. Be direct and specific.`,
      prompt: `Report data (JSON):\n${facts}`,
      effort: 'medium',
    });
    saveNarrative(rep.type, rep.key, `${rep.title}: ${rep.period.label}`, text, 'ai');
    res.json({ narrative: text, narrative_source: 'ai' });
  } catch (e) {
    res.status(502).json({ error: aiErrorMessage(e) });
  }
}));

// ---------- Documents ----------

// Renders a Markdown document as a simple PDF.
function documentPdf(doc) {
  const c = company();
  const pdf = new PdfDoc({ title: doc.title, subtitle: c?.name || '', footer: `${c?.name || ''} · ${doc.kind || 'Document'} · ${today()}` });
  pdf.cover({ kicker: (c?.name || '').toUpperCase(), title: doc.title.length > 48 ? `${doc.title.slice(0, 46)}…` : doc.title, subtitle: doc.kind || 'Document', meta: today() });
  const lines = doc.body.replace(/\r/g, '').split('\n');
  let table = [];
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l)).map((l) => l.replace(/^\s*\||\|\s*$/g, '').split('|').map((x) => x.trim().replace(/\*\*/g, '')));
    if (rows.length) pdf.table(rows[0].map((h) => ({ label: h })), rows.slice(1));
    table = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*\|/.test(line)) {
      table.push(line);
      continue;
    }
    flushTable();
    const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`(.+?)`/g, '$1').replace(/\[(.+?)\]\((.+?)\)/g, '$1 ($2)');
    if (/^#{1,2}\s/.test(line)) pdf.heading(plain(line.replace(/^#+\s/, '')));
    else if (/^#{3,}\s/.test(line)) pdf.paragraph(plain(line.replace(/^#+\s/, '')), { bold: true, size: 10.5, gap: 2 });
    else if (/^\s*[-*]\s/.test(line)) pdf.bullets([plain(line.replace(/^\s*[-*]\s/, ''))]);
    else if (/^\s*\d+\.\s/.test(line)) pdf.paragraph(plain(line.trim()), { indent: 6, gap: 2 });
    else if (line.trim()) pdf.paragraph(plain(line));
  }
  flushTable();
  return pdf.toBytes();
}

r.get('/documents/:id/:format', requireUser, (req, res) => {
  const doc = getRecord('documents', req.params.id);
  if (!doc) return res.status(404).json({ error: 'Not found.' });
  const base = doc.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'document';
  if (req.params.format === 'pdf') {
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `attachment; filename="${base}.pdf"`);
    return res.send(documentPdf(doc));
  }
  if (req.params.format === 'md') {
    res.set('Content-Type', 'text/markdown; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${base}.md"`);
    return res.send(`# ${doc.title}\n\n${doc.body}\n`);
  }
  if (req.params.format === 'doc') {
    // Word opens HTML saved with a .doc extension.
    res.set('Content-Type', 'application/msword');
    res.set('Content-Disposition', `attachment; filename="${base}.doc"`);
    return res.send(`<html><head><meta charset="utf-8"><title>${esc(doc.title)}</title></head><body style="font-family:Calibri,Arial,sans-serif"><h1>${esc(doc.title)}</h1>${markdownToHtml(doc.body)}</body></html>`);
  }
  res.status(404).json({ error: 'Unknown format.' });
});

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function markdownToHtml(md) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  const out = [];
  let list = null;
  let table = [];
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
    if (table.length) {
      const rows = table.filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l)).map((l) => l.replace(/^\s*\||\|\s*$/g, '').split('|').map((x) => x.trim()));
      out.push(`<table border="1" cellpadding="4" style="border-collapse:collapse">${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join('')}</tr>`).join('')}</table>`);
      table = [];
    }
  };
  for (const line of md.split('\n')) {
    if (/^\s*\|/.test(line)) {
      if (list) { out.push(`</${list}>`); list = null; }
      table.push(line);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    const ul = line.match(/^\s*[-*]\s+(.*)/);
    const ol = line.match(/^\s*\d+\.\s+(.*)/);
    if (ul || ol) {
      if (table.length) close();
      const want = ul ? 'ul' : 'ol';
      if (list !== want) {
        if (list) out.push(`</${list}>`);
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${inline((ul || ol)[1])}</li>`);
      continue;
    }
    close();
    if (h) out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join('\n');
}

// Claude drafts a document from a brief (board memo, investor update, plan...).
r.post('/documents/draft', requireRole('executive'), wrap(async (req, res) => {
  if (!aiEnabled()) return res.status(400).json({ error: 'Set an Anthropic API key to draft documents with AI, or ask the assistant.' });
  const { kind = 'Document', brief = '' } = req.body || {};
  if (!String(brief).trim()) return res.status(400).json({ error: 'Describe what the document should cover.' });
  const c = company();
  const rep = buildReport('monthly');
  const context = rep.hasData ? `Latest monthly report (${rep.period.label}):\n${rep.highlights.join('\n')}\n\nNarrative:\n${rep.narrative}` : 'No financial data yet.';
  const kb = searchKnowledge(`${kind} ${brief}`, 3).map((k) => `- ${k.title}: ${k.summary}`).join('\n');
  try {
    const body = await writeWithClaude({
      system: `You write for the CEO of ${c.name} (${c.industry || ''}). Mission: ${c.mission || ''}. Priorities: ${c.priorities || ''}. Currency ${c.currency}. Write in clear, confident business English, in Markdown (headings, bullets, tables where useful). Use only facts provided; mark anything to be confirmed as [TBC]. Return only the document body, without a title line.`,
      prompt: `Write a ${kind}.\n\nBrief: ${brief}\n\nCompany context:\n${context}\n\nRelevant frameworks:\n${kb}`,
      effort: 'medium',
      maxTokens: 12000,
    });
    const doc = createRecord('documents', { title: req.body.title || `${kind}: ${String(brief).slice(0, 60)}`, kind, body, source: 'assistant' });
    logActivity(req.user.id, 'Drafted document with AI', doc.title);
    res.json(doc);
  } catch (e) {
    res.status(502).json({ error: aiErrorMessage(e) });
  }
}));

// ---------- Playbooks ----------

r.get('/playbooks', requireUser, (req, res) => {
  if (req.query.q) return res.json({ results: searchKnowledge(req.query.q, 10) });
  res.json({ categories: CATEGORIES, playbooks: PLAYBOOKS.map(({ id, title, category, summary, when }) => ({ id, title, category, summary, when })) });
});
r.get('/playbooks/:id', requireUser, (req, res) => {
  const p = getPlaybook(req.params.id);
  return p ? res.json(p) : res.status(404).json({ error: 'Not found.' });
});

// ---------- Assistant ----------

r.get('/assistant/status', requireUser, (req, res) => res.json({ ai: aiEnabled(), model: aiEnabled() ? MODEL : null, webSearch: process.env.MERIDIAN_WEB_SEARCH !== 'off', canWrite: canWrite(req.user) }));
r.get('/assistant/conversations', requireUser, (req, res) => res.json(listConversations(req.user.id)));
r.get('/assistant/conversations/:id', requireUser, (req, res) => {
  const conv = conversationFor(req.user.id, req.params.id);
  if (!conv) return res.status(404).json({ error: 'Not found.' });
  res.json({ ...conv, messages: conversationView(conv.id) });
});
r.delete('/assistant/conversations/:id', requireUser, (req, res) => {
  run('DELETE FROM conversations WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

// Streams one assistant turn as server-sent events.
const busy = new Set();
r.post('/assistant/chat', requireUser, wrap(async (req, res) => {
  const text = String(req.body?.message || '').trim().slice(0, 8000);
  if (!text) return res.status(400).json({ error: 'Type a message.' });
  let convId = req.body?.conversationId ? conversationFor(req.user.id, req.body.conversationId)?.id : null;
  if (req.body?.conversationId && !convId) return res.status(404).json({ error: 'Conversation not found.' });
  if (!convId) convId = startConversation(req.user.id, text);
  if (busy.has(convId)) return res.status(409).json({ error: 'Still answering the previous message.' });

  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders?.();
  const send = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  send({ type: 'conversation', id: convId });
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  busy.add(convId);
  try {
    if (!aiEnabled()) {
      const out = offlineAnswer(text, req.user);
      storeOfflineExchange(convId, text, out.text, out.actions);
      for (const a of out.actions) send({ type: 'action', action: a });
      send({ type: 'done', text: out.text, actions: out.actions, offline: true });
    } else {
      await runAgent({ user: req.user, convId, text, emit: send, signal: controller.signal });
    }
  } catch (e) {
    if (!controller.signal.aborted) send({ type: 'error', message: e.message || 'Something went wrong.' });
  } finally {
    busy.delete(convId);
    res.end();
  }
}));

// ---------- Administration ----------

r.get('/users', requireRole('owner'), (req, res) => res.json(all('SELECT id, name, email, title, role, created_at, last_login FROM users ORDER BY id')));
r.post('/users', requireRole('owner'), (req, res) => {
  const { name, email, title, role = 'executive', password } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: 'Name and email are required.' });
  if (!['owner', 'executive', 'viewer'].includes(role)) return res.status(400).json({ error: 'Role must be owner, executive or viewer.' });
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });
  if (get('SELECT 1 FROM users WHERE email = ?', email)) return res.status(400).json({ error: 'That email already has a login.' });
  const id = run('INSERT INTO users (name, email, title, role, password_hash, must_change) VALUES (?, ?, ?, ?, ?, 1)', name, String(email).trim().toLowerCase(), title || null, role, hashPassword(password)).lastInsertRowid;
  logActivity(req.user.id, 'Added user', email);
  res.json(get('SELECT id, name, email, title, role FROM users WHERE id = ?', id));
});
r.put('/users/:id', requireRole('owner'), (req, res) => {
  const id = Number(req.params.id);
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) return res.status(404).json({ error: 'Not found.' });
  const { name, title, role, password } = req.body || {};
  const email = req.body?.email ? String(req.body.email).trim().toLowerCase() : null;
  if (email && get('SELECT 1 FROM users WHERE email = ? AND id != ?', email, id)) return res.status(400).json({ error: 'That email already has a login.' });
  if (role && !['owner', 'executive', 'viewer'].includes(role)) return res.status(400).json({ error: 'Invalid role.' });
  if (role && role !== 'owner' && u.role === 'owner' && get("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'").n === 1) return res.status(400).json({ error: 'Keep at least one owner.' });
  if (password) {
    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ error: problem });
    run('UPDATE users SET password_hash = ?, must_change = 1 WHERE id = ?', hashPassword(password), id);
    run('DELETE FROM sessions WHERE user_id = ?', id);
  }
  run('UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), title = COALESCE(?, title), role = COALESCE(?, role) WHERE id = ?', name ?? null, email, title ?? null, role ?? null, id);
  res.json(get('SELECT id, name, email, title, role FROM users WHERE id = ?', id));
});
r.delete('/users/:id', requireRole('owner'), (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot remove yourself.' });
  run('DELETE FROM users WHERE id = ?', id);
  res.json({ ok: true });
});

r.get('/activity', requireRole('owner'), (req, res) => res.json(all('SELECT a.*, u.name FROM activity a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 200')));

// Removes every demo record (and the demo logins except the caller's own account).
r.post('/admin/clear-data', requireRole('owner'), (req, res) => {
  const wasDemo = Boolean(company()?.demo);
  clearBusinessData();
  if (wasDemo) run("DELETE FROM users WHERE email LIKE '%@meridian.demo' AND id != ?", req.user.id);
  logActivity(req.user.id, 'Cleared business data');
  res.json({ ok: true });
});
r.post('/admin/load-demo', requireRole('owner'), (req, res) => {
  if (get('SELECT COUNT(*) AS n FROM daily').n) return res.status(400).json({ error: 'Clear the current data first.' });
  seedDemo();
  archiveLatest();
  res.json({ ok: true });
});

export default r;
