// Phone and desktop alerts: asks the browser for permission, and links this browser to the
// signed-in person so the server can reach it. The service worker (public/sw.js) shows them.
import { api } from './api.js';

// The person who turned alerts on here. It outlives signing out, so they come back at sign-in.
const KEY = 'hrms.alerts';
const remembered = () => {
  try {
    return Number(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
};
const remember = (userId) => {
  try {
    if (userId) localStorage.setItem(KEY, String(userId));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: alerts work until the next sign-in.
  }
};

// The demo has no server to send from.
export const canOfferAlerts = () => !window.hrmsDemo;

const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// What stands in the way of alerts in this browser, or 'ready':
// 'insecure' (needs https), 'install' (iPhone: only the installed app), 'unsupported', 'blocked'.
export function alertSupport() {
  if (!window.isSecureContext) return 'insecure';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    return isIOS() ? 'install' : 'unsupported';
  return Notification.permission === 'denied' ? 'blocked' : 'ready';
}

const worker = async () => {
  const reg =
    (await navigator.serviceWorker.getRegistration()) ||
    (await navigator.serviceWorker.register('/sw.js'));
  return reg.active ? reg : navigator.serviceWorker.ready;
};
// This browser's push address, if it has one.
async function subscription() {
  if (alertSupport() !== 'ready') return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) || null;
}

const toBytes = (key) =>
  Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (sub, key) => {
  const used = sub.options?.applicationServerKey;
  if (!used) return true; // the browser doesn't tell
  const a = new Uint8Array(used);
  const b = toBytes(key);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

// Links this browser to the signed-in person, renewing its address if the server's key changed.
async function connect() {
  const { publicKey } = await api.get('/alerts');
  const reg = await worker();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, publicKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ||= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: toBytes(publicKey),
  });
  await api.post('/alerts/devices', sub.toJSON());
}

// Turns alerts on here. Call it straight from a click: browsers only ask for permission then.
export async function turnOnAlerts(userId) {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted')
    throw new Error(
      answer === 'denied'
        ? 'Alerts are blocked for this site in your browser settings'
        : 'Alerts were not allowed',
    );
  try {
    await connect();
  } catch (e) {
    // The browser's own wording says little ("Registration failed - push service error")
    throw e.name === 'AbortError' || e.name === 'NotAllowedError'
      ? new Error(
          "This browser could not reach its alert service. Check the connection, or try the phone's usual browser.",
        )
      : e;
  }
  remember(userId);
}

// Turns alerts off here; `keep` (signing out) only pauses them until this person returns.
export async function turnOffAlerts({ keep = false } = {}) {
  if (!keep) remember(null);
  const sub = await subscription();
  if (!sub) return;
  await api.post('/alerts/devices/forget', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

// After sign-in: turns alerts back on for the person who chose them here, and off for anyone else.
export async function syncAlerts(userId) {
  if (!canOfferAlerts() || alertSupport() !== 'ready') return;
  if (remembered() === userId && Notification.permission === 'granted') await connect();
  else await (await subscription())?.unsubscribe();
}

// The end of this browser's push address, to find it in the server's list of devices.
export const thisDevice = async () => (await subscription())?.endpoint.slice(-24) || null;

// The number on the installed app's icon.
export function showUnread(n) {
  if (n) navigator.setAppBadge?.(n).catch(() => {});
  else navigator.clearAppBadge?.().catch(() => {});
}
