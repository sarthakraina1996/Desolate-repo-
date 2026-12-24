// Work given to a class. The teacher who gives it sees everything handed in for it; each person sees
// the work, what they handed in themselves, and what has been returned to them. Private marking notes
// and marks in draft are never part of an answer to anyone but that teacher.
//
// What is handed in is a copy of the board as it was then. It is never written again: a teacher who
// writes on it writes on a copy of that copy, and both are kept.
import crypto from 'node:crypto';
import { AppError } from './accounts.js';
import { tx, now } from '../db.js';
import { can } from '../../shared/roles.js';
import { uid } from '../../shared/board-model.js';
import { cleanAssignment, cleanMark, markReady, stateOf, isLate, isWorkId, boardFor, LIMIT, RECEIVES } from '../../shared/assignments.js';
import { dropBlobs, dropAssignments } from '../blobs.js';

const fail = (status, code, message, extra) => { throw new AppError(status, code, message, extra); };
const json = (s) => { try { return JSON.parse(s || 'null'); } catch { return null; } };
const OP = /^[A-Za-z0-9_:.-]{8,120}$/;

export function createAssignments({ db, config, accounts, storage }) {
  const { audit } = accounts;
  const storageOff = (u) => storage.settings(u.tenant_id).orgStorage === false;
  function mayTeach(u) {
    if (!can(accounts.publicUser(u), 'session.run')) fail(403, 'not_allowed', 'Your account does not give out work.');
    storage.requireOrgStorage(u);
  }
  const people = (tenantId) => db.prepare(`SELECT id, display_name name, group_name grp, role FROM users WHERE tenant_id = ? AND status IN ('active', 'invited') AND role IN (${RECEIVES.map(() => '?').join(', ')})`).all(tenantId, ...RECEIVES);
  const inIt = (a, p) => (a.people ? a.people.includes(p.id) : !!p.grp && a.groups.some((g) => g.toLowerCase() === p.grp.toLowerCase()));
  const read = (r) => ({ ...json(r.data), id: r.id, status: r.status, sheet: !!r.sheet_sha, givenAt: r.given_at, createdAt: r.created_at, updatedAt: r.updated_at });

  // The teacher's own assignment, or not found: whose it is is nobody else's business.
  function mine(u, id) {
    mayTeach(u);
    const r = db.prepare('SELECT * FROM assignments WHERE tenant_id = ? AND id = ? AND owner_id = ?').get(u.tenant_id, String(id), u.id);
    if (!r) fail(404, 'not_found', 'There is no such assignment.');
    return { row: r, a: read(r) };
  }
  const workRow = (t, id, userId) => db.prepare('SELECT * FROM assignment_work WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').get(t, id, userId);
  // Made the first time it is needed. The board's name is random, so nobody can take it first.
  function needRow(t, id, userId) {
    db.prepare('INSERT OR IGNORE INTO assignment_work (tenant_id, assignment_id, user_id, board_id) VALUES (?, ?, ?, ?)').run(t, id, userId, boardFor(crypto.randomBytes(12).toString('hex')));
    return workRow(t, id, userId);
  }
  const triesOf = (t, id, userId) => db.prepare('SELECT * FROM assignment_submissions WHERE tenant_id = ? AND assignment_id = ? AND user_id = ? ORDER BY number').all(t, id, userId);
  const handIn = (s) => ({ number: s.number, at: s.handed_in_at, late: !!s.late, answer: s.answer, board: !!s.sha256 });
  const resultOf = (w) => (w?.result ? { ...json(w.result), number: w.result_number, at: w.returned_at, marked: !!w.result_sha } : null);
  const stateFor = (tries, w) => stateOf({ tries, returned: w?.result ? w.result_number : null, again: !!json(w?.result)?.again });

  // Everyone the work is for, and anyone who handed something in before leaving the class.
  function roster(t, a, everyone = people(t)) {
    const last = new Map(db.prepare('SELECT user_id u, MAX(number) n FROM assignment_submissions WHERE tenant_id = ? AND assignment_id = ? GROUP BY user_id').all(t, a.id).map((r) => [r.u, r.n]));
    const at = new Map(db.prepare('SELECT * FROM assignment_submissions WHERE tenant_id = ? AND assignment_id = ?').all(t, a.id).filter((s) => last.get(s.user_id) === s.number).map((s) => [s.user_id, s]));
    const work = new Map(db.prepare('SELECT * FROM assignment_work WHERE tenant_id = ? AND assignment_id = ?').all(t, a.id).map((w) => [w.user_id, w]));
    const list = everyone.filter((p) => inIt(a, p) || last.has(p.id) || work.get(p.id)?.result);
    const have = new Set(list.map((p) => p.id));
    for (const [id, w] of work) if (!have.has(id) && (last.has(id) || w.result)) { const x = accounts.userRow(id); if (x && !x.erased_at) list.push({ id, name: x.display_name, grp: x.group_name }); }
    return list.map((p) => {
      const s = at.get(p.id), w = work.get(p.id), tries = last.get(p.id) || 0;
      return { id: p.id, name: p.name, group: p.grp || null, tries, state: stateFor(tries, w), handedInAt: s?.handed_in_at || null, late: !!s?.late, drafted: !!w?.draft && w.draft_number === tries, result: resultOf(w) };
    }).sort((x, y) => x.name.localeCompare(y.name));
  }
  const count = (list) => ({ people: list.length, in: list.filter((p) => p.tries).length, review: list.filter((p) => p.state === 'review').length, marked: list.filter((p) => p.state === 'marked').length });

  // ---------- giving work ----------
  function list(u) {
    mayTeach(u);
    const everyone = people(u.tenant_id);
    return { assignments: db.prepare('SELECT * FROM assignments WHERE tenant_id = ? AND owner_id = ? ORDER BY created_at DESC').all(u.tenant_id, u.id).map((r) => { const { notes: _, ...a } = read(r); return { ...a, counts: count(roster(u.tenant_id, a, everyone)) }; }) };
  }
  function classes(u) {
    mayTeach(u);
    const by = new Map();
    for (const p of people(u.tenant_id)) {
      if (!p.grp) continue;
      const k = p.grp.toLowerCase(); if (!by.has(k)) by.set(k, { name: p.grp, people: [] });
      by.get(k).people.push({ id: p.id, name: p.name });
    }
    for (const c of by.values()) c.people.sort((x, y) => x.name.localeCompare(y.name));
    return { classes: [...by.values()].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true })) };
  }
  function valid(u, input) {
    const a = cleanAssignment(input);
    if (!a.title) fail(400, 'no_title', 'Give the work a title.');
    if (a.people) { const known = new Set(people(u.tenant_id).map((p) => p.id)); a.people = a.people.filter((id) => known.has(id)); }
    return a;
  }
  const full = (u, id) => { const { a } = mine(u, id); const list = roster(u.tenant_id, a); return { assignment: { ...a, counts: count(list) }, people: list }; };

  function create(u, input) {
    mayTeach(u);
    const a = valid(u, input);
    if (Number(db.prepare('SELECT COUNT(*) n FROM assignments WHERE tenant_id = ? AND owner_id = ?').get(u.tenant_id, u.id).n) >= LIMIT.assignments) fail(409, 'too_many', `You can keep ${LIMIT.assignments} assignments. Delete some you no longer need.`);
    const id = uid('as');
    db.prepare("INSERT INTO assignments (tenant_id, id, owner_id, data, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', ?, ?)").run(u.tenant_id, id, u.id, JSON.stringify(a), now(), now());
    return full(u, id);
  }

  function change(u, id, input = {}) {
    const { row, a: was } = mine(u, id);
    const { status, ...fields } = input;
    const a = valid(u, { ...json(row.data), ...fields });
    const marks = (x) => JSON.stringify([x.outOf, x.parts.map((p) => [p.id, p.marks])]);
    if (marks(a) !== marks(was) && db.prepare('SELECT 1 FROM assignment_work WHERE tenant_id = ? AND assignment_id = ? AND (draft IS NOT NULL OR result IS NOT NULL)').get(u.tenant_id, row.id)) {
      fail(409, 'marking_begun', 'Marking has begun, so how it is scored cannot change now. The words and the due date can.');
    }
    if (status !== undefined && !['open', 'closed'].includes(status)) fail(400, 'bad_status', 'Choose open or closed.');
    if (status === 'closed' && row.status === 'draft') fail(409, 'not_given', 'This work has not been given out yet.');
    const next = status || row.status;
    if (next === 'open' && !people(u.tenant_id).some((p) => inIt(a, p))) fail(400, 'nobody', 'Nobody would get this. Choose a class with people in it.');
    const giving = row.status === 'draft' && next === 'open';
    db.prepare('UPDATE assignments SET data = ?, status = ?, given_at = COALESCE(given_at, ?), updated_at = ? WHERE tenant_id = ? AND id = ?').run(JSON.stringify(a), next, giving ? now() : null, now(), u.tenant_id, row.id);
    if (giving) audit({ tenantId: u.tenant_id, actorId: u.id, action: 'assignment.given', targetType: 'assignment', targetId: row.id });
    return full(u, id);
  }

  function remove(u, id) {
    // Deleting works while an organisation is paused or its storage is off, like deleting a board.
    const row = db.prepare('SELECT * FROM assignments WHERE tenant_id = ? AND id = ? AND owner_id = ?').get(u.tenant_id, String(id), u.id);
    if (!row) fail(404, 'not_found', 'There is no such assignment.');
    dropBlobs(db, config.dataDir, u.tenant_id, tx(db, () => dropAssignments(db, u.tenant_id, [row.id])));
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'assignment.deleted', targetType: 'assignment', targetId: row.id });
    return { ok: true };
  }

  // The board that goes with it. It is set before the work is given, so everyone starts from the same one.
  async function putSheet(u, id, bytes) {
    const { row } = mine(u, id);
    const draft = (r) => { if (r?.status !== 'draft') fail(409, 'given', 'This work has been given out, so its board stays as it is.'); return r; };
    draft(row);
    await storage.keepFile(u, bytes, ({ sha, size }) => {
      const r = draft(mine(u, id).row);
      db.prepare('UPDATE assignments SET sheet_sha = ?, sheet_size = ?, updated_at = ? WHERE tenant_id = ? AND id = ?').run(sha, size, now(), u.tenant_id, r.id);
      return [r.sheet_sha];
    });
    return full(u, id);
  }
  function dropSheet(u, id) {
    const { row } = mine(u, id);
    if (row.status !== 'draft') fail(409, 'given', 'This work has been given out, so its board stays as it is.');
    db.prepare('UPDATE assignments SET sheet_sha = NULL, sheet_size = NULL WHERE tenant_id = ? AND id = ?').run(u.tenant_id, row.id);
    dropBlobs(db, config.dataDir, u.tenant_id, [row.sheet_sha]);
    return full(u, id);
  }
  const sheet = (u, id) => storage.fileOf(u.tenant_id, mine(u, id).row.sheet_sha);

  // ---------- marking ----------
  function theirs(u, id, userId) {
    const { row, a } = mine(u, id);
    const p = roster(u.tenant_id, a).find((x) => x.id === String(userId));
    if (!p || row.status === 'draft') fail(404, 'not_found', 'This person does not have this work.');
    return { row, a, p, w: workRow(u.tenant_id, row.id, p.id), tries: triesOf(u.tenant_id, row.id, p.id) };
  }
  function work(u, id, userId) {
    const { p, w, tries } = theirs(u, id, userId);
    return { person: p, handedIn: tries.map(handIn), draft: w?.draft && w.draft_number === p.tries ? json(w.draft) : null, draftMarked: !!w?.draft_sha && w.draft_number === p.tries, result: resultOf(w) };
  }
  function file(u, id, userId, number) {
    const { tries } = theirs(u, id, userId);
    return storage.fileOf(u.tenant_id, tries.find((s) => s.number === Number(number))?.sha256);
  }
  // The copy with the teacher's writing on it: the one in draft, or the one last returned.
  function marked(u, id, userId) {
    const { p, w } = theirs(u, id, userId);
    return storage.fileOf(u.tenant_id, (w?.draft_number === p.tries && w?.draft_sha) || w?.result_sha);
  }
  // A mark is for one try. If the person handed in again meanwhile, nothing is written over it.
  function sameTry(p, number) {
    if (Number(number) !== p.tries) fail(409, 'handed_in_again', `${p.name} has handed in again since you opened this. Look at the new work before you mark it.`);
  }
  // A draft for an older try gives way to one for the newest; its marked copy goes too.
  function draftRow(t, id, p) {
    const w = needRow(t, id, p.id);
    if (w.draft_number === p.tries) return { w, old: [] };
    db.prepare('UPDATE assignment_work SET draft = NULL, draft_sha = NULL, draft_size = NULL, draft_number = ? WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').run(p.tries, t, id, p.id);
    return { w: workRow(t, id, p.id), old: [w.draft_sha] };
  }
  async function putMarked(u, id, userId, number, bytes) {
    sameTry(theirs(u, id, userId).p, number);
    await storage.keepFile(u, bytes, ({ sha, size }) => {
      const { row, p } = theirs(u, id, userId); sameTry(p, number);
      const { w, old } = draftRow(u.tenant_id, row.id, p);
      db.prepare('UPDATE assignment_work SET draft_sha = ?, draft_size = ? WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').run(sha, size, u.tenant_id, row.id, p.id);
      return [...old, w.draft_sha];
    });
    return work(u, id, userId);
  }
  function dropMarked(u, id, userId) {
    const { row, w } = theirs(u, id, userId);
    if (w?.draft_sha) {
      db.prepare('UPDATE assignment_work SET draft_sha = NULL, draft_size = NULL WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').run(u.tenant_id, row.id, w.user_id);
      dropBlobs(db, config.dataDir, u.tenant_id, [w.draft_sha]);
    }
    return work(u, id, userId);
  }
  const readMark = (a, body) => { const { mark, error } = cleanMark(a, body); if (error) fail(400, 'bad_mark', error); return mark; };
  function saveMark(u, id, userId, body = {}) {
    const { row, a, p } = theirs(u, id, userId); sameTry(p, body.number);
    const mark = readMark(a, body);
    const old = tx(db, () => {
      const d = draftRow(u.tenant_id, row.id, p);
      db.prepare('UPDATE assignment_work SET draft = ? WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').run(JSON.stringify(mark), u.tenant_id, row.id, p.id);
      return d.old;
    });
    dropBlobs(db, config.dataDir, u.tenant_id, old);
    return work(u, id, userId);
  }
  // The teacher's yes: only now does the person see the score, the words and the marked copy.
  function giveBack(u, id, userId, body = {}) {
    const { row, a, p } = theirs(u, id, userId); sameTry(p, body.number);
    const mark = readMark(a, body);
    if (!markReady(a, mark)) fail(400, 'not_ready', mark.again ? 'Say what to do differently before asking for another try.' : a.parts.length ? 'Give a score for every part first.' : a.outOf ? 'Give a score first.' : 'Write some feedback first.');
    if (mark.again && !p.tries) fail(400, 'nothing_yet', 'Nothing has been handed in yet, so there is nothing to try again.');
    const old = tx(db, () => {
      const { w, old: gone } = draftRow(u.tenant_id, row.id, p);
      const mine = w.draft_sha || (w.result_number === p.tries ? w.result_sha : null), size = w.draft_sha ? w.draft_size : w.result_number === p.tries ? w.result_size : null;
      db.prepare(`UPDATE assignment_work SET result = ?, result_sha = ?, result_size = ?, result_number = ?, returned_at = ?, draft = NULL, draft_sha = NULL, draft_size = NULL, draft_number = NULL
        WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?`).run(JSON.stringify(mark), mine, size, p.tries, now(), u.tenant_id, row.id, p.id);
      return [...gone, w.result_sha];
    });
    dropBlobs(db, config.dataDir, u.tenant_id, old);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'assignment.returned', targetType: 'assignment', targetId: row.id });
    return work(u, id, userId);
  }

  // ---------- doing it ----------
  const meOf = (u) => ({ id: u.id, grp: u.group_name, role: u.role });
  // Work this person has: given to them now, or something they already handed in or got back.
  function given(u, id) {
    const r = db.prepare("SELECT * FROM assignments WHERE tenant_id = ? AND id = ? AND status <> 'draft'").get(u.tenant_id, String(id));
    const w = r && workRow(u.tenant_id, r.id, u.id), tries = r ? triesOf(u.tenant_id, r.id, u.id) : [];
    if (!r || !((RECEIVES.includes(u.role) && inIt(json(r.data), meOf(u))) || tries.length || w?.result)) fail(404, 'not_found', 'You do not have this work.');
    return { r, w, tries };
  }
  // What the person sees of it. Written out, so a new field stays private until someone adds it here.
  function seen({ r, w, tries }, teacher) {
    const a = read(r), last = tries[tries.length - 1];
    return {
      id: a.id, title: a.title, instructions: a.instructions, dueAt: a.dueAt, outOf: a.outOf, parts: a.parts, sheet: a.sheet, status: a.status, givenAt: a.givenAt, teacher,
      state: stateFor(last?.number || 0, w), tries: last?.number || 0, handedIn: last ? handIn(last) : null, boardId: w?.board_id || null, result: resultOf(w),
    };
  }
  const teacherOf = (id) => accounts.userRow(id)?.display_name || '';
  function listWork(u) {
    if (storageOff(u)) return { work: [] };
    const work = db.prepare('SELECT * FROM assignment_work WHERE tenant_id = ? AND user_id = ?').all(u.tenant_id, u.id);
    const of = new Map(work.map((w) => [w.assignment_id, w])), me = meOf(u), gets = RECEIVES.includes(u.role);
    const rows = db.prepare("SELECT * FROM assignments WHERE tenant_id = ? AND status <> 'draft' ORDER BY given_at DESC").all(u.tenant_id).filter((r) => of.has(r.id) || (gets && inIt(json(r.data), me)));
    return { work: rows.slice(0, 200).map((r) => ({ r, w: of.get(r.id), tries: of.has(r.id) ? triesOf(u.tenant_id, r.id, u.id) : [] })).filter((x) => (gets && inIt(json(x.r.data), me)) || x.tries.length || x.w?.result).map((x) => seen(x, teacherOf(x.r.owner_id))) };
  }
  const one = (u, id) => { const x = given(u, id); return { work: seen(x, teacherOf(x.r.owner_id)) }; };
  function start(u, id) { const { r } = given(u, id); needRow(u.tenant_id, r.id, u.id); return one(u, id); }
  const openFor = (r, w, tries) => {
    if (r.status !== 'open') fail(409, 'closed', 'Your teacher has closed this work, so nothing more can be handed in.');
    if (stateFor(tries.length, w) === 'marked') fail(409, 'marked', 'This has been marked, so it cannot be handed in again.');
    if (tries.length >= LIMIT.tries) fail(409, 'too_many', `Work can be handed in ${LIMIT.tries} times at most.`);
  };
  // In two steps, so a long upload that fails leaves what was handed in before as it was.
  async function putBoard(u, id, bytes) {
    const x = given(u, id); openFor(x.r, x.w, x.tries); storage.requireOrgStorage(u);
    const { sha } = await storage.keepFile(u, bytes, (kept) => {
      const y = given(u, id); openFor(y.r, y.w, y.tries);
      const w = needRow(u.tenant_id, y.r.id, u.id);
      db.prepare('UPDATE assignment_work SET pending_sha = ?, pending_size = ? WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').run(kept.sha, kept.size, u.tenant_id, y.r.id, u.id);
      return [w.pending_sha];
    });
    return { sent: sha };
  }
  function hand(u, id, { answer, sent, opId } = {}) {
    if (!OP.test(String(opId || ''))) fail(400, 'bad_op', 'Missing request ID.');
    const words = typeof answer === 'string' ? answer.slice(0, LIMIT.answer).trim() : '';
    tx(db, () => {
      const { r, w, tries } = given(u, id);
      if (tries.some((s) => s.op_id === opId)) return; // the answer to this one was lost on its way
      openFor(r, w, tries);
      const work = needRow(u.tenant_id, r.id, u.id);
      if (sent && sent !== work.pending_sha) fail(409, 'send_again', 'The board did not arrive. Hand it in again.');
      if (!words && !sent) fail(400, 'empty', 'There is nothing to hand in yet. Work on the board, or write an answer.');
      const at = now(), due = json(r.data).dueAt;
      db.prepare('INSERT INTO assignment_submissions (tenant_id, assignment_id, user_id, number, op_id, answer, sha256, size_bytes, late, handed_in_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(u.tenant_id, r.id, u.id, tries.length + 1, opId, words, sent ? work.pending_sha : null, sent ? work.pending_size : null, isLate(due, at) ? 1 : 0, at);
      if (sent) db.prepare('UPDATE assignment_work SET pending_sha = NULL, pending_size = NULL WHERE tenant_id = ? AND assignment_id = ? AND user_id = ?').run(u.tenant_id, r.id, u.id);
    });
    return one(u, id);
  }
  const mySheet = (u, id) => storage.fileOf(u.tenant_id, given(u, id).r.sheet_sha);
  const myFile = (u, id, number) => storage.fileOf(u.tenant_id, given(u, id).tries.find((s) => s.number === Number(number))?.sha256);
  const myMarked = (u, id) => storage.fileOf(u.tenant_id, given(u, id).w?.result_sha);

  return { list, classes, create, get: full, change, remove, putSheet, dropSheet, sheet, work, file, marked, putMarked, dropMarked, saveMark, giveBack, listWork, one, start, putBoard, hand, mySheet, myFile, myMarked };
}
