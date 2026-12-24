// Runs the Android app's own code on this computer with Robolectric, after android/build.js.
//   BB_ROBOLECTRIC   a folder with lib/ (robolectric 4.16.1, junit 4.13.2 and what they need, from
//                    Maven Central) and sdks/ (android-all-instrumented 11, 15 and 16)
//   BB_ANDROID_JAR   as for the build
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), work = path.resolve(here, '..', 'packages', 'android-stage'), out = path.join(work, 'test');
const { BB_ROBOLECTRIC: robo, BB_ANDROID_JAR: jar } = process.env;
if (!robo || !jar || !fs.existsSync(path.join(work, 'classes'))) throw new Error('Set BB_ROBOLECTRIC and BB_ANDROID_JAR, and run npm run package:android first.');
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
const libs = files(path.join(robo, 'lib')).filter((f) => f.endsWith('.jar'));
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'com', 'android', 'tools'), { recursive: true });
fs.writeFileSync(path.join(out, 'com', 'android', 'tools', 'test_config.properties'), `android_merged_manifest=${path.join(here, 'AndroidManifest.xml')}\nandroid_merged_assets=${path.join(work, 'assets')}\nandroid_resource_apk=${path.join(work, 'base.apk')}\nandroid_custom_package=live.brainadz.brightboard\n`);
const cp = (l) => l.join(path.delimiter), run = (c, a) => { const r = spawnSync(c, a, { stdio: 'inherit', timeout: 300_000 }); if (r.status) process.exit(r.status || 1); };
run('javac', ['-nowarn', '-Xlint:-options', '--release', '17', '-cp', cp([path.join(work, 'classes'), jar, ...libs]), '-d', out, ...files(path.join(here, 'test'))]);
run('java', ['-Xmx2g', '-Drobolectric.offline=true', `-Drobolectric.dependency.dir=${path.join(robo, 'sdks')}`, `-Dbb.assets=${path.join(work, 'assets', 'web')}`,
  '--add-opens', 'java.base/java.lang=ALL-UNNAMED', '--add-opens', 'java.base/java.util=ALL-UNNAMED', '--add-opens', 'java.base/java.io=ALL-UNNAMED', '--add-opens', 'java.base/java.net=ALL-UNNAMED', '--add-opens', 'java.base/java.nio=ALL-UNNAMED', '--add-opens', 'java.base/jdk.internal.access=ALL-UNNAMED', '--add-opens', 'java.base/java.lang.reflect=ALL-UNNAMED', '--add-opens', 'java.base/java.text=ALL-UNNAMED', '--add-opens', 'java.desktop/java.awt.font=ALL-UNNAMED',
  '-cp', cp([out, path.join(work, 'classes'), ...libs, jar]), 'org.junit.runner.JUnitCore', 'live.brainadz.brightboard.AppTest']);
