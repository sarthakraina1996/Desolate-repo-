import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSyncStatus, STATE_LABEL, setStorage, versions as loadVersions, restoreVersion } from '../lib/sync.js';
import { Icon } from '../ui/icons.jsx';
import { PageHead, Field, ErrorText, useAction, useModal, useToast, fmtTime } from '../ui/common.jsx';
import { thumbnailOf, buildPackage, download, safeName, pageSvg, svgToPng } from './exports.js';
import { can } from '@shared/roles.js';
import { ALONE, CLAUDE, DEVICE, STORE } from '../edition.js';
import { DriveRows } from './Drives.jsx';
import { EXTENSION } from '@shared/package.js';

// Save session: the board is always kept on this device; this screen names it, writes a
// portable .brightboard copy and exports pages. Drives stay off until connected and chosen.
export default function SaveSession({ board, me, store, onClose, offline }) {
  const toast = useToast();
  const sync = useSyncStatus(board.id);
  const orgAllowed = !board.marking && me.user.permissions?.includes('storage.org'); // a copy being marked goes back to its assignment, nowhere else
  const onServer = board.storage === 'org';
  const mayExport = can(me.user, 'board.export'), mayDownload = board.remoteAccess !== 'view' || can(me.user, 'board.download');
  const [history, setHistory] = useState(null);
  const refreshHistory = () => loadVersions(board.id).then(setHistory, (e) => setHistory({ error: e.message, versions: [] }));
  useEffect(() => { if (onServer && !offline) refreshHistory(); }, [onServer, offline, sync?.version]);
  const toggleServer = (on) => store.change((b) => { setStorage(me.user.id, b, on); });
  const restore = (v) => run(async () => {
    const n = await restoreVersion(me.user.id, board.id, v);
    toast(`Restored version ${v} as version ${n}`);
    onClose();
  });
  const [title, setTitle] = useState(board.title);
  const { busy, error, run } = useAction();
  const files = board.panes.filter((p) => p.type !== 'empty');
  const boardPane = files.find((p) => p.id === board.layout.active && p.type === 'board') || files.find((p) => p.type === 'board');
  const notesCount = files.reduce((n, p) => n + (p.type === 'board' ? p.pages.reduce((a, pg) => a + pg.objects.length, 0) : Object.values(p.annotations || {}).reduce((a, l) => a + l.length, 0)), 0);

  const rename = () => { if (title.trim() && title !== board.title) store.change((b) => { b.title = title.trim().slice(0, 120); }); };

  const saveToDevice = () => run(async () => {
    rename();
    await store.save();
    const blob = await buildPackage(board, me.user.id, { author: me.user.profile?.preferredName || me.user.displayName });
    await download(blob, safeName(title) + EXTENSION);
    toast(CLAUDE ? 'Copy saved. Open it here with “Open a file”.' : `Saved ${safeName(title)}${EXTENSION}`);
  });
  const studentCopy = () => run(async () => {
    rename();
    const blob = await buildPackage(board, me.user.id, { audience: 'student' });
    await download(blob, `${safeName(title)} (student copy)${EXTENSION}`);
    toast('Student copy saved');
  });
  const exportPage = (fmt) => run(async () => {
    if (!boardPane) throw new Error('There is no page with notes to export.');
    const { svg, width, height } = await pageSvg(boardPane, me.user.id, { fonts: fmt !== 'svg' });
    const name = `${safeName(title)} - ${safeName(boardPane.title)} p${(boardPane.page || 0) + 1}`;
    if (fmt === 'svg') await download(new Blob([svg], { type: 'image/svg+xml' }), `${name}.svg`);
    else await download(await svgToPng(svg, width, height), `${name}.png`);
  });

  const box = useRef(null);
  const close = useRef(onClose); close.current = onClose;
  const picture = useMemo(() => { try { return thumbnailOf(board); } catch { return null; } }, [board]);
  const leave = useCallback(() => close.current(), []);
  useModal(box, leave, { screen: true });
  return (
    <div ref={box} tabIndex={-1} className="save-screen" role="dialog" aria-modal="true" aria-labelledby="save-title">
      <div className="content" style={{ maxWidth: '78rem' }}>
        <PageHead kicker={<>{board.workspace === 'corporate' ? 'Workshop' : 'Lesson'} · {me.user.profile?.subject || me.user.tenant?.name}</>} id="save-title" title="Save session"
          lead={<>Keep an editable board and choose what {board.workspace === 'corporate' ? 'participants' : 'students'} receive.</>}
          side={<button className="btn ghost icon-only" onClick={() => { rename(); onClose(); }} aria-label="Close"><Icon name="close" /></button>} />
        <div className="display-grid">
          <section className="card">
            <h2 className="h2">Storage</h2>
            {picture && <span className="board-thumb save-thumb"><img src={picture} alt="" /></span>}
            <div style={{ margin: '1.5rem 0 0.5rem' }}>
              <Field label="Session name"><input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onBlur={rename} /></Field>
            </div>
            <div className="listrow">
              <Icon name="board" />
              <div className="grow"><b>This device</b><div className="sub">Saved automatically · a .brightboard copy goes to your Downloads</div></div>
              <span className="chip green"><Icon name="check" size={16} />Saved here</span>
            </div>
            {!DEVICE && <div className="listrow" data-testid="org-storage">
              <Icon name="cloud" />
              <div className="grow">
                <b>{CLAUDE ? 'Claude' : me.desktop ? `${me.user.tenant?.name || 'Organisation'} server` : 'Cloud'}</b>
                <div className="sub">
                  {!orgAllowed ? (CLAUDE ? 'Not available in this view, so boards stay on this device' : 'Not enabled for your account')
                    : onServer ? <>Versioned copy · {sync ? STATE_LABEL[sync.state] : 'Waiting to save'}{sync?.error ? ` · ${sync.error}` : ''}</>
                      : CLAUDE ? 'Private to you · keeps versions and opens on your other devices' : `On the ${me.user.tenant?.name || 'organisation'} server · keeps versions and opens on your other displays`}
                </div>
              </div>
              {orgAllowed && (onServer
                ? <button className="linkbtn" onClick={() => toggleServer(false)} title={`New changes stay on this device. The copy on ${STORE} stays until you delete it.`}>Stop saving here</button>
                : <button className="linkbtn" onClick={() => toggleServer(true)}>{CLAUDE ? 'Keep on Claude' : 'Keep in the cloud'}</button>)}
            </div>}
            {me.user.permissions?.includes('storage.cloud') && <DriveRows board={board} me={me} store={store} offline={offline} rename={rename} />}
            <div className="well" style={{ marginTop: '1.25rem' }}>
              <b>Private by default</b>
              <p className="small muted" style={{ marginTop: '0.25rem' }}>{CLAUDE ? 'Other people who open this page cannot see your boards. Astra sends Claude only the part you choose when you ask.' : DEVICE ? 'Nothing leaves this device. If it is lost or reset the boards go with it, so save a copy of the ones you need.' : 'Nothing leaves this device until you choose a server or drive for this board.'} Bright Board files hold your board, notes and originals, never passwords or sign-in tokens.</p>
            </div>
            {onServer && (
              <div style={{ marginTop: '1.25rem' }}>
                <h3 className="h3" style={{ fontSize: '1.0625rem' }}>Versions</h3>
                {offline ? <p className="small muted">Version history needs a connection.</p>
                  : !history ? <p className="small muted">Loading…</p>
                    : history.error ? <p className="small error">{history.error}</p>
                      : history.versions.length === 0 ? <p className="small muted">No versions yet.</p>
                        : (
                          <ul className="version-list" data-testid="versions">
                            {history.versions.slice(0, 8).map((v, i) => (
                              <li key={v.version}>
                                <span><b>v{v.version}</b> · {fmtTime(v.createdAt)} · {v.author}{v.note ? ` · ${v.note}` : ''}</span>
                                {i === 0 ? <span className="small muted">Current</span>
                                  : <button className="linkbtn" disabled={busy} onClick={() => restore(v.version)}>Restore</button>}
                              </li>
                            ))}
                          </ul>
                        )}
              </div>
            )}
          </section>
          <section className="card">
            <h2 className="h2">{board.workspace === 'corporate' ? 'Participant copy' : 'Student copy'}</h2>
            <p className="muted" style={{ marginTop: '0.375rem' }}>Review the files before sharing.</p>
            {files.map((p) => (
              <div key={p.id} className="listrow">
                <Icon name={p.type === 'board' ? 'pen' : p.type === 'pdf' ? 'paper' : p.type === 'image' ? 'image' : { document: 'book', slides: 'screen', drawing: 'ruler', model: 'model', sim: 'play', game: 'game' }[p.type] || 'data'} />
                <div className="grow"><b>{p.title}</b><div className="sub">{p.type === 'board' ? `Whiteboard · ${p.pages.length} page${p.pages.length > 1 ? 's' : ''}` : p.type === 'pdf' ? `PDF · ${p.pageCount} pages · original + notes` : p.type === 'image' ? 'Image · original + notes' : p.type === 'document' ? `Document · ${p.pageCount || 1} sections · original + notes` : p.type === 'slides' ? `Slides · ${p.pageCount || 1} · original + notes` : p.type === 'drawing' ? 'Drawing · original + notes' : p.type === 'model' ? (p.builtin ? 'Built-in 3D model' : '3D model · original file') : p.type === 'sim' ? 'Simulation and its settings' : p.type === 'game' ? 'Game and its answers' : 'Workbook · original file'}</div></div>
                {p.type === 'game' ? <span className="chip grey">Left out: holds the answers</span> : <span className="chip green"><Icon name="check" size={16} />Included</span>}
              </div>
            ))}
            {!ALONE && <div className="listrow">
              <Icon name="studio" />
              <div className="grow"><b>Session replay</b><div className="sub">Recordings are shared from Live, separately from this copy</div></div>
              <span className="chip grey">Not included</span>
            </div>}
            <p className="muted small" style={{ marginTop: '1rem' }}>Attendance, private messages and answer keys stay out of the {board.workspace === 'corporate' ? 'participant' : 'student'} copy. {notesCount} note{notesCount === 1 ? '' : 's'} on this board.</p>
            <div className="row" style={{ flexWrap: 'wrap', marginTop: '1.25rem' }}>
              <button className="btn" disabled={busy || !mayDownload} onClick={studentCopy}><Icon name="share" />Save {board.workspace === 'corporate' ? 'participant' : 'student'} copy</button>
              {mayExport && <><button className="btn" disabled={busy || !boardPane} onClick={() => exportPage('png')}><Icon name="download" />Page as PNG</button>
              <button className="btn" disabled={busy || !boardPane} onClick={() => exportPage('svg')}>SVG</button></>}
            </div>
          </section>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="spread" style={{ marginTop: '2rem' }}>
          <button className="btn" onClick={() => { rename(); onClose(); }}>Back to board</button>
          <button className="btn primary lg" disabled={busy || !mayDownload} title={mayDownload ? undefined : 'This board was shared with you to view'} onClick={saveToDevice}><Icon name="save" />{busy ? 'Saving…' : 'Save to device'}</button>
        </div>
      </div>
    </div>
  );
}
