// What Astra can write without a language model: short drafts made only of sentences that are already in the
// scope, and of Bright Board's own word list. It picks, orders and leaves gaps; it never makes a sentence up.
// Every line keeps the number of the passage it came from, and what is proposed for the board passes the same
// checks as a model's (ask.js). Returns null when there is nothing good enough to offer.
import { tokens, rank } from './retrieval.js';
import { GLOSSARY, meaningOf, wordsIn, fold } from '../brain/glossary.js';
import { numberIn, subjectIn } from '../brain/plan.js';

const FROM_LIST = 'Bright Board’s own word list';
export function sentencesOf(passages, ids) {
  const out = [], seen = new Set();
  passages.forEach((p, i) => {
    for (const s of p.text.split(/\n+|(?<=[.!?।])\s+(?=[\p{Lu}\p{Lo}\d"“(])/u)) {
      const text = s.replace(/\s+/g, ' ').replace(/^[-•*–\s]+/, '').trim(), key = fold(text);
      if (!key || seen.has(key)) continue;
      seen.add(key); out.push({ text, id: ids[i], label: p.label, at: out.length });
    }
  });
  return out;
}
const isSentence = (s) => s.text.length >= 25 && s.text.split(' ').length >= 5;
const cut = (s, n) => (s.length <= n ? s : null);

function weigh(list) {
  const f = new Map(), of = list.map((s) => [...new Set(tokens(s.text))]);
  for (const t of of.flat()) f.set(t, (f.get(t) || 0) + 1);
  return list.map((s, i) => ({ ...s, w: of[i].reduce((n, t) => n + (f.get(t) > 1 ? f.get(t) : 0.3), 0) / Math.sqrt(of[i].length || 1) + (s.at === 0 ? 1.5 : 0) + (wordsIn(s.text, 3).length ? 0.5 : 0) }));
}
function summarise(list) {
  const own = list.filter(isSentence), use = own.length ? own : list.filter((s) => s.text.length > 2);
  if (use.length < 3) return null;
  const n = Math.min(5, Math.max(3, Math.round(use.length / 4)));
  const best = weigh(use).sort((a, b) => b.w - a.w).slice(0, n).sort((a, b) => a.at - b.at);
  return { answer: best.map((s) => `• ${s.text} [${s.id}]`).join('\n'), citations: [...new Set(best.map((s) => s.id))], text: best.map((s) => `• ${s.text}`).join('\n'),
    note: `The ${best.length} sentences that share the most words with the rest, just as they are written.` };
}

// ---------- questions with a gap ----------
const spot = (s, n) => { let h = 7; for (const c of s) h = (Math.imul(h, 31) + c.codePointAt(0)) >>> 0; return h % n; };
const uniq = (a) => a.filter((x, i) => a.findIndex((y) => fold(y) === fold(x)) === i);
function asked(question, right, wrong) {
  const options = uniq(wrong).filter((w) => fold(w) !== fold(right)).slice(0, 3), at = spot(question, options.length + 1);
  options.splice(at, 0, right);
  // At the start of a sentence every option gets a capital, so that the right one does not give itself away.
  return { question, options: question.startsWith('_____') ? options.map((o) => o[0].toUpperCase() + o.slice(1)) : options, answer: at };
}
const LETTER = '[\\p{L}\\p{M}\\p{N}]';
const gap = (text, word) => text.replace(new RegExp(`(?<!${LETTER})${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${LETTER})`, 'iu'), '_____');
function near(n) {
  const v = Number(n), dec = (n.split('.')[1] || '').length, round = (x) => x.toFixed(dec);
  const steps = v >= 20 && Number.isInteger(v) ? [v + 10, v - 10, v * 2] : [v + 1, v * 2, v > 1 ? v - 1 : v + 3];
  return uniq(steps.map((x) => round(x === v ? v + 5 : x)).filter((x) => x !== n && Number(x) > 0));
}
function gaps(list, n) {
  const use = list.filter((s) => isSentence(s) && s.text.length <= 260 && !/\?$/.test(s.text)), all = use.map((s) => s.text).join('\n'), count = new Map();
  for (const m of all.matchAll(/[\p{L}\p{M}]{4,}/gu)) { const k = m[0].toLowerCase(); if (tokens(k).length) count.set(k, (count.get(k) || 0) + 1); }
  const terms = wordsIn(all, 40).map((g) => ({ g, word: g.names.map((x) => new RegExp(`(?<!${LETTER})${x}(?!${LETTER})`, 'iu').exec(all)?.[0]).find(Boolean) })).filter((t) => t.word);
  const names = uniq([...all.matchAll(/(?<=\p{Ll}[,;]? )\p{Lu}[\p{Ll}\p{M}]{2,}(?: \p{Lu}[\p{Ll}\p{M}]+)*/gu)].map((m) => m[0])), often = [...count].filter(([w]) => w.length > 5 && all.includes(w)).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([w]) => w);
  const done = new Set(), out = [];
  const add = (s, word, wrong) => { if (wrong.length < 2 || done.has(fold(word))) return false; const q = gap(s.text, word); if (!q.includes('_____')) return false; done.add(fold(word)); out.push({ ...asked(q, word, wrong), id: s.id, at: s.at }); return true; };
  const has = (s, w) => ` ${fold(s.text)} `.includes(` ${fold(w)} `);
  for (const s of weigh(use).sort((a, b) => b.w - a.w)) {
    if (out.length >= n) break;
    const t = terms.find((x) => has(s, x.word) && !done.has(fold(x.word)));
    if (t) {
      const hindi = /\p{Script=Devanagari}/u.test(t.word), lower = t.word === t.word.toLowerCase(), form = (g) => { const w = hindi ? g.hindi : g.word; return lower && !/^[A-Z]{2}|^pH|^Newton|^Ohm|^Pyth/.test(w) ? w.toLowerCase() : w; };
      const others = [...terms.filter((x) => x !== t && x.g.subject === t.g.subject).map((x) => (hindi || !lower ? x.word : form(x.g))), ...GLOSSARY.filter((g) => g.subject === t.g.subject && g !== t.g).sort((a, b) => spot(s.text + a.word, 997) - spot(s.text + b.word, 997)).map(form)].filter((w) => !has(s, w));
      if (add(s, t.word, others)) continue;
    }
    const name = names.find((x) => has(s, x) && !done.has(fold(x)));
    if (name && add(s, name, names.filter((x) => x !== name && !has(s, x)))) continue;
    const num = /(?<![\d.,/^])\d+(?:\.\d+)?(?![\d,/^]|\.\d)/.exec(s.text)?.[0];
    if (num && Number(num) > 0 && add(s, num, near(num))) continue;
    const w = often.find((x) => has(s, x) && !done.has(x));
    if (w) add(s, s.text.match(new RegExp(w, 'iu'))?.[0] || w, often.filter((x) => x !== w && !has(s, x)));
  }
  return out.sort((a, b) => a.at - b.at);
}
// Questions on a topic from the word list alone, for an empty page.
export function wordQuiz(prompt, n = 5) {
  const t = fold(prompt), entry = meaningOf(prompt) || wordsIn(prompt, 1)[0] || null, subject = entry ? entry.subject : subjectIn(t);
  if (!subject) return null;
  let pool = GLOSSARY.filter((g) => g.subject === subject);
  if (entry) {
    const names = new Set(tokens(`${entry.word} ${entry.meaning}`));
    pool = pool.map((g) => ({ g, s: g === entry ? 99 : (entry.sim && g.sim === entry.sim ? 3 : 0) + (wordsIn(g.meaning, 9).includes(entry) ? 3 : 0) + (wordsIn(entry.meaning, 9).includes(g) ? 3 : 0) + tokens(g.meaning).filter((x) => names.has(x)).length })).filter((x) => x.s > 1).sort((a, b) => b.s - a.s).map((x) => x.g);
  } else pool = pool.sort((a, b) => spot(prompt + a.word, 9973) - spot(prompt + b.word, 9973));
  const use = pool.slice(0, n);
  if (use.length < 2) return null;
  const rest = GLOSSARY.filter((g) => g.subject === subject);
  const questions = use.map((g) => {
    const own = new Set(tokens(g.word)), clue = g.meaning.split(/\s+/).map((w) => (tokens(w).some((x) => own.has(x)) ? '_____' : w)).join(' ');
    const wrong = rest.filter((x) => x !== g && !(g.sim && x.sim === g.sim)).sort((a, b) => spot(g.word + a.word, 9973) - spot(g.word + b.word, 9973)).map((x) => x.word);
    return asked(`Which word means this? ${clue}`, g.word, wrong);
  });
  return { title: `Quiz: ${entry ? entry.word : subject}`, questions, subject, short: use.length < n };
}

function diagram(list, prompt) {
  const short = list.map((s) => ({ ...s, text: s.text.replace(/^\(?\d+[.)]\s*|^step \d+[:.]?\s*/i, '').replace(/[.।]$/, '') })), lines = short.filter((s) => cut(s.text, 60)).slice(0, 9);
  if (lines.length < 3) return null;
  const mind = /mind|concept|idea|map/i.test(prompt || ''), steps = !mind && (/flow|step|process/i.test(prompt || '') || list.filter((s) => /^\(?\d+[.)]|^step \d|^(first|then|next|after|finally|last)\b/i.test(s.text)).length >= 2);
  const title = lines[0].text;
  if (steps && lines.length > 3 && !/^\(?\d|^step/i.test(list.find((s) => s.at === lines[0].at).text)) lines.shift(); // the first line is the heading, not a step
  const nodes = lines.map((s, i) => ({ id: `n${i + 1}`, label: s.text }));
  return { nodes, edges: steps ? nodes.slice(1).map((x, i) => ({ from: nodes[i].id, to: x.id })) : nodes.slice(1).map((x) => ({ from: 'n1', to: x.id })), layout: steps ? 'flow' : 'mindmap', title, citations: [...new Set(lines.map((s) => s.id))], left: list.filter((s) => !cut(s.text, 60)).length };
}

function answer(list, prompt) {
  const q = [...new Set(tokens(prompt))];
  if (!q.length) return null;
  const best = rank(list, prompt).map((s) => ({ ...s, hit: q.filter((t) => tokens(s.text).includes(t)).length })).filter((s) => s.score > 0 && s.text.length > 12).sort((a, b) => b.hit - a.hit || b.score - a.score);
  // One shared word out of many is a coincidence, not an answer.
  if (!best.length || best[0].hit < Math.min(2, Math.ceil(q.length / 2))) return null;
  const use = best.filter((s) => s.hit >= best[0].hit * 0.6 && s.score >= best[0].score * 0.5).slice(0, 3).sort((a, b) => a.at - b.at);
  return { answer: use.map((s) => `${s.text} [${s.id}]`).join('\n'), citations: [...new Set(use.map((s) => s.id))], text: use.map((s) => s.text).join('\n') };
}

const MAX_CARD = 1500;
export function basicReply(command, { passages, ids, panes, prompt = '', onBoard = true }) {
  const list = sentencesOf(passages, ids), pane = panes.find((p) => p.type === 'board')?.id;
  const card = (text, citations) => (pane && onBoard && text.length <= MAX_CARD ? [{ tool: 'insert_text', pane, text, citations: citations.slice(0, 8) }] : []);
  if (command === 'summarise') { const r = summarise(list); return r && { answer: r.answer, citations: r.citations, actions: card(r.text, r.citations), notes: [r.note] }; }
  if (command === 'ask') { const r = answer(list, prompt); return r && { answer: r.answer, citations: r.citations, actions: card(r.text, r.citations), notes: ['These are the closest sentences from here, word for word. They may not be the whole answer.'] }; }
  if (command === 'explain') {
    const words = wordsIn(passages.map((p) => p.text).join('\n'), 6);
    if (!words.length) return null;
    const text = words.map((g) => `${g.word} (${g.hindi}): ${g.meaning}`).join('\n');
    return { answer: `Words to know on this page:\n${words.map((g) => `• ${g.word} (${g.hindi}): ${g.meaning}`).join('\n')}`, citations: [], actions: card(text, []), notes: [`The meanings are from ${FROM_LIST}. Check them against your textbook.`] };
  }
  if (command === 'quiz') {
    if (!pane) return null;
    const n = Math.min(8, numberIn(String(prompt).replace(/class \d+/i, '')) || 5), topic = topicIn(prompt), here = passages.map((p) => p.text).join('\n');
    if (topic && !` ${fold(here)} `.includes(` ${fold(topic)} `)) { const w = wordQuiz(topic, n); return w && fromWords(w, pane); }
    const qs = gaps(list, n);
    if (!qs.length) { const w = topic && wordQuiz(topic, n); return w ? fromWords(w, pane) : null; }
    const cites = [...new Set(qs.map((q) => q.id))];
    return { answer: `${qs.length} question${qs.length === 1 ? '' : 's'}, each a sentence from here with one word left out. ${cites.map((c) => `[${c}]`).join(' ')}`, citations: cites,
      actions: [{ tool: 'create_quiz', pane, title: 'Quiz: fill the gap', questions: qs.map(({ question, options, answer: a }) => ({ question, options: options.map((o) => o.slice(0, 120)), answer: a })) }],
      notes: ['Read each question first: now and then another option fits the gap too.', ...(qs.length < n ? [`Only ${qs.length} sentence${qs.length === 1 ? '' : 's'} here could be made into a good question.`] : [])] };
  }
  if (command === 'diagram') {
    const d = pane && diagram(list, prompt);
    return d ? { answer: `A ${d.layout === 'flow' ? 'flow of the steps' : 'mind map, with the first line in the middle'}, from the short lines here. ${d.citations.map((c) => `[${c}]`).join(' ')}`, citations: d.citations,
      actions: [{ tool: 'draw_diagram', pane, title: d.title, layout: d.layout, nodes: d.nodes, edges: d.edges }], notes: d.left > 0 ? [`${d.left} longer line${d.left === 1 ? ' was' : 's were'} left out.`] : [] } : null;
  }
  return null; // a translation or a rewriting needs a model
}
const topicIn = (prompt) => { const p = String(prompt); const whole = meaningOf(p); if (whole) return whole.names.find((n) => fold(p).includes(n)) || p; const w = wordsIn(p, 1)[0]; return w ? w.names.find((n) => ` ${fold(p)} `.includes(` ${n} `)) : subjectIn(p) || null; };
const fromWords = (w, pane) => ({ answer: `${w.questions.length} questions on ${w.title.replace('Quiz: ', '')}, from ${FROM_LIST}.`, citations: [], actions: [{ tool: 'create_quiz', pane, title: w.title, questions: w.questions.map((q) => ({ ...q, question: q.question.slice(0, 300) })) }], notes: [`The meanings are from ${FROM_LIST}. Check them against your textbook.`, ...(w.short ? [`The list has only ${w.questions.length} words that go with this.`] : [])] });
// A quiz with nothing on the page to make it from.
export function quizFromWords(prompt, panes) {
  const pane = panes.find((p) => p.type === 'board')?.id, topic = pane && topicIn(prompt), w = topic && wordQuiz(topic, Math.min(8, numberIn(String(prompt).replace(/class \d+/i, '')) || 5));
  return w ? fromWords(w, pane) : null;
}
