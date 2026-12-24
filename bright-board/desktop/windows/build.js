// Builds the Windows installer into packages/. Runs on Linux, macOS or Windows with NSIS
// (makensis) installed; the Windows build of Node comes from nodejs.org and is checked against
// the hash below before it is used.
//
//   npm run package:windows
//
// Signing: set BB_SIGN to a command that signs one file in place, for example
//   BB_SIGN='osslsigncode-sign.sh'     (it is run with the file's path added)
// Keys never belong in this repository. Without it the installer is built and named "unsigned".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { stageLibraries, fetched } from '../../scripts/lib/stage.js';
import { notices } from '../../scripts/notices.js';

const NODE = { version: '22.24.0', sha256: '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366' };
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..', '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = path.join(root, 'packages'), stage = path.join(out, 'windows-stage'), app = path.join(stage, 'app');
const sign = process.env.BB_SIGN || null;
const signed = (f) => { if (sign) execFileSync(sign, [f], { stdio: 'inherit' }); };

for (const d of ['dist', 'dist-device']) if (!fs.existsSync(path.join(root, 'client', d, 'index.html'))) throw new Error('Run npm run build and npm run build:device first.');
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'runtime'), { recursive: true });

// ---------- the program ----------
for (const d of ['server', 'shared', 'desktop', 'client/dist', 'client/dist-device', 'docs']) fs.cpSync(path.join(root, d), path.join(app, d), { recursive: true, filter: (f) => !f.includes(`${path.sep}desktop${path.sep}windows`) });
const own = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: own.name, version, private: true, type: 'module' }, null, 2));

stageLibraries(app);

// ---------- Node for Windows ----------
const bytes = fetched(`https://nodejs.org/dist/v${NODE.version}/node-v${NODE.version}-win-x64.zip`, NODE.sha256);
const base = `node-v${NODE.version}-win-x64/`;
const node = unzipSync(bytes, { filter: (f) => [`${base}node.exe`, `${base}LICENSE`].includes(f.name) });
fs.writeFileSync(path.join(app, 'runtime', 'node.exe'), node[`${base}node.exe`]);

// ---------- words that go with it ----------
const crlf = (s) => `\ufeff${s.replace(/\r?\n/g, '\r\n')}`;
fs.writeFileSync(path.join(stage, 'Third-party notices.txt'), crlf(notices({ extra: [{ title: `Node.js ${NODE.version} (MIT and others)`, home: 'https://nodejs.org', text: new TextDecoder().decode(node[`${base}LICENSE`]) }] })));
fs.writeFileSync(path.join(stage, 'Setup guide.txt'), crlf(fs.readFileSync(path.join(root, 'docs', 'setup.md'), 'utf8')));

// ---------- the two programs ----------
const icon = path.join(here, 'bright-board.ico');
const nsis = (file, defs) => execFileSync('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', ...Object.entries(defs).map(([k, v]) => `-D${k}=${v}`), path.join(here, file)], { stdio: 'inherit' });
nsis('launcher.nsi', { OUT: path.join(stage, 'Bright Board.exe'), ICON: icon, VERSION: version });
signed(path.join(stage, 'Bright Board.exe'));
const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
const file = path.join(out, `Bright-Board-${version}-windows-x64${sign ? '' : '-unsigned'}-setup.exe`);
nsis('installer.nsi', { OUT: file, ICON: icon, STAGE: stage, VERSION: version, SIZE_KB: Math.round(size(stage) / 1024), LABEL: sign ? '' : ' (unsigned test build)', ...(process.env.BB_QUICK ? { QUICK: 1 } : {}) });
signed(file);
console.log(`${file}\n${(fs.statSync(file).size / 1048576).toFixed(1)} MB, ${(size(stage) / 1048576).toFixed(0)} MB installed\nsha256 ${crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')}`);
