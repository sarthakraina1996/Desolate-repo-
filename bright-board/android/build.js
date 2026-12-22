// Builds the Android package into packages/, with plain command-line tools and no Gradle:
//   npm run package:android
//
// Needs a JDK, and either an Android SDK (ANDROID_HOME, with a platform and build-tools), or
// aapt2, zipalign, apksigner and dalvik-exchange on the PATH (Ubuntu has them as packages) with
// BB_ANDROID_JAR naming an android.jar of API 35.
//
// Signing: an app can only be updated by one signed with the same key, so the real key must be
// kept safe by BrainADZ Live, outside this repository, and named here:
//   BB_KEYSTORE=/secure/bright-board.jks  BB_KEY_ALIAS=bright-board  BB_KEYSTORE_PASS=…
// Without it a test key is made in ~/.cache/bright-board and the file is named "test-signed".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { notices } from '../scripts/notices.js';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const [major, minor, patch] = version.split('.').map(Number), code = major * 10000 + minor * 100 + patch;
const MIN = 30, TARGET = 35;
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const newest = (d) => (sdk && fs.existsSync(path.join(sdk, d)) ? fs.readdirSync(path.join(sdk, d)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((x) => path.join(sdk, d, x)) : []).pop();
const tools = newest('build-tools');
const tool = (n) => { const f = tools && path.join(tools, n); return f && fs.existsSync(f) ? f : n; };
const jar = process.env.BB_ANDROID_JAR || (sdk && path.join(sdk, 'platforms', `android-${TARGET}`, 'android.jar'));
if (!jar || !fs.existsSync(jar)) throw new Error(`No android.jar. Install Android platform ${TARGET} and set ANDROID_HOME, or set BB_ANDROID_JAR.`);
// Some builds of aapt2 cannot read the newest platform's resource table. The numbers in it never
// change, so an earlier platform's may stand in for linking.
const resJar = process.env.BB_ANDROID_RES_JAR || jar;
const run = (cmd, args, o = {}) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26, ...o }); } catch (e) { throw new Error(`${path.basename(cmd)} failed:\n${e.stdout || ''}${e.stderr || e.message}`); } };
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));

const device = path.join(root, 'client', 'dist-device'), out = path.join(root, 'packages'), work = path.join(out, 'android-stage');
if (!fs.existsSync(path.join(device, 'index.html'))) throw new Error('Run npm run build:device first.');
fs.rmSync(work, { recursive: true, force: true });
for (const d of ['assets', 'gen', 'classes']) fs.mkdirSync(path.join(work, d), { recursive: true });
fs.cpSync(device, path.join(work, 'assets', 'web'), { recursive: true });
fs.writeFileSync(path.join(work, 'assets', 'web', 'third-party-notices.txt'), notices());

run(tool('aapt2'), ['compile', '--dir', path.join(here, 'res'), '-o', path.join(work, 'res.zip')]);
const base = path.join(work, 'base.apk');
run(tool('aapt2'), ['link', '-I', resJar, '--manifest', path.join(here, 'AndroidManifest.xml'), '-A', path.join(work, 'assets'), '--java', path.join(work, 'gen'),
  '--min-sdk-version', String(MIN), '--target-sdk-version', String(TARGET), '--version-code', String(code), '--version-name', version, '-o', base, path.join(work, 'res.zip')]);
run('javac', ['--release', '8', '-Xlint:-options', '-Xlint:-deprecation', '-cp', jar, '-d', path.join(work, 'classes'), ...files(path.join(here, 'app')), ...files(path.join(work, 'gen'))]);
const d8 = tools && fs.existsSync(path.join(tools, 'd8'));
if (d8) run(tool('d8'), ['--release', '--min-api', String(MIN), '--lib', jar, '--output', work, ...files(path.join(work, 'classes'))]);
else run('dalvik-exchange', ['--dex', `--output=${path.join(work, 'classes.dex')}`, path.join(work, 'classes')]);
run('zip', ['-q', '-j', base, path.join(work, 'classes.dex')]);
run(tool('zipalign'), ['-f', '-p', '4', base, path.join(work, 'aligned.apk')]);

let { BB_KEYSTORE: store, BB_KEY_ALIAS: alias = 'bright-board' } = process.env;
const real = !!store, env = { ...process.env };
if (!real) {
  store = path.join(os.homedir(), '.cache', 'bright-board', 'android-test.jks'); env.BB_KEYSTORE_PASS = 'test-only';
  fs.mkdirSync(path.dirname(store), { recursive: true });
  if (!fs.existsSync(store)) run('keytool', ['-genkeypair', '-keystore', store, '-storepass:env', 'BB_KEYSTORE_PASS', '-alias', alias, '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Bright Board test build'], { env });
}
const apk = path.join(out, `Bright-Board-${version}-android${real ? '' : '-test-signed'}.apk`);
run(tool('apksigner'), ['sign', '--ks', store, '--ks-key-alias', alias, '--ks-pass', 'env:BB_KEYSTORE_PASS', '--min-sdk-version', String(MIN), '--out', apk, path.join(work, 'aligned.apk')], { env });
fs.rmSync(`${apk}.idsig`, { force: true });

// What was built is read back, not assumed.
const inside = run('unzip', ['-Z1', apk]).trim().split('\n'), want = files(path.join(work, 'assets')).map((f) => path.relative(work, f).split(path.sep).join('/'));
const lost = want.filter((f) => !inside.includes(f));
if (lost.length || !inside.includes('classes.dex')) throw new Error(`Left out of the package: ${lost.join(', ') || 'classes.dex'}`);
run(tool('zipalign'), ['-c', '-p', '4', apk]);
const cert = run(tool('apksigner'), ['verify', '--print-certs', '--min-sdk-version', String(MIN), apk], { env });
console.log(`${apk}\n${(fs.statSync(apk).size / 1048576).toFixed(1)} MB, version ${version} (${code}), Android ${MIN === 30 ? 11 : MIN} and later\n${cert.split('\n').filter((l) => /DN|SHA-256/.test(l)).slice(0, 2).join('\n')}\nsha256 ${crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex')}`);
