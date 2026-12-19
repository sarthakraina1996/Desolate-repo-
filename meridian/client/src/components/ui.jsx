import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X, XOctagon } from 'lucide-react';
import { getTransport } from '../lib/api.js';

export function Card({ title, subtitle, actions, children, className = '', pad = true, id }) {
  return (
    <section className={`card ${className}`} id={id}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {subtitle && <p className="card-sub">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'card-body' : ''}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
      {children}
    </div>
  );
}

export function Button({ variant = 'default', size, icon: Icon, children, loading, className = '', ...rest }) {
  return (
    <button className={`btn btn-${variant} ${size ? `btn-${size}` : ''} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Loader2 size={15} className="spin" /> : Icon ? <Icon size={15} aria-hidden /> : null}
      {children && <span>{children}</span>}
    </button>
  );
}

export function LinkButton({ href, icon: Icon, children, variant = 'default', download, size, iconSize = 15 }) {
  const cls = `btn btn-${variant} ${size ? `btn-${size}` : ''}`;
  // In the Claude artifact build, API files are produced in the page and offered through
  // the artifact's downloads capability.
  if (getTransport() && href?.startsWith('/api/')) return <ApiDownload href={href} className={cls} icon={Icon} iconSize={iconSize}>{children}</ApiDownload>;
  return (
    <a className={cls} href={href} download={download}>
      {Icon && <Icon size={iconSize} aria-hidden />}
      <span>{children}</span>
    </a>
  );
}

function ApiDownload({ href, className, icon: Icon, iconSize, children }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await getTransport().download(href);
    } catch (e) {
      toast?.(e.message || 'The download did not start.', 'critical');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={className} onClick={go} disabled={busy}>
      {busy ? <Loader2 size={iconSize} className="spin" aria-hidden /> : Icon && <Icon size={iconSize} aria-hidden />}
      <span>{children}</span>
    </button>
  );
}

const STATUS_TONE = {
  'On track': 'good', Done: 'good', Won: 'good', Closed: 'neutral', Decided: 'info', Reviewed: 'good', Mitigating: 'info', Accepted: 'neutral',
  'At risk': 'warning', 'In progress': 'info', Proposed: 'neutral', 'Not started': 'neutral', 'To do': 'neutral', Open: 'warning',
  'Off track': 'critical', Lost: 'critical', Reversed: 'serious', High: 'serious', Medium: 'warning', Low: 'neutral',
};
const TONE_ICON = { good: CheckCircle2, warning: AlertTriangle, serious: AlertCircle, critical: XOctagon, info: Info };

// Status pill: always an icon plus a label, never colour alone.
export function Status({ value, tone }) {
  if (!value) return null;
  const t = tone || STATUS_TONE[value] || 'neutral';
  const Icon = TONE_ICON[t];
  return (
    <span className={`pill pill-${t}`}>
      {Icon && <Icon size={12} aria-hidden />}
      {value}
    </span>
  );
}

export function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Progress({ value, tone }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const t = tone || (v >= 70 ? 'good' : v >= 40 ? 'info' : 'warning');
  return (
    <div className="progress" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={`progress-bar progress-${t}`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="loading">
      <Loader2 size={18} className="spin" /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="callout callout-critical" role="alert">
      <XOctagon size={16} aria-hidden />
      <div>
        {error.message || String(error)}
        {onRetry && (
          <button className="link" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function Callout({ tone = 'info', children, icon }) {
  const Icon = icon || TONE_ICON[tone] || Info;
  return (
    <div className={`callout callout-${tone}`}>
      <Icon size={16} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="empty">
      {Icon && <Icon size={28} aria-hidden />}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={`tab ${value === t.id ? 'active' : ''}`} onClick={() => onChange(t.id)}>
          {t.icon && <t.icon size={15} aria-hidden />}
          {t.label}
          {t.count != null && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        return (
          <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
            {typeof o === 'string' ? o : o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('input, textarea, select')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, wide }) {
  return (
    <label className={`field ${wide ? 'field-wide' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

// ---------- Toasts ----------

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((text, tone = 'good') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => {
          const Icon = TONE_ICON[t.tone] || Info;
          return (
            <div key={t.id} className={`toast toast-${t.tone}`}>
              <Icon size={16} aria-hidden /> {t.text}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

// Runs an async action, showing a toast on success or failure.
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (fn, success) => {
      setBusy(true);
      try {
        const out = await fn();
        if (success) toast(typeof success === 'function' ? success(out) : success);
        return out;
      } catch (e) {
        toast(e.message || 'Something went wrong.', 'critical');
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return [run, busy];
}
