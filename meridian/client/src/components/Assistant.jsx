// The AI chief of staff: a chat that can read the business, run forecasts and do work
// (create tasks, log decisions, draft documents, prepare reports).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, Bot, CheckCircle2, Download, FileText, Loader2, Plus, Sparkles, Square, Trash2, Wrench } from 'lucide-react';
import { api, streamChat } from '../lib/api.js';
import { useApi } from '../lib/hooks.js';
import Markdown from './Markdown.jsx';
import { Callout, LinkButton, useToast } from './ui.jsx';

export const SUGGESTIONS = [
  'Give me my CEO briefing for today',
  'What is our runway and how do we extend it to 24 months?',
  'Forecast revenue for the next 12 months',
  'What if we grow 6% a month and hire 3 people a month?',
  'Which risks need my attention this week?',
  'Draft a monthly investor update',
  'Create a task to review Q4 pricing with the CFO by Friday',
  'How should we use AI to cut operating costs?',
];

function ActionCard({ a }) {
  return (
    <div className="action-card">
      <CheckCircle2 size={15} className="ok" aria-hidden />
      <span>
        {a.verb && <span className="muted">{a.verb[0].toUpperCase() + a.verb.slice(1)} </span>}
        {a.link ? <Link to={a.link}>{a.label}</Link> : <strong>{a.label}</strong>}
      </span>
      {a.downloads && (
        <span className="action-downloads">
          {a.downloads.pdf && (
            <LinkButton size="small" href={a.downloads.pdf} icon={Download} iconSize={13}>
              PDF
            </LinkButton>
          )}
          {a.downloads.csv && (
            <LinkButton size="small" href={a.downloads.csv} icon={Download} iconSize={13}>
              CSV
            </LinkButton>
          )}
          {a.downloads.md && (
            <LinkButton size="small" href={a.downloads.md} icon={FileText} iconSize={13}>
              Markdown
            </LinkButton>
          )}
        </span>
      )}
    </div>
  );
}

function Message({ m }) {
  if (m.role === 'user') return <div className="msg msg-user">{m.text}</div>;
  return (
    <div className="msg msg-assistant">
      <div className="msg-avatar" aria-hidden>
        <Sparkles size={14} />
      </div>
      <div className="msg-body">
        {m.tools?.length > 0 && (
          <div className="tool-trail">
            {m.tools.map((t, i) => (
              <span key={i} className={`tool-chip ${m.pending && i === m.tools.length - 1 ? 'live' : ''}`}>
                {m.pending && i === m.tools.length - 1 ? <Loader2 size={12} className="spin" /> : <Wrench size={12} />}
                {t}
              </span>
            ))}
          </div>
        )}
        {m.text ? <Markdown text={m.text} /> : m.pending ? <div className="typing"><span /><span /><span /></div> : null}
        {m.error && <Callout tone="critical">{m.error}</Callout>}
        {m.actions?.length > 0 && (
          <div className="actions">
            {m.actions.map((a, i) => (
              <ActionCard key={i} a={a} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Assistant({ compact = false, initialPrompt, onDataChanged }) {
  const status = useApi('/assistant/status');
  const convs = useApi(compact ? null : '/assistant/conversations');
  const [convId, setConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef(null);
  const scroller = useRef(null);
  const sentInitial = useRef(false);
  const toast = useToast();

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (initialPrompt && !sentInitial.current) {
      sentInitial.current = true;
      send(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const open = async (id) => {
    if (busy) return;
    const c = await api.get(`/assistant/conversations/${id}`).catch((e) => toast(e.message, 'critical'));
    if (!c) return;
    setConvId(c.id);
    setMessages(c.messages.map((m) => ({ role: m.role, text: m.display, actions: m.actions })));
  };

  const remove = async (id) => {
    await api.del(`/assistant/conversations/${id}`);
    if (id === convId) newChat();
    convs.reload();
  };

  const newChat = () => {
    abort.current?.abort();
    setConvId(null);
    setMessages([]);
  };

  async function send(textArg) {
    const text = (textArg ?? input).trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    setMessages((ms) => [...ms, { role: 'user', text }, { role: 'assistant', text: '', tools: [], actions: [], pending: true }]);
    const patch = (fn) =>
      setMessages((ms) => {
        const copy = ms.slice();
        copy[copy.length - 1] = fn({ ...copy[copy.length - 1] });
        return copy;
      });
    let changed = false;
    try {
      await streamChat({
        message: text,
        conversationId: convId,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'conversation') setConvId(ev.id);
          else if (ev.type === 'text') patch((m) => ({ ...m, text: ev.text !== undefined ? ev.text : m.text + ev.delta }));
          else if (ev.type === 'tool') patch((m) => ({ ...m, tools: [...m.tools, ev.label], text: m.text && !m.text.endsWith('\n') ? `${m.text}\n\n` : m.text }));
          else if (ev.type === 'action') {
            changed = true;
            patch((m) => ({ ...m, actions: [...m.actions, ev.action] }));
          } else if (ev.type === 'done') patch((m) => ({ ...m, text: ev.text, actions: ev.actions, pending: false }));
          else if (ev.type === 'error') patch((m) => ({ ...m, error: ev.message, pending: false }));
        },
      });
    } catch (e) {
      if (e.name === 'AbortError') patch((m) => ({ ...m, pending: false, text: m.text || '_Stopped._' }));
      else patch((m) => ({ ...m, pending: false, error: e.message }));
    } finally {
      patch((m) => ({ ...m, pending: false }));
      setBusy(false);
      abort.current = null;
      if (!compact) convs.reload();
      if (changed) onDataChanged?.();
    }
  }

  const ai = status.data?.ai;
  return (
    <div className={`assistant ${compact ? 'compact' : ''}`}>
      {!compact && (
        <aside className="conv-list">
          <button className="btn btn-primary conv-new" onClick={newChat}>
            <Plus size={15} /> New conversation
          </button>
          <div className="conv-items">
            {(convs.data || []).map((c) => (
              <div key={c.id} className={`conv-item ${c.id === convId ? 'active' : ''}`}>
                <button className="conv-open" onClick={() => open(c.id)} title={c.title}>
                  {c.title}
                </button>
                <button className="icon-btn small" onClick={() => remove(c.id)} aria-label={`Delete ${c.title}`}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {convs.data?.length === 0 && <p className="muted small pad">Your conversations appear here.</p>}
          </div>
        </aside>
      )}
      <div className="chat">
        <div className="chat-scroll" ref={scroller}>
          {messages.length === 0 ? (
            <div className="chat-welcome">
              <div className="chat-logo">
                <Bot size={26} />
              </div>
              <h2>Your AI chief of staff</h2>
              <p className="muted">
                Ask about performance, cash, strategy or risks. I can run forecasts and what-ifs, prepare reports, draft documents and create tasks,
                decisions and risks for you.
              </p>
              {status.data && !ai && (
                <Callout tone="info">
                  Running in built-in mode: answers come from your data and the playbook library. Add an Anthropic API key on the server for full
                  AI reasoning, writing and web research.
                </Callout>
              )}
              <div className="suggestions">
                {SUGGESTIONS.slice(0, compact ? 5 : 8).map((s) => (
                  <button key={s} className="suggestion" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) => <Message key={i} m={m} />)
          )}
        </div>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            value={input}
            rows={compact ? 2 : 2}
            placeholder={status.data?.canWrite === false ? 'Ask anything (view-only: I can read but not change data)' : 'Ask anything, or tell me what to do…'}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            aria-label="Message"
          />
          {busy ? (
            <button type="button" className="send stop" onClick={() => abort.current?.abort()} aria-label="Stop">
              <Square size={14} />
            </button>
          ) : (
            <button type="submit" className="send" disabled={!input.trim()} aria-label="Send">
              <ArrowUp size={17} />
            </button>
          )}
        </form>
        <div className="composer-note">
          {ai ? 'AI can make mistakes. Check important figures against your reports.' : 'Built-in mode. Enter to send, Shift+Enter for a new line.'}
        </div>
      </div>
    </div>
  );
}
