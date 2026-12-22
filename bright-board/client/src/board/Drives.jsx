// Google Drive and OneDrive: connect, keep a board's copy there, open a board from there.
import { useEffect, useState } from 'react';
import { put } from '../lib/api.js';
import { DRIVES, DESTINATION, listDrives, connectDrive, disconnectDrive, driveFiles, boardFile, saveToDrive, openFromDrive, useBackups } from '../lib/drives.js';
import { Icon } from '../ui/icons.jsx';
import { Dialog, ErrorText, useAction, useToast, fmtTime } from '../ui/common.jsx';

const why = (d) => (!d.configured ? 'Not set up on this server yet' : !d.allowed ? 'Your organisation has turned this off' : null);

function useDrives(offline) {
  const [drives, setDrives] = useState(null);
  const load = () => (offline ? setDrives([]) : listDrives().then(setDrives, () => setDrives([])));
  useEffect(() => { load(); }, [offline]);
  return [drives, load];
}
function useDisconnect(load) {
  const toast = useToast();
  return async (d) => {
    const r = await disconnectDrive(d.id);
    await load();
    toast(r.revoked ? `${d.label} disconnected. Your files there are untouched.` : `${d.label} disconnected here. To remove the app completely, open your account’s app access page.`,
      r.removeUrl ? { label: 'Open it', run: () => window.open(r.removeUrl, '_blank', 'noopener') } : undefined, r.removeUrl ? 12000 : undefined);
  };
}

// The two drive rows on the Save session screen.
export function DriveRows({ board, me, store, offline, rename }) {
  const toast = useToast(), state = useBackups()(board.id);
  const [drives, load] = useDrives(offline);
  const [files, setFiles] = useState({});
  const { busy, error, run } = useAction();
  const disconnect = useDisconnect(load);
  useEffect(() => { for (const d of drives || []) if (d.connected) boardFile(d.id, board.id).then((f) => setFiles((x) => ({ ...x, [d.id]: f })), () => {}); }, [drives]);
  const save = (d, mode) => run(async () => {
    rename(); await store.save();
    try { const f = await saveToDrive(me.user, store.board, d.id, { mode }); setFiles((x) => ({ ...x, [d.id]: f })); toast(`Saved to ${d.label} as ${f.name}`); }
    catch (e) { if (e.code === 'drive_reconnect') load(); if (e.code !== 'drive_changed') throw e; }
  });
  const keep = (d, on) => { store.change((b) => { b.backup = on ? d.id : null; }); if (on && !files[d.id]) save(d); };
  if (offline) return <div className="listrow"><Icon name="cloud" /><div className="grow"><b>Google Drive and OneDrive</b><div className="sub">Need a connection</div></div></div>;
  return (
    <div data-testid="drives">
      {(drives || []).map((d) => {
        const f = files[d.id], mine = state?.drive === d.id ? state : null, saving = mine?.state === 'saving', changed = mine?.state === 'failed' && mine.code === 'drive_changed';
        const off = why(d);
        return (
          <div key={d.id} className="drive-row" data-testid={`drive-${d.id}`}>
            <div className="listrow">
              <Icon name="cloud" />
              <div className="grow">
                <b>{d.label}</b>
                <div className="sub" aria-live="polite">
                  {off || (d.reconnect ? 'Access ended. Connect again to keep saving.'
                    : !d.connected ? 'Optional · only the boards you choose'
                      : saving ? `Saving… ${Math.round((mine.progress || 0) * 100)}%`
                        : <>{d.account}{f ? ` · saved ${fmtTime(f.savedAt)}` : ' · this board is not there'}</>)}
                </div>
                {saving && <progress value={mine.progress || 0} max="1" aria-label={`Saving to ${d.label}`} />}
              </div>
              {off ? <span className="small muted">Unavailable</span>
                : !d.connected ? <button className="linkbtn" disabled={busy} onClick={() => run(async () => { rename(); await store.save(); await connectDrive(d.id, `/board/${board.id}`); })}>{d.reconnect ? 'Connect again' : 'Connect'}</button>
                  : <button className="linkbtn" disabled={busy || saving} onClick={() => save(d)}>{f ? 'Save again' : 'Save here'}</button>}
            </div>
            {d.connected && !off && (
              <div className="drive-more">
                <label className="check"><input type="checkbox" checked={board.backup === d.id} disabled={busy} onChange={(e) => keep(d, e.target.checked)} /><span>Keep this board’s copy up to date<span className="small muted"> · saves when you close it</span></span></label>
                <span className="row">
                  {f?.webUrl && <a className="linkbtn" href={f.webUrl} target="_blank" rel="noopener noreferrer">Show in {d.label}</a>}
                  <button className="linkbtn quiet" disabled={busy} onClick={() => run(() => disconnect(d))}>Disconnect</button>
                </span>
              </div>
            )}
            {changed && (
              <div className="drive-changed" role="alert">
                <p><b>{mine.error}</b> Nothing was replaced.</p>
                <div className="row"><button className="btn" disabled={busy} onClick={() => save(d, 'copy')}>Save as a new file</button><button className="btn" disabled={busy} onClick={() => save(d, 'replace')}>Replace that copy</button></div>
              </div>
            )}
          </div>
        );
      })}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

// From the home screen: the boards in a drive, and what new boards should do.
export function DriveDialog({ me, refresh, onOpen, onClose, start }) {
  const [drives, load] = useDrives(false);
  const [pick, setPick] = useState(start || null), [files, setFiles] = useState(null);
  const { busy, error, run } = useAction();
  const disconnect = useDisconnect(load);
  const cur = drives?.find((d) => d.id === pick) || drives?.find((d) => d.connected) || drives?.[0];
  useEffect(() => { setFiles(null); if (cur?.connected) run(async () => setFiles(await driveFiles(cur.id).catch((e) => { setFiles([]); if (e.code === 'drive_reconnect') load(); throw e; }))); }, [cur?.id, cur?.connected]);
  const dest = Object.keys(DESTINATION).find((k) => DESTINATION[k] === cur?.id), [saveTo, setSaveTo] = useState(me.user.profile?.saveDestination), always = saveTo === dest;
  const setAlways = (on) => { const was = saveTo, v = on ? dest : 'device'; setSaveTo(v); run(async () => { try { await put('/api/me/profile', { saveDestination: v }); await refresh(); } catch (e) { setSaveTo(was); throw e; } }); };
  const off = cur && why(cur);
  return (
    <Dialog title="Your drives" wide onClose={onClose}>
      <div className="seg" role="group" aria-label="Drive">{(drives || []).map((d) => <button key={d.id} aria-pressed={cur?.id === d.id} onClick={() => setPick(d.id)}>{d.label}</button>)}</div>
      {!cur ? <p className="muted">Loading…</p> : off ? <p className="muted" style={{ margin: '1.5rem 0' }}>{off}. {!cur.configured && 'An administrator adds the app’s own sign-in details on the server first.'}</p>
        : !cur.connected ? (
          <div className="drive-empty">
            <p className="h3">{cur.reconnect ? `${cur.label} needs you to connect again` : `Connect ${cur.label}`}</p>
            <p className="muted">Bright Board can see only {cur.id === 'google' ? 'files it creates there' : 'its own folder there'}, nothing else in your drive. Signing in stays separate.</p>
            <button className="btn primary" disabled={busy} onClick={() => run(() => connectDrive(cur.id, '/'))}>Connect {cur.label}</button>
          </div>
        ) : (
          <>
            <p className="small muted" style={{ marginTop: '1rem' }}>Connected as {cur.account} <button className="linkbtn quiet" disabled={busy} onClick={() => run(() => disconnect(cur))}>Disconnect</button></p>
            <ul className="drive-files" data-testid="drive-files">
              {files?.map((f) => <li key={f.id}><button disabled={busy} onClick={() => run(async () => { onOpen(await openFromDrive(me.user, cur.id, f)); })}><Icon name="board" size={22} /><span><b>{f.name.replace(/\.brightboard$/i, '')}</b><span>{fmtTime(f.modifiedAt)}</span></span></button></li>)}
            </ul>
            {!files ? <p className="muted">Looking…</p> : !files.length && !error && <p className="muted">No Bright Board files there yet. Save one from a board’s Save session screen.</p>}
            <label className="check" style={{ marginTop: '1.25rem' }}><input type="checkbox" checked={always} disabled={busy} onChange={(e) => setAlways(e.target.checked)} /><span>Keep a copy of every new board in {cur.label}<div className="small muted">Boards you already have stay as they are.</div></span></label>
          </>
        )}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}
export { DRIVES };
