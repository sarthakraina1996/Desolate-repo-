import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FilePlus2, FileText, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, canWrite } from '../lib/auth.js';
import { notifyDataChanged } from '../lib/hooks.js';
import { shortDate } from '../lib/format.js';
import { useCrud } from '../components/useCrud.jsx';
import Markdown from '../components/Markdown.jsx';
import { Badge, Button, Card, Empty, Field, LinkButton, Loading, Modal, PageHeader, useAction } from '../components/ui.jsx';

const KINDS = ['Board memo', 'Investor update', 'Strategy one-pager', 'Business plan', 'Quarterly OKR plan', 'All-hands memo', 'Press release', 'Customer letter', 'Hiring plan', 'Pricing proposal'];

function DraftDialog({ onClose, onDone }) {
  const { ai } = useAuth();
  const [kind, setKind] = useState(KINDS[0]);
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [run, busy] = useAction();
  const prompt = `Draft a ${kind.toLowerCase()}${title ? ` titled "${title}"` : ''}. ${brief} Save it as a document.`;
  return (
    <Modal
      title="Draft a document"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {ai ? (
            <Button
              variant="primary"
              icon={Sparkles}
              loading={busy}
              disabled={!brief.trim()}
              onClick={async () => {
                const doc = await run(() => api.post('/documents/draft', { kind, title: title || undefined, brief }), 'Draft ready.');
                if (doc) onDone(doc);
              }}
            >
              {busy ? 'Writing… (up to a minute)' : 'Draft with AI'}
            </Button>
          ) : (
            <Link className="btn btn-primary" to={`/assistant?q=${encodeURIComponent(prompt)}`}>
              <Sparkles size={15} /> <span>Ask the assistant</span>
            </Link>
          )}
        </>
      }
    >
      <div className="form-grid">
        <Field label="Type">
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Field label="Title (optional)">
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="What should it cover?" wide hint="Audience, key messages, decisions needed, tone. Your latest figures are added automatically.">
          <textarea rows={6} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. December update for investors: highlight 52% YoY growth, runway plan, Series B timing and two asks (intros to retail CIOs, a CFO candidate)." />
        </Field>
      </div>
    </Modal>
  );
}

export default function Documents() {
  const { user } = useAuth();
  const write = canWrite(user);
  const crud = useCrud('documents');
  const [selected, setSelected] = useState(null);
  const [drafting, setDrafting] = useState(false);
  const docs = crud.data || [];
  const doc = docs.find((d) => d.id === selected) || docs[0];

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="Board memos, investor updates, plans and letters. Download as PDF, Word or Markdown."
        actions={
          write && (
            <>
              <Button icon={FilePlus2} onClick={() => crud.open({}, { kind: 'Document' })}>
                Blank document
              </Button>
              <Button variant="primary" icon={Sparkles} onClick={() => setDrafting(true)}>
                Draft with AI
              </Button>
            </>
          )
        }
      />
      {crud.loading && !crud.data ? (
        <Loading />
      ) : docs.length === 0 ? (
        <Empty icon={FileText} title="No documents yet" action={write && <Button variant="primary" icon={Sparkles} onClick={() => setDrafting(true)}>Draft your first</Button>}>
          Ask for a board memo, an investor update or a strategy one-pager. The draft uses your latest figures and the playbook library.
        </Empty>
      ) : (
        <div className="docs">
          <aside className="doc-list">
            {docs.map((d) => (
              <button key={d.id} className={`doc-item ${doc?.id === d.id ? 'active' : ''}`} onClick={() => setSelected(d.id)}>
                <strong className="clamp-2">{d.title}</strong>
                <span className="muted small">
                  {d.kind || 'Document'} · {shortDate((d.updated_at || d.created_at || '').slice(0, 10))}
                </span>
              </button>
            ))}
          </aside>
          {doc && (
            <Card
              className="doc-view"
              title={doc.title}
              subtitle={
                <>
                  {doc.kind || 'Document'}
                  {doc.source === 'assistant' ? (
                    <>
                      {' '}
                      <Badge tone="info">AI draft, review before sending</Badge>
                    </>
                  ) : null}
                </>
              }
              actions={
                <>
                  <LinkButton size="small" href={`/api/documents/${doc.id}/pdf`} icon={Download}>
                    PDF
                  </LinkButton>
                  <LinkButton size="small" href={`/api/documents/${doc.id}/doc`} icon={Download}>
                    Word
                  </LinkButton>
                  <LinkButton size="small" href={`/api/documents/${doc.id}/md`} icon={Download}>
                    Markdown
                  </LinkButton>
                  {write && (
                    <>
                      <button className="icon-btn small" onClick={() => crud.open(doc)} aria-label="Edit document">
                        <Pencil size={15} />
                      </button>
                      <button className="icon-btn small" onClick={() => crud.remove(doc).then(() => setSelected(null))} aria-label="Delete document">
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </>
              }
            >
              <Markdown text={doc.body} className="doc-body" />
            </Card>
          )}
        </div>
      )}
      {crud.form}
      {drafting && (
        <DraftDialog
          onClose={() => setDrafting(false)}
          onDone={(d) => {
            setDrafting(false);
            setSelected(d.id);
            notifyDataChanged();
          }}
        />
      )}
    </>
  );
}
