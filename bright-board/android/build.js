// Builds the Android package into packages/, with plain command-line tools and no Gradle:
//   npm run package:android
//
// Needs a JDK, and either an Android SDK (ANDROID_HOME, with a platform and build-tools), or
// aapt2, zipalign, apksigner and dalvik-exchange on the PATH (Ubuntu has them as packages) with
// BB_ANDROID_JAR naming an android.jar of API 36 (BB_AAPT2 names another aapt2, if that one is too old
// to read it).
//
// Google Play takes an app bundle, not an .apk. With BB_BUNDLETOOL naming Google's bundletool .jar, the
// bundle is made as well, checked, and signed with the same key.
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
const MIN = 30, TARGET = 36; // Google Play: 36 for new apps and updates since 31 August 2026
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const newest = (d) => (sdk && fs.existsSync(path.join(sdk, d)) ? fs.readdirSync(path.join(sdk, d)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((x) => path.join(sdk, d, x)) : []).pop();
const tools = newest('build-tools');
const tool = (n) => { if (n === 'aapt2' && process.env.BB_AAPT2) return process.env.BB_AAPT2; const f = tools && path.join(tools, n); return f && fs.existsSync(f) ? f : n; };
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
const link = (to, ...more) => run(tool('aapt2'), ['link', ...more, '-I', resJar, '--manifest', path.join(here, 'AndroidManifest.xml'), '-A', path.join(work, 'assets'), '--java', path.join(work, 'gen'),
  '--min-sdk-version', String(MIN), '--target-sdk-version', String(TARGET), '--compile-sdk-version-code', String(TARGET), '--compile-sdk-version-name', '16', '--version-code', String(code), '--version-name', version, '-o', to, path.join(work, 'res.zip')]);
link(base);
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

// The bundle for Google Play: the same parts, with the resources in the form Play splits by device.
const { BB_BUNDLETOOL: bundler } = process.env;
let aab;
if (bundler) {
  const bt = (...a) => run('java', ['-jar', bundler, ...a]), module = path.join(work, 'module'), parts = path.join(work, 'base-module.zip');
  link(path.join(work, 'proto.apk'), '--proto-format');
  fs.mkdirSync(path.join(module, 'dex'), { recursive: true }); fs.mkdirSync(path.join(module, 'manifest'));
  run('unzip', ['-q', path.join(work, 'proto.apk'), '-d', module]);
  fs.renameSync(path.join(module, 'AndroidManifest.xml'), path.join(module, 'manifest', 'AndroidManifest.xml'));
  fs.copyFileSync(path.join(work, 'classes.dex'), path.join(module, 'dex', 'classes.dex'));
  run('zip', ['-q', '-r', '-D', parts, '.'], { cwd: module });
  aab = path.join(out, `Bright-Board-${version}-google-play${real ? '' : '-test-signed'}.aab`);
  fs.rmSync(aab, { force: true });
  bt('build-bundle', `--modules=${parts}`, `--output=${aab}`);
  run('jarsigner', ['-keystore', store, '-storepass:env', 'BB_KEYSTORE_PASS', '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256', aab, alias], { env });
  bt('validate', `--bundle=${aab}`);
  if (!/jar verified/.test(run('jarsigner', ['-verify', aab]))) throw new Error('The bundle is not signed.');
  // Play would make its packages from this: make one here, and see that nothing is lost on the way.
  const set = path.join(work, 'play.apks'), pass = path.join(work, 'pass'); fs.writeFileSync(pass, env.BB_KEYSTORE_PASS || '', { mode: 0o600 });
  try { bt('build-apks', `--bundle=${aab}`, `--output=${set}`, '--mode=universal', `--ks=${store}`, `--ks-key-alias=${alias}`, `--ks-pass=file:${pass}`); } finally { fs.rmSync(pass, { force: true }); }
  run('unzip', ['-q', '-o', set, 'universal.apk', '-d', work]);
  const got = run('unzip', ['-Z1', path.join(work, 'universal.apk')]).split('\n'), gone = files(path.join(work, 'assets')).map((f) => path.relative(work, f).split(path.sep).join('/')).filter((f) => !got.includes(f));
  if (gone.length || !got.includes('classes.dex')) throw new Error(`Google Play's package would lack ${gone[0] || 'classes.dex'}`);
}

// What was built is read back, not assumed.
const inside = run('unzip', ['-Z1', apk]).trim().split('\n'), want = files(path.join(work, 'assets')).map((f) => path.relative(work, f).split(path.sep).join('/'));
const lost = want.filter((f) => !inside.includes(f));
if (lost.length || !inside.includes('classes.dex')) throw new Error(`Left out of the package: ${lost.join(', ') || 'classes.dex'}`);
run(tool('zipalign'), ['-c', '-p', '4', apk]);
const cert = run(tool('apksigner'), ['verify', '--print-certs', '--min-sdk-version', String(MIN), apk], { env });
console.log(`${apk}\n${(fs.statSync(apk).size / 1048576).toFixed(1)} MB, version ${version} (${code}), Android ${MIN === 30 ? 11 : MIN} and later\n${cert.split('\n').filter((l) => /DN|SHA-256/.test(l)).slice(0, 2).join('\n')}\nsha256 ${crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex')}`);
if (aab) console.log(`\n${aab}\n${(fs.statSync(aab).size / 1048576).toFixed(1)} MB, for Google Play\nsha256 ${crypto.createHash('sha256').update(fs.readFileSync(aab)).digest('hex')}`);
else console.log('\nNo bundle for Google Play: BB_BUNDLETOOL is not set.');
