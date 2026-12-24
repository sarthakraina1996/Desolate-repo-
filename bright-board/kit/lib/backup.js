// The second copy: restic, from Ubuntu, encrypts every piece on this server before it leaves and
// sends only pieces the other place does not have. The key is in backup.env and nowhere else.

import { PLACES as P } from './files.js';
import { FILES, Say, asUser, disk, env, run, state, worker } from './server.js';
import { files, gb } from './watch.js';

const HOUR = 36e5, SEND = `${P.home}/send`, FETCHED = `${P.home}/fetched`;
export const KEEP = ['--keep-hourly', '24', '--keep-daily', '14', '--keep-weekly', '8', '--keep-monthly', '3'];
export const isSet = (b = env(FILES.backup)) => !!b.RESTIC_REPOSITORY;
const vars = (b) => ({ ...b, RESTIC_CACHE_DIR: `${P.home}/cache`, RESTIC_PROGRESS_FPS: '0.0001' });
const restic = (args, { b = env(FILES.backup), ...o } = {}) => asUser('/usr/bin/restic', args, { extra: vars(b), ...o });

// Is the place reachable, and is a backup there already? Makes a new, empty one when there is none.
export async function open(b, { mustExist = false } = {}) {
  const r = await restic(['cat', 'config', '--no-lock'], { b, ok: true });
  if (!r.code) return 'there';
  if (/wrong password|no key found/i.test(r.err)) throw new Say('There is a backup in that place, but this is not its key.');
  if (!/config file.*(does not exist|not exist)|unable to open config file/i.test(r.err) || /denied|credential|signature|forbidden|no such host|refused|timeout|certificate|InvalidAccessKey/i.test(r.err)) throw new Say(`That place could not be used: ${last(r.err)}`);
  if (mustExist) throw new Say('There is no Bright Board backup in that place.');
  await restic(['init'], { b });
  return 'made';
}
const last = (t) => t.trim().split('\n').filter((l) => l && !/^Is there a repository/.test(l)).slice(-1)[0]?.slice(0, 400) || 'no reason was given';

export async function make({ note = () => {} } = {}) {
  if (!isSet()) throw new Say('No place for backups is set yet. Choose one with “sudo bright-board change backup”.');
  const at = Date.now(), was = state.read('backup', {});
  try {
    note('Reading what is new …');
    const l = await worker(['link', at]);
    await restic(['unlock'], { ok: true }); // only locks of a backup that was cut off
    note(`Sending what is new (${files(l.files)} here, ${l.fresh} new) …`);
    // The files are links made a moment ago, so only their size and age say whether they changed.
    const r = await restic(['backup', '--json', '--quiet', '--ignore-ctime', '--ignore-inode', '--host', 'bright-board', '--tag', 'bright-board', SEND]);
    const s = r.out.split('\n').map((x) => { try { return JSON.parse(x); } catch { return null; } }).findLast((x) => x?.message_type === 'summary') || {};
    await worker(['sent', at]);
    const next = { ...was, okAt: at, error: null, files: l.files, bytes: l.bytes, sent: s.data_added_packed ?? s.data_added ?? null, id: s.snapshot_id };
    state.write('backup', next);
    // Once a day the old ones thin out; once a week a twentieth of what is stored is read back and checked.
    if (at - (was.thinnedAt || 0) > 22 * HOUR) { note('Thinning old backups …'); await restic(['forget', '--group-by', 'host', '--tag', 'bright-board', ...KEEP, '--prune']); next.thinnedAt = at; }
    if (at - (was.checkedAt || 0) > 7 * 24 * HOUR) { note('Reading part of it back …'); const n = ((was.part || 0) % 20) + 1; await restic(['check', `--read-data-subset=${n}/20`]); next.checkedAt = at; next.part = n; }
    state.write('backup', next);
    return next;
  } catch (e) {
    await worker(['unsent']).catch(() => {});
    state.write('backup', { ...state.read('backup', {}), error: String(e.message).slice(0, 400), errorAt: at });
    throw e;
  }
}

export async function list() {
  const r = await restic(['snapshots', '--json', '--no-lock', '--tag', 'bright-board']);
  return JSON.parse(r.out || '[]').map((s) => ({ id: s.short_id, at: Date.parse(s.time) })).sort((a, b) => b.at - a.at);
}

// Brings one backup here and reads every file of it, before anything on the server is touched.
export async function fetch(id, note = () => {}) {
  const all = await list();
  if (!all.length) throw new Say('There is no backup in that place yet.');
  const one = id && id !== 'latest' ? all.find((s) => s.id === id || id.startsWith(s.id)) : all[0];
  if (!one) throw new Say(`There is no backup called ${id}. “sudo bright-board backups” lists them.`);
  const size = JSON.parse((await restic(['stats', '--json', '--no-lock', one.id])).out).total_size, room = disk().free;
  if (size * 1.05 + 5e8 > room) throw new Say(`That backup needs ${gb(size)} and only ${gb(room)} is free here.`);
  note(`Fetching the backup of ${new Date(one.at).toLocaleString('en-IN')} (${gb(size)}) …`);
  run('rm', ['-rf', '--one-file-system', FETCHED]);
  await asUser('/usr/bin/mkdir', ['-m', '700', FETCHED]);
  await restic(['restore', one.id, '--no-lock', '--target', FETCHED]);
  const dir = `${FETCHED}${SEND}`;
  note('Reading every file of it …');
  const c = await worker(['check', dir]);
  if (c.newer) throw new Say('This backup was made by a newer Bright Board. Update this server first.');
  return { ...one, dir, files: c.files };
}
export const dropFetched = () => run('rm', ['-rf', '--one-file-system', FETCHED]);

