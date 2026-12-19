// Small SVG chart kit. Follows the house rules: one y-axis, thin marks, 2px lines,
// 4px rounded bar ends anchored to the baseline, recessive grid, hover tooltips and
// crosshairs, a legend for two or more series and a table view on every chart.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Table2, BarChart3 } from 'lucide-react';

// Categorical slots in fixed order; the CSS variables switch for dark mode.
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    setW(ref.current.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export function niceTicks(min, max, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    if (min === 0) return [0, 1];
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 0.5) || mag * 10;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v / step) * step);
  return out;
}

function Legend({ series }) {
  if (series.length < 2) return null;
  return (
    <div className="legend">
      {series.map((s, i) => (
        <span key={s.key} className="legend-item">
          <span className={`legend-swatch ${s.dashed ? 'dashed' : ''} ${s.type === 'band' ? 'band' : ''}`} style={{ '--c': s.color || SERIES[i] }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

function Tooltip({ x, y, width, title, rows }) {
  if (x == null) return null;
  const left = Math.min(Math.max(x + 12, 0), width - 190);
  return (
    <div className="chart-tip" style={{ left: x > width - 200 ? x - 200 : left, top: Math.max(0, y) }}>
      <div className="chart-tip-title">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="chart-tip-row">
          <span className="legend-swatch" style={{ '--c': r.color }} />
          <span>{r.label}</span>
          <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  );
}

function DataTable({ data, x, xLabel, series, format }) {
  return (
    <div className="table-wrap chart-table">
      <table className="table compact">
        <thead>
          <tr>
            <th>{xLabel || 'Period'}</th>
            {series.map((s) => (
              <th key={s.key} className="num">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d, i) => (
            <tr key={i}>
              <td>{d[x]}</td>
              {series.map((s) => (
                <td key={s.key} className="num">
                  {d[s.key] == null ? '—' : (s.format || format)(d[s.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Wraps a chart with a chart/table toggle.
export function ChartFrame({ children, table, actions }) {
  const [view, setView] = useState('chart');
  return (
    <div className="chart-frame">
      <div className="chart-toolbar">
        {actions}
        <button className="icon-btn small" onClick={() => setView(view === 'chart' ? 'table' : 'chart')} title={view === 'chart' ? 'Show as table' : 'Show as chart'} aria-label={view === 'chart' ? 'Show as table' : 'Show as chart'}>
          {view === 'chart' ? <Table2 size={15} /> : <BarChart3 size={15} />}
        </button>
      </div>
      {view === 'chart' ? children : table}
    </div>
  );
}

function xLabelsEvery(n, width) {
  const fit = Math.max(2, Math.floor(width / 64));
  return Math.max(1, Math.ceil(n / fit));
}

// Label every `every`-th point plus the last, skipping any that would crowd the last.
const showXLabel = (i, n, every) => i === n - 1 || (i % every === 0 && n - 1 - i >= Math.max(1, Math.ceil(every * 0.7)));

/**
 * Line chart. series: [{ key, label, color?, dashed? }]. band: { low, high, label } drawn
 * as a shaded interval (e.g. a forecast range). Rows with null values leave gaps.
 */
export function LineChart({ data, x = 'label', series, band, format = String, height = 240, zero = false, xLabel, showTable = true, area = false }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const m = { t: 12, r: 16, b: 28, l: 64 };
  const w = Math.max(0, width - m.l - m.r);
  const h = height - m.t - m.b;

  const { ticks, ys } = useMemo(() => {
    const vals = [];
    for (const d of data) {
      for (const s of series) if (d[s.key] != null) vals.push(d[s.key]);
      if (band) for (const k of [band.low, band.high]) if (d[k] != null) vals.push(d[k]);
    }
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (zero || lo > 0 && lo < hi * 0.35) lo = Math.min(0, lo);
    const t = niceTicks(lo, hi);
    return { ticks: t, ys: [t[0], t[t.length - 1]] };
  }, [data, series, band, zero]);

  const sx = (i) => (data.length <= 1 ? w / 2 : (i / (data.length - 1)) * w);
  const sy = (v) => h - ((v - ys[0]) / (ys[1] - ys[0] || 1)) * h;
  const path = (key) => {
    let d = '';
    let pen = false;
    data.forEach((row, i) => {
      if (row[key] == null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(row[key]).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const bandPath = () => {
    const idx = data.map((d, i) => (d[band.low] != null && d[band.high] != null ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return '';
    const top = idx.map((i, j) => `${j ? 'L' : 'M'}${sx(i)},${sy(data[i][band.high])}`).join('');
    const bottom = [...idx].reverse().map((i) => `L${sx(i)},${sy(data[i][band.low])}`).join('');
    return `${top}${bottom}Z`;
  };
  const every = xLabelsEvery(data.length, w);
  const legendSeries = [...series.map((s, i) => ({ ...s, color: s.color || SERIES[i] })), ...(band ? [{ key: 'band', label: band.label || 'Likely range', type: 'band', color: band.color || series[series.length - 1]?.color || SERIES[series.length - 1] }] : [])];

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - m.l;
    const i = data.length <= 1 ? 0 : Math.round((px / w) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };
  const hv = hover != null ? data[hover] : null;
  const tipRows = hv
    ? [
        ...series.filter((s) => hv[s.key] != null).map((s, i) => ({ label: s.label, color: s.color || SERIES[series.indexOf(s)] || SERIES[i], value: (s.format || format)(hv[s.key]) })),
        ...(band && hv[band.low] != null ? [{ label: band.label || 'Likely range', color: legendSeries[legendSeries.length - 1].color, value: `${format(hv[band.low])} – ${format(hv[band.high])}` }] : []),
      ]
    : [];

  const chart = (
    <div className="chart" ref={ref} style={{ height: height + 4 }}>
      <Legend series={legendSeries} />
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={series.map((s) => s.label).join(', ')} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          <g transform={`translate(${m.l},${m.t})`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={0} x2={w} y1={sy(t)} y2={sy(t)} className={t === 0 ? 'axis-zero' : 'grid'} />
                <text x={-8} y={sy(t)} dy="0.32em" textAnchor="end" className="tick">
                  {format(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) =>
              showXLabel(i, data.length, every) ? (
                <text key={i} x={sx(i)} y={h + 18} textAnchor={i === 0 && data.length > 1 ? 'start' : i === data.length - 1 && data.length > 1 ? 'end' : 'middle'} className="tick">
                  {d[x]}
                </text>
              ) : null,
            )}
            {band && <path d={bandPath()} fill={legendSeries[legendSeries.length - 1].color} opacity={0.14} />}
            {area && series[0] && <path d={`${path(series[0].key)}L${sx(data.length - 1)},${sy(Math.max(ys[0], 0))}L${sx(0)},${sy(Math.max(ys[0], 0))}Z`} fill={series[0].color || SERIES[0]} opacity={0.08} />}
            {series.map((s, i) => (
              <path key={s.key} d={path(s.key)} fill="none" stroke={s.color || SERIES[i]} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {hover != null && (
              <g>
                <line x1={sx(hover)} x2={sx(hover)} y1={0} y2={h} className="crosshair" />
                {series.map((s, i) =>
                  hv[s.key] != null ? <circle key={s.key} cx={sx(hover)} cy={sy(hv[s.key])} r={4.5} fill={s.color || SERIES[i]} stroke="var(--surface)" strokeWidth={2} /> : null,
                )}
              </g>
            )}
            <rect x={0} y={0} width={w} height={h} fill="transparent" />
          </g>
        </svg>
      )}
      {hv && <Tooltip x={m.l + sx(hover)} y={m.t + 24} width={width} title={hv[x]} rows={tipRows} />}
    </div>
  );
  if (!showTable) return chart;
  const tableSeries = [...series, ...(band ? [{ key: band.low, label: 'Low' }, { key: band.high, label: 'High' }] : [])];
  return <ChartFrame table={<DataTable data={data} x={x} xLabel={xLabel} series={tableSeries} format={format} />}>{chart}</ChartFrame>;
}

// Path for a bar whose data end (away from the baseline) has 4px rounded corners.
function barPath(x, y0, y1, bw) {
  const up = y1 < y0;
  const hgt = Math.abs(y1 - y0);
  const r = Math.min(4, bw / 2, hgt);
  if (hgt < 0.5) return '';
  if (up) return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y0}Z`;
  return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 - r}V${y0}Z`;
}

/** Vertical bar chart, one or two series side by side; handles negative values. */
export function BarChart({ data, x = 'label', series, format = String, height = 240, xLabel, showTable = true, highlightLast, mutedKey }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const m = { t: 12, r: 12, b: 28, l: 64 };
  const w = Math.max(0, width - m.l - m.r);
  const h = height - m.t - m.b;
  const vals = data.flatMap((d) => series.map((s) => d[s.key] ?? 0));
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const sy = (v) => h - ((v - lo) / (hi - lo || 1)) * h;
  const slot = data.length ? w / data.length : 0;
  const gap = 2;
  const groupW = Math.min(slot * 0.72, series.length * 28);
  const bw = Math.max(2, (groupW - gap * (series.length - 1)) / series.length);
  const every = xLabelsEvery(data.length, w);
  const colored = series.map((s, i) => ({ ...s, color: s.color || SERIES[i] }));
  const hv = hover != null ? data[hover] : null;

  const chart = (
    <div className="chart" ref={ref} style={{ height: height + 4 }}>
      <Legend series={colored} />
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={series.map((s) => s.label).join(', ')} onMouseLeave={() => setHover(null)}>
          <g transform={`translate(${m.l},${m.t})`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={0} x2={w} y1={sy(t)} y2={sy(t)} className={t === 0 ? 'axis-zero' : 'grid'} />
                <text x={-8} y={sy(t)} dy="0.32em" textAnchor="end" className="tick">
                  {format(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const gx = i * slot + (slot - groupW) / 2;
              return (
                <g key={i} onMouseEnter={() => setHover(i)}>
                  <rect x={i * slot} y={0} width={slot} height={h} fill={hover === i ? 'var(--hover-band)' : 'transparent'} />
                  {colored.map((s, j) => {
                    const v = d[s.key] ?? 0;
                    const muted = (mutedKey && d[mutedKey]) || (highlightLast && i !== data.length - 1);
                    return <path key={s.key} d={barPath(gx + j * (bw + gap), sy(0), sy(v), bw)} fill={s.color} opacity={muted ? 0.45 : 1} />;
                  })}
                  {showXLabel(i, data.length, every) && (
                    <text x={i * slot + slot / 2} y={h + 18} textAnchor="middle" className="tick">
                      {d[x]}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      )}
      {hv && (
        <Tooltip
          x={m.l + hover * slot + slot / 2}
          y={m.t + 24}
          width={width}
          title={`${hv[x]}${mutedKey && hv[mutedKey] ? ' (to date)' : ''}`}
          rows={colored.map((s) => ({ label: s.label, color: s.color, value: hv[s.key] == null ? '—' : (s.format || format)(hv[s.key]) }))}
        />
      )}
    </div>
  );
  if (!showTable) return chart;
  return <ChartFrame table={<DataTable data={data} x={x} xLabel={xLabel} series={series} format={format} />}>{chart}</ChartFrame>;
}

/** Horizontal bars: one series, labels on the left and values on the right. */
export function HBarChart({ data, label = 'label', value = 'value', format = String, color = 'var(--s1)', sub }) {
  const max = Math.max(1, ...data.map((d) => d[value] || 0));
  return (
    <div className="hbars">
      {data.map((d) => (
        <div key={d[label]} className="hbar-row" title={`${d[label]}: ${format(d[value])}`}>
          <span className="hbar-label">{d[label]}</span>
          <span className="hbar-track">
            <span className="hbar-fill" style={{ width: `${((d[value] || 0) / max) * 100}%`, background: color }} />
          </span>
          <span className="hbar-value">
            {format(d[value])}
            {sub && <small>{sub(d)}</small>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Sparkline({ values, width = 96, height = 28, color = 'var(--s1)', label }) {
  const v = values.filter((x) => x != null);
  if (v.length < 2) return null;
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const pts = v.map((y, i) => `${((i / (v.length - 1)) * (width - 4) + 2).toFixed(1)},${(height - 3 - ((y - lo) / (hi - lo || 1)) * (height - 6)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(',');
  return (
    <svg width={width} height={height} className="sparkline" role="img" aria-label={label || 'trend'}>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}

/** 5×5 likelihood × impact matrix. Cells shade by score on one sequential hue. */
export function RiskMatrix({ risks, onSelect }) {
  const [hover, setHover] = useState(null);
  const cell = (l, i) => risks.filter((r) => Number(r.likelihood) === l && Number(r.impact) === i);
  return (
    <div className="risk-matrix">
      <div className="rm-ylabel">Impact →</div>
      <div className="rm-grid">
        {[5, 4, 3, 2, 1].map((imp) =>
          [1, 2, 3, 4, 5].map((lik) => {
            const items = cell(lik, imp);
            const score = lik * imp;
            const step = score >= 15 ? 5 : score >= 10 ? 4 : score >= 6 ? 3 : score >= 3 ? 2 : 1;
            return (
              <button
                key={`${lik}-${imp}`}
                className={`rm-cell seq-${step} ${items.length ? 'has' : ''}`}
                onMouseEnter={() => setHover(items.length ? { lik, imp, items } : null)}
                onMouseLeave={() => setHover(null)}
                onClick={() => items[0] && onSelect?.(items[0])}
                aria-label={`Likelihood ${lik}, impact ${imp}: ${items.length} risks`}
              >
                {items.length > 0 && <span className="rm-count">{items.length}</span>}
              </button>
            );
          }),
        )}
      </div>
      <div className="rm-xlabel">Likelihood →</div>
      <div className="rm-tip">
        {hover ? (
          <>
            <strong>
              Likelihood {hover.lik} × impact {hover.imp} = {hover.lik * hover.imp}
            </strong>
            {hover.items.map((r) => (
              <div key={r.id}>{r.title}</div>
            ))}
          </>
        ) : (
          <span className="muted">Hover a cell to see its risks. Stronger blue means more severe.</span>
        )}
      </div>
    </div>
  );
}

export function useInterval(fn, ms) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!ms) return undefined;
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}
