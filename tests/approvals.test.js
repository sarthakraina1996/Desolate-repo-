import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, client, as } from './helpers.js';

let ctx;
before(async () => {
  ctx = await boot();
});
after(async () => {
  await ctx.close();
});

const EMP = 'aarav.mehta@brainadz.com';
const MGR_OF_EMP = 'nandini.joshi@brainadz.com';
const OTHER_MGR = 'vikram.patel@brainadz.com';
const HR = 'priya.sharma@brainadz.com';
const CEO = 'rajiv.malhotra@brainadz.com';

const list = async (c) => (await c.get('/approvals')).body.items;
const has = (items, kind, id) => items.some((x) => x.kind === kind && x.id === id);
const employee = (email) => ctx.db.get('SELECT * FROM employees WHERE email = ?', email);

test('approvals need a sign-in, and employees have nothing to approve', async () => {
  assert.equal((await client(ctx.base).get('/approvals')).status, 401);
  assert.deepEqual((await (await as(ctx.base, EMP)).get('/approvals')).body, {
    items: [],
    total: 0,
  });
});

test('a leave request waits for the right manager and leaves the list once decided', async () => {
  const { db } = ctx;
  const emp = employee(EMP);
  const type = db.value("SELECT id FROM leave_types WHERE code = 'CL'");
  const add = (employeeId, from, to, status = 'Pending') =>
    db.insert('leave_requests', {
      employee_id: employeeId,
      leave_type_id: type,
      from_date: from,
      to_date: to,
      days: 1,
      reason: 'Family function',
      status,
    });
  const id = add(emp.id, '2031-03-04', '2031-03-05');
  // A teammate with the same manager is already away on one of those days
  const mate = db.get(
    'SELECT * FROM employees WHERE manager_id = ? AND id != ?',
    emp.manager_id,
    emp.id,
  );
  if (mate) add(mate.id, '2031-03-05', '2031-03-07', 'Approved');

  const mgr = await as(ctx.base, MGR_OF_EMP);
  const row = (await list(mgr)).find((x) => x.kind === 'leave' && x.id === id);
  assert.equal(row.name, `${emp.first_name} ${emp.last_name}`);
  assert.equal(row.reason, 'Family function');
  assert.equal(row.soon, false);
  if (mate) assert.deepEqual(row.away, [`${mate.first_name} ${mate.last_name}`]);
  assert.ok(!has(await list(await as(ctx.base, OTHER_MGR)), 'leave', id));
  assert.ok(has(await list(await as(ctx.base, HR)), 'leave', id));

  assert.equal(
    (await mgr.post(`/leave/requests/${id}/decision`, { action: 'approve' })).status,
    200,
  );
  assert.ok(!has(await list(mgr), 'leave', id));
});

test('your own requests are never in your list', async () => {
  const { db } = ctx;
  const hr = employee(HR);
  const claim = db.insert('payroll_adjustments', {
    employee_id: hr.id,
    month: '2031-03',
    kind: 'Reimbursement',
    amount: 500,
    status: 'Pending',
  });
  assert.ok(!has(await list(await as(ctx.base, HR)), 'claim', claim));
  assert.ok(has(await list(await as(ctx.base, CEO)), 'claim', claim));
});

test('short days show once explained, to the manager and the CEO but not HR', async () => {
  const id = ctx.db.insert('hour_shortfalls', {
    employee_id: employee(EMP).id,
    date: '2020-01-06',
    worked_minutes: 300,
    required_minutes: 480,
  });
  const mgr = await as(ctx.base, MGR_OF_EMP);
  assert.ok(!has(await list(mgr), 'hours', id), 'not before it is explained');
  const emp = await as(ctx.base, EMP);
  assert.equal(
    (await emp.post(`/attendance/short-hours/${id}/explain`, { reason: 'Site visit' })).status,
    200,
  );
  assert.ok(has(await list(mgr), 'hours', id));
  assert.ok(has(await list(await as(ctx.base, CEO)), 'hours', id));
  assert.ok(!has(await list(await as(ctx.base, HR)), 'hours', id));
  // The manager's notification opens the list
  const link = ctx.db.value(
    "SELECT link FROM notifications WHERE text LIKE '%explained short hours%' ORDER BY id DESC LIMIT 1",
  );
  assert.equal(link, '/approvals');
});

test('expense claims wait for HR, and the employee is told the reason when one is rejected', async () => {
  const emp = await as(ctx.base, EMP);
  const { id } = (
    await emp.post('/payroll/adjustments', {
      amount: 1250,
      note: 'Cab to client',
      month: '2031-04',
    })
  ).body;
  const hr = await as(ctx.base, HR);
  assert.ok(has(await list(hr), 'claim', id));
  assert.ok(!has(await list(await as(ctx.base, MGR_OF_EMP)), 'claim', id));
  assert.equal(
    (await hr.put(`/payroll/adjustments/${id}`, { status: 'Rejected', note: 'Bill missing' }))
      .status,
    200,
  );
  assert.ok(!has(await list(hr), 'claim', id));
  const told = (await emp.get('/notifications')).body.items.map((n) => n.text);
  assert.ok(told.some((t) => t.endsWith('was rejected: Bill missing')));
});

test('a resignation goes to the manager first, then HR', async () => {
  const id = ctx.db.insert('resignations', {
    employee_id: employee(EMP).id,
    submitted_on: '2031-01-01',
    reason_category: 'Relocation',
    notice_days: 30,
    last_working_day: '2031-01-31',
  });
  const mgr = await as(ctx.base, MGR_OF_EMP);
  const hr = await as(ctx.base, HR);
  assert.equal(
    (await list(mgr)).find((x) => x.kind === 'resignation' && x.id === id).step,
    'manager',
  );
  assert.ok(!has(await list(hr), 'resignation', id), 'HR waits for the manager');
  await mgr.post(`/resignations/${id}/manager-decision`, { action: 'approve' });
  assert.ok(!has(await list(mgr), 'resignation', id));
  const row = (await list(hr)).find((x) => x.kind === 'resignation' && x.id === id);
  assert.equal(row.step, 'hr');
  assert.equal(row.managerApproved, true);
});

test('a finished self review waits for the direct manager only', async () => {
  const { db } = ctx;
  const cycle = db.value("SELECT id FROM review_cycles WHERE status = 'Active' LIMIT 1");
  const emp = employee(EMP);
  db.run('DELETE FROM reviews WHERE cycle_id = ? AND employee_id = ?', cycle, emp.id);
  const id = db.insert('reviews', {
    cycle_id: cycle,
    employee_id: emp.id,
    self_rating: 4,
    status: 'Manager Review',
  });
  assert.ok(has(await list(await as(ctx.base, MGR_OF_EMP)), 'review', id));
  assert.ok(!has(await list(await as(ctx.base, HR)), 'review', id));
});

test('leave opens on a working day', async () => {
  const c = await as(ctx.base, EMP);
  const { today, nextWorkday, settings } = (await c.get('/meta')).body;
  assert.ok(nextWorkday >= today);
  assert.ok(!settings.weeklyOffs.includes(new Date(`${nextWorkday}T00:00:00Z`).getUTCDay()));
  assert.ok(!ctx.db.get("SELECT 1 FROM holidays WHERE type = 'Company' AND date = ?", nextWorkday));
});
