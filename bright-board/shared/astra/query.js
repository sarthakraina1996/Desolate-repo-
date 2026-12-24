// What may be looked up on the web, and which links may be shown.
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu;
const URL = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const PHONE = /\+?\d[\d ()-]{8,}\d/g; // removed only when it holds 10 or more digits
const LONG_NUMBER = /\b\d{8,}\b/g;
const MONEY = /(?:[₹$€£]|\b(?:rs\.?|inr|usd|eur)\s?)\s?\d[\d,.]*(?:\s?(?:lakh|lakhs|crore|crores|k|m|bn|million|billion))?|\b\d[\d,.]*\s?(?:lakh|lakhs|crore|crores|rupees)\b/giu;

// Returns the public query and what was taken out. `names` are people in the organisation
// (display names and member IDs); they are removed as whole words, and so are member IDs.
export function sanitiseQuery(text, { names = [], max = 200 } = {}) {
  let q = String(text || '').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ');
  const removed = new Set();
  const drop = (re, kind) => { q = q.replace(re, () => { removed.add(kind); return ' '; }); };
  drop(EMAIL, 'email address');
  drop(URL, 'link');
  drop(MONEY, 'money amount');
  q = q.replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 10 ? (removed.add('phone number'), ' ') : m));
  drop(LONG_NUMBER, 'long number');
  const sorted = [...new Set(names.map((n) => String(n || '').trim()).filter((n) => n.length >= 2))].sort((a, b) => b.length - a.length);
  for (const n of sorted) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    drop(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu'), 'name');
  }
  q = q.replace(/\s+/g, ' ').replace(/^[\s,.;:!?-]+|[\s,;:-]+$/g, '').trim();
  if (q.length > max) { q = q.slice(0, max).replace(/\s+\S*$/, ''); removed.add('length'); }
  return { query: q, removed: [...removed] };
}

export const googleSearchUrl = (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}&safe=active`;

function privateHost(host) {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  const v4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
  const v6 = h.includes(':');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') && !v4 && !v6) return true;
  if (v4) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (v6) return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith('::ffff:');
  return false;
}

// A link Astra may show: https, a public host name, no credentials in it.
export function publicHttpsUrl(raw) {
  let u;
  try { u = new globalThis.URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || privateHost(u.hostname)) return null;
  return u;
}
