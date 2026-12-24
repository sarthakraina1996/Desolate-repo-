import { ALONE } from '../edition.js';
import { fromHash, toHash } from '../claude/route.js';
import { useEffect, useId, useRef, useState, useCallback, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { Icon, BRTile } from './icons.jsx';

export function Wordmark({ onClick }) {
  const inner = <span className="wordmark">Bright <b>Board</b></span>;
  return onClick ? <button className="linkbtn" style={{ padding: 0 }} onClick={onClick} aria-label="Bright Board home">{inner}</button> : inner;
}

export function TopBar({ children, onHome }) {
  return (
    <header className="topbar">
      <Wordmark onClick={onHome} />
      <div className="row">{children}</div>
    </header>
  );
}

// The top of a page: where you are, what it is for, and what you can do from here.
export function PageHead({ kicker, title, lead, id, side, children }) {
  const Box = id ? 'div' : 'header'; // with an id it names a full-screen dialog, whose page already has its header
  return (
    <Box className={`page-head${side ? ' with-side' : ''}`}>
      <div>
        {kicker && <p className="kicker">{kicker}</p>}
        <h1 className="h1" id={id}>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
      </div>
      {side && <div className="page-side">{side}</div>}
      {children}
    </Box>
  );
}

// A page with one thing to say, written on the board: waiting, ended, checked in, a link that does
// not work. `mark` is what the pen draws under it: a line, a tick, or a wave that keeps going.
const MARKS = {
  line: 'M4 20 C 70 8 150 26 236 12', tick: 'M96 14 L114 32 L150 -8',
  wave: 'M4 14 C 24 -6 44 -6 62 14 S 100 34 120 14 S 158 -6 178 14 S 216 34 236 14',
};
export function BoardNote({ kicker, title, mark = 'line', children, actions }) {
  return (
    <main className="wall note-page">
      <div className="sb">
        <div className="sb-face" aria-live="polite">
          {kicker && <p className="note-kicker">{kicker}</p>}
          <h1 className="note-title">{title}</h1>
          <svg className={`note-mark ${mark}`} viewBox="0 -10 240 46" {...(mark === 'wave' ? { role: 'status', 'aria-label': 'Waiting' } : { 'aria-hidden': true })}><path pathLength="1" d={MARKS[mark]} /></svg>
          {children && <div className="note-text">{children}</div>}
        </div>
        <div className="sb-tray"><div className="note-actions">{actions}</div><BRTile size={44} /></div>
      </div>
    </main>
  );
}

export function Steps({ current }) {
  const steps = ['Sign in', 'Your profile', 'Display'];
  return (
    <nav className="steps" aria-label="Setup progress">
      {steps.map((s, i) => (
        <span key={s} className={`step${i < current ? ' done' : ''}`} aria-current={i === current ? 'step' : undefined}>
          <i>{i < current ? <Icon name="check" size={16} /> : i + 1}</i><span className="lbl">{s}</span>
        </span>
      ))}
    </nav>
  );
}

export function Field({ label, hint, children, error }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
      {error && <ErrorText>{error}</ErrorText>}
    </label>
  );
}

export function ErrorText({ children }) {
  if (!children) return null;
  return <p className="error" role="alert"><Icon name="warning" size={20} />{children}</p>;
}

export function Spinner({ label = 'Loading' }) {
  return <div className="spinner" role="status" aria-label={label} />;
}

// With page, this is all there is to see: it is then the page's main part, and its words the heading.
export function LoadingState({ label = 'Loading', page, heading = page }) {
  const Box = page ? 'main' : 'div', Text = heading ? 'h1' : 'p';
  return <Box className="state"><Spinner label={label} /><Text className="muted loading-label">{label}…</Text></Box>;
}

// Keeps the keyboard inside what is open on top: it takes the focus, Tab goes round in it, Escape
// closes it and the focus goes back to whatever opened it.
const modals = []; // those open now, the topmost last
// A full screen takes the focus itself, so a tablet does not open its keyboard over it.
export function useModal(ref, onClose, { screen = false } = {}) {
  // The page behind may be drawn again at any time; that must not take the focus from the field being filled in.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const prev = document.activeElement;
    const el = ref.current;
    const first = !screen && el && (el.querySelector('[data-first]') || el.querySelector('input, select, textarea, button:not([data-close])'));
    (first || el)?.focus();
    modals.push(ref);
    // A control that turns busy drops the focus to the page; the topmost dialog still answers then.
    const lost = () => (!document.activeElement || document.activeElement === document.body) && modals[modals.length - 1] === ref;
    const onKey = (e) => {
      // Only the topmost dialog (the one holding focus) answers Escape.
      if (e.key === 'Escape' && close.current && (el?.contains(document.activeElement) || lost())) { e.stopPropagation(); close.current(); }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && (i === 0 || (i < 0 && (document.activeElement === el || lost())))) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && (i === f.length - 1 || (i < 0 && (document.activeElement === el || lost())))) { e.preventDefault(); f[0].focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { modals.splice(modals.indexOf(ref), 1); window.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, [ref, screen]);
}

// Each dialog gets its own title ID, so a dialog opened over another is named by its own title.
// back: words for a button before the title that closes it, for a list someone may only look through.
export function Dialog({ title, children, onClose, wide, labelledBy: given, footer, back }) {
  const auto = `dlg-${useId().replace(/:/g, '')}`;
  const labelledBy = given || auto;
  const ref = useRef(null);
  useModal(ref, onClose);
  // Words longer than the window can be scrolled with the keyboard even when nothing in them takes the focus.
  const body = useRef(null);
  useEffect(() => {
    const el = body.current;
    const see = () => { if (el.scrollHeight > el.clientHeight + 1 && !el.querySelector('button, input, select, textarea, a[href]')) el.tabIndex = 0; else el.removeAttribute('tabindex'); };
    const o = new ResizeObserver(see); o.observe(el);
    return () => o.disconnect();
  }, []);
  // Drawn at the top of the page, so whatever opened it cannot clip, move or scale it. A form in
  // it belongs to it alone, never to a form around the button that opened it.
  return createPortal(
    <div className="scrim" onSubmit={(e) => e.stopPropagation()} onPointerDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div ref={ref} className={`dialog${wide ? ' wide' : ''}${typeof wide === 'string' ? ` ${wide}` : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1}>
        <div className="dialog-head">
          {back && <button className="btn back" onClick={onClose}><Icon name="back" size={20} />{back}</button>}
          <h2 className="h2" id={labelledBy}>{title}</h2>
          {onClose && <button className="btn ghost icon-only" data-close onClick={onClose} aria-label="Close"><Icon name="close" /></button>}
        </div>
        <div className="dialog-body" ref={body}>{children}</div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>, document.body);
}

// ---------- toasts ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(0);
  const show = useCallback((message, action, ms = 4200) => {
    clearTimeout(timer.current);
    setToast({ message, action, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), ms);
  }, []);
  // What a message offers belongs to the page it was shown on: “Undo” leaves with its board.
  useEffect(() => {
    const left = () => setToast((t) => (t?.action ? null : t));
    window.addEventListener('bb-go', left);
    return () => window.removeEventListener('bb-go', left);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" className="sr-only">{toast?.message}</div>
      {toast && (
        <section className="toast" key={toast.key} aria-label="Message">
          <span>{toast.message}</span>
          {toast.action && <button className="linkbtn" onClick={() => { toast.action.run(); setToast(null); }}>{toast.action.label}</button>}
        </section>
      )}
    </ToastCtx.Provider>
  );
}

// Runs an async action with busy and error state; errors become readable messages.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async (fn) => {
    setBusy(true); setError('');
    try { return await fn(); }
    catch (e) { setError(e.message || 'Something went wrong.'); return undefined; }
    finally { setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

export function OfflineBanner({ offline, leaseUntil, cloud }) {
  if (!offline) return null;
  return (
    <div className="banner" role="status">
      <Icon name="offline" />
      Offline. Boards on this device stay available{leaseUntil ? ` until ${new Date(leaseUntil).toLocaleDateString()}` : ''}; changes are kept here{cloud ? ' and saved in the cloud when you are back' : ''}.
    </div>
  );
}

// Minimal router: pathname-based, with history.
const RouterCtx = createContext({ path: '/', go: () => {} });
export const useRouter = () => useContext(RouterCtx);
export function Router({ children }) {
  const [path, setPath] = useState(ALONE ? fromHash(location.hash) || '/' : location.pathname + location.search);
  useEffect(() => {
    const on = () => { const p = ALONE ? fromHash(location.hash) : location.pathname + location.search; if (p) setPath(p); };
    const name = ALONE ? 'hashchange' : 'popstate';
    window.addEventListener(name, on);
    return () => window.removeEventListener(name, on);
  }, []);
  const go = useCallback((to, { replace } = {}) => {
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('bb-go'));
    if (ALONE) {
      const h = toHash(to);
      if (h !== location.hash.slice(1)) { if (replace) location.replace(`#${h}`); else location.hash = h; }
    } else {
      if (to === location.pathname + location.search) return;
      history[replace ? 'replaceState' : 'pushState'](null, '', to);
    }
    setPath(to);
  }, []);
  return <RouterCtx.Provider value={{ path, go }}>{children}</RouterCtx.Provider>;
}

export const fmtDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => (iso ? new Date(iso).toLocaleDateString(undefined, opts) : '');
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return fmtDate(iso);
}
