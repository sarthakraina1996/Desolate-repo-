// Top-bar search: opens pages and everyday tasks ("apply leave", "payslip") and finds people,
// jobs and policies. Ctrl+K (Cmd+K on a Mac) opens it from anywhere.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellRing,
  Fingerprint,
  FolderKanban,
  KeyRound,
  LogOut,
  ScrollText,
  Smartphone,
  BriefcaseBusiness,
  UserSearch,
} from 'lucide-react';
import { useApp } from '../context.jsx';
import { api } from '../lib/api.js';
import { commandsFor, findCommands, suggestions } from '../lib/commands.js';
import { useClickOutside, useDebounced } from '../lib/hooks.js';
import { Avatar } from './ui.jsx';
import { IconSearch, moduleFor } from './icons.jsx';

// Icons of tasks that open a dialog instead of a page, and of the results that aren't people.
const RUN_ICON = {
  password: KeyRound,
  passkey: Fingerprint,
  alerts: BellRing,
  getapp: Smartphone,
  projects: FolderKanban,
  signout: LogOut,
};
const TYPE_ICON = { Policy: ScrollText, Job: BriefcaseBusiness, Candidate: UserSearch };
const isMac = /mac/i.test(navigator.platform || '');

// The picture beside a row: a person's initials, or the icon of the section it opens.
function RowIcon({ r }) {
  if (r.type === 'Employee') return <Avatar name={r.title} size={32} />;
  const section = moduleFor((r.to || r.link || '').split('?')[0]);
  const Icon = RUN_ICON[r.run] || TYPE_ICON[r.type] || section.Icon;
  return (
    <span className="search-ic" style={{ background: r.run ? undefined : section.soft }}>
      <Icon size={18} />
    </span>
  );
}

// `items` is the person's menu, `has` which optional tasks apply, `onRun` runs a named action.
export default function GlobalSearch({ items, has, onRun }) {
  const { user } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState({ q: '', results: [] }); // the server's answer, and to what
  const [focus, setFocus] = useState(0);
  const dq = useDebounced(q, 220).trim();
  const nav = useNavigate();
  const input = useRef(null);
  const list = useRef(null);
  const ref = useClickOutside(useCallback(() => setOpen(false), []));

  // Ctrl+K from anywhere, except behind an open dialog
  useEffect(() => {
    const onKey = (e) => {
      if (e.key?.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey)
        return;
      e.preventDefault();
      if (document.querySelector('.overlay')) return;
      input.current?.focus();
      input.current?.select();
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Ask the server once typing pauses (2+ characters); a reply to an older query is ignored.
  useEffect(() => {
    if (dq.length < 2) return setFound({ q: dq, results: [] });
    let alive = true;
    api
      .get(`/search?q=${encodeURIComponent(dq)}`)
      .then((r) => alive && setFound({ q: dq, results: r.results }))
      .catch(() => alive && setFound({ q: dq, results: [] }));
    return () => {
      alive = false;
    };
  }, [dq]);

  const commands = useMemo(
    () => commandsFor({ items, role: user.role, has }),
    [items, user.role, has],
  );
  const text = q.trim();
  const tasks = text ? findCommands(commands, text) : suggestions(commands, user.role);
  const records = text.length >= 2 ? found.results : [];
  const rows = [...tasks, ...records];
  const waiting = text.length >= 2 && found.q !== text;
  // Keep the highlighted row in view while moving with the arrow keys
  useEffect(() => {
    list.current?.querySelector('.item.focus')?.scrollIntoView({ block: 'nearest' });
  }, [focus]);

  // Opens a row and clears the box.
  const go = (r) => {
    setOpen(false);
    setQ('');
    input.current?.blur();
    if (r.run) onRun(r.run);
    else nav(r.to || r.link);
  };
  const row = (r, i) => (
    <div
      key={r.id ? `${r.type}${r.id}` : r.title}
      id={`search-${i}`}
      role="option"
      aria-selected={i === focus}
      className={`item ${i === focus ? 'focus' : ''}`}
      onMouseMove={() => setFocus(i)}
      onMouseDown={(e) => {
        e.preventDefault(); // keep the box focused, so the list isn't closed before the click
        go(r);
      }}
    >
      <RowIcon r={r} />
      <div className="grow">
        <div className="b6 ellipsis">{r.title}</div>
        {r.subtitle && <div className="small muted ellipsis">{r.subtitle}</div>}
      </div>
      <span className="search-kind">{r.type || (r.page ? 'Page' : '')}</span>
    </div>
  );
  const shown = open && (rows.length > 0 || text);
  return (
    <div className="search global" ref={ref}>
      <IconSearch size={19} />
      <input
        ref={input}
        value={q}
        placeholder="Search people, pages or tasks"
        aria-label="Search people, pages or tasks"
        role="combobox"
        aria-expanded={Boolean(shown)}
        aria-controls="search-list"
        aria-activedescendant={shown && rows[focus] ? `search-${focus}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          setQ(e.target.value);
          setFocus(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setFocus((f) => Math.max(0, Math.min(rows.length - 1, f + step)));
          }
          if (e.key === 'Enter' && shown && rows[focus]) go(rows[focus]);
          if (e.key === 'Escape') {
            setOpen(false);
            input.current?.blur();
          }
          if (e.key === 'Tab') setOpen(false);
        }}
      />
      {!q && <kbd aria-hidden="true">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>}
      {/* Suggestions before typing, then pages and tasks above people and records */}
      {shown && (
        <div className="dropdown search-list" id="search-list" role="listbox" ref={list}>
          {tasks.length > 0 && (
            <div className="search-head" role="presentation">
              {text ? 'Pages and tasks' : 'Suggestions'}
            </div>
          )}
          {tasks.map((r, i) => row(r, i))}
          {records.length > 0 && (
            <div className="search-head" role="presentation">
              People and records
            </div>
          )}
          {records.map((r, i) => row(r, tasks.length + i))}
          {!rows.length && (
            <div className="item muted">
              {waiting ? 'Searching…' : `Nothing found for “${text}”`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
