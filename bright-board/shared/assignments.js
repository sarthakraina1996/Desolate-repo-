// Work given to a class: what an assignment is, how it is marked and what each person's state is
// called. The browser and the server use the same checks. A mark is a draft, seen by its teacher
// alone, until the teacher returns it.
export const LIMIT = { title: 120, instructions: 4000, notes: 2000, answer: 20_000, feedback: 4000, groups: 20, people: 500, parts: 8, label: 80, marks: 1000, tries: 20, assignments: 500 };
export const RECEIVES = ['student', 'participant', 'editor']; // roles work can be given to

const text = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max);
const line = (v, max) => text(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max);
const half = (v) => Math.round(Number(v) * 2) / 2; // half marks are the smallest
const ID = /^[A-Za-z0-9_-]{4,80}$/;
export const isWorkId = (id) => ID.test(String(id || ''));

// Everything a teacher writes about a piece of work, with only what it may hold.
export function cleanAssignment(a = {}) {
  const seen = new Set(), kept = new Set();
  const parts = (Array.isArray(a.parts) ? a.parts : []).slice(0, LIMIT.parts).filter((p) => p && isWorkId(p.id) && !kept.has(p.id) && line(p.label, LIMIT.label) && kept.add(p.id))
    .map((p) => ({ id: p.id, label: line(p.label, LIMIT.label), marks: Math.min(LIMIT.marks, Math.max(0.5, half(p.marks) || 1)) }));
  const out = a.outOf === null || a.outOf === undefined || a.outOf === '' ? null : half(a.outOf);
  return {
    title: line(a.title, LIMIT.title), instructions: text(a.instructions, LIMIT.instructions).trim(), notes: text(a.notes, LIMIT.notes).trim(),
    groups: (Array.isArray(a.groups) ? a.groups : []).map((g) => line(g, 60)).filter((g) => g && !seen.has(g.toLowerCase()) && seen.add(g.toLowerCase())).slice(0, LIMIT.groups),
    // null is everyone in the classes, whoever joins them later included; a list is exactly these people.
    people: Array.isArray(a.people) ? [...new Set(a.people.filter(isWorkId))].slice(0, LIMIT.people) : null,
    dueAt: a.dueAt && !Number.isNaN(Date.parse(a.dueAt)) ? new Date(a.dueAt).toISOString() : null,
    parts, outOf: parts.length ? parts.reduce((n, p) => n + p.marks, 0) : out > 0 ? Math.min(LIMIT.marks, out) : null,
  };
}

// A mark for one piece of work, or a sentence saying what is wrong with it.
export function cleanMark(a, m = {}) {
  const parts = {};
  let score = null;
  const read = (v, max, what) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return `${what} needs a number.`;
    return n > max ? `${what} can be ${num(max)} at most.` : half(n);
  };
  if (a.parts?.length) {
    for (const p of a.parts) { const n = read(m.parts?.[p.id], p.marks, `“${p.label}”`); if (typeof n === 'string') return { error: n }; if (n !== null) { parts[p.id] = n; score = (score || 0) + n; } }
  } else if (a.outOf) {
    score = read(m.score, a.outOf, 'The score');
    if (typeof score === 'string') return { error: score };
  }
  return { mark: { score, parts, feedback: text(m.feedback, LIMIT.feedback).trim(), again: m.again === true } };
}
// Is there enough to hand back? A score where one is asked for (every part of it), or some words.
export const markReady = (a, mark) => (mark.again ? !!mark.feedback : a.parts?.length ? a.parts.every((p) => mark.parts[p.id] !== undefined) : a.outOf ? mark.score !== null : !!mark.feedback);

export const num = (n) => String(Math.round(n * 2) / 2);
export const scoreText = (score, outOf) => (score === null || score === undefined ? '—' : outOf ? `${num(score)} / ${num(outOf)}` : num(score));

// tries: how many times this person has handed in. returned: the try the last returned mark is for
// (0: marked without anything handed in here, such as work on paper).
export function stateOf({ tries = 0, returned = null, again = false }) {
  if (returned !== null && returned >= tries) return again ? 'again' : 'marked';
  return tries ? 'review' : 'pending';
}
export const mayHandIn = (w) => w.status === 'open' && ['pending', 'review', 'again'].includes(w.state) && w.tries < LIMIT.tries;
export const isLate = (dueAt, at) => !!dueAt && Date.parse(at) > Date.parse(dueAt);

// The board someone does a piece of work on, made for them by the server: its name says what it is for,
// so it is still known on their next device.
export const boardFor = (random) => `wk_${random}`;
export const isWorkBoard = (id) => /^wk_/.test(String(id || ''));

const DAY = 864e5;
const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function dueText(iso, now = new Date()) {
  if (!iso) return 'No due date';
  const d = new Date(iso), n = Math.round((day(d) - day(now)) / DAY), past = d < now;
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const when = n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? d.toLocaleDateString(undefined, { weekday: 'long' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
  return `${past ? 'Was due' : 'Due'} ${when}, ${time}`;
}

// The marks of one assignment for a spreadsheet. Only what has been returned: a draft is not a mark.
// A cell a spreadsheet would run as a formula is kept as words.
export function marksCsv(a, people) {
  const cell = (v) => { const s = String(v ?? ''), t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  const name = { pending: 'Not handed in', review: 'To mark', marked: 'Marked', again: 'To try again' };
  const rows = [['Name', 'Class', 'Status', 'Handed in', 'Late', ...a.parts.map((p) => `${p.label} (${num(p.marks)})`), a.outOf ? `Score (${num(a.outOf)})` : 'Score', 'Feedback']];
  for (const p of people) rows.push([p.name, p.group || '', name[p.state], p.handedInAt || '', p.handedInAt ? (p.late ? 'Yes' : 'No') : '', ...a.parts.map((x) => p.result?.parts?.[x.id] ?? ''), p.result?.score ?? '', p.result?.feedback || '']);
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
