import { today, isHR, scopeIds, scopeSql, fullName } from '../core.js';
import { canDecideShortfall } from '../services/workday.js';
import * as D from '../lib/dates.js';

// The employee columns every kind of approval shows.
const PERSON = `e.id AS employee_id, e.first_name, e.last_name, e.designation, e.manager_id,
  e.photo IS NOT NULL AS has_photo, d.name AS department, e.vertical_id, v.short AS vertical, v.color AS vertical_color`;
const JOINS = `LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN verticals v ON v.id = e.vertical_id`;

// Everything waiting for one person's decision, in one list. Deciding still goes through each
// module's own route, so its rules, notifications and audit entries stay in one place.
export default function approvalRoutes(r, { db }) {
  r.get('/approvals', (req, res) => {
    const { user } = req;
    const hr = isHR(user);
    const me = user.employeeId || 0;
    const T = today(db);
    const scope = scopeSql(scopeIds(db, user));
    // Rows of one kind from people this user may see, never their own.
    const waiting = (select, where, ...params) =>
      db.all(
        `${select} ${JOINS} WHERE ${where} AND ${scope.sql} AND e.id != ?`,
        ...params,
        ...scope.params,
        me,
      );

    // Teammates (same manager) already approved to be away on any of the days
    const away = (l) =>
      l.manager_id
        ? db
            .all(
              `SELECT DISTINCT e.first_name, e.last_name FROM leave_requests r
               JOIN employees e ON e.id = r.employee_id JOIN leave_types t ON t.id = r.leave_type_id
               WHERE r.status = 'Approved' AND t.kind != 'wfh' AND e.manager_id = ? AND e.id != ?
                 AND r.from_date <= ? AND r.to_date >= ? ORDER BY e.first_name`,
              l.manager_id,
              l.employee_id,
              l.to_date,
              l.from_date,
            )
            .map(fullName)
        : [];
    // Employees' own scope is only themselves, so this is empty for them
    const leave = waiting(
      `SELECT r.id, r.from_date, r.to_date, r.days, r.half_day, r.reason, r.created_at AS since,
              t.name AS type, t.color, ${PERSON}
       FROM leave_requests r JOIN employees e ON e.id = r.employee_id JOIN leave_types t ON t.id = r.leave_type_id`,
      "r.status = 'Pending'",
    ).map((l) => ({ ...l, kind: 'leave', away: away(l), soon: l.from_date <= D.addDays(T, 2) }));

    // Short days that have been explained; HR can see these but only the manager or CEO decides
    const hours = db
      .all(
        `SELECT s.id, s.date, s.worked_minutes, s.required_minutes, s.reason,
                COALESCE(s.explained_at, s.created_at) AS since, ${PERSON}
         FROM hour_shortfalls s JOIN employees e ON e.id = s.employee_id ${JOINS}
         WHERE s.status = 'Pending approval'`,
      )
      .filter((s) => canDecideShortfall(db, user, s.employee_id))
      .map((s) => ({ ...s, kind: 'hours' }));

    // Resignations go to the manager first, then HR. HR also gets the first step when the
    // employee reports to them, or to nobody who can sign in.
    const resignations =
      hr || user.role === 'manager'
        ? waiting(
            `SELECT r.id, r.status, r.reason_category, r.reason, r.last_working_day, r.notice_days,
                    r.created_at AS since, m.id AS manager_login, ${PERSON}
             FROM resignations r JOIN employees e ON e.id = r.employee_id
             LEFT JOIN users m ON m.employee_id = e.manager_id AND m.active = 1`,
            "r.status IN ('Pending', 'Approved')",
          )
            .filter((x) =>
              hr
                ? x.status === 'Approved' || x.manager_id === me || !x.manager_login
                : x.status === 'Pending',
            )
            .map(({ status, manager_login: _, ...x }) => ({
              ...x,
              kind: 'resignation',
              step: hr ? 'hr' : 'manager',
              managerApproved: status === 'Approved',
            }))
        : [];

    // Expense claims and other pay changes waiting for HR
    const claims = hr
      ? waiting(
          `SELECT a.id, a.kind AS type, a.amount, a.month, a.note AS reason, a.created_at AS since, ${PERSON}
           FROM payroll_adjustments a JOIN employees e ON e.id = a.employee_id`,
          "a.status = 'Pending'",
        ).map((a) => ({ ...a, kind: 'claim' }))
      : [];

    // Self reviews handed to this user as the direct manager; these need a rating, not a yes or no
    const reviews = waiting(
      `SELECT rv.id, c.name AS cycle, rv.self_rating, rv.updated_at AS since, ${PERSON}
       FROM reviews rv JOIN employees e ON e.id = rv.employee_id JOIN review_cycles c ON c.id = rv.cycle_id`,
      "rv.status = 'Manager Review' AND c.status = 'Active' AND e.manager_id = ?",
      me,
    ).map((x) => ({ ...x, kind: 'review' }));

    // Saved times come as '2026-12-26 09:00:00' or ISO; make them comparable
    const at = (x) => x.since.slice(0, 19).replace(' ', 'T');
    // Leave about to start comes first, then whatever has waited longest
    const items = [...leave, ...hours, ...resignations, ...claims, ...reviews]
      .map(({ first_name, last_name, manager_id: _, ...x }) => ({
        ...x,
        name: fullName({ first_name, last_name }),
      }))
      .sort((a, b) => Boolean(b.soon) - Boolean(a.soon) || at(a).localeCompare(at(b)));
    res.json({ items, total: items.length });
  });
}
