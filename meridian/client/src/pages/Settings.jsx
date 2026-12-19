import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Database, Download, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { api, inArtifact } from '../lib/api.js';
import { useAuth, isOwner } from '../lib/auth.js';
import { useApi, notifyDataChanged } from '../lib/hooks.js';
import { shortDate } from '../lib/format.js';
import { Badge, Button, Callout, Card, Field, LinkButton, Loading, Modal, PageHeader, Tabs, useAction } from '../components/ui.jsx';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PROFILE = [
  ['name', 'Company name'],
  ['industry', 'Industry'],
  ['stage', 'Stage'],
  ['hq', 'Headquarters'],
  ['founded', 'Founded'],
  ['customers', 'Who your customers are', true],
  ['business_model', 'Business model', true],
  ['mission', 'Mission', true],
  ['vision', 'Vision', true],
  ['priorities', 'Strategic priorities this year', true],
];

function Company() {
  const { company, user, refresh } = useAuth();
  const [v, setV] = useState(company);
  const [run, busy] = useAction();
  const owner = isOwner(user);
  return (
    <Card title="Company profile" subtitle="The assistant reads this to tailor every answer. Keep the priorities current.">
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api.put('/company', v), 'Profile saved.')) refresh();
        }}
      >
        {PROFILE.map(([k, label, long]) => (
          <Field key={k} label={label} wide={long}>
            {long ? <textarea rows={3} value={v[k] || ''} disabled={!owner} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <input value={v[k] || ''} disabled={!owner} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}
          </Field>
        ))}
        <Field label="Currency">
          <select value={v.currency} disabled={!owner} onChange={(e) => setV({ ...v, currency: e.target.value, locale: { INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'en-IE', AED: 'en-AE', SGD: 'en-SG', AUD: 'en-AU', CAD: 'en-CA', JPY: 'ja-JP' }[e.target.value] || v.locale })}>
            {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Financial year starts">
          <select value={v.fy_start_month} disabled={!owner} onChange={(e) => setV({ ...v, fy_start_month: Number(e.target.value) })}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        {owner && (
          <div className="field-wide">
            <Button variant="primary" type="submit" loading={busy}>
              Save profile
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

function UserDialog({ u, onClose }) {
  const [v, setV] = useState(u?.id ? { ...u } : { name: '', email: '', title: '', role: 'executive', password: '' });
  const [run, busy] = useAction();
  return (
    <Modal
      title={u?.id ? `Edit ${u.name}` : 'Add a person'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              const body = { ...v };
              if (u?.id && !body.password) delete body.password;
              if (await run(() => (u?.id ? api.put(`/users/${u.id}`, body) : api.post('/users', body)), u?.id ? 'Saved.' : 'Person added. Share their temporary password with them.')) onClose();
            }}
          >
            {u?.id ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Name">
          <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </Field>
        <Field label="Title">
          <input value={v.title || ''} onChange={(e) => setV({ ...v, title: e.target.value })} />
        </Field>
        <Field label="Email">
          <input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        </Field>
        <Field label="Role" hint="Owners manage settings and people. Executives edit data. Viewers (e.g. board members) read only.">
          <select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>
            <option value="owner">Owner</option>
            <option value="executive">Executive</option>
            <option value="viewer">Viewer</option>
          </select>
        </Field>
        <Field label={u?.id ? 'Reset password (optional)' : 'Temporary password'} hint="At least 10 characters with a letter and a digit. They will be asked to change it." wide>
          <input type="text" value={v.password || ''} onChange={(e) => setV({ ...v, password: e.target.value })} autoComplete="new-password" />
        </Field>
      </div>
    </Modal>
  );
}

function Team() {
  const { user } = useAuth();
  const users = useApi('/users');
  const [edit, setEdit] = useState(null);
  const [run] = useAction();
  if (users.loading && !users.data) return <Loading />;
  return (
    <>
      <Card
        title="Team & access"
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setEdit({})}>
            Add person
          </Button>
        }
        pad={false}
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Last sign-in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.data.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.name}</strong>
                    <div className="muted small">{u.title}</div>
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <Badge tone={u.role === 'owner' ? 'info' : 'neutral'}>{u.role}</Badge>
                  </td>
                  <td className="small">{u.last_login ? shortDate(u.last_login.slice(0, 10)) : 'never'}</td>
                  <td className="num nowrap">
                    <button className="link small" onClick={() => setEdit(u)}>
                      Edit
                    </button>{' '}
                    {u.id !== user.id && (
                      <button
                        className="link small danger"
                        onClick={async () => {
                          if (!confirm(`Remove ${u.name}'s access?`)) return;
                          if (await run(() => api.del(`/users/${u.id}`), 'Access removed.')) users.reload();
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {edit && (
        <UserDialog
          u={edit}
          onClose={() => {
            setEdit(null);
            users.reload();
          }}
        />
      )}
    </>
  );
}

function Data() {
  const { refresh, company } = useAuth();
  const [run, busy] = useAction();
  return (
    <div className="grid-2">
      <Card title="Export">
        <p>Download every daily figure as CSV, for your own models or your accountant.</p>
        <LinkButton href="/api/daily/export.csv" icon={Download}>
          Export figures (CSV)
        </LinkButton>
      </Card>
      <Card title="Start with your own company">
        <p>
          Removes {company.demo ? 'the demo company and its data' : 'all business data'} (figures, plans, OKRs, risks, deals, documents and
          conversations). People and logins stay. Then add your figures under Financials → Data.
        </p>
        <Button
          variant="danger"
          icon={Trash2}
          loading={busy}
          onClick={async () => {
            if (!confirm('Delete all business data? This cannot be undone.')) return;
            if (await run(() => api.post('/admin/clear-data'), 'Data cleared. Set up your company profile next.')) {
              await refresh();
              notifyDataChanged();
            }
          }}
        >
          Clear all business data
        </Button>
      </Card>
      <Card title="Demo company">
        <p>Reload Kestrel Analytics, a fictional Series A software company with three years of data, to explore every feature.</p>
        <Button
          icon={RefreshCw}
          loading={busy}
          onClick={async () => {
            if (!confirm('Replace all business data with the demo company?')) return;
            if (await run(() => api.post('/admin/load-demo'), 'Demo company loaded.')) {
              await refresh();
              notifyDataChanged();
            }
          }}
        >
          Load demo data
        </Button>
      </Card>
    </div>
  );
}

function Ai() {
  const status = useApi('/assistant/status');
  if (!status.data) return <Loading />;
  const s = status.data;
  return (
    <div className="grid-2">
      <Card title="AI assistant" actions={<Badge tone={s.ai ? 'good' : 'neutral'}>{s.ai ? 'Connected' : 'Built-in mode'}</Badge>}>
        {s.ai ? (
          <>
            <p>
              The assistant is connected to Claude (<code>{s.model}</code>) and can reason over your data, run forecasts and scenarios, prepare reports and
              do work for you.
            </p>
            {inArtifact() ? (
              <p>It runs through the claude.ai account of whoever is using the page, so it needs no API key. Web research is not available in this version.</p>
            ) : (
              <p>Web research: {s.webSearch ? 'on (for market and competitor questions)' : 'off'}.</p>
            )}
          </>
        ) : (
          <>
            <p>The assistant is running in built-in mode: it answers common questions from your data and the playbooks, and can create tasks.</p>
            {inArtifact() ? (
              <Callout tone="info">Claude is not available on this page right now. Open it on claude.ai while signed in, and allow Claude when the page asks.</Callout>
            ) : (
              <Callout tone="info">
                To switch on full AI, set <code>ANTHROPIC_API_KEY</code> in the server's environment (or <code>.env</code> file) and restart. Everything
                else stays the same.
              </Callout>
            )}
          </>
        )}
      </Card>
      <Card title="How the assistant is grounded">
        <ul className="bullets">
          <li>Your live figures, plans, OKRs, risks, deals, decisions and documents, through tools that read the database.</li>
          <li>45 CEO playbooks covering strategy, growth, finance, operations, people, AI and governance.</li>
          <li>Your company knowledge notes and profile.</li>
          <li>Statistical forecasts and the scenario model, so numbers are calculated, not guessed.</li>
        </ul>
        <p className="muted small">Changes it makes (tasks, decisions, documents…) are shown under its answer with links, and logged in the activity log.</p>
      </Card>
    </div>
  );
}

function Activity() {
  const { data, loading } = useApi('/activity');
  if (loading && !data) return <Loading />;
  return (
    <Card title="Activity log" pad={false}>
      <div className="table-wrap">
        <table className="table compact">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}>
                <td className="nowrap small">{a.at}</td>
                <td className="nowrap">{a.name || '—'}</td>
                <td>{a.action}</td>
                <td className="small">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const owner = isOwner(user);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'company';
  const tabs = [
    { id: 'company', label: 'Company' },
    ...(owner && !inArtifact() ? [{ id: 'users', label: 'Team & access' }] : []),
    ...(owner ? [{ id: 'data', label: 'Data', icon: Database }] : []),
    { id: 'ai', label: 'AI', icon: Sparkles },
    ...(owner ? [{ id: 'activity', label: 'Activity log' }] : []),
  ];
  return (
    <>
      <PageHeader title="Settings" />
      <Tabs tabs={tabs} value={tab} onChange={(t) => setParams({ tab: t })} />
      {tab === 'company' && <Company />}
      {tab === 'users' && owner && <Team />}
      {tab === 'data' && owner && <Data />}
      {tab === 'ai' && <Ai />}
      {tab === 'activity' && owner && <Activity />}
    </>
  );
}
