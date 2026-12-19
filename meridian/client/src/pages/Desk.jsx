import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, CheckCircle2, Circle, ListChecks, Plus, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { notifyDataChanged } from '../lib/hooks.js';
import { relativeDue, shortDate, todayIso } from '../lib/format.js';
import { useCrud } from '../components/useCrud.jsx';
import { Button, Card, PageHeader, Segmented, Status, useAction, Loading } from '../components/ui.jsx';

export default function Desk() {
  const { user } = useAuth();
  const write = canWrite(user);
  const tasks = useCrud('tasks', '?limit=500');
  const meetings = useCrud('meetings');
  const [filter, setFilter] = useState('open');
  const [quick, setQuick] = useState('');
  const [run] = useAction();
  const today = todayIso();

  const list = (tasks.data || []).filter((t) => {
    if (filter === 'open') return t.status !== 'Done';
    if (filter === 'today') return t.status !== 'Done' && t.due_date && t.due_date <= today;
    if (filter === 'mine') return t.status !== 'Done' && (!t.owner || t.owner === user.name);
    return t.status === 'Done';
  });
  const counts = {
    open: (tasks.data || []).filter((t) => t.status !== 'Done').length,
    overdue: (tasks.data || []).filter((t) => t.status !== 'Done' && t.due_date && t.due_date < today).length,
  };

  const toggle = async (t) => {
    if (await run(() => api.put(`/records/tasks/${t.id}`, { status: t.status === 'Done' ? 'To do' : 'Done' }))) notifyDataChanged();
  };
  const addQuick = async (e) => {
    e.preventDefault();
    if (!quick.trim()) return;
    if (await run(() => api.post('/records/tasks', { title: quick.trim(), owner: user.name, priority: 'Medium' }), 'Task added.')) {
      setQuick('');
      notifyDataChanged();
    }
  };
  const upcoming = (meetings.data || []).filter((m) => m.date >= today).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const past = (meetings.data || []).filter((m) => m.date < today);
  const ask = (q) => `/assistant?q=${encodeURIComponent(q)}`;

  return (
    <>
      <PageHeader title="My desk" subtitle={`${counts.open} open tasks${counts.overdue ? ` · ${counts.overdue} overdue` : ''}`} />
      <div className="grid-2-1">
        <Card
          title="Tasks"
          actions={
            <>
              <Segmented
                options={[
                  { value: 'open', label: 'Open' },
                  { value: 'today', label: 'Due' },
                  { value: 'mine', label: 'Mine' },
                  { value: 'done', label: 'Done' },
                ]}
                value={filter}
                onChange={setFilter}
                label="Filter tasks"
              />
              {write && <Button size="small" icon={Plus} onClick={() => tasks.open({}, {}, 'tasks')} aria-label="New task with details" />}
            </>
          }
        >
          {write && (
            <form className="quick-add" onSubmit={addQuick}>
              <Plus size={16} aria-hidden />
              <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="Add a task and press Enter" aria-label="New task" />
            </form>
          )}
          {tasks.loading && !tasks.data ? (
            <Loading />
          ) : (
            <div className="list tasks">
              {list.map((t) => {
                const overdue = t.status !== 'Done' && t.due_date && t.due_date < today;
                return (
                  <div key={t.id} className={`list-item task ${t.status === 'Done' ? 'done' : ''}`}>
                    <button className="check" disabled={!write} onClick={() => toggle(t)} aria-label={t.status === 'Done' ? `Reopen "${t.title}"` : `Complete "${t.title}"`}>
                      {t.status === 'Done' ? <CheckCircle2 size={19} className="ok" /> : <Circle size={19} />}
                    </button>
                    <div className="grow">
                      <div>{t.title}</div>
                      <div className="small muted">
                        <span className={overdue ? 'text-bad' : ''}>{t.due_date ? relativeDue(t.due_date) : 'No due date'}</span>
                        {t.owner ? ` · ${t.owner}` : ''}
                        {t.source === 'assistant' ? ' · added by assistant' : ''}
                        {t.notes ? ` · ${t.notes}` : ''}
                      </div>
                    </div>
                    {t.status === 'In progress' && <Status value="In progress" />}
                    {t.priority === 'High' && t.status !== 'Done' && <Status value="High" />}
                    {write && (
                      <button className="link small" onClick={() => tasks.open(t)}>
                        Edit
                      </button>
                    )}
                  </div>
                );
              })}
              {list.length === 0 && <p className="muted pad">Nothing here. Nice.</p>}
            </div>
          )}
        </Card>
        <div className="stack">
          <Card
            title="Meetings"
            actions={write && <Button size="small" icon={CalendarPlus} onClick={() => meetings.open({ date: today })}>Schedule</Button>}
          >
            <div className="list">
              {upcoming.map((m) => (
                <div key={m.id} className="list-item col">
                  <div className="row-between">
                    <strong className="clamp-1">{m.title}</strong>
                    <span className="small nowrap">
                      {relativeDue(m.date)}
                      {m.time ? ` · ${m.time}` : ''}
                    </span>
                  </div>
                  {m.attendees && <span className="muted small">{m.attendees}</span>}
                  {m.agenda && <span className="small">{m.agenda}</span>}
                  <span className="row gap small">
                    <Link className="link" to={ask(`Prepare me for the meeting "${m.title}" on ${m.date}: agenda, key numbers, decisions needed and questions to ask.`)}>
                      <Sparkles size={12} /> Prepare briefing
                    </Link>
                    {write && (
                      <button className="link" onClick={() => meetings.open(m)}>
                        Edit
                      </button>
                    )}
                  </span>
                </div>
              ))}
              {upcoming.length === 0 && <p className="muted">No upcoming meetings.</p>}
            </div>
          </Card>
          {past.length > 0 && (
            <Card title="Recent meetings">
              <div className="list">
                {past.slice(0, 6).map((m) => (
                  <div key={m.id} className="list-item col">
                    <div className="row-between">
                      <span className="clamp-1">{m.title}</span>
                      <span className="muted small">{shortDate(m.date)}</span>
                    </div>
                    <span className="row gap small">
                      {m.notes ? (
                        <Link className="link" to={ask(`Read the notes of the meeting "${m.title}" (id ${m.id}) and create tasks for every action item, with owners and due dates.`)}>
                          <ListChecks size={12} /> Turn notes into tasks
                        </Link>
                      ) : (
                        <span className="muted">No notes</span>
                      )}
                      {write && (
                        <button className="link" onClick={() => meetings.open(m)}>
                          {m.notes ? 'Edit' : 'Add notes'}
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
      {tasks.form}
      {meetings.form}
    </>
  );
}
