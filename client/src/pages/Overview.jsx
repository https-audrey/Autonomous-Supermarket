import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { useApi, Loader, Section, Stat, StatGrid, Badge, ChartCard, Tooltipish } from '../components/ui.jsx';
import { money, money2, num, pct, SERIES } from '../format.js';

export default function Overview() {
  const { runId } = useParams();
  const run = useApi(`/runs/${runId}`);
  const report = useApi(`/runs/${runId}/report`);
  const assurance = useApi(`/runs/${runId}/assurance`);
  return (
    <Loader state={run}>{(r) => (
      <>
        <Loader state={report}>{(rep) => {
          const s = rep.part1.store;
          const [dollars, cents] = s.salesRevenue.toFixed(2).split('.');
          const a = assurance.data;
          return (
            <div className="hero">
              <div className="ticket ticket-anim" role="group" aria-label={`Sales over ${s.days} days: ${money2(s.salesRevenue)}`}>
                <div className="ticket-top"><span>Sales over {s.days} days</span><span>{r.runId}</span></div>
                <div>
                  <div className="ticket-price" aria-hidden="true">
                    <span className="cur">A$</span><span className="big">{Number(dollars).toLocaleString('en-AU')}</span><span className="cents">.{cents}</span>
                  </div>
                  <p className="ticket-caption">{num(s.totalTransactions)} sales to {num(s.totalCustomers)} customers, earning {money(s.grossProfit)} gross profit at {pct(s.grossMarginPct)}. That is before rent and the other costs outside the model.</p>
                </div>
                <div className="ticket-foot">
                  <div className="ticket-unit">{money(s.salesRevenue / s.days)} per trading day<small>{money2(rep.part1.shopper.avgTransactionValue)} per basket · {num(rep.part1.shopper.avgBasketUnits, 2)} items</small></div>
                  <div className="barcode" aria-hidden="true" />
                </div>
              </div>
              <div className="run-facts">
                <div>
                  <h2>{r.submitted ? 'Submitted Run' : 'Additional run'}</h2>
                  <p className="muted small">{r.submitted ? 'The run every report, Daily Report and assurance check in this console refers to.' : 'A separate run. It is not the one submitted for assessment.'}</p>
                </div>
                <dl className="facts">
                  <div><dt>Run ID</dt><dd>{r.runId}</dd></div>
                  <div><dt>Status</dt><dd>{r.status === 'COMPLETED' ? `Completed, ${r.config.clientConditions.simulationDays} days` : r.status}</dd></div>
                  <div><dt>Model version</dt><dd>{r.modelVersion}</dd></div>
                  <div><dt>Random seed</dt><dd>{r.seed}</dd></div>
                  <div><dt>Opening inventory</dt><dd>{money2(r.openingInventoryCost)} of {money(r.config.clientConditions.openingInventoryBudget)}</dd></div>
                  <div><dt>Opening operating cash</dt><dd>{money(r.config.clientConditions.openingOperatingCash)}</dd></div>
                  <div><dt>Recorded</dt><dd>{new Date(r.createdAt).toLocaleString()}</dd></div>
                  <div><dt>Closing cash</dt><dd>{money(s.closingCash)}</dd></div>
                </dl>
                {a ? (
                  <Link to={`/run/${runId}/assurance`} className={`health ${a.overall === 'PASS' ? '' : 'bad'}`}>
                    <Badge value={a.overall} /> {a.summary.passed} of {a.summary.checks} integrity checks pass · {a.history.daysRetained}/{a.history.daysExpected} days retained
                  </Link>
                ) : <div className="health">Checking the stored history…</div>}
              </div>
            </div>
          );
        }}</Loader>
        <Loader state={report}>{(rep) => {
          const s = rep.part1.store;
          return (
            <>
              <Section title="The 60 days at a glance" subtitle="Every figure is calculated from this run's stored history. The 60-Day Report has the detail behind each one.">
                <StatGrid>
                  <Stat label="Sales revenue" value={money(s.salesRevenue)} sub={`${num(s.totalTransactions)} transactions`} />
                  <Stat label="Gross profit" value={money(s.grossProfit)} sub={`${pct(s.grossMarginPct)} margin`} />
                  <Stat label="Expiry write-off" value={money(s.writeOffValue)} sub={`${num(s.writeOffUnits)} units at cost`} tone="warning" />
                  <Stat label="Customers" value={num(s.totalCustomers)} sub={`${num(rep.part1.shopper.avgCustomersPerDay, 1)} / day`} />
                  <Stat label="Lost demand (stockouts)" value={`${num(rep.part2.inventory.lostUnits)} units`} sub={`≈ ${money(rep.part2.inventory.lostRevenueEst)} revenue`} tone="warning" />
                  <Stat label="Closing operating cash" value={money(s.closingCash)} sub={`from ${money(s.openingCash)}`} />
                  <Stat label="Closing inventory" value={money(s.closingInventoryValue)} sub={`${num(s.closingInventoryUnits)} units at cost`} />
                  <Stat label="Replenishment spend" value={money(s.replenishmentSpend)} sub={`${rep.part2.inventory.replenishment.orders} nightly orders`} />
                </StatGrid>
              </Section>
              <div className="grid2">
                <ChartCard title="Daily sales revenue (A$)" note="Dashed line = 60-day average. Click a day in the Daily Reports tab for detail.">
                  <ResponsiveContainer>
                    <LineChart data={rep.part1.daily} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid stroke="#eee" vertical={false} />
                      <XAxis dataKey="day" tickLine={false} fontSize={11} />
                      <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
                      <Tooltip content={<Tooltipish fmt={(v) => money(v)} labelFmt={(l, p) => `Day ${l} (${p?.[0]?.payload.weekday})`} />} />
                      <ReferenceLine y={s.salesRevenue / s.days} stroke="#999" strokeDasharray="4 4" />
                      <Line dataKey="revenue" name="Revenue" stroke={SERIES[0]} strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
                <div className="card">
                  <h3>What the client should consider next</h3>
                  <ol className="findings-list">
                    {rep.part3.findings.map((f) => (
                      <li key={f.id}><Link to={`/run/${runId}/report/3#${f.id}`}><b>{f.title}</b></Link><br /><span className="muted small">{f.type}</span></li>
                    ))}
                  </ol>
                  <p className="muted small">Each finding runs from observation and evidence to a recommendation in Part 3 of the 60-Day Report.</p>
                </div>
              </div>
              <Section title="How to audit this report">
                <ol className="howto">
                  <li><Link to={`/run/${runId}/model`}>Model Declaration</Link>: the frozen assumptions, product data and Store Brain rules of this run.</li>
                  <li><Link to={`/run/${runId}/report/1`}>60-Day Report</Link>: Parts 1–4. Product names link to a product trace, and day numbers link to that day's Daily Report.</li>
                  <li><Link to={`/run/${runId}/day/1`}>Daily Reports</Link>: pick any of Days 1–60. Each day lists customers, transactions (drill into the line items), stock movements, expiries, Store Brain alerts and orders.</li>
                  <li><Link to={`/run/${runId}/assurance`}>Commercial Assurance</Link>: inventory, revenue and cash reconciliations recomputed live from the stored records.</li>
                </ol>
              </Section>
            </>
          );
        }}</Loader>
      </>
    )}</Loader>
  );
}
