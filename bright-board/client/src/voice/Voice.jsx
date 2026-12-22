// Voice controls: the mic button that types what you say, its settings, dictation onto the
// board, and reading aloud. What was heard is always shown for review before it is used.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog, useToast } from '../ui/common.jsx';
import { LANGS } from '../../../shared/voice.js';
import { toLatin, hasDevanagari } from '../../../shared/translit.js';
import { canListen, voiceOptions, downloadLanguage, localVoice, speak } from './engine.js';
import { useVoice, useVoicePrefs } from './useVoice.js';

export const shown = (text, lang, latin) => ((lang === 'hinglish' || latin) && hasDevanagari(text) ? toLatin(text) : text);

export function LangSelect({ value, onChange, label = 'Language you speak', className = 'select' }) {
  return <select className={className} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} data-testid="voice-lang">{LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
}

export function VoiceSetup({ voice }) {
  const { prefs, save } = voice;
  const [o, setO] = useState(voice.need);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [word, setWord] = useState({ heard: '', write: '' });
  useEffect(() => { let on = true; voiceOptions(prefs.lang).then((r) => on && setO((x) => ({ ...r, settings: x.settings }))); return () => { on = false; }; }, [prefs.lang]);
  const settings = o.settings;
  const usable = o.list;
  const [pick, setPick] = useState(prefs.engine);
  const chosen = usable.find((x) => x.id === pick) || usable[0];
  const [agree, setAgree] = useState(prefs.cloudOk);
  const go = async () => {
    setError('');
    try {
      if (chosen.download) { setBusy(true); await downloadLanguage(prefs.lang); }
      save({ engine: chosen.id, cloudOk: chosen.cloud ? agree : prefs.cloudOk });
      voice.closeSetup();
      if (!settings) voice.begin(chosen.id);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Dialog title={settings ? 'Voice settings' : 'Set up voice typing'} onClose={voice.closeSetup} footer={<>
      <button className="btn" onClick={voice.closeSetup}>{usable.length ? 'Cancel' : 'Close'}</button>
      {usable.length > 0 && <button className="btn primary" disabled={busy || (chosen.cloud && !agree)} onClick={go} data-testid="voice-go">{busy ? 'Downloading…' : settings ? 'Save' : chosen.download ? 'Download and start' : 'Start'}</button>}
    </>}>
      <div className="stack" style={{ gap: '1.25rem' }}>
        <div className="field"><span className="label">Language you speak</span><LangSelect value={prefs.lang} onChange={(lang) => save({ lang })} />
          {prefs.lang === 'hinglish' && <span className="hint">Heard as Hindi and written in Latin letters. The original line is kept.</span>}</div>
        {o.off ? <div className="notice warn" role="note"><Icon name="warning" size={20} /><span>Your organisation has turned voice typing off. You can still type.</span></div>
          : !usable.length ? <div className="notice warn" role="note" data-testid="voice-none"><Icon name="warning" size={20} /><span>This browser cannot turn speech into text on the device for this language, and no organisation speech server is set up.{o.blockedCloud ? ' It could send your voice to the browser maker’s online service, but your organisation has not allowed that.' : ''} You can still type.</span></div>
          : (
            <fieldset className="voice-where"><legend className="label">Where your speech is read</legend>
              {usable.map((x) => (
                <label key={x.id} className={`option${chosen.id === x.id ? ' on' : ''}`}>
                  <input type="radio" name="voice-engine" checked={chosen.id === x.id} onChange={() => setPick(x.id)} />
                  <span><b>{x.label}</b><span className="small muted">{x.id === 'device' ? (x.download ? 'The browser downloads this language once. Your voice stays here.' : 'Your voice stays here.') : x.id === 'server' ? 'Short pieces of your voice are read there and not stored.' : 'Your voice is sent over the internet to the company that makes this browser.'}</span></span>
                </label>
              ))}
            </fieldset>
          )}
        {chosen?.cloud && <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="voice-agree" /><span>I agree to send my voice to that service on this device</span></label>}
        <div className="field">
          <span className="label">Your words</span>
          <span className="hint">Names and terms that are often misheard. Only these rules change what was heard.</span>
          <form className="word-form" onSubmit={(e) => { e.preventDefault(); if (word.write.trim()) { save({ words: [...prefs.words, word] }); setWord({ heard: '', write: '' }); } }}>
            <input className="input" aria-label="When it hears" placeholder="Hears: snail" value={word.heard} maxLength={60} onChange={(e) => setWord({ ...word, heard: e.target.value })} />
            <input className="input" aria-label="Write" placeholder="Writes: Snell" value={word.write} maxLength={60} onChange={(e) => setWord({ ...word, write: e.target.value })} />
            <button className="btn icon-only" aria-label="Add word" disabled={!word.write.trim()}><Icon name="plus" /></button>
          </form>
          {prefs.words.length > 0 && <div className="word-list">{prefs.words.map((w, i) => <span key={i} className="chip">{w.heard ? `${w.heard} → ${w.write}` : w.write}<button className="linkbtn" aria-label={`Remove ${w.write}`} onClick={() => save({ words: prefs.words.filter((_, j) => j !== i) })}>×</button></span>)}</div>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}

// A mic button that types into a text field: onChange receives the field's whole new text.
export function DictateButton({ value, onChange, className = 'btn icon-only', label = 'Speak instead of typing', testid = 'dictate' }) {
  const toast = useToast();
  const base = useRef(''); // text before the piece being spoken
  const cur = useRef(value); cur.current = value;
  const [p] = useVoicePrefs();
  const live = useRef(null);
  const voice = useVoice({
    onText: ({ id, text, final }) => {
      if (live.current !== id) { live.current = id; base.current = cur.current; }
      const t = shown(text, p.lang, p.latin);
      const next = t ? `${base.current}${base.current && !/\s$/.test(base.current) ? ' ' : ''}${t}` : base.current;
      cur.current = next; onChange(next);
      if (final) live.current = null;
    },
    onError: (e) => toast(e.message),
  });
  if (!canListen()) return null;
  return (
    <>
      <button type="button" className={`${className} dictate${voice.on ? ' on' : ''}`} aria-pressed={voice.on} disabled={voice.starting} aria-label={voice.on ? 'Stop listening' : label} title={voice.on ? 'Listening. Press to stop.' : label}
        onClick={() => (voice.on ? voice.stop() : voice.start())} data-testid={testid}><Icon name="mic" size={20} /></button>
      {voice.need && <VoiceSetup voice={voice} />}
    </>
  );
}

// Dictate a passage, check it, then place it on the board as text.
export function DictateDialog({ onAdd, onClose }) {
  const [text, setText] = useState('');
  const [p] = useVoicePrefs();
  return (
    <Dialog title="Dictate to the board" onClose={onClose} footer={<>
      {hasDevanagari(text) && <button className="btn" onClick={() => setText(toLatin(text))}>Latin letters</button>}
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={!text.trim()} onClick={() => onAdd(text.trim())} data-testid="dictate-add">Add to board</button>
    </>}>
      <p className="muted" style={{ marginBottom: '1rem' }}>Press the mic and speak. Check the words, numbers and names, then add them.</p>
      <div className="dictate-box">
        <textarea className="input" rows={7} lang={p.lang === 'hinglish' ? 'en-IN' : p.lang} spellCheck value={text} aria-label="What was heard" onChange={(e) => setText(e.target.value)} data-testid="dictate-text" />
        <DictateButton value={text} onChange={setText} className="btn primary icon-only mic-big" testid="dictate-mic" />
      </div>
    </Dialog>
  );
}

export function ReadAloud({ text, lang }) {
  const [stop, setStop] = useState(null);
  const [has, setHas] = useState(() => !!localVoice(lang));
  useEffect(() => {
    const f = () => setHas(!!localVoice(lang));
    f(); window.speechSynthesis?.addEventListener?.('voiceschanged', f);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', f);
  }, [lang]);
  useEffect(() => () => stop?.(), [stop]);
  if (!has) return null;
  return <button className="btn sm" aria-pressed={!!stop} onClick={() => (stop ? stop() : setStop(() => speak(text, lang, () => setStop(null))))}><Icon name={stop ? 'stop' : 'sound'} size={16} />{stop ? 'Stop reading' : 'Read aloud'}</button>;
}
