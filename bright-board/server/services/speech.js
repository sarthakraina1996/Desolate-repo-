// Speech to text on the organisation's own server. The browser can often do this by itself on the
// device; where it cannot, short pieces of a speaker's voice go to a Whisper-compatible server
// (POST /v1/audio/transcriptions, as whisper.cpp's server, faster-whisper and others offer).
// Audio is passed on and dropped: it is never stored or logged.
import { locate, LOCALITY_LABEL } from '../astra/provider.js';
import { AppError } from './accounts.js';
import { LANG } from './captions.js';

export const ORG_VOICE_DEFAULTS = { voice: true, browserCloudSpeech: false };
export const MAX_AUDIO = 2_000_000; // about 60 seconds of 16 kHz mono

export function createSpeech(cfg, { storage, fetchImpl = fetch }) {
  const policy = (tenantId) => ({ ...ORG_VOICE_DEFAULTS, ...Object.fromEntries(Object.entries(storage.settings(tenantId)).filter(([k]) => k in ORG_VOICE_DEFAULTS)) });
  const base = cfg?.url?.replace(/\/+$/, '').replace(/\/v1$/, '');
  const where = async () => { const l = await locate(base); return { locality: l, allowed: l !== 'cloud' || cfg.allowCloud }; };

  async function status(u) {
    const p = policy(u.tenant_id);
    const out = { voice: p.voice, browserCloud: p.voice && p.browserCloudSpeech, server: null };
    if (!p.voice || !base) return out;
    try { const w = await where(); if (w.allowed) out.server = { locality: w.locality, label: LOCALITY_LABEL[w.locality] }; } catch { /* its name does not resolve now */ }
    return out;
  }
  async function transcribe(u, bytes, { lang, words }) {
    if (!policy(u.tenant_id).voice) throw new AppError(403, 'policy', 'Your organisation has turned off voice typing.');
    if (!base) throw new AppError(503, 'no_speech_server', 'No speech server is set up.');
    if (!Buffer.isBuffer(bytes) || bytes.length < 44 || bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WAVE') throw new AppError(400, 'bad_audio', 'That is not a WAV recording.');
    const w = await where().catch(() => ({ allowed: true, down: true }));
    if (!w.allowed) throw new AppError(403, 'blocked', 'The speech server is on a public cloud, which this server does not allow.');
    const f = new FormData();
    f.append('file', new Blob([bytes], { type: 'audio/wav' }), 'speech.wav');
    f.append('model', cfg.model || 'whisper-1');
    f.append('response_format', 'json');
    if (LANG.test(lang || '')) f.append('language', lang.slice(0, 2));
    if (words) f.append('prompt', String(words).slice(0, 600));
    let r;
    try { r = await fetchImpl(`${base}/v1/audio/transcriptions`, { method: 'POST', body: f, headers: cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}, redirect: 'error', signal: AbortSignal.timeout(cfg.timeoutMs) }); }
    catch { throw new AppError(503, 'speech_down', 'The speech server is not answering.'); }
    if (!r.ok) throw new AppError(503, 'speech_down', 'The speech server could not read that.');
    const d = await r.json().catch(() => ({}));
    return { text: String(d.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 2000) };
  }
  return { status, transcribe, policy };
}
