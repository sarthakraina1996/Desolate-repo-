// Turning speech into text. Three ways, in the order they are preferred:
//   device   the browser's own recogniser, only when it says it can work without a server
//   server   the organisation's speech server (audio is passed on and dropped, never stored)
//   browser  the browser maker's online service; only if the organisation allows it and the
//            person agrees, because their voice leaves the device and the organisation
// If none is available the caller says so and offers typing instead.
import { deviceId } from '../lib/device.js';
import { get } from '../lib/api.js';
import { applyWords, createSegmenter, downsample, encodeWav, hintWords, spoken } from '../../../shared/voice.js';

// The Claude edition swaps this module and answers differently: there a click must start at once.
export const direct = () => null;
export const canListen = () => true;

const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const ask = async (fn, o) => { try { return await SR()[fn](o); } catch { return 'unavailable'; } };

export async function voiceOptions(lang) {
  const status = await get('/api/voice/status').catch(() => null);
  if (status && !status.voice) return { off: true, list: [] };
  const list = [];
  if (SR()?.available) {
    const a = await ask('available', { langs: [spoken(lang)], processLocally: true });
    if (a === 'available') list.push({ id: 'device', label: 'On this device', private: true });
    else if (a === 'downloadable' || a === 'downloading') list.push({ id: 'device', label: 'On this device', private: true, download: true });
  }
  if (status?.server && navigator.mediaDevices?.getUserMedia) list.push({ id: 'server', label: status.server.label });
  if (SR() && status?.browserCloud) list.push({ id: 'browser', label: 'The browser’s online service', cloud: true });
  return { off: false, list, blockedCloud: !!SR() && !status?.browserCloud };
}
export async function downloadLanguage(lang) {
  const r = await ask('install', { langs: [spoken(lang)], processLocally: true });
  if (r !== true) throw new Error('The browser could not download this language.');
}

const REASON = { 'not-allowed': 'The browser blocks the microphone for this site.', 'service-not-allowed': 'The browser blocks speech recognition here.', 'audio-capture': 'No microphone was found.', network: 'The browser’s speech service cannot be reached.', 'language-not-supported': 'This language is not available for voice typing here.' };

// Starts listening. onText({id, text, final}); returns {stop}. Stopping delivers what was heard.
export async function listen({ engine, lang, words, onText, onError, onStop }) {
  return engine === 'server' ? listenServer({ lang, words, onText, onError, onStop }) : listenBrowser({ local: engine === 'device', lang, words, onText, onError, onStop });
}

let run = 0;
function listenBrowser({ local, lang, words, onText, onError, onStop }) {
  const rec = new (SR())();
  const mine = ++run;
  let stopped = false, turn = 0, tries = 0;
  rec.lang = spoken(lang); rec.continuous = true; rec.interimResults = true;
  if (local) rec.processLocally = true;
  if ('phrases' in rec && window.SpeechRecognitionPhrase) { try { rec.phrases = (words || []).slice(0, 100).map((w) => new window.SpeechRecognitionPhrase(w.write, 3)); } catch { /* hints are optional */ } }
  rec.onresult = (e) => {
    tries = 0;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i], text = applyWords(r[0].transcript.trim(), words);
      if (text) onText({ id: `${mine}-${turn}-${i}`, text, final: r.isFinal });
    }
  };
  rec.onerror = (e) => { if (e.error === 'no-speech' || e.error === 'aborted') return; stopped = true; onError?.(new Error(REASON[e.error] || 'Voice typing stopped.')); };
  // Browsers end a session after a while; it carries on until the person stops it.
  rec.onend = () => {
    if (stopped || ++tries > 20) return onStop?.();
    turn += 1;
    setTimeout(() => { if (stopped) return onStop?.(); try { rec.start(); } catch { stopped = true; onStop?.(); } return undefined; }, 150);
    return undefined;
  };
  rec.start();
  return { stop() { stopped = true; try { rec.stop(); } catch { /* already stopped */ } } };
}

async function listenServer({ lang, words, onText, onError, onStop }) {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { throw new Error(e.name === 'NotFoundError' ? REASON['audio-capture'] : REASON['not-allowed']); }
  const ctx = new AudioContext();
  const mine = ++run;
  let n = 0, chain = Promise.resolve(), stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true; seg.flush();
    for (const t of stream.getTracks()) t.stop();
    ctx.close().catch(() => {});
    chain.finally(() => onStop?.());
  };
  const seg = createSegmenter((piece) => {
    const id = `${mine}-${n++}`;
    onText({ id, text: '…', final: false });
    // One at a time, so lines arrive in the order they were spoken.
    chain = chain.then(async () => {
      const r = await fetch(`/api/voice/transcribe?lang=${encodeURIComponent(spoken(lang))}`, { method: 'POST', credentials: 'same-origin', body: encodeWav(piece),
        headers: { 'content-type': 'audio/wav', 'x-bright-board': '1', 'x-bb-device': deviceId(), 'x-words': encodeURIComponent(hintWords(words).slice(0, 200)) } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || 'The speech server is not answering.');
      onText({ id, text: applyWords(d.text || '', words), final: true });
    }).catch((e) => { onText({ id, text: '', final: true }); if (!stopped) { onError?.(e); stop(); } });
  });
  try {
    await ctx.audioWorklet.addModule('/pcm-worklet.js');
    const node = new AudioWorkletNode(ctx, 'pcm');
    node.port.onmessage = (e) => { if (!stopped) seg.push(downsample(e.data, ctx.sampleRate)); };
    ctx.createMediaStreamSource(stream).connect(node);
  } catch { stop(); throw new Error('This browser cannot read the microphone here.'); }
  return { stop };
}

// ---------- reading aloud ----------
// Only voices that work on the device are used, so the text is not sent anywhere.
export function localVoice(lang) {
  const all = window.speechSynthesis?.getVoices?.().filter((v) => v.localService) || [];
  const l = spoken(lang).toLowerCase();
  return all.find((v) => v.lang.toLowerCase().replace('_', '-') === l) || all.find((v) => v.lang.slice(0, 2).toLowerCase() === l.slice(0, 2)) || null;
}
export function speak(text, lang, onEnd) {
  const voice = localVoice(lang);
  if (!voice) return null;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.onend = u.onerror = () => onEnd?.();
  speechSynthesis.speak(u);
  return () => { speechSynthesis.cancel(); onEnd?.(); };
}
