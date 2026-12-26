import { APPS } from './data.js';
import { $, el, remote, quote, enquire } from './ui.js';
import { picsReady } from './content.js';
import { rooms } from './rooms.js';
import { menu } from './menu.js';
import { hero } from './hero.js';
import { story } from './story.js';
import { touch } from './touch.js';
import { range } from './range.js';
import { boards } from './boards.js';
import { industries } from './industries.js';
import { planner } from './plan.js';
import { work } from './work.js';
import { clients } from './clients.js';
import { countUp } from './about.js';
import { led } from './led.js';
import { cms } from './cms.js';
import { systems } from './systems.js';

const safe = (fn) => {
  try {
    return fn();
  } catch (e) {
    console.error(e);
    return null;
  }
};

/* static lists first, so the page reads even if WebGL is missing */
$('apps').append(...APPS.map(([n, what, say, id, label]) => {
  const p = el('p', { textContent: say });
  const right = el('div', {}, p);
  if (id) {
    const a = el('a', { href: id.includes('#') ? id : id === 'cms' ? '#cms' : '#displays', textContent: label });
    a.dataset.pick = id === 'cms' || id.includes('#') ? '' : id;
    right.append(a);
  }
  return el('div', { className: 'app' }, el('b', {}, n, el('span', { textContent: what })), right);
}));
const choose = (id) => site.range?.choose(id);
const site = {};
const photos = safe(() => work(choose));
safe(() => clients({ see: (f) => photos?.see(f), room: (i) => site.industries?.show(i), choose }));
safe(() => planner(choose));
menu();
document.querySelectorAll('[data-ask]').forEach((x) => (x.onclick = () => enquire(x.dataset.ask)));
quote();

await Promise.race([Promise.all([document.fonts.load('700 40px "Inter Variable"', 'A₹'), picsReady]), new Promise((r) => setTimeout(r, 2500))]);
remote();
touch();
const sys = systems();
site.boards = safe(boards);
site.industries = safe(industries);
countUp();
const gl = document.createElement('canvas').getContext('webgl2');
rooms(choose);
const scenes = hero(choose);
if (!gl) {
  $('top').style.height = '100vh';
  $('caps').hidden = $('ticks').hidden = true;
  $('c-story').remove();
  safe(cms);
  document.querySelectorAll('.stagebox canvas,.ledstage>canvas').forEach((c) => c.replaceWith(el('p', { className: 'nojs', textContent: 'This browser cannot show 3D. Try Chrome, Edge or Safari with graphics acceleration on.' })));
} else {
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  site.range = safe(range);
  site.story = safe(() => story(choose, scenes));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-pick]');
    if (a?.dataset.pick) choose(a.dataset.pick);
    // "See inside" links also open the model once it is on screen
    if (a && 'inside' in a.dataset) setTimeout(() => {
      $('open').value = 100;
      $('open').dispatchEvent(new Event('input'));
    }, 900);
  });
  if (site.range && sys) {
    site.range.apps.kiosk.on.feedback = (n) => sys.lead(`${n}-star feedback from the kiosk`);
    site.range.apps.kiosk.on.enquiry = () => sys.lead('New enquiry from the kiosk');
  }
  // the lower scenes are built when the page is idle, so the first screen appears sooner
  const later = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 200));
  later(() => {
    site.led = safe(led);
    later(() => {
      site.cms = safe(cms);
      document.documentElement.dataset.ready = '1';
    });
  });
  window.bl = site;
}
// an enquiry button on the software page brings its product along
const ask = new URLSearchParams(location.search).get('ask');
if (ask) enquire(ask.slice(0, 60));
// a link like #cms lands in the right place once the tall story has its height
if (location.hash.length > 1) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
