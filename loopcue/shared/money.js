// Money helpers. Amounts are integer paise; display uses Indian digit grouping (1,23,456.00).

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

// 12345600 -> "1,23,456.00"
export function formatAmount(paise, { decimals = 2 } = {}) {
  const v = Number(paise || 0) / 100;
  return decimals ? inr.format(v) : inr0.format(v);
}

// 12345600 -> "₹1,23,456.00" (other currencies get their code as a prefix)
export function formatMoney(paise, currency = 'INR', opts) {
  const s = formatAmount(paise, opts);
  return currency === 'INR' ? `₹${s}` : `${currency} ${s}`;
}

// "1,23,456.50" or 123456.5 -> 12345650
export function toPaise(v) {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/[₹,\s]/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

// Invoice arithmetic: subtotal from the price basis, each tax line rounded to the paisa.
export function computeInvoice({ unitPricePaise, pricingBasis, screenQuantity, taxes = [] }) {
  const qty = pricingBasis === 'per_screen' ? Math.max(1, screenQuantity) : 1;
  const subtotal = unitPricePaise * qty;
  const lines = taxes.map((t) => ({
    name: t.name,
    rate: Number(t.rate),
    amount_paise: Math.round((subtotal * Number(t.rate)) / 100),
  }));
  const total = subtotal + lines.reduce((s, l) => s + l.amount_paise, 0);
  return { quantity: qty, subtotal_paise: subtotal, taxes: lines, total_paise: total };
}
