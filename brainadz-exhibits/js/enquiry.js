// The enquiry: goes to the person for the region, opened in WhatsApp or email with everything filled in.
import { PEOPLE, OFFICES } from './data.js';
import { $, el, press, go } from './ui.js';

const FIELDS = [['ename', 'Name'], ['ecomp', 'Company'], ['ephone', 'Mobile'], ['email', 'Email'], ['eshow', 'Show'], ['edate', 'First day'], ['ecity', 'Venue or city'], ['esize', 'Stall size'], ['ebrief', 'Brief']];
let who = 0;
let item = null;

const date = (v) => (v ? new Date(v + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
function message() {
  const v = (id) => (id === 'edate' ? date($(id).value) : $(id).value.trim());
  return ['Hello BrainADZ Exhibits, I would like a quote for a stall.', `Region: ${PEOPLE[who][0]}`, item && `${item.title}: ${item.text}`, item?.more, ...FIELDS.map(([id, n]) => v(id) && `${n}: ${v(id)}`)].filter(Boolean).join('\n');
}
function links() {
  const m = encodeURIComponent(message());
  $('ewa').href = `https://wa.me/918882351644?text=${m}`;
  $('email2').href = `mailto:${PEOPLE[who][5]}?subject=${encodeURIComponent('Stall enquiry from the website')}&body=${m}`;
  const d = $('edate').value && Math.round((new Date($('edate').value + 'T00:00') - new Date(new Date().toDateString())) / 864e5);
  $('edays').textContent = $('edate').value && d >= 0 ? `${d} ${d === 1 ? 'day' : 'days'} to go. Design, approval, trial build and transport all have to fit in, so the earlier we start the better.` : '';
  $('edays').hidden = !$('edays').textContent;
}
function person() {
  const [, id, name, role, tel, mail] = PEOPLE[who];
  $('person').replaceChildren(el('img', { src: `img/team/${id}.webp`, alt: name, width: 260, height: 260, loading: 'lazy' }), el('div', {}, el('b', { textContent: name }), el('span', { textContent: role }), el('div', {}, el('a', { href: 'tel:' + tel.replace(/ /g, ''), textContent: tel }), el('a', { href: 'mailto:' + mail, textContent: mail }))));
  press($('region'), (b) => +b.dataset.i === who);
  links();
}
// puts a planned stall or a project on the enquiry
export function ask(it) {
  item = it;
  const box = $('elist');
  box.hidden = false;
  box.replaceChildren(el('div', {}, el('b', { textContent: it.title }), el('span', { textContent: it.text })), el('button', { type: 'button', textContent: 'Remove', onclick: () => ((item = null), (box.hidden = true), links()) }));
  if (it.size) $('esize').value = it.size;
  links();
  go('enquire');
}
export function enquiry() {
  PEOPLE.forEach(([name], i) => {
    const b = el('button', { type: 'button', textContent: name, onclick: () => ((who = i), person()) });
    b.dataset.i = i;
    $('region').append(b);
  });
  $('offices').append(...OFFICES.map(([a, b]) => el('li', {}, el('b', { textContent: a }), b)));
  const keep = () => {
    try { sessionStorage.setItem('bx-form', JSON.stringify(Object.fromEntries(FIELDS.map(([id]) => [id, $(id).value])))); } catch {}
  };
  try { Object.entries(JSON.parse(sessionStorage.getItem('bx-form') || '{}')).forEach(([k, v]) => FIELDS.some((f) => f[0] === k) && ($(k).value = v)); } catch {}
  FIELDS.forEach(([id]) => $(id).addEventListener('input', () => (keep(), links())));
  $('eform').addEventListener('submit', (e) => e.preventDefault());
  $('ewa').addEventListener('click', () => ($('esay').textContent = 'WhatsApp opens with your message ready. Press send there.'));
  $('email2').addEventListener('click', () => ($('esay').textContent = `Your email app opens with a message to ${PEOPLE[who][2]}. Press send there.`));
  $('ecopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(message());
      $('esay').textContent = 'Copied. Paste it into any message to us.';
    } catch {
      $('esay').textContent = 'Copying is blocked here. Call +91 88823 51644 instead.';
    }
  };
  person();
}
