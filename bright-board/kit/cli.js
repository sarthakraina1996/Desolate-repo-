// “sudo bright-board …” on a server that was set up with the kit.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { PLACES as P } from './lib/files.js';
import { asker, yes } from './lib/ask.js';
import * as s from './lib/setup.js';
import * as backup from './lib/backup.js';
import { ago, decide, files, gb, problems, shouldRestart } from './lib/watch.js';
import { FILES, RELEASE, Say, VERSION, alone, certificate, disk, env, health, kitInfo, locked, run, saveInfo, sendMail, state, svc, untilHealthy, worker } from './lib/server.js';

const HELP = `sudo bright-board …
  status            is everything well, and the link for the first set-up
  sheet             the keys to keep in your password manager
  backup            back up now
  backups           the backups there are
  restore [which]   go back to a backup; the newest if you name none
  check [which]     fetch a backup and read all of it, changing nothing
  undo              go back to the version before the last update
  change address|mail|backup|watch
  streaming         add FFmpeg, for streaming to YouTube and other places
  log               what Bright Board said last
  restart
To update, run the newer setup file: sudo bash Bright-Board-…-server.run`;

const { values: v, positionals: [what = 'help', which] } = parseArgs({ allowPositionals: true, options: { answers: { type: 'string' }, timer: { type: 'boolean' }, yes: { type: 'boolean' }, from: { type: 'string' } } });
const say = (t) => console.log(t), step = (t) => console.log(`  ${t}`), time = (t) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const ask = asker(v.answers);
const sure = async (q) => v.yes || yes(await ask('sure', `${q} (yes/no)`, { def: 'no' }));
const set = () => { if (!fs.existsSync(FILES.server)) throw new Say('Bright Board is not set up on this server yet.'); if (!kitInfo().address) throw new Say('Setting up this server was not finished. Run the setup file again: sudo bash Bright-Board-…-server.run'); };

async function facts() {
  const show = Object.fromEntries(run('systemctl', ['show', 'bright-board', '-p', 'ActiveState,NRestarts'], { ok: true }).out.split('\n').map((l) => l.split('=')));
  const k = kitInfo(), b = state.read('backup', {}), d = disk();
  let version = await health(); if (!version) { await new Promise((r) => setTimeout(r, 3000)); version = await health(); }
  const c = k.address ? await certificate(k.address, { ca: k.testRoot && fs.readFileSync(k.testRoot) }) : {};
  let needs = null; try { needs = fs.statSync('/run/reboot-required').mtimeMs; } catch { /* none */ }
  return { at: Date.now(), running: show.ActiveState === 'active', restarts: Number(show.NRestarts || 0), answered: !!version, version, bootId: fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(),
    diskFree: d.free, diskSize: d.size, backup: { set: backup.isSet(), okAt: b.okAt, error: b.error, since: k.backupSince, last: b }, certUntil: c.until, certError: c.error, needsRestartSince: needs };
}

const DO = {
  help: () => say(HELP),
  async status() {
    set();
    const f = await facts(), k = kitInfo(), e = env(FILES.server), bad = problems(f), b = f.backup.last;
    say(`Bright Board ${f.version || '(not answering)'} at https://${k.address}\n`);
    say(`  Disk      ${gb(f.diskFree)} of ${gb(f.diskSize)} free`);
    say(`  Backup    ${!f.backup.set ? 'no second copy. sudo bright-board change backup' : b.okAt ? `${time(b.okAt)}, ${ago(f.at - b.okAt)} ago; ${files(b.files)}, ${gb(b.bytes || 0)}` : 'none made yet'}`);
    say(`  https     ${f.certUntil ? `until ${time(f.certUntil)}, renews itself` : `not yet (${f.certError})`}`);
    say(`  Email     ${e.BB_MAIL_TRANSPORT === 'smtp' ? `through ${e.BB_SMTP_HOST}; warnings go to ${k.alerts}` : 'none, so nobody is told when something is wrong'}`);
    say(`  Watched   ${k.ping ? `calls ${new URL(k.ping).host} every five minutes` : 'nobody outside notices when this server is off. sudo bright-board change watch'}`);
    if (!k.sheet) say('  Keys      copy them to your password manager: sudo bright-board sheet');
    if (f.answered && (await worker(['schema'])).empty) say(`\nFirst set-up, private and once: https://${k.address}/#setup=${e.BB_SETUP_KEY}`);
    say(bad.length ? `\n${bad.map((p) => `! ${p.title}. ${p.text}`).join('\n')}` : '\nEverything is well.');
  },
  async sheet() {
    set();
    const e = env(FILES.server), b = env(FILES.backup), k = kitInfo();
    say(`Keep this in a password manager, away from this server. With it you can set up a new server from the\nbackup. Whoever has it can read everything, so do not send it by email or chat.\n`);
    say(`  Web address      ${k.address}\n  Server secret    ${e.BB_SECRET}\n  Operator’s key   ${e.BB_OPERATOR_KEY}   (for https://${k.address}/operator)`);
    if (b.RESTIC_REPOSITORY) say(`  Backup is at     ${b.RESTIC_REPOSITORY}\n  Backup key       ${b.RESTIC_PASSWORD}\n  Storage login    keep the access key and secret key from your storage provider too`);
    if (await sure('\nHave you copied it?')) { saveInfo({ sheet: Date.now() }); say('Good. The server will not remind you again.'); }
  },
  async backup() {
    set();
    if (v.timer && (locked() || !backup.isSet())) return;
    const r = await backup.make({ note: v.timer ? () => {} : step });
    say(`Backed up ${files(r.files)}; ${((r.sent || 0) / 1048576).toFixed(1)} MB was new and was sent.`);
  },
  async backups() { set(); const l = await backup.list(); say(l.length ? l.map((x) => `  ${x.id}   ${time(x.at)}`).join('\n') : 'There is no backup yet.'); },
  async check() { set(); const f = await backup.fetch(which, step); backup.dropFetched(); say(`That backup, ${time(f.at)}, is whole: every one of its ${f.files} files was fetched and read.`); },
  async restore() {
    set();
    await alone(async () => {
      const f = await backup.fetch(which, step);
      say(`\nThis puts Bright Board back to ${time(f.at)}. Boards saved since then come back from the devices that saved\nthem. Everything else since then does not: new people, attendance, chat, plans, work handed out or in.\nWhat is here now is moved aside, not deleted.`);
      if (!await sure('Go back?')) { backup.dropFetched(); say('Nothing was changed.'); return; }
      svc('stop');
      let r; try { r = await worker(['restore', f.dir]); } finally { svc('start'); }
      if (!await untilHealthy(VERSION, 60)) throw new Say('Bright Board does not answer yet. See “sudo bright-board log”.');
      say(`Restored ${files(r.files)}. ${r.aside ? `What was here is in ${r.aside}; delete it when you are sure.` : ''}${r.erasedAgain ? `\n${r.erasedAgain} people erased since that backup were erased again.` : ''}${r.sameSecret ? '' : '\nThe server secret is a different one: two-step verification has to be set up again.'}`);
    });
  },
  async undo() { set(); await (await import('./lib/update.js')).undo({ sure: () => sure('Go back?') }); },
  async change() {
    set();
    if (which === 'address') { const a = await s.askAddress(ask); s.useAddress(a); svc('restart'); say('Changed. The https certificate for it comes by itself. People sign in again at the new address, and boards that only a device has stay with the old one: let them save first.'); }
    else if (which === 'mail') { await s.useMail(await s.askMail(ask)); svc('restart'); }
    else if (which === 'backup') { await s.useBackup(await s.askBackup(ask)); if (backup.isSet()) { state.write('backup', {}); await DO.backup(); say('The key belongs with the others: sudo bright-board sheet'); } }
    else if (which === 'watch') { saveInfo({ ping: await s.askPing(ask) || null }); say('Saved.'); }
    else say('Say what: sudo bright-board change address, mail, backup or watch');
  },
  async streaming() {
    set();
    if (run('ffmpeg', ['-version'], { ok: true }).code) {
      const { apt } = await import('./lib/install.js');
      say('Getting FFmpeg from Ubuntu. This takes a few minutes …');
      await apt(['update', '-qq']); await apt(['install', '-y', '-qq', '--no-install-recommends', 'ffmpeg']);
    }
    say('FFmpeg is on this server. Now allow streaming in Bright Board: Admin, Organisation, Live sessions.');
  },
  log: () => { spawnSync('journalctl', ['-u', 'bright-board', '-n', '60', '--no-pager'], { stdio: 'inherit' }); },
  restart: async () => { set(); svc('restart'); say(await untilHealthy(VERSION, 60) ? 'Bright Board is running.' : 'It does not answer yet. See “sudo bright-board log”.'); },
  // Every five minutes, by its timer.
  async watch() {
    set();
    // One look at a time: two that cross would both write about the same thing. The second waits for the first.
    if (!process.env.BB_WATCH_ALONE) { process.exitCode = spawnSync('flock', ['-w', '120', '/run/bright-board-watch.lock', process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, BB_WATCH_ALONE: '1' } }).status ?? 1; return; }
    if (locked()) return;
    const f = await facts(), was = state.read('watch', {});
    if (shouldRestart(was, f, was.restartedAt)) { svc('restart', undefined, { ok: true }); was.restartedAt = f.at; }
    const { state: next, mails } = decide(was, f);
    let unsent = [...(was.unsent || []), ...mails].slice(-10);
    try { while (unsent.length) { await sendMail(unsent[0].subject, unsent[0].text); unsent = unsent.slice(1); } } catch (e) { console.error(`A warning could not be sent: ${e.message}`); }
    state.write('watch', { ...next, unsent, restartedAt: was.restartedAt });
    for (const p of problems(f)) console.log(p.title);
    // The call that says “still here”. It carries nothing about the server.
    const { ping } = kitInfo();
    if (ping && f.answered) await fetch(ping, { signal: AbortSignal.timeout(10_000) }).catch(() => {});
    run('find', [`${P.home}/undo`, '-type', 'f', '-mtime', '+30', '-delete'], { ok: true });
  },
  // Used by the setup file and by an update.
  'place-files': () => s.placeFiles(),
  async arrived() {
    const from = path.resolve(v.from || RELEASE);
    if (fs.existsSync(FILES.server) && fs.existsSync(`${P.app}/current`) && state.read('update', {}).version) await (await import('./lib/update.js')).update({ from });
    else { const { install } = await import('./lib/install.js'); await alone(() => install({ answers: v.answers, from })); svc('start', 'bright-board-watch.service', { ok: true }); } // a first look, to compare the next ones with
  },
};

if (process.getuid?.() !== 0 && what !== 'help') { console.error('Type sudo before it: sudo bright-board status'); process.exit(1); }
process.umask(0o022);
try { if (!Object.hasOwn(DO, what)) { say(HELP); process.exitCode = 1; } else await DO[what](); }
catch (e) { console.error(e instanceof Say || e.plain ? `\n${e.message}` : `\nThe kit ran into a fault: ${e.stack}`); process.exitCode = 1; }
