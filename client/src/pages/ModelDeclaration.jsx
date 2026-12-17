import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useApi, Loader, Section, DataTable, ProductLink, ChartCard, Tooltipish, Badge } from '../components/ui.jsx';
import { money, money2, num, pct, SERIES, MISSION_COLORS } from '../format.js';

const HOURS = Array.from({ length: 16 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`);

function expectedArrivals(cm, dayType) {
  const base = cm.weekdayBaseCustomers * (dayType === 'weekday' ? 1.0 : (cm.dayOfWeekFactor.Sat + cm.dayOfWeekFactor.Sun) / 2);
  return HOURS.map((h, i) => {
    const row = { hour: h };
    for (const [m, share] of Object.entries(cm.missionShare[dayType])) {
      const prof = cm.missions[m].hourly[dayType];
      const sum = prof.reduce((a, b) => a + b, 0);
      row[m] = Math.round(base * share * (prof[i] / sum) * 10) / 10;
    }
    return row;
  });
}

export default function ModelDeclaration() {
  const { runId } = useParams();
  const st = useApi(`/runs/${runId}`);
  const rep = useApi(`/runs/${runId}/report`);
  return <Loader state={st}>{(r) => <Declaration r={r} rep={rep.data} runId={runId} />}</Loader>;
}

function Declaration({ r, rep, runId }) {
  const cc = r.config.clientConditions, cm = r.config.customerModel, br = r.config.brainRules;
  const products = r.products;
  const cats = useMemo(() => {
    const m = {};
    for (const p of products) {
      const c = (m[p.category] ??= { category: p.category, products: 0, perishable: 0, openingValue: 0, units: 0, retail: 0 });
      c.products++; c.perishable += p.perishable ? 1 : 0; c.openingValue += p.openingValue; c.units += p.initialQty; c.retail += p.unitPrice * p.initialQty;
    }
    return Object.values(m).map((c) => ({ ...c, marginPct: (1 - c.openingValue / c.retail) * 100 }));
  }, [products]);
  const wd = expectedArrivals(cm, 'weekday'), we = expectedArrivals(cm, 'weekend');
  const avgItems = (bi) => Object.entries(bi).reduce((a, [k, w]) => a + Number(k) * w, 0) / Object.values(bi).reduce((a, b) => a + b, 0);

  return (
    <>
      <Section title={r.submitted ? `Model Declaration — Submitted Run ${r.runId}` : `Model Declaration — ${r.runId} (not the Submitted Run)`} subtitle={`Frozen configuration of ${r.runId} (model ${r.modelVersion}, seed ${r.seed}). Changing any assumption below requires a new run – this run cannot be edited.`}>
        <h3>Client conditions (brief §3) and how this run applies them</h3>
        <DataTable dense columns={[
          { key: 'c', label: 'Client condition' }, { key: 'b', label: 'Requirement in the brief' }, { key: 'a', label: 'Applied in this run' },
          { key: 'ok', label: 'Status', render: (x) => <Badge value={x.ok ? 'PASS' : 'FAIL'} /> },
        ]} rows={[
          { c: 'Location', b: 'Swanston Street / Melbourne Town Hall vicinity, Melbourne CBD.', a: `${cc.location}. CBD office, student, visitor and resident shoppers are reflected in the six shopping missions and the local-appeal factors.`, ok: true },
          { c: 'Store format', b: 'Small autonomous IGA-style supermarket.', a: `${products.length} products in ${cats.length} categories (grocery, fresh, chilled, ready-to-eat, drinks, snacks, household, personal). A fictional educational scenario, not affiliated with IGA.`, ok: true },
          { c: 'On-site staffing', b: 'No staff physically present during normal operation; a company manager monitors the store remotely.', a: 'No staff actions are modelled: no intraday refills and no manual order approval. The Store Brain orders autonomously, and the manager sees alerts and reports in this console.', ok: true },
          { c: 'Simulation period', b: '60 consecutive simulated days.', a: `${cc.simulationDays} consecutive days (Day 1 = Monday), trading ${String(cc.tradingHours.open).padStart(2, '0')}:00–${cc.tradingHours.close}:00 every day. All 60 days are stored.`, ok: cc.simulationDays === 60 },
          { c: 'Opening inventory budget', b: 'Maximum A$40,000 for the initial inventory. Unused inventory budget does not become operating cash.', a: <span>Σ(unit purchase cost × initial quantity) = <b>{money2(r.openingInventoryCost)}</b> ≤ {money(cc.openingInventoryBudget)}. The unused {money2(cc.openingInventoryBudget - r.openingInventoryCost)} is <b>not</b> added to cash. Funded separately, not deducted from operating cash.</span>, ok: r.openingInventoryCost <= cc.openingInventoryBudget },
          { c: 'Opening operating cash', b: 'A$15,000 available at the start of Day 1 for replenishment.', a: `${money(cc.openingOperatingCash)} is the first cash-ledger entry. Sales revenue is added to it, and only replenishment orders are paid from it.`, ok: cc.openingOperatingCash === 15000 },
        ]} />
        <div className="formula">Σ (unit purchase cost × initial quantity) over {products.length} products = {money2(r.openingInventoryCost)} ≤ A$40,000 ✓ (see the full product table in Section 1 and the budget check in Commercial Assurance)</div>
        <div className="grid2">
          <div className="card">
            <h3>Model boundary</h3>
            <p><b>Outside the model boundary (brief §3):</b> premises, rent, fit-out, refrigeration, utilities, insurance, autonomous-store hardware and corporate overhead.</p>
            <p><b>Outside the simulation (brief §5):</b> physical supplier delivery and shelf-filling. Ordered stock simply becomes available before the next opening.</p>
            <p><b>Also excluded by this model's design:</b> remote-manager and payment-processing costs, theft/shrinkage, customer returns and GST. Revenue and gross profit are therefore <b>not</b> net profit.</p>
          </div>
          <div className="card">
            <h3>Inside the model</h3>
            <p>Customers and their shopping missions; product demand; sales transactions; stock held by receipt lot with expiry; expiry write-off at cost; the Store Brain's alerts and replenishment; and the operating-cash ledger.</p>
            <p><b>Daily cycle (brief §5):</b> receive last night's order → remove expired stock → customers shop → Store Brain close review and order (cost deducted when placed). The lead time is one day, and no order is placed after the close of Day 60.</p>
            <p><b>Markdowns:</b> not implemented (optional in the brief). Every unit sells at list price.</p>
            <p><b>Randomness:</b> a seeded generator (mulberry32). The seed is stored with the run; a new run uses a new seed, so its results differ.</p>
          </div>
        </div>
      </Section>

      <Section title="Material assumptions at a glance" subtitle="The assumptions a reader needs to understand this run, and where each one can be traced in the stored history.">
        <DataTable dense columns={[
          { key: 'area', label: 'Area' }, { key: 'assumption', label: 'Material assumption' }, { key: 'trace', label: 'Trace it in this run', render: (x) => x.trace },
        ]} rows={[
          { area: 'Product world', assumption: `${products.length} products in ${cats.length} categories with fixed cost and price, perishable flag and shelf life, supplier case pack, popularity weight and storage capacity. Opening stock A$${num(r.openingInventoryCost)} at cost (≤ A$40,000).`,
            trace: <span><a href="#s1">Section 1</a> · e.g. <Link to={`/run/${runId}/product/RTE03`}>Sushi Roll trace</Link> · <Link to={`/run/${runId}/assurance`}>budget check</Link></span> },
          { area: 'Customer / demand model', assumption: `Poisson arrivals: ${cm.weekdayBaseCustomers}/day base × day-of-week × opening ramp-up × rain × noise, across 6 shopping missions. Product choice = popularity × local appeal × mission affinity × weather. Out-of-stock items are substituted or lost.`,
            trace: <span><a href="#s2">Sections 2–3</a> · <a href="#s8">declared vs realised</a> · <Link to={`/run/${runId}/report/1`}>Part 1 shopper results</Link> · <Link to={`/run/${runId}/day/12`}>Day 12 hourly missions</Link></span> },
          { area: 'Expiry handling', assumption: 'Stock is held in lots with an expiry day. Sales take the earliest-expiring lot first; nothing is sold on or after its expiry day. Expired lots are removed before opening and written off at cost. There are no markdowns.',
            trace: <span><a href="#s4">Section 4</a> · {rep ? <Link to={`/run/${runId}/day/${rep.part1.shopper.firstExpiryDay}`}>first expiry removal (Day {rep.part1.shopper.firstExpiryDay})</Link> : 'first expiry day'} · <Link to={`/run/${runId}/brain`}>EXPIRED_REMOVED log</Link> · <Link to={`/run/${runId}/assurance`}>"no expired product sold" check</Link></span> },
          { area: 'Store Brain logic', assumption: 'Rule-based. A 7-day stockout-corrected forecast drives stockout, sold-out, low-stock, expiry, slow-mover and storage rules. One nightly order with a 1-day lead time, prioritised and limited by operating cash and storage capacity. No order after Day 60.',
            trace: <span><a href="#s5">Sections 5–6</a> · <Link to={`/run/${runId}/brain`}>Store Brain Log</Link> · <Link to={`/run/${runId}/report/2`}>Part 2 material cases</Link></span> },
          { area: 'Cash and boundary', assumption: 'A$15,000 operating cash plus sales revenue funds replenishment only. Rent, staff, utilities, theft and GST are outside the model, so gross profit is not net profit.',
            trace: <span><a href="#s6">Section 6</a> · <Link to={`/run/${runId}/assurance`}>cash reconciliation</Link></span> },
        ]} />
      </Section>

      <Section id="s1" title="1. Product world" subtitle={`${products.length} products in ${cats.length} categories. The range and the opening order are modelling decisions (AI-assisted draft, reviewed and edited; see the README).`}>
        <DataTable dense columns={[
          { key: 'category', label: 'Category' }, { key: 'products', label: 'Products', align: 'right' },
          { key: 'perishable', label: 'Perishable', align: 'right' }, { key: 'units', label: 'Opening units', align: 'right', render: (c) => num(c.units) },
          { key: 'openingValue', label: 'Opening value (cost)', align: 'right', render: (c) => money(c.openingValue) },
          { key: 'marginPct', label: 'Retail margin', align: 'right', render: (c) => pct(c.marginPct) },
        ]} rows={cats} initialSort={{ key: 'openingValue', dir: 'desc' }} />
        <p className="muted small">Opening stock: {r.config.catalogueMeta.openingRule} Storage capacity: {br.storage.rule} Planned demand is the pre-opening estimate from the generic popularity model. It deliberately leaves out "local appeal" (see Section 2), because the client has no trading history.</p>
        <details><summary>Full product table ({products.length} products)</summary>
          <DataTable dense maxHeight={520} columns={[
            { key: 'id', label: 'ID', render: (p) => <ProductLink id={p.id} name={p.id} /> }, { key: 'name', label: 'Product (pack)' },
            { key: 'category', label: 'Category' }, { key: 'unitCost', label: 'Cost', align: 'right', render: (p) => money2(p.unitCost) },
            { key: 'unitPrice', label: 'Price', align: 'right', render: (p) => money2(p.unitPrice) }, { key: 'marginPct', label: 'Margin', align: 'right', render: (p) => pct(p.marginPct) },
            { key: 'initialQty', label: 'Initial qty', align: 'right' }, { key: 'openingValue', label: 'Opening value', align: 'right', render: (p) => money2(p.openingValue) },
            { key: 'perishable', label: 'Perishable', render: (p) => (p.perishable ? 'Yes' : 'No') },
            { key: 'shelfLifeDays', label: 'Shelf life (d)', align: 'right', render: (p) => p.shelfLifeDays ?? '–' },
            { key: 'casePack', label: 'Case', align: 'right' }, { key: 'popularity', label: 'Popularity wt', align: 'right' },
            { key: 'planningDailyUnits', label: 'Planned /day', align: 'right' },
            { key: 'storageCapacity', label: 'Capacity', align: 'right' },
            { key: 'rule', label: 'Special rule', render: (p) => [p.minQty != null ? `min/max ${p.minQty}/${p.maxQty}` : null, p.maxPerTransaction ? `max ${p.maxPerTransaction} per transaction` : null].filter(Boolean).join('; '), sortValue: (p) => (p.minQty != null || p.maxPerTransaction ? 1 : 0) },
            { key: 'local', label: 'Local appeal', align: 'right', render: (p) => cm.localAppeal?.[p.id] ?? 1, sortValue: (p) => cm.localAppeal?.[p.id] ?? 1 },
          ]} rows={products} />
        </details>
      </Section>

      <Section id="s2" title="2. How customer activity is generated" subtitle={cm.description}>
        <div className="formula">Expected customers(day) = {cm.weekdayBaseCustomers} × day-of-week factor × ramp-up × weather × lognormal noise (σ = {cm.dailyNoiseSigma})</div>
        <div className="grid2">
          <div className="card">
            <h3>Day and weather effects</h3>
            <table className="kvtable"><tbody>
              <tr><td>Day-of-week factor</td><td>{Object.entries(cm.dayOfWeekFactor).map(([k, v]) => `${k} ${v}`).join(' · ')}</td></tr>
              <tr><td>Opening ramp-up</td><td>Starts at {cm.rampUp.startFactor} on Day 1 and rises linearly to 1.0 by Day {cm.rampUp.fullByDay} (new-store awareness)</td></tr>
              <tr><td>Rain</td><td>{pct(cm.weather.rainProbability * 100, 0)} chance each day. Footfall × {cm.weather.rainFootfallFactor}; umbrella demand × {cm.weather.umbrellaDemandMultiplier}</td></tr>
              <tr><td>Arrivals</td><td>Poisson count for each mission and trading hour, with a random minute within the hour. Customers are then served in time order, so early shoppers can empty a shelf for later ones.</td></tr>
            </tbody></table>
          </div>
          <ChartCard title="Expected arrivals per hour – weekday (by mission)" height={230}>
            <ResponsiveContainer>
              <LineChart data={wd} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="hour" fontSize={10} interval={1} /><YAxis fontSize={10} />
                <Tooltip content={<Tooltipish fmt={(v) => num(v, 1)} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
                {Object.keys(cm.missions).map((m) => <Line key={m} dataKey={m} name={cm.missions[m].label} stroke={MISSION_COLORS[m]} dot={false} strokeWidth={2} />)}
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <ChartCard title="Expected arrivals per hour – weekend day (by mission)" height={230}>
          <ResponsiveContainer>
            <LineChart data={we} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#eee" vertical={false} /><XAxis dataKey="hour" fontSize={10} /><YAxis fontSize={10} />
              <Tooltip content={<Tooltipish fmt={(v) => num(v, 1)} />} /><Legend wrapperStyle={{ fontSize: 11 }} />
              {Object.keys(cm.missions).map((m) => <Line key={m} dataKey={m} name={cm.missions[m].label} stroke={MISSION_COLORS[m]} dot={false} strokeWidth={2} />)}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </Section>

      <Section id="s3" title="3. How shopping behaviour and product demand are generated">
        <DataTable dense columns={[
          { key: 'label', label: 'Mission' }, { key: 'who', label: 'Who' },
          { key: 'wd', label: 'Weekday share', align: 'right', render: (m) => pct(m.wd * 100, 0) }, { key: 'we', label: 'Weekend share', align: 'right', render: (m) => pct(m.we * 100, 0) },
          { key: 'items', label: 'Mean items', align: 'right', render: (m) => num(m.items, 1) },
          { key: 'cats', label: 'Category preferences', render: (m) => Object.entries(m.categoryWeights).sort((a, b) => b[1] - a[1]).map(([c, w]) => `${c} ${Math.round(w * 100)}%`).join(', ') },
          { key: 'substituteProb', label: 'Substitutes if out', align: 'right', render: (m) => pct(m.substituteProb * 100, 0) },
        ]} rows={Object.entries(cm.missions).map(([k, m]) => ({ key: k, ...m, wd: cm.missionShare.weekday[k], we: cm.missionShare.weekend[k], items: avgItems(m.basketItems) }))} />
        <ol className="steps">
          <li>The customer's mission sets the <b>number of items</b> (from that mission's basket-size distribution).</li>
          <li>For each item, a <b>category</b> is drawn using the mission's category weights. A <b>product</b> within that category is then drawn in proportion to popularity × local appeal × mission affinity (×{cm.affinityMultiplier} for typical items, e.g. milk at breakfast) × weather (umbrellas on rain days). Demand is therefore deliberately non-uniform.</li>
          <li>Each line is 1 unit, or 2 units with a small probability ({pct(cm.multiUnit.default * 100, 0)} by default, {pct(cm.multiUnit.byCategory.Drinks * 100, 0)} for drinks and snacks, {pct(cm.multiUnit.stockupBulk.prob * 100, 0)} for pantry and household items on stock-up trips).</li>
          <li>If an item is unavailable (sold out, or only expired stock left), the customer may <b>substitute</b> another in-stock product from the same category (mission-specific probability). Otherwise the demand is recorded as <b>lost</b>. A customer who can buy nothing leaves without a transaction.</li>
          <li><b>Local appeal</b> ({Object.keys(cm.localAppeal ?? {}).length} products) represents CBD tastes that differ from generic popularity: for example, more instant noodles, energy drinks and sushi, and less olive oil, sunscreen and laundry liquid. The opening plan and the Store Brain's initial forecast do not know these factors, so the Brain has to learn them from sales.</li>
        </ol>
      </Section>

      <Section id="s4" title="4. Perishable stock and shelf life">
        <ul className="steps">
          <li>Every receipt creates a <b>lot</b> with its received day and expiry day (received day + shelf-life days). Opening stock is received on Day 1.</li>
          <li>Sales take stock <b>first-expiring-first-out</b>. A lot can be sold only while day &lt; expiry day. Each sale line records the earliest expiry day it drew from, as audit evidence.</li>
          <li>Before opening each day, lots that have reached their expiry day are <b>removed from sale and written off at cost</b> (an EXPIRY movement plus an EXPIRED_REMOVED alert).</li>
          <li>At close, the Brain raises an <b>EXPIRY_WARNING</b> for units that will expire before the next opening, and excludes them from tomorrow's usable cover. The daily snapshot also counts units expiring within 2 days ("near expiry").</li>
          <li>There are no markdowns, so units that are about to expire either sell at full price or are written off.</li>
        </ul>
      </Section>

      <Section id="s5" title="5. Store Brain – detection rules" subtitle={br.description}>
        <DataTable dense columns={[{ key: 'c', label: 'Condition' }, { key: 'd', label: 'Detection rule' }, { key: 'a', label: 'Autonomous response' }]} rows={[
          { c: 'Demand forecast', d: `Mean of the last ${br.forecast.windowDays} days of sales, corrected for stockouts. ${br.forecast.stockoutCensoring}; days with < ${br.forecast.minAvailabilityFraction * 100}% availability are excluded. Blended with the pre-opening plan, weighted 3 days (Days 1–6), 1 day (Days 7–13), then 0.`, a: 'Feeds every rule below' },
          { c: 'Stockout (intraday)', d: 'Stock reaches 0 during trading', a: 'STOCKOUT alert with the time. No intraday refill (no staff on site).' },
          { c: 'Sold out', d: 'Closing stock = 0', a: 'Highest-priority order tier' },
          { c: 'Low stock', d: `Non-perishable: ${br.lowStock.nonPerishable}. Perishable: ${br.lowStock.perishable}`, a: 'Second-priority order tier' },
          { c: 'Expiry', d: br.expiry.removal + '. Warning horizon: ' + br.expiry.warningHorizonDays + ' day.', a: 'Remove and write off; warn and exclude from cover' },
          { c: 'Slow-moving', d: `From Day ${br.slowMoving.fromDay}. Non-perishable: days of cover > ${br.slowMoving.nonPerishableCoverDays} and stock ≥ ${money(br.slowMoving.minStockValue)} at cost. Perishable: 7-day expired units > 7-day sold units.`, a: br.slowMoving.response + ` (re-alert every ${br.slowMoving.realertEveryDays} days)` },
          { c: 'Storage capacity', d: br.storage.rule, a: 'Order trimmed to fit (STORAGE_CAPPED event)' },
          { c: 'Weather-driven demand (umbrella)', d: br.minMax.rule, a: 'Fixed min/max ordering; no slow-mover alerts' },
          { c: 'Purchase limit', d: br.purchaseLimits, a: 'Enforced at checkout (basket capped)' },
          { c: 'Perishable waste vs availability', d: `7-day waste rate > ${br.perishable.wasteRateCutThreshold * 100}%, or a stockout with waste < ${br.perishable.lowWasteThreshold * 100}%`, a: `Safety factor z moves down/up by ${br.perishable.zStepDown} (bounded ${br.perishable.safetyZMin}–${br.perishable.safetyZMax})` },
        ]} />
      </Section>

      <Section id="s6" title="6. Replenishment under the cash constraint">
        <ul className="steps">
          <li><b>Timing:</b> one order each night after close (Days 1–{cc.simulationDays - 1}). It is paid from operating cash when placed and received before the next opening. No order is placed after the close of Day {cc.simulationDays}.</li>
          <li><b>Non-perishable quantity:</b> when stock ≤ reorder point ({br.nonPerishable.reorderPointDays} days of forecast), order up to {br.nonPerishable.orderUpToDays} days of forecast, rounded up to whole cases.</li>
          <li><b>Perishable quantity:</b> target = forecast × cover + z × √(forecast × cover), where cover = {br.perishable.coverDays}. Order the target minus usable stock. {br.perishable.rounding}.</li>
          <li><b>Cash rule:</b> {br.cash.rule}. Priority: {br.cash.priority}.</li>
          <li>The cash ledger records every sale and every order, with a running balance (see Commercial Assurance).</li>
        </ul>
      </Section>

      <Section id="s7" title="7. Other material assumptions and limitations">
        <ul className="steps">
          <li>Prices and costs are fixed for 60 days, with no price elasticity and no promotions. Retail margins average about 34–53% by category (28–76% by product) and about 44% overall. That is above a full-line supermarket, as expected for a CBD convenience format.</li>
          <li>Storage capacity is a simple days-of-planned-demand rule, not a measured shelf plan, and it is sized on the pre-opening estimate.</li>
          <li>Paracetamol follows the TGA general-sale limit (16-tablet packs since 1 Feb 2025) with one pack per transaction. No other product has a purchase limit.</li>
          <li>Supplier supply is unlimited and always on time. Case packs are the only supplier constraint.</li>
          <li>Lost demand is observable in the simulation but would not be directly observable in a real store. The Brain itself uses only observable data: sales and sold-out times.</li>
          <li>No seasonality, public holidays or events beyond the weekly cycle, the opening ramp-up and rain.</li>
          <li>All demand parameters are judgement-based assumptions for a store with no history. They need calibration against real operating data (for example pedestrian counts and comparable-store baskets) before they are used for decisions.</li>
        </ul>
        <details><summary>Raw frozen configuration (JSON)</summary><pre className="json">{JSON.stringify(r.config, null, 2)}</pre></details>
      </Section>

      <Section id="s8" title="8. Declared vs realised in this run" subtitle="Checks that the stored history behaves as the model declares. Small differences are expected random variation.">
        {!rep ? <p className="muted">Loading…</p> : <RealisedChecks cm={cm} rep={rep} />}
      </Section>
    </>
  );
}

function RealisedChecks({ cm, rep }) {
  const sh = rep.part1.shopper;
  const steady = rep.part1.daily.filter((d) => d.day >= cm.rampUp.fullByDay);
  const dow = Object.entries(cm.dayOfWeekFactor).map(([w, f]) => {
    const ds = steady.filter((d) => d.weekday === w);
    const avg = ds.reduce((a, d) => a + d.customers, 0) / Math.max(ds.length, 1);
    const gen = ds.reduce((a, d) => a + d.expectedCustomers, 0) / Math.max(ds.length, 1);
    return { w, declared: cm.weekdayBaseCustomers * f, generated: gen, realised: avg, n: ds.length, rain: ds.filter((d) => d.rain).length };
  });
  const mean = (bi) => Object.entries(bi).reduce((a, [k, w]) => a + Number(k) * w, 0) / Object.values(bi).reduce((a, b) => a + b, 0);
  return (
    <>
      <h3>Shopping missions</h3>
      <DataTable dense columns={[
        { key: 'label', label: 'Mission' },
        { key: 'wd', label: 'Weekday share: declared → realised', render: (m) => `${pct(cm.missionShare.weekday[m.mission] * 100, 0)} → ${pct(m.weekdaySharePct)}` },
        { key: 'we', label: 'Weekend share: declared → realised', render: (m) => `${pct(cm.missionShare.weekend[m.mission] * 100, 0)} → ${pct(m.weekendSharePct)}` },
        { key: 'it', label: 'Items drawn (declared mean) → units wanted (realised, incl. 2-unit lines)', render: (m) => `${num(mean(cm.missions[m.mission].basketItems), 2)} → ${num(m.avgItemsWanted, 2)}` },
      ]} rows={sh.missionsByDayType} />
      <h3>Product demand is non-uniform, and explainable</h3>
      <p className="small">Units per day range from {num(rep.part1.demandVariation.max.unitsPerDay, 1)} ({rep.part1.demandVariation.max.name}) down to {num(rep.part1.demandVariation.min.unitsPerDay, 2)} ({rep.part1.demandVariation.min.name}). The top 10 products account for {pct(rep.part1.demandVariation.top10SharePct)} of all units. This follows from the model: frequently bought staples and lunch items sit in categories that many missions draw from, with high popularity and mission affinity. Occasional-use items (olive oil, sunscreen, chargers, umbrellas) have low popularity, sit in categories only a few missions use, or depend on rain.</p>
      <DataTable dense columns={[
        { key: 'tier', label: 'Realised demand tier' }, { key: 'products', label: 'Products', align: 'right' },
        { key: 'unitsSharePct', label: 'Share of units', align: 'right', render: (t) => pct(t.unitsSharePct) },
        { key: 'ex', label: 'Examples (units/day)', render: (t) => t.examples.map((e) => `${e.name} ${num(e.unitsPerDay, 1)}`).join(' · ') },
      ]} rows={rep.part1.demandVariation.tiers} />
      <h3>Footfall by weekday (steady state, Days {cm.rampUp.fullByDay}–60)</h3>
      <DataTable dense columns={[
        { key: 'w', label: 'Weekday' }, { key: 'n', label: 'Days', align: 'right' },
        { key: 'rain', label: 'Rain days', align: 'right' },
        { key: 'declared', label: 'Declared base (dry day, no noise)', align: 'right', render: (x) => num(x.declared, 0) },
        { key: 'generated', label: 'Generator expected (incl. rain + daily noise)', align: 'right', render: (x) => num(x.generated, 0) },
        { key: 'realised', label: 'Realised customers (Poisson draw)', align: 'right', render: (x) => num(x.realised, 0) },
      ]} rows={dow} />
      <p className="muted small">The realised counts track the generator's expected values closely. The difference from the declared base comes from rain days (footfall × {cm.weather.rainFootfallFactor}) and this run's random daily-noise draws (σ = {cm.dailyNoiseSigma}, mean 1). With only 5–6 days per weekday, these do not average out fully.</p>
      <ul className="steps">
        <li><b>Opening ramp-up:</b> declared {cm.rampUp.startFactor} → 1.0 by Day {cm.rampUp.fullByDay}. Realised: week 1 averaged {num(sh.ramp.firstWeekAvgCustomers, 0)} customers/day and the final week {num(sh.ramp.lastWeekAvgCustomers, 0)} (ratio {num(sh.ramp.firstWeekAvgCustomers / sh.ramp.lastWeekAvgCustomers, 2)}).</li>
        <li><b>Rain:</b> declared probability {pct(cm.weather.rainProbability * 100, 0)}. Realised {sh.weather.rainDays} of 60 days ({pct((sh.weather.rainDays / 60) * 100)}), within normal random variation for 60 draws. Weekday rain days averaged {num(sh.weather.weekdayRainAvgCustomers, 0)} customers vs {num(sh.weather.weekdayDryAvgCustomers, 0)} dry. Umbrellas sold {sh.weather.umbrellaUnitsRain} units on rain days vs {sh.weather.umbrellaUnitsDry} on dry days.</li>
        <li><b>Expiry:</b> {num(rep.part1.store.writeOffUnits)} units ({money(rep.part1.store.writeOffValue)}) were removed and written off. Commercial Assurance confirms 0 sales of expired stock and that every removal happened on the lot's expiry day.</li>
        <li><b>Store Brain:</b> {rep.part2.brain.eventCounts.map((e) => `${e.type.replace(/_/g, ' ').toLowerCase()} ${e.count}`).join(' · ')}.</li>
      </ul>
    </>
  );
}
