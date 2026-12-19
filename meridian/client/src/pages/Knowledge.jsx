import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Plus, Search, Sparkles } from 'lucide-react';
import { useAuth, canWrite } from '../lib/auth.js';
import { useApi } from '../lib/hooks.js';
import { useCrud } from '../components/useCrud.jsx';
import Markdown from '../components/Markdown.jsx';
import { Badge, Button, Card, Empty, Loading, Modal, PageHeader, Tabs } from '../components/ui.jsx';

function PlaybookDialog({ id, onClose }) {
  const { data: p, loading } = useApi(`/playbooks/${id}`);
  return (
    <Modal title={p?.title || 'Playbook'} onClose={onClose} wide>
      {loading || !p ? (
        <Loading />
      ) : (
        <div className="playbook">
          <Badge tone="info">{p.category}</Badge>
          <p className="lead">{p.summary}</p>
          <p>
            <strong>Use it when:</strong> {p.when}
          </p>
          <h4>How to run it</h4>
          <ol>
            {p.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <div className="grid-2">
            <div>
              <h4>Questions to ask</h4>
              <ul>
                {p.questions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4>Metrics to watch</h4>
              <ul>
                {p.metrics.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
              <h4>Common mistakes</h4>
              <ul>
                {p.pitfalls.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
          <Link className="btn btn-primary" to={`/assistant?q=${encodeURIComponent(`Apply the "${p.title}" playbook to our company. Use our data, give concrete recommendations and next steps.`)}`} onClick={onClose}>
            <Sparkles size={15} /> <span>Apply to my company</span>
          </Link>
        </div>
      )}
    </Modal>
  );
}

function Playbooks() {
  const lib = useApi('/playbooks');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const search = useApi(query ? `/playbooks?q=${encodeURIComponent(query)}` : null);
  const [cat, setCat] = useState('All');
  const [open, setOpen] = useState(null);
  if (lib.loading && !lib.data) return <Loading />;
  const list = query
    ? (search.data?.results || []).filter((r) => r.source === 'playbook')
    : (lib.data?.playbooks || []).filter((p) => cat === 'All' || p.category === cat);
  return (
    <>
      <div className="toolbar">
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Search size={16} aria-hidden />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (!e.target.value) setQuery('');
            }}
            placeholder="Search: pricing, fundraising, churn, AI governance…"
            aria-label="Search playbooks"
          />
        </form>
        {!query && (
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
            <option>All</option>
            {lib.data?.categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
      </div>
      <div className="playbooks">
        {list.map((p) => (
          <button key={p.id} className="playbook-card" onClick={() => setOpen(p.id)}>
            <span className="muted small">{p.category}</span>
            <strong>{p.title}</strong>
            <span className="small clamp-3">{p.summary}</span>
          </button>
        ))}
      </div>
      {list.length === 0 && <Empty icon={Search} title="No playbooks match" />}
      {open && <PlaybookDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CompanyNotes({ write }) {
  const crud = useCrud('knowledge');
  const [open, setOpen] = useState(null);
  if (crud.loading && !crud.data) return <Loading />;
  return (
    <>
      <div className="toolbar">
        <p className="muted grow">
          Teach the assistant about your business: strategy, pricing rules, board priorities, customer insights, policies. It searches these notes alongside
          the playbooks.
        </p>
        {write && (
          <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
            New note
          </Button>
        )}
      </div>
      {crud.data?.length === 0 && <Empty icon={BookOpen} title="No company notes yet" />}
      <div className="notes">
        {(crud.data || []).map((n) => (
          <Card
            key={n.id}
            title={n.title}
            subtitle={n.tags}
            actions={
              write && (
                <>
                  <button className="link small" onClick={() => crud.open(n)}>
                    Edit
                  </button>
                  <button className="link small danger" onClick={() => crud.remove(n)}>
                    Delete
                  </button>
                </>
              )
            }
          >
            <div className={open === n.id ? '' : 'clamp-4'}>
              <Markdown text={n.body} />
            </div>
            {n.body.length > 280 && (
              <button className="link small" onClick={() => setOpen(open === n.id ? null : n.id)}>
                {open === n.id ? 'Show less' : 'Show more'}
              </button>
            )}
          </Card>
        ))}
      </div>
      {crud.form}
    </>
  );
}

export default function Knowledge() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'playbooks';
  return (
    <>
      <PageHeader title="Playbooks & knowledge" subtitle="The frameworks a CEO reaches for, plus what is specific to your company. The assistant uses both to ground its advice." />
      <Tabs
        tabs={[
          { id: 'playbooks', label: 'CEO playbooks' },
          { id: 'company', label: 'Company knowledge' },
        ]}
        value={tab}
        onChange={(t) => setParams({ tab: t })}
      />
      {tab === 'playbooks' ? <Playbooks /> : <CompanyNotes write={canWrite(user)} />}
    </>
  );
}
