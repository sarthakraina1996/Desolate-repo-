// Live captions for a room: the lines everyone reads, the speaker's own switch, and the full
// list where hosts correct mistakes and save the text. Captions are made on each speaker's side.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog, useToast } from '../ui/common.jsx';
import { useVoice, useVoicePrefs } from '../voice/useVoice.js';
import { VoiceSetup, shown } from '../voice/Voice.jsx';
import { saveText } from '../lib/download.js';
import { transcriptText } from '../../../shared/voice.js';

const FRESH_MS = 9000;
function useNow(on) { const [, set] = useState(0); useEffect(() => { if (!on) return undefined; const t = setInterval(() => set((n) => n + 1), 1500); return () => clearInterval(t); }, [on]); }

// The words on screen: what is being said now, or what was just said.
export function CaptionLines({ room, latin, size = 1 }) {
  useNow(room.session?.captions);
  if (!room.session?.captions) return null;
  const now = Date.now();
  const lines = [...room.captions.slice(-3), ...Object.values(room.capLive)].filter((l) => now - (l.seen || 0) < FRESH_MS && l.text).slice(-2);
  if (!lines.length) return null;
  return <div className="cap-lines" style={{ '--cap': size }} data-testid="captions" aria-live="off">{lines.map((l) => <p key={l.id} className={l.final ? '' : 'now'}><b>{l.name}</b>{shown(l.text, l.lang, latin)}</p>)}</div>;
}

export default function CaptionBar({ room, media, addText }) {
  const on = !!room.session?.captions, host = room.isHost;
  const toast = useToast();
  const [p, save] = useVoicePrefs();
  const [hide, setHide] = useState(false);
  const [list, setList] = useState(false);
  const voice = useVoice({ onText: (t) => room.send({ t: 'cap', id: t.id, text: shown(t.text, t.lang), final: t.final, lang: t.lang === 'hinglish' ? 'hi-IN' : t.lang }), onError: (e) => toast(e.message) });
  const may = host || room.you?.may?.mic;
  // Muting your mic, or losing the right to speak, also stops your captions.
  const had = useRef(false);
  useEffect(() => { if (had.current && !media?.mic && voice.on) { voice.stop(); toast('Your captions stopped with your mic.'); } had.current = !!media?.mic; }, [media?.mic]);
  useEffect(() => { if ((!on || !may) && voice.on) voice.stop(); }, [on, may]);
  if (!on) return null;
  return (
    <div className="cap-bar" data-testid="caption-bar">
      {!hide && <CaptionLines room={room} latin={p.latin} size={p.size} />}
      <div className="cap-tools" role="group" aria-label="Captions">
        <span className="cap-tag" aria-hidden="true">CC</span>
        {may && <button className={`btn sm${voice.on ? ' on' : ''}`} aria-pressed={voice.on} disabled={voice.starting} onClick={() => (voice.on ? voice.stop() : voice.start())} data-testid="cap-me"><Icon name="mic" size={16} />{voice.on ? 'Captioning you' : 'Caption my voice'}</button>}
        {may && <button className="btn sm icon-only" onClick={voice.openSetup} aria-label="Voice settings" title="Voice settings"><Icon name="settings" size={16} /></button>}
        <button className="btn sm" aria-pressed={!hide} onClick={() => setHide(!hide)}>{hide ? 'Show' : 'Hide'}</button>
        <button className="btn sm" onClick={() => setList(true)} data-testid="cap-all"><Icon name="notes" size={16} />All lines</button>
      </div>
      {voice.need && <VoiceSetup voice={voice} />}
      {list && <Transcript room={room} prefs={p} save={save} addText={addText} onClose={() => setList(false)} />}
    </div>
  );
}

function Transcript({ room, prefs, save, addText, onClose }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [typed, setTyped] = useState('');
  const n = useRef(0);
  const lines = useMemo(() => room.captions.map((l) => ({ ...l, view: shown(l.text, l.lang, prefs.latin) })).filter((l) => !q || `${l.name} ${l.view} ${l.text}`.toLowerCase().includes(q.toLowerCase())), [room.captions, prefs.latin, q]);
  const box = useRef(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, []);
  const text = () => transcriptText({ title: room.session.title, startedAt: room.session.startedAt, lines: room.captions.map((l) => ({ ...l, text: shown(l.text, l.lang, prefs.latin) })) });
  const fix = (e) => { e.preventDefault(); room.send({ t: 'cap.fix', id: edit.id, text: edit.text }); setEdit(null); };
  return (
    <Dialog title="Captions so far" wide onClose={onClose} footer={<>
      {room.isHost && addText && <button className="btn" disabled={!room.captions.length} onClick={() => { addText(text()); toast('Captions added to the board.'); onClose(); }}><Icon name="board" />Add to board</button>}
      {room.isHost && <button className="btn" disabled={!room.captions.length} onClick={() => saveText(`${room.session.title} captions.txt`, text())}><Icon name="download" />Save as text</button>}
      <button className="btn primary" onClick={onClose}>Done</button>
    </>}>
      <p className="muted">Speech recognition makes mistakes, most often with names, numbers and formulas. {room.isHost ? 'Correct a line and everyone sees the correction. ' : 'You can correct your own lines. '}Captions are deleted when the session ends unless a host saves them.</p>
      <div className="row cap-options">
        <input className="input" type="search" placeholder="Find in captions" aria-label="Find in captions" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={prefs.latin} onChange={(e) => save({ latin: e.target.checked })} /><span>Hindi in Latin letters</span></label>
        <label className="check"><input type="checkbox" checked={prefs.size > 1} onChange={(e) => save({ size: e.target.checked ? 1.4 : 1 })} /><span>Larger captions</span></label>
      </div>
      <div className="cap-list" ref={box} data-testid="transcript">
        {!lines.length && <p className="muted small empty-note">{q ? 'No line matches.' : 'Nothing has been said yet.'}</p>}
        {lines.map((l) => (
          <div key={l.id} className="cap-row">
            <time dateTime={l.at}>{new Date(l.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
            {edit?.id === l.id ? (
              <form className="row grow" onSubmit={fix}><input className="input" autoFocus aria-label="Corrected line" value={edit.text} maxLength={600} onChange={(e) => setEdit({ ...edit, text: e.target.value })} /><button className="btn sm primary">Save</button><button type="button" className="btn sm" onClick={() => setEdit(null)}>Cancel</button></form>
            ) : (
              <>
                <p className="grow"><b>{l.name}</b>{l.view}{l.fixed && <span className="chip grey sm">Corrected</span>}{l.typed && <span className="chip grey sm">Typed</span>}</p>
                {(room.isHost || l.subject === room.you?.subject) && <button className="linkbtn" onClick={() => setEdit({ id: l.id, text: l.text })} aria-label={`Correct “${l.view.slice(0, 40)}”`}>Correct</button>}
              </>
            )}
          </div>
        ))}
      </div>
      {room.isHost && (
        <form className="row" style={{ marginTop: '1rem' }} onSubmit={(e) => { e.preventDefault(); if (typed.trim() && room.send({ t: 'cap', id: `t${++n.current}${Date.now() % 1e5}`, text: typed, final: true, typed: true, lang: 'en' })) setTyped(''); }}>
          <input className="input grow" value={typed} maxLength={600} placeholder="Type a caption yourself" aria-label="Type a caption" onChange={(e) => setTyped(e.target.value)} />
          <button className="btn" disabled={!typed.trim()}>Send</button>
        </form>
      )}
    </Dialog>
  );
}
