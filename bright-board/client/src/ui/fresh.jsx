import { useCallback, useState } from 'react';
import { post, ApiError } from '../lib/api.js';
import { Dialog, Field, ErrorText, useAction } from './common.jsx';

// Sensitive admin actions need two-step verification from the last few minutes. When the server
// asks for it, this prompts for a code, verifies it and retries the action once.
export function useFresh() {
  const [pending, setPending] = useState(null);
  const fresh = useCallback(async (fn) => {
    try { return await fn(); } catch (e) {
      if (e.code !== 'reauth_required') throw e;
      await new Promise((resolve, reject) => setPending({ resolve, reject }));
      return fn();
    }
  }, []);
  const prompt = pending && (
    <ReauthDialog
      onDone={() => { pending.resolve(); setPending(null); }}
      onCancel={() => { pending.reject(new ApiError(0, 'cancelled', 'Cancelled. Nothing was changed.')); setPending(null); }}
    />
  );
  return [prompt, fresh];
}

function ReauthDialog({ onDone, onCancel }) {
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e) => {
    e.preventDefault();
    run(async () => { await post('/api/mfa/verify', recovery ? { recoveryCode: code } : { code }); onDone(); });
  };
  return (
    <Dialog title="Confirm it’s you" labelledBy="reauth-title" onClose={onCancel}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">This is a sensitive admin action, so it needs a fresh code from your authenticator app.</p>
        <Field label={recovery ? 'Recovery code' : 'Six-digit code'}>
          {recovery
            ? <input className="input" required autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            : <input className="input code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} data-testid="reauth-code" />}
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="spread">
          <button type="button" className="linkbtn" onClick={() => { setRecovery(!recovery); setCode(''); }}>{recovery ? 'Use the authenticator app' : 'Use a recovery code'}</button>
          <div className="row">
            <button type="button" className="btn" onClick={onCancel}>Cancel</button>
            <button className="btn primary" disabled={busy}>Confirm</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
