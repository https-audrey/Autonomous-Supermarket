import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { api } from '../api.js';
import { useApi, Loader, Section, Stat, StatGrid, DataTable, ProductLink, ChartCard, Tooltipish, Badge, Callout } from '../components/ui.jsx';
import { money, money2, num, hour, MISSION_COLORS, MISSION_LABELS } from '../format.js';

export default function DailyReport() {
  const { runId, day } = useParams();
  const navigate = useNavigate();
  const d = Number(day);
  const days = useApi(`/runs/${runId}/report`);
  const st = useApi(`/runs/${runId}/days/${d}`);
  const go = (n) => navigate(`/run/${runId}/day/${Math.min(60, Math.max(1, n))}`);
  return (
    <>
      <div className="day-picker">
        <button onClick={() => go(d - 1)} disabled={d <= 1}>‹ Previous</button>
        <select value={d} onChange={(e) => go(Number(e.target.value))} aria-label="Select day">
          {Array.from({ length: 60 }, (_, i) => <option key={i + 1} value={i + 1}>Day {i + 1}</option>)}
        </select>
        <button onClick={() => go(d + 1)} disabled={d >= 60}>Next ›</button>
        {days.data && (
          <div className="day-strip" role="list">
            {days.data.part1.daily.map((x) => (
              <Link key={x.day} to={`/run/${runId}/day/${x.day}`} role="listitem"
                className={`ds ${x.isWeekend ? 'we' : ''} ${x.day === d ? 'cur' : ''}`} title={`Day ${x.day} ${x.weekday}: ${money(x.revenue)}${x.rain ? ' (rain)' : ''}`}>{x.day}</Link>
            ))}
          </div>
        )}
      </div>
      <Loader state={st}>{(r) => <Day r={r} runId={runId} />}</Loader>
    </>
  );
}

function Day({ r, runId }) {
  const s = r.summary;
  const [evType, setEvType] = useState('');
  const [invFilter, setInvFilter] = useState('ALL');
  const cashOk = Math.abs(s.openingCash + s.revenue - s.replenishmentSpend - s.closingCash) < 0.005 && Math.abs(s.revenue - s.revenueFromTransactions) < 0.005 && Math.abs(s.revenue - s.cashLedgerSales) < 0.005;
  const types = [...new Set(r.events.map((e) => e.type))];
  const inv = invFilter === 'ALL' ? r.inventory : r.inventory.filter((i) => (invFilter === 'ISSUES' ? i.status !== 'OK' || i.expired > 0 || i.lostUnits > 0 : i.status === invFilter));
  return (
    <>
      <Section title={`Daily Report — Day ${r.day} (${r.weekday}${r.isWeekend ? ', weekend' : ''}${r.rain ? ', rain' : ''})`} subtitle={`Run ${r.runId}. Audit evidence for one trading day.`}>
        <div className="stored-note">
          <Badge value={r.matchesHistory ? 'PASS' : 'FAIL'} /> Stored Daily Report for Day {r.day}, retained with the run (saved {new Date(r.storedAt).toLocaleString()}).
          {r.matchesHistory ? ' It matches a fresh rebuild from the recorded transactions, stock movements and Store Brain records.' : ' WARNING: it no longer matches the recorded history.'}
        </div>
        <StatGrid>
          <Stat label="Customers" value={num(s.customers)} sub={`expected ${num(s.expectedCustomers, 0)} · ${s.walkOuts} bought nothing`} />
          <Stat label="Transactions" value={num(s.transactions)} sub={`${num(s.unitsSold)} units`} />
          <Stat label="Revenue" value={money2(s.revenue)} sub={`avg ${money2(s.avgTransactionValue)} · ${num(s.avgBasketUnits, 2)} units`} />
          <Stat label="Gross profit" value={money2(s.grossProfit)} sub={`COGS ${money2(s.cogs)}`} />
          <Stat label="Write-off (expired)" value={money2(s.writeOffValue)} sub={`${s.writeOffUnits} units removed before opening`} tone={s.writeOffValue ? 'warning' : undefined} />
          <Stat label="Stockouts" value={s.stockouts} sub={`${s.lostUnits} units lost · ${s.substitutedUnits} substituted`} tone={s.stockouts ? 'critical' : undefined} />
          <Stat label="Low-stock alerts" value={s.lowStock} />
          <Stat label="Closing inventory" value={money(s.closingInventoryValue)} sub={`${num(s.closingInventoryUnits)} units`} />
        </StatGrid>
        <div className="cashline">
          <b>Operating cash:</b> opening {money2(s.openingCash)} + sales {money2(s.revenue)} − replenishment {money2(s.replenishmentSpend)} = closing {money2(s.closingCash)}
          {' '}<Badge value={cashOk ? 'PASS' : 'FAIL'} />
          <span className="muted small"> Day revenue matches the sum of {num(s.transactions)} transaction totals ({money2(s.revenueFromTransactions)}) and {num(s.cashLedgerSaleEntries)} cash-ledger sale entries ({money2(s.cashLedgerSales)}).</span>
        </div>
      </Section>

      <div className="grid2">
        <ChartCard title="Customers by hour and shopping mission" height={260}>
          <ResponsiveContainer>
            <BarChart data={r.hourly} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="hour" fontSize={10} /><YAxis fontSize={10} allowDecimals={false} />
              <Tooltip content={<Tooltipish />} /><Legend wrapperStyle={{ fontSize: 10 }} />
              {Object.keys(MISSION_LABELS).map((m) => <Bar key={m} dataKey={m} name={MISSION_LABELS[m]} stackId="a" fill={MISSION_COLORS[m]} stroke="#fff" strokeWidth={1} />)}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <div>
          <DataTable dense columns={[
            { key: 'category', label: 'Category' }, { key: 'units', label: 'Units', align: 'right' },
            { key: 'revenue', label: 'Revenue', align: 'right', render: (c) => money2(c.revenue) },
            { key: 'grossProfit', label: 'GP', align: 'right', render: (c) => money2(c.grossProfit) },
          ]} rows={r.categories} />
          <DataTable dense columns={[
            { key: 'label', label: 'Mission' }, { key: 'customers', label: 'Customers', align: 'right' },
            { key: 'avgUnits', label: 'Units/basket', align: 'right' }, { key: 'revenue', label: 'Revenue', align: 'right', render: (m) => money2(m.revenue) },
          ]} rows={r.missions} />
        </div>
      </div>

      <Section title="Store Brain alerts and decisions" subtitle="Expiry removals happen at 07:00 (before opening), stockouts as they occur, and the close-of-day review at 23:00."
        actions={<select value={evType} onChange={(e) => setEvType(e.target.value)}><option value="">All types ({r.events.length})</option>{types.map((t) => <option key={t} value={t}>{t} ({r.events.filter((e) => e.type === t).length})</option>)}</select>}>
        <DataTable dense maxHeight={420} columns={[
          { key: 'hour', label: 'Time', render: (e) => hour(e.hour) },
          { key: 'type', label: 'Type', render: (e) => <Badge value={e.type} tone={e.severity} /> },
          { key: 'name', label: 'Product', render: (e) => (e.product_id ? <ProductLink id={e.product_id} name={e.name} /> : '—') },
          { key: 'message', label: 'Condition' }, { key: 'action', label: 'Action' },
        ]} rows={evType ? r.events.filter((e) => e.type === evType) : r.events} />
      </Section>

      <div className="grid2">
        <OrderBox title={`Replenishment received this morning${r.orderReceived ? ` (order #${r.orderReceived.orderNo}, placed Day ${r.orderReceived.dayPlaced})` : ''}`} o={r.orderReceived} empty={r.day === 1 ? 'Day 1 opens with the opening inventory (no prior order).' : 'No order received.'} />
        <OrderBox title={`Replenishment ordered tonight${r.orderPlaced ? ` (order #${r.orderPlaced.orderNo}, arrives Day ${r.orderPlaced.dayDue})` : ''}`} o={r.orderPlaced} empty={r.day === 60 ? 'No order: Day 60 is the end of the simulation horizon (there is no Day 61).' : 'No order placed.'} />
      </div>

      <div className="grid2">
        <div>
          <h3>Expired stock removed before opening</h3>
          <DataTable dense columns={[
            { key: 'name', label: 'Product', render: (x) => <ProductLink id={x.productId} name={x.name} /> }, { key: 'qty', label: 'Units', align: 'right' },
            { key: 'value', label: 'Write-off', align: 'right', render: (x) => money2(x.value) },
            { key: 'lot', label: 'Lot (received → expiry day)', render: (x) => `Day ${x.lotReceivedDay} → Day ${x.lotExpiryDay}` },
          ]} rows={r.expiries} />
        </div>
        <div>
          <h3>Unmet demand (stockouts)</h3>
          <DataTable dense columns={[
            { key: 'name', label: 'Product', render: (x) => <ProductLink id={x.productId} name={x.name} /> },
            { key: 'requested', label: 'Unavailable', align: 'right' }, { key: 'substituted', label: 'Substituted', align: 'right' }, { key: 'lost', label: 'Lost', align: 'right' },
          ]} rows={r.misses} />
        </div>
      </div>

      <Section title="Inventory snapshot at close" subtitle="Opening + received − sold − expired = closing, for every product."
        actions={<select value={invFilter} onChange={(e) => setInvFilter(e.target.value)}>
          <option value="ALL">All products</option><option value="ISSUES">Only products with issues</option>
          <option value="SOLD_OUT">Sold out</option><option value="LOW">Low</option><option value="SLOW">Slow</option></select>}>
        <DataTable dense pageSize={20} columns={[
          { key: 'name', label: 'Product', render: (i) => <ProductLink id={i.productId} name={i.name} /> },
          { key: 'opening', label: 'Open', align: 'right' }, { key: 'received', label: '+Recv', align: 'right' }, { key: 'sold', label: '−Sold', align: 'right' },
          { key: 'expired', label: '−Exp', align: 'right' }, { key: 'closing', label: '=Close', align: 'right', render: (i) => <b>{i.closing}</b> },
          { key: 'check', label: '✓', render: (i) => (i.opening + i.received - i.sold - i.expired === i.closing ? '✓' : '✕') },
          { key: 'forecast', label: 'Forecast/day', align: 'right' }, { key: 'daysCover', label: 'Cover (d)', align: 'right' },
          { key: 'nearExpiry', label: 'Near expiry', align: 'right' }, { key: 'onOrder', label: 'Ordered', align: 'right' },
          { key: 'status', label: 'Status', render: (i) => <Badge value={i.status} /> },
        ]} rows={inv} />
      </Section>

      <TransactionList runId={runId} day={r.day} total={s.transactions} />
    </>
  );
}

function OrderBox({ title, o, empty }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {o ? (
        <>
          <p className="muted small">{o.lines} lines · {num(o.units)} units · {money2(o.total)} · cash {money2(o.cashBefore)} → {money2(o.cashAfter)} {o.constrained ? <Badge value="CASH_CONSTRAINED" tone="critical" /> : null}</p>
          <DataTable dense maxHeight={260} columns={[
            { key: 'name', label: 'Product', render: (l) => <ProductLink id={l.product_id} name={l.name} /> },
            { key: 'reason', label: 'Reason', render: (l) => <Badge value={l.reason} tone={l.reason === 'SOLD_OUT' ? 'critical' : l.reason === 'LOW_STOCK' ? 'warning' : 'info'} /> },
            { key: 'stock_at_close', label: 'Stock', align: 'right' }, { key: 'forecast', label: 'Fcst', align: 'right' },
            { key: 'ordered_qty', label: 'Qty', align: 'right' }, { key: 'lineCost', label: 'Cost', align: 'right', render: (l) => money2(l.lineCost) },
          ]} rows={o.items} />
        </>
      ) : <p className="muted">{empty}</p>}
    </div>
  );
}

function TransactionList({ runId, day, total }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const size = 25;
  useEffect(() => { setPage(0); }, [day]);
  useEffect(() => { api(`/runs/${runId}/days/${day}/transactions?offset=${page * size}&limit=${size}`).then(setData); }, [runId, day, page]);
  return (
    <Section title={`Transactions (${num(total)})`} subtitle="Every completed sale is stored with its line items. Open a transaction to see products, prices, lot expiry evidence and the matching cash-ledger entry.">
      {data && (
        <>
          <DataTable dense columns={[
            { key: 'txnNo', label: 'Txn', render: (t) => <Link to={`/run/${runId}/txn/${t.txnNo}`}>T{t.txnNo}</Link> },
            { key: 'time', label: 'Time' }, { key: 'customerNo', label: 'Customer', render: (t) => `C${t.customerNo}` },
            { key: 'mission', label: 'Mission', render: (t) => MISSION_LABELS[t.mission] }, { key: 'items', label: 'Lines', align: 'right' },
            { key: 'units', label: 'Units', align: 'right' }, { key: 'total', label: 'Total', align: 'right', render: (t) => money2(t.total) },
          ]} rows={data.rows} />
          <div className="pager">
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Prev</button>
            <span>Page {page + 1} / {Math.max(1, Math.ceil(data.total / size))}</span>
            <button disabled={(page + 1) * size >= data.total} onClick={() => setPage(page + 1)}>Next ›</button>
          </div>
        </>
      )}
      <Callout tone="info">The daily revenue figure above is the sum of these stored transaction totals. The Commercial Assurance view checks this for all 60 days.</Callout>
    </Section>
  );
}
