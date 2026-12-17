// Part 4 – Commercial Assurance. Independent reconciliation checks over the stored history.
// Each check compares two or more separately recorded sources (transactions vs lines vs daily ledger vs
// inventory movements vs daily snapshots vs lots vs cash ledger) rather than re-reading one number.
import { getDb, HISTORY_TABLES } from '../db.js';
import { computeHistoryHash } from '../runService.js';
import { buildDaily } from './daily.js';
import { $, getRun } from './common.js';

const num0 = (x) => Number(x).toLocaleString('en-AU');

export function buildAssurance(runId) {
  const db = getDb();
  const run = getRun(runId);
  const cfg = run.config;
  const checks = [];
  const add = (group, name, pass, detail, evidence = null, severity = 'integrity') =>
    checks.push({ group, name, status: pass ? 'PASS' : 'FAIL', detail, evidence, severity });
  const all = (sql, ...a) => db.prepare(sql).all(runId, ...a);
  const one = (sql, ...a) => db.prepare(sql).get(runId, ...a);
  const named = (sql) => db.prepare(sql).get({ run: runId });
  const nDaysCfg = cfg.clientConditions.simulationDays;

  // ---------- 1. History completeness
  const days = all('SELECT * FROM day_summary WHERE run_id = ? ORDER BY day');
  const contiguous = days.every((d, i) => d.day === i + 1);
  add('History completeness', 'Days retained', days.length === nDaysCfg && contiguous, `${days.length}/${nDaysCfg} days retained, contiguous: ${contiguous}`);
  const counts = {};
  for (const t of HISTORY_TABLES) counts[t] = one(`SELECT COUNT(*) n FROM ${t} WHERE run_id = ?`).n;
  const sealed = one('SELECT * FROM run_integrity WHERE run_id = ?');
  const now = computeHistoryHash(runId);
  add('History completeness', 'History unchanged since run was sealed (SHA-256)', sealed && sealed.history_hash === now.hash,
    sealed ? `Sealed ${sealed.sealed_at}; stored hash ${sealed.history_hash.slice(0, 16)}…, recomputed ${now.hash.slice(0, 16)}…` : 'No seal record');
  const idDays = one('SELECT COUNT(DISTINCT day) n FROM inventory_daily WHERE run_id = ?').n;
  const idRows = one('SELECT COUNT(*) n FROM inventory_daily WHERE run_id = ?').n;
  const nProducts = one('SELECT COUNT(*) n FROM run_products WHERE run_id = ?').n;
  add('History completeness', 'Daily inventory snapshot for every product and day', idDays === nDaysCfg && idRows === nDaysCfg * nProducts,
    `${idRows} rows = ${nDaysCfg} days × ${nProducts} products`);
  const triggers = db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='trigger' AND (name LIKE '%_no_update' OR name LIKE '%_no_delete')").get().n;
  add('History completeness', 'Append-only protection active (UPDATE/DELETE blocked by database triggers)', triggers >= 2 * (HISTORY_TABLES.length + 2),
    `${triggers} protection triggers installed; the API exposes no update/delete routes`);
  const custTx = one('SELECT COUNT(*) n FROM customers WHERE run_id = ? AND txn_no IS NOT NULL').n;
  add('History completeness', 'Every transaction linked to a recorded customer', custTx === counts.transactions, `${custTx} linked customers, ${counts.transactions} transactions`);

  const stored = all('SELECT day, report_json FROM daily_reports WHERE run_id = ? ORDER BY day');
  const storedDays = stored.map((r) => r.day);
  const storedComplete = stored.length === nDaysCfg && storedDays.every((d, i) => d === i + 1);
  const mismatched = stored.filter((r) => JSON.stringify(buildDaily(runId, r.day)) !== r.report_json).map((r) => r.day);
  add('History completeness', 'Daily Report retained for every simulated day', storedComplete && mismatched.length === 0,
    `${stored.length}/${nDaysCfg} stored Daily Reports (Days ${storedDays[0] ?? '-'}–${storedDays[storedDays.length - 1] ?? '-'}); ${mismatched.length} differ from a fresh rebuild from the recorded history${mismatched.length ? ` (days ${mismatched.join(', ')})` : ''}`);

  // ---------- 2. Opening conditions
  const opening = one("SELECT SUM(value_cents) v FROM inventory_movements WHERE run_id = ? AND type='OPENING'").v;
  const fromProducts = one('SELECT SUM(unit_cost_cents * initial_qty) v, SUM(initial_qty) u, COUNT(*) n FROM run_products WHERE run_id = ?');
  add('Client conditions', 'Opening inventory within budget: Σ(unit purchase cost × initial quantity) ≤ A$40,000',
    fromProducts.v <= cfg.clientConditions.openingInventoryBudget * 100 && fromProducts.v === opening,
    `Σ over ${fromProducts.n} products (${num0(fromProducts.u)} units) = A$${$(fromProducts.v).toLocaleString(undefined, { minimumFractionDigits: 2 })} ≤ A$${cfg.clientConditions.openingInventoryBudget.toLocaleString()}; matches recorded OPENING stock movements (A$${$(opening).toLocaleString(undefined, { minimumFractionDigits: 2 })}). Headroom A$${$(cfg.clientConditions.openingInventoryBudget * 100 - fromProducts.v).toLocaleString(undefined, { minimumFractionDigits: 2 })} is not added to operating cash.`);
  const openCash = one("SELECT amount_cents a FROM cash_ledger WHERE run_id = ? AND type='OPENING'");
  add('Client conditions', 'Opening operating cash A$15,000, not reduced by opening inventory',
    openCash && openCash.a === cfg.clientConditions.openingOperatingCash * 100 && days[0].opening_cash_cents === openCash.a,
    `Ledger opening A$${$(openCash?.a ?? 0).toLocaleString()}; Day 1 opening cash A$${$(days[0].opening_cash_cents).toLocaleString()}`);

  // ---------- 3. Inventory reconciliation
  const mv = all(`SELECT product_id,
      SUM(CASE WHEN type='OPENING' THEN qty ELSE 0 END) opening, SUM(CASE WHEN type='RECEIPT' THEN qty ELSE 0 END) received,
      SUM(CASE WHEN type='SALE' THEN qty ELSE 0 END) sold, SUM(CASE WHEN type='EXPIRY' THEN qty ELSE 0 END) expired
      FROM inventory_movements WHERE run_id = ? GROUP BY product_id`);
  const closing = Object.fromEntries(all('SELECT product_id, closing_qty FROM inventory_daily WHERE run_id = ? AND day = ?', nDaysCfg).map((r) => [r.product_id, r.closing_qty]));
  const linesSold = Object.fromEntries(all('SELECT product_id, SUM(qty) n FROM transaction_lines WHERE run_id = ? GROUP BY product_id').map((r) => [r.product_id, r.n]));
  const invTable = [];
  let invFails = 0;
  const tot = { opening: 0, received: 0, sold: 0, expired: 0, computed: 0, recorded: 0 };
  for (const m of mv) {
    const computed = m.opening + m.received - m.sold - m.expired;
    const recorded = closing[m.product_id] ?? 0;
    const ok = computed === recorded && (linesSold[m.product_id] ?? 0) === m.sold;
    if (!ok) invFails++;
    for (const k of ['opening', 'received', 'sold', 'expired']) tot[k] += m[k];
    tot.computed += computed; tot.recorded += recorded;
    invTable.push({ productId: m.product_id, ...m, computedClosing: computed, recordedClosing: recorded, soldPerTransactions: linesSold[m.product_id] ?? 0, ok });
  }
  add('Inventory reconciliation', 'Opening + received − sold − expired = closing (every product)', invFails === 0,
    `${tot.opening} + ${tot.received} − ${tot.sold} − ${tot.expired} = ${tot.computed}; recorded closing ${tot.recorded}; ${invFails} product(s) failing`,
    { totals: tot, rows: invTable });
  const dailyBad = one(`SELECT COUNT(*) n FROM inventory_daily WHERE run_id = ? AND opening_qty + received_qty - sold_qty - expired_qty != closing_qty`).n;
  const contBad = one(`SELECT COUNT(*) n FROM inventory_daily a JOIN inventory_daily b ON b.run_id = a.run_id AND b.product_id = a.product_id AND b.day = a.day + 1
      WHERE a.run_id = ? AND a.closing_qty != b.opening_qty`).n;
  add('Inventory reconciliation', 'Daily snapshots balance and chain day-to-day', dailyBad === 0 && contBad === 0,
    `${dailyBad} unbalanced product-days; ${contBad} breaks between one day's close and the next day's opening`);
  const snapVsLines = named(`SELECT COUNT(*) n FROM inventory_daily d LEFT JOIN (SELECT day, product_id, SUM(qty) q FROM transaction_lines WHERE run_id = @run GROUP BY day, product_id) l
      ON l.day = d.day AND l.product_id = d.product_id WHERE d.run_id = @run AND d.sold_qty != COALESCE(l.q, 0)`).n;
  const snapVsExp = named(`SELECT COUNT(*) n FROM inventory_daily d LEFT JOIN (SELECT day, product_id, SUM(qty) q FROM inventory_movements WHERE run_id = @run AND type='EXPIRY' GROUP BY day, product_id) e
      ON e.day = d.day AND e.product_id = d.product_id WHERE d.run_id = @run AND d.expired_qty != COALESCE(e.q, 0)`).n;
  const snapVsRec = named(`SELECT COUNT(*) n FROM inventory_daily d LEFT JOIN (SELECT day, product_id, SUM(qty) q FROM inventory_movements WHERE run_id = @run AND type='RECEIPT' GROUP BY day, product_id) e
      ON e.day = d.day AND e.product_id = d.product_id WHERE d.run_id = @run AND d.received_qty != COALESCE(e.q, 0)`).n;
  add('Inventory reconciliation', 'Daily sold / expired / received agree with transaction lines and movements', snapVsLines + snapVsExp + snapVsRec === 0,
    `Mismatched product-days — sold: ${snapVsLines}, expired: ${snapVsExp}, received: ${snapVsRec}`);
  const neg = one('SELECT COUNT(*) n FROM inventory_daily WHERE run_id = ? AND (closing_qty < 0 OR opening_qty < 0)').n;
  add('Inventory reconciliation', 'No negative stock', neg === 0, `${neg} negative stock positions`);
  const oversell = one('SELECT COUNT(*) n FROM inventory_daily WHERE run_id = ? AND sold_qty > opening_qty + received_qty - expired_qty').n;
  add('Inventory reconciliation', 'No overselling (sold ≤ stock available for sale)', oversell === 0, `${oversell} product-days sold more than was available`);
  const expiredSales = one(`SELECT COUNT(*) n FROM transaction_lines WHERE run_id = ? AND earliest_expiry_day IS NOT NULL AND earliest_expiry_day <= day`).n;
  const perishLinesNoLot = one(`SELECT COUNT(*) n FROM transaction_lines l JOIN run_products p ON p.run_id = l.run_id AND p.product_id = l.product_id
      WHERE l.run_id = ? AND p.perishable = 1 AND l.earliest_expiry_day IS NULL`).n;
  add('Inventory reconciliation', 'No expired product sold', expiredSales === 0 && perishLinesNoLot === 0,
    `${expiredSales} perishable sale lines from a lot at/after its expiry day; ${perishLinesNoLot} perishable lines without lot evidence`);
  const lateExpiry = one(`SELECT COUNT(*) n FROM inventory_movements WHERE run_id = ? AND type='EXPIRY' AND lot_expiry_day != day`).n;
  add('Inventory reconciliation', 'Expired lots removed on their expiry day (before opening)', lateExpiry === 0, `${lateExpiry} expiry removals not on the lot's expiry day`);

  const overCap = named(`SELECT COUNT(*) n FROM inventory_daily d JOIN run_products p ON p.run_id = d.run_id AND p.product_id = d.product_id
      WHERE d.run_id = @run AND (d.opening_qty - d.expired_qty + d.received_qty > p.storage_capacity OR d.closing_qty > p.storage_capacity)`).n;
  add('Inventory reconciliation', 'Stock never exceeded storage capacity', overCap === 0, `${overCap} product-days above the product's storage capacity`);
  const overLimit = named(`SELECT COUNT(*) n FROM transaction_lines l JOIN run_products p ON p.run_id = l.run_id AND p.product_id = l.product_id
      WHERE l.run_id = @run AND p.max_per_transaction IS NOT NULL AND l.qty > p.max_per_transaction`).n;
  add('Client conditions', 'Purchase limits respected (paracetamol: 1 × 16-pack per transaction)', overLimit === 0, `${overLimit} sale lines above a product's per-transaction limit`);

  const notInCatalogue = named(`SELECT COUNT(*) n FROM transaction_lines l LEFT JOIN run_products p ON p.run_id = l.run_id AND p.product_id = l.product_id
      WHERE l.run_id = @run AND p.product_id IS NULL`).n;
  add('Operating constraints', 'Transactions contain only products that exist in the catalogue', notInCatalogue === 0, `${notInCatalogue} sale lines for products not in this run's catalogue`);
  const custMismatch = named(`SELECT COUNT(*) n FROM customers c JOIN transactions t ON t.run_id = c.run_id AND t.txn_no = c.txn_no WHERE c.run_id = @run AND c.units_bought != t.units`).n;
  const noLedger = named(`SELECT COUNT(*) n FROM transactions t LEFT JOIN cash_ledger l ON l.run_id = t.run_id AND l.type = 'SALE' AND l.ref = 'T' || t.txn_no
      WHERE t.run_id = @run AND (l.id IS NULL OR l.amount_cents != t.total_cents)`).n;
  const emptyTxn = named(`SELECT COUNT(*) n FROM transactions t WHERE t.run_id = @run AND NOT EXISTS (SELECT 1 FROM transaction_lines l WHERE l.run_id = t.run_id AND l.txn_no = t.txn_no)`).n;
  add('Operating constraints', 'Every completed sale created a transaction record and updated store state', custMismatch + noLedger + emptyTxn === 0,
    `${num0(counts.transactions)} transactions: ${emptyTxn} without line items, ${custMismatch} not matching the customer record, ${noLedger} without a matching cash-ledger entry. Stock updates are checked by the daily sold = transaction lines check.`);

  // ---------- 4. Revenue reconciliation
  const txDay = Object.fromEntries(all('SELECT day, SUM(total_cents) t FROM transactions WHERE run_id = ? GROUP BY day').map((r) => [r.day, r.t]));
  const lineDay = Object.fromEntries(all('SELECT day, SUM(line_total_cents) t FROM transaction_lines WHERE run_id = ? GROUP BY day').map((r) => [r.day, r.t]));
  const ledgerDay = Object.fromEntries(all("SELECT day, SUM(amount_cents) t FROM cash_ledger WHERE run_id = ? AND type='SALE' GROUP BY day").map((r) => [r.day, r.t]));
  const txLineBad = named(`SELECT COUNT(*) n FROM transactions t LEFT JOIN (SELECT txn_no, SUM(line_total_cents) s FROM transaction_lines WHERE run_id = @run GROUP BY txn_no) l
      ON l.txn_no = t.txn_no WHERE t.run_id = @run AND t.total_cents != COALESCE(l.s, -1)`).n;
  const revRows = days.map((d) => ({
    day: d.day, reportedRevenue: $(d.sales_revenue_cents), transactionTotals: $(txDay[d.day] ?? 0), lineTotals: $(lineDay[d.day] ?? 0),
    cashLedgerSales: $(ledgerDay[d.day] ?? 0),
    ok: d.sales_revenue_cents === (txDay[d.day] ?? 0) && (txDay[d.day] ?? 0) === (lineDay[d.day] ?? 0) && (ledgerDay[d.day] ?? 0) === (txDay[d.day] ?? 0),
  }));
  const revBad = revRows.filter((r) => !r.ok).length;
  add('Revenue reconciliation', 'Each transaction total = sum of its lines', txLineBad === 0, `${txLineBad} transactions whose total differs from their line items`);
  add('Revenue reconciliation', 'Daily revenue = sum of recorded transaction totals (all 60 days)', revBad === 0,
    `${revRows.length - revBad}/${revRows.length} days agree across daily summary, transactions, lines and cash ledger`, { rows: revRows });
  const sumDaily = days.reduce((a, d) => a + d.sales_revenue_cents, 0);
  const sumTx = one('SELECT SUM(total_cents) t FROM transactions WHERE run_id = ?').t;
  add('Revenue reconciliation', '60-day revenue = sum of daily revenue', sumDaily === sumTx,
    `Σ daily A$${$(sumDaily).toLocaleString(undefined, { minimumFractionDigits: 2 })} = Σ transactions A$${$(sumTx).toLocaleString(undefined, { minimumFractionDigits: 2 })}`);

  // ---------- 5. Operating cash reconciliation
  const spend = one('SELECT COALESCE(SUM(total_cents),0) s FROM replenishment_orders WHERE run_id = ?').s;
  const closingCash = days[days.length - 1].closing_cash_cents;
  const expected = openCash.a + sumTx - spend;
  add('Operating-cash reconciliation', 'Closing cash = opening cash + sales revenue − replenishment spending', expected === closingCash,
    `A$${$(openCash.a).toLocaleString()} + A$${$(sumTx).toLocaleString()} − A$${$(spend).toLocaleString()} = A$${$(expected).toLocaleString()}; recorded A$${$(closingCash).toLocaleString()}`,
    { opening: $(openCash.a), revenue: $(sumTx), spend: $(spend), expected: $(expected), recorded: $(closingCash) });
  const ledger = all('SELECT * FROM cash_ledger WHERE run_id = ? ORDER BY seq');
  let bal = 0, ledgerBreaks = 0;
  for (const l of ledger) { bal += l.amount_cents; if (bal !== l.balance_after_cents) ledgerBreaks++; }
  add('Operating-cash reconciliation', 'Cash ledger running balance is continuous', ledgerBreaks === 0 && bal === closingCash,
    `${ledger.length} ledger entries; ${ledgerBreaks} balance breaks; ledger final A$${$(bal).toLocaleString()}`);
  const dayCashBad = days.filter((d, i) => d.opening_cash_cents + d.sales_revenue_cents - d.replenishment_spend_cents !== d.closing_cash_cents
    || (i > 0 && d.opening_cash_cents !== days[i - 1].closing_cash_cents)).length;
  add('Operating-cash reconciliation', 'Daily cash: opening + revenue − spend = closing, chained across days', dayCashBad === 0, `${dayCashBad} days failing`);
  const overspend = one('SELECT COUNT(*) n FROM replenishment_orders WHERE run_id = ? AND (total_cents > cash_before_cents OR cash_after_cents < 0 OR cash_before_cents - total_cents != cash_after_cents)').n;
  const minHead = one('SELECT MIN(cash_before_cents - total_cents) m FROM replenishment_orders WHERE run_id = ?').m;
  add('Operating-cash reconciliation', 'Replenishment never exceeded cash available when ordered', overspend === 0,
    `${overspend} orders exceeding available cash; minimum headroom after an order A$${$(minHead ?? 0).toLocaleString()}`);
  const orderLinesBad = named(`SELECT COUNT(*) n FROM replenishment_orders o LEFT JOIN (SELECT order_no, SUM(line_cost_cents) s FROM replenishment_lines WHERE run_id = @run GROUP BY order_no) l
      ON l.order_no = o.order_no WHERE o.run_id = @run AND o.total_cents != COALESCE(l.s, -1)`).n;
  add('Operating-cash reconciliation', 'Order totals = sum of order lines', orderLinesBad === 0, `${orderLinesBad} orders not matching their lines`);

  // ---------- 6. Replenishment timing (one-day lead time)
  const leadBad = one('SELECT COUNT(*) n FROM replenishment_orders WHERE run_id = ? AND day_due != day_placed + 1').n;
  const after60 = one('SELECT COUNT(*) n FROM replenishment_orders WHERE run_id = ? AND day_placed >= ?', nDaysCfg).n;
  const recvBad = named(`SELECT COUNT(*) n FROM (SELECT o.day_due, l.product_id, SUM(l.ordered_qty) q FROM replenishment_lines l JOIN replenishment_orders o
      ON o.run_id = l.run_id AND o.order_no = l.order_no WHERE l.run_id = @run GROUP BY o.day_due, l.product_id) x
      LEFT JOIN (SELECT day, product_id, SUM(qty) q FROM inventory_movements WHERE run_id = @run AND type='RECEIPT' GROUP BY day, product_id) r
      ON r.day = x.day_due AND r.product_id = x.product_id WHERE COALESCE(r.q, 0) != x.q`).n;
  add('Replenishment timing', 'Orders arrive exactly one day after placement and match receipts', leadBad === 0 && recvBad === 0,
    `${leadBad} orders with wrong due day; ${recvBad} order lines not matched by a receipt`);
  add('Replenishment timing', `No replenishment ordered after the close of Day ${nDaysCfg}`, after60 === 0, `${after60} orders placed on/after Day ${nDaysCfg}`);

  // ---------- Business exceptions (disclosed, NOT integrity failures)
  const ev = Object.fromEntries(all('SELECT type, COUNT(*) n FROM brain_events WHERE run_id = ? GROUP BY type').map((r) => [r.type, r.n]));
  const businessExceptions = [
    { type: 'Stockouts', count: ev.STOCKOUT ?? 0, note: 'Legitimate simulated outcome; analysed in Part 2/3' },
    { type: 'Expired / written-off lots', count: ev.EXPIRED_REMOVED ?? 0, note: 'Removed before opening; none sold' },
    { type: 'Slow-mover alerts', count: ev.SLOW_MOVER ?? 0, note: 'Replenishment held; flagged for range review' },
    { type: 'Cash-constrained order lines', count: ev.CASH_CONSTRAINED ?? 0, note: (ev.CASH_CONSTRAINED ?? 0) === 0 ? 'Cash constraint never bound in this run' : 'Order reduced/skipped to stay within cash' },
  ];

  const integrityFailures = checks.filter((c) => c.status === 'FAIL');
  return {
    runId, overall: integrityFailures.length === 0 ? 'PASS' : 'FAIL',
    summary: { checks: checks.length, passed: checks.length - integrityFailures.length, failed: integrityFailures.length },
    history: { runId, createdAt: run.created_at, completedAt: run.completed_at, status: run.status, seed: run.seed, modelVersion: run.model_version,
      daysRetained: days.length, daysExpected: nDaysCfg, recordCounts: counts, sealedHash: sealed?.history_hash, recomputedHash: now.hash },
    checks, businessExceptions,
    disclosures: integrityFailures.length === 0
      ? ['No material integrity failure or unexplained exception was found in the stored history of this run.']
      : integrityFailures.map((f) => `${f.group}: ${f.name} — ${f.detail}`),
  };
}
