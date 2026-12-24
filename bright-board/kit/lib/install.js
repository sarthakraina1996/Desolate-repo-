// A new server: from an empty Ubuntu to a running Bright Board. Can be run again after a stop in the middle.
import fs from 'node:fs';
import os from 'node:os';
import { PLACES as P, MARK } from './files.js';
import { asker, checks, yes } from './ask.js';
import { FILES, Say, VERSION, disk, env, free, health, kitInfo, run, saveInfo, sleep, state, svc, untilHealthy, worker } from './server.js';
import * as backup from './backup.js';
import * as s from './setup.js';
import { files, gb } from './watch.js';
import { putInPlace } from './update.js';

const APT = { env: { PATH: process.env.PATH, HOME: '/root', LANG: 'C.UTF-8', DEBIAN_FRONTEND: 'noninteractive', NEEDRESTART_MODE: 'a', ...(process.env.https_proxy ? { https_proxy: process.env.https_proxy } : {}) } };

async function fits() {
  const o = env('/etc/os-release'), bad = [];
  if (o.ID !== 'ubuntu' || Number(o.VERSION_ID) < 24.04) bad.push(`Bright Board’s kit is made for Ubuntu 24.04 or 26.04. This is ${o.PRETTY_NAME || 'something else'}.`);
  if (!fs.existsSync('/run/systemd/system')) bad.push('This system was not started with systemd.');
  if (os.totalmem() < 0.9 * 1024 ** 3) bad.push(`It needs 1 GB of memory or more; this has ${gb(os.totalmem())}.`);
  if (disk('/').free < 4 * 1024 ** 3) bad.push(`It needs 4 GB of free disk or more; this has ${gb(disk('/').free)}.`);
  const caddy = fs.existsSync(P.caddy) ? fs.readFileSync(P.caddy, 'utf8') : null, ours = caddy?.startsWith(MARK);
  // The page that comes with Caddy has one site, on :80, that shows /usr/share/caddy.
  if (caddy && !ours && !/^[^#]*root \* \/usr\/share\/caddy/m.test(caddy)) bad.push('Caddy already serves something else here. Use a server that has nothing on it.');
  if (!caddy) for (const p of [80, 443]) if (!await free(p)) bad.push(`Something already uses port ${p}. Use a server that has nothing on it.`);
  if (!await free(4100) && !await health()) bad.push('Something else already uses port 4100.');
  if (bad.length) throw new Say(`Nothing was changed.\n- ${bad.join('\n- ')}`);
}

// A new server often updates itself in its first minutes, and only one program can install at a time.
export async function apt(args) {
  for (let i = 0; ; i++) {
    const r = run('apt-get', args, { ...APT, ok: true });
    if (!r.code) return;
    if (!/Could not get lock|Unable to (acquire|lock)/.test(r.err) || i >= 150) throw new Say(`Ubuntu could not get the programs this needs: ${r.err.trim().split('\n').slice(-3).join(' ')}\nTry again in a few minutes.`);
    if (!i) console.log('  Ubuntu is updating itself. Waiting until it has finished …');
    await sleep(4000);
  }
}

function firewall() {
  // The way in for whoever looks after the server stays open, whatever port it is on.
  const ssh = new Set(['22']);
  for (const m of run('sshd', ['-T'], { ok: true }).out?.matchAll?.(/^port (\d+)$/gm) || []) ssh.add(m[1]);
  for (const m of run('ss', ['-Hltnp'], { ok: true }).out.matchAll(/:(\d+)\s+\S+\s+users:\(\("sshd/g)) ssh.add(m[1]);
  for (const m of run('systemctl', ['show', 'ssh.socket', '-p', 'Listen', '--value'], { ok: true }).out.matchAll(/:(\d+) \(Stream\)/g)) ssh.add(m[1]);
  if (process.env.SSH_CONNECTION) ssh.add(process.env.SSH_CONNECTION.split(' ')[3]);
  for (const p of [...ssh].filter(Boolean)) run('ufw', ['allow', `${p}/tcp`]);
  for (const p of ['80/tcp', '443/tcp', '443/udp']) run('ufw', ['allow', p]);
  run('ufw', ['--force', 'enable']);
}

export async function install({ answers, from } = {}) {
  console.log(`\nBright Board ${VERSION} by BrainADZ Live: setting up this server`);
  await fits();
  const ask = asker(answers), given = answers ? JSON.parse(fs.readFileSync(answers, 'utf8')) : {};
  const restoring = yes(await ask('restore', 'Start from a backup of another Bright Board server? (yes/no)', { def: 'no', check: checks.yesNo }));

  s.title('Programs from Ubuntu');
  console.log('Getting Caddy (https), restic (backup), ufw (firewall) and automatic security updates …');
  await apt(['update', '-qq']);
  await apt(['install', '-y', '-qq', '-o', 'Dpkg::Options::=--force-confold', 'caddy', 'restic', 'ufw', 'unattended-upgrades', 'ca-certificates']);
  fs.writeFileSync('/etc/apt/apt.conf.d/20auto-upgrades', 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n');

  s.makePlaces();
  putInPlace(from);
  s.placeFiles();
  if (!fs.existsSync(FILES.server)) s.firstSettings();
  if (given.acmeCa) saveInfo({ acmeCa: given.acmeCa, acmeRoot: given.acmeRoot, testRoot: given.testRoot }); // for tests of the kit

  let fetched = null;
  if (restoring) {
    const secret = await ask('serverSecret', 'Server secret, from the sheet you kept (not shown)', { secret: true, check: (v) => (v.length >= 32 ? null : 'It is longer than that.') });
    const b = await s.askBackup(ask, { restoring });
    s.firstSettings({ BB_SECRET: secret, BB_SETUP_KEY: env(FILES.server).BB_SETUP_KEY, BB_OPERATOR_KEY: env(FILES.server).BB_OPERATOR_KEY });
    if (b.RESTIC_REPOSITORY.startsWith('/')) b.RESTIC_REPOSITORY = b.RESTIC_REPOSITORY.replace(/\/bright-board\/?$/, '');
    await s.useBackup(b, { mustExist: true });
    fetched = await backup.fetch('latest', (t) => console.log(`  ${t}`));
  }
  const address = await s.askAddress(ask), mail = await s.askMail(ask);
  const place = restoring ? undefined : await s.askBackup(ask), ping = await s.askPing(ask);

  s.title('Starting');
  if (fetched) {
    const r = await worker(['restore', fetched.dir]);
    console.log(`  Restored ${files(r.files)} from ${new Date(r.createdAt).toLocaleString('en-IN')}.${r.sameSecret ? '' : '\n  The server secret is not the one that made this backup: two-step verification has to be set up again.'}`);
  }
  saveInfo({ address, ping: ping || null });
  await s.useMail(mail);
  firewall();
  s.useAddress(address);
  svc('enable', undefined, { ok: true });
  run('systemctl', ['restart', 'bright-board.service']);
  if (!await untilHealthy(VERSION, 60)) throw new Say(`Bright Board did not start. Its last words:\n${run('journalctl', ['-u', 'bright-board', '-n', '12', '--no-pager', '-o', 'cat'], { ok: true }).out}`);
  console.log('  Bright Board is running.');
  if (place !== undefined) await s.useBackup(place);
  if (backup.isSet()) { const r = await backup.make({ note: (t) => console.log(`  ${t}`) }); console.log(`  The first backup is in its place (${files(r.files)}).`); }
  s.startTimers();
  state.write('update', { version: VERSION, at: Date.now() });
  console.log('  Waiting for the https certificate …');
  const c = await s.untilCertificate(Number(given.certificateSeconds) || 90);
  console.log(c.until ? `  https works. The certificate renews itself; this one lasts until ${new Date(c.until).toLocaleDateString('en-IN')}.` : `  No certificate yet (${c.error}). It comes by itself once ${address} points here and ports 80 and 443 are open.`);

  s.title('What is left for you');
  const list = [`Copy the keys to your password manager. This shows them:\n     sudo bright-board sheet`];
  if (!fetched) list.push(`Set up your school or company. This link is private and works once:\n     https://${address}/#setup=${env(FILES.server).BB_SETUP_KEY}`);
  if (!backup.isSet()) list.push('Choose a place for the second copy before anyone relies on this server:\n     sudo bright-board change backup');
  if (!kitInfo().ping) list.push('Have the server watched from outside (docs/setup.md, Every day):\n     sudo bright-board change watch');
  list.forEach((t, i) => console.log(`  ${i + 1}. ${t}`));
  console.log('\nAt any time: sudo bright-board status');
}
