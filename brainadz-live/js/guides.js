// The guides page: four sizes side by side, a letter-size check, LED dots up close and a checklist.
import { PhotoScene } from './photo.js';
import { SCENES } from './scenes.js';
import { Feed, font, picsReady, backdrop, standArt } from './content.js';
import { $ } from './ui.js';

// one word per line keeps the picture honest: the letters are drawn at their real share of a 95 cm tall screen
const TALL = 95;
function words(cv, metres) {
  const c = cv.getContext('2d');
  const { width: w, height: h } = cv;
  const px = (cm) => (cm / TALL) * h;
  const cap = px(metres); // height of a capital letter
  const size = cap / 0.727;
  backdrop(c, w, h, '#1f5f4a', 0.5, 0.62);
  const room = w * 0.86;
  font(c, size, 620);
  const fits = (t) => c.measureText(t).width <= room;
  const lines = [];
  for (const word of 'Paneer burger with fries today'.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && fits(last + ' ' + word)) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  const wide = Math.max(...lines.map((l) => c.measureText(l).width));
  const lead = cap * 1.42;
  const show = Math.max(1, Math.min(lines.length, Math.floor((h * 0.56) / lead)));
  const seen = lines.slice(0, show);
  c.fillStyle = '#fff';
  c.textAlign = 'left';
  seen.forEach((l, i) => c.fillText(l, w * 0.07, h * 0.06 + cap + i * lead));
  const top = h * 0.06 + show * lead + cap * 0.3;
  if (h * 0.95 - top > h * 0.14) standArt(c, 'burger', w / 2, h * 0.95, w * 0.82, h * 0.92 - top);
  return { count: seen.join(' ').split(' ').length, fits: wide <= room * 1.02 };
}

// a piece of LED wall seen from very close: one round light for every pitch
function dots(cv, pitch) {
  const c = cv.getContext('2d');
  const { width: w, height: h } = cv;
  const src = document.createElement('canvas');
  const mm = 0.21; // millimetres in one canvas pixel
  const step = pitch / mm;
  const nx = Math.ceil(w / step);
  const ny = Math.ceil(h / step);
  src.width = nx;
  src.height = ny;
  const s = src.getContext('2d');
  s.fillStyle = '#c82026';
  s.fillRect(0, 0, nx, ny);
  s.fillStyle = '#fff';
  s.textAlign = 'center';
  s.textBaseline = 'middle';
  s.font = `640 ${ny * 0.86}px "Inter Variable", Arial, sans-serif`;
  s.fillText('50%', nx / 2, ny * 0.54);
  const d = s.getImageData(0, 0, nx, ny).data;
  c.fillStyle = '#0a0a0c';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const i = (y * nx + x) * 4;
      c.fillStyle = `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`;
      c.beginPath();
      c.arc((x + 0.5) * step, (y + 0.5) * step, step * 0.4, 0, 7);
      c.fill();
    }
}

export async function guides() {
  const list = [...$('readylist').querySelectorAll('input')];
  const tick = () => {
    const n = list.filter((i) => i.checked).length;
    const left = list.filter((i) => !i.checked).map((i) => i.parentElement.querySelector('b').textContent);
    $('readysay').textContent = n === list.length ? 'All six ready. We can fix a date.' : `${n} of ${list.length} ready`;
    $('readygo').setAttribute('href', `index.html?ask=${encodeURIComponent('Installation visit')}#quote`);
    $('readygo').textContent = n === list.length ? 'Ask for an installation date' : 'Ask for a site visit';
    $('readygo').title = left.length ? 'Still open: ' + left.join(', ') : '';
  };
  list.forEach((i) => (i.onchange = tick));
  tick();

  await Promise.race([Promise.all([document.fonts.load('640 40px "Inter Variable"', 'A₹'), picsReady]), new Promise((r) => setTimeout(r, 2500))]);
  const box = $('gsizes');
  new PhotoScene(box, { scene: SCENES.sizes, images: ['img/rooms/sizes.webp'], feeds: Object.fromEntries(Object.keys(SCENES.sizes.q).map((id) => [id, new Feed(540, 960, { tpl: 'water' })])), focus: [0.56, 0.55] });

  const cv = $('gwords').querySelector('canvas');
  const draw = () => {
    const m = +$('wdist').value;
    $('wdistv').textContent = m + ' m';
    const r = words(cv, m);
    $('gwsay').textContent = !r.fits
      ? `From ${m} metres the letters should be ${m} cm tall. One long word no longer fits on a 43″ screen, so choose 55″ or 65″, or an LED wall.`
      : `From ${m} metre${m > 1 ? 's' : ''} the letters should be ${m} cm tall. That leaves room for ${r.count > 1 ? `about ${r.count} words` : 'one word'} and a picture.`;
  };
  $('wdist').oninput = draw;
  draw();
  dots($('gp25'), 2.5);
  dots($('gp4'), 4);
}
