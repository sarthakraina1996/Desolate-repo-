// The installed packages something needs, found from their own package.json files.
import fs from 'node:fs';
import path from 'node:path';

export function closure(root, names) {
  const seen = new Map();
  const visit = (name, from) => {
    let dir = null;
    for (let d = from; ; d = path.dirname(d)) {
      const p = path.join(d, 'node_modules', name);
      if (fs.existsSync(path.join(p, 'package.json'))) { dir = p; break; }
      if (d === root || d === path.dirname(d)) break;
    }
    if (!dir) return false;
    if (seen.has(dir)) return true;
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    seen.set(dir, pkg);
    // Optional packages are native add-ons for one kind of computer; nothing here needs them.
    for (const n of Object.keys(pkg.dependencies || {})) if (!visit(n, dir) && !pkg.optionalDependencies?.[n]) throw new Error(`${name} needs ${n}, which is not installed. Run npm install.`);
    return true;
  };
  for (const n of names) if (!visit(n, root)) throw new Error(`${n} is not installed. Run npm install.`);
  return [...seen].map(([dir, pkg]) => ({ dir, pkg }));
}
