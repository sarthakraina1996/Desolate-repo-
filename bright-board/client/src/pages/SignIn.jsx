import { useState } from 'react';
import Welcome from './Welcome.jsx';
import { app } from '../lib/native.js';
import { post } from '../lib/api.js';
import { deviceId } from '../lib/device.js';
import { Icon, BRTile } from '../ui/icons.jsx';
import { Marker } from './StartBoard.jsx';
import { QUICK_COLOURS } from '@shared/color.js';
import { TopBar, Steps, Field, ErrorText, useAction, fmtDate } from '../ui/common.jsx';

const SIGNIN_ERRORS = {
  state_invalid: 'That sign-in link expired or was already used. Please try again.',
  provider_error: 'The provider did not complete sign-in. Please try again.',
  token_invalid: 'We could not verify the sign-in response. Please try again.',
  no_account: 'No Bright Board access was found for that account.',
  cancelled: 'Sign-in was cancelled.',
};

// A lesson in marker: the curve, its tangent and what it shows. Drawn once, stroke by stroke.
function SideArt() {
  const line = (d, colour, width = 5, i = 0) => <path className="draw" pathLength="1" d={d} stroke={colour} strokeWidth={width} style={{ '--i': i }} />;
  return (
    <svg className="art" viewBox="0 0 640 330" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {line('M36 292 C130 289 260 294 352 290 M340 280 L354 290 L341 301', '#182742', 4, 0)}
      {line('M64 316 C62 230 66 120 63 26 M52 40 L63 24 L75 39', '#182742', 4, 1)}
      {line('M70 288 C150 286 214 236 250 160 C268 122 282 80 292 34', '#223f86', 6, 2)}
      {line('M152 306 C196 246 252 164 330 48', '#c92026', 5, 4)}
      <circle className="lab" style={{ '--i': 5 }} cx="233" cy="191" r="8" fill="#c92026" />
      {line('M426 290 C430 226 427 160 431 96 C486 158 548 224 604 288 C546 292 484 287 426 290', '#11786f', 5, 5)}
      {line('M431 262 C440 261 450 262 459 261 C460 270 458 280 459 289', '#11786f', 4, 6)}
      <g fontFamily="var(--hand)" fontWeight="700">
        <text className="lab" style={{ '--i': 4 }} x="312" y="40" fontSize="40" fill="#223f86">y = x²</text>
        <text className="lab" style={{ '--i': 6 }} x="252" y="222" fontSize="34" fill="#c92026">slope 2x</text>
        <text className="lab" style={{ '--i': 7 }} x="398" y="200" fontSize="34" fill="#11786f">a</text>
        <text className="lab" style={{ '--i': 7 }} x="508" y="322" fontSize="34" fill="#11786f">b</text>
        <text className="lab" style={{ '--i': 7 }} x="530" y="184" fontSize="34" fill="#11786f">c</text>
        <text className="lab" style={{ '--i': 8 }} x="462" y="66" fontSize="40" fill="#182742">a² + b² = c²</text>
      </g>
    </svg>
  );
}

export function SignInSide({ title = <>A space for <br />your next idea.</>, text = 'Plan a lesson, lead a workshop or pick up where your team left off.' }) {
  return (
    <aside className="signin-side wall">
      <div className="sb">
        <div className="sb-face">
          <h1 className="sb-hello">{title}</h1>
          <p className="sb-say">{text}</p>
          <SideArt />
        </div>
        <div className="sb-tray" aria-hidden="true">
          <div className="sb-pens">{QUICK_COLOURS.map((c, i) => <span key={c.hex} className="sb-pen"><Marker colour={c.hex} open={i === 1} /></span>)}</div>
          <BRTile size={44} />
        </div>
      </div>
    </aside>
  );
}

export default function SignIn({ me, refresh }) {
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState(me.desktop ? 'welcome' : 'start');
  const [email, setEmail] = useState('');
  const err = params.get('signin_error');

  if (mode === 'welcome' && me.state === 'signed-out') return <Welcome me={me} refresh={refresh} onSignIn={() => setMode(me.mail || me.providers?.length ? 'start' : 'org')} />;
  let body;
  if (me.state === 'choose') body = <Choose me={me} refresh={refresh} />;
  else if (me.state === 'no-membership') body = <NoMembership me={me} refresh={refresh} />;
  else if (mode === 'email') body = <EmailStep email={email} setEmail={setEmail} onSent={() => setMode('code')} onBack={() => setMode('start')} />;
  else if (mode === 'code') body = <CodeStep email={email} onBack={() => setMode('email')} refresh={refresh} />;
  else if (mode === 'org') body = <OrgId onBack={() => setMode(me.desktop ? 'welcome' : 'start')} refresh={refresh} />;
  else if (mode === 'request') body = <EmailStep email={email} setEmail={setEmail} onSent={() => setMode('code')} onBack={() => setMode('start')} request />;
  else body = <Start providers={me.providers || []} mail={me.mail !== false} error={err && (SIGNIN_ERRORS[err] || 'Sign-in did not complete. Please try again.')} onEmail={() => setMode('email')} onOrg={() => setMode('org')} onRequest={() => setMode('request')} />;

  return (
    <div className="shell">
      <TopBar><Steps current={0} /></TopBar>
      <main className="signin">
        <SignInSide />
        <section className="signin-main">{body}</section>
      </main>
    </div>
  );
}

function Start({ providers, mail, error, onEmail, onOrg, onRequest }) {
  const has = (id) => providers.some((p) => p.id === id);
  const go = (id) => { location.href = `/api/auth/oidc/${id}/start?device=${encodeURIComponent(deviceId())}`; };
  return (
    <>
      <p className="kicker">BrainADZ Live</p>
      <h2 className="h1">Welcome to Bright Board</h2>
      <p className="lead" style={{ marginTop: '0.25rem' }}>Use the address your organisation invited.</p>
      {error && <div style={{ marginTop: '1.25rem' }}><ErrorText>{error}</ErrorText></div>}
      <div className="provider-list">
        {['google', 'microsoft'].map((id) => (
          <button key={id} className="btn lg block" onClick={() => go(id)} disabled={!has(id)}
            title={has(id) ? undefined : 'This server has no client ID for this provider yet.'}>
            {id === 'google' ? 'Continue with Google' : 'Continue with Microsoft'}
          </button>
        ))}
        {mail && <button className="btn lg block" onClick={onEmail}><Icon name="mail" />Continue with email</button>}
        {!has('google') && !has('microsoft') && (
          <p className="small muted center">Google and Microsoft sign-in appear here once an administrator adds their client IDs.</p>
        )}
        <hr className="hr" style={{ margin: '0.5rem 0' }} />
        <button className="btn primary lg block" onClick={onOrg}>Use an organisation ID</button>
        {mail && <p className="center muted small" style={{ marginTop: '0.5rem' }}>
          Need an invitation? <button className="linkbtn" onClick={onRequest}>Request access</button>
        </p>}
        {app && <p className="center small"><button className="linkbtn" onClick={() => app.menu()}>Use another server, or this device alone</button></p>}
      </div>
    </>
  );
}

function EmailStep({ email, setEmail, onSent, onBack, request }) {
  const { busy, error, run } = useAction();
  const submit = (e) => {
    e.preventDefault();
    run(async () => { await post('/api/auth/email/start', { email }); onSent(); });
  };
  return (
    <form onSubmit={submit} className="stack" style={{ gap: '1.25rem' }}>
      <button type="button" className="linkbtn" style={{ justifySelf: 'start' }} onClick={onBack}>← Back</button>
      <p className="kicker">{request ? 'Request access' : 'Email sign-in'}</p>
      <h2 className="h1">{request ? 'First, confirm your email' : 'Sign in with email'}</h2>
      <p className="lead">{request ? 'We will send a one-time code. Then tell your organisation who you are.' : 'We will send a six-digit code to the address your organisation invited.'}</p>
      <Field label="Email address">
        <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@school.edu" />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button className="btn primary lg block" disabled={busy || !email}>{busy ? 'Sending…' : 'Send code'}</button>
    </form>
  );
}

export function CodeStep({ email, onBack, refresh, onDone }) {
  const { busy, error, run } = useAction();
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      await post('/api/auth/email/verify', { email, code });
      if (onDone) await onDone(); else await refresh();
    });
  };
  const resend = () => run(async () => { await post('/api/auth/email/start', { email }); setResent(true); });
  return (
    <form onSubmit={submit} className="stack" style={{ gap: '1.25rem' }}>
      {onBack && <button type="button" className="linkbtn" style={{ justifySelf: 'start' }} onClick={onBack}>← Use a different address</button>}
      <p className="kicker">Check your email</p>
      <h2 className="h1">Enter your code</h2>
      <p className="lead">If <b>{email}</b> can use Bright Board, a six-digit code is on its way. It expires in 10 minutes.</p>
      <Field label="Six-digit code">
        <input className="input code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-describedby="code-help" />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button className="btn primary lg block" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
      <p id="code-help" className="small muted center">
        No code? <button type="button" className="linkbtn" onClick={resend} disabled={busy}>Send another</button>
        {resent && ' · Sent.'}
      </p>
    </form>
  );
}

function OrgId({ onBack, refresh }) {
  const [tab, setTab] = useState('login');
  const [f, setF] = useState({ orgCode: '', memberId: '', password: '', secret: '', confirm: '' });
  const { busy, error, setError, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    if (tab === 'activate' && f.password !== f.confirm) return setError('The two passwords do not match.');
    run(async () => {
      if (tab === 'login') await post('/api/auth/org/login', { orgCode: f.orgCode, memberId: f.memberId, password: f.password });
      else await post('/api/auth/org/activate', { orgCode: f.orgCode, memberId: f.memberId, secret: f.secret, password: f.password });
      await refresh();
    });
  };
  return (
    <form onSubmit={submit} className="stack" style={{ gap: '1.25rem' }}>
      <button type="button" className="linkbtn" style={{ justifySelf: 'start' }} onClick={onBack}>← Back</button>
      <p className="kicker">Organisation ID</p>
      <h2 className="h1">{tab === 'login' ? 'Sign in with your ID' : 'Activate your ID'}</h2>
      <div className="row" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'login'} className={`btn${tab === 'login' ? ' lite' : ''}`} onClick={() => setTab('login')}>I have a password</button>
        <button type="button" role="tab" aria-selected={tab === 'activate'} className={`btn${tab === 'activate' ? ' lite' : ''}`} onClick={() => setTab('activate')}>First time here</button>
      </div>
      <div className="form-grid">
        <Field label="Organisation code"><input className="input" autoComplete="organization" required value={f.orgCode} onChange={set('orgCode')} /></Field>
        <Field label="Member ID"><input className="input" autoComplete="username" required value={f.memberId} onChange={set('memberId')} /></Field>
      </div>
      {tab === 'activate' && (
        <Field label="Activation secret" hint="Given to you once by your administrator, e.g. K7QD-2MXA-PL4E.">
          <input className="input" required autoComplete="off" value={f.secret} onChange={set('secret')} style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }} />
        </Field>
      )}
      <Field label={tab === 'login' ? 'Password' : 'Choose a password'} hint={tab === 'activate' ? 'At least 10 characters.' : undefined}>
        <input className="input" type="password" required autoComplete={tab === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={set('password')} />
      </Field>
      {tab === 'activate' && <Field label="Confirm password"><input className="input" type="password" required autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /></Field>}
      <ErrorText>{error}</ErrorText>
      <button className="btn primary lg block" disabled={busy}>{busy ? 'Please wait…' : tab === 'login' ? 'Sign in' : 'Activate and sign in'}</button>
    </form>
  );
}

function Choose({ me, refresh }) {
  const { busy, error, run } = useAction();
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <p className="kicker">Choose an organisation</p>
      <h2 className="h1">Where are you working today?</h2>
      <div className="card" style={{ padding: '0.5rem 1.5rem' }}>
        {me.memberships.map((m) => (
          <div key={m.id} className="listrow">
            <div className="grow"><b>{m.org}</b><div className="sub">{m.role}</div></div>
            <button className="btn primary" disabled={busy} onClick={() => run(async () => { await post('/api/auth/select', { userId: m.id }); await refresh(); })}>Open</button>
          </div>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      <SignOutLink refresh={refresh} />
    </div>
  );
}

function NoMembership({ me, refresh }) {
  const needsEmail = !me.verifiedEmail;
  const [f, setF] = useState({ orgCode: '', name: '', note: '' });
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  if (needsEmail) {
    // Provider sign-in whose email we cannot trust on its own (e.g. Microsoft): prove it once.
    return sent ? <CodeStep email={email} refresh={refresh} onBack={() => setSent(false)} /> : (
      <form className="stack" style={{ gap: '1.25rem' }} onSubmit={(e) => { e.preventDefault(); run(async () => { await post('/api/auth/email/start', { email }); setSent(true); }); }}>
        <p className="kicker">One more step</p>
        <h2 className="h1">Confirm your work email</h2>
        <p className="lead">You signed in with {me.provider === 'microsoft' ? 'Microsoft' : 'your provider'}. Confirm the address your organisation invited to link it to your Bright Board ID.</p>
        <Field label="Email address"><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary lg block" disabled={busy}>Send code</button>
        <SignOutLink refresh={refresh} />
      </form>
    );
  }
  const submit = (e) => {
    e.preventDefault();
    run(async () => { await post('/api/access-requests', f); await refresh(); });
  };
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <p className="kicker">No access yet</p>
      <h2 className="h1">Request access</h2>
      <p className="lead"><b>{me.verifiedEmail}</b> is confirmed but is not part of a Bright Board organisation. Ask your administrator, or send a request.</p>
      {me.requests?.length > 0 && (
        <div className="notice"><Icon name="clock" />
          <div>{me.requests.map((r, i) => <div key={i}>Request to <b>{r.org}</b> is {r.status}{r.created_at ? ` (sent ${fmtDate(r.created_at)})` : ''}.</div>)}</div>
        </div>
      )}
      <form onSubmit={submit} className="stack" style={{ gap: '1.25rem' }}>
        <div className="form-grid">
          <Field label="Organisation code"><input className="input" required value={f.orgCode} onChange={(e) => setF({ ...f, orgCode: e.target.value })} /></Field>
          <Field label="Your name"><input className="input" required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        </div>
        <Field label="Note for the administrator" hint="Optional, e.g. your class or team.">
          <textarea className="textarea" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary lg block" disabled={busy}>Send request</button>
      </form>
      <SignOutLink refresh={refresh} />
    </div>
  );
}

function SignOutLink({ refresh }) {
  return <p className="center small"><button className="linkbtn" onClick={async () => { await post('/api/auth/logout').catch(() => {}); refresh(); }}>Use a different account</button></p>;
}
