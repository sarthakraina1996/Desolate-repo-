// Adds up what e2e/axe-hook.js found in each suite. Fails if any screen breaks a rule.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'output', 'axe');
// --run goes through every browser suite first, three at a time.
if (process.argv.includes('--run')) {
  const e2e = path.dirname(fileURLToPath(import.meta.url));
  fs.rmSync(dir, { recursive: true, force: true });
  const suites = fs.readdirSync(e2e).filter((f) => /^m\d-.+\.js$/.test(f) && f !== 'm5-windows.js').sort();
  const next = async () => {
    for (let f = suites.shift(); f; f = suites.shift()) {
      const run = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './e2e/axe-hook.js', `e2e/${f}`], { cwd: path.dirname(e2e), stdio: ['ignore', 'pipe', 'pipe'] });
      let said = ''; for (const s of [run.stdout, run.stderr]) s.on('data', (d) => { said += d; });
      const code = await new Promise((done) => run.on('close', done));
      console.log(`${code ? '✗' : '✓'} ${f}${code ? `\n${said.slice(Math.max(0, said.indexOf('✗')), said.indexOf('✗') + 700)}` : ''}`);
      if (code) process.exitCode = 1;
    }
  };
  await Promise.all([next(), next(), next()]);
}
const all = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f))));
const rules = new Map(), small = new Map();
for (const s of all) {
  for (const v of s.violations) {
    const r = rules.get(v.rule) || { impact: v.impact, help: v.help, items: new Map() };
    const k = v.html.replace(/\b[\w-]*\d[\w-]*\b/g, '#').slice(0, 90);
    if (!r.items.has(k)) r.items.set(k, { ...v, suite: s.suite });
    rules.set(v.rule, r);
  }
  for (const t of s.small) if (!small.has(t.cls) || Math.min(small.get(t.cls).w, small.get(t.cls).h) > Math.min(t.w, t.h)) small.set(t.cls, t);
}
const many = process.argv.includes('--all') ? Infinity : 12;
for (const [rule, r] of [...rules].sort((a, b) => b[1].items.size - a[1].items.size)) {
  console.log(`\n${rule} (${r.impact}) × ${r.items.size}: ${r.help}`);
  for (const v of [...r.items.values()].slice(0, many)) console.log(`  ${v.where[0]}  ${v.html.slice(0, 120)}\n      ${v.why.slice(0, 200)}`);
}
if (process.argv.includes('--targets')) { console.log('\nTargets under 48 px:'); for (const t of [...small.values()].sort((a, b) => Math.min(a.w, a.h) - Math.min(b.w, b.h))) console.log(`  ${t.w}×${t.h}  ${t.cls}  "${t.what}"  ${t.where}`); }
console.log(`\n${all.reduce((n, s) => n + s.scans, 0)} states checked in ${all.length} suites; ${rules.size} rules broken; smallest target ${Math.min(...[...small.values()].map((t) => Math.min(t.w, t.h)), 48)} px.`);
if (rules.size) process.exitCode = 1;
