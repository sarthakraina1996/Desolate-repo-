import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { get } from '../lib/api.js';
import { listBoards, deleteBoard, storageEstimate, requestPersistence } from '../lib/idb.js';
import { createBoard, openPackage, isPackage } from '../lib/boards.js';
import { subscribe, statusOf, STATE_LABEL, pull, forgetLocally, deleteRemote } from '../lib/sync.js';
import { DESTINATION, DRIVES, driveReturn, backupIfDue, useBackups } from '../lib/drives.js';
import { DriveDialog } from '../board/Drives.jsx';
import { loadDisplayProfile } from '../lib/display.js';
import { Icon } from '../ui/icons.jsx';
import { ALONE, CLAUDE, DEVICE, STORE } from '../edition.js';
import { app } from '../lib/native.js';
import { START_KEY } from './Welcome.jsx';
import StartBoard, { forgetStartInk, startInk } from './StartBoard.jsx';
import AppShell from '../ui/Shell.jsx';
import { PageHead, Dialog, ErrorText, useAction, useRouter, useToast, timeAgo, fmtDate } from '../ui/common.jsx';
import { can } from '@shared/roles.js';

const TemplateStrip = lazy(() => import('../board/Templates.jsx').then((m) => ({ default: m.TemplateStrip })));
const TemplateGallery = lazy(() => import('../board/Templates.jsx').then((m) => ({ default: m.TemplateGallery })));
const FIRST = 6; // boards on the start page; the rest are under My boards
const ACCEPT = '.brightboard,.zip,.pdf,.png,.jpg,.jpeg,.webp,.gif,.svg,.xlsx,.xlsm,.csv,.tsv,.docx,.pptx,.dxf,.stl,.obj,.glb,.gltf,.ifc,.epub,.txt,.md,.markdown';
const TYPE_ICON = { board: 'board', pdf: 'paper', image: 'image', workbook: 'data', document: 'book', slides: 'screen', model: 'model', drawing: 'ruler', sim: 'graph' };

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

  const newBoard = ({ files = [], open = null, ink = [], title } = {}) => run(async () => {
    requestPersistence();
    const profile = await loadDisplayProfile(u.id, { online: false });
    const storage = orgAllowed && u.profile?.saveDestination === 'organisation' ? 'org' : 'device';
    const b = await createBoard(u.id, { title, workspace, ink, layout: files.length ? 'two' : profile.layout, files, storage, backup: mayDrive ? DESTINATION[u.profile?.saveDestination] : null });
    if (ink.length) forgetStartInk(u.id);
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
  const find = (boards?.length > 0 || q) && <label className="find"><Icon name="search" size={20} /><input type="search" placeholder="Search boards" aria-label="Search boards" value={q} onChange={(e) => setQ(e.target.value)} /></label>;
  const create = mayCreate && <button className="btn primary" disabled={busy} onClick={() => newBoard({ ink: view === 'home' ? startInk(u.id) : [] })}><Icon name="plus" />New board</button>;
  const pickTemplate = (x) => newBoard({ open: `template:${x.id}`, title: x.name });

  return (
    <div className="drop-area"
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); openFiles(e.dataTransfer.files); }}>
      <AppShell me={me} refresh={refresh} offline={offline} onSignOut={onSignOut} at={view} extra={<OtherPlace />} className="home">
        <input ref={fileInput} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { openFiles(e.target.files); e.target.value = ''; }} />
        {view === 'templates' ? <PageHead title="Templates" lead="Everything on them is yours to change once it is on the board." side={create} />
          : view === 'boards' ? <PageHead title="My boards" side={<>{find}{create}</>} />
          : <PageHead title={`${greeting}${name ? `, ${name}` : ''}`} side={<>{find}{create}</>} />}
        {me.licence && ['ending', 'grace', 'lapsed'].includes(me.licence.state) && <LicenceNote licence={me.licence} onOpen={() => go('/admin?tab=org')} />}
        <ErrorText>{error}</ErrorText>

        {view === 'templates' && <Suspense fallback={<p className="muted">Loading…</p>}><TemplateGallery workspace={workspace} everything onPick={pickTemplate} /></Suspense>}

        {view === 'home' && !q && <>
          <div className={`hero${last || next || !mayCreate ? '' : ' alone'}`}>
            {mayCreate && <StartBoard user={u.id} busy={busy} toast={toast} onOpen={(ink) => newBoard({ ink })} />}
            <div className="hero-side">
              {next && (
                <button className="next-card" onClick={() => go(next.status === 'live' ? `/live/${next.id}` : '/live')}>
                  <span className="tinted coral"><Icon name="live" /></span>
                  <span><b>{next.title}</b><span>{next.status === 'live' ? 'Live now' : `Today at ${new Date(next.scheduledFor).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}</span></span><Icon name="next" size={20} />
                </button>
              )}
              {last && (
                <section className="resume" aria-label="Where you left off">
                  <span className="resume-thumb" aria-hidden="true">{last.thumbnail ? <img src={last.thumbnail} alt="" /> : <Icon name="board" size={40} />}</span>
                  <div><p className="small muted">Where you left off, {timeAgo(last.updatedAt)}</p>
                    <h2 className="h2">{last.title}</h2></div>
                  <button className="btn primary" aria-label={`Resume board ${last.title}`} onClick={() => go(`/board/${last.id}`)}><Icon name="next" />Resume board</button>
                </section>
              )}
            </div>
          </div>
          <div className="quick">
            {mayCreate && <Quick icon="files" tint="sky" title="Open a file" text="PDF, slides, Word, 3D" onClick={() => fileInput.current.click()} disabled={busy} />}
            {mayCreate && <Quick icon="template" tint="honey" title="Use a template" text={workspace === 'corporate' ? 'Kanban, SWOT, timeline' : 'Lesson plan, mind map'} onClick={() => go('/templates')} />}
            {!ALONE && <Quick icon={can(u, 'session.run') ? 'calendar' : 'live'} tint="mint" title={can(u, 'session.run') ? 'Plan a session' : 'Live sessions'} text={can(u, 'session.run') ? 'Classroom or meeting' : 'Join your class or team'} onClick={() => go('/live')} disabled={offline} />}
            {mayDrive && <Quick icon="cloud" tint="lilac" title="Your drives" text="Google Drive, OneDrive" onClick={() => setDrive({})} disabled={offline} />}
          </div>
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
                <p className="muted">{q ? 'Try another word from the title.' : mayCreate ? `${view === 'home' ? 'Write on the board above' : 'Start a new board'}, or drop a file anywhere on this page.` : 'Boards shared with you appear here.'}</p>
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
                          <Icon name="cloud" size={14} />{b.remoteAccess === 'view' ? 'View only' : STATE_LABEL[statusOf(b.id)?.state] || 'Server'}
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

        {view === 'home' && mayCreate && !q && (
          <section className="ready">
            <h2 className="h2">{workspace === 'corporate' ? 'Ready for a meeting' : 'Ready for a lesson'}</h2>
            <Suspense fallback={<div className="tpl-strip" />}>
              <TemplateStrip workspace={workspace} disabled={busy} onPick={pickTemplate} />
            </Suspense>
          </section>
        )}

        {view !== 'templates' && <footer className="home-foot">
          {storage?.quota && (
            <p className="small muted" >
              <Icon name="lock" size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Boards are {CLAUDE && orgAllowed ? 'kept on this device and privately on Claude, where only you can open them' : `stored privately on this device${u.displayName ? ` for ${u.displayName}` : ''}`}. Using {fmtBytes(storage.usage)} of {fmtBytes(storage.quota)} available.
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

function Quick({ icon, tint, title, text, ...rest }) {
  return <button className="quick-card" {...rest}><span className={`tinted ${tint}`}><Icon name={icon} /></span><span><b>{title}</b><span>{text}</span></span><Icon name="next" size={18} /></button>;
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
