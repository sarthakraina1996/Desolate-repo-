// Shared list of what is waiting for the signed-in person's decision. The menu counts, the
// dashboard card and the "To approve" page all read this one store, so they always agree.
import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api.js';
import { clockText } from './workday.js';
import { fmtDay, fmtMonth, fmtDate, inr } from './format.js';

// How each kind reads and where its decision goes. `path` is the section it belongs to; kinds
// without `send` are opened instead (a review needs a rating).
export const KINDS = {
  leave: {
    label: 'Leave',
    path: '/leave',
    bulk: true,
    summary: (x) =>
      `${x.type} · ${fmtDay(x.from_date)}${x.to_date !== x.from_date ? ` – ${fmtDay(x.to_date)}` : ''} · ${
        x.half_day ? 'half day' : `${x.days} day${x.days === 1 ? '' : 's'}`
      }`,
    send: (x, body) => api.post(`/leave/requests/${x.id}/decision`, body),
  },
  hours: {
    label: 'Short hours',
    path: '/attendance',
    bulk: true,
    summary: (x) =>
      `Worked ${clockText(x.worked_minutes, false)} of ${clockText(x.required_minutes, false)} on ${fmtDay(x.date)}`,
    send: (x, body) => api.post(`/attendance/short-hours/${x.id}/decide`, body),
  },
  resignation: {
    label: 'Resignation',
    many: 'Resignations',
    path: '/resignation',
    summary: (x) => `Last working day ${fmtDate(x.last_working_day)} · ${x.reason_category}`,
    send: (x, body) =>
      api.post(`/resignations/${x.id}/${x.step === 'hr' ? 'hr-review' : 'manager-decision'}`, body),
  },
  claim: {
    label: 'Claim',
    many: 'Claims',
    path: '/payroll',
    bulk: true,
    summary: (x) => `${x.type} of ${inr(x.amount)} · ${fmtMonth(x.month)} payroll`,
    send: (x, { action, note }) =>
      api.put(`/payroll/adjustments/${x.id}`, {
        status: action === 'approve' ? 'Approved' : 'Rejected',
        note,
      }),
  },
  review: {
    label: 'Review',
    many: 'Reviews',
    path: '/performance',
    summary: (x) => `${x.cycle}${x.self_rating ? ` · rated themselves ${x.self_rating} of 5` : ''}`,
    open: (x) => `/performance?review=${x.id}`,
  },
};
export const keyOf = (x) => `${x.kind}-${x.id}`;

// The loaded items (null until the first load) and everyone listening to them.
let items = null;
let timer = null;
const subscribers = new Set();
const set = (next) => {
  items = next;
  subscribers.forEach((f) => f());
};
const subscribe = (f) => {
  subscribers.add(f);
  return () => subscribers.delete(f);
};

// Reloads the list; the last one is kept if the request fails.
export const refreshApprovals = () =>
  api
    .get('/approvals')
    .then((r) => set(r.items))
    .catch(() => {});
// Forgets the list, e.g. on sign-out.
export const clearApprovals = () => set(null);
// Drops decided items at once, so the list moves on without waiting for the reload.
export const dropApprovals = (done) => {
  const gone = new Set(done.map(keyOf));
  if (items) set(items.filter((x) => !gone.has(keyOf(x))));
};

// Anything saved elsewhere in the app may settle a request, so reload shortly after.
if (typeof window !== 'undefined')
  window.addEventListener('hrms:saved', () => {
    if (!subscribers.size) return;
    clearTimeout(timer);
    timer = setTimeout(refreshApprovals, 400);
  });

// What is waiting for this person, or null while loading.
export const useApprovals = () => useSyncExternalStore(subscribe, () => items);
// Keeps the list fresh while the app is open; used once, by the layout.
export function useApprovalsSync() {
  useEffect(() => {
    refreshApprovals();
    const t = setInterval(refreshApprovals, 60000);
    return () => clearInterval(t);
  }, []);
}
