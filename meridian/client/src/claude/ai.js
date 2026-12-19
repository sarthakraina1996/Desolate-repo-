// Browser stand-in for server/services/ai.js: AI features ask Claude through the artifact's
// `sample` capability, using the viewer's own claude.ai account (no API key).
let sample = null;

export function setSample(s) {
  sample = s;
}
export const getSample = () => sample;

export const MODEL = 'Claude (your claude.ai account)';
export const FALLBACK = {};
export const aiEnabled = () => Boolean(sample);
export const isBadRequest = () => false;
export const setClient = () => {};
export function getClient() {
  throw new Error('The browser build asks Claude through the artifact, not the API.');
}

export function aiErrorMessage(e) {
  if (e?.code === 'rate_limited') return 'Claude is busy or you have reached your usage limit. Try again in a minute.';
  if (e?.code === 'not_granted') return 'Claude was not allowed for this page. Allow it when asked, then try again.';
  return e?.message || 'Unexpected AI error.';
}

export const textOf = (text) => text;

// One-shot writing task (report narratives, document drafts).
export async function writeWithClaude({ system, prompt }) {
  if (!sample) throw new Error('AI is off on this page.');
  const out = await sample(`${system}\n\n---\n\n${prompt}`, { cache: false });
  if (out.truncated) throw new Error('The AI response was cut off. Try again.');
  return String(out.text || '').trim();
}
