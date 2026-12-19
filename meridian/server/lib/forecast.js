// Forecasting: statistical forecasts of a monthly series (linear trend, Holt's trend,
// Holt-Winters seasonal) with automatic model choice by back-testing, and a
// driver-based scenario model for revenue, costs, cash and runway.

const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);

// Least-squares straight line through the series, projected h steps ahead.
export function linear(y, h) {
  const n = y.length;
  const xs = y.map((_, i) => i);
  const mx = mean(xs);
  const my = mean(y);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (y[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den ? num / den : 0;
  const icept = my - slope * mx;
  const fitted = xs.map((x) => icept + slope * x);
  const forecast = Array.from({ length: h }, (_, i) => icept + slope * (n + i));
  return { fitted, forecast };
}

// Holt's linear trend (double exponential smoothing).
export function holt(y, h, alpha, beta) {
  let level = y[0];
  let trend = y.length > 1 ? y[1] - y[0] : 0;
  const fitted = [y[0]];
  for (let t = 1; t < y.length; t++) {
    fitted.push(level + trend);
    const prevLevel = level;
    level = alpha * y[t] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }
  const forecast = Array.from({ length: h }, (_, i) => level + (i + 1) * trend);
  return { fitted, forecast };
}

// Additive Holt-Winters with season length m. Needs at least two full seasons.
export function holtWinters(y, h, m, alpha, beta, gamma) {
  const seasons = Math.floor(y.length / m);
  const seasonAvg = Array.from({ length: seasons }, (_, s) => mean(y.slice(s * m, s * m + m)));
  const season = Array.from({ length: m }, (_, i) => mean(Array.from({ length: seasons }, (_, s) => y[s * m + i] - seasonAvg[s])));
  let level = seasonAvg[0];
  let trend = (seasonAvg[seasons - 1] - seasonAvg[0]) / ((seasons - 1) * m || 1);
  const fitted = [];
  for (let t = 0; t < y.length; t++) {
    const s = season[t % m];
    fitted.push(level + trend + s);
    const prevLevel = level;
    level = alpha * (y[t] - s) + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    season[t % m] = gamma * (y[t] - level) + (1 - gamma) * s;
  }
  const forecast = Array.from({ length: h }, (_, i) => level + (i + 1) * trend + season[(y.length + i) % m]);
  return { fitted, forecast };
}

const GRID = [0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
const sse = (y, f, from = 1) => y.slice(from).reduce((s, v, i) => s + (v - f[i + from]) ** 2, 0);

// Fits one method's smoothing parameters by grid search on in-sample one-step error.
function fit(method, y, h, m) {
  if (method === 'linear') return { ...linear(y, h), params: {} };
  let best = null;
  for (const a of GRID)
    for (const b of GRID) {
      if (method === 'holt') {
        const r = holt(y, h, a, b);
        const e = sse(y, r.fitted);
        if (!best || e < best.e) best = { ...r, e, params: { alpha: a, beta: b } };
      } else {
        for (const g of [0.1, 0.3, 0.5]) {
          const r = holtWinters(y, h, m, a, b, g);
          const e = sse(y, r.fitted, m);
          if (!best || e < best.e) best = { ...r, e, params: { alpha: a, beta: b, gamma: g } };
        }
      }
    }
  return best;
}

// Mean absolute percentage error of a method when it forecasts the last `hold` points.
function backtest(method, y, m, hold) {
  const train = y.slice(0, y.length - hold);
  if (method === 'seasonal' && train.length < 2 * m) return Infinity;
  const r = fit(method, train, hold, m);
  const actual = y.slice(-hold);
  return mean(actual.map((v, i) => (v ? Math.abs((v - r.forecast[i]) / v) : 0))) * 100;
}

export const METHODS = {
  auto: 'Best fit (chosen by back-test)',
  seasonal: 'Seasonal trend (Holt-Winters)',
  holt: 'Smoothed trend (Holt)',
  linear: 'Straight-line trend',
};

// Forecasts a series h steps ahead. Returns the method used, its back-test error,
// and each forecast point with an 80% interval that widens with the horizon.
export function forecastSeries(y, h, { method = 'auto', season = 12, nonNegative = true } = {}) {
  if (y.length < 4) throw new Error('At least 4 periods of history are needed to forecast.');
  const hold = Math.min(6, Math.max(2, Math.floor(y.length / 5)));
  const candidates = ['linear', 'holt'];
  if (y.length >= 2 * season + hold) candidates.push('seasonal');
  const errors = Object.fromEntries(candidates.map((c) => [c, backtest(c, y, season, hold)]));
  const chosen = method === 'auto' ? candidates.reduce((a, b) => (errors[b] < errors[a] ? b : a)) : method;
  if (chosen === 'seasonal' && y.length < 2 * season) throw new Error('The seasonal method needs two full years of history.');
  const r = fit(chosen, y, h, season);
  const from = chosen === 'seasonal' ? season : 1;
  const resid = y.slice(from).map((v, i) => v - r.fitted[i + from]);
  const sd = Math.sqrt(mean(resid.map((e) => e * e)));
  const clamp = (v) => (nonNegative ? Math.max(0, v) : v);
  return {
    method: chosen,
    methodLabel: METHODS[chosen],
    mape: Math.round((errors[chosen] ?? backtest(chosen, y, season, hold)) * 10) / 10,
    errors,
    params: r.params,
    fitted: r.fitted,
    points: r.forecast.map((v, i) => {
      const band = 1.2816 * sd * Math.sqrt(i + 1);
      return { value: clamp(v), low: clamp(v - band), high: clamp(v + band) };
    }),
  };
}

// Driver-based plan: month-by-month revenue, costs, EBITDA and cash for `months` months.
// All rates are percentages; growth and cost growth are per month.
export function runScenario(p) {
  const months = Math.max(1, Math.min(60, Math.round(p.months ?? 24)));
  const out = [];
  let revenue = p.startRevenue * (1 + (p.priceChange || 0) / 100);
  let opex = p.startOpex;
  let cash = p.startCash;
  let headcount = p.startHeadcount ?? 0;
  let runwayEndsMonth = null;
  let breakevenMonth = null;
  let cumulativeBurn = 0;
  for (let i = 1; i <= months; i++) {
    const growth = (p.revenueGrowth || 0) - (p.churnShock || 0);
    revenue = Math.max(0, revenue * (1 + growth / 100));
    opex = opex * (1 + (p.opexGrowth || 0) / 100);
    headcount += p.hiresPerMonth || 0;
    const hiringCost = (p.hiresPerMonth || 0) * i * (p.costPerHire || 0);
    const cogs = revenue * (1 - (p.grossMargin ?? 70) / 100);
    const totalOpex = opex + hiringCost + (p.extraMonthlySpend || 0);
    const ebitda = revenue - cogs - totalOpex;
    const raise = p.fundraiseMonth === i ? p.fundraiseAmount || 0 : 0;
    cash = cash + ebitda + raise;
    if (ebitda < 0) cumulativeBurn += -ebitda;
    if (breakevenMonth == null && ebitda >= 0) breakevenMonth = i;
    if (runwayEndsMonth == null && cash < 0) runwayEndsMonth = i;
    out.push({ month: i, revenue, cogs, opex: totalOpex, ebitda, cash, headcount, raise });
  }
  const last = out[out.length - 1];
  return {
    months: out,
    summary: {
      endingRevenueMonthly: last.revenue,
      endingRunRate: last.revenue * 12,
      endingCash: last.cash,
      endingHeadcount: last.headcount,
      totalRevenue: out.reduce((s, m) => s + m.revenue, 0),
      cumulativeBurn,
      breakevenMonth,
      runwayEndsMonth,
    },
  };
}
