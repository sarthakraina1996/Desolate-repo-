// No processes in a browser; media work is done by shims/media.js instead.
export function execFile(cmd, _args, _opts, cb) {
  const done = typeof _opts === 'function' ? _opts : cb;
  setTimeout(() => done?.(Object.assign(new Error(`${cmd} is not available`), { code: 'ENOENT' })), 0);
}
export default { execFile };
