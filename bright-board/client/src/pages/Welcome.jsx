// The first page of Bright Board on a computer of its own (the Windows installer): use it here
// without an account, set up an organisation, or sign in to the one already set up.
import { useState } from 'react';
import { post } from '../lib/api.js';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Steps, Field, ErrorText, useAction } from '../ui/common.jsx';
import { SignInSide } from './SignIn.jsx';

export const START_KEY = 'bb-start';
const TOKEN = 'bb-setup';
// The launcher opens the page with a one-time key after the #, which browsers never send on.
export function takeSetupKey() {
  const m = /^#setup=([\w-]{20,})$/.exec(location.hash);
  if (m) { sessionStorage.setItem(TOKEN, m[1]); history.replaceState(null, '', location.pathname); }
}
export const useHere = () => { localStorage.setItem(START_KEY, 'device'); location.href = '/device/'; };

export default function Welcome({ me, refresh, onSignIn }) {
  const [step, setStep] = useState('choose');
  const key = sessionStorage.getItem(TOKEN);
  return (
    <div className="shell">
      <TopBar><Steps current={0} /></TopBar>
      <main className="signin">
        <SignInSide />
        <section className="signin-main">
          {step === 'org' ? <SetUp token={key} refresh={refresh} onBack={() => setStep('choose')} /> : (
            <>
              <p className="kicker">BrainADZ Live</p>
              <h2 className="h1">Welcome to Bright Board</h2>
              <p className="lead" style={{ marginTop: '0.25rem' }}>{me.desktop ? 'How will you use it on this computer?' : 'This server is ready. It has no school or company on it yet.'}</p>
              <div className="provider-list">
                {me.device && <button className="btn primary lg block" onClick={useHere}><Icon name="board" />Start writing, no account needed</button>}
                {me.device && <p className="small muted center">Boards stay on this computer. You can set up an organisation later.</p>}
                {me.device && <hr className="hr" style={{ margin: '0.5rem 0' }} />}
                {me.setup ? <button className="btn lg block" onClick={() => setStep('org')} disabled={!key}><Icon name="school" />Set up a school or company</button>
                  : <button className="btn lg block" onClick={onSignIn}><Icon name="user" />Sign in to your organisation</button>}
                <p className="small muted center">{me.setup && !key ? (me.desktop ? 'To set up an organisation, open Bright Board from its icon on this computer.' : 'Open the link that the server showed at the end of its setup. “sudo bright-board status” shows it again.') : me.setup ? 'Adds people, live classes, attendance and shared boards.' : 'Live classes, attendance and shared boards.'}</p>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

const codeFrom = (name) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function SetUp({ token, refresh, onBack }) {
  const [f, setF] = useState({ orgName: '', orgCode: '', kind: 'education', name: '', memberId: 'ADMIN-0001', password: '', confirm: '' });
  const [ownCode, setOwnCode] = useState(false);
  const { busy, error, setError, run } = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    if (f.password !== f.confirm) return setError('The two passwords do not match.');
    return run(async () => {
      await post('/api/setup', { ...f, token });
      sessionStorage.removeItem(TOKEN); localStorage.removeItem(START_KEY);
      await refresh();
    });
  };
  return (
    <form onSubmit={submit} className="stack" style={{ gap: '1.25rem' }}>
      <button type="button" className="linkbtn" style={{ justifySelf: 'start' }} onClick={onBack}>← Back</button>
      <p className="kicker">New organisation</p>
      <h2 className="h1">Set up your organisation</h2>
      <p className="lead">You will be its owner. Next, you turn on two-step verification with an authenticator app.</p>
      <Field label="Organisation name"><input className="input" required maxLength={80} value={f.orgName} onChange={(e) => setF({ ...f, orgName: e.target.value, orgCode: ownCode ? f.orgCode : codeFrom(e.target.value) })} /></Field>
      <div className="form-grid">
        <Field label="Organisation code" hint="People type this to sign in."><input className="input" required value={f.orgCode} onChange={(e) => { setOwnCode(true); setF({ ...f, orgCode: e.target.value }); }} /></Field>
        <Field label="Used for"><select className="select" value={f.kind} onChange={set('kind')}><option value="education">Teaching</option><option value="corporate">Business</option><option value="both">Both</option></select></Field>
        <Field label="Your name"><input className="input" required autoComplete="name" value={f.name} onChange={set('name')} /></Field>
        <Field label="Your member ID"><input className="input" required autoComplete="username" value={f.memberId} onChange={set('memberId')} /></Field>
        <Field label="Choose a password" hint="At least 10 characters."><input className="input" type="password" required autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>
        <Field label="Confirm password"><input className="input" type="password" required autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /></Field>
      </div>
      <ErrorText>{error}</ErrorText>
      <button className="btn primary lg block" disabled={busy}>{busy ? 'Setting up…' : 'Create organisation'}</button>
    </form>
  );
}
