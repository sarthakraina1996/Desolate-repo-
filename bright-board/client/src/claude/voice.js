// Voice inside claude.ai: Claude listens and hands over the words, never the sound, and reads
// answers aloud. Personal words are still applied here.
import { applyWords } from '../../../shared/voice.js';
import { now } from './host.js';

const SAY = { not_granted: 'You have not allowed this page to take dictation. You can change that in the page’s Permissions menu.', dismissed: 'Voice typing was not started.', no_gesture: 'Press the mic again to start.', rate_limited: 'The microphone is in use by another dictation. Try again shortly.', unavailable: 'Voice typing is not available in this language, or not for this account. Try another language in voice settings.', upstream_error: 'The microphone or the speech service did not answer.', time_limit: 'Listening ended after an hour.', hidden: 'Listening stopped because the page was hidden.' };

export const canListen = () => !!now('dictation');
// Claude needs the start to come straight from the click, so nothing is looked up first.
export const direct = () => (canListen() ? 'claude' : null);
export const voiceOptions = async () => ({ off: false, list: canListen() ? [{ id: 'claude', label: 'Claude' }] : [], blockedCloud: false });
export const downloadLanguage = async () => {};

let run = 0;
export async function listen({ lang, words, onText, onError, onStop }) {
  const d = now('dictation');
  if (!d) throw new Error('Voice typing is not available in this view.');
  const mine = ++run;
  let n = 0, done = false, started = false;
  const offs = [];
  const end = (reason) => { if (done) return; done = true; offs.forEach((f) => f()); onText({ id: `${mine}-${n}`, text: '', final: true }); if (reason && SAY[reason]) onError?.(new Error(SAY[reason])); onStop?.(); };
  offs.push(d.onPartial(({ text }) => { if (!done && text) onText({ id: `${mine}-${n}`, text: applyWords(text.trim(), words), final: false }); }));
  offs.push(d.onFinal(({ text }) => { if (!done && text.trim()) { onText({ id: `${mine}-${n}`, text: applyWords(text.trim(), words), final: true }); n += 1; } }));
  offs.push(d.onState(({ state, reason }) => { if (state === 'idle' && started) end(reason); }));
  try { await d.start(lang && lang !== 'hinglish' ? { language: lang.split('-')[0] } : undefined); started = true; } catch (e) { done = true; offs.forEach((f) => f()); throw new Error(e.code === 'stopped' ? 'Voice typing was stopped.' : SAY[e.code] || SAY.upstream_error); }
  return { stop: () => { d.stop().catch(() => {}); } };
}

export const localVoice = () => (now('tts') ? { claude: true } : null);
export function speak(text, lang, onEnd) {
  const t = now('tts');
  if (!t) return null;
  const lines = String(text).split(/\n+/).flatMap((l) => l.match(/[\s\S]{1,1500}(?=\s|$)|[\s\S]{1,1500}/g) || []).map((l) => ({ text: l.trim() })).filter((l) => l.text);
  t.speak(lines).then(() => onEnd?.(), () => onEnd?.());
  return () => { t.stop(); onEnd?.(); };
}
