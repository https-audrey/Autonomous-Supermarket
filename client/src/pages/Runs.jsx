import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, clearCache } from '../api.js';
import { Section, DataTable, Badge, Callout } from '../components/ui.jsx';
import { money } from '../format.js';

export default function Runs() {
  const [data, setData] = useState(null);
  const [seed, setSeed] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const load = () => api('/runs', { noCache: true }).then(setData);
  useEffect(() => { load(); }, []);
  const start = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api('/runs', { method: 'POST', body: { seed: seed === '' ? undefined : seed, label: label || undefined } });
      clearCache();
      setMsg({ tone: 'good', text: `Completed ${r.runId} (seed ${r.seed}) in ${r.durationMs} ms.`, runId: r.runId });
      load();
    } catch (e) { setMsg({ tone: 'critical', text: e.message }); }
    setBusy(false);
  };
  return (
    <>
      <Section title="Start a new run" subtitle="This runs a complete 60-day simulation with the current model configuration, which is frozen into the new run. Earlier runs are never changed.">
        <div className="filters">
          <label>Seed (optional) <input value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="random" inputMode="numeric" /></label>
          <label>Label (optional) <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. marker test" /></label>
          <button className="primary" onClick={start} disabled={busy}>{busy ? 'Simulating 60 days…' : 'Run 60-day simulation'}</button>
        </div>
        {msg && <Callout tone={msg.tone}>{msg.text} {msg.runId && <Link to={`/run/${msg.runId}/overview`}>Open {msg.runId}</Link>}</Callout>}
        <p className="muted small">Different seeds give different stochastic outcomes, so a new run will not reproduce the Submitted Run's figures. Re-using the Submitted Run's seed with the same model version reproduces its history exactly. The Submitted Run is set from the command line (<code>npm run submit-run -- RUN-ID</code>), and each change is appended to a submission log.</p>
      </Section>
      <Section title="All runs" subtitle={data ? `Submitted Run: ${data.submittedRunId ?? 'none'}` : ''}>
        {data && <DataTable columns={[
          { key: 'run_id', label: 'Run ID', render: (r) => <Link to={`/run/${r.run_id}/overview`}>{r.run_id}</Link> },
          { key: 'submitted', label: '', render: (r) => (r.submitted ? <Badge value="Submitted Run" tone="good" /> : '') },
          { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} tone="good" /> },
          { key: 'days_recorded', label: 'Days', align: 'right' }, { key: 'seed', label: 'Seed', align: 'right' },
          { key: 'revenue_cents', label: '60-day revenue', align: 'right', render: (r) => money(r.revenue_cents / 100) },
          { key: 'closing_cash_cents', label: 'Closing cash', align: 'right', render: (r) => money(r.closing_cash_cents / 100) },
          { key: 'created_at', label: 'Created', render: (r) => new Date(r.created_at).toLocaleString() },
          { key: 'label', label: 'Label' },
        ]} rows={data.runs} />}
      </Section>
    </>
  );
}
