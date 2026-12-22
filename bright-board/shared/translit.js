// Hindi in Latin letters, the way people type it ("prakash mudta hai"): for reading captions as
// Hinglish. It changes the letters only, never the words, and the original line is always kept.
const C = { क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h', ळ: 'l' };
const NUKTA = { क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'd', ढ: 'dh', फ: 'f' };
const V = { अ: 'a', आ: 'aa', इ: 'i', ई: 'i', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' };
const M = { 'ा': 'aa', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
const D = '०१२३४५६७८९';
// Everyday words whose usual spelling does not follow the letters.
const USUAL = { मैं: 'main', में: 'mein', है: 'hai', हैं: 'hain', नहीं: 'nahin', यह: 'yeh', वह: 'woh', ये: 'ye', वे: 've', और: 'aur', कि: 'ki', की: 'ki', हूँ: 'hoon', हूं: 'hoon', पर: 'par', क्या: 'kya' };

function word(w) {
  if (USUAL[w]) return USUAL[w];
  const units = []; // {c: consonant or '', v: vowel, inherent}
  let tail = '';
  const ch = [...w.normalize('NFD')];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (C[c]) {
      let s = C[c];
      if (ch[i + 1] === '़') { s = NUKTA[c] || s; i++; }
      const n = ch[i + 1];
      if (n === '्') { units.push({ c: s, v: '' }); i++; }
      else if (M[n]) { units.push({ c: s, v: M[n] }); i++; }
      else units.push({ c: s, v: 'a', inherent: true });
    } else if (V[c]) units.push({ c: '', v: V[c] });
    else if (c === 'ं' || c === 'ँ') { if (units.length) { units[units.length - 1].n = true; units[units.length - 1].inherent = false; } } else if (c === 'ः') tail = 'h';
  }
  const last = units.length - 1;
  // The unwritten "a" is not said at the end of a word, nor between two voiced syllables.
  if (last > 0 && units[last].inherent && units[last - 1].v) units[last].v = '';
  else if (last > 1 && units[last].inherent) units[last].v = '';
  for (let i = last - 1; i > 0; i--) if (units[i].inherent && units[i + 1].v && units[i - 1].v && !(units[i + 1].c === '')) units[i].v = '';
  return units.map((u, i) => {
    let v = u.v;
    if (v === 'aa' && (i === last || last > 1 || i > 0)) v = 'a';
    const next = units[i + 1]?.c || '';
    return u.c + v + (u.n ? (/^[pbm]/.test(next) ? 'm' : 'n') : '');
  }).join('') + tail;
}

export const hasDevanagari = (s) => /[\u0900-\u097f]/.test(s);
export function toLatin(text) {
  return String(text ?? '')
    .replace(/[\u0900-\u0963\u0970-\u097f]+/g, word)
    .replace(/[०-९]/g, (d) => D.indexOf(d))
    .replace(/।/g, '.');
}
