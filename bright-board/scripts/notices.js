// Writes the licence of every library in a package, in its own words.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closure } from './lib/packages.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const licenceOf = (p) => (typeof p.license === 'string' ? p.license : p.license?.type || p.licenses?.map((l) => l.type).join(' OR ') || null);

export function notices({ extra = [] } = {}) {
  const own = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const list = closure(root, Object.keys(own.dependencies)).sort((a, b) => a.pkg.name.localeCompare(b.pkg.name));
  const missing = list.filter((x) => !licenceOf(x.pkg)).map((x) => x.pkg.name);
  if (missing.length) throw new Error(`No licence is declared by: ${missing.join(', ')}. Check them before packaging.`);
  const parts = list.map(({ dir, pkg }) => {
    const files = fs.readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|ofl)([.-].*)?$/i.test(f) && fs.statSync(path.join(dir, f)).isFile());
    const text = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim()).join('\n\n') || `Its package has no licence file. It declares: ${licenceOf(pkg)}.`;
    const home = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || pkg.homepage || '';
    return { title: `${pkg.name} ${pkg.version} (${licenceOf(pkg)})`, home, text };
  });
  // Copied into client/src/ui/icon-paths.js, so not a package of its own.
  const copied = [{ title: 'Lucide icons, some of the icons (ISC, parts MIT)', home: 'https://lucide.dev', text: fs.readFileSync(path.join(root, 'licences', 'lucide.txt'), 'utf8').trim() }];
  const all = [...extra, ...copied, ...parts];
  const line = '-'.repeat(78);
  return `Bright Board by BrainADZ Live uses the open-source work below. Each part stays under its own
licence, given here. The BR mark, the other icons and Bright Board itself belong to BrainADZ Live.

${all.map((p) => `  ${p.title}`).join('\n')}

${all.map((p) => `${line}\n${p.title}\n${p.home ? `${p.home}\n` : ''}\n${p.text}\n`).join('\n')}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const to = process.argv[2] || path.join(root, 'packages', 'THIRD-PARTY-NOTICES.txt');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, notices());
  console.log(to);
}
