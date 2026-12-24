// Versions stand side by side in /opt/bright-board/releases and "current" points to one of them. An update
// is tried on a copy first, and undoes itself when the new version does not answer.
import fs from 'node:fs';
import path from 'node:path';
import { PLACES as P } from './files.js';
import { RELEASE, Say, alone, reason, asUser, disk, env, FILES, free, run, state, svc, untilHealthy, worker } from './server.js';
import { gb } from './watch.js';

const releases = `${P.app}/releases`, current = `${P.app}/current`, dirOf = (v) => `${releases}/${v}`;
export const versionOf = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version; } catch { return null; } };
export const nowOn = () => versionOf(current);
export const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
export function pointTo(version) { const t = `${current}.new`; fs.rmSync(t, { force: true }); fs.symlinkSync(dirOf(version), t); fs.renameSync(t, current); }

// The unpacked version goes among the others, owned by root: the program cannot change itself.
export function addRelease(from = RELEASE) {
  const v = versionOf(from), to = dirOf(v);
  if (path.resolve(from) !== to) {
    if (fs.existsSync(to)) { if (nowOn() === v) return v; fs.rmSync(to, { recursive: true }); }
    run('cp', ['-al', from, to]); // links: this program goes on running from where it was unpacked
  }
  run('chown', ['-R', 'root:root', to]); run('chmod', ['-R', 'u=rwX,go=rX', to]);
  return v;
}
export function putInPlace(from) { pointTo(addRelease(from)); }

const lastWords = () => run('journalctl', ['-u', 'bright-board', '-n', '8', '--no-pager', '-o', 'cat'], { ok: true }).out;

// Does the new version start at all, and do its changes to the database work on a copy of this one?
async function rehearse(version, note) {
  const release = dirOf(version), trial = `${P.home}/trial`, copy = `${trial}/data/bright-board.db`;
  run('rm', ['-rf', '--one-file-system', trial]);
  try {
    note('Trying it on a copy …');
    await worker(['copy', copy]);
    await worker(['try', copy], { release });
    run('rm', ['-rf', '--one-file-system', `${trial}/data`]);
    let port = 4180; while (!await free(port)) port += 1;
    // An empty server of the new version. It has no mail and none of this server's data.
    const stop = new AbortController();
    const ended = asUser(`${release}/runtime/node`, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd: release, ok: true, signal: stop.signal, extra: { ...env(FILES.server), BB_PORT: String(port), BB_HOST: '127.0.0.1', BB_DATA_DIR: `${trial}/empty`, BB_MAIL_TRANSPORT: 'none', BB_PUBLIC_URL: `http://127.0.0.1:${port}` } });
    const r = await Promise.race([untilHealthy(version, 40, port), ended]);
    stop.abort(); await ended;
    if (r !== true) throw new Say(`version ${version} does not start here. ${r ? (reason(r.err) || reason(r.out)) : 'It did not answer within 40 seconds.'}`.trim());
  } finally { run('rm', ['-rf', '--one-file-system', trial]); }
}

export async function update({ from = RELEASE, note = (t) => console.log(`  ${t}`) } = {}) {
  const was = nowOn(), next = versionOf(from);
  if (next === was) { console.log(`Bright Board ${was} is already what runs here. Nothing was changed.`); return; }
  if (!newer(next, was)) throw new Say(`This is version ${next} and the server has ${was}. To go back after an update, use “sudo bright-board undo”.`);
  await alone(async () => {
    console.log(`Updating Bright Board ${was} to ${next}. People can go on writing; saving waits for less than a minute.`);
    const db = `${P.home}/data/bright-board.db`, need = (fs.existsSync(db) ? fs.statSync(db).size : 0) * 3 + 3e8;
    if (disk().free < need) throw new Say(`An update needs ${gb(need)} free and there is ${gb(disk().free)}. Nothing was changed.`);
    addRelease(from);
    try { await rehearse(next, note); } catch (e) { fs.rmSync(dirOf(next), { recursive: true, force: true }); throw new Say(`The update was not made: ${e.message}\nBright Board ${was} kept running all the time.`); }
    const copy = `${P.home}/undo/${was}.db`, before = (await worker(['schema'])).here;
    note('Stopping the old version and keeping a copy of the database …');
    svc('stop');
    let stage = 'copy';
    try {
      await worker(['copy', copy]);
      stage = 'new'; pointTo(next); placeNew(next); svc('start');
      note('Starting the new version …');
      if (!await untilHealthy(next, 60)) throw new Say(`it does not stay up or does not answer. Its last words:\n${lastWords()}`);
    } catch (e) {
      svc('stop');
      if (stage === 'new') {
        pointTo(was); placeNew(was);
        const now = (await worker(['schema']).catch(() => ({ here: null }))).here;
        if (!now || now.length !== before.length) await worker(['goback', copy, `${P.home}/undo/failed-${next}.db`]);
      }
      svc('start');
      const back = await untilHealthy(was, 60);
      throw new Say(`The update to ${next} was undone: ${e.message}\n${back ? `Bright Board ${was} is running again and nothing was lost.` : `Bright Board ${was} does not answer yet either. See “sudo bright-board log”.`}`);
    }
    state.write('update', { version: next, previous: was, at: Date.now(), before, copy });
    run('find', [`${P.home}/undo`, '-type', 'f', '!', '-path', copy, '-delete'], { ok: true });
    keepFew([next, was]);
    console.log(`Bright Board ${next} is running. If something is wrong with it: sudo bright-board undo`);
  });
}
// A version brings its own service files and command.
const placeNew = (v) => { run(`${dirOf(v)}/runtime/node`, ['--disable-warning=ExperimentalWarning', `${dirOf(v)}/kit/cli.js`, 'place-files']); };
function keepFew(keep) { for (const v of fs.readdirSync(releases)) if (!keep.includes(v)) fs.rmSync(path.join(releases, v), { recursive: true, force: true }); }

export async function undo({ sure }) {
  const u = state.read('update', {}), was = nowOn();
  if (!u.previous || !fs.existsSync(dirOf(u.previous))) throw new Say('There is no update to undo.');
  const { here } = await worker(['schema']), same = here.length === u.before.length, when = new Date(u.at).toLocaleString('en-IN');
  if (!same && !fs.existsSync(u.copy)) throw new Say('That update is more than a month old, and its copy of the database is gone. Restore a backup instead.');
  console.log(same ? `Going back from ${was} to ${u.previous}. Nothing is lost.`
    : `Going back from ${was} to ${u.previous}. The update of ${when} changed how things are stored, so the database goes back to that moment too.\nBoards saved since then come back from the devices that saved them. Everything else since then does not:\nnew people, attendance, chat, plans, work handed out or in. A copy of today’s database is kept on the server.`);
  if (!await sure()) { console.log('Nothing was changed.'); return; }
  await alone(async () => {
    svc('stop');
    pointTo(u.previous); placeNew(u.previous);
    if (!same) await worker(['goback', u.copy, `${P.home}/undo/after-${was}-${Date.now()}.db`]);
    svc('start');
    if (!await untilHealthy(u.previous, 60)) throw new Say(`Bright Board ${u.previous} does not answer. Its last words:\n${lastWords()}`);
    state.write('update', { version: u.previous, at: Date.now() });
    console.log(`Bright Board ${u.previous} is running again.`);
  });
}
