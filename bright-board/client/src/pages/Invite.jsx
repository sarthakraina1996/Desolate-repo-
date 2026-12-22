import { useEffect, useState } from 'react';
import { get, post } from '../lib/api.js';
import { deviceId } from '../lib/device.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Steps, Field, ErrorText, LoadingState, useAction, useRouter, fmtDate } from '../ui/common.jsx';
import { SignInSide, CodeStep } from './SignIn.jsx';
import { ROLE_LABELS } from '@shared/roles.js';

// Accepting an invitation needs proof of the invited address: a one-time code sent to it, or
// a provider that vouches for that exact verified address.
export default function Invite({ token, me, refresh }) {
  const { go } = useRouter();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, setError, run } = useAction();
  const needs = new URLSearchParams(location.search).get('needs');

  useEffect(() => { get(`/api/invitations/${encodeURIComponent(token)}`).then(setInfo, (e) => setLoadError(e.message)); }, [token]);

  const accept = () => run(async () => {
    await post(`/api/invitations/${encodeURIComponent(token)}/accept`);
    await refresh();
    go('/', { replace: true });
  });

  // After proving the email, try to accept straight away.
  const afterCode = async () => {
    try {
      await post(`/api/invitations/${encodeURIComponent(token)}/accept`);
      await refresh();
      go('/', { replace: true });
    } catch (e) { setError(e.message); setSent(false); }
  };

  let body;
  if (loadError) {
    body = (
      <div className="stack" style={{ gap: '1.25rem' }}>
        <p className="kicker">Invitation</p>
        <h1 className="h1">This invitation can’t be used</h1>
        <div className="notice warn"><Icon name="warning" /><span>{loadError}</span></div>
        <button className="btn lg" onClick={() => go('/')}>Go to sign-in</button>
      </div>
    );
  } else if (!info) body = <LoadingState heading label="Checking invitation" />;
  else if (info.kind === 'activation') {
    body = (
      <div className="stack" style={{ gap: '1.25rem' }}>
        <h1 className="h1">Use your organisation ID</h1>
        <p className="lead">This ID is activated with your organisation code and the activation secret from your administrator.</p>
        <button className="btn primary lg" onClick={() => go('/')}>Continue</button>
      </div>
    );
  } else if (sent) {
    body = <CodeStep email={email} onBack={() => setSent(false)} onDone={afterCode} refresh={refresh} />;
  } else {
    const signedInElsewhere = me?.state === 'active';
    body = (
      <div className="stack" style={{ gap: '1.25rem' }}>
        <p className="kicker">{info.org}</p>
        <h1 className="h1">{info.owner ? 'Set up your organisation' : `You’re invited, ${info.displayName.split(' ')[0]}`}</h1>
        <p className="lead">
          {info.owner ? 'You are the owner and first administrator of ' : 'Join '}<b>{info.org}</b>
          {!info.owner && <> as <b>{ROLE_LABELS[info.role] || info.role}</b></>}. The invitation was sent to <b>{info.maskedEmail}</b> and is valid until {fmtDate(info.expiresAt)}.
        </p>
        {needs === 'email' && <div className="notice"><Icon name="mail" /><span>Your provider did not confirm this address. Confirm it with a one-time code to finish.</span></div>}
        {signedInElsewhere && <div className="notice warn"><Icon name="warning" /><span>You are signed in as {me.user.displayName}. Accepting signs you in to this invitation instead.</span></div>}
        <form className="stack" style={{ gap: '1rem' }} onSubmit={(e) => { e.preventDefault(); run(async () => { await post('/api/auth/email/start', { email }); setSent(true); }); }}>
          <Field label="Confirm the invited email address">
            <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button className="btn primary lg block" disabled={busy || !email}>Send a one-time code</button>
        </form>
        {(me?.providers || []).length > 0 && (
          <div className="provider-list" style={{ marginTop: 0 }}>
            {me.providers.map((p) => (
              <button key={p.id} className="btn lg block" onClick={() => { location.href = `/api/auth/oidc/${p.id}/start?invite=${encodeURIComponent(token)}&device=${encodeURIComponent(deviceId())}`; }}>
                Accept with {p.label}
              </button>
            ))}
          </div>
        )}
        {me?.state === 'no-membership' && me.verifiedEmail && (
          <button className="btn lg block" onClick={accept} disabled={busy}>Accept as {me.verifiedEmail}</button>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    );
  }

  return (
    <div className="shell">
      <TopBar onHome={() => go('/')}><Steps current={0} /></TopBar>
      <main className="signin">
        <SignInSide title={<>Your board <br />is ready.</>} text="Accept your invitation to start teaching, presenting and collaborating with Bright Board." />
        <section className="signin-main">{body}</section>
      </main>
    </div>
  );
}
