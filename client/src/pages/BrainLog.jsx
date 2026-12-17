import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Section, DataTable, ProductLink, DayLink, Badge } from '../components/ui.jsx';
import { hour } from '../format.js';

const TYPES = ['', 'STOCKOUT', 'SOLD_OUT', 'LOW_STOCK', 'EXPIRY_WARNING', 'EXPIRED_REMOVED', 'SLOW_MOVER', 'PERISHABLE_BUFFER_CUT', 'PERISHABLE_BUFFER_RAISE', 'STORAGE_CAPPED', 'REPLENISHMENT_ORDER', 'CASH_CONSTRAINED'];

export default function BrainLog() {
  const { runId } = useParams();
  const [type, setType] = useState('SOLD_OUT');
  const [day, setDay] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const size = 50;
  useEffect(() => { setPage(0); }, [type, day]);
  useEffect(() => {
    api(`/runs/${runId}/events?type=${type}&day=${day}&limit=${size}&offset=${page * size}`).then(setData);
  }, [runId, type, day, page]);
  return (
    <Section title="Store Brain log" subtitle="Every alert, decision and order the Store Brain recorded (append-only). Filter by type or day.">
      <div className="filters">
        <label>Type <select value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{t || 'All types'}</option>)}</select></label>
        <label>Day <select value={day} onChange={(e) => setDay(e.target.value)}><option value="">All days</option>{Array.from({ length: 60 }, (_, i) => <option key={i} value={i + 1}>Day {i + 1}</option>)}</select></label>
        {data && <span className="muted">{data.total} events</span>}
      </div>
      {data && (
        <>
          <DataTable dense columns={[
            { key: 'id', label: 'Event ID' }, { key: 'day', label: 'Day', render: (e) => <DayLink day={e.day} /> }, { key: 'hour', label: 'Time', render: (e) => hour(e.hour) },
            { key: 'type', label: 'Type', render: (e) => <Badge value={e.type} tone={e.severity} /> },
            { key: 'name', label: 'Product', render: (e) => (e.product_id ? <ProductLink id={e.product_id} name={e.name} /> : '—') },
            { key: 'message', label: 'Condition / evidence' }, { key: 'action', label: 'Action' },
          ]} rows={data.rows} />
          <div className="pager">
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Prev</button>
            <span>Page {page + 1} / {Math.max(1, Math.ceil(data.total / size))}</span>
            <button disabled={(page + 1) * size >= data.total} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        </>
      )}
    </Section>
  );
}
