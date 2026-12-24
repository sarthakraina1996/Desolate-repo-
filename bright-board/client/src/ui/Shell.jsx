// The frame of every page that is not a board: where you can go on the left, the page beside it.
import { post, put } from '../lib/api.js';
import { useState } from 'react';
import { ALONE } from '../edition.js';
import { can, ROLE_LABELS } from '@shared/roles.js';
import { Icon } from './icons.jsx';
import { Wordmark, useRouter, useToast } from './common.jsx';
import { getsWork } from '../lib/assignments.js';
import { forgetStartInk } from '../pages/StartBoard.jsx';

export const initials = (name) => (name || '').split(/\s+/).filter(Boolean).map((w) => [...w][0]).slice(0, 2).join('').toUpperCase();
const ADMIN = ['members.manage', 'policy.manage', 'audit.view'];

export default function AppShell({ me, refresh, offline, onSignOut, at, extra, narrow, className = '', children }) {
  const { go } = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const u = me.user;
  const workspace = u.profile?.workspace || u.workspaces[0];
  const name = u.profile?.preferredName || u.displayName;
  const both = u.workspaces.length > 1;
  const switchSpace = async () => {
    setBusy(true);
    try { await put('/api/me/profile', { workspace: workspace === 'corporate' ? 'education' : 'corporate' }); await refresh(); } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const item = (id, icon, label, to, off) => (
    <button key={id} className="side-item" aria-current={at === id ? 'page' : undefined} disabled={off} onClick={() => go(to)}><Icon name={icon} /><span>{label}</span></button>
  );
  const space = <><Icon name={workspace === 'corporate' ? 'corporate' : 'education'} /><span>{workspace === 'corporate' ? 'Corporate' : 'Education'}</span></>;
  return (
    <div className="shell app">
      <nav className="side" aria-label="Bright Board">
        <button className="side-mark" aria-label="Bright Board home" onClick={() => go('/')}><Wordmark /></button>
        {both && refresh ? <button className="side-space" disabled={busy || offline} title="Switch between lessons and meetings" onClick={switchSpace}>{space}<Icon name="sort" size={16} /></button> : <span className="side-space">{space}</span>}
        <div className="side-list">
          {item('home', 'home', 'Home', '/')}
          {item('boards', 'boards', 'My boards', '/boards')}
          {can(u, 'session.run') && item('lessons', 'plan', workspace === 'corporate' ? 'Agendas' : 'Lessons', '/lessons')}
          {getsWork(u) && item('work', 'homework', 'My work', '/work')}
          {can(u, 'board.create') && item('templates', 'template', 'Templates', '/templates')}
          {!ALONE && item('live', 'sessions', 'Live', '/live', offline)}
          {!ALONE && ADMIN.some((p) => can(u, p)) && item('admin', 'shield', 'Admin', '/admin', offline)}
        </div>
        <div className="side-foot">
          {extra}
          {item('display', 'settings', 'Display settings', '/settings/display')}
          {!ALONE && item('data', 'lock', 'Your data', '/settings/data', offline)}
          <div className="side-user">
            {me.logo ? <img className="org-logo" src={me.logo} alt="" /> : <span className="avatar" aria-hidden="true">{initials(name)}</span>}
            <span className="side-who"><b>{name}</b>{u.tenant?.name && <span>{ROLE_LABELS[u.role] || u.role} · {u.tenant.name}</span>}</span>
            {!ALONE && onSignOut && <button className="btn ghost icon-only" aria-label="Sign out" title="Sign out" onClick={async () => { forgetStartInk(u.id); await post('/api/auth/logout').catch(() => {}); onSignOut(); }}><Icon name="signout" size={20} /></button>}
          </div>
        </div>
      </nav>
      <main className={`content page${narrow ? ' narrow' : ''} ${className}`}>{children}</main>
    </div>
  );
}
