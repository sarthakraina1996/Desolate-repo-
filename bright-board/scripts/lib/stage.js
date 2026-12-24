// What every package of the server holds: only the libraries the server itself loads (the pages carry
// theirs already), and a Node from nodejs.org that is checked before it is used.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { closure } from './packages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVER = ['express', 'fflate', 'jose', 'mathjs', 'nodemailer', 'ws', 'mammoth', 'marked', 'pdfjs-dist', 'tesseract.js', 'tesseract.js-core', '@tesseract.js-data/eng', '@tesseract.js-data/hin'];
const KEEP = { // the few files used from large packages
  'pdfjs-dist': /^(package\.json|LICENSE|legacy\/build\/pdf(\.worker)?\.mjs)$/,
  'tesseract.js': /^(package\.json|LICENSE.*|dist\/worker\.min\.js)$/,
  'tesseract.js-core': /^(package\.json|LICENSE.*|tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js)$/,
  '@tesseract.js-data/eng': /^(package\.json|LICENSE.*|4\.0\.0_best_int\/.*)$/,
  '@tesseract.js-data/hin': /^(package\.json|LICENSE.*|4\.0\.0_best_int\/.*)$/,
};
const onlyFiles = new Set(['tesseract.js']); // served to the browser, never loaded here

export function stageLibraries(app) {
  for (const name of SERVER) {
    for (const { dir, pkg } of onlyFiles.has(name) ? [{ dir: path.join(root, 'node_modules', name), pkg: { name } }] : closure(root, [name])) {
      const to = path.join(app, path.relative(root, dir)), keep = KEEP[pkg.name];
      if (fs.existsSync(path.join(to, 'package.json'))) continue;
      fs.cpSync(dir, to, { recursive: true, dereference: true, filter: (f) => {
        const rel = path.relative(dir, f).split(path.sep).join('/');
        if (rel === 'node_modules' || rel.startsWith('node_modules/')) return false; // copied as packages of their own
        if (fs.statSync(f).isDirectory()) return !(pkg.name === 'mathjs' && rel === 'lib/browser');
        return keep ? keep.test(rel) : !/\.(map|d\.[cm]?ts|ts|md)$/i.test(rel);
      } });
    }
  }
  const prune = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) prune(path.join(d, e.name)); if (!fs.readdirSync(d).length) fs.rmdirSync(d); };
  prune(path.join(app, 'node_modules'));
}

// A file from the web, kept for the next build, whose SHA-256 must be the one written in the build script.
export function fetched(url, sha256) {
  const file = path.join(process.env.BB_CACHE || path.join(os.homedir(), '.cache', 'bright-board'), url.split('/').at(-1));
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    execFileSync('curl', ['-fsSL', '-o', `${file}.part`, url], { stdio: 'inherit' });
    fs.renameSync(`${file}.part`, file);
  }
  const bytes = fs.readFileSync(file);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${file} is not the file ${new URL(url).host} lists. Delete it and run this again.`);
  return bytes;
}
