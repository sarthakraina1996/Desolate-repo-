// Shared building blocks: brand, layout, controls, overlays, status pills and data hooks.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { api, ago } from './api.js';

// ---------- brand ----------
export function Wordmark({ size = 26, tagline = true }) {
  return (
    <span className="wordmark" style={{ fontSize: size }} aria-label="BrainADZ Live">
      <span className="wm">
        <span className="b">BrainADZ</span>
        <span className="l">Live</span>
        <svg
          width={size * 0.62}
          height={size * 0.62}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#C8202A"
          strokeWidth="2.4"
          strokeLinecap="round"
          style={{ marginLeft: 2, marginBottom: size * 0.08 }}
          aria-hidden
        >
          <circle cx="5" cy="12" r="1.8" fill="#C8202A" stroke="none" />
          <path d="M9 8.5a5 5 0 0 1 0 7" />
          <path d="M12.5 5.5a9 9 0 0 1 0 13" />
          <path d="M16 3a12.5 12.5 0 0 1 0 18" />
        </svg>
      </span>
      {tagline && <span className="tag">From Vision to Visibility</span>}
    </span>
  );
}
export function LoopMark({ size = 18, color = '#fff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path
        d="M10 10a6 6 0 1 0 0 12c3.6 0 5.4-3 6-6s2.4-6 6-6a6 6 0 1 1 0 12c-3.6 0-5.4-3-6-6s-2.4-6-6-6Z"
        stroke={color}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Product({ sub }) {
  return (
    <span className="product">
      <span className="mark">
        <LoopMark />
      </span>
      <span>
        LoopCue
        {sub && (
          <span
            className="muted"
            style={{ display: 'block', fontSize: 11.5, fontWeight: 550, letterSpacing: 0 }}
          >
            {sub}
          </span>
        )}
      </span>
    </span>
  );
}
// The booklet's hexagon line-art, used as a quiet background ornament.
export function HexArt({ size = 320, style, className = '' }) {
  const hex = (cx, cy, r) => {
    const pts = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    });
    return <polygon key={`${cx}-${cy}-${r}`} points={pts.join(' ')} />;
  };
  const cells = [];
  const r = 26;
  const w = Math.sqrt(3) * r;
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 7; col++) {
      if ((row * 7 + col) % 3 === 1 || (row + col) % 5 === 0) continue;
      cells.push(hex(col * w + (row % 2) * (w / 2) + r, row * r * 1.5 + r, r - 2));
    }
  return (
    <svg
      className={`hex-art ${className}`}
      width={size}
      height={size}
      viewBox="0 0 320 320"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      style={style}
      aria-hidden
    >
      {cells}
      {hex(160, 160, 60)}
      {hex(160, 160, 90)}
    </svg>
  );
}

// ---------- layout ----------
export function PageHead({ kicker, title, sub, actions, crumbs }) {
  return (
    <div className="page-head">
      <div className="grow">
        {crumbs && <div className="crumbs">{crumbs}</div>}
        {kicker && <div className="kicker">{kicker}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
export function Card({ title, sub, right, children, pad, className = '', foot, style }) {
  return (
    <section className={`card ${pad ? 'pad' : ''} ${className}`} style={style}>
      {(title || right) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {right && <div className="right">{right}</div>}
        </div>
      )}
      {children}
      {foot && <div className="card-foot">{foot}</div>}
    </section>
  );
}
export function Empty({ icon: Icon = Info, title, children, tone = 'navy', action }) {
  return (
    <div className="empty">
      <div className={`ic ${tone}`}>
        <Icon size={22} />
      </div>
      {title && <b>{title}</b>}
      {children && <div style={{ maxWidth: 380 }}>{children}</div>}
      {action && <div className="mt-8">{action}</div>}
    </div>
  );
}
export function Skeleton({ h = 18, w = '100%', style }) {
  return <div className="skeleton" style={{ height: h, width: w, ...style }} />;
}
export function Loading({ rows = 3 }) {
  return (
    <div className="col" style={{ padding: 20 }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} h={i === 0 ? 26 : 16} w={i === 0 ? '40%' : `${90 - i * 12}%`} />
      ))}
    </div>
  );
}
export function Avatar({ name = '?', size = 34 }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.37 }}>
      {initials}
    </span>
  );
}

// ---------- controls ----------
export function Button({
  kind = '',
  size = '',
  icon: Icon,
  loading,
  children,
  className = '',
  ...rest
}) {
  return (
    <button
      className={`btn ${kind} ${size} ${!children ? 'icon' : ''} ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? (
        <Loader2 size={16} className="spin" />
      ) : Icon ? (
        <Icon size={size === 'lg' ? 18 : 16} />
      ) : null}
      {children}
    </button>
  );
}
export function Field({ label, hint, children, className = '', error }) {
  return (
    <div className={`field ${className}`}>
      {label && <label>{label}</label>}
      {children}
      {error ? (
        <span className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </span>
      ) : (
        hint && <span className="hint">{hint}</span>
      )}
    </div>
  );
}
export const Input = (p) => <input className="input" {...p} />;
export const Textarea = (p) => <textarea className="input" {...p} />;
export function Select({ options, ...p }) {
  return (
    <select className="select" {...p}>
      {options.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o.value ?? o, o.label ?? o];
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  );
}
export function MoneyInput({ value, onChange, currency = 'INR', ...p }) {
  return (
    <div className="input-group">
      <span className="addon">{currency === 'INR' ? '₹' : currency}</span>
      <input
        className="input money"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ''))}
        {...p}
      />
    </div>
  );
}
export function Seg({ value, onChange, options }) {
  return (
    <div className="seg" role="tablist">
      {options.map(([v, l, Icon]) => (
        <button
          key={v}
          type="button"
          className={value === v ? 'on' : ''}
          onClick={() => onChange(v)}
        >
          {Icon && <Icon size={14} />}
          {l}
        </button>
      ))}
    </div>
  );
}
export function Tabs({ value, onChange, tabs }) {
  return (
    <div className="tabs">
      {tabs.map(([v, l, n]) => (
        <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
          {n != null && <span className="n">{n}</span>}
        </button>
      ))}
    </div>
  );
}
export function Check({ checked, onChange, children, disabled }) {
  return (
    <label className="check" style={disabled ? { opacity: 0.55 } : undefined}>
      <input
        type="checkbox"
        checked={Boolean(checked)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}
export function Note({ tone = '', icon: Icon = Info, children }) {
  return (
    <div className={`note-box ${tone}`}>
      <Icon size={16} />
      <div>{children}</div>
    </div>
  );
}

// ---------- overlays ----------
export function Modal({ title, sub, onClose, children, foot, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        className={`modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <div className="modal-head">
          <div className="grow">
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <Button kind="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className="modal-body">{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  );
}
export function Drawer({ title, sub, onClose, children, foot }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div
      className="overlay drawer-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div className="drawer" role="dialog" aria-modal="true">
        <div
          className="modal-head"
          style={{ paddingBottom: 14, borderBottom: '1px solid var(--line-2)' }}
        >
          <div className="grow">
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <Button kind="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        <div className="modal-body">{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  );
}

const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, tone = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, msg, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'error' ? 'error' : ''}`}>
            {t.tone === 'error' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------- auth ----------
export const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const canDo = (me, perm) => Boolean(me?.perms?.includes('*') || me?.perms?.includes(perm));

// ---------- data hooks ----------
// Loads a GET endpoint; reload() refetches; `poll` (ms) refreshes quietly in the background.
export function useApi(path, { poll, deps = [] } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
  const live = useRef(true);
  const load = useCallback(
    async (quiet) => {
      if (!path) return;
      if (!quiet) setState((s) => ({ ...s, loading: true }));
      try {
        const data = await api(path);
        if (live.current) setState({ data, error: null, loading: false });
      } catch (e) {
        if (live.current)
          setState((s) => ({ data: quiet ? s.data : null, error: e, loading: false }));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [path, ...deps],
  );
  useEffect(() => {
    live.current = true;
    load();
    if (!poll) return () => (live.current = false);
    const t = setInterval(() => document.visibilityState === 'visible' && load(true), poll);
    return () => {
      live.current = false;
      clearInterval(t);
    };
  }, [load, poll]);
  return {
    ...state,
    reload: () => load(true),
    setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })),
  };
}
// Wraps an async action with a loading flag and error toast.
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const run = useCallback(
    async (key, fn, okMsg) => {
      setBusy(key);
      try {
        const r = await fn();
        if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
        return r;
      } catch (e) {
        toast(e.message, 'error');
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );
  return [busy, run];
}
export function ErrorState({ error, onRetry }) {
  return (
    <Empty
      icon={AlertTriangle}
      tone="red"
      title={
        error?.status === 404
          ? 'Not found'
          : error?.status === 403
            ? 'No access'
            : 'Could not load this'
      }
      action={
        onRetry && (
          <Button size="sm" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {error?.message}
    </Empty>
  );
}

// ---------- status ----------
export function ScreenStatus({ status, lastSeenAt, compact }) {
  if (!status) return null;
  if (status.online && !status.issues?.length)
    return (
      <span className="pill green">
        <span className="dot live" /> Online
      </span>
    );
  if (!status.online)
    return (
      <span
        className="pill red"
        title={
          lastSeenAt
            ? `Last contact ${new Date(lastSeenAt).toLocaleString('en-IN')}`
            : 'Never connected'
        }
      >
        <span className="dot" /> Offline{!compact && lastSeenAt ? ` · ${ago(lastSeenAt)}` : ''}
      </span>
    );
  return (
    <span className="pill amber">
      <span className="dot" /> {status.issues[0]}
    </span>
  );
}
export const CUE_STATES = {
  awaiting_approval: ['Awaiting approval', 'violet'],
  queued: ['Queued', ''],
  downloading: ['Downloading', 'blue'],
  saved: ['Saved on player', 'blue'],
  playing: ['Playing', 'green'],
  failed: ['Failed', 'red'],
  expired: ['Expired', 'amber'],
  cancelled: ['Stopped', ''],
  replaced: ['Replaced', ''],
};
export function CueState({ state }) {
  const [l, t] = CUE_STATES[state] || [state, ''];
  return (
    <span className={`pill ${t}`}>
      {state === 'playing' ? (
        <span className="dot live" />
      ) : state === 'downloading' ? (
        <Loader2 size={12} className="spin" />
      ) : (
        <span className="dot" />
      )}
      {l}
    </span>
  );
}
const ORDER = ['queued', 'downloading', 'saved', 'playing'];
export function StateTrack({ state }) {
  const i = ORDER.indexOf(state);
  return (
    <span className="states" aria-hidden>
      {ORDER.map((s, k) => (
        <i
          key={s}
          className={
            state === 'failed' && k === 1
              ? 'bad'
              : i > k
                ? 'on'
                : i === k
                  ? state === 'playing'
                    ? 'on'
                    : 'cur'
                  : ''
          }
        />
      ))}
    </span>
  );
}
export const INVOICE_STATUS = {
  open: ['Open', 'blue'],
  partially_paid: ['Part paid', 'amber'],
  paid: ['Paid', 'green'],
  void: ['Void', ''],
  overdue: ['Overdue', 'red'],
};
export function InvoiceStatus({ inv, today }) {
  const overdue = inv.balance_paise > 0 && today && inv.due_date < today;
  const [l, t] = overdue
    ? [inv.status === 'partially_paid' ? 'Part paid · overdue' : 'Overdue', 'red']
    : INVOICE_STATUS[inv.status] || [inv.status, ''];
  return <span className={`pill ${t}`}>{l}</span>;
}
export const MODE_LABEL = {
  now: 'Play now',
  schedule: 'Scheduled',
  override: 'Temporary override',
};
export const CHANNEL_LABEL = { email: 'Email', whatsapp: 'WhatsApp', inapp: 'In-app' };
export const DELIVERY = {
  queued: ['Queued', ''],
  sending: ['Sending', 'blue'],
  sent: ['Sent', 'green'],
  delivered: ['Delivered', 'green'],
  read: ['Read', 'green'],
  failed: ['Failed', 'red'],
  cancelled: ['Cancelled', ''],
};
export function DeliveryPill({ status }) {
  const [l, t] = DELIVERY[status] || [status, ''];
  return <span className={`pill sm ${t}`}>{l}</span>;
}

// ---------- signage preview ----------
// A device frame at the screen's real aspect ratio, labelled with what the picture is.
export function ScreenFrame({
  w = 1920,
  h = 1080,
  src,
  type = 'image',
  label,
  labelTone = 'design',
  maxW = 520,
  maxH = 340,
  children,
  stand = true,
}) {
  const ratio = w / h;
  let width = maxW;
  let height = width / ratio;
  if (height > maxH) {
    height = maxH;
    width = height * ratio;
  }
  return (
    <div
      className={`screen-frame ${h > w ? 'portrait' : ''}`}
      style={{ width: width + 14, marginBottom: stand ? 14 : 0 }}
    >
      {label && <span className={`preview-label ${labelTone}`}>{label}</span>}
      <div className="glass" style={{ width, height }}>
        {children ||
          (src ? (
            type === 'video' ? (
              <video src={src} muted autoPlay loop playsInline />
            ) : (
              <img src={src} alt={label || 'Screen preview'} />
            )
          ) : (
            <span className="muted small">No picture yet</span>
          ))}
      </div>
      {stand && <span className="stand" />}
    </div>
  );
}

// Render warnings from the server: { level: 'error' | 'warning', text, zone }.
export function Warnings({ list }) {
  if (!list?.length) return null;
  return (
    <div className="warn-list">
      {list.map((w, i) => {
        const text = typeof w === 'string' ? w : w.text;
        const err = w.level === 'error';
        return (
          <div
            key={i}
            className="warn-item"
            style={err ? { background: 'var(--red-50)', color: 'var(--red)' } : undefined}
          >
            <AlertTriangle size={14} style={{ flex: 'none', marginTop: 1 }} /> {text}
          </div>
        );
      })}
    </div>
  );
}
