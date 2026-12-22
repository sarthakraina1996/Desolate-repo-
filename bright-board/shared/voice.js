// Plain functions behind voice typing: the personal word list, spoken pieces cut at pauses, and
// the WAV they are sent as. No browser or server objects here, so all of it is tested directly.

export const LANGS = [
  ['en-IN', 'English (India)'], ['hi-IN', 'हिन्दी'], ['hinglish', 'Hinglish'],
  ['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['bn-IN', 'বাংলা'], ['gu-IN', 'ગુજરાતી'], ['kn-IN', 'ಕನ್ನಡ'],
  ['ml-IN', 'മലയാളം'], ['mr-IN', 'मराठी'], ['pa-IN', 'ਪੰਜਾਬੀ'], ['ta-IN', 'தமிழ்'], ['te-IN', 'తెలుగు'], ['ur-IN', 'اردو'],
];
// Hinglish is heard as Hindi and shown in Latin letters.
export const spoken = (lang) => (lang === 'hinglish' ? 'hi-IN' : lang);

// ---------- personal words ----------
// Each entry is a person's own rule: "when you hear X, write Y". Only these change what was heard.
export function cleanWords(list) {
  return (Array.isArray(list) ? list : []).map((w) => ({ heard: String(w?.heard ?? '').trim().slice(0, 60), write: String(w?.write ?? '').trim().slice(0, 60) })).filter((w) => w.write).slice(0, 300);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function applyWords(text, words) {
  const list = cleanWords(words).filter((w) => w.heard).sort((a, b) => b.heard.length - a.heard.length);
  if (!list.length) return text;
  const to = new Map(list.map((w) => [w.heard.toLowerCase(), w.write]));
  // One pass, so a replacement is never itself replaced.
  const re = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${list.map((w) => esc(w.heard)).join('|')})(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
  return text.replace(re, (m) => to.get(m.toLowerCase()) ?? m);
}
export const hintWords = (words) => cleanWords(words).map((w) => w.write).join(', ').slice(0, 600);

// ---------- sound ----------
// Averages neighbouring samples, which also removes most of what 16 kHz cannot carry.
export function downsample(input, from, to = 16000) {
  if (from <= to) return input;
  const k = from / to, out = new Float32Array(Math.floor(input.length / k));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * k), b = Math.max(a + 1, Math.floor((i + 1) * k));
    let s = 0;
    for (let j = a; j < b; j++) s += input[j];
    out[i] = s / (b - a);
  }
  return out;
}
export function encodeWav(samples, rate = 16000) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Uint8Array(v.buffer);
}
// Cuts a stream of 16 kHz samples into spoken pieces at pauses. Silence is never sent on.
// The level that counts as speech follows the room's own noise.
export function createSegmenter(onPiece, { rate = 16000, pauseMs = 600, minMs = 250, maxMs = 12000, leadMs = 250 } = {}) {
  const frame = Math.round(rate * 0.03), ms = (n) => (n / rate) * 1000;
  let rest = new Float32Array(0), lead = [], piece = [], quiet = 0, voiced = 0, noise = 0.004, talking = false;
  const join = (list) => { const o = new Float32Array(list.reduce((n, f) => n + f.length, 0)); let i = 0; for (const f of list) { o.set(f, i); i += f.length; } return o; };
  const cut = () => { if (ms(voiced) >= minMs) onPiece(join(piece)); piece = []; quiet = 0; voiced = 0; talking = false; };
  return {
    push(samples) {
      const all = new Float32Array(rest.length + samples.length); all.set(rest); all.set(samples, rest.length);
      let i = 0;
      for (; i + frame <= all.length; i += frame) {
        const f = all.slice(i, i + frame);
        let e = 0; for (const x of f) e += x * x;
        const level = Math.sqrt(e / frame), loud = level > Math.max(0.01, noise * 3);
        if (!loud) noise = noise * 0.95 + level * 0.05;
        if (!talking && !loud) { lead.push(f); while (ms(lead.length * frame) > leadMs) lead.shift(); continue; }
        if (!talking) { talking = true; piece = lead; lead = []; }
        piece.push(f);
        if (loud) { quiet = 0; voiced += frame; } else quiet += frame;
        if (ms(quiet) >= pauseMs || ms(piece.length * frame) >= maxMs) cut();
      }
      rest = all.slice(i);
    },
    flush() { if (talking) cut(); },
  };
}

// The transcript as plain text, for saving. Times are from the start of the session.
export function transcriptText({ title, lines, startedAt }) {
  const t0 = Date.parse(startedAt) || Date.parse(lines[0]?.at) || 0, two = (n) => String(n).padStart(2, '0');
  const at = (iso) => { const s = Math.max(0, Math.round((Date.parse(iso) - t0) / 1000)); return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
  return `${title}\nLive captions, made by speech recognition. Check names, numbers and formulas.\n\n${lines.map((l) => `[${at(l.at)}] ${l.name}: ${l.text}`).join('\n')}\n`;
}
