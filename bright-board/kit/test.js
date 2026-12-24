// Tries the setup kit on a clean Ubuntu with systemd, in containers on this computer, against a test
// certificate authority, S3 storage, mailbox and watching service that also run here.
//   npm run package:server
//   BB_PEBBLE=/path/pebble BB_RCLONE=/path/rclone npm run test:server -- 24.04
// Add a or b for half of it; the halves can run side by side.
// pebble and rclone (1.65 or later) are single programs from their makers. Needs docker and root.
// On a computer that still has the old control groups, 26.04 needs BB_CGROUP2, a folder where cgroup2 is mounted.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { pack } from './build.js';
import { newBoard } from '../shared/board-model.js';
import { writePackage, readPackage, sha256 } from '../shared/package.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const ubuntu = process.argv[2] || '24.04', part = process.argv[3] || 'ab', tag = ubuntu.replace('.', '') + part, exec = promisify(execFile);
const work = fs.mkdtempSync(path.join(process.env.BB_WORK || os.tmpdir(), 'bb-kit-')), at = (...p) => path.join(work, ...p);
const stage = path.join(root, 'packages', 'server-stage-x64'), RUN = `Bright-Board-${version}-server-linux-x64.run`;
for (const f of [process.env.BB_PEBBLE, process.env.BB_RCLONE, path.join(root, 'packages', RUN)]) if (!f || !fs.existsSync(f)) throw new Error('See the first lines of this file for what it needs.');

const names = { net: `bbnet-${tag}`, out: `bb-outside-${tag}`, one: `bb-one-${tag}`, two: `bb-two-${tag}` };
const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
const quiet = (...a) => spawnSync('docker', a, { stdio: 'ignore' });
const clean = () => { for (const n of [names.one, names.two, names.out]) quiet('rm', '-f', '-v', n); quiet('network', 'rm', names.net); };
// A command on a server. Its words come back whatever its end.
const on = async (box, cmd, { ok = false } = {}) => { try { const r = await exec('docker', ['exec', '-e', 'NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/test.crt', box, 'bash', '-c', cmd], { maxBuffer: 1 << 26 }); return `${r.stdout}${r.stderr}`.trim(); } catch (e) { if (ok) return `${e.stdout}${e.stderr}`.trim(); throw new Error(`${cmd}\n${e.stdout}${e.stderr}`.slice(-3000)); } };
const until = async (what, fn, s = 40) => { const end = Date.now() + s * 1000; let v; while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 400)); } throw new Error(`Timed out: ${what}`); };
const jsonl = (f) => { try { return fs.readFileSync(at('out', f), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const plainText = (t) => t.replace(/\?=\n[ \t]+=\?/g, '?==?').replace(/\n[ \t]+/g, ' ').replace(/=\?UTF-8\?([QB])\?(.*?)\?=/gi, (_, k, x) => (/b/i.test(k) ? Buffer.from(x, 'base64').toString('latin1') : x.replace(/_/g, ' '))).replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const utf8 = (t) => Buffer.from(t, 'latin1').toString();
const mails = () => jsonl('mail.jsonl').map((m) => ({ ...m, text: utf8(plainText(m.text)) }));

const results = [];
const step = async (name, parts, fn) => { if (![...part].some((p) => parts.includes(p))) return; const t = Date.now(); try { await fn(); results.push(true); console.log(`  ✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { results.push(false); console.log(`  ✗ ${name}\n    ${String(e.stack).slice(0, 2500).replace(/\n/g, '\n    ')}`); throw e; } };

const ADDRESS = 'board.school.test', ALERTS = 'it@school.test', PASSWORD = 'pa$s "w0rd" \\ #1 `x` \'y\' %n';
let ca, ip = {};
// A person's browser: https to the server's own address, trusting only the test authority.
function person() {
  let cookie = '';
  return (method, url, body, headers = {}) => new Promise((resolve, reject) => {
    const bytes = body instanceof Uint8Array ? Buffer.from(body) : body ? Buffer.from(JSON.stringify(body)) : undefined;
    const req = https.request({ host: ip.now, port: 443, servername: ADDRESS, ca, method, path: url, headers: { host: ADDRESS, 'x-bright-board': '1', 'x-bb-device': 'device-kit-test-0001', ...(cookie ? { cookie } : {}), ...(bytes ? { 'content-type': 'application/json', 'content-length': bytes.length } : {}), ...headers } }, (res) => {
      const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => { for (const c of res.headers['set-cookie'] || []) cookie = c.split(';')[0]; const b = Buffer.concat(parts); let data; try { data = JSON.parse(b); } catch { data = b; } resolve({ status: res.statusCode, data, headers: res.headers }); });
    });
    req.on('error', reject); req.setTimeout(20_000, () => req.destroy(new Error('no answer'))); req.end(bytes);
  });
}
let n = 0;
const text = (t) => [{ id: 'o_000001', type: 'text', x: 10, y: 10, w: 200, h: 40, text: t, color: '#223F86', size: 24 }];
const save = async (who, b, words, base, line, same, media) => { b.panes[0].pages[0].objects = text(words); const files = new Map(); if (media) { const h = await sha256(media); b.panes[0].pages[0].objects.push({ id: 'o_000002', type: 'image', x: 0, y: 0, w: 100, h: 100, media: h }); files.set(h, { bytes: media, mime: 'image/png', name: 'photo.png' }); } return who('PUT', `/api/boards/${b.id}/package`, await writePackage(b, { media: files }), { 'content-type': 'application/vnd.brainadz.brightboard+zip', 'x-bb-base-version': String(base), 'x-bb-op': `op-kit-${crypto.randomBytes(6).toString('hex')}-${n += 1}`, ...(line ? { 'x-bb-line': line } : {}), ...(same ? { 'x-bb-same': '1' } : {}) }); };
const words = async (who, b) => { const r = await who('GET', `/api/boards/${b.id}/versions/head/package`); return (await readPackage(new Uint8Array(r.data))).board.panes[0].pages[0].objects[0].text; };

async function machine(name, alias) {
  docker('run', '-d', '--name', name, '--hostname', alias, '--network', names.net, '--network-alias', alias, ...(alias === 'one' ? ['--network-alias', ADDRESS] : []), '--privileged', '--cgroupns=host', '-v', `${process.env.BB_CGROUP2 || '/sys/fs/cgroup'}:/sys/fs/cgroup:rw`, '--tmpfs', '/run', '--tmpfs', '/tmp', '-v', `${at('certs')}:/certs:ro`, '-v', `${at('files')}:/files:ro`, `bb-clean:${ubuntu}`);
  await until(`${name} has started`, async () => /running|degraded/.test(await on(name, 'systemctl is-system-running', { ok: true })));
  // Only the test's own authority is new to this system; a real server knows the real ones already.
  await on(name, 'cp /certs/ca.crt /usr/local/share/ca-certificates/test.crt && update-ca-certificates 2>/dev/null >/dev/null; systemctl set-environment NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/test.crt');
  return docker('inspect', '-f', `{{(index .NetworkSettings.Networks "${names.net}").IPAddress}}`, name);
}
const answers = (more = {}) => ({ address: ADDRESS, mail: 'yes', mailHost: 'mail.test', mailPort: '587', mailUser: 'board', mailPassword: PASSWORD, mailFrom: 'board@school.test', alerts: ALERTS, backup: 'storage', storageAddress: 'https://storage.test:9000', storageBucket: 'copies', storageKeyId: 'KEYID', storageSecret: 'SECRETKEY', ping: 'http://watch.test:8080/ping/abc', acmeCa: 'https://acme.test:14000/dir', acmeRoot: '/certs/ca.crt', testRoot: '/files/root.pem', certificateSeconds: 40, ...more });
const setup = (box, a, file = RUN) => { fs.writeFileSync(at('files', `${box}.json`), JSON.stringify(a)); return on(box, `cp /files/${box}.json /root/a.json; chmod 600 /root/a.json; bash /files/${file} --answers /root/a.json`, { ok: true }); };
// Another version of the program: this one with something changed.
function variant(v, change) { const d = at(`v${v}`); execFileSync('cp', ['-al', stage, d]); const w = (f, t) => { fs.rmSync(path.join(d, f), { force: true }); fs.writeFileSync(path.join(d, f), t); }; const p = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8')); w('package.json', JSON.stringify({ ...p, version: v })); change(w, (f) => fs.readFileSync(path.join(stage, f), 'utf8')); const file = `Bright-Board-${v}.run`; pack(d, at('files', file), { version: v }); fs.rmSync(d, { recursive: true }); return file; }

clean(); process.on('SIGINT', () => { clean(); process.exit(1); });
try {
  console.log(`Bright Board ${version} setup kit on a clean Ubuntu ${ubuntu}`);
  for (const d of ['certs', 'files', 'out', 'storage/copies']) fs.mkdirSync(at(d), { recursive: true });
  const ssl = (...a) => execFileSync('openssl', a, { cwd: at('certs'), stdio: 'ignore' });
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.crt', '-days', '30', '-subj', '/CN=Kit test authority');
  fs.writeFileSync(at('certs', 'ext'), 'subjectAltName=DNS:acme.test,DNS:storage.test,DNS:mail.test,DNS:localhost');
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'outside.key', '-out', 'outside.csr', '-subj', '/CN=outside');
  ssl('x509', '-req', '-in', 'outside.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'outside.crt', '-days', '30', '-extfile', 'ext');
  fs.writeFileSync(at('certs', 'pebble.json'), JSON.stringify({ pebble: { listenAddress: '0.0.0.0:14000', managementListenAddress: '0.0.0.0:15000', certificate: '/certs/outside.crt', privateKey: '/certs/outside.key', httpPort: 80, tlsPort: 443, ocspResponderURL: '', externalAccountBindingRequired: false } }));
  fs.cpSync(path.join(root, 'packages', RUN), at('files', RUN));
  const files = { good: variant('0.99.1', (w, r) => { w('server/migrations/999_kit_test.sql', 'CREATE TABLE kit_test (x TEXT);\n'); w('server/services/privacy.js', r('server/services/privacy.js').replace("'server_lines',", "'server_lines', 'kit_test',")); }),
    broken: variant('0.99.2', (w) => w('server/mail.js', 'import "./not-there.js";\n')),
    late: variant('0.99.3', (w, r) => { w('server/index.js', r('server/index.js').replace('const config = loadConfig();', "const config = loadConfig();\nif (config.port === 4100) { console.log('Broken only on the real server'); process.exit(1); }")); w('server/migrations/999_kit_late.sql', 'CREATE TABLE kit_late (x TEXT);\n'); }) };
  docker('network', 'create', names.net);
  const go = `cd /tmp; PEBBLE_VA_NOSLEEP=1 PEBBLE_WFE_NONCEREJECT=0 /bin/pebble -config /certs/pebble.json > /out/pebble.log 2>&1 & /bin/rclone serve s3 --addr 0.0.0.0:9000 --cert /certs/outside.crt --key /certs/outside.key --auth-key KEYID,SECRETKEY /storage > /out/rclone.log 2>&1 & exec /app/runtime/node /test-outside.js`;
  docker('run', '-d', '--name', names.out, '--network', names.net, ...['acme.test', 'storage.test', 'mail.test', 'watch.test'].flatMap((a) => ['--network-alias', a]), '-v', `${at('certs')}:/certs:ro`, '-v', `${at('out')}:/out`, '-v', `${at('storage')}:/storage`, '-v', `${process.env.BB_PEBBLE}:/bin/pebble:ro`, '-v', `${process.env.BB_RCLONE}:/bin/rclone:ro`, '-v', `${stage}:/app:ro`, '-v', `${path.join(root, 'kit', 'test-outside.js')}:/test-outside.js:ro`, `bb-clean:${ubuntu}`, 'bash', '-c', go);
  ip.one = await machine(names.one, 'one'); ip.now = ip.one;
  ca = await until('the test authority', async () => { const t = await on(names.one, 'curl -fsS --cacert /certs/ca.crt https://acme.test:15000/roots/0'); return t.includes('BEGIN CERTIFICATE') && t; });
  fs.writeFileSync(at('files', 'root.pem'), ca);
  const me = person(); let link, sheet, line, first, photo;

  await step('Refused with nothing changed: a damaged file, a wrong answer, a port in use', 'a', async () => {
    const b = fs.readFileSync(at('files', RUN)); b[b.length - 1000] ^= 1; fs.writeFileSync(at('files', 'damaged.run'), b); fs.writeFileSync(at('files', 'short.run'), b.subarray(0, 1e6));
    assert.match(await on(names.one, 'bash /files/damaged.run', { ok: true }), /damaged on the way/); assert.match(await on(names.one, 'bash /files/short.run', { ok: true }), /did not arrive whole/);
    const a = await on(names.one, 'echo {} > /tmp/e; systemd-socket-activate -l 80 cat >/dev/null 2>&1 & sleep 0.5; bash /files/' + RUN + ' --answers /tmp/e; kill %1; ls -A /opt/bright-board/releases; ls /etc/bright-board', { ok: true });
    assert.match(a, /already uses port 80/); assert.match(a, /Nothing was changed/); assert.match(a, /cannot access '\/etc\/bright-board'/); assert.ok(!/\.in-/.test(a), 'nothing unpacked is left');
    fs.rmSync(at('files', 'damaged.run')); fs.rmSync(at('files', 'short.run'));
  });

  await step('One file sets up the server: https, firewall, backup, mail, timers', 'ab', async () => {
    // As on many new servers: Ubuntu is installing its own updates just then, and the remote login is on another port.
    await on(names.one, `mkdir -p /run/sshd; echo 'Port 2222' > /etc/ssh/sshd_config.d/p.conf; for l in /var/lib/dpkg/lock-frontend /var/lib/apt/lists/lock; do setsid perl -e 'use Fcntl; open F,">>",$ARGV[0]; my \$p=pack("s s x4 l! l! i x4",F_WRLCK,0,0,0,0); fcntl(F,F_SETLK,\$p) or die; sleep 20' $l >/dev/null 2>&1 & done; sleep 0.5`);
    const out = await setup(names.one, answers()); fs.writeFileSync(at('out', 'install.txt'), out); assert.match(out, /Ubuntu is updating itself/); assert.match(await on(names.one, 'ufw status'), /2222\/tcp +ALLOW/);
    assert.match(out, /Bright Board is running/, out); assert.match(out, /The first backup is in its place/, out); assert.match(out, /https works/, out); assert.match(out, /test message is on its way/, out);
    assert.ok(!out.includes('SECRETKEY') && !out.includes('w0rd'), 'no password is shown');
    link = /https:\/\/\S+#setup=(\w+)/.exec(out)[1];
    const r = await me('GET', '/api/health'); assert.equal(r.data.version, version); assert.equal(r.data.mode, 'production'); assert.match(r.headers['strict-transport-security'], /max-age/);
    assert.match(await on(names.one, `curl -sI http://${ADDRESS}/`), /30\d[\s\S]*https:\/\/board\.school\.test/);
  });

  await step('Closed where it should be: ports, files, the program’s rights', 'a', async () => {
    const ports = (await on(names.one, "ss -Hltn | awk '{print $4}'")).split('\n');
    assert.ok(ports.includes('127.0.0.1:4100') && !ports.some((p) => /(\*|0\.0\.0\.0|\[::\]):4100/.test(p)), ports.join(' '));
    const fw = await on(names.one, 'ufw status'); assert.match(fw, /Status: active/); for (const p of ['22/tcp', '80/tcp', '443/tcp']) assert.ok(fw.includes(p), fw);
    assert.match(await on(names.one, 'runuser -u brightboard -- cat /etc/bright-board/server.env', { ok: true }), /Permission denied/);
    assert.match(await on(names.one, 'runuser -u brightboard -- touch /opt/bright-board/current/server/x', { ok: true }), /Permission denied/);
    assert.equal(await on(names.one, "stat -c '%a %U' /etc/bright-board/server.env /etc/bright-board/backup.env /var/lib/bright-board | tr '\\n' ' '"), '600 root 600 root 700 brightboard');
    const pid = await on(names.one, 'systemctl show -p MainPID --value bright-board'), env = await on(names.one, `tr '\\0' '\\n' < /proc/${pid}/environ`);
    assert.ok(env.includes(`BB_SMTP_PASS=${PASSWORD}\n`), 'a password full of odd signs reaches the program as it was typed');
    assert.equal(await on(names.one, `ps -o user= -p ${pid}`), 'brightboard'); assert.match(await on(names.one, `grep CapEff /proc/${pid}/status`), /0000000000000000/);
    const m = mails().find((x) => /warnings reach you/.test(x.text)); assert.match(m.text, /Server: board\.school\.test/); assert.ok(m.safe, 'the mail went over an encrypted line'); assert.deepEqual(m.who, ['board', PASSWORD]); assert.deepEqual(m.to, [ALERTS]);
  });

  await step('The owner opens the private link, sets up the school and saves boards', 'ab', async () => {
    assert.equal((await me('GET', '/api/me')).data.setup, true);
    const o = { orgName: 'Lakeside School', orgCode: 'lakeside', kind: 'education', name: 'Asha', memberId: 'ADMIN-0001', password: 'correct horse 9' };
    assert.equal((await me('POST', '/api/setup', { ...o, token: 'x'.repeat(64) })).status, 403); assert.equal((await me('POST', '/api/setup', { ...o, token: link })).status, 201);
    first = newBoard({ title: 'Optics' }); photo = Uint8Array.from(crypto.randomBytes(6 * 1048576)); photo.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const r = await save(me, first, 'before the backup', 0, '0', false, photo); assert.equal(r.status, 201, JSON.stringify(r.data)); line = r.data.line; assert.ok(line);
  });

  await step('A backup sends only what is new, and nothing in it can be read', 'ab', async () => {
    const mb = (t) => Number(/; ([\d.]+) MB was new/.exec(t)[1]), a = mb(await on(names.one, 'bright-board backup')), b = mb(await on(names.one, 'bright-board backup'));
    console.log(`      with a new 6 MB picture: ${a} MB sent; again with nothing new: ${b} MB`); assert.ok(a > 5.9 && a < 7, String(a)); assert.ok(b < 0.3, String(b));
    const stored = at('storage', 'copies'), hits = (t) => spawnSync('grep', ['-rlaF', t, stored], { encoding: 'utf8' }).stdout.trim();
    assert.equal(hits('Lakeside'), ''); assert.equal(hits('Optics'), ''); assert.equal(hits('SQLite format'), ''); assert.ok(fs.existsSync(path.join(stored, 'bright-board', 'config')));
    assert.ok(Date.now() - Date.parse(JSON.parse(await on(names.one, 'cat /var/lib/bright-board/data/last-backup.json')).at) < 60_000, 'the app’s own server check knows of the backup');
    assert.match(await on(names.one, 'bright-board check'), /is whole: every one of its \d+ files/); assert.equal((await on(names.one, 'ls /var/lib/bright-board')).includes('fetched'), false);
  });

  await step('Status and the sheet of keys', 'ab', async () => {
    const s = await on(names.one, 'bright-board status'); assert.match(s, /Everything is well/, s); assert.match(s, /copy them to your password manager/); assert.ok(!s.includes('#setup='));
    const e = await on(names.one, 'bright-board sheet --yes'); sheet = { secret: /Server secret +(\w+)/.exec(e)[1], key: /Backup key +(\w+)/.exec(e)[1] }; assert.ok(!e.includes('SECRETKEY'));
    assert.ok(!/password manager/.test(await on(names.one, 'bright-board status')));
  });

  await step('FFmpeg is added by one command, and the program may use it', 'a', async () => {
    assert.equal((await me('GET', '/api/streams')).data.ready, false);
    assert.match(await on(names.one, 'bright-board streaming'), /FFmpeg is on this server/);
    assert.equal(await until('streaming to be possible', async () => (await me('GET', '/api/streams')).data.ready || null), true);
  });

  await step('The questions can be answered by typing, and a password is not shown', 'a', async () => {
    const typed = ['yes', 'mail.test', '', 'typed', 'typed-secret-9', '', ''], out = await on(names.one, `(for x in ${typed.map((t) => `'${t}'`).join(' ')}; do sleep 0.7; echo "$x"; done; sleep 3) | script -qec 'stty rows 40 cols 120; bright-board change mail' /dev/null`);
    assert.match(out, /Mail server/); assert.match(out, /test message is on its way to it@school\.test/, out); assert.ok(!out.includes('typed-secret-9'), 'the password is not on the screen');
    assert.ok(jsonl('auth.jsonl').some((a) => a.who[0] === 'typed' && a.who[1] === 'typed-secret-9' && a.safe)); await until('running', async () => (await me('GET', '/api/health')).status === 200);
  });

  await step('A program that dies is back in seconds; one that hangs is started again', 'a', async () => {
    const pid = () => on(names.one, 'systemctl show -p MainPID --value bright-board'), a = await pid();
    await on(names.one, `kill -9 ${a}`); await until('it is back', async () => (await me('GET', '/api/health')).status === 200 && (await pid()) !== a, 15);
    await on(names.one, 'bright-board watch'); const m = await until('a message', () => mails().find((x) => /stopped by itself and was started again/.test(x.text)) || on(names.one, 'bright-board watch').then(() => null));
    assert.ok(m); const b = await pid(); await on(names.one, `kill -STOP ${b}`);
    await on(names.one, 'bright-board watch; bright-board watch');
    await until('it answers again', async () => (await me('GET', '/api/health')).status === 200, 30); assert.notEqual(await pid(), b);
    await until('the person is told', () => mails().find((x) => /is not answering/.test(x.text)), 5);
  });

  await step('A filling disk is written about once, and again when it is over', 'a', async () => {
    const had = mails().length; await on(names.one, 'bright-board watch');
    // A small disk in place of the real one: 8 GB of which 7.4 are taken.
    await on(names.one, 'systemctl stop bright-board; truncate -s 8G /disk && mkfs.ext4 -q -m0 /disk && mount -o loop /disk /mnt && cp -a /var/lib/bright-board/. /mnt/ && umount /mnt && mount -o loop /disk /var/lib/bright-board && systemctl start bright-board && fallocate -l 7300M /var/lib/bright-board/filler');
    // Two looks at the same moment, as when someone runs one while the timer does, and then two more.
    await on(names.one, 'bright-board watch & bright-board watch & wait'); for (let i = 0; i < 2; i++) await on(names.one, 'bright-board watch');
    const full = () => mails().slice(had).filter((x) => /disk is almost full/.test(x.text)); assert.equal(full().length, 1); assert.match(full()[0].text, /MB|GB/);
    assert.match(await on(names.one, 'bright-board status'), /! The server’s disk is almost full/);
    await on(names.one, 'rm /var/lib/bright-board/filler'); await on(names.one, 'bright-board watch'); assert.equal(mails().filter((x) => /Over: The server’s disk is almost full/.test(x.text)).length, 1);
    await on(names.one, 'systemctl stop bright-board; cp -a /var/lib/bright-board/. /back/ 2>/dev/null || (mkdir /back && cp -a /var/lib/bright-board/. /back/); umount /var/lib/bright-board && cp -a /back/. /var/lib/bright-board/ && rm -r /back /disk && systemctl start bright-board'); await until('running', async () => (await me('GET', '/api/health')).status === 200);
  });

  await step('The watching service is called while all is well, and not while the program is down', 'a', async () => {
    const a = jsonl('calls.jsonl').length; assert.ok(a > 0); await on(names.one, 'bright-board watch'); assert.ok(jsonl('calls.jsonl').length > a);
    await on(names.one, 'systemctl stop bright-board'); const b = jsonl('calls.jsonl').length; await on(names.one, 'bright-board watch'); assert.equal(jsonl('calls.jsonl').length, b);
    await on(names.one, 'systemctl start bright-board'); await until('running', async () => (await me('GET', '/api/health')).status === 200);
    assert.ok(jsonl('calls.jsonl').every((c) => c.url === '/ping/abc'), 'nothing about the server is in the call');
  });

  await step('After the server is restarted everything is up again by itself', 'a', async () => {
    docker('restart', '-t', '20', names.one); ip.now = docker('inspect', '-f', `{{(index .NetworkSettings.Networks "${names.net}").IPAddress}}`, names.one);
    await until('it answers over https', async () => (await me('GET', '/api/health')).status === 200, 40); assert.equal(await words(me, first), 'before the backup');
    const t = await on(names.one, 'systemctl list-timers --no-pager'); assert.match(t, /bright-board-backup\.timer/); assert.match(t, /bright-board-watch\.timer/); assert.match(await on(names.one, 'ufw status'), /Status: active/);
  });

  await step('An update that cannot start is refused while the old version goes on running', 'b', async () => {
    const pid = await on(names.one, 'systemctl show -p MainPID --value bright-board'), out = await on(names.one, `bash /files/${files.broken}`, { ok: true });
    assert.match(out, /The update was not made/, out); assert.match(out, /kept running all the time/); assert.match(out, /Cannot find module/); assert.equal(await on(names.one, 'systemctl show -p MainPID --value bright-board'), pid);
    assert.equal((await on(names.one, 'ls -A /opt/bright-board/releases')).trim(), version);
  });

  await step('An update that fails on the real server undoes itself, database and all', 'b', async () => {
    const out = await on(names.one, `bash /files/${files.late}`, { ok: true }); assert.match(out, /was undone/, out); assert.match(out, /is running again and nothing was lost/, out); assert.match(out, /Broken only on the real server/);
    assert.equal((await me('GET', '/api/health')).data.version, version); assert.equal(await words(me, first), 'before the backup');
    assert.match(await on(names.one, 'bright-board status'), /Everything is well/);
  });

  let later;
  await step('A good update runs, and undoing it brings the old version back; devices keep what came since', 'b', async () => {
    const out = await on(names.one, `bash /files/${files.good}`, { ok: true }); assert.match(out, /Bright Board 0\.99\.1 is running/, out); assert.equal((await me('GET', '/api/health')).data.version, '0.99.1');
    line = (await me('GET', '/api/boards')).data.line; // an update that was undone began a new line
    const st = (await me('GET', '/api/boards')).data.boards[0].headVersion;
    later = await save(me, first, 'after the update', st, line, false, photo); assert.equal(later.status, 201, JSON.stringify(later.data));
    const back = await on(names.one, 'bright-board undo --yes', { ok: true }); assert.match(back, new RegExp(`Bright Board ${version.replaceAll('.', '\\.')} is running again`), back); assert.match(back, /Boards saved since then come back/);
    assert.equal((await me('GET', '/api/health')).data.version, version); assert.equal(await words(me, first), 'before the backup', 'the database is the one from before');
    const c = await me('POST', '/api/boards/compare', { boards: [{ id: first.id, version: later.data.version, line }] }); assert.equal(c.data.boards[0].do, 'send', JSON.stringify(c.data));
    const again = await save(me, first, 'after the update', later.data.version, line, true, photo); assert.equal(again.status, 201); assert.equal(await words(me, first), 'after the update'); line = again.data.line; later = again.data.version;
  });

  let since;
  await step('The server is lost. A new one is set up from the backup, with the keys from the sheet', 'b', async () => {
    await on(names.one, 'bright-board backup');
    since = await save(me, first, 'after the last backup', later, line, false, photo); assert.equal(since.status, 201);
    docker('rm', '-f', '-v', names.one);
    ip.two = await machine(names.two, 'two'); 
    docker('network', 'disconnect', names.net, names.two); docker('network', 'connect', '--alias', ADDRESS, names.net, names.two);
    ip.now = docker('inspect', '-f', `{{(index .NetworkSettings.Networks "${names.net}").IPAddress}}`, names.two);
    const bad = await setup(names.two, answers({ restore: 'yes', serverSecret: sheet.secret, backupKey: 'not the key' })); assert.match(bad, /this is not its key/, bad);
    const out = await setup(names.two, answers({ restore: 'yes', serverSecret: sheet.secret, backupKey: sheet.key })); fs.writeFileSync(at('out', 'restore.txt'), out);
    assert.match(out, /Restored \d+ files?/, out); assert.match(out, /https works/, out); assert.ok(!out.includes('#setup='), 'the school is there already'); assert.ok(!/has to be set up again/.test(out));
  });

  await step('People are still signed in, and work saved after the last backup goes back up', 'b', async () => {
    assert.equal((await me('GET', '/api/me')).data.state !== 'signed-out', true); assert.equal(await words(me, first), 'after the update');
    const c = await me('POST', '/api/boards/compare', { boards: [{ id: first.id, version: since.data.version, line: since.data.line }] }); assert.equal(c.data.boards[0].do, 'send');
    assert.equal((await save(me, first, 'after the last backup', since.data.version, since.data.line, true, photo)).status, 201); assert.equal(await words(me, first), 'after the last backup');
    assert.match(await on(names.two, 'bright-board backup'), /Backed up/); const l = await on(names.two, 'bright-board backups'); assert.ok(l.split('\n').length >= 3, l);
  });

  await step('Going back to an earlier backup on the same server', 'b', async () => {
    const l = (await on(names.two, 'bright-board backups')).split('\n').map((x) => x.trim().split(/\s+/)[0]), out = await on(names.two, `bright-board restore ${l.at(-1)} --yes`);
    assert.match(out, /Restored \d+ files?/, out); const r = await me('GET', '/api/boards'); assert.equal(r.status, 401, 'the first backup was made before the school was set up');
    assert.match(await on(names.two, `bright-board restore ${l[0]} --yes`), /Restored/); assert.equal(await words(me, first), 'after the last backup');
  });

  await step('No faults in the log, and nothing private in it', 'b', async () => {
    const log = await on(names.two, 'journalctl -u bright-board -u bright-board-backup -u bright-board-watch --no-pager -o cat'); assert.ok(!/TypeError|ReferenceError|Unhandled/.test(log), log.slice(-1500));
    for (const x of ['SECRETKEY', 'w0rd', sheet.secret, sheet.key, 'Lakeside']) assert.ok(!log.includes(x), x);
  });
} catch (e) { if (!results.includes(false)) console.log(e); } finally {
  if (process.env.BB_KEEP) console.log(`Kept: ${work}`); else { clean(); fs.rmSync(work, { recursive: true, force: true }); }
  console.log(`\n${results.filter(Boolean).length}/${results.length} steps passed.`);
  process.exitCode = results.length && results.every(Boolean) ? 0 : 1;
}
