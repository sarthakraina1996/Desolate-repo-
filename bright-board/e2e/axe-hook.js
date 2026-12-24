// Loaded before a browser suite (node --import ./e2e/axe-hook.js e2e/<suite>.js), this checks every
// screen, dialog and state the suite opens with axe-core (WCAG 2.2 A and AA and its good-practice
// rules) and measures touch targets. It writes e2e/output/axe/<suite>.json; e2e/access.js adds them up.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const suite = path.basename(process.argv[1] || '', '.js');
let playwright;
try { playwright = await import('playwright'); } catch { playwright = createRequire(import.meta.url)('playwright'); }
const chromium = playwright.chromium || playwright.default.chromium;
const AXE = fs.readFileSync(path.join(root, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
const seen = new Map(), small = new Map();
let scans = 0;

function collector() {
  if (window.top !== window || !/^(http:|https:)$/.test(location.protocol)) return;
  const done = new Set();
  let last = 0, busy = false;
  const shown = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // A state is the page, its headings, open dialogs, chosen tabs and the controls on view.
  const state = () => [location.pathname.replace(/[\w-]{16,}/g, ':id'), ...[...document.querySelectorAll('h1,h2,h3,[role=dialog],[aria-selected=true],[aria-expanded=true],button,input,select')].filter(shown).map((e) => `${e.tagName}${(e.getAttribute('aria-label') || (/^(BUTTON|H\d)$/.test(e.tagName) ? e.textContent : '') || '').replace(/\d+/g, '#').slice(0, 30)}${e.disabled ? '!' : ''}`)].join('|');
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => { last = performance.now(); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-expanded', 'disabled', 'hidden'] }));
  setInterval(async () => {
    if (busy || !document.body || performance.now() - last < 200 || document.getAnimations().some((a) => !a.animationName?.startsWith('pic-') && a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)) return;
    const s = state();
    if (done.has(s)) return;
    busy = true; done.add(s);
    try {
      const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'], resultTypes: ['violations'] });
      const where = `${location.pathname.replace(/[\w-]{16,}/g, ':id')}${[...document.querySelectorAll('[role=dialog]')].filter(shown).map((d) => ` > ${d.getAttribute('aria-label') || document.getElementById(d.getAttribute('aria-labelledby'))?.textContent || 'unnamed dialog'}`).join('')}`;
      const targets = [...document.querySelectorAll('button, a[href], select, input:not([type=hidden]):not([type=file]), [role=button], [role=tab], [role=option], [role=menuitem], summary')]
        .filter((e) => shown(e) && !e.closest('.sr-only') && getComputedStyle(e).display !== 'inline')
        .map((e) => { const b = (/^(checkbox|radio)$/.test(e.type) && (e.closest('label') || document.querySelector(`label[for="${e.id}"]`)) ? (e.closest('label') || e) : e).getBoundingClientRect(), after = getComputedStyle(e, '::after'), reach = (side) => (after.content !== 'none' && after.position === 'absolute' ? parseFloat(after[side]) || 0 : 0); return { w: Math.round(Math.max(b.width, reach('minWidth'))), h: Math.round(Math.max(b.height, reach('minHeight'))), cls: `${e.tagName.toLowerCase()}.${String(e.getAttribute('class') || '').split(' ').join('.')}`, what: (e.getAttribute('aria-label') || e.textContent || e.placeholder || '').trim().slice(0, 40) }; })
        .filter((b) => b.w > 1 && b.h > 1 && (b.w < 48 || b.h < 48));
      window.__axeReport({ where, targets, violations: r.violations.map((v) => ({ rule: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ at: n.target.join(' '), html: n.html.slice(0, 160), why: [...n.any, ...n.all, ...n.none].map((c) => c.message).join('; ').slice(0, 260) })) })) });
    } catch { done.delete(s); } finally { busy = false; }
  }, 150);
}

const launch = chromium.launch.bind(chromium);
chromium.launch = async (...a) => {
  const browser = await launch(...a), make = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const ctx = await make({ ...o, hasTouch: true }); // sizes are measured as a touch panel shows them
    await ctx.exposeBinding('__axeReport', ({ page }, r) => {
      scans += 1;
      // What it looked like, to see what is wrong.
      if (r.violations.length) page.screenshot({ path: path.join(root, 'e2e', 'output', `axe-${suite}.png`), fullPage: false }).catch(() => {});
      for (const v of r.violations) for (const n of v.nodes) {
        const k = `${v.rule} ${n.html.replace(/\b[\w-]*\d[\w-]*\b/g, '#').slice(0, 90)}`;
        const e = seen.get(k) || { rule: v.rule, impact: v.impact, help: v.help, ...n, where: new Set() };
        e.where.add(r.where); seen.set(k, e);
      }
      for (const t of r.targets) { const k = `${t.cls} ${t.w < 48 ? 'w' : ''}${t.h < 48 ? 'h' : ''}`; if (!small.has(k) || Math.min(small.get(k).w, small.get(k).h) > Math.min(t.w, t.h)) small.set(k, { ...t, where: r.where }); }
    });
    // A small window on a touch laptop is not a phone, which is what the suites with one mean.
    if (!o?.hasTouch) await ctx.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 0 }));
    // A full-page picture ends the touch setting, so pictures here are of the window.
    ctx.on('page', (p) => { const shot = p.screenshot.bind(p); p.screenshot = (x) => shot({ ...x, fullPage: false }); });
    await ctx.addInitScript({ content: `${AXE};(${collector})();` });
    return ctx;
  };
  browser.newPage = async (o) => (o ? (await browser.newContext(o)).newPage() : (await browser.newContext()).newPage());
  return browser;
};
process.on('exit', () => {
  const dir = path.join(root, 'e2e', 'output', 'axe'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${suite}.json`), JSON.stringify({ suite, scans, violations: [...seen.values()].map((v) => ({ ...v, where: [...v.where].slice(0, 8) })), small: [...small.values()] }, null, 1));
});
