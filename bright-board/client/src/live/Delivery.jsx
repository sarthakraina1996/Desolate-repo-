// Recordings, made in a session or on the board alone, and sharing them: a preview of audience, content, permissions
// and expiry before any link exists; then the secure link by copy, QR, the device's share sheet,
// a WhatsApp message the host sends themselves, or email through the organisation's mail with
// per-person tracking. Bright Board never sends a WhatsApp message on anyone's behalf.
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Dialog, ErrorText, LoadingState, useAction, useToast } from '../ui/common.jsx';
import { api, get, post, put } from '../lib/api.js';
import { ForWhom, useWho, firstChoice, audienceBody, whoProblem, chosenIn, WhatsAppList } from './ForWhom.jsx';
import { download } from '../lib/download.js';
import { fmtBytes, fmtDuration } from './Recording.jsx';

const EXPIRY = [[24, '1 day'], [168, '7 days'], [720, '30 days']];
const when = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function RecordingsDialog({ sessionId, openShare, onClose }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // Coming from the review's "Share…", the share dialog opens once for that recording.
  const autoOpen = useRef(openShare);
  const load = () => get(sessionId ? `/api/live/sessions/${encodeURIComponent(sessionId)}/recordings` : '/api/live/recordings').then((d) => {
    setData(d);
    if (autoOpen.current) { const r = d.recordings.find((x) => x.id === autoOpen.current); autoOpen.current = null; if (r) setSharing(r); }
  }, (e) => setError(e.message));
  useEffect(() => { load(); }, [sessionId]);
  const revoke = async (sh) => { await post(`/api/live/shares/${sh.id}/revoke`); toast('Link turned off. Copies people already downloaded cannot be recalled.'); load(); };
  return (
    <Dialog title={sessionId ? 'Session recordings' : 'My recordings'} wide onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <ErrorText>{error}</ErrorText>
      {!data ? <LoadingState /> : !data.recordings.length ? <p className="muted">{sessionId ? 'No recordings are saved to this session.' : 'Nothing is saved yet. On a board, press B, Class, then Record.'} Recordings you make stay on your device until you save them from the review.</p> : (
        <div className="stack" style={{ gap: '0.75rem' }}>
          {data.recordings.map((r) => (
            <article key={r.id} className="rec-row" data-testid="recording-row">
              <div className="rec-row-head">
                <Icon name="play" size={28} />
                <div className="grow"><b>{r.title}</b><span className="sub">{r.session && `${r.session} · `}{fmtDuration(r.durationMs)} · {fmtBytes(r.sizeBytes)} · saved {when(r.createdAt)}{r.by ? ` by ${r.by}` : ''}</span></div>
                <button className="btn sm" onClick={() => setPlaying(r)}><Icon name="play" size={16} />Play</button>
                <button className="btn sm" onClick={() => download(`/api/live/recordings/${r.id}/file?download=1`, 'recording.webm').catch((e) => toast(e.message))}><Icon name="download" size={16} />Download</button>
                <button className="btn sm primary" onClick={() => setSharing(r)} data-testid="share-recording"><Icon name={r.alone ? 'send' : 'share'} size={16} />{r.alone ? 'Send' : 'Share'}</button>
                <button className="btn sm ghost icon-only" onClick={() => setDeleting(r)} aria-label={`Delete ${r.title}`}><Icon name="trash" size={16} /></button>
              </div>
              {r.shares.length > 0 && (
                <ul className="share-list">
                  {r.shares.map((sh) => (
                    <li key={sh.id}>
                      <span className={`chip ${sh.state === 'active' ? 'green' : 'grey'}`}>{sh.state === 'active' ? 'Active' : sh.state === 'expired' ? 'Expired' : 'Off'}</span>
                      <span className="grow small">{sh.access === 'members' ? 'Invited people' : 'Anyone with the link'} · {sh.allowDownload ? 'download allowed' : 'watch only'} · {sh.state === 'active' ? `until ${when(sh.expiresAt)}` : sh.revokedAt ? `turned off ${when(sh.revokedAt)}` : `ended ${when(sh.expiresAt)}`} · {sh.views} {sh.views === 1 ? 'view' : 'views'}
                        {sh.deliveries.sent + sh.deliveries.failed > 0 && <> · emailed {sh.deliveries.sent}{sh.deliveries.failed ? `, ${sh.deliveries.failed} failed` : ''}</>}</span>
                      {sh.state === 'active' && <button className="btn sm" onClick={() => revoke(sh)}>Turn off</button>}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
      {playing && (
        <Dialog title={playing.title} wide onClose={() => setPlaying(null)}>
          <video className="replay-video" src={`/api/live/recordings/${playing.id}/file`} controls autoPlay playsInline />
        </Dialog>
      )}
      {sharing && <ShareDialog recording={sharing} policy={data?.policy} onClose={() => { setSharing(null); load(); }} />}
      {deleting && (
        <Dialog title="Delete this recording?" onClose={() => setDeleting(null)} footer={<>
          <button className="btn" onClick={() => setDeleting(null)}>Keep it</button>
          <button className="btn danger" onClick={async () => { await api(`/api/live/recordings/${deleting.id}`, { method: 'DELETE' }); setDeleting(null); toast('Recording deleted. Its links no longer work.'); load(); }}>Delete</button>
        </>}>
          <p className="muted">The saved copy is removed and every link to it stops working. Copies people already downloaded cannot be recalled.</p>
        </Dialog>
      )}
    </Dialog>
  );
}

// Step 1: choose who, how long and whether to allow downloads; step 2: the link and channels.
export function ShareDialog({ recording, policy, onClose }) {
  const toast = useToast();
  const [opts, setOpts] = useState({ access: 'members', expiresInHours: 168, allowDownload: false });
  const [share, setShare] = useState(null);
  const [preview, setPreview] = useState(null);
  const [qr, setQr] = useState(null);
  const [confirmEmail, setConfirmEmail] = useState(false);
  const alone = !!recording.alone;
  const who = useWho();
  const [w, setW] = useState(null);
  useEffect(() => { if (alone && who && !w) setW(firstChoice(who)); }, [who]);
  const [wa, setWa] = useState(false);
  const linkOnly = alone && w?.mode === 'links';
  const { busy, error, run } = useAction();
  const create = () => run(async () => {
    if (alone) {
      const bad = whoProblem(w); if (bad) throw new Error(bad);
      await put(`/api/live/recordings/${recording.id}/audience`, audienceBody(w));
    }
    const r = await post(`/api/live/recordings/${recording.id}/shares`, linkOnly ? { ...opts, access: 'link' } : opts);
    setShare(r.share);
    setPreview(await get(`/api/live/shares/${r.share.id}/preview`));
  });
  useEffect(() => {
    if (!share?.url) return;
    import('qrcode').then((m) => m.toString(share.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })).then(setQr, () => setQr(null));
  }, [share?.url]);
  const message = share ? `Recording of “${recording.title}”: ${share.url}` : '';
  const sendEmail = (retry) => run(async () => {
    const r = await post(`/api/live/shares/${share.id}/email`, { url: share.url, retry });
    setShare((s) => ({ ...s, ...r.share }));
    setConfirmEmail(false);
    const d = r.share.deliveries;
    toast(d.failed ? `${d.sent} sent, ${d.failed} failed. You can retry the failed ones.` : `Sent to ${d.sent} ${d.sent === 1 ? 'person' : 'people'}.`);
  });

  const rules = (
    <>
          {!linkOnly && <fieldset className="rules">
            <legend>{alone ? 'Opening it' : 'Who can open it'}</legend>
            <label className="check"><input type="radio" name="access" checked={opts.access === 'members'} onChange={() => setOpts({ ...opts, access: 'members' })} /><span>{alone ? 'They sign in' : 'People invited to this session'}<span className="hint">They sign in with their Bright Board account to watch.</span></span></label>
            <label className="check"><input type="radio" name="access" checked={opts.access === 'link'} disabled={!policy?.shareLinks} onChange={() => setOpts({ ...opts, access: 'link' })} />
              <span>Anyone with the link<span className="hint">{policy?.shareLinks ? 'No sign-in. Anyone the link is forwarded to can watch until it expires.' : 'Your organisation has not allowed this. An admin can change it in Admin → Organisation.'}</span></span></label>
          </fieldset>}
          <div className="form-grid">
            <label className="field"><span className="label">Link expires after</span>
              <select className="select" value={opts.expiresInHours} onChange={(e) => setOpts({ ...opts, expiresInHours: Number(e.target.value) })}>{EXPIRY.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
            </label>
            <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={opts.allowDownload} onChange={(e) => setOpts({ ...opts, allowDownload: e.target.checked })} /><span>Allow download<span className="hint">Downloaded copies cannot be recalled later.</span></span></label>
          </div>
    </>
  );
  return (
    <Dialog title={wa ? 'Send it on WhatsApp' : alone ? 'Send the recording' : share ? 'Share the recording' : 'Before you share'} wide onClose={onClose} footer={share ? <>{wa && <button className="btn" onClick={() => setWa(false)}>Back</button>}<button className="btn primary" onClick={onClose}>Done</button></> : <>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={create} disabled={busy || (alone && !w)} data-testid="create-share">{alone ? <>Next<Icon name="next" /></> : <><Icon name="link" />Create secure link</>}</button>
    </>}>
      {!share ? (
        <div className="stack" style={{ gap: '1rem' }}>
          <div className="share-summary">
            <Icon name="play" size={28} />
            <div><b>{recording.title}</b><span className="sub">{fmtDuration(recording.durationMs)} · {fmtBytes(recording.sizeBytes)}</span></div>
          </div>
          {alone && <ForWhom who={who} value={w} onChange={setW} title="Who gets it?" link={!!policy?.shareLinks} />}
          {alone ? <details className="more-rules"><summary>{linkOnly || opts.access === 'link' ? 'Opens without signing in' : 'They sign in to watch'} · {EXPIRY.find(([h]) => h === opts.expiresInHours)[1]}{opts.allowDownload ? ' · download allowed' : ''}</summary><div className="rules-in">{rules}</div></details> : rules}
          <ErrorText>{error}</ErrorText>
        </div>
      ) : wa ? <WhatsAppList sessionId={recording.sessionId} text={message} /> : (
        <div className="share-grid">
          <div className="stack" style={{ gap: '1rem' }}>
            {preview && (
              <dl className="facts" data-testid="share-preview">
                <dt>Content</dt><dd>{preview.content.title} · {fmtDuration(preview.content.durationMs)}</dd>
                <dt>Audience</dt><dd>{share.access === 'link' && !(alone && preview.audience.kind !== 'links') ? 'Anyone with the link' : preview.audience.kind === 'links' ? 'People invited by link to this session' : `${preview.audience.kind === 'org' ? 'Everyone in your organisation' : preview.audience.kind === 'people' ? 'The people you chose' : preview.audience.groups.join(', ')} (${preview.audience.withEmail} with email${preview.audience.withoutEmail ? `, ${preview.audience.withoutEmail} without` : ''})`}</dd>
                <dt>Permissions</dt><dd>{share.access === 'link' && alone ? 'Opens without signing in. ' : ''}{share.allowDownload ? 'Watch and download' : 'Watch in the browser only'}</dd>
                <dt>Expires</dt><dd>{when(share.expiresAt)}</dd>
              </dl>
            )}
            <div className="field"><span className="label">Secure link</span>
              <div className="composer-row"><input className="input" readOnly value={share.url} aria-label="Secure link" data-testid="share-url" onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={async () => { await navigator.clipboard?.writeText(share.url).catch(() => {}); toast('Link copied'); }}><Icon name="copy" size={16} />Copy</button></div>
              <span className="hint">This link is shown only now. Keep it, or create a new one later.</span>
            </div>
            <div className="share-channels">
              {typeof navigator.share === 'function' && <button className="btn" onClick={() => navigator.share({ title: recording.title, text: `Recording of “${recording.title}”`, url: share.url }).catch(() => {})}><Icon name="share" />Share…</button>}
              {preview && preview.audience.kind !== 'links' && <button className={`btn${alone ? ' primary' : ''}`} onClick={() => setWa(true)} data-testid="share-wa-people"><Icon name="chat" />WhatsApp to each</button>}
              <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" data-testid="share-whatsapp"><Icon name="chat" />WhatsApp{preview && preview.audience.kind !== 'links' ? ' group' : ''}</a>
              {!(alone && preview?.mail !== 'none' && preview?.audience.withEmail) && <a className="btn" href={`mailto:?subject=${encodeURIComponent(`Recording: ${recording.title}`)}&body=${encodeURIComponent(message)}`}><Icon name="mail" />Write an email</a>}
              {(alone || share.access === 'members') && preview?.audience.kind !== 'links' && preview?.mail !== 'none' && (
                <button className={`btn${alone ? '' : ' primary'}`} onClick={() => setConfirmEmail(true)} disabled={busy || !preview?.audience.withEmail} data-testid="email-invited"><Icon name="mail" />{alone ? 'Email them' : 'Email invited people'}</button>
              )}
            </div>
            <p className="small muted">WhatsApp opens with the message written, for you to send. Bright Board does not send WhatsApp messages.</p>
            {(share.deliveries.sent + share.deliveries.failed + share.deliveries.queued) > 0 && (
              <div className="delivery-status" role="status" data-testid="delivery-status">
                <span className="chip green">{share.deliveries.sent} sent</span>
                {share.deliveries.queued > 0 && <span className="chip grey">{share.deliveries.queued} queued</span>}
                {share.deliveries.failed > 0 && <><span className="chip red">{share.deliveries.failed} failed</span><button className="btn sm" onClick={() => sendEmail(true)} disabled={busy}>Retry failed</button></>}
              </div>
            )}
            <ErrorText>{error}</ErrorText>
          </div>
          <figure className="share-qr">
            {qr ? <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label="QR code for the secure link" /> : <div className="qr" />}
            <figcaption className="small muted">Scan to open. {share.access === 'members' ? 'Viewers sign in first.' : ''}</figcaption>
          </figure>
        </div>
      )}
      {confirmEmail && preview && (
        <Dialog title="Email the link?" onClose={() => setConfirmEmail(false)} footer={<>
          <button className="btn" onClick={() => setConfirmEmail(false)}>Cancel</button>
          <button className="btn primary" onClick={() => sendEmail(false)} disabled={busy || preview.mail === 'none'} data-testid="confirm-email"><Icon name="mail" />Send {preview.audience.withEmail} {preview.audience.withEmail === 1 ? 'email' : 'emails'}</button>
        </>}>
          <p className="muted">Each person gets their own message with this link; no one sees who else received it. People who already got this link are not emailed again.{preview.mail === 'capture' ? ' This server keeps mail in its local test outbox, so nothing leaves this machine.' : preview.mail === 'none' ? ' This server has no mail set up: copy the link and send it yourself.' : ''}</p>
        </Dialog>
      )}
    </Dialog>
  );
}
