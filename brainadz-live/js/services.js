// Custom software: eleven services, what each one is for and what the client gets.
import { $, el } from './ui.js';

const LIST = [
  ['Software development', 'Custom software for operations, internal teams, dashboards and connected business processes.', 'Your team runs the day on spreadsheets and phone calls.', ['A working first version you can try early', 'Training for the people who use it', 'Fixes and updates after launch']],
  ['Mobile app development', 'Android, iOS and cross-platform apps, with the server and the admin screens behind them.', 'Customers or field staff need your service in their pocket.', ['The app in both stores', 'An admin panel for your team', 'Links to the systems you already have']],
  ['Application modernisation', 'A better interface, cleaner code and a move to the cloud for software you already depend on.', 'The old system still works, but nobody dares to change it.', ['A plan of what to keep and what to replace', 'Upgrades in stages, without stopping work', 'Your old data carried over']],
  ['Web app development', 'Portals and dashboards that open in any browser, on any device.', 'Clients keep asking for the same reports by email.', ['A portal with logins and roles', 'Live figures from your own data', 'Pages that work on phones']],
  ['Enterprise software', 'Platforms for several teams, with roles, approvals and reports in one place.', 'Each department has its own tool and none of them agree.', ['One set of records for every team', 'Approvals that follow your rules', 'Reports for managers']],
  ['API integration', 'CRM, ERP, payments, delivery and other services passing data to each other safely.', 'Someone types the same order into two systems.', ['Systems that update each other', 'A log of what was sent and when', 'Alerts when something fails']],
  ['CRM development', 'Leads, follow-ups, sales stages, customer history and reminders.', 'Enquiries go cold because nobody called back.', ['Every lead in one list', 'Reminders for the right person', 'A clear view of this month’s sales']],
  ['ERP development', 'Sales, purchase, stock, accounts and approvals connected from day to day.', 'Stock on paper and stock on the shelf are different.', ['Stock that moves with every sale', 'Purchase and payment approvals', 'Accounts ready for your accountant']],
  ['UI/UX design', 'Research, user flows, clickable prototypes and a full design ready for developers.', 'People need training to use a screen that should be obvious.', ['A prototype you can click', 'Tests with real users', 'A design system for later work']],
  ['SaaS development', 'Products you sell by subscription: accounts, plans, billing and admin tools.', 'You have a product idea and want to sell it to many companies.', ['Sign-up, plans and billing', 'Separate space for each customer', 'Room for the first thousand users and the next']],
  ['Cloud consulting', 'Assessment, migration, security, cost control and ongoing support.', 'The server is in a cupboard and nobody knows its password.', ['A clear picture of what you run', 'A safe move, with a way back', 'Monthly costs you can predict']],
];

export function services() {
  const list = $('slist');
  if (!list) return null;
  const panel = el('div', { className: 'spanel', id: 'spanel' });
  const small = matchMedia('(max-width:900px)');
  let at = 0;
  function show(i) {
    at = i;
    const [n, what, when, get] = LIST[i];
    [...list.children].forEach((li, j) => li.firstChild.setAttribute('aria-expanded', String(j === i)));
    const ask = el('a', { className: 'btn', href: `index.html?ask=${encodeURIComponent(n)}#quote`, textContent: 'Enquire about this' });
    panel.replaceChildren(el('h3', { textContent: n }), el('p', { className: 'swhat', textContent: what }), el('p', { className: 'swhen' }, el('b', { textContent: 'Good time to call us' }), when), el('b', { className: 'sget', textContent: 'What you get' }), el('ul', {}, ...get.map((g) => el('li', { textContent: g }))), ask);
    place();
  }
  // beside the list on a wide window, under the chosen line on a phone
  const place = () => (small.matches ? list.children[at].append(panel) : list.after(panel));
  LIST.forEach(([n], i) => list.append(el('li', {}, el('button', { type: 'button', textContent: n, onclick: () => show(i) }))));
  small.addEventListener('change', place);
  const from = +new URLSearchParams(location.search).get('service');
  show(LIST[from] ? from : 0);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-service]');
    if (a) show(+a.dataset.service);
  }, true);
  return { show };
}
