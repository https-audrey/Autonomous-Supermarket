// Daily Report (one reusable view for any day) and drill-down traces to stored records.
import { getDb } from '../db.js';
import { $, r1, r2, MISSION_LABELS } from './common.js';

export function buildDaily(runId, day) {
  const db = getDb();
  const all = (sql, ...a) => db.prepare(sql).all(runId, ...a);
  const one = (sql, ...a) => db.prepare(sql).get(runId, ...a);
  const d = one('SELECT * FROM day_summary WHERE run_id = ? AND day = ?', day);
  if (!d) return null;
  const t = one('SELECT COUNT(*) n, COALESCE(SUM(units),0) units, COALESCE(SUM(total_cents),0) rev, COALESCE(SUM(cogs_cents),0) cogs FROM transactions WHERE run_id = ? AND day = ?', day);
  const wo = one("SELECT COALESCE(SUM(qty),0) u, COALESCE(SUM(value_cents),0) v FROM inventory_movements WHERE run_id = ? AND day = ? AND type='EXPIRY'", day);
  const lost = one('SELECT COALESCE(SUM(lost_units),0) l, COALESCE(SUM(substituted_units),0) s FROM demand_misses WHERE run_id = ? AND day = ?', day);
  const inv = one('SELECT SUM(closing_qty) u, SUM(closing_value_cents) v FROM inventory_daily WHERE run_id = ? AND day = ?', day);
  const walkouts = one('SELECT COUNT(*) n FROM customers WHERE run_id = ? AND day = ? AND txn_no IS NULL', day).n;

  const hourlyRows = all('SELECT hour, mission, COUNT(*) n FROM customers WHERE run_id = ? AND day = ? GROUP BY hour, mission', day);
  const hourly = [];
  for (let h = 7; h < 23; h++) {
    const row = { hour: `${String(h).padStart(2, '0')}:00` };
    for (const m of Object.keys(MISSION_LABELS)) row[m] = hourlyRows.find((r) => r.hour === h && r.mission === m)?.n ?? 0;
    row.revenue = $(one('SELECT COALESCE(SUM(total_cents),0) r FROM transactions WHERE run_id = ? AND day = ? AND hour = ?', day, h).r);
    hourly.push(row);
  }
  const missions = all(`SELECT c.mission, COUNT(*) customers, COALESCE(SUM(t.total_cents),0) rev, AVG(c.units_bought) u
      FROM customers c LEFT JOIN transactions t ON t.run_id=c.run_id AND t.txn_no=c.txn_no WHERE c.run_id = ? AND c.day = ? GROUP BY c.mission`, day)
    .map((m) => ({ mission: m.mission, label: MISSION_LABELS[m.mission], customers: m.customers, revenue: $(m.rev), avgUnits: r2(m.u) }));
  const categories = all(`SELECT p.category, SUM(l.qty) units, SUM(l.line_total_cents) rev, SUM(l.line_cost_cents) cogs FROM transaction_lines l
      JOIN run_products p ON p.run_id=l.run_id AND p.product_id=l.product_id WHERE l.run_id = ? AND l.day = ? GROUP BY p.category ORDER BY rev DESC`, day)
    .map((c) => ({ category: c.category, units: c.units, revenue: $(c.rev), grossProfit: $(c.rev - c.cogs) }));
  const inventory = all(`SELECT i.*, p.name, p.category, p.perishable FROM inventory_daily i JOIN run_products p ON p.run_id=i.run_id AND p.product_id=i.product_id
      WHERE i.run_id = ? AND i.day = ? ORDER BY i.product_id`, day).map((r) => ({
    productId: r.product_id, name: r.name, category: r.category, perishable: !!r.perishable, opening: r.opening_qty, received: r.received_qty,
    sold: r.sold_qty, expired: r.expired_qty, closing: r.closing_qty, closingValue: $(r.closing_value_cents), nearExpiry: r.near_expiry_qty,
    onOrder: r.on_order_qty, status: r.status, forecast: r.forecast, daysCover: r.days_cover, lostUnits: r.lost_units,
    soldOutHour: r.sold_out_hour,
  }));
  const events = all(`SELECT e.*, p.name FROM brain_events e LEFT JOIN run_products p ON p.run_id=e.run_id AND p.product_id=e.product_id
      WHERE e.run_id = ? AND e.day = ? ORDER BY e.hour, e.id`, day).map((e) => ({ ...e, metrics: JSON.parse(e.metrics_json), metrics_json: undefined }));
  const orderPlaced = one('SELECT * FROM replenishment_orders WHERE run_id = ? AND day_placed = ?', day);
  const orderReceived = one('SELECT * FROM replenishment_orders WHERE run_id = ? AND day_due = ?', day);
  const lines = (o) => o ? all(`SELECT l.*, p.name FROM replenishment_lines l JOIN run_products p ON p.run_id=l.run_id AND p.product_id=l.product_id
      WHERE l.run_id = ? AND l.order_no = ? ORDER BY l.line_cost_cents DESC`, o.order_no).map((l) => ({ ...l, lineCost: $(l.line_cost_cents), unitCost: $(l.unit_cost_cents) })) : [];
  const fmtOrder = (o) => o ? { orderNo: o.order_no, dayPlaced: o.day_placed, dayDue: o.day_due, lines: o.lines, units: o.units, total: $(o.total_cents),
    cashBefore: $(o.cash_before_cents), cashAfter: $(o.cash_after_cents), constrained: !!o.constrained, items: lines(o) } : null;
  const expiries = all(`SELECT m.*, p.name FROM inventory_movements m JOIN run_products p ON p.run_id=m.run_id AND p.product_id=m.product_id
      WHERE m.run_id = ? AND m.day = ? AND m.type='EXPIRY' ORDER BY m.value_cents DESC`, day).map((m) => ({ productId: m.product_id, name: m.name, qty: m.qty,
    value: $(m.value_cents), lotReceivedDay: m.lot_received_day, lotExpiryDay: m.lot_expiry_day }));
  const misses = all(`SELECT m.*, p.name FROM demand_misses m JOIN run_products p ON p.run_id=m.run_id AND p.product_id=m.product_id
      WHERE m.run_id = ? AND m.day = ? ORDER BY m.lost_units DESC`, day);
  const ledger = one(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents),0) s FROM cash_ledger WHERE run_id = ? AND day = ? AND type='SALE'`, day);
  const topProducts = all(`SELECT l.product_id, p.name, SUM(l.qty) units, SUM(l.line_total_cents) rev FROM transaction_lines l JOIN run_products p
      ON p.run_id=l.run_id AND p.product_id=l.product_id WHERE l.run_id = ? AND l.day = ? GROUP BY l.product_id ORDER BY rev DESC LIMIT 8`, day)
    .map((r) => ({ productId: r.product_id, name: r.name, units: r.units, revenue: $(r.rev) }));

  return {
    runId, day, weekday: d.weekday, isWeekend: !!d.is_weekend, rain: !!d.rain,
    summary: {
      expectedCustomers: d.expected_customers, customers: d.customers, transactions: d.transactions, walkOuts: walkouts, unitsSold: t.units,
      revenue: $(d.sales_revenue_cents), revenueFromTransactions: $(t.rev), cogs: $(t.cogs), grossProfit: $(t.rev - t.cogs),
      avgBasketUnits: t.n ? r2(t.units / t.n) : 0, avgTransactionValue: t.n ? $(t.rev / t.n) : 0,
      writeOffUnits: wo.u, writeOffValue: $(wo.v), lostUnits: lost.l, substitutedUnits: lost.s,
      openingCash: $(d.opening_cash_cents), replenishmentSpend: $(d.replenishment_spend_cents), closingCash: $(d.closing_cash_cents),
      cashLedgerSales: $(ledger.s), cashLedgerSaleEntries: ledger.n, closingInventoryUnits: inv.u, closingInventoryValue: $(inv.v),
      stockouts: events.filter((e) => e.type === 'STOCKOUT').length, lowStock: events.filter((e) => e.type === 'LOW_STOCK').length,
    },
    hourly, missions, categories, topProducts, inventory, events,
    orderReceived: fmtOrder(orderReceived), orderPlaced: fmtOrder(orderPlaced), expiries,
    misses: misses.map((m) => ({ productId: m.product_id, name: m.name, requested: m.requested_units, substituted: m.substituted_units, lost: m.lost_units })),
  };
}

export function listTransactions(runId, day, { offset = 0, limit = 50, hour } = {}) {
  const db = getDb();
  const where = hour != null ? 'AND hour = ?' : '';
  const args = hour != null ? [runId, day, hour] : [runId, day];
  const rows = db.prepare(`SELECT * FROM transactions WHERE run_id = ? AND day = ? ${where} ORDER BY txn_no LIMIT ? OFFSET ?`).all(...args, limit, offset);
  const total = db.prepare(`SELECT COUNT(*) n FROM transactions WHERE run_id = ? AND day = ? ${where}`).get(...args).n;
  return {
    total, offset, limit,
    rows: rows.map((t) => ({ txnNo: t.txn_no, time: `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`, customerNo: t.customer_no,
      mission: t.mission, items: t.items, units: t.units, total: $(t.total_cents), cogs: $(t.cogs_cents) })),
  };
}

export function getTransaction(runId, txnNo) {
  const db = getDb();
  const t = db.prepare('SELECT * FROM transactions WHERE run_id = ? AND txn_no = ?').get(runId, txnNo);
  if (!t) return null;
  const lines = db.prepare(`SELECT l.*, p.name FROM transaction_lines l JOIN run_products p ON p.run_id=l.run_id AND p.product_id=l.product_id
      WHERE l.run_id = ? AND l.txn_no = ?`).all(runId, txnNo).map((l) => ({
    productId: l.product_id, name: l.name, qty: l.qty, unitPrice: $(l.unit_price_cents), lineTotal: $(l.line_total_cents),
    unitCost: $(l.unit_cost_cents), earliestExpiryDay: l.earliest_expiry_day, substitutedFor: l.substituted_for }));
  const ledger = db.prepare("SELECT * FROM cash_ledger WHERE run_id = ? AND ref = ?").get(runId, `T${txnNo}`);
  return { txnNo, day: t.day, time: `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`, customerNo: t.customer_no,
    mission: t.mission, missionLabel: MISSION_LABELS[t.mission], units: t.units, total: $(t.total_cents), cogs: $(t.cogs_cents), lines,
    cashLedger: ledger ? { seq: ledger.seq, amount: $(ledger.amount_cents), balanceAfter: $(ledger.balance_after_cents) } : null };
}

export function productTrace(runId, productId) {
  const db = getDb();
  const p = db.prepare('SELECT * FROM run_products WHERE run_id = ? AND product_id = ?').get(runId, productId);
  if (!p) return null;
  const daily = db.prepare('SELECT * FROM inventory_daily WHERE run_id = ? AND product_id = ? ORDER BY day').all(runId, productId).map((r) => ({
    day: r.day, opening: r.opening_qty, received: r.received_qty, sold: r.sold_qty, expired: r.expired_qty, closing: r.closing_qty,
    closingValue: $(r.closing_value_cents), status: r.status, forecast: r.forecast, daysCover: r.days_cover, onOrder: r.on_order_qty,
    lost: r.lost_units, soldOutHour: r.sold_out_hour, nearExpiry: r.near_expiry_qty }));
  const events = db.prepare('SELECT * FROM brain_events WHERE run_id = ? AND product_id = ? ORDER BY day, hour, id').all(runId, productId)
    .map((e) => ({ ...e, metrics: JSON.parse(e.metrics_json), metrics_json: undefined }));
  const orders = db.prepare(`SELECT l.*, o.day_placed, o.day_due FROM replenishment_lines l JOIN replenishment_orders o ON o.run_id=l.run_id AND o.order_no=l.order_no
      WHERE l.run_id = ? AND l.product_id = ? ORDER BY o.day_placed`).all(runId, productId).map((l) => ({ orderNo: l.order_no, dayPlaced: l.day_placed,
    dayDue: l.day_due, reason: l.reason, requested: l.requested_qty, ordered: l.ordered_qty, cost: $(l.line_cost_cents), forecast: l.forecast,
    stockAtClose: l.stock_at_close, cashConstrained: !!l.cash_constrained }));
  const movements = db.prepare('SELECT * FROM inventory_movements WHERE run_id = ? AND product_id = ? ORDER BY day, id').all(runId, productId)
    .map((m) => ({ id: m.id, day: m.day, type: m.type, qty: m.qty, value: $(m.value_cents), lotReceivedDay: m.lot_received_day, lotExpiryDay: m.lot_expiry_day, ref: m.ref }));
  const tot = db.prepare('SELECT COALESCE(SUM(qty),0) u, COALESCE(SUM(line_total_cents),0) r, COALESCE(SUM(line_cost_cents),0) c FROM transaction_lines WHERE run_id = ? AND product_id = ?').get(runId, productId);
  const sum = (type) => movements.filter((m) => m.type === type).reduce((a, m) => a + m.qty, 0);
  return {
    product: { id: p.product_id, name: p.name, category: p.category, unitCost: $(p.unit_cost_cents), unitPrice: $(p.unit_price_cents), initialQty: p.initial_qty,
      perishable: !!p.perishable, shelfLifeDays: p.shelf_life_days, casePack: p.case_pack, planningDailyUnits: p.planning_daily_units },
    totals: { unitsSold: tot.u, revenue: $(tot.r), grossProfit: $(tot.r - tot.c), unitsPerDay: r1(tot.u / daily.length),
      opening: sum('OPENING'), received: sum('RECEIPT'), soldMovements: sum('SALE'), expired: sum('EXPIRY'), closing: daily[daily.length - 1]?.closing ?? 0 },
    daily, events, orders, movements,
  };
}

export function listEvents(runId, { type, day, productId, limit = 200, offset = 0 } = {}) {
  const db = getDb();
  const cond = ['e.run_id = ?'], args = [runId];
  if (type) { cond.push('e.type = ?'); args.push(type); }
  if (day) { cond.push('e.day = ?'); args.push(Number(day)); }
  if (productId) { cond.push('e.product_id = ?'); args.push(productId); }
  const total = db.prepare(`SELECT COUNT(*) n FROM brain_events e WHERE ${cond.join(' AND ')}`).get(...args).n;
  const rows = db.prepare(`SELECT e.*, p.name FROM brain_events e LEFT JOIN run_products p ON p.run_id=e.run_id AND p.product_id=e.product_id
      WHERE ${cond.join(' AND ')} ORDER BY e.day, e.hour, e.id LIMIT ? OFFSET ?`).all(...args, limit, offset)
    .map((e) => ({ ...e, metrics: JSON.parse(e.metrics_json), metrics_json: undefined }));
  return { total, rows };
}

// Stored Daily Report (retained with the run) + a live check that it still matches the recorded history.
export function getStoredDaily(runId, day) {
  const row = getDb().prepare('SELECT * FROM daily_reports WHERE run_id = ? AND day = ?').get(runId, day);
  if (!row) return null;
  const live = JSON.stringify(buildDaily(runId, day));
  return { ...JSON.parse(row.report_json), storedAt: row.generated_at, matchesHistory: live === row.report_json };
}
