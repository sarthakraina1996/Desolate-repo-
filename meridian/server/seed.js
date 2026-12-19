// Demo company: "Kestrel Analytics", a fictional Indian B2B AI-analytics company, with
// three years of daily figures up to yesterday, a budget, OKRs, initiatives, risks,
// decisions, competitors, a sales pipeline, tasks, meetings and company knowledge.
// Every name and number here is invented.
import { run, get, tx, BUSINESS_TABLES } from './db.js';
import { hashPassword } from './auth.js';
import { today, addDays, addMonths, monthStart, daysInMonth, monthKey, daysBetween, parse, fiscalYearOf, fyStartDate } from './lib/dates.js';

export const DEMO_PASSWORD = 'Meridian@2026';
export const DEMO_USERS = [
  { name: 'Aditi Rao', email: 'ceo@meridian.demo', title: 'Founder & CEO', role: 'owner' },
  { name: 'Kabir Shah', email: 'cfo@meridian.demo', title: 'Chief Financial Officer', role: 'executive' },
  { name: 'Meera Iyer', email: 'board@meridian.demo', title: 'Board Observer', role: 'viewer' },
];

// Small deterministic random generator so every demo looks the same.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEASON = { 1: 1.0, 2: 1.02, 3: 1.14, 4: 0.94, 5: 0.97, 6: 0.97, 7: 0.99, 8: 1.0, 9: 1.03, 10: 0.98, 11: 1.01, 12: 0.95 };

export function seedCompany() {
  run(
    `INSERT OR REPLACE INTO company (id, name, industry, stage, currency, locale, fy_start_month, hq, founded, mission, vision, business_model, customers, priorities, demo, updated_at)
     VALUES (1, ?, ?, ?, 'INR', 'en-IN', 4, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))`,
    'Kestrel Analytics (demo)',
    'B2B software - AI analytics for retail and consumer brands',
    'Series A, scaling (Series B planned 2027)',
    'Bengaluru, India',
    '2019',
    'Help consumer businesses make every pricing, stock and marketing decision with live data and AI.',
    'The decision layer for 10,000 consumer brands across India, the Gulf and South-East Asia by 2030.',
    'Annual SaaS subscriptions (about 80% of revenue) plus paid implementation and data services.',
    'Mid-market retailers and D2C brands with ₹50-1,000 Cr revenue, in India and the GCC.',
    '1. Win the mid-market in India and the GCC. 2. Become AI-first inside and in the product. 3. Reach EBITDA break-even by Q4 FY 2027-28 with 24+ months of runway. 4. Keep regretted attrition under 8%.',
  );
}

export function seedUsers() {
  for (const u of DEMO_USERS) {
    run('INSERT INTO users (name, email, title, role, password_hash) VALUES (?, ?, ?, ?, ?)', u.name, u.email, u.title, u.role, hashPassword(DEMO_PASSWORD));
  }
}

// Daily figures from three years ago to yesterday.
function seedDaily(end) {
  const r = rng(42);
  const noise = (amp) => 1 + (r() * 2 - 1) * amp;
  const start = monthStart(addMonths(end, -36));
  let customers = 148;
  let headcount = 61;
  let cash = 9.6e7;
  const raiseOn = addDays(monthStart(addMonths(end, -21)), 14);
  const stmt = (row) =>
    run(
      `INSERT INTO daily (date, revenue, cogs, payroll, marketing, technology, operations, leads, new_customers, churned_customers, financing, customers, headcount, cash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...row,
    );
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const t = daysBetween(start, d) / 30.4375; // months since start
    const dim = daysInMonth(d);
    const dow = parse(d).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const dayWeight = weekend ? 0.55 : 1.18; // ~22 weekdays + ~8 weekend days ≈ 30
    const month = Number(d.slice(5, 7));
    const monthlyRevenue = 1.12e7 * Math.pow(1.0325, t) * SEASON[month];
    const revenue = Math.round((monthlyRevenue / dim) * dayWeight * noise(0.14));
    const gm = 0.705 + Math.min(t, 36) * 0.0009; // gross margin creeps up from 70.5% to ~74%
    const cogs = Math.round(revenue * (1 - gm) * noise(0.06));
    if (r() < 2.25 / dim) headcount += 1; // about 2.2 hires a month
    if (r() < 0.45 / dim) headcount -= 1; // and some leavers
    const costPerHead = 1.08e5 * Math.pow(1.08, t / 12);
    const payroll = Math.round((headcount * costPerHead) / dim);
    const marketing = Math.round((monthlyRevenue * 0.19 * noise(0.25)) / dim);
    const technology = Math.round((1.7e6 * Math.pow(1.025, t) * noise(0.1)) / dim);
    const operations = Math.round((1.45e6 * Math.pow(1.02, t) * noise(0.12)) / dim);
    const newRate = (customers * 0.05) / dim;
    const churnRate = (customers * (t > 30 ? 0.021 : 0.018)) / dim;
    const leads = Math.max(0, Math.round(newRate * 9.5 * dayWeight * noise(0.4)));
    const newC = poisson(r, newRate * dayWeight);
    const churned = poisson(r, churnRate);
    customers += newC - churned;
    const financing = d === raiseOn ? 12e7 : 0;
    cash += revenue - cogs - payroll - marketing - technology - operations + financing;
    stmt([d, revenue, cogs, payroll, marketing, technology, operations, leads, newC, churned, financing, customers, headcount, Math.round(cash)]);
  }
}

function poisson(r, lambda) {
  let k = 0;
  let p = 1;
  const L = Math.exp(-lambda);
  do {
    k++;
    p *= r();
  } while (p > L);
  return k - 1;
}

// Monthly plan for the previous, current and next fiscal year: the trend plus a stretch.
function seedBudget(end) {
  const fy = fiscalYearOf(end, 4);
  const from = fyStartDate(fy - 1, 4);
  const start = monthStart(addMonths(end, -36));
  for (let m = from; m < fyStartDate(fy + 1, 4); m = addMonths(m, 1)) {
    const t = daysBetween(start, m) / 30.4375 + 0.5;
    const stretch = m >= fyStartDate(fy, 4) ? 1.055 : 1.03;
    const revenue = 1.12e7 * Math.pow(1.0325, t) * SEASON[Number(m.slice(5, 7))] * stretch;
    const heads = 61 + 1.8 * t;
    run(
      'INSERT INTO budget (month, revenue, cogs, payroll, marketing, technology, operations, new_customers) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      monthKey(m), Math.round(revenue), Math.round(revenue * 0.27), Math.round(heads * 1.08e5 * Math.pow(1.08, t / 12)),
      Math.round(revenue * 0.16), Math.round(1.7e6 * Math.pow(1.025, t)), Math.round(1.45e6 * Math.pow(1.02, t)),
      Math.round((148 * Math.pow(1.031, t)) * 0.05),
    );
  }
}

function seedKpis(end) {
  const r = rng(7);
  const list = [
    ['Net Promoter Score (NPS)', 'score', 'up', 50, 'Customers', 'Share of promoters minus detractors from the quarterly customer survey.', 41, 47, 2],
    ['Net revenue retention', 'percent', 'up', 115, 'Customers', 'Revenue this month from customers a year ago, as % of their revenue then.', 106, 111, 1.2],
    ['Employee NPS (eNPS)', 'score', 'up', 30, 'People', 'Pulse survey: would you recommend Kestrel as a place to work?', 18, 24, 3],
    ['Platform uptime', 'percent', 'up', 99.9, 'Product', 'Monthly availability of the customer platform.', 99.82, 99.93, 0.04],
    ['Workflows automated with AI', 'percent', 'up', 40, 'AI transformation', 'Share of mapped internal workflows run by AI agents with human review.', 9, 31, 1.5],
    ['Support resolution time (hours)', 'number', 'down', 9, 'Customers', 'Median hours from ticket to resolution.', 18, 12, 1],
  ];
  for (const [name, unit, direction, target, category, description, from, to, jitter] of list) {
    const id = run('INSERT INTO kpis (name, unit, direction, target, category, description) VALUES (?, ?, ?, ?, ?, ?)', name, unit, direction, target, category, description).lastInsertRowid;
    for (let w = 25; w >= 0; w--) {
      const date = addDays(end, -w * 7);
      const base = from + ((to - from) * (25 - w)) / 25;
      const v = Math.round((base + (r() * 2 - 1) * jitter) * 100) / 100;
      run('INSERT INTO kpi_values (kpi_id, date, value) VALUES (?, ?, ?)', id, date, unit === 'percent' && v > 100 && target <= 100 ? 99.99 : v);
    }
  }
}

function seedStrategy(end) {
  const fy = fiscalYearOf(end, 4);
  const q = Math.floor(((Number(end.slice(0, 4)) - fy) * 12 + Number(end.slice(5, 7)) - 4) / 3) + 1;
  const period = `Q${q} FY ${fy}-${String(fy + 1).slice(2)}`;
  const d = (n) => addDays(end, n);
  const objectives = [
    ['Win the mid-market in India and the GCC', 'Mid-market retailers are under-served by enterprise suites and outgrow spreadsheets. Own this segment before global players localise.', 'Aditi Rao', 'On track', [
      ['New ARR booked (₹ Cr)', 0, 6, 4.1, '₹ Cr'], ['New mid-market logos', 0, 25, 17, 'logos'], ['Win rate on qualified deals (%)', 22, 30, 26, '%']]],
    ['Become an AI-first company', 'AI changes what customers expect and what our team can do. Lead with AI in the product and run the company on it.', 'Rohan Verma (CTO)', 'At risk', [
      ['Internal workflows automated with AI (%)', 9, 40, 31, '%'], ['Customers live on Kestrel Copilot', 0, 100, 64, 'customers'], ['Median support resolution (hours)', 18, 9, 12, 'hours']]],
    ['Build a capital-efficient path to profitability', 'Reach EBITDA break-even by Q4 FY 2027-28 without another bridge round.', 'Kabir Shah (CFO)', 'On track', [
      ['Gross margin (%)', 71.5, 75, 73.6, '%'], ['Monthly net burn (₹ L)', 62, 40, 49, '₹ L'], ['Cloud cost per customer (₹ K/month)', 21, 15, 17.5, '₹ K']]],
    ['Be the best place to work in Indian B2B SaaS', 'Talent is our constraint. Keep the people who build the AI roadmap.', 'Neha Kapoor (CHRO)', 'On track', [
      ['eNPS', 18, 30, 24, 'score'], ['Regretted attrition, annualised (%)', 11, 8, 9.4, '%'], ['Managers through leadership programme', 0, 22, 15, 'managers']]],
  ];
  const objIds = [];
  for (const [title, description, owner, status, krs] of objectives) {
    const id = run('INSERT INTO objectives (title, description, owner, period, status) VALUES (?, ?, ?, ?, ?)', title, description, owner, period, status).lastInsertRowid;
    objIds.push(id);
    for (const [t, s, tg, c, u] of krs) run("INSERT INTO key_results (objective_id, title, start_value, target, current, unit, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))", id, t, s, tg, c, u);
  }
  const initiatives = [
    ['GCC expansion: Dubai sales office', 'Hire a country lead and two AEs, sign 3 reference customers, local data hosting.', 'Vikram Nair', 'Growth', 'On track', 'High', d(-120), d(75), 1.8e7, 0.9e7, 55, 0],
    ['Kestrel Copilot general availability', 'Natural-language analytics agent inside the product; usage-based AI add-on pricing.', 'Rohan Verma', 'Product & AI', 'At risk', 'High', d(-150), d(20), 2.4e7, 2.1e7, 78, 1],
    ['AI agents for internal operations', 'Agents for invoice matching, support triage, sales research and month-end close, with human review.', 'Kabir Shah', 'Product & AI', 'On track', 'High', d(-90), d(100), 0.6e7, 0.25e7, 45, 1],
    ['Pricing and packaging refresh', 'Move from seat-based to value-based tiers; add the Copilot add-on; annual price escalator.', 'Aditi Rao', 'Growth', 'On track', 'High', d(-60), d(40), 0.2e7, 0.08e7, 60, 0],
    ['Cloud cost optimisation', 'Reserved capacity, storage tiering and model routing to cut cost per customer 25%.', 'Rohan Verma', 'Efficiency', 'On track', 'Medium', d(-100), d(30), 0.3e7, 0.2e7, 70, 2],
    ['Series B readiness', 'Data room, audited FY financials, board pack, investor pipeline of 25 funds.', 'Kabir Shah', 'Capital', 'Not started', 'High', d(30), d(210), 0.4e7, 0, 0, 2],
    ['Leadership programme for first-time managers', 'Six-month cohort: coaching, feedback, hiring and performance conversations.', 'Neha Kapoor', 'People', 'On track', 'Medium', d(-80), d(90), 0.35e7, 0.18e7, 50, 3],
    ['SOC 2 Type II and DPDP compliance', 'Close audit gaps; consent and data-retention flows for India\'s DPDP Act.', 'Ananya Das', 'Governance', 'Off track', 'High', d(-140), d(-5), 0.5e7, 0.46e7, 82, null],
    ['Customer success playbook for top 50 accounts', 'Quarterly business reviews, health scores and expansion plays.', 'Vikram Nair', 'Growth', 'Done', 'Medium', d(-200), d(-30), 0.1e7, 0.09e7, 100, 0],
  ];
  for (const [title, desc, owner, pillar, status, priority, s, due, budget, spent, progress, obj] of initiatives) {
    run(
      "INSERT INTO initiatives (title, description, owner, pillar, status, priority, start_date, due_date, budget, spent, progress, objective_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))",
      title, desc, owner, pillar, status, priority, s, due, budget, spent, progress, obj == null ? null : objIds[obj],
    );
  }
  const risks = [
    ['AI-native competitors undercut pricing', 'Market', 'Well-funded AI-native start-ups offer analytics agents at 40-60% lower prices.', 4, 4, 'Aditi Rao', 'Ship Copilot GA; reprice on outcomes; lean into proprietary retail data and integrations.', 'Open'],
    ['Customer concentration in top 10 accounts', 'Financial', 'Top 10 customers are 31% of ARR; two renew next quarter.', 3, 4, 'Vikram Nair', 'Executive sponsors for top 10; multi-year renewals with price lock.', 'Mitigating'],
    ['Data breach or ransomware', 'Cyber security', 'We hold sales and pricing data for 400+ brands.', 2, 5, 'Ananya Das', 'SOC 2 Type II, red-team exercise, cyber insurance, tested backups.', 'Mitigating'],
    ['DPDP Act and EU AI Act compliance', 'Regulatory', 'India\'s DPDP rules and AI regulations affect consent, data residency and AI transparency.', 3, 4, 'Ananya Das', 'Consent manager, data processing agreements, AI model cards for Copilot.', 'Open'],
    ['Losing senior ML engineers', 'People', 'Global AI labs and GCC banks are hiring our best engineers at 2x pay.', 4, 3, 'Neha Kapoor', 'Retention grants, technical career track, interesting problems, remote flexibility.', 'Open'],
    ['Series B market tightens', 'Financial', 'Late-stage SaaS funding is selective; valuations tied to efficiency (Rule of 40).', 3, 4, 'Kabir Shah', 'Keep 24+ months runway; show improving burn multiple; start investor relationships early.', 'Open'],
    ['LLM provider cost or outage', 'Technology', 'Copilot depends on third-party foundation models.', 3, 3, 'Rohan Verma', 'Model routing across providers, caching, graceful degradation, cost alerts.', 'Mitigating'],
    ['INR / AED currency swings', 'Financial', 'GCC revenue in AED and USD cloud costs expose margins to FX.', 2, 2, 'Kabir Shah', 'Natural hedge via USD cloud costs; review hedging above ₹10 Cr exposure.', 'Accepted'],
    ['Key-person dependency on CEO for enterprise sales', 'Operational', 'CEO closes most deals above ₹1 Cr ARR.', 3, 3, 'Aditi Rao', 'Hire VP Enterprise Sales; document the enterprise playbook.', 'Open'],
  ];
  for (const [title, cat, desc, l, i, owner, mit, status] of risks) {
    run("INSERT INTO risks (title, category, description, likelihood, impact, owner, mitigation, status, review_date, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))", title, cat, desc, l, i, owner, mit, status, d(30));
  }
  const decisions = [
    [d(-170), 'Raise a ₹12 Cr Series A extension instead of a bridge loan', 'Runway was 9 months; debt would have restricted hiring.', 'Accept extension from existing investors at the Series A price.', 'Speed and no covenants; dilution of 4.8% acceptable.', 'Venture debt ₹10 Cr; cut burn 35%.', 'Kabir Shah', d(20), 'Runway extended to ~2 years.'],
    [d(-120), 'Enter the GCC through a Dubai office', 'Six inbound GCC retailers in two quarters; higher ACV (2.3x India).', 'Open Dubai office with a local country lead.', 'Strong pull, fast payback, English-speaking market.', 'Partner-only model; South-East Asia first.', 'Aditi Rao', d(60), ''],
    [d(-75), 'Price Copilot as a usage-based add-on', 'AI inference cost scales with usage; seat pricing would erode margin.', 'Usage-based add-on with a committed monthly minimum.', 'Aligns price with value and cost.', 'Include free in all plans; flat add-on.', 'Aditi Rao', d(45), ''],
    [d(-40), 'Hiring freeze on G&A roles; automate with AI agents first', 'G&A headcount grew faster than revenue.', 'Any new G&A role needs an automation review first.', 'Protect burn; AI agents handle repetitive work.', 'Hire as planned.', 'Kabir Shah', d(80), ''],
    [d(-12), 'Delay SOC 2 Type II audit window by 6 weeks', 'Two controls not ready; failing the audit would hurt enterprise deals.', 'Move audit window; add a contractor to close gaps.', 'Better to pass late than fail on time.', 'Proceed and accept exceptions.', 'Ananya Das', d(40), ''],
  ];
  for (const [date, title, context, decision, rationale, alternatives, owner, review, outcome] of decisions) {
    run('INSERT INTO decisions (date, title, context, decision, rationale, alternatives, owner, review_date, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', date, title, context, decision, rationale, alternatives, owner, review, outcome);
  }
  const swot = [
    ['S', 'Deep retail data model and 60+ pre-built connectors (POS, marketplaces, ERPs)'], ['S', 'Net revenue retention of ~111% and strong reference customers'], ['S', 'Gross margin above 73% and improving'], ['S', 'Founding team with retail domain expertise'],
    ['W', 'Enterprise sales depend on the CEO'], ['W', 'Brand awareness outside India is low'], ['W', 'Implementation takes 6-8 weeks (competitors: 2-3)'],
    ['O', 'GCC retailers digitising fast with large budgets'], ['O', 'AI agents let mid-market brands act on insights automatically'], ['O', 'ONDC and quick-commerce create new data sources'], ['O', 'Consolidation: legacy BI vendors are losing customers'],
    ['T', 'AI-native start-ups with aggressive pricing'], ['T', 'Big-tech suites bundling analytics for free'], ['T', 'Tighter late-stage funding market'], ['T', 'Data protection regulation increasing compliance cost'],
  ];
  for (const [k, t] of swot) run('INSERT INTO swot (kind, text) VALUES (?, ?)', k, t);
  const competitors = [
    ['Lumetric AI', 'lumetric.example', 'AI-native analytics start-up', 'Chat-first analytics agent for D2C brands', 'From $299/month, usage-based', 'Fast onboarding; great UX; heavy VC funding', 'Shallow retail data model; few offline retail connectors', 'Raised $40M Series B; launched in India last quarter', 5],
    ['Orbis Insights', 'orbis.example', 'Legacy enterprise BI', 'Enterprise BI suite with retail module', 'Enterprise licences ₹60L+/year', 'Brand trust with large enterprises; global partner network', 'Slow; expensive; 6-month implementations', 'Announced AI assistant (beta)', 3],
    ['Big-tech productivity suites', '', 'Bundled analytics', 'Free/bundled dashboards in office suites', 'Bundled', 'Distribution; zero marginal price', 'Generic; no retail depth', 'Bundling AI copilots into all business plans', 4],
    ['RetailPulse', 'retailpulse.example', 'Indian retail analytics', 'Store analytics for offline retail chains', '₹8-25L/year', 'Strong in tier-2 retail chains; low price', 'No e-commerce/D2C coverage; small product team', 'Partnered with a large POS provider', 3],
    ['In-house data teams', '', 'Build vs buy', 'Customers building on cloud warehouses', 'Team cost ₹1-3 Cr/year', 'Full control', 'Slow, costly, hard to hire for', 'More brands hiring data teams after funding', 2],
  ];
  for (const c of competitors) run("INSERT INTO competitors (name, website, segment, positioning, pricing, strengths, weaknesses, recent_moves, threat, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))", ...c);
  const deals = [
    ['Platform + Copilot', 'Zestra Fashion', 1.2e7, 'Negotiation', 75, 'Aditi Rao', d(12), 'Referral'],
    ['Annual platform', 'Gulf Home Retail (Dubai)', 2.1e7, 'Proposal', 50, 'Vikram Nair', d(35), 'Inbound'],
    ['Copilot add-on', 'Nimbus Foods', 0.38e7, 'Negotiation', 80, 'Sana Mirza', d(6), 'Expansion'],
    ['Platform', 'UrbanKraft D2C', 0.45e7, 'Qualified', 25, 'Sana Mirza', d(50), 'Outbound'],
    ['Platform (3 years)', 'Coastline Supermarkets', 3.4e7, 'Proposal', 45, 'Aditi Rao', d(60), 'Event'],
    ['Data services', 'Meadow Organics', 0.22e7, 'Won', 100, 'Rahul Bose', d(-10), 'Expansion'],
    ['Platform', 'Velvet Beauty Co', 0.6e7, 'Won', 100, 'Sana Mirza', d(-24), 'Inbound'],
    ['Platform', 'Peak Sportswear', 0.52e7, 'Lost', 0, 'Rahul Bose', d(-18), 'Outbound'],
    ['Platform + Copilot', 'Desert Rose Malls (Abu Dhabi)', 2.6e7, 'Qualified', 30, 'Vikram Nair', d(80), 'Partner'],
    ['Platform', 'Brightleaf Pharmacy', 0.8e7, 'Lead', 10, 'Rahul Bose', d(95), 'Inbound'],
    ['Copilot add-on', 'Spice Route Restaurants', 0.18e7, 'Proposal', 55, 'Sana Mirza', d(18), 'Expansion'],
    ['Platform', 'Northline Electronics', 1.1e7, 'Negotiation', 70, 'Vikram Nair', d(-3), 'Outbound'],
    ['Platform', 'Lotus Home Decor', 0.35e7, 'Lead', 10, 'Rahul Bose', d(70), 'Website'],
    ['Implementation', 'Harbor Grocers', 0.28e7, 'Won', 100, 'Rahul Bose', d(-40), 'Inbound'],
    ['Platform', 'Monsoon Apparel', 0.75e7, 'Lost', 0, 'Sana Mirza', d(-55), 'Event'],
    ['Platform (GCC)', 'Oasis Pharmacies (Riyadh)', 1.9e7, 'Lead', 10, 'Vikram Nair', d(120), 'Partner'],
  ];
  for (const [name, account, value, stage, prob, owner, close, source] of deals) run("INSERT INTO deals (name, account, value, stage, probability, owner, close_date, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))", name, account, value, stage, prob, owner, close, source);
  const meetings = [
    ['Quarterly board meeting', d(16), '10:00', 'Board, CEO, CFO', '1. Q3 performance vs plan\n2. Copilot GA status\n3. Series B timeline\n4. GCC expansion update', ''],
    ['Weekly leadership sync', d(-2), '09:30', 'Leadership team', 'Pipeline, hiring, Copilot launch, SOC 2', 'Copilot GA slips ~3 weeks due to latency issues. SOC 2 audit window moved. GCC: 2 deals in proposal.'],
    ['Copilot pricing review', d(3), '15:00', 'CEO, CTO, Head of Product, CFO', 'Usage tiers, minimum commit, margin at scale', ''],
    ['Leadership offsite: FY 2027-28 strategy', d(40), '09:00', 'Leadership team', 'Strategy review, AI roadmap, budget FY 2027-28', ''],
  ];
  const mIds = meetings.map((m) => run('INSERT INTO meetings (title, date, time, attendees, agenda, notes) VALUES (?, ?, ?, ?, ?, ?)', ...m).lastInsertRowid);
  const tasks = [
    ['Approve FY 2027-28 budget guidelines for all teams', d(5), 'High', 'To do', 'Aditi Rao', null],
    ['Review board deck draft with CFO', d(9), 'High', 'To do', 'Aditi Rao', mIds[0]],
    ['Call Zestra Fashion CEO to close the Copilot deal', d(2), 'High', 'In progress', 'Aditi Rao', null],
    ['Decide on VP Enterprise Sales shortlist', d(-1), 'High', 'To do', 'Aditi Rao', null],
    ['Unblock Copilot latency issue: daily stand-up with CTO', d(1), 'High', 'In progress', 'Rohan Verma', mIds[1]],
    ['Send monthly investor update', d(-3), 'Medium', 'To do', 'Aditi Rao', null],
    ['Sign Dubai office lease', d(14), 'Medium', 'To do', 'Vikram Nair', null],
    ['Prepare Series B investor long-list (25 funds)', d(25), 'Medium', 'To do', 'Kabir Shah', null],
    ['Close SOC 2 control gaps (access reviews, vendor risk)', d(20), 'High', 'In progress', 'Ananya Das', mIds[1]],
    ['Skip-level lunches with engineering', d(7), 'Low', 'To do', 'Aditi Rao', null],
    ['Approve Q4 marketing plan', d(-8), 'Medium', 'Done', 'Aditi Rao', null],
    ['Renewal call with Nimbus Foods', d(-6), 'Medium', 'Done', 'Vikram Nair', null],
  ];
  for (const [title, due, pr, st, owner, mid] of tasks) run("INSERT INTO tasks (title, due_date, priority, status, owner, meeting_id, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)", title, due, pr, st, owner, mid, st === 'Done' ? due : null);
  const knowledge = [
    ['Ideal customer profile (ICP)', 'Mid-market retailers and D2C brands with ₹50-1,000 Cr annual revenue, 10+ stores or ₹20 Cr+ online GMV, a data person or analyst in-house, and at least two of: POS, marketplace, ERP integrations. Best-fit verticals: fashion, beauty, grocery, consumer electronics. Average contract: ₹18 L ARR (India), ₹42 L ARR (GCC). Sales cycle: 45-90 days.', 'sales, customers'],
    ['Pricing policy', 'List prices: Growth ₹9 L/year, Scale ₹24 L/year, Enterprise from ₹60 L/year. Copilot add-on: usage-based, minimum ₹1.5 L/month. Discount limits: AE up to 10%, VP 20%, CEO above 20%. Multi-year deals: 7% annual escalator. Never discount implementation below cost.', 'pricing, sales'],
    ['Board and investor priorities', 'The board wants: (1) path to EBITDA break-even by Q4 FY 2027-28, (2) burn multiple under 1.5x, (3) Copilot attach rate above 30% of customers by end of FY, (4) GCC to be 20% of new ARR. Next board meeting is quarterly; board packs go out 7 days before.', 'board, investors'],
    ['Company values', 'Customer obsession, ownership, speed with quality, candour, and frugality. We write things down and decide with data.', 'culture'],
  ];
  for (const [title, body, tags] of knowledge) run('INSERT INTO knowledge (title, body, tags) VALUES (?, ?, ?)', title, body, tags);
}

// Loads the demo company into an empty database (users are created only if none exist).
export function seedDemo() {
  const end = addDays(today(), -1);
  tx(() => {
    seedCompany();
    if (!get('SELECT COUNT(*) AS n FROM users').n) seedUsers();
    seedDaily(end);
    seedBudget(end);
    seedKpis(end);
    seedStrategy(end);
  });
}

// Removes all business data (keeping users and the company profile).
export function clearBusinessData() {
  tx(() => {
    for (const t of BUSINESS_TABLES) run(`DELETE FROM ${t}`);
    run('UPDATE company SET demo = 0 WHERE id = 1');
  });
}

// Creates the company and first owner for a fresh install with no demo data.
export function seedEmpty({ email, password, name = 'Owner', companyName = 'My Company' }) {
  tx(() => {
    run("INSERT OR REPLACE INTO company (id, name, currency, locale, fy_start_month, demo, updated_at) VALUES (1, ?, 'INR', 'en-IN', 4, 0, datetime('now'))", companyName);
    run('INSERT INTO users (name, email, title, role, password_hash, must_change) VALUES (?, ?, ?, ?, ?, 1)', name, email, 'CEO', 'owner', hashPassword(password));
  });
}
