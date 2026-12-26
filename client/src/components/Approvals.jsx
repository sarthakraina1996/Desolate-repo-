// Deciding requests: the approve/reject flow and the dashboard's "To approve" card, shared with
// the full page (pages/Approvals.jsx).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, CircleCheckBig, X } from 'lucide-react';
import { useApp } from '../context.jsx';
import { KINDS, dropApprovals, refreshApprovals, useApprovals } from '../lib/approvals.js';
import { plural } from '../lib/format.js';
import { Button, Card, Empty, Field, Input, Loading, Modal, Person, Textarea } from './ui.jsx';

const first = (x) => x.name.split(' ')[0];

// Returns [decide(items, action), busy, dialog]. Approving is one tap; rejecting asks for a
// reason and resignations are confirmed first, because they change someone's employment.
export function useDecide(onDone) {
  const { toast } = useApp();
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  // Sends every decision, then reports the ones that worked and why any did not.
  const send = async (items, body) => {
    setBusy(true);
    const out = await Promise.allSettled(items.map((x) => KINDS[x.kind].send(x, body)));
    const done = items.filter((_, i) => out[i].status === 'fulfilled');
    const failed = items.filter((_, i) => out[i].status === 'rejected');
    const verb = body.action === 'approve' ? 'Approved' : 'Rejected';
    if (done.length) {
      dropApprovals(done);
      toast(
        done.length === 1
          ? `${verb}: ${done[0].name}, ${KINDS[done[0].kind].label.toLowerCase()}`
          : `${verb} ${done.length} requests`,
        'success',
      );
    }
    if (failed.length) {
      const why = out.find((r) => r.status === 'rejected').reason.message;
      toast(
        failed.length === 1
          ? `${failed[0].name}: ${why}`
          : `${plural(failed.length, 'request')} not saved. ${why}`,
        'error',
      );
    }
    await refreshApprovals();
    setBusy(false);
    setAsk(null);
    onDone?.();
  };
  const decide = (items, action) => {
    if (action === 'reject' || items.some((x) => x.kind === 'resignation'))
      setAsk({ items, action });
    else send(items, { action });
  };
  const dialog = ask && (
    <DecideDialog {...ask} busy={busy} onSend={send} onClose={() => setAsk(null)} />
  );
  return [decide, busy, dialog];
}

// Asks for the reason (rejecting) or confirms the last working day (accepting a resignation).
function DecideDialog({ items, action, busy, onSend, onClose }) {
  const one = items.length === 1 ? items[0] : null;
  const approve = action === 'approve';
  const accepting = approve && one?.step === 'hr';
  const [note, setNote] = useState('');
  const [lastDay, setLastDay] = useState(one?.last_working_day || '');
  // A rejected short day costs half a day's pay, so it always needs a reason
  const hours = items.some((x) => x.kind === 'hours');
  const needsNote = !approve && hours;
  const what = one
    ? `${first(one)}’s ${KINDS[one.kind].label.toLowerCase()}`
    : plural(items.length, 'request');
  return (
    <Modal
      title={`${approve ? 'Approve' : 'Reject'} ${what}?`}
      size="narrow"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant={approve ? 'primary' : 'solid-red'}
            loading={busy}
            disabled={(needsNote && !note.trim()) || (accepting && !lastDay)}
            onClick={() =>
              onSend(items, {
                action,
                note: note.trim() || undefined,
                ...(accepting ? { last_working_day: lastDay } : {}),
              })
            }
          >
            {approve ? 'Approve' : 'Reject'}
          </Button>
        </>
      }
    >
      <div className="col" style={{ gap: 14 }}>
        {one ? (
          <div>
            <b>{one.name}</b>
            <div className="muted">{KINDS[one.kind].summary(one)}</div>
          </div>
        ) : (
          <div className="muted">{items.map((x) => x.name).join(', ')}</div>
        )}
        {/* What happens next */}
        {approve && one?.kind === 'resignation' && (
          <div className="alert info">
            {accepting
              ? `${first(one)} will be told, and goes on notice until this day.`
              : `${first(one)} will be told, and HR does the final review.`}
          </div>
        )}
        {!approve && hours && (
          <div className="alert warn">
            Rejected short days are marked as a half day, which is half a day of loss of pay.
          </div>
        )}
        {accepting && (
          <Field label="Last working day">
            <Input type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
          </Field>
        )}
        {!accepting && (
          <Field label={needsNote ? 'Reason' : approve ? 'Note (optional)' : 'Reason (optional)'}>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              placeholder={one ? `${first(one)} will see this` : 'Each person will see this'}
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}

// Approve and Reject for one item, or a link for the kinds that are opened instead.
export function DecideButtons({ item, busy, decide }) {
  const kind = KINDS[item.kind];
  if (kind.open)
    return (
      <Link className="btn sm soft" to={kind.open(item)}>
        Write review
      </Link>
    );
  return (
    <>
      <Button
        size="sm"
        variant="success"
        icon={Check}
        title="Approve"
        disabled={busy}
        aria-label={`Approve ${item.name}, ${kind.label.toLowerCase()}`}
        onClick={() => decide([item], 'approve')}
      >
        <span className="t">Approve</span>
      </Button>
      <Button
        size="sm"
        variant="reject"
        icon={X}
        title="Reject"
        disabled={busy}
        aria-label={`Reject ${item.name}, ${kind.label.toLowerCase()}`}
        onClick={() => decide([item], 'reject')}
      >
        <span className="t">Reject</span>
      </Button>
    </>
  );
}

// Dashboard card with the first few requests; `onDone` lets the dashboard refresh its numbers.
export function ToApproveCard({ className, vertical, limit = 5, onDone }) {
  const all = useApprovals();
  const [decide, busy, dialog] = useDecide(onDone);
  const items = all?.filter((x) => !vertical || x.vertical_id === vertical);
  return (
    <Card
      className={className}
      title="To approve"
      sub={items?.length ? `(${items.length})` : null}
      action={
        <Link className="link" to="/approvals">
          View all <ArrowRight size={14} />
        </Link>
      }
    >
      {!items ? (
        <Loading />
      ) : items.length ? (
        items.slice(0, limit).map((x) => (
          <div key={`${x.kind}${x.id}`} className="list-item apv-mini">
            <div className="grow" style={{ minWidth: 0 }}>
              <Person
                name={x.name}
                id={x.employee_id}
                hasPhoto={x.has_photo}
                sub={KINDS[x.kind].summary(x)}
              />
            </div>
            <div className="row" style={{ gap: 6 }}>
              <DecideButtons item={x} busy={busy} decide={decide} />
            </div>
          </div>
        ))
      ) : (
        <Empty icon={CircleCheckBig} text="Nothing is waiting for you" />
      )}
      {dialog}
    </Card>
  );
}
