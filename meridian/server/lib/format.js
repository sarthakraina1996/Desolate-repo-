// Number formatting for reports, PDFs and assistant answers, in the company's currency
// and locale. Indian rupees use lakh / crore; other currencies use K / M / B.

export function makeFormat(company = {}) {
  const currency = company.currency || 'INR';
  const locale = company.locale || 'en-IN';
  const symbol = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SGD: 'S$', AUD: 'A$', CAD: 'C$', JPY: '¥' }[currency] ?? `${currency} `;

  function money(v, { compact = true, decimals } = {}) {
    if (v == null || !Number.isFinite(v)) return '—';
    const sign = v < 0 ? '-' : '';
    const a = Math.abs(v);
    if (!compact) return `${sign}${symbol}${a.toLocaleString(locale, { maximumFractionDigits: 0 })}`;
    if (currency === 'INR') {
      if (a >= 1e7) return `${sign}${symbol}${(a / 1e7).toFixed(decimals ?? 2)} Cr`;
      if (a >= 1e5) return `${sign}${symbol}${(a / 1e5).toFixed(decimals ?? 1)} L`;
      if (a >= 1e3) return `${sign}${symbol}${(a / 1e3).toFixed(decimals ?? 1)}K`;
      return `${sign}${symbol}${a.toFixed(0)}`;
    }
    if (a >= 1e9) return `${sign}${symbol}${(a / 1e9).toFixed(decimals ?? 2)}B`;
    if (a >= 1e6) return `${sign}${symbol}${(a / 1e6).toFixed(decimals ?? 2)}M`;
    if (a >= 1e3) return `${sign}${symbol}${(a / 1e3).toFixed(decimals ?? 1)}K`;
    return `${sign}${symbol}${a.toFixed(0)}`;
  }

  const int = (v) => (v == null ? '—' : Math.round(v).toLocaleString(locale));
  const pct = (v, d = 1) => (v == null ? '—' : `${v.toFixed(d)}%`);
  const months = (v) => (v == null ? 'n/a' : v >= 120 ? '10+ yrs' : `${v.toFixed(1)} mo`);
  const ratio = (v) => (v == null ? '—' : `${v.toFixed(1)}x`);

  function metric(v, fmt) {
    if (fmt === 'money') return money(v);
    if (fmt === 'pct') return pct(v);
    if (fmt === 'months') return months(v);
    if (fmt === 'ratio') return ratio(v);
    return int(v);
  }

  return { money, int, pct, months, ratio, metric, symbol, currency, locale };
}

export const signed = (v, d = 1) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
