// What claude.ai gives this page. Every capability can be missing (another viewer, a browser
// without it, an outside visitor), so each one is asked for once and may be null.
const asked = new Map();
const have = new Map();

export function cap(name) {
  if (!asked.has(name)) {
    const p = (async () => {
      try { return (await window.claude?.use?.(name)) || null; } catch { return null; }
    })();
    asked.set(name, p);
    p.then((v) => have.set(name, v));
  }
  return asked.get(name);
}
// What has arrived already, for code that may not wait (a click that starts the microphone).
export const now = (name) => have.get(name) || null;
export const soon = (name, ms) => Promise.race([cap(name), new Promise((r) => { setTimeout(r, ms, null); })]);

const KEY = 'bb.claude.owner';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const newId = () => `me_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

// Whose boards these are on this device. Two people sharing a browser never see each other's:
// a different Claude account gets a different owner. A visit where the account is not known
// yet keeps the last owner.
export function ownerFor(uid, last, make = newId) {
  if (!last) return { owner: make(), uid: uid || null };
  if (!uid || last.uid === uid) return last;
  return last.uid ? { owner: make(), uid } : { ...last, uid };
}
const KNOWN = 'bb.claude.owners';
export function rememberOwner(uid) {
  let known = {};
  try { known = JSON.parse(localStorage.getItem(KNOWN)) || {}; } catch { /* first visit */ }
  const last = read();
  const o = uid && known[uid] ? { owner: known[uid], uid } : ownerFor(uid, last);
  if (uid) known[uid] = o.owner;
  try { localStorage.setItem(KEY, JSON.stringify(o)); localStorage.setItem(KNOWN, JSON.stringify(known)); } catch { /* private window */ }
  return o.owner;
}
