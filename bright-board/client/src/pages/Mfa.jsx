import { useEffect, useState } from 'react';
import { post } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Field, ErrorText, useAction } from '../ui/common.jsx';

// Administrators set up an authenticator app once and confirm a code in every session.
export default function Mfa({ me, refresh, onSignOut }) {
  const enabled = me.mfa.enabled;
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(null);
  const [useRecovery, setUseRecovery] = useState(false);
  const { busy, error, run } = useAction();

  useEffect(() => { if (!enabled) run(async () => setSetup(await post('/api/mfa/setup'))); }, [enabled, run]);

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (!enabled) {
        const r = await post('/api/mfa/enable', { code });
        setRecovery(r.recoveryCodes);
      } else {
        await post('/api/mfa/verify', useRecovery ? { recoveryCode: code } : { code });
        await refresh();
      }
    });
  };

  if (recovery) {
    return (
      <Frame onSignOut={onSignOut}>
        <p className="kicker">Two-step verification is on</p>
        <h1 className="h1">Save your recovery codes</h1>
        <p className="lead">Each code works once if you lose your authenticator. They are shown only now. Store them somewhere safe, away from this device.</p>
        <div className="well" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem 2rem', fontVariantNumeric: 'tabular-nums', fontWeight: 800, fontSize: '1.125rem', letterSpacing: '0.06em' }} data-testid="recovery-codes">
          {recovery.map((c) => <span key={c}>{c}</span>)}
        </div>
        <div className="row">
          <button className="btn" onClick={() => navigator.clipboard?.writeText(recovery.join('\n'))}><Icon name="copy" />Copy</button>
          <button className="btn primary lg" onClick={refresh}>I’ve saved them — continue</button>
        </div>
      </Frame>
    );
  }

  return (
    <Frame onSignOut={onSignOut}>
      <p className="kicker">Administrator security</p>
      <h1 className="h1">{enabled ? 'Confirm it’s you' : 'Turn on two-step verification'}</h1>
      <p className="lead">{enabled ? 'Enter the six-digit code from your authenticator app.' : 'Administrator accounts need an authenticator app (any standard TOTP app). Add this key, then enter the code it shows.'}</p>
      {!enabled && setup && (
        <div className="well stack">
          <span className="small muted">Setup key for {me.user.email || me.user.memberId}</span>
          <code style={{ fontSize: '1.125rem', fontWeight: 800, letterSpacing: '0.08em', wordBreak: 'break-all' }} data-testid="mfa-secret">{setup.secret.match(/.{1,4}/g).join(' ')}</code>
          <a className="small" href={setup.uri}>Open in an authenticator app on this device</a>
        </div>
      )}
      <form className="stack" style={{ gap: '1rem' }} onSubmit={submit}>
        <Field label={useRecovery ? 'Recovery code' : 'Six-digit code'}>
          <input className={`input${useRecovery ? '' : ' code'}`} inputMode={useRecovery ? 'text' : 'numeric'} autoComplete="one-time-code" required value={code}
            onChange={(e) => setCode(useRecovery ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary lg block" disabled={busy || (!useRecovery && code.length !== 6)}>{enabled ? 'Verify' : 'Turn on'}</button>
        {enabled && <button type="button" className="linkbtn" onClick={() => { setUseRecovery(!useRecovery); setCode(''); }}>{useRecovery ? 'Use authenticator code' : 'Use a recovery code'}</button>}
      </form>
    </Frame>
  );
}

function Frame({ children, onSignOut }) {
  return (
    <div className="shell">
      <TopBar><button className="btn ghost" onClick={async () => { await post('/api/auth/logout').catch(() => {}); onSignOut(); }}><Icon name="signout" />Sign out</button></TopBar>
      <main className="content narrow" style={{ maxWidth: '36rem' }}><div className="card stack" style={{ gap: '1.25rem' }}>{children}</div></main>
    </div>
  );
}
