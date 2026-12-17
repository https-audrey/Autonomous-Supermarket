// Usage: npm run new-run -- [seed] [label]
import { createRun } from '../src/runService.js';
const seed = process.argv[2] ? Number(process.argv[2]) : undefined;
const r = createRun({ seed, label: process.argv[3] });
console.log(`Created ${r.runId} (seed ${r.seed}) in ${r.durationMs} ms`);
