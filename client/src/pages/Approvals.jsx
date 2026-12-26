import { useEffect, useState } from 'react';
import { Check, CircleCheckBig, X } from 'lucide-react';
import { useApp } from '../context.jsx';
import { KINDS, keyOf, refreshApprovals, useApprovals } from '../lib/approvals.js';
import { ago, dowOf, plural } from '../lib/format.js';
import { Avatar, Badge, Button, Empty, Loading, Tabs } from '../components/ui.jsx';
import { DecideButtons, useDecide } from '../components/Approvals.jsx';
import { moduleFor } from '../components/icons.jsx';
import { VerticalFilterNote } from './Dashboard.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// "Starts today" and the like, for leave that is about to begin.
const startText = (from, today) => {
  const days = Math.round((Date.parse(from) - Date.parse(today)) / 86400000);
  if (days < 0) return 'Already started';
  if (days === 0) return 'Starts today';
  return days === 1 ? 'Starts tomorrow' : `Starts ${DAYS[dowOf(from)]}`;
};

// Everything waiting for the signed-in person: leave, short hours, resignations, claims, reviews.
export default function Approvals() {
  const { vertical } = useApp();
  const all = useApprovals();
  const [kind, setKind] = useState('all');
  const [picked, setPicked] = useState(() => new Set());
  const [decide, busy, dialog] = useDecide(() => setPicked(new Set()));
  useEffect(() => {
    refreshApprovals();
  }, []);
  if (!all) return <Loading />;
  const mine = all.filter((x) => !vertical || x.vertical_id === vertical);
  const count = (k) => mine.filter((x) => x.kind === k).length;
  // Only the kinds that have something waiting; deciding the last one of a kind shows them all
  const kinds = Object.keys(KINDS).filter(count);
  const tab = kinds.includes(kind) ? kind : 'all';
  const items = mine.filter((x) => tab === 'all' || x.kind === tab);
  // Resignations and reviews are decided one at a time, so they can't be ticked
  const bulk = items.filter((x) => KINDS[x.kind].bulk);
  const chosen = bulk.filter((x) => picked.has(keyOf(x)));
  const toggle = (x) =>
    setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(keyOf(x))) next.add(keyOf(x));
      return next;
    });
  const everyone = bulk.length > 0 && chosen.length === bulk.length;
  return (
    <div className="apv-page">
      <div className="page-head">
        <div>
          <h1>To approve</h1>
          <div className="sub">
            {mine.length
              ? `${plural(mine.length, 'request')} waiting for you.`
              : 'Requests from your team show up here.'}{' '}
            <VerticalFilterNote />
          </div>
        </div>
      </div>
      {mine.length === 0 ? (
        <div className="card">
          <Empty icon={CircleCheckBig} text="You're all caught up" />
        </div>
      ) : (
        <>
          {kinds.length > 1 && (
            <Tabs
              variant="pills"
              value={tab}
              onChange={setKind}
              tabs={[
                { value: 'all', label: `All (${mine.length})` },
                ...kinds.map((k) => ({
                  value: k,
                  label: `${KINDS[k].many || KINDS[k].label} (${count(k)})`,
                })),
              ]}
            />
          )}
          <section className="card flush">
            {/* Tick everything that can be decided together */}
            {bulk.length > 1 && (
              <label className="check apv-all">
                <input
                  type="checkbox"
                  checked={everyone}
                  ref={(el) => el && (el.indeterminate = chosen.length > 0 && !everyone)}
                  onChange={() => setPicked(new Set(everyone ? [] : bulk.map(keyOf)))}
                />
                Select all {bulk.length}
              </label>
            )}
            {items.map((x) => (
              <Request
                key={keyOf(x)}
                x={x}
                ticked={picked.has(keyOf(x))}
                onTick={bulk.length > 1 && KINDS[x.kind].bulk ? () => toggle(x) : null}
                spaced={bulk.length > 1}
              >
                <DecideButtons item={x} busy={busy} decide={decide} />
              </Request>
            ))}
          </section>
          {/* Stays in view at the bottom while anything is ticked */}
          {chosen.length > 0 && (
            <div className="apv-bar" role="region" aria-label="Selected requests">
              <b className="grow">{chosen.length} selected</b>
              <Button
                variant="primary"
                icon={Check}
                loading={busy}
                onClick={() => decide(chosen, 'approve')}
              >
                Approve {chosen.length}
              </Button>
              <Button
                variant="reject"
                icon={X}
                disabled={busy}
                onClick={() => decide(chosen, 'reject')}
              >
                Reject {chosen.length}
              </Button>
            </div>
          )}
        </>
      )}
      {dialog}
    </div>
  );
}

// One request: who, what they ask for, their reason, and what helps to decide.
function Request({ x, ticked, onTick, spaced, children }) {
  const { meta } = useApp();
  const m = moduleFor(KINDS[x.kind].path);
  return (
    <div className={`apv ${ticked ? 'on' : ''}`}>
      {onTick ? (
        <label className="check apv-tick">
          <input
            type="checkbox"
            checked={ticked}
            onChange={onTick}
            aria-label={`Select ${x.name}, ${KINDS[x.kind].label.toLowerCase()}`}
          />
        </label>
      ) : (
        spaced && <span className="apv-tick" />
      )}
      <Avatar name={x.name} id={x.employee_id} hasPhoto={x.has_photo} size={40} />
      <div className="apv-body">
        <div className="row wrap" style={{ gap: '4px 8px' }}>
          <b>{x.name}</b>
          <span className="badge" style={{ background: m.soft, color: m.ink }}>
            {KINDS[x.kind].label}
          </span>
          {x.soon && <Badge tone="amber">{startText(x.from_date, meta.today)}</Badge>}
        </div>
        <div className="apv-what">{KINDS[x.kind].summary(x)}</div>
        {x.reason && <div className="apv-why">“{x.reason}”</div>}
        <div className="small muted">
          {x.away?.length > 0 && <>Also away then: {x.away.join(', ')} · </>}
          {x.managerApproved && <>Approved by the manager · </>}
          Sent {ago(x.since)}
        </div>
      </div>
      <div className="apv-act">{children}</div>
    </div>
  );
}
