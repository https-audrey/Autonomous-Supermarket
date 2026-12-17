// Part 3 – Commercial diagnosis & management recommendations.
// The reasoning structure is authored analysis; every number inside it is pulled live from the run's history
// (via buildReport) so the narrative can never drift from the stored evidence.
import { getDb } from '../db.js';

const money = (x) => `A$${Number(x).toLocaleString('en-AU', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const pct = (x) => `${Number(x).toFixed(1)}%`;

export function buildFindings(runId, report) {
  const db = getDb();
  const { part1, part2 } = report;
  const { store, shopper, categories } = part1;
  const inv = part2.inventory;
  const rows = report.products;

  // ---------- Finding 1: short-life ready-to-eat availability vs waste trade-off (problem)
  const shortLife = rows.filter((r) => r.perishable && r.shelfLifeDays <= 3);
  const sl = {
    stockouts: shortLife.reduce((a, r) => a + r.stockoutDays, 0), lost: shortLife.reduce((a, r) => a + r.lostUnits, 0),
    lostRev: shortLife.reduce((a, r) => a + r.lostRevenueEst, 0), wo: shortLife.reduce((a, r) => a + r.writeOffValue, 0),
    revenue: shortLife.reduce((a, r) => a + r.revenue, 0), gp: shortLife.reduce((a, r) => a + r.grossProfit, 0),
  };
  const lostGP = shortLife.reduce((a, r) => a + r.lostUnits * (r.unitsSold ? r.grossProfit / r.unitsSold : 0), 0);
  const shareStockouts = inv.stockoutEvents ? (sl.stockouts / inv.stockoutEvents) * 100 : 0;
  const shareWO = inv.writeOffValue ? (sl.wo / inv.writeOffValue) * 100 : 0;
  const ids = shortLife.map((r) => `'${r.id}'`).join(',') || "''";
  const dayType = db.prepare(`SELECT d.is_weekend w, COUNT(DISTINCT d.day) days,
      (SELECT COUNT(*) FROM brain_events e JOIN day_summary x ON x.run_id=e.run_id AND x.day=e.day WHERE e.run_id=@run AND e.type='STOCKOUT' AND e.product_id IN (${ids}) AND x.is_weekend=d.is_weekend) so,
      (SELECT COALESCE(SUM(m.value_cents),0) FROM inventory_movements m JOIN day_summary x ON x.run_id=m.run_id AND x.day=m.day WHERE m.run_id=@run AND m.type='EXPIRY' AND m.product_id IN (${ids}) AND x.is_weekend=d.is_weekend) wo
      FROM day_summary d WHERE d.run_id=@run GROUP BY d.is_weekend`).all({ run: runId });
  const wd = dayType.find((d) => !d.w) ?? { days: 1, so: 0, wo: 0 }, we = dayType.find((d) => d.w) ?? { days: 1, so: 0, wo: 0 };
  // waste removed on Mon/Tue reflects stock bought for the weekend; compare stockout/waste rate per day type
  const wdOps = Object.fromEntries(inv.byWeekday.map((w) => [w.weekday, w.writeOffValue]));
  const monWO = wdOps.Mon ?? 0, sunWO = wdOps.Sun ?? 0;
  const otherWO = ['Tue', 'Wed', 'Thu', 'Fri', 'Sat'].reduce((a, k) => a + (wdOps[k] ?? 0), 0) / 5;
  const topSO = [...shortLife].sort((a, b) => b.stockoutDays - a.stockoutDays).slice(0, 3);
  const topWO = [...shortLife].sort((a, b) => b.writeOffValue - a.writeOffValue).slice(0, 3);
  const f1 = {
    id: 'F1', title: 'Short-life fresh food is both selling out and being thrown away', type: 'Problem / trade-off',
    observation: `Products with a shelf life of 3 days or less (sandwiches, sushi, salads, croissants and similar) earn ${pct((sl.revenue / store.salesRevenue) * 100)} of revenue. They also account for ${pct(shareStockouts)} of all stockout events (${sl.stockouts} of ${inv.stockoutEvents}) and ${pct(shareWO)} of all write-off value.`,
    evidence: [
      `Stockout days: ${topSO.map((r) => `${r.name} ${r.stockoutDays}`).join('; ')}. Short-life lost demand: ${sl.lost} units, about ${money(sl.lostRev)} in revenue and ${money(lostGP)} in gross profit.`,
      `Short-life write-off: ${money(sl.wo)} at cost (${topWO.map((r) => `${r.name} ${money(r.writeOffValue)}`).join('; ')}).`,
      `Weekday vs weekend: ${(wd.so / wd.days).toFixed(2)} vs ${(we.so / we.days).toFixed(2)} short-life stockouts per day.`,
      `60-day write-off totals by removal day (expired stock is removed the morning after it fails to sell): Mondays ${money(monWO)} and Sundays ${money(sunWO)}, against an average of ${money(otherWO)} for each other weekday. Most waste is stock bought for the quieter weekend, especially 1-day-life sushi.`,
      `Store-wide, stockouts fell from ${inv.halves.stockouts[0]} in Days 1–30 to ${inv.halves.stockouts[1]} in Days 31–60. Write-off went from ${money(inv.halves.writeOffValue[0])} to ${money(inv.halves.writeOffValue[1])}.`,
    ],
    diagnosis: 'Three of the Store Brain\'s rules cause both problems at once. (1) The demand forecast is a flat 7-day average, so it ignores the weekday/weekend swing that the shopper data shows clearly. (2) Cover is only 1–2 days, rounded to supplier cases of 6. (3) There is only one delivery a day and no intraday top-up. This means the store under-stocks on weekday lunchtime peaks and over-stocks for quieter weekends. The evidence shows both: stockouts cluster Monday–Friday, and write-offs cluster on the Sunday and Monday removals. The adaptive safety buffer helps (z is cut when waste is high and raised after low-waste stockouts), but it cannot fix a day-of-week bias. Nothing is marked down, so stock that is about to expire has no outlet.',
    implication: `These lines include Ready-to-Eat, the store's largest category by revenue and gross profit. Every lost sale costs gross profit and every expired unit costs its purchase price. Together, estimated lost gross profit (${money(lostGP)}) and write-off (${money(sl.wo)}) come to about ${pct(((lostGP + sl.wo) / Math.max(sl.gp, 1)) * 100)} of the gross profit these lines earned.`,
    recommendation: 'Before any further development, add day-of-week demand factors to the forecast for short-life lines, and test with the supplier whether sushi, sandwiches and salads can come in half-case packs or with a second (late-morning) delivery. Trial an automated markdown (for example 30% off in the final trading hours before expiry), recorded as a separate transaction price. Then measure the change in both waste and stockouts in a new simulation run before using real store data.',
    limitation: 'Lost demand is something the model can see, but a real autonomous store usually cannot measure demand that went unmet. In operation it would need a proxy, such as product searches in the app, sold-out timestamps or shelf-camera "empty facing" time. The day-of-week effect comes from the declared customer model and still needs to be checked against real lunchtime traffic.',
  };

  // ---------- Finding 2: revenue engine is weekday CBD lunch traffic
  const lunch = shopper.missions.find((m) => m.mission === 'LUNCH');
  const stock = shopper.missions.find((m) => m.mission === 'STOCKUP');
  const rte = categories.find((c) => c.category === 'Ready-to-Eat');
  const fri = shopper.byWeekday.find((d) => d.weekday === 'Fri'), sun = shopper.byWeekday.find((d) => d.weekday === 'Sun');
  const f2 = {
    id: 'F2', title: 'The business depends on weekday CBD lunch and grab-and-go trade', type: 'Performance driver / risk',
    observation: `Ready-to-Eat is the largest category, with ${pct(rte.revenueSharePct)} of revenue and ${money(rte.grossProfit)} gross profit at ${pct(rte.grossMarginPct)} margin. The lunch mission alone brings in ${pct(lunch.revenueSharePct)} of revenue. Weekdays bring in ${pct((shopper.weekday.avgRevenue * shopper.weekday.days / store.salesRevenue) * 100)} of revenue. They average ${shopper.weekday.avgCustomers} customers and ${money(shopper.weekday.avgRevenue)} a day, against ${shopper.weekend.avgCustomers} customers and ${money(shopper.weekend.avgRevenue)} at weekends.`,
    evidence: [
      `The busiest day is Friday (${fri.avgCustomers} customers, ${money(fri.avgRevenue)}) and the quietest is Sunday (${sun.avgCustomers}, ${money(sun.avgRevenue)}).`,
      `Weekend baskets are bigger: ${shopper.weekend.avgBasketUnits} units and ${money(shopper.weekend.avgTransactionValue)} per transaction, against ${shopper.weekday.avgBasketUnits} units and ${money(shopper.weekday.avgTransactionValue)} on weekdays. This is driven by the stock-up mission (${stock ? `${money(stock.avgValue)} average basket` : 'n/a'}).`,
      `Footfall built from ${shopper.ramp.firstWeekAvgCustomers}/day in week 1 to ${shopper.ramp.lastWeekAvgCustomers}/day in the final week (the opening ramp-up). Weekday rain days averaged ${shopper.weather.weekdayRainAvgCustomers} customers vs ${shopper.weather.weekdayDryAvgCustomers} on dry days. Umbrellas sold ${shopper.weather.umbrellaUnitsRain} units on ${shopper.weather.rainDays} rain days and ${shopper.weather.umbrellaUnitsDry} on dry days.`,
      `Overall gross margin is ${pct(store.grossMarginPct)}. That is above a full-line supermarket, as expected for a CBD convenience format with high-margin drinks and ready-to-eat food.`,
    ],
    diagnosis: 'The modelled store is a lunch-and-convenience business with a small supermarket attached, not a destination grocery shop. Its revenue follows office occupancy and pedestrian flow on Swanston Street. Weekend trade is smaller but more like a supermarket shop (larger pantry and household baskets).',
    implication: 'Commercial viability depends most on one assumption the client cannot yet confirm: weekday CBD footfall and the share of passers-by who buy lunch. Hybrid-work patterns, university holidays or weather shift revenue straight away, and they hit the highest-margin category hardest.',
    recommendation: 'Calibrate the customer model with real data before committing to the site. Use City of Melbourne pedestrian-counting data for the Town Hall / Swanston St sensors and comparable-store lunch conversion rates, then re-run the simulation with low/central/high footfall scenarios. Plan the range around two different trading patterns: weekday lunch depth, and weekend stock-up breadth in pantry, dairy and household.',
    limitation: 'Footfall levels, mission shares and the hourly profiles are declared assumptions, not observed data. Revenue and gross profit exclude rent, staff/remote monitoring, utilities and payment fees (outside the model boundary), so they are not a measure of profitability.',
  };

  // ---------- Finding 3: pre-opening range plan vs local demand -> capital/space in slow movers; cash not the constraint
  const slow = inv.slowMovers;
  const over = [...rows].sort((a, b) => b.actualVsPlanPct - a.actualVsPlanPct).slice(0, 3);
  const under = [...rows].sort((a, b) => a.actualVsPlanPct - b.actualVsPlanPct).slice(0, 3);
  const minCash = inv.replenishment.minCashBeforeOrder;
  const storage = report.config?.brainRules?.storage;
  const capDays = storage?.nonPerishableDays ?? 10;
  const capped = db.prepare(`SELECT product_id, COUNT(*) n FROM brain_events WHERE run_id = ? AND type = 'STORAGE_CAPPED' GROUP BY product_id ORDER BY n DESC`).all(runId);
  const cappedTotal = capped.reduce((a, c) => a + c.n, 0);
  const nameOf = (id) => rows.find((r) => r.id === id)?.name ?? id;
  const umbRow = rows.find((r) => r.id === 'HOU07');
  const f3 = {
    id: 'F3', title: 'The pre-opening range plan missed local demand: tail lines tie up capital and space while cash is never the constraint', type: 'Trade-off / capital efficiency',
    observation: `${slow.length} products were flagged as slow movers, holding ${money(inv.slowMoverValueAtFlag)} at cost when flagged and ${money(slow.reduce((a, x) => a + x.closingValue, 0))} still at Day ${store.days}. Meanwhile, nightly orders were trimmed to fit storage capacity ${cappedTotal} time(s) across ${capped.length} products, most often for lines selling above plan. Operating cash rose from ${money(store.openingCash)} to ${money(store.closingCash)}, and no order was ever constrained by cash (${inv.replenishment.cashConstrainedLines} constrained lines).`,
    evidence: [
      `When flagged, the slow movers held: ${[...slow].sort((a, b) => b.valueAtFlag - a.valueAtFlag).slice(0, 4).map((x) => `${x.name} (Day ${x.firstFlaggedDay}: ${x.qtyAtFlag} units${x.coverAtFlag ? `, ${Math.round(x.coverAtFlag)} days cover` : ''})`).join('; ') || 'none'}.`,
      `Sales vs pre-opening plan: biggest shortfalls ${under.map((r) => `${r.name} ${pct(r.actualVsPlanPct)}`).join('; ')}; biggest over-performers ${over.map((r) => `${r.name} +${pct(r.actualVsPlanPct)}`).join('; ')}.`,
      `Opening stock used ${money(store.openingInventoryValue)} of the A$40,000 budget. Every non-perishable line opened full to its storage capacity (${capDays} days of planned demand, min ${storage?.minCases ?? 2} cases), whatever its true velocity.${capped.length ? ` Orders were capped by storage most often for ${capped.slice(0, 3).map((c) => `${nameOf(c.product_id)} (${c.n})`).join(', ')}.` : ''}`,
      ...(umbRow ? [`The Compact Umbrella, managed by a fixed min/max rule because its demand comes on rain days, sold ${shopper.weather.umbrellaUnitsRain} units on ${shopper.weather.rainDays} rain days and ${shopper.weather.umbrellaUnitsDry} on dry days. It had ${umbRow.stockoutDays} stockout day(s) and ${umbRow.slowMoverAlerts} slow-mover alert(s), so the special rule avoided the false alarms a rolling average would raise.`] : []),
      `The lowest cash balance before any order was ${money(minCash)}, and the largest single nightly order was ${money(inv.replenishment.largestOrder)}.`,
    ],
    diagnosis: 'With no trading history, the opening plan used generic popularity estimates. Local CBD demand turned out lower for items such as olive oil, sunscreen, instant coffee and bagels, and higher for items such as instant noodles, energy drinks and protein bars. A single storage rule gave every line the same days of cover, so the tail was stocked as deeply as the core range, while fast sellers were limited by shelf space sized on a plan that was too low. The Store Brain handled what it could: it held replenishment of slow movers and learned the higher demand of under-planned lines over the first two weeks as the planning prior faded. But it cannot change the shelf space allocated or reverse the opening buy. Because daily takings were far larger than replenishment spend, cash was never the binding constraint: forecast accuracy, shelf life and space were.',
    implication: 'Inventory capital and scarce small-store space are tied up in lines that do not suit the location, and fast sellers get more orders and stockout risk than they need. The large cash build-up is not profit: it is before rent and other costs outside the model boundary.',
    recommendation: `Allocate space and opening depth by velocity tier: about 5–7 days of cover for tail and specialist lines, and the freed space to proven fast sellers. Treat Days 1–21 as a formal calibration period with a range review at Day 21. Delist or reduce facings of persistent slow movers. Keep the min/max rule for weather-driven lines. Keep the cash-constraint logic, but report a cash-coverage metric (days of replenishment covered) rather than expecting it to bind.`,
    limitation: 'The "local appeal" differences are part of the declared model, built in to represent pre-opening uncertainty. Their direction and size are assumptions. Storage capacity is a simple days-of-demand rule, not a measured planogram, and supplier minimum order quantities and returns terms were not modelled.',
  };

  return { findings: [f1, f2, f3] };
}
