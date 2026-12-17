// Usage: npm run submit-run -- <RUN_ID> ["note"]   (appends to submission_log; latest entry is the Submitted Run)
import { submitRun } from '../src/runService.js';
const id = process.argv[2];
if (!id) { console.error('Usage: npm run submit-run -- <RUN_ID>'); process.exit(1); }
submitRun(id, process.argv[3]);
console.log(`Submitted Run set to ${id}`);
