import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';

export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    if (!path) return undefined;
    setState((s) => ({ ...s, loading: true, error: null }));
    api(path).then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((error) => alive && setState({ data: null, error, loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  return state;
}

export function Loader({ state, children }) {
  if (state.error) return <div className="error">Error: {state.error.message}</div>;
  if (state.loading || !state.data) return <div className="loading">Loading…</div>;
  return children(state.data);
}

export function Section({ title, subtitle, children, actions, id }) {
  return (
    <section className="section" id={id}>
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
export const StatGrid = ({ children }) => <div className="stat-grid">{children}</div>;

const STATUS_TONE = {
  PASS: 'good', FAIL: 'critical', OK: 'good', LOW: 'warning', SOLD_OUT: 'critical', SLOW: 'serious', critical: 'critical', warning: 'warning', info: 'info',
};
const STATUS_ICON = { good: '✓', warning: '!', serious: '◆', critical: '✕', info: 'i' };
export function Badge({ value, tone }) {
  const t = tone || STATUS_TONE[value] || 'info';
  return <span className={`badge badge-${t}`}><span aria-hidden="true">{STATUS_ICON[t]}</span> {String(value).replace(/_/g, ' ')}</span>;
}

export function ProductLink({ id, name }) {
  const { runId } = useParams();
  return <Link to={`/run/${runId}/product/${id}`} title="Trace this product in the stored history">{name ?? id}</Link>;
}
export function DayLink({ day, children }) {
  const { runId } = useParams();
  return <Link to={`/run/${runId}/day/${day}`} title="Open Daily Report">{children ?? `Day ${day}`}</Link>;
}

// Simple sortable table. columns: [{key, label, render?, align?, sortValue?}]
export function DataTable({ columns, rows, pageSize = 0, initialSort, dense, maxHeight, rowKey }) {
  const [sort, setSort] = useState(initialSort || null);
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    const val = (r) => (col?.sortValue ? col.sortValue(r) : r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [rows, sort, columns]);
  const pages = pageSize ? Math.ceil(sorted.length / pageSize) : 1;
  const shown = pageSize ? sorted.slice(page * pageSize, (page + 1) * pageSize) : sorted;
  return (
    <div className="table-wrap" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
      <table className={dense ? 'dense' : ''}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.align === 'right' ? 'right' : ''}
                onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' }))}>
                {c.label}{sort?.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={rowKey ? rowKey(r) : i}>
              {columns.map((c) => <td key={c.key} className={c.align === 'right' ? 'right' : ''}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={columns.length} className="muted">No records (0).</td></tr>}
        </tbody>
      </table>
      {pageSize > 0 && pages > 1 && (
        <div className="pager">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Prev</button>
          <span>Page {page + 1} / {pages} ({sorted.length} rows)</span>
          <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next ›</button>
        </div>
      )}
    </div>
  );
}

export function ChartCard({ title, note, children, height = 260 }) {
  return (
    <div className="chart-card">
      <div className="chart-title">{title}</div>
      <div style={{ width: '100%', height }}>{children}</div>
      {note && <div className="chart-note">{note}</div>}
    </div>
  );
}

export function Tooltipish({ active, payload, label, fmt = (v) => v, labelFmt = (l) => l }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="tt-label">{labelFmt(label, payload)}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="tt-row"><span className="tt-dot" style={{ background: p.color }} />{p.name}: <b>{fmt(p.value, p)}</b></div>
      ))}
    </div>
  );
}

export function Callout({ tone = 'info', title, children }) {
  return <div className={`callout callout-${tone}`}>{title && <b>{title} </b>}{children}</div>;
}
