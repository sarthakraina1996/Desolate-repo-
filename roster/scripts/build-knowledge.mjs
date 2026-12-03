// Builds src/knowledge/articles.json from the guide notes in knowledge/*.md.
// Run with `npm run knowledge` after editing a note (or after exporting the Google Docs back here).
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'knowledge');
const out = join(root, 'src', 'knowledge', 'articles.json');

const AUDIENCES = new Set(['brand', 'creator', 'both']);
const list = (v, sep) =>
  (v ?? '')
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean);

function parse(file) {
  const text = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing the --- header block`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  for (const key of ['id', 'title', 'audience', 'topic']) {
    if (!meta[key]) throw new Error(`${file}: missing "${key}"`);
  }
  if (!AUDIENCES.has(meta.audience)) throw new Error(`${file}: audience must be brand, creator or both`);
  const actions = list(meta.actions, ';').map((a) => {
    const [label, href] = a.split('->').map((x) => x.trim());
    if (!label || !href?.startsWith('/')) throw new Error(`${file}: bad action "${a}"`);
    return { label, href };
  });
  const body = m[2].trim();
  if (!body) throw new Error(`${file}: empty body`);
  return {
    id: meta.id,
    title: meta.title,
    audience: meta.audience,
    topic: meta.topic,
    keywords: list(meta.keywords, ','),
    questions: list(meta.questions, '|'),
    actions,
    body,
  };
}

const articles = readdirSync(dir)
  .filter((f) => f.endsWith('.md') && !/^[A-Z-]+\.md$/.test(f))
  .sort()
  .map(parse);
const ids = new Set();
for (const a of articles) {
  if (ids.has(a.id)) throw new Error(`Duplicate id ${a.id}`);
  ids.add(a.id);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), articles }, null, 1) + '\n');
console.log(`Wrote ${articles.length} guide notes to ${out}`);
