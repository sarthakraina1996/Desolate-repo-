// The parts of the server setup kit that need no server. kit/test.js tries the whole of it on a clean Ubuntu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readEnv, writeEnv, quote } from '../../kit/lib/envfile.js';
import { decide, problems, shouldRestart } from '../../kit/lib/watch.js';
import { checks, tidy } from '../../kit/lib/ask.js';
import { caddyfile, units } from '../../kit/lib/files.js';
import { reason } from '../../kit/lib/server.js';
import { newer } from '../../kit/lib/update.js';

const GB = 1024 ** 3, MIN = 60_000, HOUR = 60 * MIN, T = Date.UTC(2026, 11, 24);
const well = (o = {}) => ({ at: T, running: true, restarts: 0, answered: true, version: '1.0.0', bootId: 'a', diskFree: 60 * GB, diskSize: 80 * GB, backup: { set: true, okAt: T - HOUR }, certUntil: T + 60 * 24 * HOUR, certError: null, needsRestartSince: null, ...o });

test('settings: odd signs in a password survive, other lines and comments stay', () => {
  const odd = 'pa$s "w0rd" \\ #1 `x` \'y\' %n = ;';
  const text = writeEnv('# Mail\nBB_SMTP_HOST=old\nBB_KEEP=1\n', { BB_SMTP_PASS: odd, BB_SMTP_HOST: 'new.test' });
  assert.match(text, /^# Mail\nBB_SMTP_HOST="new\.test"\nBB_KEEP=1\n/); assert.equal(readEnv(text).BB_SMTP_PASS, odd); assert.equal(readEnv(`A=${quote(odd)}`).A, odd);
  assert.equal(readEnv(writeEnv(text, { BB_SMTP_PASS: null })).BB_SMTP_PASS, undefined);
  assert.throws(() => writeEnv('', { A: 'x\nBB_MODE=test' }), /line break/);
});

test('warnings: one mail when it starts, one a day while it lasts, one when it is over', () => {
  let s = {}, at = T; const sent = [];
  const look = (o, after = 5 * MIN) => { at += after; const r = decide(s, well({ at, backup: { set: true, okAt: at }, certUntil: at + 60 * 24 * HOUR, ...o })); s = r.state; sent.push(...r.mails.map((m) => m.subject)); };
  look({}); for (let i = 0; i < 12; i++) look({ diskFree: 8 * GB });
  assert.deepEqual(sent, ['The server’s disk is filling up']);
  look({ diskFree: GB / 2 }); assert.equal(sent.length, 2, 'worse is said at once'); assert.match(sent[1], /almost full/);
  look({ diskFree: GB / 2 }, 25 * HOUR); assert.equal(sent.length, 3); look({}); assert.match(sent[3], /^Over: /); look({}); assert.equal(sent.length, 4);
});

test('warnings: one missed answer is not a fault; two are, and the program is started again, not again and again', () => {
  const down = (at) => well({ at, answered: false });
  const a = decide({}, down(T)); assert.equal(a.mails.length, 0); assert.equal(shouldRestart({}, down(T)), false);
  const b = decide(a.state, down(T + 5 * MIN)); assert.match(b.mails[0].subject, /not answering/); assert.equal(shouldRestart(a.state, down(T + 5 * MIN)), true);
  assert.equal(shouldRestart(b.state, down(T + 10 * MIN), T + 5 * MIN), false); assert.equal(shouldRestart(b.state, down(T + 25 * MIN), T + 5 * MIN), true);
});

test('warnings: after the server itself was off it says for how long', () => {
  const a = decide({}, well()), b = decide(a.state, well({ at: T + 5 * HOUR, bootId: 'b', backup: { set: true, okAt: T + 4 * HOUR } }));
  assert.equal(b.mails.length, 1); assert.match(b.mails[0].text, /5 hours ago/);
  const c = decide(a.state, well({ at: T + 5 * MIN, restarts: 2 })); assert.match(c.mails[0].text, /2 times/);
});

test('warnings: a backup that stopped, a certificate that is not renewed, updates waiting for a restart', () => {
  const ids = (o) => problems(well(o)).map((p) => p.id);
  assert.deepEqual(ids({}), []); assert.deepEqual(ids({ backup: { set: true, okAt: T - 13 * HOUR } }), ['backup']); assert.deepEqual(ids({ backup: { set: false } }), []);
  assert.deepEqual(ids({ certUntil: T + 5 * 24 * HOUR }), ['certificate']); assert.deepEqual(ids({ needsRestartSince: T - 4 * 24 * HOUR }), ['restart']); assert.deepEqual(ids({ needsRestartSince: T - HOUR }), []);
});

test('answers are checked before anything is changed', () => {
  for (const v of ['board.school.org', 'a.co.in']) assert.equal(checks.address(v), null, v);
  for (const v of ['https://board.school.org', 'board', '10.0.0.1', 'board.school.org/x', 'Board.School.org', 'a b.org', 'x.org\n{']) assert.ok(checks.address(v), v);
  assert.equal(checks.address(tidy.address('https://Board.School.org/')), null); assert.equal(tidy.storage('s3.example.com/'), 'https://s3.example.com'); assert.equal(tidy.storage('http://s3.example.com'), 'http://s3.example.com');
  assert.equal(checks.storage('https://s3.example.com'), null); assert.ok(checks.storage('http://s3.example.com')); assert.ok(checks.bucket('../x')); assert.ok(checks.folder('/mnt/../etc'));
});

test('the program runs with no rights beyond its own folder, and https goes only to it', () => {
  const u = units()['bright-board.service']; for (const l of ['User=brightboard', 'NoNewPrivileges=yes', 'ProtectSystem=strict', 'Restart=always']) assert.ok(u.includes(`\n${l}\n`), l);
  const c = caddyfile({ address: 'board.school.org' }); assert.match(c, /board\.school\.org \{/); assert.match(c, /127\.0\.0\.1:4100/); assert.ok(!/ca |undefined/.test(c.replace(/^#.*$/gm, '')), c);
});

test('versions are compared as numbers, and a fault is told in one line', () => {
  assert.ok(newer('0.20.0', '0.9.9')); assert.ok(!newer('0.20.0', '0.20.0')); assert.ok(!newer('0.19.9', '0.20.0'));
  assert.equal(reason("node:internal/x\n  throw e;\n  ^\n\nError [ERR_MODULE_NOT_FOUND]: Cannot find module '/x'\n    at y\n{\n  code: 'E'\n}\n\nNode.js v22.24.0"), "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/x'");
});
