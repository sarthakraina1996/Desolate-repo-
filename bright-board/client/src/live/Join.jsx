// /join/<token>: a signed join link. Members of the session's organisation join as themselves
// (verified); others join as a named guest only when the organisation and the session allow it.
import { useCallback, useEffect, useState } from 'react';
import { get, post } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { Wordmark, BoardNote, PageHead, LoadingState, Field, ErrorText, useAction, useRouter, fmtTime } from '../ui/common.jsx';
import Room from './Room.jsx';

export default function Join({ token, me }) {
  const { go } = useRouter();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [as, setAs] = useState(null); // 'member' | 'guest'
  const [name, setName] = useState('');
  const { busy, error: actionError, run } = useAction();
  const resumeKey = `bb-guest:${token}`;

  useEffect(() => { get(`/api/live/links/${encodeURIComponent(token)}`).then(setInfo, (e) => setError(e.message)); }, [token]);

  const memberTicket = useCallback(async () => (await post(`/api/live/links/${encodeURIComponent(token)}/ticket`)).ticket, [token]);
  const guestTicket = useCallback(async () => {
    const resume = sessionStorage.getItem(resumeKey);
    const r = await post(`/api/live/links/${encodeURIComponent(token)}/guest`, resume ? { resume } : { name });
    if (r.resume) sessionStorage.setItem(resumeKey, r.resume);
    return r.ticket;
  }, [token, name]);

  const member = me?.state === 'active' && !me.offline ? me.user : null;
  const sameOrg = member && info && member.tenant?.code === info.orgCode;

  if (as === 'member') return <Room getTicket={memberTicket} onHome={() => go('/')} />;
  if (as === 'guest') return <Room getTicket={guestTicket} onHome={() => go('/')} homeLabel="Close" />;
  if (error) {
    return (
      <div className="shell"><header className="topbar"><Wordmark /></header>
        <BoardNote title="This link does not work" actions={<button className="btn" onClick={() => go('/')}><Icon name="home" />Home</button>}><p>{error}</p></BoardNote>
      </div>
    );
  }
  if (!info || !me) return <LoadingState page label="Checking the link" />;

  const signIn = () => { sessionStorage.setItem('bb-return', `/join/${token}`); go('/'); };
  return (
    <div className="shell">
      <header className="topbar"><Wordmark onClick={member ? () => go('/') : undefined} /></header>
      <main className="content narrow join-page">
        <PageHead kicker={<>{info.org} · {info.kind === 'meeting' ? 'Private meeting' : 'Private classroom'}</>} title={info.title}
          lead={<>Hosted by {info.host}{info.scheduledFor ? ` · ${fmtTime(info.scheduledFor)}` : ''}</>} side={info.status === 'live' && <span className="live-pill"><span className="dot" />Live now</span>} />
        <div className="card join-card">
          {sameOrg ? (
            <>
              <p className="h3">Join as {member.displayName}</p>
              <p className="muted">Your attendance is recorded from when the host lets you in until you leave.</p>
              <button className="btn primary lg" onClick={() => setAs('member')}><Icon name="studio" />Join session</button>
            </>
          ) : info.guestsAllowed ? (
            <form className="stack" onSubmit={(e) => { e.preventDefault(); run(async () => { if (name.trim().length < 2 && !sessionStorage.getItem(resumeKey)) throw new Error('Enter the name the host will see.'); setAs('guest'); }); }}>
              <p className="h3">Join as a guest</p>
              <Field label="Your name" hint="The host sees this name. Guests are not counted as verified attendance."><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" /></Field>
              <ErrorText>{actionError}</ErrorText>
              <button className="btn primary lg" disabled={busy}><Icon name="studio" />Ask to join</button>
              {!member && <p className="small muted">Have an organisation account? <button type="button" className="linkbtn" onClick={signIn}>Sign in instead</button></p>}
            </form>
          ) : (
            <>
              <p className="h3">{member ? `This session belongs to ${info.org}` : 'Sign in to join'}</p>
              <p className="muted">{member ? 'You are signed in with another organisation. Sign in with your account there to join.' : `Use your ${info.org} account. You come back here after signing in.`}</p>
              {!member && <button className="btn primary lg" onClick={signIn}>Sign in</button>}
            </>
          )}
          <p className="small muted join-expiry"><Icon name="clock" size={14} />Link valid until {fmtTime(info.expiresAt)}</p>
        </div>
      </main>
    </div>
  );
}
