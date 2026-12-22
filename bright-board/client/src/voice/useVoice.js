// One microphone listener for the whole app, with the person's language, personal words and
// chosen way of recognising speech, all kept on this device.
import { useCallback, useEffect, useRef, useState } from 'react';
import { kvGet, kvSet } from '../lib/idb.js';
import { cleanWords } from '../../../shared/voice.js';
import { direct, listen, voiceOptions } from './engine.js';

const KEY = 'voice';
let prefs = { lang: 'en-IN', words: [], engine: null, cloudOk: false, latin: false, size: 1 };
let loaded = null;
const subs = new Set();
const load = () => (loaded ||= kvGet(KEY).then((p) => { if (p) prefs = { ...prefs, ...p, words: cleanWords(p.words) }; for (const f of subs) f(prefs); }).catch(() => {}));
export function useVoicePrefs() {
  const [p, set] = useState(prefs);
  useEffect(() => { subs.add(set); load(); set(prefs); return () => { subs.delete(set); }; }, []);
  const save = useCallback((patch) => { prefs = { ...prefs, ...patch }; for (const f of subs) f(prefs); kvSet(KEY, prefs).catch(() => {}); }, []);
  return [p, save];
}

let active = null; // the listener that has the microphone now
export function useVoice({ onText, onError }) {
  const [p, save] = useVoicePrefs();
  const [on, setOn] = useState(false);
  const [starting, setStarting] = useState(false);
  const [need, setNeed] = useState(null); // what must be decided before listening: options for the setup dialog
  const cb = useRef({}); cb.current = { onText, onError };
  const cur = useRef(null);
  const stop = useCallback(() => { cur.current?.stop(); cur.current = null; }, []);
  const begin = useCallback(async (engine) => {
    active?.();
    setStarting(true);
    try {
      let ended = false;
      const l = await listen({ engine, lang: prefs.lang, words: prefs.words, onText: (t) => cb.current.onText?.({ ...t, lang: prefs.lang }),
        onError: (e) => cb.current.onError?.(e), onStop: () => { ended = true; if (cur.current === l || !cur.current) setOn(false); } });
      cur.current = l;
      if (!ended) setOn(true);
      active = () => { l.stop(); if (cur.current === l) cur.current = null; setOn(false); };
    } catch (e) { cb.current.onError?.(e); setOn(false); } finally { setStarting(false); }
  }, []);
  const start = useCallback(async () => {
    const at = direct();
    if (at) { load(); return begin(at); }
    await load();
    setStarting(true);
    const o = await voiceOptions(prefs.lang).finally(() => setStarting(false));
    const pick = o.list.find((x) => x.id === prefs.engine && !x.download) || o.list.find((x) => !x.cloud && !x.download);
    if (pick && (!pick.cloud || prefs.cloudOk)) return begin(pick.id);
    setNeed(o);
    return undefined;
  }, [begin]);
  useEffect(() => stop, [stop]);
  return { on, starting, start, stop, begin, need, closeSetup: () => setNeed(null), openSetup: async () => { await load(); setNeed({ ...(await voiceOptions(prefs.lang)), settings: true }); }, prefs: p, save };
}
