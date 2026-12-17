// Usage: npm run verify [-- RUN_ID]
// 1) Runs every Commercial Assurance check on a run (default: the Submitted Run) and prints PASS/FAIL.
// 2) Stress-tests the Store Brain's cash constraint in memory (nothing is written to the database):
//    the same model is simulated with A$0 opening cash and a A$4,500 cash reserve the Brain may not spend to prove orders never exceed available cash.
import { buildAssurance } from '../src/reports/assurance.js';
import { getSubmittedRunId, loadSeedCatalogue } from '../src/runService.js';
import { simulate } from '../src/sim/simulate.js';
import { CLIENT_CONDITIONS, CUSTOMER_MODEL, BRAIN_RULES } from '../src/config/model.js';

const runId = process.argv[2] || getSubmittedRunId();
const a = buildAssurance(runId);
console.log(`\nCommercial Assurance for ${runId}: ${a.overall} (${a.summary.passed}/${a.summary.checks})`);
for (const c of a.checks) console.log(`  ${c.status}  ${c.group} – ${c.name}\n        ${c.detail}`);

console.log('\nCash-constraint stress test (in memory only, opening cash A$0, reserve A$4,500):');
const products = loadSeedCatalogue().products.map((p) => ({ ...p, unitCostCents: Math.round(p.unitCost * 100), unitPriceCents: Math.round(p.unitPrice * 100) }));
const out = simulate({ products, model: CUSTOMER_MODEL, rules: { ...BRAIN_RULES, cash: { ...BRAIN_RULES.cash, reserveFloor: 4500 } }, conditions: { ...CLIENT_CONDITIONS, openingOperatingCash: 0 }, seed: 99 });
const constrained = out.brainEvents.filter((e) => e.type === 'CASH_CONSTRAINED');
const overspend = out.orders.filter((o) => o.total > o.cashBefore - 450000 || o.cashAfter < 450000);
console.log(`  CASH_CONSTRAINED decisions: ${constrained.length} (first on Day ${constrained[0]?.day ?? '-'})`);
console.log(`  Orders exceeding available cash: ${overspend.length}  => ${overspend.length === 0 ? 'PASS' : 'FAIL'}`);
console.log(`  Example: ${constrained[0]?.message ?? 'n/a'}`);
process.exit(a.overall === 'PASS' && overspend.length === 0 ? 0 : 1);
