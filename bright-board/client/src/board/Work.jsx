// A board with a job: the one a student does their work on, which can be handed in from here, and the
// copy a teacher writes on while marking, which goes back to the student's work when done.
import { useEffect, useState } from 'react';
import { keptWork, putMarking } from '../lib/assignments.js';
import { useRouter, useToast, useAction } from '../ui/common.jsx';
import { Icon } from '../ui/icons.jsx';
import { HandIn } from '../pages/Work.jsx';
import { mayHandIn, dueText } from '@shared/assignments.js';

export function WorkBar({ me, store, boardId, offline }) {
  const { go } = useRouter();
  const toast = useToast();
  const [w, setW] = useState(null);
  const [handing, setHanding] = useState(false);
  useEffect(() => { keptWork(me.user.id).then((l) => setW(l.find((x) => x.boardId === boardId) || null)); }, [me.user.id, boardId]);
  if (!w) return null;
  const page = async () => { await store.save(); go(`/work/${w.id}`); };
  return (
    <>
      <div className="lesson-bar work-bar" role="group" aria-label="Your work" data-testid="work-bar">
        <button className="lesson-now" onClick={page} title="What to do"><span className="tinted mint"><Icon name="homework" size={20} /></span><span className="lesson-words"><b>What to do</b><span>{w.state === 'marked' ? 'Marked' : dueText(w.dueAt)}</span></span></button>
        {mayHandIn(w) && <button className="btn primary" disabled={offline} title={offline ? 'Handing in needs a connection' : undefined} onClick={async () => { await store.save(); setHanding(true); }}><Icon name="send" size={20} />Hand in</button>}
      </div>
      {handing && <HandIn me={me} w={w} onClose={() => setHanding(false)} onDone={() => { toast(`Handed in to ${w.teacher || 'your teacher'}`); go(`/work/${w.id}`); }} />}
    </>
  );
}

export function MarkBar({ me, store, offline }) {
  const { go } = useRouter();
  const toast = useToast();
  const { busy, run } = useAction();
  const m = store.board.marking;
  const back = `/assignment/${m.assignment}?who=${m.user}`;
  const done = () => run(async () => {
    await store.save();
    try { await putMarking(me.user.id, m.assignment, { id: m.user, tries: m.number }); }
    catch (e) { toast(e.code === 'offline' ? 'You are offline. Your writing is safe on this device; press Done again when you are back.' : `${e.message} Your writing is still on this device.`, undefined, 9000); if (e.code !== 'handed_in_again') return; }
    go(back);
  });
  return (
    <>
    {busy && <div className="work-cover" />}{/* nothing is written on a copy that is being sent */}
    <div className="lesson-bar work-bar" role="group" aria-label="Marking" data-testid="mark-bar">
      <span className="lesson-now"><span className="tinted coral"><Icon name="pen" size={20} /></span><span className="lesson-words"><b>{m.name}</b><span>Your copy to mark</span></span></span>
      <button className="btn primary" disabled={busy || offline} title={offline ? 'This needs a connection' : undefined} onClick={done}><Icon name="check" size={20} />{busy ? 'Sending…' : 'Done'}</button>
    </div>
    </>
  );
}
