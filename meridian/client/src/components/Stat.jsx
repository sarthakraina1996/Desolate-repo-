import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Sparkline } from './charts.jsx';
import { goodChange, metric, METRICS, signed } from '../lib/format.js';

// A headline number with its change and an optional trend line.
export function Stat({ label, value, change, good, sub, spark, to, title }) {
  const Icon = change == null || Math.abs(change) < 0.05 ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  const tone = good == null ? 'neutral' : good ? 'good' : 'bad';
  const body = (
    <>
      <div className="stat-label" title={title}>{label}</div>
      <div className="stat-row">
        <div className="stat-value">{value}</div>
        {spark && <Sparkline values={spark} label={`${label} trend`} />}
      </div>
      <div className="stat-foot">
        {change != null && (
          <span className={`delta delta-${tone}`}>
            <Icon size={13} aria-hidden />
            {signed(change)}
          </span>
        )}
        {sub && <span className="muted">{sub}</span>}
      </div>
    </>
  );
  return to ? (
    <Link to={to} className="stat stat-link">
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  );
}

// A Stat for a standard metric key from a period summary.
export function MetricStat({ k, summary, spark, sub, to, label }) {
  const def = METRICS[k] || { label: k, format: 'int' };
  const v = k === 'ruleOf40' ? summary.current?.ruleOf40 : summary.current?.[k];
  const change = summary.change?.[k];
  return (
    <Stat
      label={label || def.label}
      value={k === 'ruleOf40' ? (v == null ? '—' : v.toFixed(0)) : metric(v, def.format)}
      change={change}
      good={goodChange(k, change)}
      sub={sub}
      spark={spark}
      to={to}
    />
  );
}
