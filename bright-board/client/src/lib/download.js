// Downloads a protected file through fetch, so the request carries the CSRF header and this
// device's ID, then saves it with the name the server gave.
import { ApiError } from './api.js';
import { deviceId } from './device.js';
import { app, saveNative } from './native.js';

export async function download(path, fallbackName = 'download') {
  const res = await fetch(path, { credentials: 'same-origin', headers: { 'x-bright-board': '1', 'x-bb-device': deviceId() } });
  if (!res.ok) { const d = await res.json().catch(() => null); throw new ApiError(res.status, d?.error || 'error', d?.message || 'The export failed.', d); }
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName;
  return saveBlob(name, await res.blob());
}

export async function saveBlob(name, blob) {
  const file = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-');
  if (app) return saveNative(file, blob);
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: file });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return undefined;
}
export const saveText = (name, text, type = 'text/plain') => saveBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
