// One order, four systems: billing, stock, customers and content reacting together.
import { live, setLive, onLive, MENU, templates } from './content.js';
import { inr, GST } from './apps.js';
import { $, el } from './ui.js';

const SYS = [
  ['cms', 'CMS', '#c82026', 'Runs what customers see and touch: products, offers, enquiries and feedback.', ['Easy, clear interface', 'Product and service information', 'Enquiry and feedback', 'QR code and scan support', 'Works offline']],
  ['pos', 'POS billing', '#17181c', 'Bills faster, with stock, sales and customers in the same place.', ['Fast, accurate billing', 'GST invoices and reports', 'Many ways to pay', 'Sales analytics dashboard', 'Inventory and customer records']],
  ['erp', 'ERP', '#233e85', 'Runs the business behind the counter and automates the routine work.', ['Inventory management', 'Purchase and sales', 'Accounting and finance', 'HR and payroll', 'Reports and dashboards']],
  ['crm', 'CRM', '#9d1318', 'Keeps every lead, customer and conversation, and reminds you to follow up.', ['Leads and contacts', 'Sales pipeline tracking', 'Tasks and activities', 'Follow-ups and reminders', 'Reports and analytics']],
];
const PEOPLE = ['Ananya S.', 'Kabir M.', 'Meher D.', 'Rohit P.', 'Ishita V.', 'Farhan A.'];

export function systems() {
  const box = {};
  const card = {};
  for (const [id, name, k, say, list] of SYS) {
    box[id] = el('div', { className: 'live' });
    card[id] = el('article', { className: 'sys' }, el('h3', { textContent: name }), el('p', { textContent: say }), box[id], el('ul', {}, ...list.map((x) => el('li', { textContent: x }))));
    card[id].style.setProperty('--k', k);
    $('flow').append(card[id]);
  }
  const stock = Object.fromEntries(MENU.map((m, i) => [m.id, [11, 9, 8, 12, 5, 10][i]]));
  const full = { ...stock };
  let sales = 18420;
  let token = 31;
  let last = null;
  let po = null;
  const people = [{ n: PEOPLE[0], v: 6, s: 2140 }, { n: PEOPLE[1], v: 3, s: 960 }];
  const feed = ['Follow up: office party order, 4 pm'];
  const row = (a, b, c = 'l') => el('div', { className: c }, el('span', { textContent: a }), el('span', { textContent: b }));
  const head = (a, b) => el('h4', {}, a, el('span', { textContent: b }));
  const cv = el('canvas', { width: 420, height: 400 });

  function draw() {
    templates.menu(cv.getContext('2d'), 420, 400, 0, { ...live });
    box.cms.replaceChildren(cv);
    box.pos.replaceChildren(
      head(last ? 'Bill, token ' + last.token : 'Ready to bill', last ? last.pay : ''),
      ...(last ? [...last.lines.slice(0, 3).map((l) => row(`${l.qty} × ${l.name}`, inr(l.qty * l.price))), row('GST 5%', inr(last.gst)), row('Paid', inr(last.total), 'l tot')] : [row('Waiting for an order', '')]),
      row('Sales today', inr(sales)),
      ...(last ? [] : [head('Earlier', ''), row('Token 30, UPI', inr(546)), row('Token 29, card', inr(294)), row('Token 28, UPI', inr(735))]),
    );
    box.erp.replaceChildren(
      head('Stock', po ? 'Order sent' : ''),
      ...MENU.slice(0, 5).flatMap((m) => {
        const b = el('div', { className: 'bar' + (stock[m.id] < 4 ? ' low' : '') }, el('i'));
        b.firstChild.style.width = (stock[m.id] / full[m.id]) * 100 + '%';
        return [row(m.name, String(stock[m.id])), b];
      }),
    );
    box.crm.replaceChildren(head('Customers', String(1240 + people.length)), ...people.slice(0, 3).map((p) => row(`${p.n}, visit ${p.v}`, inr(p.s))), head('To do', ''), ...feed.slice(0, 2).map((f) => row(f, '')));
  }
  const hit = (id, wait) => setTimeout(() => {
    draw();
    card[id].classList.add('hit');
    box[id].classList.add('new');
    setTimeout(() => (card[id].classList.remove('hit'), box[id].classList.remove('new')), 650);
  }, wait);

  function order(o) {
    last = o;
    sales += o.total;
    for (const l of o.lines) stock[l.id] = Math.max(0, stock[l.id] - l.qty);
    const p = people.find((x) => x.n === PEOPLE[token % PEOPLE.length]) || { n: PEOPLE[token % PEOPLE.length], v: 0, s: 0 };
    if (!people.includes(p)) people.unshift(p);
    else people.unshift(...people.splice(people.indexOf(p), 1));
    p.v++;
    p.s += o.total;
    feed.unshift(`Ask ${p.n.split(' ')[0]} how it was, tomorrow`);
    const out = new Set(MENU.filter((m) => !stock[m.id]).map((m) => m.id));
    if (Object.values(stock).some((n) => n < 4) && !po) {
      po = setTimeout(() => {
        Object.assign(stock, full);
        po = null;
        setLive({ soldOut: new Set() });
        draw();
      }, 14000);
    }
    hit('pos', 0);
    hit('erp', 420);
    hit('crm', 840);
    setTimeout(() => setLive({ soldOut: out }), 1200);
    hit('cms', 1260);
    token++;
  }
  const make = (label, pairs) => {
    $('orders').append(el('button', { type: 'button', className: 'btn', textContent: label, onclick: () => {
      const lines = pairs.map(([id, qty]) => ({ ...MENU.find((m) => m.id === id), qty: Math.min(qty, stock[id]) })).filter((l) => l.qty);
      if (!lines.length) return;
      const sub = lines.reduce((s, l) => s + l.qty * l.price, 0);
      order({ lines, sub, gst: sub * GST, total: sub * (1 + GST), pay: 'UPI', token });
    } }));
  };
  make('Order two iced lattes', [['latte', 2]]);
  make('Burger and fries', [['burger', 1], ['fries', 1]]);
  make('Buy every thali left', [['thali', 99]]);
  addEventListener('bl:order', (e) => order(e.detail));
  onLive((l, p) => ('brand' in p || 'colour' in p) && draw());
  draw();
  return { feed, lead: (s) => (feed.unshift(s), hit('crm', 0)) };
}
