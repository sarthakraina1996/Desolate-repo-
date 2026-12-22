import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { get, post, put } from '../lib/api.js';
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
import StartBoard, { forgetStartInk } from './StartBoard.jsx';
import { TopBar, Dialog, ErrorText, useAction, useRouter, useToast, timeAgo, fmtDate } from '../ui/common.jsx';
import { can, ROLE_LABELS } from '@shared/roles.js';

const TemplateStrip = lazy(() => import('../board/Templates.jsx').then((m) => ({ default: m.TemplateStrip })));
const FIRST = 9; // boards shown before “Show all”
const ACCEPT = '.brightboard,.zip,.pdf,.png,.jpg,.jpeg,.webp,.gif,.svg,.xlsx,.xlsm,.csv,.tsv,.docx,.pptx,.dxf,.stl,.obj,.glb,.gltf,.ifc,.epub,.txt,.md,.markdown';
const TYPE_ICON = { board: 'board', pdf: 'paper', image: 'image', workbook: 'data', document: 'book', slides: 'screen', model: 'model', drawing: 'ruler', sim: 'graph' };

export default function Home({ me, refresh, offline, onSignOut }) {
  const { go } = useRouter();
  const toast = useToast();
  const u = me.user;
  const workspace = u.profile?.workspace || u.workspaces[0];
  const [boards, setBoards] = useState(null);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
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
  const switchSpace = () => run(async () => { await put('/api/me/profile', { workspace: workspace === 'corporate' ? 'education' : 'corporate' }); await refresh(); });

  return (
    <div className="shell"
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); openFiles(e.dataTransfer.files); }}>
      <TopBar>
        {ALONE ? <button className="btn" onClick={switchSpace} title="Switch between lessons and meetings"><Icon name="board" />{workspace === 'corporate' ? 'Corporate' : 'Education'}</button>
          : <span className="where">{me.logo && <img className="org-logo" src={me.logo} alt="" />}<span>{u.tenant?.name}</span><span className="muted">{ROLE_LABELS[u.role] || u.role}</span></span>}
        {!ALONE && <button className="btn" onClick={() => go('/live')} disabled={offline}><Icon name="studio" />Live</button>}
        {['members.manage', 'policy.manage', 'audit.view'].some((p) => can(u, p)) && <button className="btn" onClick={() => go('/admin')} disabled={offline}><Icon name="user" />Admin</button>}
        <OtherPlace />
        <button className="btn icon-only" onClick={() => go('/settings/display')} aria-label="Display settings" title="Display settings"><Icon name="settings" /></button>
        {!ALONE && <button className="btn icon-only" aria-label="Sign out" title="Sign out" onClick={async () => { forgetStartInk(u.id); await post('/api/auth/logout').catch(() => {}); onSignOut(); }}><Icon name="signout" /></button>}
      </TopBar>
      <main className="home">
        <div className="wall">
          <div className="wall-in">
            <StartBoard user={u.id} title={`${greeting}${name ? `, ${name}` : ''}`} canWrite={can(u, 'board.create')} busy={busy} toast={toast} onNew={(ink) => newBoard({ ink })} />
            <div className="wall-list">
              {next && <WallAction icon="studio" className="now" title={next.title} text={next.status === 'live' ? 'Live now' : `Today at ${new Date(next.scheduledFor).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`} onClick={() => go(next.status === 'live' ? `/live/${next.id}` : '/live')} />}
              {can(u, 'board.create') && <>
                <WallAction icon="files" title="Open a file" text="PDF, slides, Word, workbook, drawing, 3D model or .brightboard" onClick={() => fileInput.current.click()} disabled={busy} />
                <WallAction icon="template" title="Start from a template" text={workspace === 'corporate' ? 'Kanban, SWOT, timeline and more' : 'Lesson plan, mind map and more'} onClick={() => newBoard({ open: 'templates' })} disabled={busy} />
              </>}
              {!ALONE && <WallAction icon="calendar" title={can(u, 'session.run') ? 'Schedule a session' : 'Live sessions'} text={can(u, 'session.run') ? 'Private classroom or meeting' : 'Join your class or team'} onClick={() => go('/live')} disabled={offline} />}
            </div>
          </div>
        </div>
        <input ref={fileInput} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { openFiles(e.target.files); e.target.value = ''; }} />
        <div className="content">
        {me.licence && ['ending', 'grace', 'lapsed'].includes(me.licence.state) && <LicenceNote licence={me.licence} onOpen={() => go('/admin?tab=org')} />}
        <ErrorText>{error}</ErrorText>

        <section className="recent">
          <div className="spread" style={{ flexWrap: 'wrap' }}>
            <h2 className="h2">Recent boards</h2>
            <div className="row home-find">
            {mayDrive && <button className="btn" disabled={offline} onClick={() => setDrive({})}><Icon name="cloud" />Your drives</button>}
            {(boards?.length > 0 || q) && <input className="input" style={{ maxWidth: '20rem', minHeight: '3rem' }} type="search" placeholder="Search boards" aria-label="Search boards" value={q} onChange={(e) => setQ(e.target.value)} />}
            </div>
          </div>
          {boards === null ? <p className="muted" style={{ padding: '2rem 0' }}>Loading…</p>
            : shown.length === 0 ? (
              <div className="empty">
                <span className="empty-boards" aria-hidden="true"><i /><i /><i /></span>
                <p className="h3">{q ? 'No boards match that search' : 'No boards on this device yet'}</p>
                <p className="muted">{q ? 'Try another word from the title.' : can(u, 'board.create') ? 'Write on the board above, or drop a file anywhere on this page.' : 'Boards shared with you appear here.'}</p>
              </div>
            ) : (
              <div className={`board-grid${!q && shown.length > 4 ? ' lead' : ''}`}>
                {(all || q ? shown : shown.slice(0, FIRST)).map((b) => (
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
          {!all && !q && shown.length > FIRST && <button className="btn show-all" onClick={() => setAll(true)}>Show all {shown.length} boards</button>}
        </section>

        {can(u, 'board.create') && !q && (
          <section className="ready">
            <h2 className="h2">{workspace === 'corporate' ? 'Ready for a meeting' : 'Ready for a lesson'}</h2>
            <Suspense fallback={<div className="tpl-strip" />}>
              <TemplateStrip workspace={workspace} disabled={busy} onPick={(t) => newBoard({ open: `template:${t.id}`, title: t.name })} />
            </Suspense>
          </section>
        )}

        <footer className="home-foot">
          {storage?.quota && (
            <p className="small muted" >
              <Icon name="lock" size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> Boards are {CLAUDE && orgAllowed ? 'kept on this device and privately on Claude, where only you can open them' : `stored privately on this device${u.displayName ? ` for ${u.displayName}` : ''}`}. Using {fmtBytes(storage.usage)} of {fmtBytes(storage.quota)} available.
            </p>
          )}
          {!ALONE && <button className="linkbtn small" style={{ marginTop: '0.5rem' }} disabled={offline} onClick={() => go('/settings/data')}>Your data and privacy</button>}
          {DEVICE && <p className="small muted" style={{ marginTop: '0.5rem' }}>These boards are only on this device. Save a copy of the ones you need. Live classes, attendance and shared boards come with an organisation’s Bright Board server.</p>}
          {CLAUDE && <p className="small muted" style={{ marginTop: '0.5rem' }}>Live classes, attendance, people, drives and class lists need the full Bright Board server and are not part of this edition.</p>}
        </footer>
        </div>
      </main>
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

function WallAction({ icon, title, text, className = '', ...rest }) {
  return <button className={`wall-action ${className}`} {...rest}><Icon name={icon} size={28} /><span><b>{title}</b><span>{text}</span></span></button>;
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
  if (app) return <button className="btn" onClick={() => app.menu()}><Icon name="web" />{DEVICE ? 'Connect' : 'Server'}</button>;
  if (DEVICE && location.pathname.startsWith('/device/')) return <button className="btn" onClick={() => { localStorage.removeItem(START_KEY); location.href = '/'; }}><Icon name="user" />Sign in</button>;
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
