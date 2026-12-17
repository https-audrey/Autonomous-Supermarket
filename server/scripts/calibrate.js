// Pre-opening planning: estimates expected daily unit demand per product from the declared customer model
// (Monte Carlo over 8 steady-state weeks, ignoring stock limits) and sizes the opening inventory within the
// A$40,000 budget. Output is frozen to src/config/catalogue.seed.json, which runs load.
// Re-running this is a model change: any new run will snapshot the new seed data; existing runs are untouched.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogueBase } from '../src/config/catalogueBase.js';
import { CUSTOMER_MODEL, CLIENT_CONDITIONS, BRAIN_RULES } from '../src/config/model.js';
import { createRng } from '../src/sim/rng.js';
import { generateCustomers, intendedBasket } from '../src/sim/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ST = BRAIN_RULES.storage;
const rng = createRng(20260101);
// planner uses generic popularity only – local appeal is unknown before opening
const PLAN_MODEL = { ...CUSTOMER_MODEL, localAppeal: {} };
const byCategory = {};
for (const p of catalogueBase) (byCategory[p.category] ??= []).push(p);
const units = Object.fromEntries(catalogueBase.map((p) => [p.id, 0]));
const WEEKS = 8;
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
for (let w = 0; w < WEEKS; w++) {
  for (const wd of days) {
    const ctx = { weekday: wd, isWeekend: wd === 'Sat' || wd === 'Sun', rain: rng.next() < CUSTOMER_MODEL.weather.rainProbability,
      expectedCustomers: CUSTOMER_MODEL.weekdayBaseCustomers * CUSTOMER_MODEL.dayOfWeekFactor[wd] };
    if (ctx.rain) ctx.expectedCustomers *= CUSTOMER_MODEL.weather.rainFootfallFactor;
    for (const c of generateCustomers(ctx, PLAN_MODEL, rng)) {
      for (const [pid, q] of intendedBasket(c, ctx, PLAN_MODEL, byCategory, rng)) units[pid] += q;
    }
  }
}
const ceilCase = (x, c) => Math.max(1, Math.ceil(x / c)) * c;
const seed = catalogueBase.map((p) => {
  const plan = Math.round((units[p.id] / (WEEKS * 7)) * 100) / 100;
  // storage capacity (shelf + backroom) in units
  let capacity = p.perishable
    ? Math.max(ST.minCases * p.casePack, ceilCase(plan * ST.perishableDays, p.casePack))
    : Math.max(ST.minCases * p.casePack, ceilCase(plan * ST.nonPerishableDays, p.casePack));
  if (p.minMax) capacity = Math.max(capacity, p.minMax.max);
  let qty;
  if (p.minMax) qty = p.minMax.max;
  else if (p.perishable) {
    // full (un-ramped) planned demand for the cover period, rounded UP to cases, so Day 1 does not open short
    const cover = Math.min(3, Math.max(1, p.shelfLifeDays - 1));
    qty = Math.min(capacity, ceilCase(plan * cover, p.casePack));
  } else qty = capacity; // non-perishables open full to storage capacity
  return { ...p, planningDailyUnits: plan, storageCapacity: capacity, initialQty: qty };
});
const total = seed.reduce((a, p) => a + p.unitCost * p.initialQty, 0);
console.table(seed.map((p) => ({ id: p.id, plan: p.planningDailyUnits, cap: p.storageCapacity, qty: p.initialQty, cost: +(p.unitCost * p.initialQty).toFixed(2) })));
console.log('Opening inventory at cost: A$' + total.toFixed(2), 'budget', CLIENT_CONDITIONS.openingInventoryBudget);
if (total > CLIENT_CONDITIONS.openingInventoryBudget) { console.error('Over budget – not written'); process.exit(1); }
fs.writeFileSync(path.join(__dirname, '../src/config/catalogue.seed.json'), JSON.stringify({
  generatedBy: 'scripts/calibrate.js', nonPerishableCoverDays: ST.nonPerishableDays,
  openingRule: `Non-perishables open full to storage capacity = max(${ST.minCases} cases, ${ST.nonPerishableDays} days of planned demand). Perishables open with planned demand x cover days (1-3), rounded up to whole cases. Min/max items open at their max.`,
  perishableRule: 'planned demand x cover days (min(3, max(1, shelf life - 1))), rounded UP to whole cases, capped at storage capacity',
  openingInventoryCost: Math.round(total * 100) / 100, products: seed }, null, 2));
console.log('wrote catalogue.seed.json');
