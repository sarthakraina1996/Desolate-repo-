// Consulting: four questions, and a first plan that can be sent as an enquiry.
import { byId } from './data.js';
import { $, el, enquire } from './ui.js';

const ASK = [
  ['place', 'Where will it go?', [['shop', 'Shop'], ['food', 'Restaurant'], ['office', 'Office'], ['school', 'School'], ['care', 'Hospital'], ['hall', 'Hall or event'], ['street', 'Outdoors']]],
  ['job', 'What should it do?', [['show', 'Show offers and news'], ['order', 'Take orders or payments'], ['guide', 'Guide visitors'], ['write', 'Present and write'], ['big', 'One very big picture']]],
  ['far', 'How far away do people stand?', [['near', 'Close enough to touch'], ['mid', '2 to 4 metres'], ['far', '5 metres or more']]],
  ['many', 'How many places?', [['1', 'One'], ['5', '2 to 5'], ['20', '6 to 20'], ['99', 'More than 20']]],
];
const NAMES = { shop: 'your shop', food: 'your restaurant', office: 'your office', school: 'your school', care: 'your hospital', hall: 'your hall or event', street: 'an outdoor site' };

// the rules our team starts from; every plan is checked at the site before a price is final
function plan({ place, job, far, many }) {
  const out = place === 'street';
  const r = { id: '', size: '', touch: 'Non-touch, with a remote', soft: ['Cloud signage software', '#cms'], note: '' };
  if (job === 'write') {
    r.id = 'board';
    r.size = { near: '65″', mid: '75″', far: '86″' }[far] + ', in 4K';
    r.touch = 'Touch, with a finger or a pen';
    r.soft = ['Bright Board', 'software.html#brightboard'];
  } else if (job === 'order') {
    r.id = 'order';
    r.size = place === 'food' ? '32″, on the floor or the wall' : '21.5″ or 32″';
    r.touch = 'PCAP touch, with a bill printer, QR and card payment';
    r.soft = ['Scran restaurant POS', 'software.html#scran'];
    if (place !== 'food') r.soft = ['Billing and stock software', '#software'];
  } else if (job === 'guide') {
    r.id = 'dmodel';
    r.size = far === 'near' ? '32″ or 43″' : '43″ or 55″';
    r.touch = 'PCAP touch, with the route sent to the visitor’s phone';
    r.soft = ['Wayezy indoor navigation', 'software.html#wayezy'];
  } else if (job === 'big') {
    r.id = place === 'office' && far !== 'far' ? 'lfd' : 'led';
    if (out) r.size = far === 'far' ? 'P5 or P6 outdoor cabinets, IP65' : 'P4 outdoor cabinets, IP65';
    else r.size = r.id === 'lfd' ? '4 or more screens of 43″ or 55″' : { near: 'P1.5 or P1.8', mid: 'P2 or P2.5', far: 'P4' }[far] + ' indoor cabinets';
    r.touch = 'Non-touch, played from a computer or the cloud';
  } else if (out) {
    r.id = 'led';
    r.size = far === 'far' ? 'P5 or P6 outdoor cabinets, IP65' : 'P4 outdoor cabinets, IP65';
    r.touch = 'Non-touch, played from the cloud';
  } else {
    r.id = { food: 'wall', hall: 'aframe', office: 'floor', school: 'wall', care: 'wall', shop: 'floor' }[place];
    r.size = { near: r.id === 'wall' ? '32″' : '32″ or 43″', mid: '43″', far: r.id === 'aframe' ? '43″' : '55″ or 65″' }[far];
    if (far === 'near' && r.id === 'floor') r.touch = 'IR touch, for a catalogue or feedback';
  }
  if (out) r.note = r.id === 'led' ? 'Outdoor units resist sun, dust and rain. We check the wall or pole, the wind load and the permission first.' : 'This one needs a covered spot, or a body made for outdoors. We look at the site first.';
  r.run = { 1: 'One screen, changed from a phone or a USB drive', 5: 'One login for all your screens', 20: 'Screens grouped by branch, each with its own times', 99: 'Screens grouped by city, with separate rights for each team' }[many];
  r.bring = { board: 'A power point, and a wall that can hold a heavy screen', order: `A power point, internet, your ${place === 'food' ? 'menu' : 'price list'} and your payment QR`, dmodel: 'A power point, internet and your floor plans', led: out ? 'Photos of the site and its size' : 'The wall size and a photo of it', lfd: 'The wall size and a photo of it', wall: 'A power point near the ceiling, and a photo of the wall', aframe: 'A power point nearby, and your posters or films', floor: 'A power point nearby, and your posters or films' }[r.id];
  return r;
}

export function planner(pick) {
  const a = { place: 'shop', job: 'show', far: 'mid', many: '5' };
  const form = $('pform');
  const sheet = $('psheet');
  const text = (k) => ASK.find((q) => q[0] === k)[2].find((o) => o[0] === a[k])[1];

  function draw() {
    const r = plan(a);
    const p = byId(r.id);
    const see = el('a', { className: 'link', href: '#displays', textContent: 'See it in 3D' });
    see.onclick = () => pick(r.id);
    const rows = [[r.id === 'led' ? 'Pitch' : 'Size', r.size], ['Touch', r.touch], ['Software', el('a', { className: 'link', href: r.soft[1], textContent: r.soft[0] })], ['Running it', r.run], ['Have ready', r.bring]];
    sheet.replaceChildren(
      el('div', { className: 'ptop' }, el('img', { src: `img/products/${r.id}.webp`, alt: p.name, width: 160, height: 160 }), el('div', {}, el('p', { textContent: 'A first plan for ' + NAMES[a.place] }), el('h3', { textContent: `${p.name}, ${r.size.split(',')[0]}` }))),
      el('dl', {}, ...rows.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, v)))),
      ...(r.note ? [el('p', { className: 'pnote', textContent: r.note })] : []),
      el('div', { className: 'acts' }, el('button', { type: 'button', className: 'btn', textContent: 'Send us this plan', onclick: () => {
        const n = $('qnote');
        const line = `For: ${text('place')}. ${text('job')}. People stand: ${text('far').toLowerCase()}. Places: ${text('many').toLowerCase()}. Suggested: ${p.name}, ${r.size}.`;
        n.value = n.value.replace(/^For: .*Suggested: .*$/m, '').trim();
        n.value = (line + '\n' + n.value).trim();
        n.dispatchEvent(new Event('input'));
        enquire(p.full);
      } }), see),
    );
    sheet.classList.remove('new');
    void sheet.offsetWidth;
    sheet.classList.add('new');
  }
  ASK.forEach(([k, q, opts], i) => {
    const box = el('div', { className: 'chips' }, ...opts.map(([v, n]) => {
      const b = el('input', { type: 'radio', name: 'p-' + k, value: v, checked: a[k] === v });
      b.onchange = () => ((a[k] = v), draw());
      return el('label', {}, b, el('span', { textContent: n }));
    }));
    form.append(el('fieldset', {}, el('legend', {}, el('i', { textContent: i + 1 }), q), box));
  });
  draw();
}
