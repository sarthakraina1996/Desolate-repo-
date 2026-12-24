// A small panel under the button that opens it: a menu of things to do, or a control or two. It
// closes on Escape (back to its button), on a press outside, and when something in it is chosen.
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { Pic } from './pics.jsx';

export function Pop({ label, face, className = 'btn ghost icon-only', title = label, items, children, group = label, onOpen, ...more }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null), opener = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    ref.current.querySelector('.menu :is(input, button[aria-checked="true"], button)')?.focus({ preventScroll: true });
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); opener.current?.focus(); return; }
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key], list = [...ref.current.querySelectorAll('.menu .menu-item')], i = list.indexOf(document.activeElement);
      if (d && i >= 0) { e.preventDefault(); list[(i + d + list.length) % list.length].focus(); }
    };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [open]);
  const pick = !children && items?.some((x) => x && x[3]?.on !== undefined); // one of these is chosen
  const done = () => { setOpen(false); opener.current?.focus({ preventScroll: true }); };
  return (
    <div className="pane-menu more-menu" ref={ref}>
      <button ref={opener} className={className} aria-label={label} title={title} aria-expanded={open} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }} {...more}>{face || <Icon name="dots" />}</button>
      {open && <div className="menu" role={pick ? 'menu' : 'group'} aria-label={group}>
        {typeof children === 'function' ? children(done) : children}
        {items?.filter(Boolean).map(([icon, text, run, { pic, on, off } = {}]) => (
          <button key={text} className="menu-item with-icon" disabled={off} {...(on === undefined ? pick && { role: 'menuitem' } : { role: 'menuitemradio', 'aria-checked': on })} onClick={() => { done(); run(); }}>{pic ? <Pic name={icon} size={26} /> : <Icon name={icon} size={20} />}{text}</button>
        ))}
      </div>}
    </div>
  );
}

export const PlanMenu = ({ items }) => <Pop label="More" items={items} />;
