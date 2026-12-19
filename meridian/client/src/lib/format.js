// Number and date formatting in the company's currency and locale (matches the server).
let company = { currency: 'INR', locale: 'en-IN' };
export const setCompanyFormat = (c) => {
  if (c) company = c;
};

const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SGD: 'S$', AUD: 'A$', CAD: 'C$', JPY: '¥' };
export const currencySymbol = () => SYMBOLS[company.currency] ?? `${company.currency} `;

export function money(v, { compact = true, decimals } = {}) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  v = Number(v);
  const sym = currencySymbol();
  const sign = v < 0 ? '-' : '';
  const a = Math.abs(v);
  if (!compact) return `${sign}${sym}${a.toLocaleString(company.locale, { maximumFractionDigits: 0 })}`;
  if (company.currency === 'INR') {
    if (a >= 1e7) return `${sign}${sym}${(a / 1e7).toFixed(decimals ?? 2)} Cr`;
    if (a >= 1e5) return `${sign}${sym}${(a / 1e5).toFixed(decimals ?? 1)} L`;
    if (a >= 1e3) return `${sign}${sym}${(a / 1e3).toFixed(decimals ?? 1)}K`;
    return `${sign}${sym}${a.toFixed(0)}`;
  }
  if (a >= 1e9) return `${sign}${sym}${(a / 1e9).toFixed(decimals ?? 2)}B`;
  if (a >= 1e6) return `${sign}${sym}${(a / 1e6).toFixed(decimals ?? 2)}M`;
  if (a >= 1e3) return `${sign}${sym}${(a / 1e3).toFixed(decimals ?? 1)}K`;
  return `${sign}${sym}${a.toFixed(0)}`;
}

export const int = (v) => (v == null ? '—' : Math.round(v).toLocaleString(company.locale));
export const pct = (v, d = 1) => (v == null ? '—' : `${Number(v).toFixed(d)}%`);
export const months = (v) => (v == null ? 'n/a' : v >= 120 ? '10+ yrs' : `${Number(v).toFixed(1)} mo`);
export const ratio = (v) => (v == null ? '—' : `${Number(v).toFixed(1)}x`);
export const signed = (v, d = 1) => (v == null ? '—' : `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}%`);

export function metric(v, fmt) {
  if (fmt === 'money') return money(v);
  if (fmt === 'pct') return pct(v);
  if (fmt === 'months') return months(v);
  if (fmt === 'ratio') return ratio(v);
  return int(v);
}

export const METRICS = {
  revenue: { label: 'Revenue', format: 'money', good: 'up' },
  grossProfit: { label: 'Gross profit', format: 'money', good: 'up' },
  grossMargin: { label: 'Gross margin', format: 'pct', good: 'up' },
  opex: { label: 'Operating expenses', format: 'money', good: 'down' },
  ebitda: { label: 'EBITDA', format: 'money', good: 'up' },
  ebitdaMargin: { label: 'EBITDA margin', format: 'pct', good: 'up' },
  cash: { label: 'Cash balance', format: 'money', good: 'up' },
  netBurnMonthly: { label: 'Net burn / month', format: 'money', good: 'down' },
  runwayMonths: { label: 'Runway', format: 'months', good: 'up' },
  customers: { label: 'Customers', format: 'int', good: 'up' },
  newCustomers: { label: 'New customers', format: 'int', good: 'up' },
  churnRateMonthly: { label: 'Monthly churn', format: 'pct', good: 'down' },
  leads: { label: 'Leads', format: 'int', good: 'up' },
  leadConversion: { label: 'Lead conversion', format: 'pct', good: 'up' },
  arpaMonthly: { label: 'ARPA / month', format: 'money', good: 'up' },
  cac: { label: 'CAC', format: 'money', good: 'down' },
  ltv: { label: 'LTV', format: 'money', good: 'up' },
  ltvToCac: { label: 'LTV : CAC', format: 'ratio', good: 'up' },
  cacPaybackMonths: { label: 'CAC payback', format: 'months', good: 'down' },
  headcount: { label: 'Headcount', format: 'int', good: 'flat' },
  revenuePerEmployeeAnnual: { label: 'Revenue / employee (yr)', format: 'money', good: 'up' },
  annualRunRate: { label: 'Annual run rate', format: 'money', good: 'up' },
  payroll: { label: 'Payroll', format: 'money', good: 'down' },
  marketing: { label: 'Sales & marketing', format: 'money', good: 'down' },
  technology: { label: 'Technology & R&D', format: 'money', good: 'down' },
  operations: { label: 'Operations & admin', format: 'money', good: 'down' },
  cogs: { label: 'Cost of revenue', format: 'money', good: 'down' },
};

// Whether a % change in a metric is good news (true), bad (false) or neutral (null).
export function goodChange(key, change) {
  const dir = METRICS[key]?.good;
  if (change == null || !dir || dir === 'flat' || Math.abs(change) < 0.05) return null;
  return dir === 'up' ? change > 0 : change < 0;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (s) => (s ? `${Number(s.slice(8, 10))} ${MONTHS[Number(s.slice(5, 7)) - 1]}${s.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${s.slice(0, 4)}` : ''}` : '');
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export function relativeDue(s) {
  if (!s) return '';
  const days = Math.round((new Date(`${s}T00:00:00`) - new Date(`${todayIso()}T00:00:00`)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${-days} days overdue`;
  if (days < 7) return `In ${days} days`;
  return shortDate(s);
}

// True when a monthly row covers fewer days than its calendar month (a month in progress).
export function monthIsPartial(row) {
  if (!row?.from) return false;
  const [y, m] = row.from.split('-').map(Number);
  return row.days < new Date(y, m, 0).getDate();
}
