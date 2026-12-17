// Express API + static hosting of the built React client.
// Read-only over history: the only write route is POST /api/runs (start a new, separate run).
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, DB_PATH } from './db.js';
import { createRun, listRuns, getSubmittedRunId, loadSeedCatalogue } from './runService.js';
import { getRun, getProducts } from './reports/common.js';
import { buildReport } from './reports/report.js';
import { buildFindings } from './reports/findings.js';
import { buildAssurance } from './reports/assurance.js';
import { getStoredDaily, listTransactions, getTransaction, productTrace, listEvents } from './reports/daily.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const app = express();
app.use(express.json());

getDb();
if (listRuns().length === 0) {
  console.log('No runs in database – creating an initial run so the application has data to show...');
  const r = createRun({ label: 'Auto-created on empty database' });
  console.log(`Created ${r.runId}`);
}

// Completed runs are immutable, so derived reports can be cached safely per run.
const cache = new Map();
const cached = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); };
const requireRun = (req, res, next) => {
  const run = getRun(req.params.runId);
  if (!run) return res.status(404).json({ error: `Run ${req.params.runId} not found` });
  req.run = run;
  next();
};

app.get('/api/health', (_req, res) => res.json({ ok: true, db: DB_PATH }));
app.get('/api/runs', (_req, res) => res.json({ submittedRunId: getSubmittedRunId(), runs: listRuns() }));
app.get('/api/submitted', (_req, res) => res.json({ runId: getSubmittedRunId() }));
app.get('/api/catalogue-seed', (_req, res) => res.json(loadSeedCatalogue()));

app.post('/api/runs', (req, res) => {
  try {
    const seed = req.body?.seed !== undefined && req.body.seed !== '' ? Number(req.body.seed) : undefined;
    if (seed !== undefined && !Number.isInteger(seed)) return res.status(400).json({ error: 'Seed must be an integer' });
    const r = createRun({ seed, label: req.body?.label || null });
    res.status(201).json(r);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/runs/:runId', requireRun, (req, res) => {
  const products = getProducts(req.params.runId);
  res.json({
    runId: req.run.run_id, createdAt: req.run.created_at, completedAt: req.run.completed_at, status: req.run.status, seed: req.run.seed,
    modelVersion: req.run.model_version, label: req.run.label, durationMs: req.run.duration_ms, submitted: getSubmittedRunId() === req.run.run_id,
    config: req.run.config, products,
    openingInventoryCost: Math.round(products.reduce((a, p) => a + p.unitCost * p.initialQty, 0) * 100) / 100,
  });
});
app.get('/api/runs/:runId/report', requireRun, (req, res) => {
  const id = req.params.runId;
  res.json(cached(`report:${id}`, () => {
    const report = buildReport(id);
    return { ...report, part3: buildFindings(id, report) };
  }));
});
app.get('/api/runs/:runId/assurance', requireRun, (req, res) => res.json(buildAssurance(req.params.runId))); // always recomputed live
app.get('/api/runs/:runId/days/:day', requireRun, (req, res) => {
  const d = getStoredDaily(req.params.runId, Number(req.params.day));
  if (!d) return res.status(404).json({ error: 'Daily Report not found' });
  res.json(d);
});
app.get('/api/runs/:runId/days/:day/transactions', requireRun, (req, res) => {
  const { offset = 0, limit = 50, hour } = req.query;
  res.json(listTransactions(req.params.runId, Number(req.params.day), { offset: Number(offset), limit: Math.min(Number(limit), 500), hour: hour !== undefined && hour !== '' ? Number(hour) : undefined }));
});
app.get('/api/runs/:runId/transactions/:txnNo', requireRun, (req, res) => {
  const t = getTransaction(req.params.runId, Number(req.params.txnNo));
  if (!t) return res.status(404).json({ error: 'Transaction not found' });
  res.json(t);
});
app.get('/api/runs/:runId/products/:productId', requireRun, (req, res) => {
  const t = productTrace(req.params.runId, req.params.productId);
  if (!t) return res.status(404).json({ error: 'Product not found' });
  res.json(t);
});
app.get('/api/runs/:runId/events', requireRun, (req, res) => {
  const { type, day, product, limit, offset } = req.query;
  res.json(listEvents(req.params.runId, { type, day, productId: product, limit: Math.min(Number(limit ?? 200), 1000), offset: Number(offset ?? 0) }));
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

const dist = path.join(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (_req, res) => res.send('API running. Build the client (npm run build) or use the Vite dev server (npm run dev, http://localhost:5173).'));
}

app.listen(PORT, () => {
  console.log(`Autonomous Supermarket API on http://localhost:${PORT}  (database: ${DB_PATH})`);
  console.log(`Submitted Run: ${getSubmittedRunId() ?? '(none set – run: npm run submit-run -- <RUN_ID>)'}`);
});
