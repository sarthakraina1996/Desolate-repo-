// Per-device display profile: confirmed diagonal, device type, interface scale, default layout
// and the BR launcher reach. Stored locally for offline use and on the server per user+display.
import { get, put } from './api.js';
import { kvGet, kvSet } from './idb.js';
import { displayKey, displaySnapshot } from './device.js';
import { handReach } from '@shared/touch.js';

export const DEVICE_TYPES = [
  { value: 'laptop', label: 'Laptop' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'touchboard', label: 'Touch board' },
  { value: 'monitor', label: 'Monitor or projector' },
];
export const SCALES = [100, 125, 150, 175, 200, 250];

export function defaultProfile() {
  const s = displaySnapshot();
  const big = s.screenWidth >= 3000;
  const touch = s.touchPoints > 0;
  return {
    device: touch && big ? 'touchboard' : touch && s.viewportWidth < 1400 ? 'tablet' : 'laptop',
    diagonal: touch && big ? 'unknown' : 'laptop',
    customInches: '',
    scale: 100,
    layout: 'single',
    launcher: null,
    confirmed: false,
  };
}

// How far one hand reaches on this screen, for telling two writers from one. See shared/touch.js.
let current = null;
export const reach = () => handReach(current || defaultProfile(), window.screen);

export function applyScale(scale) {
  document.documentElement.style.fontSize = `${(16 * (Number(scale) || 100)) / 100}px`;
}

export async function loadDisplayProfile(userId, { online = true } = {}) {
  const key = `display:${userId}:${displayKey()}`;
  let p = await kvGet(key).catch(() => null);
  if (online) {
    try {
      const remote = await get(`/api/me/displays/${encodeURIComponent(displayKey())}`);
      if (remote?.profile) { p = remote.profile; await kvSet(key, p).catch(() => {}); }
    } catch { /* offline: local copy */ }
  }
  const profile = { ...defaultProfile(), ...(p || {}) };
  applyScale(profile.scale);
  current = profile;
  return profile;
}

export async function saveDisplayProfile(userId, profile) {
  const key = `display:${userId}:${displayKey()}`;
  await kvSet(key, profile).catch(() => {});
  applyScale(profile.scale);
  current = profile;
  try { await put(`/api/me/displays/${encodeURIComponent(displayKey())}`, profile); } catch { /* kept locally; synced on next save */ }
}
