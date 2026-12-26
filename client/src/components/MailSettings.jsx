// Settings > Email Alerts: the company mail account that alerts are sent from (administrators only).
import { useEffect, useState } from 'react';
import { Mail, Save, Send } from 'lucide-react';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { fmtDateTime } from '../lib/format.js';
import { useAction, useApi } from '../lib/hooks.js';
import { Badge, Button, Card, ErrorBox, Field, Input, Loading, Select, Toggle } from './ui.jsx';

// Mail servers we can fill in, and where to get the password for each.
const PROVIDERS = {
  google: {
    label: 'Google Workspace or Gmail',
    host: 'smtp.gmail.com',
    port: 587,
    hint: 'Use an app password: Google Account, Security, 2-Step Verification, App passwords.',
  },
  microsoft: {
    label: 'Microsoft 365',
    host: 'smtp.office365.com',
    port: 587,
    hint: 'Your Microsoft administrator must allow "Authenticated SMTP" for this mailbox.',
  },
  other: { label: 'Another mail server', host: '', port: 587, hint: '' },
};

export default function MailSettings() {
  const { user, toast } = useApp();
  const { data, error, reload } = useApi('/alerts/mail');
  const [f, setF] = useState(null);
  const [to, setTo] = useState(user.email);
  const [save, saving] = useAction(toast);
  const [test, testing] = useAction(toast);
  // Fill the form once, when the account first loads
  useEffect(() => {
    if (!data || f) return;
    const a = data.account;
    const known = Object.keys(PROVIDERS).find((k) => PROVIDERS[k].host === a.host);
    setF({
      provider: a.host ? known || 'other' : 'google',
      on: a.on ?? true,
      host: a.host || PROVIDERS.google.host,
      port: a.port || 587,
      user: a.user || '',
      password: '',
      from: a.from || '',
      appUrl: a.appUrl || window.location.origin,
    });
  }, [data, f]);
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;
  if (!f) return <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const provider = PROVIDERS[f.provider];
  const saved = data.account.hasPassword;
  const { sentAt, failedAt, problem } = data.status;
  // The sender is the mailbox itself unless they say otherwise
  const account = { ...f, from: f.from || f.user };
  return (
    <div className="grid" style={{ alignItems: 'start' }}>
      <Card
        className="span-8"
        title="Company mail account"
        action={
          <span className="row gap-6 small">
            {f.on ? 'Emails on' : 'Emails off'}
            <Toggle label="Send email alerts" on={f.on} onChange={(on) => setF({ ...f, on })} />
          </span>
        }
      >
        <div className="form-grid">
          <Field label="Mail provider">
            <Select
              value={f.provider}
              onChange={(e) => {
                const p = PROVIDERS[e.target.value];
                setF({ ...f, provider: e.target.value, host: p.host, port: p.port });
              }}
              options={Object.entries(PROVIDERS).map(([value, p]) => ({ value, label: p.label }))}
            />
          </Field>
          <Field label="HRMS address" hint="Links in the emails open this address">
            <Input value={f.appUrl} onChange={set('appUrl')} />
          </Field>
          {f.provider === 'other' && (
            <>
              <Field label="Mail server">
                <Input value={f.host} onChange={set('host')} placeholder="smtp.example.com" />
              </Field>
              <Field label="Port" hint="Usually 587, or 465">
                <Input type="number" value={f.port} onChange={set('port')} />
              </Field>
            </>
          )}
          <Field label="Username" hint="Usually the full email address">
            <Input
              value={f.user}
              onChange={set('user')}
              autoComplete="off"
              placeholder="hr@yourcompany.com"
            />
          </Field>
          <Field
            label="Password"
            hint={provider.hint || 'Kept on the server and never shown again'}
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={f.password}
              onChange={set('password')}
              placeholder={saved ? 'Saved. Type to replace it' : ''}
            />
          </Field>
          <Field label="Send from" hint="The address people see; blank uses the username">
            <Input value={f.from} onChange={set('from')} placeholder={f.user} />
          </Field>
        </div>
        <Button
          variant="primary"
          icon={Save}
          className="mt-16"
          loading={saving}
          onClick={() =>
            save(async () => {
              await api.put('/alerts/mail', account);
              setF({ ...f, password: '' });
              reload();
            }, 'Mail account saved')
          }
        >
          Save
        </Button>
      </Card>
      <div className="span-4 col" style={{ gap: 16 }}>
        <Card title="Send a test">
          <Field label="To" hint="Uses the details on the left, saved or not">
            <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button
            icon={Send}
            className="mt-12"
            loading={testing}
            onClick={() =>
              test(() => api.post('/alerts/mail/test', { ...account, to }), `Test sent to ${to}`)
            }
          >
            Send test email
          </Button>
        </Card>
        <Card title="How it works">
          {/* Sending state: the sample company, the last problem or the last success */}
          {data.demo ? (
            <div className="alert warn mb-12">
              No alert emails go out while the sample company is loaded. Its people have made-up
              addresses.
            </div>
          ) : problem ? (
            <div className="alert error mb-12">
              <span>
                <b>Last email failed</b> ({fmtDateTime(failedAt)}). {problem}
              </span>
            </div>
          ) : (
            sentAt && (
              <p className="mb-12">
                <Badge tone="green">Working</Badge>{' '}
                <span className="small muted">Last email {fmtDateTime(sentAt)}</span>
              </p>
            )
          )}
          <p className="small muted" style={{ lineHeight: 1.6 }}>
            <Mail size={14} style={{ verticalAlign: -2 }} /> People get an email when something in
            their bell menu is still unread after 5 minutes. Several updates arrive as one email.
            POSH updates never show details. Everyone can turn their own emails off under Alerts.
          </p>
        </Card>
      </div>
    </div>
  );
}
