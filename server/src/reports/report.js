// 60-Day Commercial Report, Parts 1 & 2. Every figure is computed on request from the stored history of the run.
import { getDb } from '../db.js';
import { $, r1, r2, getProducts, MISSION_LABELS } from './common.js';

export function buildReport(runId) {
  const db = getDb();
  const products = getProducts(runId);
  const pmap = Object.fromEntries(products.map((p) => [p.id, p]));
  const days = db.prepare('SELECT * FROM day_summary WHERE run_id = ? ORDER BY day').all(runId);
  const nDays = days.length;
  const q = (sql, ...a) => db.prepare(sql).get(runId, ...a);
  const qa = (sql, ...a) => db.prepare(sql).all(runId, ...a);

  // ---------------- Part 1: Business performance
  const tx = q('SELECT COUNT(*) n, SUM(units) units, SUM(total_cents) rev, SUM(cogs_cents) cogs FROM transactions WHERE run_id = ?');
  const cust = q('SELECT COUNT(*) n, SUM(txn_no IS NULL) walkouts FROM customers WHERE run_id = ?');
  const wo = q("SELECT COALESCE(SUM(qty),0) units, COALESCE(SUM(value_cents),0) value FROM inventory_movements WHERE run_id = ? AND type = 'EXPIRY'");
  const repl = q('SELECT COUNT(*) orders, COALESCE(SUM(units),0) units, COALESCE(SUM(total_cents),0) spend, COALESCE(SUM(constrained),0) constrained FROM replenishment_orders WHERE run_id = ?');
  const closingInv = q('SELECT SUM(closing_qty) units, SUM(closing_value_cents) value FROM inventory_daily WHERE run_id = ? AND day = (SELECT MAX(day) FROM inventory_daily WHERE run_id = ?)', runId);
  const openingInv = q("SELECT SUM(qty) units, SUM(value_cents) value FROM inventory_movements WHERE run_id = ? AND type = 'OPENING'");
  const last = days[nDays - 1];
  const gp = tx.rev - tx.cogs;

  const store = {
    days: nDays, totalCustomers: cust.n, walkOutCustomers: cust.walkouts, totalTransactions: tx.n, totalUnitsSold: tx.units,
    salesRevenue: $(tx.rev), cogs: $(tx.cogs), grossProfit: $(gp), grossMarginPct: r1((gp / tx.rev) * 100),
    writeOffUnits: wo.units, writeOffValue: $(wo.value), grossProfitAfterWriteOff: $(gp - wo.value),
    openingCash: $(days[0].opening_cash_cents), replenishmentSpend: $(repl.spend), closingCash: $(last.closing_cash_cents),
    openingInventoryValue: $(openingInv.value), openingInventoryUnits: openingInv.units,
    closingInventoryValue: $(closingInv.value), closingInventoryUnits: closingInv.units,
  };

  const daily = days.map((d) => {
    const t = db.prepare('SELECT SUM(units) units, SUM(cogs_cents) cogs FROM transactions WHERE run_id = ? AND day = ?').get(runId, d.day);
    return {
      day: d.day, weekday: d.weekday, isWeekend: !!d.is_weekend, rain: !!d.rain, expectedCustomers: d.expected_customers, customers: d.customers, transactions: d.transactions,
      revenue: $(d.sales_revenue_cents), grossProfit: $(d.sales_revenue_cents - (t.cogs ?? 0)), units: t.units ?? 0,
      spend: $(d.replenishment_spend_cents), closingCash: $(d.closing_cash_cents),
    };
  });
  const seg = (filter) => {
    const ds = days.filter(filter);
    const ids = ds.map((d) => d.day);
    const t = db.prepare(`SELECT COUNT(*) n, SUM(units) units, SUM(total_cents) rev FROM transactions WHERE run_id = ? AND day IN (${ids.join(',') || 0})`).get(runId);
    return {
      days: ds.length, avgCustomers: r1(ds.reduce((a, d) => a + d.customers, 0) / ds.length),
      avgRevenue: $(t.rev / ds.length), avgBasketUnits: r2(t.units / t.n), avgTransactionValue: $(t.rev / t.n),
    };
  };
  const missions = qa(`SELECT c.mission, COUNT(*) customers, AVG(c.units_bought) avg_units, COALESCE(SUM(t.total_cents),0) rev,
      AVG(t.total_cents) avg_value FROM customers c LEFT JOIN transactions t ON t.run_id = c.run_id AND t.txn_no = c.txn_no
      WHERE c.run_id = ? GROUP BY c.mission ORDER BY rev DESC`).map((m) => ({
    mission: m.mission, label: MISSION_LABELS[m.mission], customers: m.customers, sharePct: r1((m.customers / cust.n) * 100),
    avgUnits: r2(m.avg_units), avgValue: $(m.avg_value ?? 0), revenue: $(m.rev), revenueSharePct: r1((m.rev / tx.rev) * 100),
  }));
  const hourlyRows = qa(`SELECT c.hour, d.is_weekend, COUNT(*) n FROM customers c JOIN day_summary d ON d.run_id = c.run_id AND d.day = c.day
      WHERE c.run_id = ? GROUP BY c.hour, d.is_weekend`);
  const wdDays = days.filter((d) => !d.is_weekend).length, weDays = nDays - wdDays;
  const hourly = [];
  for (let h = 7; h < 23; h++) {
    const wd = hourlyRows.find((r) => r.hour === h && !r.is_weekend)?.n ?? 0;
    const we = hourlyRows.find((r) => r.hour === h && r.is_weekend)?.n ?? 0;
    hourly.push({ hour: `${String(h).padStart(2, '0')}:00`, weekday: r1(wd / wdDays), weekend: r1(we / weDays) });
  }
  const byWeekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => {
    const ds = days.filter((d) => d.weekday === w);
    return { weekday: w, days: ds.length, avgCustomers: r1(ds.reduce((a, d) => a + d.customers, 0) / ds.length),
      avgRevenue: $(ds.reduce((a, d) => a + d.sales_revenue_cents, 0) / ds.length) };
  });
  const rainy = days.filter((d) => d.rain), dry = days.filter((d) => !d.rain);
  const weekdayDry = dry.filter((d) => !d.is_weekend), weekdayRain = rainy.filter((d) => !d.is_weekend);
  const avg = (arr, k) => (arr.length ? arr.reduce((a, d) => a + d[k], 0) / arr.length : 0);
  const ramp = { firstWeekAvgCustomers: r1(avg(days.slice(0, 7), 'customers')), lastWeekAvgCustomers: r1(avg(days.slice(-7), 'customers')),
    first14AvgRevenue: $(avg(days.slice(0, 14), 'sales_revenue_cents')), after21AvgRevenue: $(avg(days.slice(21), 'sales_revenue_cents')) };

  const mdt = qa(`SELECT c.mission, d.is_weekend w, COUNT(*) n, AVG(c.items_wanted) wanted FROM customers c JOIN day_summary d ON d.run_id = c.run_id AND d.day = c.day
      WHERE c.run_id = ? GROUP BY c.mission, d.is_weekend`);
  const totW = (w) => mdt.filter((r) => r.w === w).reduce((a, r) => a + r.n, 0);
  const missionsByDayType = Object.keys(MISSION_LABELS).map((m) => {
    const wd = mdt.find((r) => r.mission === m && r.w === 0), we = mdt.find((r) => r.mission === m && r.w === 1);
    const n = (wd?.n ?? 0) + (we?.n ?? 0);
    return { mission: m, label: MISSION_LABELS[m], weekdaySharePct: r1(((wd?.n ?? 0) / totW(0)) * 100), weekendSharePct: r1(((we?.n ?? 0) / totW(1)) * 100),
      avgItemsWanted: r2(((wd?.n ?? 0) * (wd?.wanted ?? 0) + (we?.n ?? 0) * (we?.wanted ?? 0)) / Math.max(n, 1)) };
  });
  const firstExpiryDay = q("SELECT MIN(day) d FROM inventory_movements WHERE run_id = ? AND type='EXPIRY'").d;
  const shopper = {
    missionsByDayType, firstExpiryDay,
    avgCustomersPerDay: r1(cust.n / nDays), avgBasketUnits: r2(tx.units / tx.n), avgTransactionValue: $(tx.rev / tx.n),
    weekday: seg((d) => !d.is_weekend), weekend: seg((d) => !!d.is_weekend), byWeekday, missions, hourly, ramp,
    weather: { rainDays: rainy.length, weekdayRainAvgCustomers: r1(avg(weekdayRain, 'customers')), weekdayDryAvgCustomers: r1(avg(weekdayDry, 'customers')),
      umbrellaUnitsRain: q("SELECT COALESCE(SUM(l.qty),0) n FROM transaction_lines l JOIN day_summary d ON d.run_id=l.run_id AND d.day=l.day WHERE l.run_id = ? AND l.product_id='HOU07' AND d.rain=1").n,
      umbrellaUnitsDry: q("SELECT COALESCE(SUM(l.qty),0) n FROM transaction_lines l JOIN day_summary d ON d.run_id=l.run_id AND d.day=l.day WHERE l.run_id = ? AND l.product_id='HOU07' AND d.rain=0").n },
  };

  // product & category performance
  const prodSales = Object.fromEntries(qa(`SELECT product_id, SUM(qty) units, SUM(line_total_cents) rev, SUM(line_cost_cents) cogs
      FROM transaction_lines WHERE run_id = ? GROUP BY product_id`).map((r) => [r.product_id, r]));
  const prodWO = Object.fromEntries(qa(`SELECT product_id, SUM(qty) units, SUM(value_cents) value FROM inventory_movements
      WHERE run_id = ? AND type='EXPIRY' GROUP BY product_id`).map((r) => [r.product_id, r]));
  const prodLost = Object.fromEntries(qa(`SELECT product_id, SUM(lost_units) lost, SUM(substituted_units) sub, SUM(requested_units) req
      FROM demand_misses WHERE run_id = ? GROUP BY product_id`).map((r) => [r.product_id, r]));
  const closingRows = Object.fromEntries(qa(`SELECT * FROM inventory_daily WHERE run_id = ? AND day = ?`, nDays).map((r) => [r.product_id, r]));
  const prodEvents = Object.fromEntries(qa(`SELECT product_id, SUM(type='STOCKOUT') stockouts, SUM(type='LOW_STOCK') low,
      SUM(type='SLOW_MOVER') slow FROM brain_events WHERE run_id = ? AND product_id IS NOT NULL GROUP BY product_id`).map((r) => [r.product_id, r]));
  const prodRepl = Object.fromEntries(qa(`SELECT product_id, SUM(ordered_qty) units, SUM(line_cost_cents) spend, COUNT(*) orders
      FROM replenishment_lines WHERE run_id = ? GROUP BY product_id`).map((r) => [r.product_id, r]));

  const productRows = products.map((p) => {
    const s = prodSales[p.id] ?? { units: 0, rev: 0, cogs: 0 };
    const w = prodWO[p.id] ?? { units: 0, value: 0 };
    const l = prodLost[p.id] ?? { lost: 0, sub: 0, req: 0 };
    const c = closingRows[p.id];
    const e = prodEvents[p.id] ?? { stockouts: 0, low: 0, slow: 0 };
    const rp = prodRepl[p.id] ?? { units: 0, spend: 0, orders: 0 };
    return {
      id: p.id, name: p.name, category: p.category, perishable: p.perishable, shelfLifeDays: p.shelfLifeDays,
      unitsSold: s.units, unitsPerDay: r2(s.units / nDays), revenue: $(s.rev), grossProfit: $(s.rev - s.cogs),
      planningDailyUnits: p.planningDailyUnits, actualVsPlanPct: r1(((s.units / nDays) / p.planningDailyUnits - 1) * 100),
      writeOffUnits: w.units, writeOffValue: $(w.value), lostUnits: l.lost, substitutedAwayUnits: l.sub,
      lostRevenueEst: $(l.lost * p.unitPrice * 100), stockoutDays: e.stockouts, lowStockAlerts: e.low, slowMoverAlerts: e.slow,
      replenishedUnits: rp.units, replenishmentSpend: $(rp.spend), orders: rp.orders,
      openingQty: p.initialQty, closingQty: c?.closing_qty ?? 0, closingValue: $(c?.closing_value_cents ?? 0),
      closingDaysCover: c?.days_cover ?? 0, closingStatus: c?.status ?? 'OK',
    };
  });

  const categories = [...new Set(products.map((p) => p.category))].map((cat) => {
    const rows = productRows.filter((r) => r.category === cat);
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    const rev = sum('revenue'), gpc = sum('grossProfit');
    return {
      category: cat, products: rows.length, unitsSold: sum('unitsSold'), revenue: r2(rev), grossProfit: r2(gpc),
      grossMarginPct: r1((gpc / rev) * 100), revenueSharePct: r1((rev / store.salesRevenue) * 100),
      writeOffValue: r2(sum('writeOffValue')), writeOffUnits: sum('writeOffUnits'), lostUnits: sum('lostUnits'),
      gpAfterWriteOff: r2(gpc - sum('writeOffValue')), closingValue: r2(sum('closingValue')),
      openingValue: r2(products.filter((p) => p.category === cat).reduce((a, p) => a + p.openingValue, 0)),
      replenishmentSpend: r2(sum('replenishmentSpend')),
    };
  }).sort((a, b) => b.revenue - a.revenue);

  const tiers = [['Fast (≥ 20 units/day)', 20, Infinity], ['Regular (8–20)', 8, 20], ['Occasional (3–8)', 3, 8], ['Rare (< 3)', 0, 3]].map(([label, lo, hi]) => {
    const ps = productRows.filter((r) => r.unitsPerDay >= lo && r.unitsPerDay < hi).sort((a, b) => b.unitsPerDay - a.unitsPerDay);
    return { tier: label, products: ps.length, unitsSharePct: r1((ps.reduce((a, r) => a + r.unitsSold, 0) / tx.units) * 100),
      examples: ps.slice(0, 4).map((r) => ({ id: r.id, name: r.name, unitsPerDay: r.unitsPerDay })) };
  });
  const sortedU = [...productRows].sort((a, b) => b.unitsSold - a.unitsSold);
  const demandVariation = { tiers, top10SharePct: r1((sortedU.slice(0, 10).reduce((a, r) => a + r.unitsSold, 0) / tx.units) * 100),
    max: { id: sortedU[0].id, name: sortedU[0].name, unitsPerDay: sortedU[0].unitsPerDay },
    min: { id: sortedU.at(-1).id, name: sortedU.at(-1).name, unitsPerDay: sortedU.at(-1).unitsPerDay } };
  const topByRevenue = [...productRows].sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  const topByUnits = [...productRows].sort((a, b) => b.unitsSold - a.unitsSold).slice(0, 10);
  const weakProducts = [...productRows].sort((a, b) => a.unitsPerDay - b.unitsPerDay).slice(0, 10);

  // ---------------- Part 2: Inventory & autonomous operations
  const evCounts = Object.fromEntries(qa('SELECT type, COUNT(*) n FROM brain_events WHERE run_id = ? GROUP BY type').map((r) => [r.type, r.n]));
  const EVENT_TYPES = ['STOCKOUT', 'SOLD_OUT', 'LOW_STOCK', 'EXPIRY_WARNING', 'EXPIRED_REMOVED', 'SLOW_MOVER',
    'PERISHABLE_BUFFER_CUT', 'PERISHABLE_BUFFER_RAISE', 'STORAGE_CAPPED', 'REPLENISHMENT_ORDER', 'CASH_CONSTRAINED'];
  const eventCounts = EVENT_TYPES.map((t) => ({ type: t, count: evCounts[t] ?? 0 }));
  const lost = q('SELECT COALESCE(SUM(requested_units),0) req, COALESCE(SUM(substituted_units),0) sub, COALESCE(SUM(lost_units),0) lost FROM demand_misses WHERE run_id = ?');
  const lostRev = productRows.reduce((a, r) => a + r.lostRevenueEst, 0);
  const stockoutProducts = productRows.filter((r) => r.stockoutDays > 0).sort((a, b) => b.stockoutDays - a.stockoutDays || b.lostUnits - a.lostUnits);
  const wasteProducts = productRows.filter((r) => r.writeOffUnits > 0).sort((a, b) => b.writeOffValue - a.writeOffValue);
  const slowRows = qa(`SELECT product_id, MIN(day) first_day, COUNT(*) alerts FROM brain_events WHERE run_id = ? AND type='SLOW_MOVER' GROUP BY product_id`);
  const slowMovers = slowRows.map((s) => {
    const r = productRows.find((x) => x.id === s.product_id);
    const first = JSON.parse(db.prepare(`SELECT metrics_json m FROM brain_events WHERE run_id = ? AND product_id = ? AND type='SLOW_MOVER' ORDER BY day LIMIT 1`).get(runId, s.product_id).m);
    const atFlag = db.prepare('SELECT closing_qty q, closing_value_cents v FROM inventory_daily WHERE run_id = ? AND product_id = ? AND day = ?').get(runId, s.product_id, s.first_day);
    return { ...r, firstFlaggedDay: s.first_day, alerts: s.alerts, coverAtFlag: first?.daysCover ?? null, qtyAtFlag: atFlag.q, valueAtFlag: $(atFlag.v),
      wasteRateAtFlag: first?.wasteRate7 ?? null };
  }).sort((a, b) => b.closingValue - a.closingValue);
  const perishPurch = products.filter((p) => p.perishable).reduce((a, p) => a + p.openingValue + (prodRepl[p.id] ? prodRepl[p.id].spend / 100 : 0), 0);
  const perishSold = productRows.filter((r) => r.perishable).reduce((a, r) => a + r.unitsSold, 0);
  const perishWOunits = productRows.filter((r) => r.perishable).reduce((a, r) => a + r.writeOffUnits, 0);
  const halves = (sql) => [qa(sql + ' AND day <= 30')[0], qa(sql + ' AND day > 30')[0]];
  const [woH1, woH2] = halves("SELECT COALESCE(SUM(value_cents),0) v, COALESCE(SUM(qty),0) u FROM inventory_movements WHERE run_id = ? AND type='EXPIRY'");
  const [soH1, soH2] = halves("SELECT COUNT(*) n FROM brain_events WHERE run_id = ? AND type='STOCKOUT'");
  const [lostH1, lostH2] = halves('SELECT COALESCE(SUM(lost_units),0) n FROM demand_misses WHERE run_id = ?');
  const byWeekdayOps = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => {
    const ids = days.filter((d) => d.weekday === w).map((d) => d.day).join(',');
    return {
      weekday: w,
      stockouts: db.prepare(`SELECT COUNT(*) n FROM brain_events WHERE run_id = ? AND type='STOCKOUT' AND day IN (${ids})`).get(runId).n,
      lostUnits: db.prepare(`SELECT COALESCE(SUM(lost_units),0) n FROM demand_misses WHERE run_id = ? AND day IN (${ids})`).get(runId).n,
      writeOffValue: $(db.prepare(`SELECT COALESCE(SUM(value_cents),0) n FROM inventory_movements WHERE run_id = ? AND type='EXPIRY' AND day IN (${ids})`).get(runId).n),
    };
  });
  const replByReason = qa(`SELECT reason, COUNT(*) lines, SUM(ordered_qty) units, SUM(line_cost_cents) spend, SUM(cash_constrained) constrained
      FROM replenishment_lines WHERE run_id = ? GROUP BY reason ORDER BY spend DESC`).map((r) => ({ ...r, spend: $(r.spend) }));
  const minCashBefore = q('SELECT MIN(cash_before_cents) m, MAX(total_cents) maxOrder, MIN(cash_after_cents) minAfter FROM replenishment_orders WHERE run_id = ?');
  const closingStatus = qa(`SELECT status, COUNT(*) n, SUM(closing_value_cents) v FROM inventory_daily WHERE run_id = ? AND day = ? GROUP BY status`, nDays)
    .map((r) => ({ status: r.status, products: r.n, value: $(r.v) }));
  const dailyOps = days.map((d) => {
    const g = (sql) => db.prepare(sql).get(runId, d.day).n;
    return {
      day: d.day, weekday: d.weekday,
      stockouts: g("SELECT COUNT(*) n FROM brain_events WHERE run_id = ? AND day = ? AND type='STOCKOUT'"),
      lowStock: g("SELECT COUNT(*) n FROM brain_events WHERE run_id = ? AND day = ? AND type='LOW_STOCK'"),
      writeOffValue: $(g("SELECT COALESCE(SUM(value_cents),0) n FROM inventory_movements WHERE run_id = ? AND day = ? AND type='EXPIRY'")),
      spend: $(d.replenishment_spend_cents),
      inventoryValue: $(g('SELECT SUM(closing_value_cents) n FROM inventory_daily WHERE run_id = ? AND day = ?')),
    };
  });

  const inventory = {
    stockoutEvents: evCounts.STOCKOUT ?? 0, productsWithStockouts: stockoutProducts.length, lowStockEvents: evCounts.LOW_STOCK ?? 0,
    unfilledRequests: lost.req, substitutedUnits: lost.sub, lostUnits: lost.lost, lostRevenueEst: r2(lostRev),
    writeOffUnits: wo.units, writeOffValue: $(wo.value), perishableWasteRatePct: r1((perishWOunits / (perishSold + perishWOunits)) * 100),
    perishablePurchasesValue: r2(perishPurch), writeOffPctOfPerishablePurchases: r1(($(wo.value) / perishPurch) * 100),
    slowMoverCount: slowMovers.length, slowMoverValueAtFlag: r2(slowMovers.reduce((a, s) => a + s.valueAtFlag, 0)), slowMoverClosingValue: r2(slowMovers.reduce((a, s) => a + s.closingValue, 0)),
    replenishment: { orders: repl.orders, units: repl.units, spend: $(repl.spend), constrainedOrders: repl.constrained,
      cashConstrainedLines: evCounts.CASH_CONSTRAINED ?? 0, byReason: replByReason,
      minCashBeforeOrder: $(minCashBefore.m ?? 0), largestOrder: $(minCashBefore.maxOrder ?? 0), minCashAfterOrder: $(minCashBefore.minAfter ?? 0) },
    closing: { units: closingInv.units, value: $(closingInv.value), openingValue: $(openingInv.value), byStatus: closingStatus },
    halves: { writeOffValue: [$(woH1.v), $(woH2.v)], writeOffUnits: [woH1.u, woH2.u], stockouts: [soH1.n, soH2.n], lostUnits: [lostH1.n, lostH2.n] },
    byWeekday: byWeekdayOps, daily: dailyOps,
    stockoutProducts: stockoutProducts.slice(0, 12), wasteProducts: wasteProducts.slice(0, 12), slowMovers,
    wasteByCategory: categories.filter((c) => c.writeOffValue > 0).map((c) => ({ category: c.category, units: c.writeOffUnits, value: c.writeOffValue })),
  };

  const brain = { eventCounts, caseFiles: buildCaseFiles(runId, productRows, pmap, nDays) };

  return {
    runId, config: { brainRules: JSON.parse(db.prepare('SELECT config_json c FROM runs WHERE run_id = ?').get(runId).c).brainRules }, part1: { store, shopper, daily, categories, demandVariation, topByRevenue, topByUnits, weakProducts },
    part2: { inventory, brain }, products: productRows,
  };
}

// Material cases: condition detected -> action taken -> recorded outcome
function buildCaseFiles(runId, productRows, pmap, nDays) {
  const db = getDb();
  const files = [];
  const evs = (pid, types) => db.prepare(`SELECT * FROM brain_events WHERE run_id = ? AND product_id = ? AND type IN (${types.map(() => '?').join(',')}) ORDER BY day, hour`).all(runId, pid, ...types);
  const dayRow = (pid, day) => db.prepare('SELECT * FROM inventory_daily WHERE run_id = ? AND product_id = ? AND day = ?').get(runId, pid, day);

  const so = [...productRows].sort((a, b) => b.stockoutDays - a.stockoutDays || b.lostUnits - a.lostUnits)[0];
  if (so && so.stockoutDays > 0) {
    const soldOut = evs(so.id, ['SOLD_OUT']).slice(0, 6);
    files.push({
      kind: 'Repeated stockout', productId: so.id, productName: so.name,
      condition: `${so.stockoutDays} stockout day(s); ${so.lostUnits} unit(s) of demand lost (A$${so.lostRevenueEst.toFixed(2)} revenue est.).`,
      steps: soldOut.map((e) => {
        const next = dayRow(so.id, e.day + 1);
        const today = dayRow(so.id, e.day);
        return { day: e.day, detected: e.message, action: e.action,
          outcome: next ? `Day ${e.day + 1}: received ${next.received_qty}, sold ${next.sold_qty}, closed ${next.closing_qty}${next.sold_out_hour != null ? ` (sold out again at ${String(next.sold_out_hour).padStart(2, '0')}:00)` : ''}` : 'End of horizon',
          forecast: today?.forecast };
      }),
    });
  }
  const wa = [...productRows].sort((a, b) => b.writeOffValue - a.writeOffValue)[0];
  if (wa && wa.writeOffValue > 0) {
    const steps = evs(wa.id, ['EXPIRED_REMOVED', 'PERISHABLE_BUFFER_CUT', 'PERISHABLE_BUFFER_RAISE', 'SLOW_MOVER']).slice(0, 8);
    files.push({
      kind: 'Perishable write-off', productId: wa.id, productName: wa.name,
      condition: `${wa.writeOffUnits} unit(s) expired (A$${wa.writeOffValue.toFixed(2)} at cost) against ${wa.unitsSold} sold; shelf life ${wa.shelfLifeDays} day(s).`,
      steps: steps.map((e) => ({ day: e.day, detected: `${e.type}: ${e.message}`, action: e.action, outcome: outcomeAfter(runId, wa.id, e.day) })),
    });
  }
  const sm = db.prepare(`SELECT product_id, MIN(day) d FROM brain_events WHERE run_id = ? AND type='SLOW_MOVER' GROUP BY product_id`).all(runId)
    .map((r) => ({ ...productRows.find((p) => p.id === r.product_id), first: r.d })).sort((a, b) => b.closingValue - a.closingValue)[0];
  if (sm) {
    const first = evs(sm.id, ['SLOW_MOVER']);
    files.push({
      kind: 'Slow-moving stock', productId: sm.id, productName: sm.name,
      condition: `Opened with ${sm.openingQty} units (plan ${pmap[sm.id].planningDailyUnits}/day) but sold ${sm.unitsPerDay}/day (${sm.actualVsPlanPct}% vs plan).`,
      steps: first.slice(0, 4).map((e) => ({ day: e.day, detected: e.message, action: e.action,
        outcome: `Replenishment orders after detection: ${db.prepare('SELECT COUNT(*) n FROM replenishment_lines l JOIN replenishment_orders o ON o.run_id=l.run_id AND o.order_no=l.order_no WHERE l.run_id = ? AND l.product_id = ? AND o.day_placed >= ?').get(runId, sm.id, e.day).n}; Day ${nDays} closing ${sm.closingQty} units (A$${sm.closingValue.toFixed(2)}).` })),
    });
  }
  // learning case: product most above plan
  const lp = [...productRows].filter((p) => p.unitsSold > 0).sort((a, b) => b.actualVsPlanPct - a.actualVsPlanPct)[0];
  if (lp) {
    const pick = [1, 3, 7, 14, 30, nDays].map((d) => dayRow(lp.id, d)).filter(Boolean);
    files.push({
      kind: 'Demand above pre-opening plan (Store Brain learning)', productId: lp.id, productName: lp.name,
      condition: `Planning estimate ${lp.planningDailyUnits}/day; observed ${lp.unitsPerDay}/day (+${lp.actualVsPlanPct}%).`,
      steps: pick.map((r) => ({ day: r.day, detected: `Forecast at close ${r.forecast}/day; closing stock ${r.closing_qty}; status ${r.status}`,
        action: r.on_order_qty ? `Ordered ${r.on_order_qty}` : 'No order', outcome: `Sold ${r.sold_qty}${r.lost_units ? `, lost ${r.lost_units}` : ''}` })),
    });
  }
  return files;
}

function outcomeAfter(runId, pid, day) {
  const db = getDb();
  const w = db.prepare(`SELECT COALESCE(SUM(qty),0) u FROM inventory_movements WHERE run_id = ? AND product_id = ? AND type='EXPIRY' AND day > ? AND day <= ?`).get(runId, pid, day, day + 7).u;
  const s = db.prepare(`SELECT COALESCE(SUM(sold_qty),0) s, COALESCE(SUM(lost_units),0) l FROM inventory_daily WHERE run_id = ? AND product_id = ? AND day > ? AND day <= ?`).get(runId, pid, day, day + 7);
  return `Next 7 days: ${s.s} sold, ${w} expired, ${s.l} lost to stockout`;
}
