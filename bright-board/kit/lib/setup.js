// The questions, and what is done with the answers. The same functions serve a new server and
// “bright-board change …” later.
import dns from 'node:dns/promises';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { PLACES as P, USER, MARK, caddyfile, command, units } from './files.js';
import { checks, yes, tidy } from './ask.js';
import { writeEnv } from './envfile.js';
import { FILES, Say, certificate, env, kitInfo, run, saveInfo, sendMail, sleep, writePrivate } from './server.js';
import * as backup from './backup.js';

export const key = (n = 32) => crypto.randomBytes(n).toString('hex');
export const title = (t) => console.log(`\n${t}\n${'-'.repeat(t.length)}`);
const settings = (o) => writePrivate(FILES.server, writeEnv(fs.existsSync(FILES.server) ? fs.readFileSync(FILES.server, 'utf8') : `${MARK}\n# Private: it holds the keys of this server. “sudo bright-board change …” changes it safely.`, o));

export async function askAddress(ask) {
  title('The web address');
  const address = await ask('address', 'Address people will type', { hint: 'For example board.my-school.org. Point it to this server at whoever keeps your domain.', check: checks.address, tidy: tidy.address, def: kitInfo().address });
  const mine = Object.values(os.networkInterfaces()).flat().filter((i) => !i.internal).map((i) => i.address);
  const to = await dns.lookup(address, { all: true }).then((l) => l.map((x) => x.address), () => []);
  if (!to.length) console.log(`  ${address} does not point anywhere yet. Add an A record for it with ${mine.find((x) => x.includes('.')) || 'this server’s address'}.\n  The https certificate comes by itself once it does.`);
  else if (!to.some((x) => mine.includes(x))) console.log(`  ${address} points to ${to.join(', ')}, and this server is ${mine.filter((x) => x.includes('.')).join(', ')}.\n  That is right only if your provider puts another address in front. The certificate comes once it reaches this server.`);
  return address;
}
export function useAddress(address, { acmeCa, acmeRoot } = kitInfo()) {
  const was = fs.existsSync(P.caddy) ? fs.readFileSync(P.caddy, 'utf8') : '';
  fs.writeFileSync(`${P.caddy}.new`, caddyfile({ address, acmeCa, acmeRoot }));
  try { run('caddy', ['validate', '--adapter', 'caddyfile', '--config', `${P.caddy}.new`]); } catch (e) { fs.rmSync(`${P.caddy}.new`); throw e; }
  if (was && !was.startsWith(MARK)) fs.writeFileSync(`${P.caddy}.before-bright-board`, was);
  fs.renameSync(`${P.caddy}.new`, P.caddy);
  settings({ BB_PUBLIC_URL: `https://${address}` });
  saveInfo({ address, acmeCa, acmeRoot });
  run('systemctl', ['reload-or-restart', 'caddy']);
}
export async function untilCertificate(seconds) {
  const { address, testRoot } = kitInfo(), ca = testRoot ? fs.readFileSync(testRoot) : undefined;
  let c; const end = Date.now() + seconds * 1000;
  do { c = await certificate(address, { ca }); if (c.until) return c; await sleep(2000); } while (Date.now() < end);
  return c;
}

export async function askMail(ask) {
  title('Email');
  const old = env(FILES.server);
  if (!yes(await ask('mail', 'May this server send email? It needs a mail account (yes/no)', { hint: 'For invitations, sign-in codes and warnings about the server. Without it people sign in with an ID you give them.', check: checks.yesNo, def: 'yes' }))) return { server: { BB_MAIL_TRANSPORT: 'none' }, alerts: null };
  const host = await ask('mailHost', 'Mail server', { hint: 'Your mail provider calls this the SMTP server.', def: old.BB_SMTP_HOST });
  const port = await ask('mailPort', 'Port', { def: old.BB_SMTP_PORT || '587', check: checks.port });
  const user = await ask('mailUser', 'User name', { def: old.BB_SMTP_USER, optional: true });
  const pass = user ? await ask('mailPassword', `Password (not shown${old.BB_SMTP_PASS ? '; leave empty to keep the one that is set' : ''})`, { secret: true, def: old.BB_SMTP_PASS }) : '';
  const from = await ask('mailFrom', 'Send as', { hint: 'The address people see, such as board@my-school.org.', check: checks.email, def: /<(.+)>/.exec(old.BB_MAIL_FROM || '')?.[1] || (user.includes('@') ? user : '') });
  const alerts = await ask('alerts', 'Who should be told when something is wrong with the server', { check: checks.email, def: kitInfo().alerts });
  return { server: { BB_MAIL_TRANSPORT: 'smtp', BB_SMTP_HOST: host, BB_SMTP_PORT: port, BB_SMTP_SECURE: String(port === '465'), BB_SMTP_USER: user || null, BB_SMTP_PASS: pass || null, BB_MAIL_FROM: `Bright Board <${from}>` }, alerts };
}
export async function useMail(m) {
  settings(m.server); saveInfo({ alerts: m.alerts });
  if (!m.alerts) return console.log('  No email: warnings show only in “sudo bright-board status” and in Admin, Server check.');
  try { await sendMail('Test: warnings reach you', 'This server will write to this address when it is nearly full, when a backup fails, and when it was off.'); console.log(`  A test message is on its way to ${m.alerts}. Check that it arrives.`); return undefined; }
  catch (e) { console.log(`  The test message could not be sent: ${e.message}\n  Bright Board works without it. Put it right with “sudo bright-board change mail”.`); return undefined; }
}

export async function askBackup(ask, { restoring = false } = {}) {
  title(restoring ? 'The backup to start from' : 'The second copy');
  if (!restoring) console.log('Every hour, what is new is encrypted here and sent to another place.');
  const old = env(FILES.backup);
  const kind = await ask('backup', restoring ? 'Where is it? (storage / folder)' : 'Where should it go? (storage / folder / none)', { hint: 'storage: a bucket at a storage provider, best with another company in another city.\n  folder: a disk that is mounted on this server.', def: 'storage', check: (v) => (['storage', 'folder', ...(restoring ? [] : ['none'])].includes(v) ? null : 'Type one of these words.') });
  if (kind === 'none') return null;
  let b;
  if (kind === 'folder') b = { RESTIC_REPOSITORY: await ask('backupFolder', 'Folder', { check: checks.folder }) };
  else {
    const at = (await ask('storageAddress', 'Address of the storage', { hint: 'The provider calls it the endpoint. It starts with https://', check: checks.storage, tidy: tidy.storage })).replace(/\/+$/, '');
    const bucket = await ask('storageBucket', 'Bucket', { check: checks.bucket });
    b = { RESTIC_REPOSITORY: `s3:${at}/${bucket}/bright-board`, AWS_ACCESS_KEY_ID: await ask('storageKeyId', 'Access key'), AWS_SECRET_ACCESS_KEY: await ask('storageSecret', 'Secret key (not shown)', { secret: true }), AWS_DEFAULT_REGION: (await ask('storageRegion', 'Region, if the provider names one', { optional: true })) || null };
  }
  b.RESTIC_PASSWORD = restoring ? await ask('backupKey', 'Backup key, from the sheet you kept (not shown)', { secret: true }) : old.RESTIC_PASSWORD || key();
  return b;
}
export async function useBackup(b, { mustExist = false } = {}) {
  if (!b) { fs.rmSync(FILES.backup, { force: true }); saveInfo({ backupSince: null }); console.log('  No second copy. If this server is lost, everything on it is lost.'); return null; }
  const clean = Object.fromEntries(Object.entries(b).filter(([, v]) => v != null));
  if (clean.RESTIC_REPOSITORY.startsWith('/')) {
    const d = clean.RESTIC_REPOSITORY;
    if (!mustExist && !fs.existsSync(d)) throw new Say(`There is no folder ${d}. Mount the disk first.`);
    if (!mustExist && fs.statSync(d).dev === fs.statSync(P.home).dev) console.log('  This folder is on the server’s own disk. It helps after a mistake, not when the server is lost.');
    clean.RESTIC_REPOSITORY = `${d.replace(/\/+$/, '')}/bright-board`;
    if (!mustExist) { fs.mkdirSync(clean.RESTIC_REPOSITORY, { recursive: true }); run('chown', [`${USER}:${USER}`, clean.RESTIC_REPOSITORY]); }
  }
  const how = await backup.open(clean, { mustExist });
  writePrivate(FILES.backup, writeEnv(`${MARK}\n# Private: with these anyone can read the backups.`, clean));
  saveInfo({ backupSince: Date.now(), sheet: null });
  console.log(how === 'made' ? '  The place is ready.' : '  Your backup is there and the key fits.');
  return how;
}

export async function askPing(ask) {
  title('When the server itself is off');
  console.log('A server that is off cannot write to anyone. A watching service on the internet can: it expects a\ncall from this server every five minutes and writes to you when the calls stop.');
  return ask('ping', 'Address it gave you for these calls (leave empty for none)', { tidy: tidy.no, check: checks.url, optional: true, def: kitInfo().ping || '' });
}

export function placeFiles() {
  for (const [name, text] of Object.entries(units())) fs.writeFileSync(`/etc/systemd/system/${name}`, text);
  fs.writeFileSync(P.cmd, command(), { mode: 0o755 }); fs.chmodSync(P.cmd, 0o755);
  run('systemctl', ['daemon-reload']);
}
export function makePlaces() {
  if (run('id', ['-u', USER], { ok: true }).code) run('useradd', ['--system', '--home-dir', P.home, '--no-create-home', '--shell', '/usr/sbin/nologin', '--user-group', USER]);
  for (const [d, own, mode] of [[P.etc, 'root:root', '700'], [P.kit, 'root:root', '700'], [P.home, `${USER}:${USER}`, '700']]) { fs.mkdirSync(d, { recursive: true }); run('chown', [own, d]); run('chmod', [mode, d]); }
}
export function firstSettings(more = {}) {
  settings({ BB_ENV: 'production', BB_HOST: '127.0.0.1', BB_PORT: '4100', BB_SECRET: key(), BB_OPERATOR_KEY: key(), BB_SETUP_KEY: key(), BB_KIT: '1', ...more });
}
export const startTimers = () => run('systemctl', ['enable', '--now', '--quiet', 'bright-board-backup.timer', 'bright-board-watch.timer']);
export const stopTimers = () => run('systemctl', ['stop', 'bright-board-backup.timer', 'bright-board-watch.timer'], { ok: true });
