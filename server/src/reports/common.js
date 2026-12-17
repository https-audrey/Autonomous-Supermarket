import { getDb } from '../db.js';

export const $ = (cents) => Math.round(cents) / 100;
export const r2 = (x) => Math.round(x * 100) / 100;
export const r1 = (x) => Math.round(x * 10) / 10;

export function getRun(runId) {
  const db = getDb();
  const run = db.prepare('SELECT * FROM runs WHERE run_id = ?').get(runId);
  if (!run) return null;
  return { ...run, config: JSON.parse(run.config_json), config_json: undefined };
}

export function getProducts(runId) {
  return getDb().prepare('SELECT * FROM run_products WHERE run_id = ? ORDER BY product_id').all(runId).map((p) => ({
    id: p.product_id, name: p.name, category: p.category, unitCost: $(p.unit_cost_cents), unitPrice: $(p.unit_price_cents),
    initialQty: p.initial_qty, perishable: !!p.perishable, shelfLifeDays: p.shelf_life_days, casePack: p.case_pack,
    popularity: p.popularity, planningDailyUnits: p.planning_daily_units, storageCapacity: p.storage_capacity,
    maxPerTransaction: p.max_per_transaction, minQty: p.min_qty, maxQty: p.max_qty,
    marginPct: r1((1 - p.unit_cost_cents / p.unit_price_cents) * 100),
    openingValue: $(p.unit_cost_cents * p.initial_qty),
  }));
}

export const MISSION_LABELS = {
  LUNCH: 'Lunch / meal on the go', GRAB: 'Snack & drink grab', BREAKFAST: 'Breakfast / commuter',
  TOPUP: 'Evening top-up shop', ESSENTIALS: 'Household / personal essentials', STOCKUP: 'Weekend stock-up',
};
