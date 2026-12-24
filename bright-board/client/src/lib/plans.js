// Lesson plans and agendas on this device, and their copy on the server for people who keep their
// boards there. A plan is written here first, so the planner works without a connection; what the
// server has not had yet is marked and sent when it can be. If another device saved first, changes
// to different parts of the plan are joined; if both changed the same thing, that device's plan
// stays and this one is kept beside it as a copy, so nothing anyone wrote is lost.
import { useEffect, useState } from 'react';
import { kvGet, kvSet } from './idb.js';
import { api, ApiError } from './api.js';
import { uid } from '@shared/board-model.js';
import { cleanPlan, mergePlans, duplicatePlan, sortPlans, localStamp } from '@shared/plans.js';

const key = (owner) => `plans:${owner}`; // id → { plan, rev, dirty, gone, base: the plan as it was at rev }
const listeners = new Set();
const tell = () => { for (const fn of listeners) fn(); };
let owner = null; // whose plans go to the server, while they may
let timer = 0;

// One change at a time, so two quick ones never start from the same copy.
let queue = Promise.resolve();
const change = (who, fn) => {
  const next = queue.then(async () => { const all = (await kvGet(key(who))) || {}; const r = await fn(all); await kvSet(key(who), all); return r; });
  queue = next.catch(() => {});
  return next;
};

export async function listPlans(who) {
  const all = (await kvGet(key(who))) || {};
  return sortPlans(Object.values(all).filter((x) => !x.gone && x.plan).map((x) => x.plan), localStamp(new Date()).slice(0, 10));
}
export async function getPlan(who, id) { const x = ((await kvGet(key(who))) || {})[id]; return x && !x.gone ? x.plan : null; }

// Kept beside the plan it could not be joined with, under a name that says where it was written.
const keepCopy = (all, plan, where) => {
  const copy = { ...duplicatePlan(plan, uid), title: `${plan.title || 'Plan'} (${where})`.slice(0, 120), at: plan.at, boardId: plan.boardId };
  all[copy.id] = { plan: copy, rev: 0, dirty: true };
};

// `seen` is the stored plan the writing began from: a change that came from another device since
// then is joined, not written over.
export async function savePlan(who, plan, seen) {
  let clean = cleanPlan({ ...plan, updatedAt: new Date().toISOString() });
  await change(who, (all) => {
    const stored = all[clean.id]?.plan;
    if (seen && stored && stored.updatedAt !== seen.updatedAt) { const joined = mergePlans(seen, clean, stored); if (joined) clean = { ...joined, updatedAt: clean.updatedAt }; else keepCopy(all, stored, 'other device'); }
    all[clean.id] = { plan: clean, rev: all[clean.id]?.rev || 0, dirty: true, base: all[clean.id]?.base };
  });
  tell(); soon(who);
  return clean;
}
export async function removePlan(who, id) {
  await change(who, (all) => { if (all[id]?.rev || owner === who) all[id] = { rev: all[id]?.rev || 0, gone: true, dirty: true }; else delete all[id]; });
  tell(); soon(who);
}

const soon = (who, ms = 1200) => { if (owner !== who) return; clearTimeout(timer); timer = setTimeout(() => syncPlans(who).catch(() => {}), ms); };
const same = (a, b) => JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 });

let running = null;
export function syncPlans(who) { return (running ||= go(who).finally(() => { running = null; })); }
async function go(who) {
  const mine = (await kvGet(key(who))) || {};
  for (const [id, x] of Object.entries(mine)) {
    if (!x.dirty) continue;
    // What was sent is clean only if nobody wrote on in the meantime.
    const sent = (rev) => change(who, (all) => { const now = all[id]; if (now) { now.rev = rev; now.base = x.plan; if (now.gone === x.gone && (now.gone || now.plan.updatedAt === x.plan.updatedAt)) now.dirty = false; } });
    if (x.gone) { await api(`/api/plans/${id}`, { method: 'DELETE' }); await change(who, (all) => { if (all[id]?.gone) delete all[id]; }); continue; }
    try { await sent((await api(`/api/plans/${id}`, { method: 'PUT', body: { plan: x.plan, base: x.rev } })).version); }
    catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.code !== 'conflict' || !e.data?.plan) { if (e.status === 400 || e.status === 409) continue; throw e; } // this one stays here; the others go on
      const theirs = e.data;
      if (same(theirs.plan, x.plan)) { await sent(theirs.version); continue; } // the answer was lost, not the save
      await change(who, (all) => {
        const joined = mergePlans(x.base, all[id].plan, theirs.plan);
        if (joined) { all[id] = { plan: { ...joined, updatedAt: new Date().toISOString() }, rev: theirs.version, dirty: true, base: theirs.plan }; return; }
        keepCopy(all, all[id].plan, 'this device');
        all[id] = { plan: theirs.plan, rev: theirs.version, dirty: false, base: theirs.plan };
      });
      soon(who, 200);
    }
  }
  // Plans with pictures come by name and version only; those that are news here are fetched.
  const { plans } = await api('/api/plans?light=1'), had = (await kvGet(key(who))) || {}, there = new Map();
  for (const r of plans) {
    const id = r.plan?.id || r.id;
    if (r.plan || (had[id] && (had[id].dirty || had[id].rev >= r.version))) { there.set(id, r); continue; }
    try { there.set(id, await api(`/api/plans/${id}`)); } catch (e) { if (e.status !== 404) throw e; }
  }
  await change(who, (all) => {
    for (const [id, r] of there) if (r.plan && (!all[id] || (!all[id].dirty && all[id].rev < r.version))) all[id] = { plan: r.plan, rev: r.version, dirty: false, base: r.plan };
    for (const [id, x] of Object.entries(all)) if (!x.dirty && x.rev && !there.has(id)) delete all[id]; // deleted on another device
  });
  tell();
}

export function startPlans(who) {
  owner = who;
  const kick = () => syncPlans(who).catch(() => {});
  kick();
  const t = setInterval(kick, 60_000);
  const back = () => { if (!document.hidden) kick(); }; // a display someone returns to is brought up to date at once
  window.addEventListener('online', kick); document.addEventListener('visibilitychange', back);
  return () => { clearInterval(t); clearTimeout(timer); window.removeEventListener('online', kick); document.removeEventListener('visibilitychange', back); if (owner === who) owner = null; };
}
export const plansSync = () => !!owner;

// React: the plans of one person, newest state from anywhere in the app. null while loading.
export function usePlans(who) {
  const [plans, setPlans] = useState(null);
  useEffect(() => {
    let on = true;
    const load = () => listPlans(who).then((p) => on && setPlans(p), () => on && setPlans([]));
    load(); listeners.add(load);
    return () => { on = false; listeners.delete(load); };
  }, [who]);
  return plans;
}
