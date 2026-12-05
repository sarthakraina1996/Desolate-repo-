// Desktop layout shared by the Control Hub and the client studio: sidebar, top bar, content.
import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { FlaskConical, LogOut, Menu, Smartphone } from 'lucide-react';
import { Avatar, Button, HexArt, Product, useAuth } from './ui.jsx';

export default function Shell({ sub, context, nav, top, children }) {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [loc.pathname]);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 4);
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <HexArt size={260} style={{ left: -70, bottom: 40 }} />
        <div className="brandbox">
          <Product sub={sub} />
        </div>
        {context && <div className="ctx">{context}</div>}
        <nav className="nav">
          {nav.map((item, i) =>
            item.section ? (
              <div className="section" key={i}>
                {item.section}
              </div>
            ) : (
              <NavLink key={item.to} to={item.to} end={item.end}>
                <item.icon size={18} />
                {item.label}
                {item.count ? <span className="count">{item.count}</span> : null}
              </NavLink>
            ),
          )}
        </nav>
        <div className="me">
          <Avatar name={me.user.name} />
          <div className="grow">
            <div className="ellipsis" style={{ fontWeight: 620 }}>
              {me.user.name}
            </div>
            <div className="tiny muted ellipsis">{me.user.roleLabel}</div>
          </div>
          <Button
            kind="ghost"
            size="sm"
            icon={LogOut}
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
          />
        </div>
      </aside>
      {open && <div className="overlay" style={{ zIndex: 50 }} onClick={() => setOpen(false)} />}
      <div className="main">
        <header className={`topbar ${scrolled ? 'scrolled' : ''}`}>
          <Button
            kind="ghost"
            size="sm"
            icon={Menu}
            className="mobile-nav-btn"
            onClick={() => setOpen(true)}
            aria-label="Menu"
          />
          {top}
          <div className="spacer" />
          {me.sandbox && (
            <span
              className="sandbox-flag"
              title="Payments and messages go to a sandbox; nothing real is charged or sent"
            >
              <FlaskConical size={14} /> Sandbox
            </span>
          )}
          {!me.user.staff && (
            <a className="btn sm ghost" href="/m" title="Open the mobile controller">
              <Smartphone size={15} /> Phone app
            </a>
          )}
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
