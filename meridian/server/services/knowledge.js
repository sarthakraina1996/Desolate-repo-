// Search across the built-in CEO playbooks and the company's own knowledge notes.
import { all, get } from '../db.js';
import { PLAYBOOKS, playbookText, rank, getPlaybook } from '../knowledge/playbooks.js';

const snippet = (text, n = 320) => (text.length > n ? `${text.slice(0, n).replace(/\s+\S*$/, '')}…` : text);

export function searchKnowledge(query, limit = 5) {
  const docs = [
    ...PLAYBOOKS.map((p) => ({ source: 'playbook', id: p.id, title: p.title, category: p.category, tags: p.tags, text: playbookText(p), summary: p.summary })),
    ...all('SELECT * FROM knowledge').map((k) => ({ source: 'company', id: k.id, title: k.title, category: 'Company knowledge', tags: k.tags, text: k.body, summary: snippet(k.body) })),
  ];
  return rank(query, docs, limit).map((d) => ({ source: d.source, id: d.id, title: d.title, category: d.category, summary: d.summary, score: Math.round(d.score * 100) / 100 }));
}

export function readKnowledge(source, id) {
  if (source === 'playbook') {
    const p = getPlaybook(id);
    return p ? { source, id, title: p.title, text: playbookText(p) } : null;
  }
  const k = get('SELECT * FROM knowledge WHERE id = ?', Number(id));
  return k ? { source: 'company', id: k.id, title: k.title, text: k.body } : null;
}
