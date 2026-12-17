// SQLite persistence. Three clearly separated layers:
//   1. Model configuration  : runs (config_json frozen at start), run_products
//   2. Recorded history     : day_summary, customers, transactions, transaction_lines, inventory_movements,
//                             inventory_daily, demand_misses, brain_events, replenishment_orders,
//                             replenishment_lines, cash_ledger, daily_reports (the Daily Report of every
//                             simulated day, stored when the run is sealed), run_integrity
//   3. Derived reports      : never stored – computed on request from layer 2 (src/reports/*)
// Every configuration/history table is append-only: UPDATE and DELETE are rejected by triggers.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../data/supermarket.db');

export const HISTORY_TABLES = [
  'day_summary', 'customers', 'transactions', 'transaction_lines', 'inventory_movements', 'inventory_daily',
  'demand_misses', 'brain_events', 'replenishment_orders', 'replenishment_lines', 'cash_ledger', 'daily_reports',
];
const APPEND_ONLY = ['runs', 'run_products', ...HISTORY_TABLES, 'run_integrity', 'submission_log'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS runs (
  run_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, completed_at TEXT NOT NULL, status TEXT NOT NULL,
  seed INTEGER NOT NULL, model_version TEXT NOT NULL, days INTEGER NOT NULL, label TEXT,
  duration_ms INTEGER, config_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS run_products (
  run_id TEXT NOT NULL REFERENCES runs(run_id), product_id TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL,
  unit_cost_cents INTEGER NOT NULL, unit_price_cents INTEGER NOT NULL, initial_qty INTEGER NOT NULL,
  perishable INTEGER NOT NULL, shelf_life_days INTEGER, case_pack INTEGER NOT NULL, popularity REAL NOT NULL,
  planning_daily_units REAL NOT NULL, storage_capacity INTEGER NOT NULL, max_per_transaction INTEGER,
  min_qty INTEGER, max_qty INTEGER, PRIMARY KEY (run_id, product_id)
);
CREATE TABLE IF NOT EXISTS day_summary (
  run_id TEXT NOT NULL, day INTEGER NOT NULL, weekday TEXT NOT NULL, is_weekend INTEGER NOT NULL, rain INTEGER NOT NULL,
  expected_customers REAL NOT NULL, customers INTEGER NOT NULL, transactions INTEGER NOT NULL,
  opening_cash_cents INTEGER NOT NULL, sales_revenue_cents INTEGER NOT NULL, replenishment_spend_cents INTEGER NOT NULL,
  closing_cash_cents INTEGER NOT NULL, PRIMARY KEY (run_id, day)
);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, customer_no INTEGER NOT NULL, day INTEGER NOT NULL, hour INTEGER NOT NULL,
  minute INTEGER NOT NULL, mission TEXT NOT NULL, items_wanted INTEGER NOT NULL, units_bought INTEGER NOT NULL,
  units_lost INTEGER NOT NULL, txn_no INTEGER
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, txn_no INTEGER NOT NULL, day INTEGER NOT NULL, hour INTEGER NOT NULL,
  minute INTEGER NOT NULL, customer_no INTEGER NOT NULL, mission TEXT NOT NULL, items INTEGER NOT NULL, units INTEGER NOT NULL,
  total_cents INTEGER NOT NULL, cogs_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS transaction_lines (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, txn_no INTEGER NOT NULL, day INTEGER NOT NULL, product_id TEXT NOT NULL,
  qty INTEGER NOT NULL, unit_price_cents INTEGER NOT NULL, unit_cost_cents INTEGER NOT NULL, line_total_cents INTEGER NOT NULL,
  line_cost_cents INTEGER NOT NULL, earliest_expiry_day INTEGER, substituted_for TEXT
);
CREATE TABLE IF NOT EXISTS inventory_movements (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, day INTEGER NOT NULL, product_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('OPENING','RECEIPT','SALE','EXPIRY')), qty INTEGER NOT NULL,
  unit_cost_cents INTEGER NOT NULL, value_cents INTEGER NOT NULL, lot_received_day INTEGER, lot_expiry_day INTEGER, ref TEXT
);
CREATE TABLE IF NOT EXISTS inventory_daily (
  run_id TEXT NOT NULL, day INTEGER NOT NULL, product_id TEXT NOT NULL, opening_qty INTEGER NOT NULL, received_qty INTEGER NOT NULL,
  sold_qty INTEGER NOT NULL, expired_qty INTEGER NOT NULL, closing_qty INTEGER NOT NULL, closing_value_cents INTEGER NOT NULL,
  near_expiry_qty INTEGER NOT NULL, on_order_qty INTEGER NOT NULL, status TEXT NOT NULL, forecast REAL NOT NULL,
  days_cover REAL NOT NULL, lost_units INTEGER NOT NULL, sold_out_hour INTEGER, PRIMARY KEY (run_id, day, product_id)
);
CREATE TABLE IF NOT EXISTS demand_misses (
  run_id TEXT NOT NULL, day INTEGER NOT NULL, product_id TEXT NOT NULL, requested_units INTEGER NOT NULL,
  substituted_units INTEGER NOT NULL, lost_units INTEGER NOT NULL, PRIMARY KEY (run_id, day, product_id)
);
CREATE TABLE IF NOT EXISTS brain_events (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, day INTEGER NOT NULL, hour INTEGER NOT NULL, product_id TEXT,
  type TEXT NOT NULL, severity TEXT NOT NULL, message TEXT NOT NULL, metrics_json TEXT, action TEXT
);
CREATE TABLE IF NOT EXISTS replenishment_orders (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, order_no INTEGER NOT NULL, day_placed INTEGER NOT NULL, day_due INTEGER NOT NULL,
  lines INTEGER NOT NULL, units INTEGER NOT NULL, total_cents INTEGER NOT NULL, cash_before_cents INTEGER NOT NULL,
  cash_after_cents INTEGER NOT NULL, constrained INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS replenishment_lines (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, order_no INTEGER NOT NULL, product_id TEXT NOT NULL, reason TEXT NOT NULL,
  requested_qty INTEGER NOT NULL, ordered_qty INTEGER NOT NULL, unit_cost_cents INTEGER NOT NULL, line_cost_cents INTEGER NOT NULL,
  cash_constrained INTEGER NOT NULL, forecast REAL NOT NULL, stock_at_close INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cash_ledger (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL, seq INTEGER NOT NULL, day INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('OPENING','SALE','REPLENISHMENT')), amount_cents INTEGER NOT NULL,
  balance_after_cents INTEGER NOT NULL, ref TEXT
);
CREATE TABLE IF NOT EXISTS daily_reports (
  run_id TEXT NOT NULL, day INTEGER NOT NULL, generated_at TEXT NOT NULL, report_json TEXT NOT NULL, PRIMARY KEY (run_id, day)
);
CREATE TABLE IF NOT EXISTS run_integrity (
  run_id TEXT PRIMARY KEY, history_hash TEXT NOT NULL, row_counts_json TEXT NOT NULL, sealed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS submission_log (
  id INTEGER PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(run_id), submitted_at TEXT NOT NULL, note TEXT
);
CREATE INDEX IF NOT EXISTS ix_txn_run_day ON transactions(run_id, day);
CREATE UNIQUE INDEX IF NOT EXISTS ix_txn_run_no ON transactions(run_id, txn_no);
CREATE INDEX IF NOT EXISTS ix_inv_run_prod ON inventory_daily(run_id, product_id, day);
CREATE INDEX IF NOT EXISTS ix_miss_run ON demand_misses(run_id, product_id);
CREATE INDEX IF NOT EXISTS ix_ro_run ON replenishment_orders(run_id, day_placed);
CREATE INDEX IF NOT EXISTS ix_mv_run_type ON inventory_movements(run_id, type, day);
CREATE INDEX IF NOT EXISTS ix_lines_run_day ON transaction_lines(run_id, day, product_id);
CREATE INDEX IF NOT EXISTS ix_lines_run_txn ON transaction_lines(run_id, txn_no);
CREATE INDEX IF NOT EXISTS ix_cust_run_day ON customers(run_id, day);
CREATE INDEX IF NOT EXISTS ix_mv_run ON inventory_movements(run_id, product_id, day);
CREATE INDEX IF NOT EXISTS ix_ev_run ON brain_events(run_id, day, type);
CREATE INDEX IF NOT EXISTS ix_ev_run_prod ON brain_events(run_id, product_id);
CREATE INDEX IF NOT EXISTS ix_ledger_run ON cash_ledger(run_id, seq);
CREATE INDEX IF NOT EXISTS ix_ledger_ref ON cash_ledger(run_id, type, ref);
CREATE INDEX IF NOT EXISTS ix_rl_run ON replenishment_lines(run_id, order_no);
`;

let db;
export function getDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = DELETE'); // single-file database, safe to zip
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  for (const t of APPEND_ONLY) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${t}_no_update BEFORE UPDATE ON ${t}
             BEGIN SELECT RAISE(ABORT, 'Append-only: ${t} records cannot be modified'); END;`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${t}_no_delete BEFORE DELETE ON ${t}
             BEGIN SELECT RAISE(ABORT, 'Append-only: ${t} records cannot be deleted'); END;`);
  }
  return db;
}
