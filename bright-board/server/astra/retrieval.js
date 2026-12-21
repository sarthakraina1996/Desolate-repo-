// Retrieval for Astra: passages are cut from the content in scope, ranked against the request
// with BM25 (a lexical ranking that needs no model), and packed into a fixed budget. Each passage
// keeps where it came from (pane, page, worksheet range), so a citation can point back to it.
// Tokens are Unicode letters and digits, so Hindi in Devanagari, Hinglish and English all work.
const STOP = new Set(`a an and are as at be but by for from has have i in is it its of on or that the this to was were what when where which who why how with you your
  me my we our do does did can could should would will shall not no yes so if then than there their them they he she his her him also into about over
  है हैं का की के को में से और यह वह था थी थे पर भी तो ही हो कि क्या एक इस उस ये वो
  hai hain ka ki ke ko mein se aur ye wo tha thi the par bhi to hi ho kya ek is us`.split(/\s+/));

export function tokens(text) {
  const out = [];
  for (const m of String(text).normalize('NFKC').toLowerCase().matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const t = m[0];
    if (t.length < 2 && !/\p{N}/u.test(t)) continue;
    if (STOP.has(t)) continue;
    out.push(t.length > 4 && /^[a-z]+$/.test(t) ? t.replace(/(ing|ed|es|s)$/, '') : t);
  }
  return out;
}

// Splits text into passages of about `size` characters at paragraph, then sentence, boundaries.
export function chunk(text, size = 700) {
  const clean = String(text).replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const parts = clean.split(/\n{2,}|(?<=[.!?।])\s+/u);
  const out = [];
  let cur = '';
  for (const p of parts) {
    if (p.length > size) {
      if (cur) { out.push(cur); cur = ''; }
      for (let i = 0; i < p.length; i += size) out.push(p.slice(i, i + size));
      continue;
    }
    if ((cur + ' ' + p).length > size && cur) { out.push(cur); cur = p; } else cur = cur ? `${cur} ${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

export function rank(passages, query, { k1 = 1.2, b = 0.75 } = {}) {
  const docs = passages.map((p) => tokens(p.text));
  const avg = docs.reduce((n, d) => n + d.length, 0) / Math.max(1, docs.length);
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const q = [...new Set(tokens(query))];
  return passages.map((p, i) => {
    const d = docs[i];
    const tf = new Map();
    for (const t of d) tf.set(t, (tf.get(t) || 0) + 1);
    let score = 0;
    for (const t of q) {
      const f = tf.get(t);
      if (!f) continue;
      const idf = Math.log(1 + (docs.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / (avg || 1)));
    }
    return { ...p, score };
  });
}

// Picks passages for one request. "Whole" commands (summarise, translate, quiz…) take the scope
// in reading order; questions take the best-ranked passages. Either way the total stays inside
// the budget, and passages with no matching words are left out of a question's sources.
export function select(passages, query, { whole = false, budget = 6000, max = 12 } = {}) {
  let list;
  if (whole) list = passages;
  else {
    list = rank(passages, query).filter((p) => p.score > 0).sort((a, b) => b.score - a.score);
  }
  const out = [];
  let used = 0;
  for (const p of list) {
    if (out.length >= max) break;
    if (used + p.text.length > budget) {
      if (whole && !out.length) out.push({ ...p, text: p.text.slice(0, budget), cut: true });
      if (whole) break;
      continue;
    }
    out.push(p);
    used += p.text.length;
  }
  return { selected: out, truncated: whole && out.length < list.length };
}
