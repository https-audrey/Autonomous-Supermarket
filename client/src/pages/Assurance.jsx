import React from 'react';
import { useParams } from 'react-router-dom';
import { useApi, Loader, Section, DataTable, Badge, DayLink, ProductLink, Stat, StatGrid, Callout } from '../components/ui.jsx';
import { money2, num } from '../format.js';

export default function Assurance({ embedded }) {
  const { runId } = useParams();
  const st = useApi(`/runs/${runId}/assurance`);
  return (
    <Loader state={st}>{(a) => {
      const groups = [...new Set(a.checks.map((c) => c.group))];
      const inv = a.checks.find((c) => c.name.startsWith('Opening + received'));
      const rev = a.checks.find((c) => c.name.startsWith('Daily revenue ='));
      const cash = a.checks.find((c) => c.name.startsWith('Closing cash ='));
      return (
        <>
          <Section title={embedded ? 'Part 4 — Commercial Assurance' : 'Commercial Assurance'} subtitle="Client question: can the client trust the report? Every check is recomputed live from the stored records each time this page loads.">
            <div className={`assure-banner ${a.overall === 'PASS' ? 'ok' : 'bad'}`}>
              <Badge value={a.overall} /> <b>{a.summary.passed} of {a.summary.checks} integrity checks passed</b> for run <b>{a.runId}</b>.
              <div>{a.disclosures.map((d, i) => <div key={i}>{d}</div>)}</div>
            </div>
            <h3>History completeness</h3>
            <StatGrid>
              <Stat label="Submitted / selected Run ID" value={a.history.runId} sub={`seed ${a.history.seed} · ${a.history.modelVersion}`} />
              <Stat label="Days retained" value={`${a.history.daysRetained}/${a.history.daysExpected}`} tone={a.history.daysRetained === a.history.daysExpected ? 'good' : 'critical'} />
              <Stat label="Transactions retained" value={num(a.history.recordCounts.transactions)} sub={`${num(a.history.recordCounts.transaction_lines)} line items`} />
              <Stat label="Inventory records" value={num(a.history.recordCounts.inventory_movements)} sub={`movements + ${num(a.history.recordCounts.inventory_daily)} daily snapshots`} />
              <Stat label="Replenishment records" value={num(a.history.recordCounts.replenishment_orders)} sub={`orders + ${num(a.history.recordCounts.replenishment_lines)} lines`} />
              <Stat label="Store Brain records" value={num(a.history.recordCounts.brain_events)} sub="alerts, decisions & orders" />
              <Stat label="Cash ledger entries" value={num(a.history.recordCounts.cash_ledger)} />
              <Stat label="Customers recorded" value={num(a.history.recordCounts.customers)} />
            </StatGrid>
            <p className="muted small mono">History fingerprint (SHA-256 over config + all history rows): sealed {a.history.sealedHash} · recomputed {a.history.recomputedHash}</p>
          </Section>

          <Section title="Key reconciliations">
            <div className="recon-grid">
              <div className="recon">
                <h4>Inventory <Badge value={inv.status} /></h4>
                <div className="eq">opening {num(inv.evidence.totals.opening)} + received {num(inv.evidence.totals.received)} − sold {num(inv.evidence.totals.sold)} − expired {num(inv.evidence.totals.expired)} = <b>{num(inv.evidence.totals.computed)}</b></div>
                <div className="muted small">Recorded closing stock: {num(inv.evidence.totals.recorded)} units</div>
              </div>
              <div className="recon">
                <h4>Revenue <Badge value={rev.status} /></h4>
                <div className="eq">Σ of 60 daily revenues = Σ of {num(a.history.recordCounts.transactions)} transaction totals</div>
                <div className="muted small">{rev.detail}</div>
              </div>
              <div className="recon">
                <h4>Operating cash <Badge value={cash.status} /></h4>
                <div className="eq">{money2(cash.evidence.opening)} + {money2(cash.evidence.revenue)} − {money2(cash.evidence.spend)} = <b>{money2(cash.evidence.expected)}</b></div>
                <div className="muted small">Recorded closing cash: {money2(cash.evidence.recorded)}</div>
              </div>
            </div>
          </Section>

          {groups.map((g) => (
            <Section key={g} title={g}>
              <DataTable dense columns={[
                { key: 'status', label: 'Status', render: (c) => <Badge value={c.status} /> }, { key: 'name', label: 'Check' }, { key: 'detail', label: 'Result' },
              ]} rows={a.checks.filter((c) => c.group === g)} />
            </Section>
          ))}

          <Section title="Daily revenue reconciliation (all 60 days)" subtitle="Daily summary revenue vs sum of transaction totals vs sum of line items vs cash-ledger sale entries.">
            <DataTable dense pageSize={15} columns={[
              { key: 'day', label: 'Day', render: (r) => <DayLink day={r.day} /> },
              { key: 'reportedRevenue', label: 'Daily revenue', align: 'right', render: (r) => money2(r.reportedRevenue) },
              { key: 'transactionTotals', label: 'Σ transactions', align: 'right', render: (r) => money2(r.transactionTotals) },
              { key: 'lineTotals', label: 'Σ lines', align: 'right', render: (r) => money2(r.lineTotals) },
              { key: 'cashLedgerSales', label: 'Σ cash ledger', align: 'right', render: (r) => money2(r.cashLedgerSales) },
              { key: 'ok', label: 'Result', render: (r) => <Badge value={r.ok ? 'PASS' : 'FAIL'} /> },
            ]} rows={rev.evidence.rows} />
          </Section>

          <Section title="Inventory reconciliation by product">
            <DataTable dense pageSize={15} columns={[
              { key: 'productId', label: 'Product', render: (r) => <ProductLink id={r.productId} /> },
              { key: 'opening', label: 'Opening', align: 'right' }, { key: 'received', label: '+Received', align: 'right' }, { key: 'sold', label: '−Sold', align: 'right' },
              { key: 'expired', label: '−Expired', align: 'right' }, { key: 'computedClosing', label: '=Computed', align: 'right' },
              { key: 'recordedClosing', label: 'Recorded closing', align: 'right' }, { key: 'soldPerTransactions', label: 'Sold per txn lines', align: 'right' },
              { key: 'ok', label: 'Result', render: (r) => <Badge value={r.ok ? 'PASS' : 'FAIL'} /> },
            ]} rows={inv.evidence.rows} />
          </Section>

          <Section title="Exceptions" subtitle="Business problems are not integrity failures. They are disclosed here and analysed in Parts 2 and 3.">
            <DataTable dense columns={[{ key: 'type', label: 'Business exception' }, { key: 'count', label: 'Count', align: 'right' }, { key: 'note', label: 'Treatment' }]} rows={a.businessExceptions} />
            <Callout tone={a.overall === 'PASS' ? 'good' : 'critical'} title="Integrity failures / unexplained exceptions:">
              {a.overall === 'PASS' ? 'None. No negative stock, no overselling, no expired-product sales, no unexplained cash movement and no unreconciled total.' : a.disclosures.join(' ')}
            </Callout>
          </Section>
        </>
      );
    }}</Loader>
  );
}
