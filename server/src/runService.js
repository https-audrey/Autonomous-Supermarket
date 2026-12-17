// Run management: freeze configuration, simulate, persist the full history atomically, seal with a hash.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, HISTORY_TABLES } from './db.js';
import { CLIENT_CONDITIONS, CUSTOMER_MODEL, BRAIN_RULES, MODEL_VERSION } from './config/model.js';
import { simulate } from './sim/simulate.js';
import { buildDaily } from './reports/daily.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function loadSeedCatalogue() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'config/catalogue.seed.json'), 'utf8'));
}

export function createRun({ seed, label } = {}) {
  const db = getDb();
  const t0 = Date.now();
  const runSeed = Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31);
  const catalogue = loadSeedCatalogue();
  const products = catalogue.products.map((p) => ({
    ...p,
    unitCostCents: Math.round(p.unitCost * 100),
    unitPriceCents: Math.round(p.unitPrice * 100),
  }));
  const openingCost = products.reduce((a, p) => a + p.unitCostCents * p.initialQty, 0);
  if (openingCost > CLIENT_CONDITIONS.openingInventoryBudget * 100) {
    throw new Error(`Opening inventory A$${openingCost / 100} exceeds the A$${CLIENT_CONDITIONS.openingInventoryBudget} budget`);
  }
  // deep-copied, frozen configuration snapshot
  const config = JSON.parse(JSON.stringify({
    modelVersion: MODEL_VERSION, seed: runSeed, clientConditions: CLIENT_CONDITIONS, customerModel: CUSTOMER_MODEL,
    brainRules: BRAIN_RULES, catalogueMeta: { generatedBy: catalogue.generatedBy, nonPerishableCoverDays: catalogue.nonPerishableCoverDays,
      perishableRule: catalogue.perishableRule, openingRule: catalogue.openingRule }, openingInventoryCostCents: openingCost,
  }));

  const out = simulate({ products, model: config.customerModel, rules: config.brainRules, conditions: config.clientConditions, seed: runSeed });

  const count = db.prepare('SELECT COUNT(*) AS n FROM runs').get().n;
  const runId = `RUN-${String(count + 1).padStart(3, '0')}-S${runSeed}`;
  const createdAt = new Date(t0).toISOString();

  const insertAll = db.transaction(() => {
    db.prepare(`INSERT INTO runs VALUES (?,?,?,?,?,?,?,?,?,?)`).run(runId, createdAt, new Date().toISOString(), 'COMPLETED',
      runSeed, MODEL_VERSION, config.clientConditions.simulationDays, label ?? null, Date.now() - t0, JSON.stringify(config));
    const ip = db.prepare(`INSERT INTO run_products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const p of products) ip.run(runId, p.id, p.name, p.category, p.unitCostCents, p.unitPriceCents, p.initialQty,
      p.perishable ? 1 : 0, p.shelfLifeDays, p.casePack, p.popularity, p.planningDailyUnits, p.storageCapacity,
      p.maxPerTransaction ?? null, p.minMax?.min ?? null, p.minMax?.max ?? null);

    const ins = (sql, rows, map) => { const st = db.prepare(sql); for (const r of rows) st.run(...map(r)); };
    ins(`INSERT INTO day_summary VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, out.daySummary, (r) => [runId, r.day, r.weekday, r.isWeekend, r.rain,
      r.expectedCustomers, r.customers, r.transactions, r.openingCash, r.salesRevenue, r.replenishmentSpend, r.closingCash]);
    ins(`INSERT INTO customers (run_id,customer_no,day,hour,minute,mission,items_wanted,units_bought,units_lost,txn_no) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      out.customers, (r) => [runId, r.customerNo, r.day, r.hour, r.minute, r.mission, r.itemsWanted, r.unitsBought, r.unitsLost, r.txnNo]);
    ins(`INSERT INTO transactions (run_id,txn_no,day,hour,minute,customer_no,mission,items,units,total_cents,cogs_cents) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      out.transactions, (r) => [runId, r.txnNo, r.day, r.hour, r.minute, r.customerNo, r.mission, r.items, r.units, r.total, r.cogs]);
    ins(`INSERT INTO transaction_lines (run_id,txn_no,day,product_id,qty,unit_price_cents,unit_cost_cents,line_total_cents,line_cost_cents,earliest_expiry_day,substituted_for) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      out.lines, (r) => [runId, r.txnNo, r.day, r.productId, r.qty, r.unitPrice, r.unitCost, r.lineTotal, r.lineCost, r.earliestExpiryDay, r.substitutedFor]);
    ins(`INSERT INTO inventory_movements (run_id,day,product_id,type,qty,unit_cost_cents,value_cents,lot_received_day,lot_expiry_day,ref) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      out.movements, (r) => [runId, r.day, r.productId, r.type, r.qty, r.unitCost, r.value, r.lotReceivedDay, r.lotExpiryDay, r.ref]);
    ins(`INSERT INTO inventory_daily VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, out.inventoryDaily, (r) => [runId, r.day, r.productId, r.opening,
      r.received, r.sold, r.expired, r.closing, r.closingValue, r.nearExpiry, r.onOrder, r.status, r.forecast, r.daysCover, r.lostUnits, r.soldOutHour]);
    ins(`INSERT INTO demand_misses VALUES (?,?,?,?,?,?)`, out.misses, (r) => [runId, r.day, r.productId, r.requested, r.substituted, r.lost]);
    ins(`INSERT INTO brain_events (run_id,day,hour,product_id,type,severity,message,metrics_json,action) VALUES (?,?,?,?,?,?,?,?,?)`,
      out.brainEvents, (r) => [runId, r.day, r.hour, r.productId, r.type, r.severity, r.message, JSON.stringify(r.metrics ?? null), r.action]);
    ins(`INSERT INTO replenishment_orders (run_id,order_no,day_placed,day_due,lines,units,total_cents,cash_before_cents,cash_after_cents,constrained) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      out.orders, (r) => [runId, r.orderNo, r.dayPlaced, r.dayDue, r.lines, r.units, r.total, r.cashBefore, r.cashAfter, r.constrained]);
    ins(`INSERT INTO replenishment_lines (run_id,order_no,product_id,reason,requested_qty,ordered_qty,unit_cost_cents,line_cost_cents,cash_constrained,forecast,stock_at_close) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      out.orderLines, (r) => [runId, r.orderNo, r.productId, r.reason, r.requested, r.qty, r.unitCost, r.lineCost, r.constrained, r.forecast, r.stockAtClose]);
    ins(`INSERT INTO cash_ledger (run_id,seq,day,type,amount_cents,balance_after_cents,ref) VALUES (?,?,?,?,?,?,?)`,
      out.cashLedger, (r) => [runId, r.seq, r.day, r.type, r.amount, r.balance, r.ref]);

    // Retain the Daily Report of every simulated day (built from that day's recorded history) as part of the run.
    const ir = db.prepare('INSERT INTO daily_reports VALUES (?,?,?,?)');
    const generatedAt = new Date().toISOString();
    for (let d = 1; d <= config.clientConditions.simulationDays; d++) {
      ir.run(runId, d, generatedAt, JSON.stringify(buildDaily(runId, d)));
    }

    const { hash, counts } = computeHistoryHash(runId);
    db.prepare('INSERT INTO run_integrity VALUES (?,?,?,?)').run(runId, hash, JSON.stringify(counts), new Date().toISOString());
  });
  insertAll(); // atomic: a run is either fully recorded or not recorded at all
  return { runId, seed: runSeed, durationMs: Date.now() - t0 };
}

// SHA-256 over the run's frozen config and every history row in insertion order.
export function computeHistoryHash(runId) {
  const db = getDb();
  const h = crypto.createHash('sha256');
  const counts = {};
  for (const t of ['runs', 'run_products', ...HISTORY_TABLES]) {
    const cols = t === 'runs' ? 'run_id, seed, model_version, days, config_json' : '*';
    const st = db.prepare(`SELECT ${cols} FROM ${t} WHERE run_id = ? ORDER BY rowid`).raw(true);
    let n = 0;
    for (const row of st.iterate(runId)) { h.update(JSON.stringify(row)); h.update('\n'); n++; }
    counts[t] = n;
  }
  return { hash: h.digest('hex'), counts };
}

export function submitRun(runId, note) {
  const db = getDb();
  const run = db.prepare('SELECT run_id FROM runs WHERE run_id = ?').get(runId);
  if (!run) throw new Error(`No such run ${runId}`);
  db.prepare('INSERT INTO submission_log (run_id, submitted_at, note) VALUES (?,?,?)').run(runId, new Date().toISOString(), note ?? null);
}

export function getSubmittedRunId() {
  const r = getDb().prepare('SELECT run_id FROM submission_log ORDER BY id DESC LIMIT 1').get();
  return r?.run_id ?? null;
}

export function listRuns() {
  const db = getDb();
  const submitted = getSubmittedRunId();
  return db.prepare(`SELECT r.run_id, r.created_at, r.completed_at, r.status, r.seed, r.model_version, r.days, r.label, r.duration_ms,
      (SELECT COUNT(*) FROM day_summary d WHERE d.run_id = r.run_id) AS days_recorded,
      (SELECT SUM(sales_revenue_cents) FROM day_summary d WHERE d.run_id = r.run_id) AS revenue_cents,
      (SELECT closing_cash_cents FROM day_summary d WHERE d.run_id = r.run_id ORDER BY day DESC LIMIT 1) AS closing_cash_cents
    FROM runs r ORDER BY r.created_at DESC`).all().map((r) => ({ ...r, submitted: r.run_id === submitted }));
}
