// Downloads a protected file through fetch, so the request carries the CSRF header and this
// device's ID, then saves it with the name the server gave.
import { deviceId } from './device.js';

export async function download(path, fallbackName = 'download') {
  const res = await fetch(path, { credentials: 'same-origin', headers: { 'x-bright-board': '1', 'x-bb-device': deviceId() } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || 'The export failed.');
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function saveBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-') });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const saveText = (name, text, type = 'text/plain') => saveBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
