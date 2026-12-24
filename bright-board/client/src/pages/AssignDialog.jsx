// Giving work to a class: what to do, who gets it, by when, and the board that goes with it. Nothing
// reaches a student until “Give to …” is pressed, and the button says how many people that is.
import { useEffect, useMemo, useRef, useState } from 'react';
import { listClasses, giveWork, changeAssignment, sheetOf } from '../lib/assignments.js';
import { getBoard, listBoards } from '../lib/idb.js';
import { Icon } from '../ui/icons.jsx';
import { Dialog, Field, ErrorText, useAction } from '../ui/common.jsx';
import { uid } from '@shared/board-model.js';
import { LIMIT, num } from '@shared/assignments.js';
import { localStamp } from '@shared/plans.js';

const FILE = { pdf: 'PDF', image: 'picture', workbook: 'spreadsheet', document: 'document', slides: 'slides', drawing: 'drawing', model: '3D model', sim: 'simulation' };
const holds = (b) => b.panes.some((p) => (p.type === 'board' ? p.pages.some((x) => x.objects.length) : p.type !== 'empty'));
const pagesIn = (b) => b.panes.filter((p) => p.type === 'board').reduce((n, p) => n + p.pages.length, 0);
// What a student gets with it, said in words before it is given.
function contents(b, page) {
  if (page) return 'Each student gets their own copy of this page to write on.';
  const n = pagesIn(b), files = b.panes.filter((p) => FILE[p.type]).map((p) => p.title);
  return `Each student gets their own copy of ${[n && `${n} whiteboard page${n === 1 ? '' : 's'}`, ...files].filter(Boolean).join(', ')}.`;
}

// from: { board, page } when given from an open board. edit: work already saved, given out or not.
export default function AssignDialog({ me, from, edit, start = {}, onClose, onDone, onNote }) {
  const u = me.user, given = edit && edit.status !== 'draft';
  const [f, setF] = useState(() => ({ title: '', instructions: '', notes: '', groups: [], people: null, parts: [], outOf: null, ...start, ...edit }));
  const [due, setDue] = useState(() => (edit?.dueAt ? localStamp(new Date(edit.dueAt)) : ''));
  const [marks, setMarks] = useState(edit?.parts?.length ? 'parts' : edit?.outOf ? 'one' : edit ? 'none' : 'one');
  const [out, setOut] = useState(edit?.outOf && !edit.parts.length ? num(edit.outOf) : '10');
  const [with_, setWith] = useState(edit?.sheet ? 'kept' : from?.page ? 'page' : from?.board && holds(from.board) ? 'board' : 'none');
  const [pick, setPick] = useState(null); // a board of mine, chosen here
  const [boards, setBoards] = useState([]);
  const [classes, setClasses] = useState(null);
  const [choosing, setChoosing] = useState(Array.isArray(edit?.people));
  const [notes, setNotes] = useState(!!edit?.notes);
  const { busy, error, setError, run } = useAction();
  const made = useRef({ id: edit?.id || null });
  const set = (p) => { setError(''); setF((x) => ({ ...x, ...p })); };
  useEffect(() => { listClasses().then(setClasses, (e) => { setClasses([]); setError(e.message); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!from) listBoards(u.id).then(setBoards, () => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const has = (g) => f.groups.some((x) => x.toLowerCase() === g.toLowerCase());
  const inClasses = useMemo(() => (classes || []).filter((c) => f.groups.some((x) => x.toLowerCase() === c.name.toLowerCase())), [classes, f.groups]);
  const everyone = inClasses.flatMap((c) => c.people.map((p) => p.id));
  const chosen = Array.isArray(f.people) ? f.people.filter((id) => everyone.includes(id)) : everyone;
  const gone = f.groups.filter((g) => classes && !classes.some((c) => c.name.toLowerCase() === g.toLowerCase())); // a class with nobody in it any more
  const flip = (c) => set(has(c.name) ? { groups: f.groups.filter((x) => x.toLowerCase() !== c.name.toLowerCase()) }
    : { groups: [...f.groups, c.name], ...(Array.isArray(f.people) ? { people: [...new Set([...f.people, ...c.people.map((p) => p.id)])] } : {}) });
  const source = with_ === 'pick' ? pick : with_ === 'page' || with_ === 'board' ? from.board : null;

  const fields = () => ({
    title: f.title, instructions: f.instructions, notes: notes ? f.notes : '', groups: f.groups, people: Array.isArray(f.people) ? chosen : null,
    dueAt: due ? new Date(due.length === 10 ? `${due}T23:59` : due).toISOString() : null,
    parts: marks === 'parts' ? f.parts.filter((p) => p.label.trim()) : [], outOf: marks === 'one' ? out : null,
  });
  const save = (open) => run(async () => {
    if (!f.title.trim()) { document.getElementById('as-title')?.focus(); throw new Error('Give the work a title.'); }
    if (marks === 'one' && !(Number(out) > 0)) throw new Error('Say what the score is out of.');
    if (marks === 'parts' && !f.parts.some((p) => p.label.trim())) throw new Error('Name at least one part.');
    if (with_ === 'pick' && !pick) throw new Error('Choose a board, or “Only the words”.');
    if (given) { onDone(await changeAssignment(edit.id, fields())); return; }
    if (open && !chosen.length) throw new Error(f.groups.length ? 'Choose at least one person.' : 'Choose a class.');
    const sheet = with_ === 'kept' ? undefined : with_ === 'none' ? (made.current.id ? null : undefined) : sheetOf(source, with_ === 'page' ? from.page : null);
    onDone(await giveWork(u.id, fields(), { sheet, made: made.current, open }), open);
  });
  const total = f.parts.reduce((n, p) => n + (Number(p.marks) || 0), 0);
  const part = (id, p) => set({ parts: f.parts.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const [day, time] = [due.slice(0, 10), due.slice(11)];
  const seg = (name, value, choose, list) => <div className="seg as-seg" role="group" aria-label={name}>{list.filter(Boolean).map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => choose(v)}>{l}</button>)}</div>;
  const people = chosen.length;
  return (
    <Dialog title={given ? 'Edit work' : edit ? 'Finish setting this up' : 'Assign work'} onClose={onClose} wide footer={<>
      {given ? <button className="btn primary" disabled={busy} onClick={() => save(false)}>{busy ? 'Saving…' : 'Save'}</button> : <>
        <button className="btn" disabled={busy} onClick={() => save(false)}>Save for later</button>
        <button className="btn primary" disabled={busy || !classes} onClick={() => save(true)}><Icon name="send" size={20} />{busy ? 'Sending…' : people ? `Give to ${people} student${people === 1 ? '' : 's'}` : 'Give out'}</button></>}
    </>}>
      <div className="as-form">
        {onNote && <button type="button" className="linkbtn as-note" onClick={onNote}>Only write it on the board</button>}
        <Field label="Title"><input id="as-title" className="input" value={f.title} maxLength={LIMIT.title} placeholder="A bee’s journey" onChange={(e) => set({ title: e.target.value })} data-first /></Field>
        <Field label="What to do"><textarea className="textarea sm" value={f.instructions} maxLength={LIMIT.instructions} placeholder="Draw the journey, and label where pollen moves." onChange={(e) => set({ instructions: e.target.value })} /></Field>
        <section aria-labelledby="as-for">
          <h3 className="as-h" id="as-for">For</h3>
          {classes === null ? <p className="muted">Loading classes…</p> : !classes.length ? <p className="notice"><Icon name="users" size={20} /><span>No student has a class yet. An admin sets it under Admin, Members.</span></p> : <>
            <div className="as-chips">{classes.map((c) => <button key={c.name} type="button" className="as-chip" aria-pressed={has(c.name)} onClick={() => flip(c)}>{has(c.name) && <Icon name="check" size={18} />}{c.name}<span>{c.people.length}</span></button>)}</div>
            {everyone.length > 0 && <button type="button" className="linkbtn" aria-expanded={choosing} onClick={() => { if (choosing) set({ people: null }); else set({ people: everyone }); setChoosing(!choosing); }}>{choosing ? 'Give it to everyone in the class' : 'Choose people'}</button>}
            {choosing && inClasses.map((c) => (
              <fieldset className="as-people" key={c.name}><legend>{c.name}</legend>
                {c.people.map((p) => <label className="check" key={p.id}><input type="checkbox" checked={chosen.includes(p.id)} onChange={(e) => set({ people: e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id) })} />{p.name}</label>)}</fieldset>
            ))}
            {!choosing && everyone.length > 0 && <p className="small muted">Anyone who joins {f.groups.length === 1 ? 'the class' : 'these classes'} later gets it too.</p>}
          </>}
          {gone.length > 0 && <p className="small muted">Nobody is in {gone.join(', ')} now.</p>}
        </section>
        <div className="as-due">
          <Field label="Due"><input className="input" type="date" value={day} onChange={(e) => { setError(''); setDue(e.target.value ? `${e.target.value}T${time || '16:00'}` : ''); }} /></Field>
          <Field label="By"><input className="input" type="time" value={time} disabled={!day} onChange={(e) => e.target.value && setDue(`${day}T${e.target.value}`)} /></Field>
        </div>
        {given ? edit.sheet && <p className="small muted">Its board stays as it was given, so everyone works on the same one.</p> : (
          <section aria-labelledby="as-with">
            <h3 className="as-h" id="as-with">Goes with it</h3>
            {seg('Goes with it', with_, (v) => { setError(''); setWith(v); }, [edit?.sheet && ['kept', 'The saved board'], from?.page && ['page', 'This page'], from?.board && holds(from.board) && ['board', 'The whole board'], !from && boards.length > 0 && ['pick', 'One of my boards'], ['none', 'Only the words']])}
            {with_ === 'pick' && <Field label="Board"><select className="select" value={pick?.id || ''} onChange={async (e) => { const b = await getBoard(u.id, e.target.value); setPick(b); }}><option value="" disabled>Choose a board</option>{boards.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>}
            <p className="small muted">{source ? contents(source, with_ === 'page') : with_ === 'none' ? 'Each student starts from an empty board, or types an answer.' : with_ === 'kept' ? 'Each student gets their own copy of the board saved with this.' : ''}</p>
          </section>
        )}
        <section aria-labelledby="as-marks">
          <h3 className="as-h" id="as-marks">Marks</h3>
          <div className="as-marks">
            {seg('Marks', marks, (v) => { setMarks(v); if (v === 'parts' && !f.parts.length) set({ parts: [{ id: uid('p'), label: '', marks: 5 }] }); }, [['one', 'One score'], ['parts', 'By part'], ['none', 'Feedback only']])}
            {marks === 'one' && <label className="as-out"><span>Out of</span><input className="input" inputMode="decimal" value={out} onChange={(e) => setOut(e.target.value.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 5))} /></label>}
          </div>
          {marks === 'parts' && <div className="as-parts">
            {f.parts.map((p, i) => <div key={p.id}><input className="input" aria-label={`Part ${i + 1}`} placeholder="Correct sequence" maxLength={LIMIT.label} value={p.label} onChange={(e) => part(p.id, { label: e.target.value })} />
              <input className="input" aria-label={`Marks for part ${i + 1}`} inputMode="decimal" value={p.marks} onChange={(e) => part(p.id, { marks: e.target.value.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 5) })} />
              <button type="button" className="btn ghost icon-only" aria-label={`Remove part ${i + 1}`} onClick={() => set({ parts: f.parts.filter((x) => x.id !== p.id) })}><Icon name="close" size={20} /></button></div>)}
            <div className="spread">{f.parts.length < LIMIT.parts ? <button type="button" className="btn ghost sm" onClick={() => set({ parts: [...f.parts, { id: uid('p'), label: '', marks: 5 }] })}><Icon name="plus" size={18} />Add a part</button> : <span />}<b>{num(total)} in all</b></div>
          </div>}
          {notes ? <Field label="Marking notes" hint="Only you see these."><textarea className="textarea sm" value={f.notes} maxLength={LIMIT.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
            : <button type="button" className="linkbtn" onClick={() => setNotes(true)}>Add marking notes for yourself</button>}
        </section>
        <ErrorText>{error}</ErrorText>
      </div>
    </Dialog>
  );
}
