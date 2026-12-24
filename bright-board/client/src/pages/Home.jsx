import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { get, put } from '../lib/api.js';
import { listBoards, deleteBoard, storageEstimate, requestPersistence, kvGet, kvSet } from '../lib/idb.js';
import { createBoard, openPackage, isPackage } from '../lib/boards.js';
import { subscribe, statusOf, STATE_LABEL, pull, forgetLocally, deleteRemote, keepsInCloud, onlyHere, keepAllInCloud } from '../lib/sync.js';
import { DESTINATION, DRIVES, driveReturn, backupIfDue, useBackups } from '../lib/drives.js';
import { DriveDialog } from '../board/Drives.jsx';
import { loadDisplayProfile } from '../lib/display.js';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { ALONE, CLAUDE, DEVICE, STORE } from '../edition.js';
import { app } from '../lib/native.js';
import { START_KEY } from './Welcome.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, Dialog, ErrorText, useAction, useRouter, useToast, timeAgo, fmtDate } from '../ui/common.jsx';
import { usePlans } from '../lib/plans.js';
import { planTitle, whenText } from './Lessons.jsx';
import { isWorkBoard } from '@shared/assignments.js';
import { useMyWork, givesWork, listAssignments } from '../lib/assignments.js';
import { dueText } from '@shared/assignments.js';
import { can } from '@shared/roles.js';
import { localStamp } from '@shared/plans.js';
import { Notices } from '../live/ForWhom.jsx';

const TemplateGallery = lazy(() => import('../board/Templates.jsx').then((m) => ({ default: m.TemplateGallery })));
const Ideas = lazy(() => import('./Ideas.jsx'));
const FIRST = 6; // boards on the start page; the rest are under My boards
const ACCEPT = '.brightboard,.zip,.pdf,.png,.jpg,.jpeg,.webp,.gif,.svg,.xlsx,.xlsm,.csv,.tsv,.docx,.pptx,.dxf,.stl,.obj,.glb,.gltf,.ifc,.epub,.txt,.md,.markdown';
const TYPE_ICON = { board: 'board', pdf: 'paper', image: 'image', workbook: 'data', document: 'book', slides: 'screen', model: 'model', drawing: 'ruler', sim: 'graph', game: 'game' };

// The start page, and the two lists it opens into: every board, and every template.
export default function Home({ me, refresh, offline, onSignOut, view = 'home' }) {
  const { go } = useRouter();
  const toast = useToast();
  const u = me.user;
  const workspace = u.profile?.workspace || u.workspaces[0];
  const [boards, setBoards] = useState(null);
  const [q, setQ] = useState('');
  const [next, setNext] = useState(null); // the session that is live, or the next one today
  const [storage, setStorage] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);
  const { busy, error, run } = useAction();

  const load = () => listBoards(u.id).then(setBoards, () => setBoards([]));
  const [, setTick] = useState(0);
  const mayDrive = u.permissions?.includes('storage.cloud');
  const backups = useBackups();
  const [drive, setDrive] = useState(() => { const r = driveReturn(); return r ? { start: r.drive } : null; });
  useEffect(() => { const r = driveReturn(); if (r) { toast(r.text, undefined, r.ok ? undefined : 8000); go('/', { replace: true }); } }, []);
  const orgAllowed = u.permissions?.includes('storage.org');
  const here = onlyHere(boards).filter((b) => ALONE || !isWorkBoard(b.id));
  const [asked, setAsked] = useState(true);
  useEffect(() => { kvGet(`cloud-asked:${u.id}`).then((v) => setAsked(!!v), () => {}); }, [u.id]);
  useEffect(() => { load(); storageEstimate().then(setStorage); loadDisplayProfile(u.id, { online: !offline }); }, [u.id]);
  // Server boards arrive in the background; refresh the list when one lands or changes state.
  useEffect(() => subscribe(() => { setTick((n) => n + 1); load(); }), [u.id]);
  useEffect(() => { if (orgAllowed && !offline) pull(u.id).then((r) => { if (r?.pulled?.length) load(); }).catch(() => {}); }, [u.id, offline]);

  useEffect(() => {
    if (ALONE || offline) return;
    get('/api/live/sessions').then(({ sessions }) => {
      const soon = sessions.filter((s) => s.status === 'live' || (s.status === 'scheduled' && s.scheduledFor && new Date(s.scheduledFor).toDateString() === new Date().toDateString()));
      setNext(soon.sort((a, b) => (b.status === 'live') - (a.status === 'live') || new Date(a.scheduledFor) - new Date(b.scheduledFor))[0] || null);
    }).catch(() => {});
  }, [u.id, offline]);

  const shown = useMemo(() => (boards || []).filter((b) => !q || b.title.toLowerCase().includes(q.toLowerCase())), [boards, q]);

  const newBoard = ({ files = [], open = null, title } = {}) => run(async () => {
    requestPersistence();
    const profile = await loadDisplayProfile(u.id, { online: false });
    const storage = keepsInCloud(u) ? 'org' : 'device';
    const b = await createBoard(u.id, { title, workspace, layout: files.length ? 'two' : profile.layout, files, storage, backup: mayDrive ? DESTINATION[u.profile?.saveDestination] : null });
    if (open) sessionStorage.setItem('bb-open', open);
    go(`/board/${b.id}`);
  });
  const openFiles = (list) => {
    const files = [...list];
    if (!files.length || !can(u, 'board.create')) return;
    const pkg = files.find(isPackage);
    if (pkg) {
      return run(async () => { const b = await openPackage(u.id, pkg); toast(`Opened ${b.title}`); go(`/board/${b.id}`); });
    }
    return newBoard({ files });
  };

  const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();
  const name = u.profile?.preferredName || u.displayName.split(' ')[0];
  const mayCreate = can(u, 'board.create');
  const last = view === 'home' && boards?.[0];
  // The next lesson planned for today, or for the days just ahead. Two hours into it, it is past.
  const plans = usePlans(u.id);
  const from = localStamp(new Date(Date.now() - 2 * 3600_000)), until = localStamp(new Date(Date.now() + 7 * 86_400_000));
  const lesson = can(u, 'session.run') && plans?.find((p) => p.at >= from && p.at <= until);
  // Work: for a student what is due first, for a teacher what is waiting to be marked.
  const mine = useMyWork(u, offline).work;
  const due = mine?.filter((w) => w.status === 'open' && ['pending', 'again'].includes(w.state)).sort((a, b) => (a.dueAt || '9').localeCompare(b.dueAt || '9'));
  const [marking, setMarking] = useState(null);
  useEffect(() => { if (givesWork(u) && !offline) listAssignments().then((l) => { const w = l.filter((a) => a.counts.review); setMarking(w.length ? { n: w.reduce((n, a) => n + a.counts.review, 0), of: w } : null); }, () => {}); }, [u.id, offline]); // eslint-disable-line react-hooks/exhaustive-deps
  const task = marking ? { icon: 'tasks', title: `${marking.n} to mark`, sub: marking.of.length === 1 ? marking.of[0].title : `In ${marking.of.length} assignments`, to: marking.of.length === 1 ? `/assignment/${marking.of[0].id}` : '/assignments' }
    : due?.length ? { icon: 'homework', title: due[0].title, sub: due[0].state === 'again' ? 'Have another try' : due.length > 1 ? `${dueText(due[0].dueAt)} · ${due.length - 1} more` : dueText(due[0].dueAt), to: due.length > 1 ? '/work' : `/work/${due[0].id}` } : null;
  const find = (boards?.length > 0 || q) && <label className="find"><Icon name="search" size={20} /><input type="search" placeholder="Search boards" aria-label="Search boards" value={q} onChange={(e) => setQ(e.target.value)} /></label>;
  const create = mayCreate && <button className="btn primary" disabled={busy} onClick={() => newBoard()}><Icon name="plus" />New board</button>;
  const pickTemplate = (x) => newBoard({ open: `template:${x.id}`, title: x.name });

  return (
    <div className="drop-area"
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); openFiles(e.dataTransfer.files); }}>
      <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at={view} extra={<OtherPlace />} className="home">
        <input ref={fileInput} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { openFiles(e.target.files); e.target.value = ''; }} />
        {view === 'templates' ? <PageHead title="Templates" lead="Everything on them is yours to change once it is on the board." side={create} />
          : view === 'boards' ? <PageHead title="My boards" side={<>{find}{mayDrive && <button className="btn" onClick={() => setDrive({})} disabled={offline}><Icon name="cloud" size={20} />Your drives</button>}{create}</>} />
          : <PageHead title={`${greeting}${name ? `, ${name}` : ''}`} side={find} />}
        {view !== 'templates' && !offline && orgAllowed && !CLAUDE && here.length > 0 && !asked && (
          <div className="notice cloud-ask" data-testid="cloud-ask">
            <Icon name="cloud" />
            <div className="grow"><b>{here.length === 1 ? 'One board is only on this device' : `${here.length} boards are only on this device`}</b><p className="small muted">Keep {here.length === 1 ? 'it' : 'them'} in the cloud too, and new boards from now on. Without internet you carry on as usual, and it saves when you are back.</p></div>
            <button className="btn" onClick={() => { setAsked(true); kvSet(`cloud-asked:${u.id}`, true).catch(() => {}); }}>Not now</button>
            <button className="btn primary" disabled={busy} onClick={() => run(async () => {
              if (!keepsInCloud(u) && (u.profile?.saveDestination || 'device') === 'device') { await put('/api/me/profile', { saveDestination: 'organisation' }); await refresh(); }
              await keepAllInCloud(u.id, here); await load();
              toast('Your boards are being saved in the cloud.');
            })}><Icon name="cloud" size={20} />Save in the cloud</button>
          </div>)}
        {me.licence && ['ending', 'grace', 'lapsed'].includes(me.licence.state) && <LicenceNote licence={me.licence} onOpen={() => go('/admin?tab=org')} />}
        <ErrorText>{error}</ErrorText>

        {view === 'templates' && <Suspense fallback={<p className="muted">Loading…</p>}><TemplateGallery workspace={workspace} everything onPick={pickTemplate} /></Suspense>}

        {view === 'home' && !q && <>
          {!ALONE && <Notices offline={offline} go={go} />}
          {mayCreate && <div className="starts">
            <button className="start main" disabled={busy} onClick={() => newBoard()}><Pic name="board" size={52} /><b>New board</b></button>
            <button className="start" disabled={busy} onClick={() => fileInput.current.click()}><Pic name="files" size={46} /><b>Open a file</b></button>
            <button className="start" disabled={busy} onClick={() => newBoard({ open: 'lab:Chemistry' })}><Pic name="flask" size={46} /><b>Experiments</b></button>
            {workspace !== 'corporate' && <button className="start" disabled={busy} onClick={() => newBoard({ open: 'games' })}><Pic name="game" size={46} /><b>Games</b></button>}
            <button className="start" onClick={() => go('/templates')}><Pic name="template" size={46} /><b>Use a template</b></button>
          </div>}
          {(next || lesson || task || last) && <div className="todays">
              {next && (
                <button className="next-card" onClick={() => go(next.status === 'live' ? `/live/${next.id}` : '/live')}>
                  <span className="tinted coral"><Pic name="live" size={34} /></span>
                  <span><b>{next.title}</b><span>{next.status === 'live' ? 'Live now' : `Today at ${new Date(next.scheduledFor).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}</span></span><Icon name="next" size={20} />
                </button>
              )}
              {lesson && (
                <button className="next-card" onClick={() => go(`/lesson/${lesson.id}`)}>
                  <span className="tinted honey"><Pic name="plan" size={34} /></span>
                  <span><b>{planTitle(lesson)}</b><span>{[whenText(lesson.at), lesson.group].filter(Boolean).join(' · ')}</span></span><Icon name="next" size={20} />
                </button>
              )}
              {task && (
                <button className="next-card" data-testid="task-card" onClick={() => go(task.to)}>
                  <span className="tinted mint"><Pic name={task.icon} size={34} /></span>
                  <span><b>{task.title}</b><span>{task.sub}</span></span><Icon name="next" size={20} />
                </button>
              )}
              {last && (
                <section className="resume" aria-label="Where you left off">
                  <span className="resume-thumb" aria-hidden="true">{last.thumbnail ? <img src={last.thumbnail} alt="" /> : <Icon name="board" size={28} />}</span>
                  <div><h2 className="h3">{last.title}</h2><p className="small muted">Where you left off, {timeAgo(last.updatedAt)}</p></div>
                  <button className="btn" aria-label={`Resume board ${last.title}`} onClick={() => go(`/board/${last.id}`)}>Resume board</button>
                </section>
              )}
          </div>}
          {mayCreate && workspace !== 'corporate' && <Suspense fallback={<div className="ideas" style={{ minHeight: '17rem' }} />}><Ideas busy={busy} onOpen={(open, title) => newBoard({ open, title })} /></Suspense>}
        </>}

        {view !== 'templates' && (
        <section className="recent">
          {view === 'home' && <div className="spread">
            <h2 className="h2">{q ? 'Boards found' : 'Recent boards'}</h2>
            {!q && shown.length > FIRST && <button className="linkbtn" onClick={() => go('/boards')}>View all {shown.length}</button>}
          </div>}
          {boards === null ? <p className="muted" style={{ padding: '2rem 0' }}>Loading…</p>
            : shown.length === 0 ? (
              <div className="empty">
                <span className="empty-boards" aria-hidden="true"><i /><i /><i /></span>
                <p className="h3">{q ? 'No boards match that search' : 'No boards on this device yet'}</p>
                <p className="muted">{q ? 'Try another word from the title.' : mayCreate ? 'Start a new board, or drop a file anywhere on this page.' : 'Boards shared with you appear here.'}</p>
              </div>
            ) : (
              <div className="board-grid">
                {(view === 'boards' || q ? shown : shown.slice(0, FIRST)).map((b) => (
                  <article key={b.id} className="board-card">
                    <button className="board-open" onClick={() => go(`/board/${b.id}`)}>
                      <span className="board-thumb">{b.thumbnail ? <img src={b.thumbnail} alt="" /> : <Icon name={TYPE_ICON[(b.paneSummary || []).find((p) => p.type !== 'board')?.type] || 'board'} size={40} />}</span>
                      <span className="board-meta">
                        <b><span className="sr-only">Open </span>{b.title}</b>
                        <span>{timeAgo(b.updatedAt)} · {(b.paneSummary || []).map((p) => p.title).slice(0, 2).join(', ')}</span>
                      </span>
                    </button>
                    <div className="board-tags">
                      {b.storage === 'org' && (
                        <span className={`sync-chip sync-${statusOf(b.id)?.state || 'pending'}`} title={statusOf(b.id)?.error || undefined}>
                          <Icon name="cloud" size={14} />{b.remoteAccess === 'view' ? 'View only' : STATE_LABEL[statusOf(b.id)?.state] || 'Cloud'}
                        </span>
                      )}
                      {b.backup && DRIVES[b.backup] && <DriveChip board={b} state={backups(b.id)} onRetry={() => backupIfDue(u, b.id).catch(() => {})} />}
                      <button className="btn ghost icon-only" aria-label={`Delete ${b.title}`} title="Delete" onClick={() => setConfirmDelete(b)}><Icon name="trash" size={20} /></button>
                    </div>
                  </article>
                ))}
              </div>
            )}
        </section>)}

        {view !== 'templates' && <footer className="home-foot">
          {storage?.quota && (
            <p className="small muted" >
              <Icon name="lock" size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Boards are {CLAUDE && orgAllowed ? 'kept on this device and privately on Claude, where only you can open them' : `${keepsInCloud(u) && !me.desktop ? 'saved in the cloud and kept on this device' : 'stored privately on this device'}${u.displayName ? ` for ${u.displayName}` : ''}`}. Using {fmtBytes(storage.usage)} of {fmtBytes(storage.quota)} available.
            </p>
          )}
          {DEVICE && <p className="small muted" style={{ marginTop: '0.5rem' }}>These boards are only on this device. Save a copy of the ones you need. Live classes, attendance and shared boards come with an organisation’s Bright Board server.</p>}
          {CLAUDE && <p className="small muted" style={{ marginTop: '0.5rem' }}>Live classes, attendance, people, drives and class lists need the full Bright Board server and are not part of this edition.</p>}
        </footer>}
      </AppShell>
      {dragging && <div className="drop-overlay"><div><Icon name="files" size={40} /><b>Drop to open on a new board</b></div></div>}
      {drive && <DriveDialog me={me} refresh={refresh} start={drive.start} onClose={() => setDrive(null)} onOpen={(b) => { setDrive(null); toast(`Opened ${b.title}`); go(`/board/${b.id}`); }} />}
      {confirmDelete && (
        <Dialog title="Delete this board?" onClose={() => setConfirmDelete(null)} footer={<>
          <button className="btn" onClick={() => setConfirmDelete(null)}>Keep it</button>
          {confirmDelete.storage === 'org' && confirmDelete.remoteAccess !== 'view' && (
            <button className="btn" disabled={busy || offline} onClick={() => run(async () => {
              await deleteRemote(confirmDelete.id);
              await forgetLocally(u.id, confirmDelete.id);
              await deleteBoard(u.id, confirmDelete.id);
              setConfirmDelete(null); load(); toast(`Board deleted from this device and ${STORE}`);
            })}>Delete everywhere</button>
          )}
          <button className="btn primary" onClick={async () => {
            if (confirmDelete.storage === 'org') await forgetLocally(u.id, confirmDelete.id);
            await deleteBoard(u.id, confirmDelete.id); setConfirmDelete(null); load(); toast('Board deleted from this device');
          }}>Delete from this device</button>
        </>}>
          <p className="muted"><b>{confirmDelete.title}</b> will be removed from this device. Exported .brightboard copies are not affected.{confirmDelete.storage === 'org' ? ` The copy on ${STORE} and its versions stay unless you delete everywhere.` : ''}</p>
          <ErrorText>{error}</ErrorText>
        </Dialog>
      )}
    </div>
  );
}

function LicenceNote({ licence: l, onOpen }) {
  const until = l.until && fmtDate(l.until), stops = fmtDate(l.stopsAt);
  return (
    <div className={`notice${l.state === 'ending' ? '' : ' warn'}`} style={{ marginTop: '1.25rem' }} data-testid="licence-note">
      <Icon name={l.state === 'ending' ? 'clock' : 'warning'} />
      <div className="grow">
        <b>{l.state === 'ending' ? `Your licence ends on ${until}` : l.state === 'grace' ? (l.installed ? `Your licence ended on ${until}` : 'No licence is installed yet') : 'Your licence has ended'}</b>
        <div className="small">{l.state === 'lapsed' ? 'Everyone keeps their work. Adding people and planning sessions start again when it is renewed.' : l.state === 'grace' ? `Everything works until ${stops}. After that no one can be added and no new sessions planned.` : 'Contact BrainADZ to renew it.'}</div>
      </div>
      <button className="btn" onClick={onOpen}>Licence</button>
    </div>
  );
}

// The way between this device alone and an organisation, where there is one: the Android app
// asks for the server's address, and Windows has its own server beside this page.
function OtherPlace() {
  if (app) return <button className="side-item" onClick={() => app.menu()}><Icon name="web" /><span>{DEVICE ? 'Connect' : 'Server'}</span></button>;
  if (DEVICE && location.pathname.startsWith('/device/')) return <button className="side-item" onClick={() => { localStorage.removeItem(START_KEY); location.href = '/'; }}><Icon name="user" /><span>Sign in</span></button>;
  return null;
}

function DriveChip({ board, state, onRetry }) {
  const name = DRIVES[board.backup];
  if (state?.state === 'failed') return <button className="sync-chip sync-failed" title={state.error} onClick={state.code === 'drive_changed' ? undefined : onRetry}><Icon name="cloud" size={14} />{state.code === 'drive_changed' ? `${name}: open to resolve` : `${name}: try again`}</button>;
  return <span className={`sync-chip ${state?.state === 'saved' ? 'sync-synced' : ''}`}><Icon name="cloud" size={14} />{state?.state === 'saving' ? `Saving ${Math.round(state.progress * 100)}%` : name}</span>;
}

export function fmtBytes(n) {
  if (!n && n !== 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}
