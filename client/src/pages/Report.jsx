import React, { useEffect } from 'react';
import { NavLink, useParams, useLocation } from 'react-router-dom';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, ReferenceLine, Cell,
} from 'recharts';
import { useApi, Loader, Section, Stat, StatGrid, DataTable, ProductLink, DayLink, ChartCard, Tooltipish, Badge, Callout } from '../components/ui.jsx';
import { money, money2, num, pct, SERIES, MISSION_COLORS } from '../format.js';
import Assurance from './Assurance.jsx';

export default function Report() {
  const { runId, part } = useParams();
  const st = useApi(`/runs/${runId}/report`);
  const parts = [['1', 'Part 1 · Business Performance'], ['2', 'Part 2 · Inventory & Autonomous Operations'], ['3', 'Part 3 · Diagnosis & Recommendations'], ['4', 'Part 4 · Commercial Assurance']];
  return (
    <>
      <div className="subtabs">
        {parts.map(([p, l]) => <NavLink key={p} to={`/run/${runId}/report/${p}`}>{l}</NavLink>)}
      </div>
      {part === '4' ? <Assurance embedded /> : (
        <Loader state={st}>{(rep) => (part === '1' ? <Part1 rep={rep} /> : part === '2' ? <Part2 rep={rep} /> : <Part3 rep={rep} />)}</Loader>
      )}
    </>
  );
}

const productCols = (extra = []) => [
  { key: 'name', label: 'Product', render: (r) => <ProductLink id={r.id} name={r.name} /> },
  { key: 'category', label: 'Category' },
  ...extra,
];

function Part1({ rep }) {
  const { store: s, shopper: sh, daily, categories } = rep.part1;
  return (
    <>
      <Section title="Part 1 — Business performance" subtitle="Client question: what happened to the business over the 60 days?">
        <Callout tone="info" title="In brief:">
          Over {s.days} days the store served {num(s.totalCustomers)} customers ({num(sh.avgCustomersPerDay, 0)}/day) and took {money(s.salesRevenue)}.
          That produced {money(s.grossProfit)} gross profit ({pct(s.grossMarginPct)}), or {money(s.grossProfitAfterWriteOff)} after {money(s.writeOffValue)} of expiry write-off.
          Ready-to-eat lunch trade is the largest earner. Weekdays carry the volume, while weekends bring fewer but larger baskets.
          Operating cash grew from {money(s.openingCash)} to {money(s.closingCash)} because takings far exceeded replenishment spend. This is before rent and other costs, which are outside the model.
        </Callout>
        <h3>Store performance</h3>
        <StatGrid>
          <Stat label="Total customers" value={num(s.totalCustomers)} sub={`${num(s.walkOutCustomers)} left without buying`} />
          <Stat label="Total transactions" value={num(s.totalTransactions)} />
          <Stat label="Units sold" value={num(s.totalUnitsSold)} />
          <Stat label="Sales revenue" value={money2(s.salesRevenue)} />
          <Stat label="COGS" value={money2(s.cogs)} />
          <Stat label="Gross profit" value={money2(s.grossProfit)} sub={`${pct(s.grossMarginPct)} margin`} />
          <Stat label="Expiry / write-off value" value={money2(s.writeOffValue)} sub={`${num(s.writeOffUnits)} units at cost`} tone="warning" />
          <Stat label="GP after write-off" value={money2(s.grossProfitAfterWriteOff)} />
          <Stat label="Closing operating cash" value={money2(s.closingCash)} sub={`opening ${money(s.openingCash)} + revenue − ${money(s.replenishmentSpend)} spend`} />
          <Stat label="Closing inventory value" value={money2(s.closingInventoryValue)} sub={`${num(s.closingInventoryUnits)} units (opened at ${money(s.openingInventoryValue)})`} />
        </StatGrid>
      </Section>

      <Section title="Shopper and basket performance">
        <StatGrid>
          <Stat label="Avg customers / day" value={num(sh.avgCustomersPerDay, 1)} />
          <Stat label="Avg basket size" value={`${num(sh.avgBasketUnits, 2)} units`} />
          <Stat label="Avg transaction value" value={money2(sh.avgTransactionValue)} />
          <Stat label="Opening ramp-up" value={`${num(sh.ramp.firstWeekAvgCustomers, 0)} → ${num(sh.ramp.lastWeekAvgCustomers, 0)}`} sub="customers/day, week 1 → week 9" />
        </StatGrid>
        <DataTable columns={[
          { key: 'seg', label: 'Segment' }, { key: 'days', label: 'Days', align: 'right' },
          { key: 'avgCustomers', label: 'Avg customers/day', align: 'right', render: (r) => num(r.avgCustomers, 1) },
          { key: 'avgRevenue', label: 'Avg revenue/day', align: 'right', render: (r) => money(r.avgRevenue) },
          { key: 'avgBasketUnits', label: 'Avg basket (units)', align: 'right', render: (r) => num(r.avgBasketUnits, 2) },
          { key: 'avgTransactionValue', label: 'Avg transaction', align: 'right', render: (r) => money2(r.avgTransactionValue) },
        ]} rows={[{ seg: 'Weekday (Mon–Fri)', ...sh.weekday }, { seg: 'Weekend (Sat–Sun)', ...sh.weekend }]} />
        <div className="grid2">
          <ChartCard title="Customers per day across the 60 days" note="Weekend days are drawn in orange. Note the opening ramp-up over the first three weeks.">
            <ResponsiveContainer>
              <BarChart data={daily} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={10} /><YAxis fontSize={10} />
                <Tooltip content={<Tooltipish labelFmt={(l, p) => `Day ${l} (${p?.[0]?.payload.weekday}${p?.[0]?.payload.rain ? ', rain' : ''})`} />} />
                <Bar dataKey="customers" name="Customers" radius={[3, 3, 0, 0]}>
                  {daily.map((d) => <Cell key={d.day} fill={d.isWeekend ? SERIES[1] : SERIES[0]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Average customers per trading hour" note="Weekday lunch peak (12:00–14:00) vs a flatter weekend profile.">
            <ResponsiveContainer>
              <LineChart data={sh.hourly} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="hour" fontSize={10} /><YAxis fontSize={10} />
                <Tooltip content={<Tooltipish fmt={(v) => num(v, 1)} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Line dataKey="weekday" name="Weekday" stroke={SERIES[0]} strokeWidth={2} dot={false} />
                <Line dataKey="weekend" name="Weekend" stroke={SERIES[1]} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <div className="grid2">
          <DataTable dense columns={[
            { key: 'label', label: 'Shopping mission', render: (m) => <span><span className="dot" style={{ background: MISSION_COLORS[m.mission] }} />{m.label}</span> },
            { key: 'customers', label: 'Customers', align: 'right', render: (m) => num(m.customers) },
            { key: 'sharePct', label: 'Share', align: 'right', render: (m) => pct(m.sharePct) },
            { key: 'avgUnits', label: 'Units/basket', align: 'right', render: (m) => num(m.avgUnits, 2) },
            { key: 'avgValue', label: 'Avg basket', align: 'right', render: (m) => money2(m.avgValue) },
            { key: 'revenueSharePct', label: 'Revenue share', align: 'right', render: (m) => pct(m.revenueSharePct) },
          ]} rows={sh.missions} />
          <DataTable dense columns={[
            { key: 'weekday', label: 'Weekday' }, { key: 'days', label: 'Days', align: 'right' },
            { key: 'avgCustomers', label: 'Avg customers', align: 'right', render: (r) => num(r.avgCustomers, 1) },
            { key: 'avgRevenue', label: 'Avg revenue', align: 'right', render: (r) => money(r.avgRevenue) },
          ]} rows={sh.byWeekday} />
        </div>
        <p className="muted small">Weather: {sh.weather.rainDays} rain days. Weekday rain days averaged {num(sh.weather.weekdayRainAvgCustomers, 0)} customers vs {num(sh.weather.weekdayDryAvgCustomers, 0)} on dry weekdays. Umbrellas sold {sh.weather.umbrellaUnitsRain} units on rain days vs {sh.weather.umbrellaUnitsDry} on dry days.</p>
      </Section>

      <Section title="Product and category performance">
        <div className="grid2">
          <ChartCard title="Revenue and gross profit by category (A$)" height={300}>
            <ResponsiveContainer>
              <BarChart data={categories} layout="vertical" margin={{ top: 6, right: 16, left: 40, bottom: 0 }}>
                <CartesianGrid stroke="#eee" horizontal={false} /><XAxis type="number" fontSize={10} tickFormatter={(v) => `${v / 1000}k`} />
                <YAxis type="category" dataKey="category" fontSize={10} width={120} />
                <Tooltip content={<Tooltipish fmt={(v) => money(v)} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Revenue" fill={SERIES[0]} radius={[0, 3, 3, 0]} />
                <Bar dataKey="grossProfit" name="Gross profit" fill={SERIES[2]} radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <DataTable dense columns={[
            { key: 'category', label: 'Category' }, { key: 'unitsSold', label: 'Units', align: 'right', render: (c) => num(c.unitsSold) },
            { key: 'revenue', label: 'Revenue', align: 'right', render: (c) => money(c.revenue) },
            { key: 'grossProfit', label: 'Gross profit', align: 'right', render: (c) => money(c.grossProfit) },
            { key: 'grossMarginPct', label: 'GM %', align: 'right', render: (c) => pct(c.grossMarginPct) },
            { key: 'writeOffValue', label: 'Write-off', align: 'right', render: (c) => money(c.writeOffValue) },
          ]} rows={categories} />
        </div>
        <div className="grid2">
          <div>
            <h3>Top-selling products (by revenue)</h3>
            <DataTable dense columns={productCols([
              { key: 'unitsSold', label: 'Units', align: 'right', render: (r) => num(r.unitsSold) },
              { key: 'revenue', label: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
              { key: 'grossProfit', label: 'GP', align: 'right', render: (r) => money(r.grossProfit) },
            ])} rows={rep.part1.topByRevenue} />
          </div>
          <div>
            <h3>Weak / slow-selling products (lowest units per day)</h3>
            <DataTable dense columns={productCols([
              { key: 'unitsPerDay', label: 'Units/day', align: 'right', render: (r) => num(r.unitsPerDay, 2) },
              { key: 'actualVsPlanPct', label: 'vs plan', align: 'right', render: (r) => pct(r.actualVsPlanPct) },
              { key: 'closingQty', label: 'Closing stock', align: 'right' },
            ])} rows={rep.part1.weakProducts} />
          </div>
        </div>
        <details><summary>All products – 60-day performance</summary>
          <DataTable dense pageSize={25} columns={productCols([
            { key: 'unitsSold', label: 'Units', align: 'right' }, { key: 'revenue', label: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
            { key: 'grossProfit', label: 'GP', align: 'right', render: (r) => money(r.grossProfit) },
            { key: 'writeOffValue', label: 'Write-off', align: 'right', render: (r) => money(r.writeOffValue) },
            { key: 'lostUnits', label: 'Lost units', align: 'right' }, { key: 'stockoutDays', label: 'Stockout days', align: 'right' },
            { key: 'closingQty', label: 'Closing qty', align: 'right' },
          ])} rows={rep.products} initialSort={{ key: 'revenue', dir: 'desc' }} />
        </details>
      </Section>
    </>
  );
}

function Part2({ rep }) {
  const inv = rep.part2.inventory, br = rep.part2.brain;
  return (
    <>
      <Section title="Part 2 — Inventory and autonomous operations" subtitle="Client question: what operational problems occurred, and what did the Store Brain do?">
        <Callout tone="info" title="In brief:">
          Nearly all operational problems are in short-life fresh food. There were {inv.stockoutEvents} stockout events across {inv.productsWithStockouts} products ({num(inv.lostUnits)} units of demand lost; another {num(inv.substitutedUnits)} units were saved by shoppers substituting), and {money(inv.writeOffValue)} was written off on expiry ({pct(inv.writeOffPctOfPerishablePurchases)} of perishable purchases).
          {' '}{inv.slowMoverCount} slow movers came from the opening range. Every night the Brain ordered within available cash, and the cash constraint never bound ({inv.replenishment.cashConstrainedLines} constrained lines).
        </Callout>
        <h3>Inventory health</h3>
        <StatGrid>
          <Stat label="Stockout events" value={num(inv.stockoutEvents)} sub={`${inv.productsWithStockouts} products affected`} tone="critical" />
          <Stat label="Low-stock events" value={num(inv.lowStockEvents)} />
          <Stat label="Lost demand" value={`${num(inv.lostUnits)} units`} sub={`≈ ${money(inv.lostRevenueEst)} revenue; ${num(inv.substitutedUnits)} substituted`} tone="warning" />
          <Stat label="Expired / written off" value={`${num(inv.writeOffUnits)} units`} sub={`${money2(inv.writeOffValue)} at cost · ${pct(inv.perishableWasteRatePct)} of perishable units`} tone="warning" />
          <Stat label="Slow-moving products" value={inv.slowMoverCount} sub={`${money(inv.slowMoverValueAtFlag)} at cost when flagged`} tone="serious" />
          <Stat label="Replenishment" value={`${num(inv.replenishment.units)} units`} sub={`${inv.replenishment.orders} orders · ${money(inv.replenishment.spend)}`} />
          <Stat label="Cash-constrained orders" value={inv.replenishment.cashConstrainedLines} sub={`lowest cash before an order ${money(inv.replenishment.minCashBeforeOrder)}`} tone={inv.replenishment.cashConstrainedLines ? 'critical' : 'good'} />
          <Stat label="Closing inventory" value={money(inv.closing.value)} sub={`${num(inv.closing.units)} units (opening ${money(inv.closing.openingValue)})`} />
        </StatGrid>
        <div className="grid2">
          <ChartCard title="Stockout events per day" note={`Days 1–30: ${inv.halves.stockouts[0]} · Days 31–60: ${inv.halves.stockouts[1]}`}>
            <ResponsiveContainer>
              <BarChart data={inv.daily} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={10} /><YAxis fontSize={10} allowDecimals={false} />
                <Tooltip content={<Tooltipish labelFmt={(l, p) => `Day ${l} (${p?.[0]?.payload.weekday})`} />} />
                <Bar dataKey="stockouts" name="Stockouts" fill={SERIES[7]} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Expiry write-off per day (A$ at cost)" note={`Days 1–30: ${money(inv.halves.writeOffValue[0])} · Days 31–60: ${money(inv.halves.writeOffValue[1])}`}>
            <ResponsiveContainer>
              <BarChart data={inv.daily} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={10} /><YAxis fontSize={10} />
                <Tooltip content={<Tooltipish fmt={(v) => money2(v)} labelFmt={(l, p) => `Day ${l} (${p?.[0]?.payload.weekday})`} />} />
                <Bar dataKey="writeOffValue" name="Write-off" fill={SERIES[1]} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <div className="grid2">
          <DataTable dense columns={[
            { key: 'weekday', label: 'Weekday' }, { key: 'stockouts', label: 'Stockouts', align: 'right' },
            { key: 'lostUnits', label: 'Lost units', align: 'right' }, { key: 'writeOffValue', label: 'Write-off', align: 'right', render: (r) => money(r.writeOffValue) },
          ]} rows={inv.byWeekday} />
          <ChartCard title="Closing inventory value (A$ at cost)" height={200} note="Falls from the deep opening buy toward a lean working level.">
            <ResponsiveContainer>
              <LineChart data={inv.daily} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="day" fontSize={10} /><YAxis fontSize={10} tickFormatter={(v) => `${v / 1000}k`} />
                <Tooltip content={<Tooltipish fmt={(v) => money(v)} labelFmt={(l) => `Day ${l}`} />} />
                <Line dataKey="inventoryValue" name="Inventory value" stroke={SERIES[6]} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <div className="grid2">
          <div>
            <h3>Stockouts by product</h3>
            <DataTable dense columns={productCols([
              { key: 'stockoutDays', label: 'Stockout days', align: 'right' }, { key: 'lostUnits', label: 'Lost units', align: 'right' },
              { key: 'lostRevenueEst', label: 'Lost revenue', align: 'right', render: (r) => money(r.lostRevenueEst) },
            ])} rows={inv.stockoutProducts} />
          </div>
          <div>
            <h3>Expiry write-off by product</h3>
            <DataTable dense columns={productCols([
              { key: 'shelfLifeDays', label: 'Shelf life', align: 'right' }, { key: 'writeOffUnits', label: 'Units', align: 'right' },
              { key: 'writeOffValue', label: 'Value', align: 'right', render: (r) => money2(r.writeOffValue) },
            ])} rows={inv.wasteProducts} />
            <p className="muted small">By category: {inv.wasteByCategory.map((c) => `${c.category} ${money(c.value)} (${c.units} units)`).join(' · ')}</p>
          </div>
        </div>
        <h3>Slow-moving products</h3>
        <DataTable dense columns={productCols([
          { key: 'firstFlaggedDay', label: 'First flagged', align: 'right', render: (r) => <DayLink day={r.firstFlaggedDay} /> },
          { key: 'qtyAtFlag', label: 'Stock when flagged', align: 'right' },
          { key: 'coverAtFlag', label: 'Cover when flagged', align: 'right', render: (r) => (r.coverAtFlag ? `${num(r.coverAtFlag, 0)} days` : r.wasteRateAtFlag != null ? `waste ${pct(r.wasteRateAtFlag * 100, 0)}` : '–') },
          { key: 'valueAtFlag', label: 'Value when flagged', align: 'right', render: (r) => money(r.valueAtFlag) },
          { key: 'actualVsPlanPct', label: 'Sales vs plan', align: 'right', render: (r) => pct(r.actualVsPlanPct) },
          { key: 'closingQty', label: 'Day-60 stock', align: 'right' },
          { key: 'alerts', label: 'Alerts', align: 'right' },
        ])} rows={inv.slowMovers} />
        <div className="grid2">
          <div>
            <h3>Replenishment by reason</h3>
            <DataTable dense columns={[
              { key: 'reason', label: 'Reason', render: (r) => <Badge value={r.reason} tone={r.reason === 'SOLD_OUT' ? 'critical' : r.reason === 'LOW_STOCK' ? 'warning' : 'info'} /> },
              { key: 'lines', label: 'Order lines', align: 'right' }, { key: 'units', label: 'Units', align: 'right', render: (r) => num(r.units) },
              { key: 'spend', label: 'Spend', align: 'right', render: (r) => money(r.spend) },
              { key: 'constrained', label: 'Cash-constrained', align: 'right' },
            ]} rows={inv.replenishment.byReason} />
          </div>
          <div>
            <h3>Closing inventory position (Day {rep.part1.store.days})</h3>
            <DataTable dense columns={[
              { key: 'status', label: 'Status at close', render: (r) => <Badge value={r.status} /> },
              { key: 'products', label: 'Products', align: 'right' }, { key: 'value', label: 'Value at cost', align: 'right', render: (r) => money(r.value) },
            ]} rows={inv.closing.byStatus} />
          </div>
        </div>
      </Section>

      <Section title="Store Brain operations" subtitle="Each alert type and how many times it occurred. Event types that never fired are shown as 0.">
        <DataTable dense columns={[
          { key: 'type', label: 'Event type', render: (r) => <Badge value={r.type} tone={r.count === 0 ? 'info' : ['STOCKOUT', 'SOLD_OUT', 'CASH_CONSTRAINED'].includes(r.type) ? 'critical' : ['LOW_STOCK', 'EXPIRY_WARNING', 'EXPIRED_REMOVED'].includes(r.type) ? 'warning' : r.type === 'SLOW_MOVER' ? 'serious' : 'info'} /> },
          { key: 'count', label: 'Count', align: 'right' },
          { key: 'resp', label: 'Response', render: (r) => RESPONSES[r.type] },
        ]} rows={br.eventCounts} />
        <h3>Material cases: condition → action → recorded outcome</h3>
        {br.caseFiles.map((c) => (
          <div className="case" key={c.kind}>
            <div className="case-head"><Badge value={c.kind} tone="serious" /> <ProductLink id={c.productId} name={c.productName} /></div>
            <p>{c.condition}</p>
            <DataTable dense columns={[
              { key: 'day', label: 'Day', render: (s) => <DayLink day={s.day} /> }, { key: 'detected', label: 'Condition detected' },
              { key: 'action', label: 'Store Brain action' }, { key: 'outcome', label: 'Recorded outcome' },
            ]} rows={c.steps} />
          </div>
        ))}
      </Section>
    </>
  );
}

const RESPONSES = {
  STOCKOUT: 'Real-time detection and time recorded. No intraday refill is possible.',
  SOLD_OUT: 'Top-priority order at close',
  LOW_STOCK: 'Order up to target at close',
  EXPIRY_WARNING: 'Units excluded from tomorrow\'s cover; manager notified',
  EXPIRED_REMOVED: 'Removed from sale before opening; written off at cost',
  SLOW_MOVER: 'Replenishment held / cover cut; flagged for range review',
  PERISHABLE_BUFFER_CUT: 'Safety buffer reduced after high waste',
  PERISHABLE_BUFFER_RAISE: 'Safety buffer raised after a low-waste stockout',
  REPLENISHMENT_ORDER: 'Nightly order placed within available cash',
  STORAGE_CAPPED: 'Order trimmed so stock stays within shelf + backroom capacity',
  CASH_CONSTRAINED: 'Order reduced or skipped to stay within cash',
};

function Part3({ rep }) {
  const { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); }, [hash]);
  return (
    <Section title="Part 3 — Commercial diagnosis and management recommendations" subtitle="Client question: what should the client consider next? Each finding follows Observation → Evidence → Diagnosis → Business implication → Recommendation. Every figure is computed live from this run's stored history.">
      {rep.part3.findings.map((f, i) => (
        <article className="finding" id={f.id} key={f.id}>
          <div className="finding-head">
            <span className="finding-num">Finding {i + 1}</span>
            <h3>{f.title}</h3>
            <Badge value={f.type} tone={i === 0 ? 'critical' : 'serious'} />
          </div>
          <div className="chain">
            <div><h4>Observation</h4><p>{f.observation}</p></div>
            <div><h4>Evidence</h4><ul>{f.evidence.map((e, j) => <li key={j}>{e}</li>)}</ul></div>
            <div><h4>Diagnosis</h4><p>{f.diagnosis}</p></div>
            <div><h4>Business implication</h4><p>{f.implication}</p></div>
            <div className="rec"><h4>Recommendation {i + 1}</h4><p>{f.recommendation}</p></div>
            <div className="limit"><h4>Model limitation</h4><p>{f.limitation}</p></div>
          </div>
        </article>
      ))}
      <Callout tone="warning" title="Overall qualification:">
        These findings describe how the declared model behaved, not a forecast for a real store. They show where the design (fresh-food ordering, opening range depth, reliance on weekday footfall) needs attention, and which assumptions must be calibrated with real operating data before investment decisions.
      </Callout>
    </Section>
  );
}
