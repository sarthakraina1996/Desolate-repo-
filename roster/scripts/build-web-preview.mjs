// Builds one self-contained HTML file of the Collavue demo for sharing in a browser:
// the web bundle, the demo photos and the two icon fonts are inlined, and on a laptop
// the app sits in a phone frame. Output: dist-preview/roster-demo.html
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'dist-preview');
const exportDir = path.join(outDir, 'export');

fs.rmSync(outDir, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', exportDir], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, CI: '1' },
});

const index = fs.readFileSync(path.join(exportDir, 'index.html'), 'utf8');
const entry = index.match(/<script src="([^"]+)"/)?.[1];
if (!entry) throw new Error('No script tag in the exported index.html');
let js = fs.readFileSync(path.join(exportDir, entry), 'utf8');

// Inline only what the app loads: its own images and the Ionicons / MaterialCommunityIcons fonts.
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.ttf': 'font/ttf' };
const wanted = (p) =>
  p.startsWith('/assets/assets/') ||
  /\/Fonts\/(Ionicons|MaterialCommunityIcons)\.[0-9a-f]+\.ttf$/.test(p);
let inlined = 0;
js = js.replace(/"(\/assets\/[^"]+\.(?:jpg|png|ttf))"/g, (match, p) => {
  const file = path.join(exportDir, p);
  if (!wanted(p) || !fs.existsSync(file)) return match;
  inlined += 1;
  const data = fs.readFileSync(file).toString('base64');
  return JSON.stringify(`data:${MIME[path.extname(p)]};base64,${data}`);
});
if (/<!--/.test(js)) throw new Error('Bundle contains "<!--", which cannot be inlined safely');
js = js.replace(/<\/script/gi, '<\\/script');

const STEPS = [
  'Sign in: tap “Fill in” on the demo line, then “Sign in” (or Continue with Google).',
  'Inbox: open Aanya Shah and tap “Add to draft review”.',
  'Approve the draft, then “Reply to Aanya on WhatsApp” and send.',
  'Today: “Add live link for Aanya”, paste any https:// link. The campaign report updates.',
  'Inbox: open Kabir Mehta’s email, reply by email, then “Set follow-up”.',
  'Today: the follow-up under “Coming up” reopens Kabir’s email thread.',
  'Account: “Simulate incoming WhatsApp” or “Simulate incoming email”.',
  'Today → Customer loyalty: “Record a bill” for 9811120456, or “Edit program” to switch type.',
  'Collavue Guide: tap “Ask Guide” at the top of any screen and ask about creators, disclosure, pricing or the app.',
  'Studio Pro: Account → “Upgrade to Studio Pro” and pay (simulated). Then record a bill with code AANYA10, open the Monsoon Chai Week report, Sara’s scorecard and Loyalty Pro.',
];

// The full logo heads the notes beside the phone on wide screens.
const LOGO = `data:image/png;base64,${fs
  .readFileSync(path.join(root, 'assets/images/logo.png'))
  .toString('base64')}`;

const html = `<meta charset="utf-8">
<title>Collavue Demo</title>
<meta name="color-scheme" content="light">
<style>
html,body{height:100%;margin:0;background:linear-gradient(135deg,#efe7fb,#fbe6ef 55%,#fdeedf);color-scheme:light}
body{overflow:hidden;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
#root{display:flex;height:100%;flex:1;background:#f8f6fc}
.aside{display:none}
@media (min-width:640px) and (min-height:600px){
body{display:flex;align-items:center;justify-content:center;gap:48px}
#root{flex:none;width:390px;height:min(844px,calc(100% - 40px));border:10px solid #16121f;border-radius:46px;overflow:hidden;box-shadow:0 24px 60px rgba(60,20,90,.28)}
}
@media (min-width:900px) and (min-height:600px){
.aside{display:block;width:300px;max-height:calc(100% - 40px);overflow:auto;color:#16121f}
.aside h1{margin:0 0 14px;line-height:0}
.aside h1 img{width:132px;height:auto}
.aside p{margin:0 0 18px;color:#615a70;font-size:15px;line-height:1.5}
.aside ol{margin:0;padding-left:20px;font-size:15px;line-height:1.5}
.aside li{margin-bottom:10px}
.aside li::marker{color:#d61f69;font-weight:700}
}
</style>
<aside class="aside">
<h1><img src="${LOGO}" alt="Collavue"></h1>
<p>Influencer PR demo for June Street Café. Fictional accounts; WhatsApp and email delivery is simulated. Reset it any time from Account.</p>
<ol>${STEPS.map((s) => `<li>${s}</li>`).join('')}</ol>
</aside>
<div id="root"></div>
<script>try{if(location.pathname!=='/')history.replaceState(null,'','/'+location.hash)}catch(e){}</script>
<script>${js}</script>
`;

const out = path.join(outDir, 'roster-demo.html');
fs.writeFileSync(out, html);
fs.rmSync(exportDir, { recursive: true, force: true });
console.log(
  `Inlined ${inlined} assets → ${path.relative(root, out)} (${(html.length / 1e6).toFixed(1)} MB)`,
);
