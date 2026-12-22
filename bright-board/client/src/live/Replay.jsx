// /r/<token>: a shared recording. Links for invited people ask them to sign in first; links
// for anyone open directly. Downloads appear only when the host allowed them.
import { useEffect, useState } from 'react';
import { get } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { Wordmark, BoardNote, PageHead, LoadingState, useRouter } from '../ui/common.jsx';
import { fmtDuration, fmtBytes } from './Recording.jsx';

export default function Replay({ token }) {
  const { go } = useRouter();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    get(`/api/replay/${encodeURIComponent(token)}`).then((d) => { setInfo(d); document.title = `${d.title} · Bright Board`; }, setError);
    return () => { document.title = 'Bright Board'; };
  }, [token]);
  const signIn = () => { sessionStorage.setItem('bb-return', `/r/${token}`); go('/'); };
  const src = `/api/replay/${encodeURIComponent(token)}/file`;
  return (
    <div className="shell replay">
      <header className="topbar"><Wordmark onClick={() => go('/')} /></header>
      {!info && !error && <LoadingState page label="Opening the recording" />}
      {error && (
        <BoardNote title={error.code === 'signed_out' ? 'Sign in to watch' : 'This recording is not available'} actions={error.code === 'signed_out' && <button className="btn primary" onClick={signIn}>Sign in</button>}><p>{error.message}</p></BoardNote>
      )}
      {info && (
        <main className="replay-main">
          <PageHead kicker={<>{info.org} · Recording</>} title={info.title} lead={<>{info.session} · {fmtDuration(info.durationMs)} · recorded {new Date(info.recordedAt).toLocaleDateString()}</>} />
          <video className="replay-video" src={src} controls playsInline data-testid="replay-video" aria-label={`Recording: ${info.title}`} controlsList={info.allowDownload ? undefined : 'nodownload'} />
          <div className="row spread-row">
            <span className="small muted"><Icon name="clock" size={16} style={{ verticalAlign: '-3px' }} /> This link works until {new Date(info.expiresAt).toLocaleString()}.</span>
            {info.allowDownload && <a className="btn" href={`${src}?download=1`} download><Icon name="download" />Download ({fmtBytes(info.sizeBytes)})</a>}
          </div>
        </main>
      )}
    </div>
  );
}
