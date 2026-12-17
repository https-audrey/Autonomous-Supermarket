import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useApi, Loader, Section, Stat, StatGrid, DataTable, DayLink, ChartCard, Tooltipish, Badge, Callout } from '../components/ui.jsx';
import { money2, num, hour, SERIES } from '../format.js';

export default function ProductTrace() {
  const { runId, productId } = useParams();
  const st = useApi(`/runs/${runId}/products/${productId}`);
  const [tab, setTab] = useState('daily');
  return (
    <Loader state={st}>{(t) => {
      const p = t.product, x = t.totals;
      const ok = x.opening + x.received - x.soldMovements - x.expired === x.closing && x.soldMovements === x.unitsSold;
      return (
        <>
          <Section title={`${p.name}`} subtitle={`${p.id} · ${p.category} · ${p.perishable ? `perishable, ${p.shelfLifeDays}-day shelf life` : 'non-perishable'} · case of ${p.casePack} · cost ${money2(p.unitCost)} / price ${money2(p.unitPrice)}`}>
            <StatGrid>
              <Stat label="Units sold (60 days)" value={num(x.unitsSold)} sub={`${x.unitsPerDay}/day vs plan ${p.planningDailyUnits}/day`} />
              <Stat label="Revenue" value={money2(x.revenue)} sub={`GP ${money2(x.grossProfit)}`} />
              <Stat label="Expired" value={num(x.expired)} sub={money2(x.expired * p.unitCost)} tone={x.expired ? 'warning' : undefined} />
              <Stat label="Stockout days" value={t.daily.filter((d) => d.soldOutHour != null).length} sub={`${t.daily.reduce((a, d) => a + d.lost, 0)} units lost`} />
            </StatGrid>
            <div className="cashline">
              <b>Stock reconciliation:</b> opening {x.opening} + received {x.received} − sold {x.soldMovements} − expired {x.expired} = {x.opening + x.received - x.soldMovements - x.expired}; recorded Day-60 closing {x.closing}. Sold per transaction lines: {x.unitsSold}. <Badge value={ok ? 'PASS' : 'FAIL'} />
            </div>
          </Section>
          <ChartCard title="Daily units sold vs Store Brain forecast and closing stock" height={280}>
            <ResponsiveContainer>
              <ComposedChart data={t.daily} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={10} /><YAxis fontSize={10} />
                <Tooltip content={<Tooltipish labelFmt={(l) => `Day ${l}`} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="sold" name="Units sold" fill={SERIES[0]} radius={[3, 3, 0, 0]} />
                <Bar dataKey="expired" name="Expired" fill={SERIES[7]} radius={[3, 3, 0, 0]} />
                <Line dataKey="forecast" name="Forecast at close" stroke={SERIES[1]} strokeWidth={2} dot={false} />
                <Line dataKey="closing" name="Closing stock" stroke={SERIES[6]} strokeWidth={2} dot={false} strokeDasharray="4 3" />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartCard>
          <div className="subtabs">
            {[['daily', `Daily stock (${t.daily.length})`], ['events', `Store Brain events (${t.events.length})`], ['orders', `Replenishment (${t.orders.length})`], ['moves', `Movements (${t.movements.length})`]].map(([k, l]) => (
              <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {tab === 'daily' && <DataTable dense pageSize={20} columns={[
            { key: 'day', label: 'Day', render: (d) => <DayLink day={d.day} /> }, { key: 'opening', label: 'Open', align: 'right' },
            { key: 'received', label: '+Recv', align: 'right' }, { key: 'sold', label: '−Sold', align: 'right' }, { key: 'expired', label: '−Exp', align: 'right' },
            { key: 'closing', label: '=Close', align: 'right' }, { key: 'soldOutHour', label: 'Sold out at', render: (d) => (d.soldOutHour != null ? hour(d.soldOutHour) : '') },
            { key: 'lost', label: 'Lost', align: 'right' }, { key: 'forecast', label: 'Forecast', align: 'right' }, { key: 'daysCover', label: 'Cover', align: 'right' },
            { key: 'onOrder', label: 'Ordered', align: 'right' }, { key: 'status', label: 'Status', render: (d) => <Badge value={d.status} /> },
          ]} rows={t.daily} />}
          {tab === 'events' && <DataTable dense pageSize={25} columns={[
            { key: 'day', label: 'Day', render: (e) => <DayLink day={e.day} /> }, { key: 'hour', label: 'Time', render: (e) => hour(e.hour) },
            { key: 'type', label: 'Type', render: (e) => <Badge value={e.type} tone={e.severity} /> }, { key: 'message', label: 'Condition' }, { key: 'action', label: 'Action' },
          ]} rows={t.events} />}
          {tab === 'orders' && <DataTable dense pageSize={25} columns={[
            { key: 'orderNo', label: 'Order #' }, { key: 'dayPlaced', label: 'Placed', render: (o) => <DayLink day={o.dayPlaced} /> },
            { key: 'dayDue', label: 'Received', render: (o) => <DayLink day={o.dayDue} /> },
            { key: 'reason', label: 'Reason', render: (o) => <Badge value={o.reason} tone={o.reason === 'SOLD_OUT' ? 'critical' : o.reason === 'LOW_STOCK' ? 'warning' : 'info'} /> },
            { key: 'stockAtClose', label: 'Stock at close', align: 'right' }, { key: 'forecast', label: 'Forecast', align: 'right' },
            { key: 'requested', label: 'Requested', align: 'right' }, { key: 'ordered', label: 'Ordered', align: 'right' }, { key: 'cost', label: 'Cost', align: 'right', render: (o) => money2(o.cost) },
          ]} rows={t.orders} />}
          {tab === 'moves' && <DataTable dense pageSize={25} columns={[
            { key: 'id', label: 'Movement ID' }, { key: 'day', label: 'Day', render: (m) => <DayLink day={m.day} /> }, { key: 'type', label: 'Type' },
            { key: 'qty', label: 'Qty', align: 'right' }, { key: 'value', label: 'Value (cost)', align: 'right', render: (m) => money2(m.value) },
            { key: 'lot', label: 'Lot received → expiry', render: (m) => (m.lotReceivedDay ? `Day ${m.lotReceivedDay} → ${m.lotExpiryDay ? `Day ${m.lotExpiryDay}` : 'n/a'}` : '') },
            { key: 'ref', label: 'Reference' },
          ]} rows={t.movements} />}
          <Callout tone="info">Every row here comes from the append-only tables <code>inventory_daily</code>, <code>brain_events</code>, <code>replenishment_lines</code> and <code>inventory_movements</code> for this run.</Callout>
        </>
      );
    }}</Loader>
  );
}
