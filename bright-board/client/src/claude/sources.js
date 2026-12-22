import { clean, URL_RE } from '../../../shared/astra/ask.js';
import { publicHttpsUrl } from '../../../shared/astra/query.js';

// Turns an answer that names its sources by address into one with [w1] markers.
export function sourcedAnswer(text, found, at = new Date().toISOString()) {
  const sources = [];
  for (const s of found || []) {
    const u = publicHttpsUrl(String(s?.url || ''));
    if (!u || sources.some((x) => x.url === u.href) || sources.length >= 12) continue;
    sources.push({ id: `w${sources.length + 1}`, url: u.href, title: clean(s.title, 200) || u.hostname, publisher: u.hostname.replace(/^www\./, ''), published: null, retrievedAt: at });
  }
  const byUrl = (raw) => { const u = publicHttpsUrl(raw.replace(/[.,;:!?]+$/, '')); return u && sources.find((s) => s.url === u.href); };
  let lost = 0;
  const mark = (raw) => { const s = byUrl(raw); if (s) return `[${s.id}]`; lost += 1; return ''; };
  const answer = clean(text, 6000).replace(/\[(w\d+)\]/g, '')
    .replace(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => `${/^https?:/.test(label) ? '' : label}${mark(url)}`)
    .replace(URL_RE, mark).replace(/\(\s*((?:\[w\d+\][,;\s]*)+)\)/g, '$1').replace(/\*\*|__/g, '').replace(/[ \t]+([.,;:])/g, '$1').replace(/\(\s*\)/g, '')
    // A source number follows the full stop, so it never starts a line of its own.
    .replace(/\s*((?:\[w\d+\]\s*)+)([.,;:!?])/g, (_, m, stop) => `${stop} ${m.trim()} `).replace(/ {2,}/g, ' ').trim();
  return { answer, sources, lost, cited: [...new Set([...answer.matchAll(/\[(w\d+)\]/g)].map((m) => m[1]))] };
}
