// Modals shared by several pages: apply leave, raise a helpdesk request,
// submit a reimbursement claim, show a one-time password.
import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApp } from '../context.jsx';
import { useAction, useDebounced } from '../lib/hooks.js';
import { Button, EmployeeSelect, Field, Input, Modal, Select, Textarea } from './ui.jsx';

// Leave application; with `onBehalf`, HR picks the employee and can record it as approved.
export function ApplyLeaveModal({ onClose, onDone, employeeId: fixedEmployee, onBehalf }) {
  const { meta, user, toast } = useApp();
  // Start on a day that can be taken: today, or the next working day on a weekly off or holiday
  const T = meta.nextWorkday;
  const [f, setFields] = useState({
    employee_id: fixedEmployee || '',
    leave_type_id: '',
    from_date: T,
    to_date: T,
    half_day: false,
    reason: '',
    approve: true,
  });
  // Nothing is shown as an error until the form has been changed
  const [touched, setTouched] = useState(false);
  const setF = (next) => {
    setTouched(true);
    setFields(next);
  };
  // Whose balances to show: the picked employee, the given one, or the signed-in user.
  const target = onBehalf ? f.employee_id : fixedEmployee || user.employeeId;
  const [balances, setBalances] = useState([]);
  const [preview, setPreview] = useState(null);
  const [run, busy] = useAction(toast);
  // Load their leave balances and default to the first leave type.
  useEffect(() => {
    if (!target) return;
    api
      .get(`/leave/balances?employee=${target}`)
      .then((r) => {
        setBalances(r.items);
        setFields((s) => ({ ...s, leave_type_id: s.leave_type_id || r.items[0]?.typeId || '' }));
      })
      .catch(() => setBalances([]));
  }, [target]);
  // Request body; a half day always ends on the day it starts.
  const body = {
    ...f,
    employee_id: onBehalf ? f.employee_id : fixedEmployee || undefined,
    to_date: f.half_day ? f.from_date : f.to_date,
  };
  // As the form settles, ask the server how many working days it uses (or why it can't be taken).
  const key = useDebounced(JSON.stringify(body), 250);
  useEffect(() => {
    const b = JSON.parse(key);
    if (!b.leave_type_id || !b.from_date || (onBehalf && !b.employee_id)) return setPreview(null);
    api
      .post('/leave/preview', b)
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [key]);
  const bal = balances.find((b) => b.typeId === Number(f.leave_type_id));
  // Sends the request, then closes and lets the page reload.
  const submit = async () => {
    const out = await run(
      () => api.post('/leave/requests', body),
      (r) =>
        onBehalf && f.approve
          ? `Recorded ${r.days} day(s) of leave`
          : `Leave request sent for ${r.days} day(s)`,
    );
    if (out) {
      onDone?.();
      onClose();
    }
  };
  return (
    <Modal
      title={onBehalf ? 'Apply leave on behalf' : 'Apply for leave'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!preview?.ok} onClick={submit}>
            {onBehalf && f.approve ? 'Record leave' : 'Submit request'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {/* Employee picker (on behalf only); changing it resets the leave type */}
        {onBehalf && (
          <Field label="Employee" className="full">
            <EmployeeSelect
              value={f.employee_id}
              onChange={(e) =>
                setF({ ...f, employee_id: Number(e.target.value) || '', leave_type_id: '' })
              }
            />
          </Field>
        )}
        {/* Leave type with the days left, plus notes for WFH and unpaid types */}
        <Field label="Leave type" className="full">
          <Select
            value={f.leave_type_id}
            onChange={(e) => setF({ ...f, leave_type_id: Number(e.target.value) })}
            placeholder={balances.length ? undefined : 'Select'}
            options={balances.map((b) => ({
              value: b.typeId,
              label: `${b.name}${b.available != null ? ` · ${b.available} day(s) available` : ''}`,
            }))}
          />
          {bal?.kind === 'wfh' && (
            <span className="hint">Work from home days count as present in attendance.</span>
          )}
          {bal && !bal.paid && (
            <span className="hint">Loss of pay days are deducted in payroll.</span>
          )}
        </Field>
        {/* Dates; To moves along when From passes it, and is locked for a half day */}
        <Field label="From">
          <Input
            type="date"
            value={f.from_date}
            onChange={(e) =>
              setF({
                ...f,
                from_date: e.target.value,
                to_date: e.target.value > f.to_date ? e.target.value : f.to_date,
              })
            }
          />
        </Field>
        <Field label="To">
          <Input
            type="date"
            value={f.half_day ? f.from_date : f.to_date}
            min={f.from_date}
            disabled={f.half_day}
            onChange={(e) => setF({ ...f, to_date: e.target.value })}
          />
        </Field>
        <label className="check full">
          <input
            type="checkbox"
            checked={f.half_day}
            onChange={(e) => setF({ ...f, half_day: e.target.checked })}
          />
          Half day
        </label>
        <Field label="Reason" className="full">
          <Textarea
            value={f.reason}
            onChange={(e) => setF({ ...f, reason: e.target.value })}
            maxLength={500}
            placeholder="Optional"
          />
        </Field>
        {/* Record as already approved (on behalf only) */}
        {onBehalf && (
          <label className="check full">
            <input
              type="checkbox"
              checked={f.approve}
              onChange={(e) => setF({ ...f, approve: e.target.checked })}
            />
            Mark as approved (HR recording leave already agreed)
          </label>
        )}
        {/* Preview: days used and balance left, or why the request isn't allowed */}
        <div className="full">
          {preview &&
            (preview.ok ? (
              <div className="alert info">
                <span>
                  Uses <b>{preview.days}</b> working {preview.days === 1 ? 'day' : 'days'}
                  {bal?.available != null ? `; ${bal.available - preview.days} will remain.` : '.'}
                </span>
              </div>
            ) : (
              <div className={`alert ${touched ? 'error' : 'info'}`}>{preview.error}</div>
            ))}
        </div>
      </div>
    </Modal>
  );
}

// Helpdesk request form (HR, IT, payroll, admin) that goes to HR.
export function RaiseRequestModal({ onClose, onDone }) {
  const { toast } = useApp();
  const [f, setF] = useState({ category: 'HR', subject: '', description: '' });
  const [run, busy] = useAction(toast);
  return (
    <Modal
      title="Raise a request"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              if (await run(() => api.post('/requests', f), 'Request sent to HR')) {
                onDone?.();
                onClose();
              }
            }}
          >
            Send request
          </Button>
        </>
      }
    >
      <div className="col" style={{ gap: 14 }}>
        <Field label="Category">
          <Select
            value={f.category}
            onChange={(e) => setF({ ...f, category: e.target.value })}
            options={['HR', 'IT', 'Payroll', 'Admin', 'Other']}
          />
        </Field>
        <Field label="Subject">
          <Input
            value={f.subject}
            onChange={(e) => setF({ ...f, subject: e.target.value })}
            maxLength={150}
            placeholder="e.g. Address proof letter"
          />
        </Field>
        <Field label="Details">
          <Textarea
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
      </div>
    </Modal>
  );
}

// An employee's reimbursement claim; with `hr`, any payroll adjustment for any employee.
export function ClaimModal({ onClose, onDone, hr }) {
  const { toast, meta } = useApp();
  const [f, setF] = useState({
    employee_id: '',
    kind: 'Reimbursement',
    amount: '',
    note: '',
    month: meta.today.slice(0, 7),
    approve: true,
  });
  const [run, busy] = useAction(toast);
  return (
    <Modal
      title={hr ? 'Add payroll adjustment' : 'Submit a reimbursement claim'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              if (
                await run(
                  () =>
                    api.post('/payroll/adjustments', {
                      ...f,
                      employee_id: hr ? f.employee_id : undefined,
                    }),
                  hr ? 'Adjustment added' : 'Claim submitted',
                )
              ) {
                onDone?.();
                onClose();
              }
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {/* Employee and adjustment type (HR only; employees always claim a reimbursement) */}
        {hr && (
          <Field label="Employee" className="full">
            <EmployeeSelect
              value={f.employee_id}
              onChange={(e) => setF({ ...f, employee_id: Number(e.target.value) || '' })}
            />
          </Field>
        )}
        {hr && (
          <Field label="Type">
            <Select
              value={f.kind}
              onChange={(e) => setF({ ...f, kind: e.target.value })}
              options={['Reimbursement', 'Bonus', 'Arrears', 'Deduction']}
            />
          </Field>
        )}
        <Field label="Amount (₹)">
          <Input
            type="number"
            min="1"
            value={f.amount}
            onChange={(e) => setF({ ...f, amount: e.target.value })}
          />
        </Field>
        <Field label="Payroll month">
          <Input
            type="month"
            value={f.month}
            onChange={(e) => setF({ ...f, month: e.target.value })}
          />
        </Field>
        <Field label="Note" className="full">
          <Input
            value={f.note}
            onChange={(e) => setF({ ...f, note: e.target.value })}
            placeholder={
              hr ? 'e.g. Performance bonus' : 'e.g. Client travel, bill attached by email'
            }
            maxLength={200}
          />
        </Field>
        {/* Pre-approve so payroll picks it up (HR only) */}
        {hr && (
          <label className="check full">
            <input
              type="checkbox"
              checked={f.approve}
              onChange={(e) => setF({ ...f, approve: e.target.checked })}
            />
            Approved (include in this month's payroll)
          </label>
        )}
      </div>
    </Modal>
  );
}

// Shows a new login's temporary password once, with a button to copy the details.
export function TempPasswordModal({ email, password, onClose, note }) {
  const { toast } = useApp();
  return (
    <Modal
      title="Login details"
      size="narrow"
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="col" style={{ gap: 12 }}>
        <div className="alert warn">
          This temporary password is shown only once. Share it privately; the employee must change
          it at first sign-in.
        </div>
        <div className="kv">
          <dt>Email</dt>
          <dd>{email}</dd>
          <dt>Temporary password</dt>
          <dd>
            <code style={{ fontSize: 15 }}>{password}</code>
          </dd>
        </div>
        <Button
          size="sm"
          icon={Copy}
          onClick={() => {
            navigator.clipboard?.writeText(`Email: ${email}\nTemporary password: ${password}`);
            toast('Copied', 'success');
          }}
        >
          Copy
        </Button>
        {note && <div className="small muted">{note}</div>}
      </div>
    </Modal>
  );
}
