// What the search box can open besides people, jobs and policies: every page, and the everyday
// tasks inside them. `words` are other things people type for the same task.
const HR = ['admin', 'hr'];
const TEAM = ['admin', 'hr', 'manager'];

// Extra search words per page; the pages themselves come from the side menu.
const PAGE_WORDS = {
  '/': 'home overview start',
  '/approvals': 'pending requests approve reject waiting',
  '/my': 'self service my requests',
  '/hiring': 'recruitment jobs candidates interviews offers pipeline',
  '/screener': 'cv resumes screening match shortlist',
  '/employees': 'people staff team directory colleagues contacts phone',
  '/documents': 'files letters aadhaar pan offer letter upload',
  '/leave': 'holiday time off vacation absence policy',
  '/calendar': 'public holidays festivals weekly off',
  '/payroll': 'salary payslips run bank transfer',
  '/performance': 'reviews goals appraisal rating feedback',
  '/training': 'courses learning workshops certificate',
  '/attendance': 'check in out register late present absent',
  '/posh': 'harassment complaint committee icc',
  '/resignation': 'exit notice offboarding leaving',
  '/reports': 'analytics headcount attrition export charts',
  '/settings': 'configuration company rules',
};

// `needs` hides a task that doesn't apply: 'employee' (has an employee record), 'alerts', 'app'
// or 'projects'. `run` names a dialog or action of the app shell; the rest open a link.
const TASKS = [
  // For everyone
  {
    title: 'Apply for leave',
    to: '/leave?do=apply',
    needs: 'employee',
    words: 'request take day off sick casual earned vacation holiday work from home wfh',
  },
  {
    title: 'My payslips',
    to: '/my?tab=payslips',
    needs: 'employee',
    words: 'salary slip pay download pdf wages',
  },
  { title: 'My leave balance', to: '/leave', needs: 'employee', words: 'days left remaining' },
  {
    title: 'Claim an expense',
    to: '/my?do=claim',
    needs: 'employee',
    words: 'reimbursement bill travel cab refund money',
  },
  {
    title: 'Ask HR a question',
    to: '/my?do=request',
    needs: 'employee',
    words: 'raise request helpdesk support ticket help letter',
  },
  {
    title: 'My requests',
    to: '/my?tab=requests',
    needs: 'employee',
    words: 'helpdesk status tickets',
  },
  {
    title: 'Update my profile',
    to: '/my?do=profile',
    needs: 'employee',
    words: 'edit phone address bank emergency contact photo details',
  },
  {
    title: 'Check in or out',
    to: '/attendance',
    needs: 'employee',
    words: 'sign punch clock mark attendance',
  },
  {
    title: 'Raise a POSH concern',
    to: '/posh?raise=1',
    words: 'harassment complaint report confidential',
  },
  { title: 'Change password', run: 'password', words: 'reset login security' },
  {
    title: 'Fingerprint check-in',
    run: 'passkey',
    needs: 'employee',
    words: 'face id passkey biometric',
  },
  {
    title: 'Alerts',
    run: 'alerts',
    needs: 'alerts',
    words: 'notifications phone email push turn on off',
  },
  {
    title: 'Get the mobile app',
    run: 'getapp',
    needs: 'app',
    words: 'install phone android iphone download',
  },
  {
    title: 'Open BrainADZ Projects',
    run: 'projects',
    needs: 'projects',
    words: 'project management tasks',
  },
  { title: 'Sign out', run: 'signout', words: 'log out logout exit' },
  // Managers and HR
  { title: 'Who is on leave', to: '/leave', roles: TEAM, words: 'today away absent team' },
  { title: 'Approve leave', to: '/approvals', roles: TEAM, words: 'pending requests reject' },
  {
    title: 'Monthly attendance register',
    to: '/attendance?tab=month',
    roles: TEAM,
    words: 'month export excel days',
  },
  {
    title: 'Short hours',
    to: '/attendance?tab=short',
    roles: TEAM,
    words: 'less hours explanation',
  },
  // HR
  {
    title: 'Add an employee',
    to: '/employees?do=add',
    roles: HR,
    words: 'new joiner hire onboard create person staff',
  },
  {
    title: 'Helpdesk requests',
    to: '/employees?tab=requests',
    roles: HR,
    words: 'questions tickets support',
  },
  {
    title: 'Post a job',
    to: '/hiring?do=job',
    roles: HR,
    words: 'new opening position vacancy requisition create',
  },
  {
    title: 'Upload a document',
    to: '/documents?do=upload',
    words: 'file letter scan aadhaar pan certificate',
  },
  { title: 'Run payroll', to: '/payroll', roles: HR, words: 'process salary month' },
  { title: 'Add a holiday', to: '/calendar?do=add', roles: HR, words: 'new public festival' },
  {
    title: 'New training course',
    to: '/training?do=new',
    roles: HR,
    words: 'create workshop learning',
  },
  {
    title: 'New review cycle',
    to: '/performance?do=cycle',
    roles: HR,
    words: 'start appraisal performance',
  },
  {
    title: 'Post a notice',
    to: '/?do=notice',
    roles: HR,
    words: 'announcement news message everyone',
  },
  {
    title: 'Users and roles',
    to: '/settings?tab=users',
    roles: HR,
    words: 'login access reset password permission',
  },
  {
    title: 'Office locations',
    to: '/settings?tab=offices',
    roles: HR,
    words: 'geofence map address branch',
  },
  {
    title: 'Leave types and quotas',
    to: '/settings?tab=leave',
    roles: HR,
    words: 'policy days allowance',
  },
  {
    title: 'Payroll rules',
    to: '/settings?tab=payroll',
    roles: HR,
    words: 'pf esi tax pt tds deductions',
  },
  {
    title: 'Departments and verticals',
    to: '/settings?tab=org',
    roles: HR,
    words: 'organisation organization designation',
  },
  {
    title: 'Email alert settings',
    to: '/settings?tab=mail',
    roles: ['admin'],
    needs: 'alerts',
    words: 'mail account smtp gmail outlook',
  },
  {
    title: 'Audit log',
    to: '/settings?tab=audit',
    roles: ['admin'],
    words: 'history changes who did',
  },
];

// Everything this person can open: the pages in their menu, then the tasks for their role.
export function commandsFor({ items, role, has }) {
  return [
    ...items.map((n) => ({ title: n.label, to: n.to, words: PAGE_WORDS[n.to] || '', page: true })),
    ...TASKS.filter((t) => (!t.roles || t.roles.includes(role)) && (!t.needs || has[t.needs])),
  ];
}

// Shown before anything is typed.
const SUGGESTED = ['Apply for leave', 'My payslips', 'Claim an expense', 'Ask HR a question'];
const SUGGESTED_HR = ['Add an employee', 'Post a job', 'Approve leave', 'Apply for leave'];
export const suggestions = (commands, role) =>
  (HR.includes(role) ? SUGGESTED_HR : SUGGESTED)
    .map((t) => commands.find((c) => c.title === t))
    .filter(Boolean);

const split = (s) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
// Words that say nothing about what is wanted, as in "how do I apply for leave".
const FILLER = new Set(
  'a an the to for of in on my me i how do can want need see show view open go please is'.split(
    ' ',
  ),
);

// Whether two words differ by one letter: wrong, missing, extra, or two swapped.
function nearly(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return (
    x.slice(1) === y.slice(1) ||
    x === y.slice(1) ||
    x.slice(1) === y ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}
// How well a typed word fits one of the words: 3 the same, 2 its start, 1 a typo, 0 not at all.
const fit = (typed, words) =>
  Math.max(
    0,
    ...words.map((w) => {
      if (w === typed) return 3;
      if (w.startsWith(typed)) return 2;
      const starts = [0, 1].map((n) => w.slice(0, typed.length + n)); // the word may be unfinished
      return typed.length >= 4 && [w, ...starts].some((x) => nearly(typed, x)) ? 1 : 0;
    }),
  );

// The commands every typed word fits, best first; words in the title count more.
export function findCommands(commands, query, max = 5) {
  const all = split(query);
  const typed = all.some((w) => !FILLER.has(w)) ? all.filter((w) => !FILLER.has(w)) : all;
  if (!typed.length) return [];
  return commands
    .map((c, order) => {
      const title = split(c.title);
      const words = split(c.words);
      let score = 0;
      for (const w of typed) {
        const inTitle = fit(w, title);
        const best = Math.max(inTitle * 3, fit(w, words));
        if (!best) return null;
        score += best;
      }
      // Of equal fits, the shorter title is the closer one
      return { c, score: score / typed.length - title.length / 10, order };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, max)
    .map((x) => x.c);
}
