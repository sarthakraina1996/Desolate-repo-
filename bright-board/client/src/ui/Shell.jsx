// The frame of every page that is not a board: where you can go on the left, the page beside it.
import { post, put } from '../lib/api.js';
import { useState } from 'react';
import { ALONE } from '../edition.js';
import { can, ROLE_LABELS } from '@shared/roles.js';
import { BRGlyph, Icon } from './icons.jsx';
import { Pop } from './Pop.jsx';
import { Pic } from './pics.jsx';
import { Wordmark, useRouter, useToast } from './common.jsx';
import { getsWork } from '../lib/assignments.js';

export const initials = (name) => (name || '').split(/\s+/).filter(Boolean).map((w) => [...w][0]).slice(0, 2).join('').toUpperCase();
const ADMIN = ['members.manage', 'policy.manage', 'audit.view'];

export default function AppShell({ me, refresh, offline, onSignOut, at, extra, narrow, crumbs, top, className = '', children }) {
  const { go } = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const u = me.user;
  const workspace = u.profile?.workspace || u.workspaces[0];
  const name = u.profile?.preferredName || u.displayName;
  const both = u.workspaces.length > 1 && refresh;
  const switchSpace = async () => {
    setBusy(true);
    try { await put('/api/me/profile', { workspace: workspace === 'corporate' ? 'education' : 'corporate' }); await refresh(); } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const item = (id, icon, label, to, off) => (
    <button key={id} className="side-item" aria-current={at === id ? 'page' : undefined} disabled={off} onClick={() => go(to)}><Pic name={icon} size={26} /><span>{label}</span></button>
  );
  const space = workspace === 'corporate' ? 'Corporate' : 'Education';
  return (
    <div className="shell app">
      <header className="app-top">
        <button className="side-mark" aria-label="Bright Board home" onClick={() => go('/')}><BRGlyph size={34} color="var(--blue)" /><Wordmark /></button>
        {crumbs && <nav className="crumbs" aria-label="Where you are">{crumbs.map(([label, to], i) => <span key={label}>{i > 0 && <Icon name="next" size={14} />}{to ? <button onClick={() => go(to)}>{label}</button> : <b aria-current="page">{label}</b>}</span>)}</nav>}
        <div className="top-side">
          {top || (both ? <button className="btn side-space" disabled={busy || offline} title="Switch between lessons and meetings" onClick={switchSpace}><Icon name={workspace === 'corporate' ? 'corporate' : 'education'} size={20} />{space}<Icon name="sort" size={16} /></button>
            : u.tenant?.name && <span className="side-space"><Icon name={workspace === 'corporate' ? 'corporate' : 'education'} size={20} />{u.tenant.name}</span>)}
        </div>
      </header>
      <nav className="side" aria-label="Bright Board">
        <div className="side-list">
          {item('home', 'home', 'Home', '/')}
          {item('boards', 'boards', 'My boards', '/boards')}
          {can(u, 'session.run') && item('lessons', 'lesson', workspace === 'corporate' ? 'Agendas' : 'Lessons', '/lessons')}
          {getsWork(u) && item('work', 'homework', 'My work', '/work')}
          {can(u, 'board.create') && item('templates', 'template', 'Templates', '/templates')}
          {!ALONE && item('live', 'sessions', 'Live', '/live', offline)}
          {!ALONE && ADMIN.some((p) => can(u, p)) && item('admin', 'shield', 'Admin', '/admin', offline)}
        </div>
        <div className="side-foot">
          {extra}
          {item('display', 'settings', 'Settings', '/settings/display')}
          <Pop label={`Your account, ${name}`} title={name} className="side-me" face={me.logo ? <img className="org-logo" src={me.logo} alt="" /> : <span className="avatar" aria-hidden="true">{initials(name)}</span>} items={[
            !ALONE && ['lock', 'Your data', () => go('/settings/data'), { off: offline }],
            !ALONE && onSignOut && ['signout', 'Sign out', async () => { await post('/api/auth/logout').catch(() => {}); onSignOut(); }],
          ]}><p className="side-who"><b>{name}</b>{u.tenant?.name && <span>{ROLE_LABELS[u.role] || u.role} · {u.tenant.name}</span>}</p></Pop>
        </div>
      </nav>
      <main className={`content page${narrow ? ' narrow' : ''} ${className}`}>{children}</main>
    </div>
  );
}
