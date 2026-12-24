// Builds the setup file for a server into packages/: one file that sets a new Ubuntu server up, or
// updates one. It holds the program, its libraries and Node, so the server builds and downloads
// nothing but programs from Ubuntu itself.
//
//   npm run package:server            for the usual x86-64 server
//   npm run package:server -- arm64   for an ARM server
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stageLibraries, fetched } from '../scripts/lib/stage.js';
import { notices } from '../scripts/notices.js';

const NODE = { version: '22.24.0', x64: '041b90ba23e6cdf953295aa9eb437e4eba1e161eb492d52b63c1860ae428a463', arm64: 'c43161714546e5d65752727747aa2cec49248b03429bc26d406a8c1b097cee85' };
const MACHINE = { x64: 'x86_64', arm64: 'aarch64' };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'packages');

// Puts the script and the packed folder together. The script checks its own size and hash.
export function pack(stage, file, { version, arch = 'x64' }) {
  const tar = `${file}.tar.gz`;
  execFileSync('tar', ['-czf', tar, '--owner=0', '--group=0', '--sort=name', '-C', stage, '.']);
  const body = fs.readFileSync(tar), text = fs.readFileSync(path.join(root, 'kit', 'setup.sh'), 'utf8');
  const fill = (head) => text.replaceAll('@VERSION@', version).replaceAll('@NAME@', path.basename(file)).replaceAll('@MACHINE@', MACHINE[arch]).replaceAll('@SIZE@', String(body.length)).replaceAll('@SHA@', crypto.createHash('sha256').update(body).digest('hex')).replaceAll('@HEAD@', String(head).padStart(6, ' '));
  fs.writeFileSync(file, Buffer.concat([Buffer.from(fill(Buffer.byteLength(fill(0)))), body]), { mode: 0o755 });
  fs.rmSync(tar);
  return file;
}

export function stageServer(arch = 'x64') {
  if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) throw new Error('Run npm run build first.');
  const { name, version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), stage = path.join(out, `server-stage-${arch}`);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(path.join(stage, 'runtime'), { recursive: true });
  for (const d of ['server', 'shared', 'kit', 'client/dist', 'docs']) fs.cpSync(path.join(root, d), path.join(stage, d), { recursive: true });
  for (const f of ['build.js', 'setup.sh', 'test.js', 'test-outside.js']) fs.rmSync(path.join(stage, 'kit', f), { force: true });
  fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name, version, private: true, type: 'module' }, null, 2));
  stageLibraries(stage);
  const base = `node-v${NODE.version}-linux-${arch}`, tar = fetched(`https://nodejs.org/dist/v${NODE.version}/${base}.tar.gz`, NODE[arch]);
  execFileSync('tar', ['-xz', '-C', path.join(stage, 'runtime'), '--strip-components=1', '--no-same-owner', `${base}/LICENSE`], { input: tar });
  execFileSync('tar', ['-xz', '-C', path.join(stage, 'runtime'), '--strip-components=2', '--no-same-owner', `${base}/bin/node`], { input: tar });
  fs.writeFileSync(path.join(stage, 'Third-party notices.txt'), notices({ extra: [{ title: `Node.js ${NODE.version} (MIT and others)`, home: 'https://nodejs.org', text: fs.readFileSync(path.join(stage, 'runtime', 'LICENSE'), 'utf8') }] }));
  return { stage, version };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arch = process.argv[2] || 'x64';
  if (!MACHINE[arch]) throw new Error('x64 or arm64.');
  const { stage, version } = stageServer(arch), file = pack(stage, path.join(out, `Bright-Board-${version}-server-linux-${arch}.run`), { version, arch });
  console.log(`${file}\n${(fs.statSync(file).size / 1048576).toFixed(1)} MB\nsha256 ${crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')}`);
}
