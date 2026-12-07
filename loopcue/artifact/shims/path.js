// POSIX subset of node:path used by the LoopCue server.
const norm = (p) => {
  const abs = String(p).startsWith('/');
  const out = [];
  for (const s of String(p).split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') out.pop();
    else out.push(s);
  }
  return (abs ? '/' : '') + out.join('/');
};
export const sep = '/';
export const join = (...parts) => norm(parts.filter((x) => x !== '' && x != null).join('/')) || '.';
export const resolve = (...parts) => {
  let p = '';
  for (const x of parts) p = String(x).startsWith('/') ? String(x) : `${p}/${x}`;
  return norm(p.startsWith('/') ? p : `/${p}`);
};
export const normalize = norm;
export const basename = (p, ext) => {
  const b = String(p).replace(/\/+$/, '').split('/').pop();
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
};
export const dirname = (p) => {
  const s = String(p).replace(/\/+$/, '').split('/');
  s.pop();
  return s.join('/') || (String(p).startsWith('/') ? '/' : '.');
};
export const extname = (p) => {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i) : '';
};
export const relative = (from, to) => {
  const a = norm(from).split('/').filter(Boolean);
  const b = norm(to).split('/').filter(Boolean);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/');
};
export const isAbsolute = (p) => String(p).startsWith('/');
export const posix = { sep, join, resolve, normalize, basename, dirname, extname, relative, isAbsolute };
export default posix;
