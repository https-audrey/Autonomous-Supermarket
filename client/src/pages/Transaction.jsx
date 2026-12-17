import React from 'react';
import { useParams } from 'react-router-dom';
import { useApi, Loader, Section, DataTable, ProductLink, DayLink, Badge } from '../components/ui.jsx';
import { money2 } from '../format.js';

export default function Transaction() {
  const { runId, txnNo } = useParams();
  const st = useApi(`/runs/${runId}/transactions/${txnNo}`);
  return (
    <Loader state={st}>{(t) => {
      const sum = t.lines.reduce((a, l) => a + l.lineTotal, 0);
      const ok = Math.abs(sum - t.total) < 0.005 && t.cashLedger && Math.abs(t.cashLedger.amount - t.total) < 0.005;
      return (
        <Section title={`Transaction T${t.txnNo}`} subtitle={<>{<DayLink day={t.day} />} at {t.time} · customer C{t.customerNo} · mission: {t.missionLabel}</>}>
          <DataTable columns={[
            { key: 'name', label: 'Product', render: (l) => <ProductLink id={l.productId} name={l.name} /> },
            { key: 'qty', label: 'Qty', align: 'right' }, { key: 'unitPrice', label: 'Unit price', align: 'right', render: (l) => money2(l.unitPrice) },
            { key: 'lineTotal', label: 'Line total', align: 'right', render: (l) => money2(l.lineTotal) },
            { key: 'unitCost', label: 'Unit cost', align: 'right', render: (l) => money2(l.unitCost) },
            { key: 'earliestExpiryDay', label: 'Lot expiry day', render: (l) => (l.earliestExpiryDay ? `Day ${l.earliestExpiryDay} (sold Day ${t.day} – in date)` : 'n/a') },
            { key: 'substitutedFor', label: 'Substitute for', render: (l) => (l.substitutedFor ? <ProductLink id={l.substitutedFor} /> : '') },
          ]} rows={t.lines} />
          <div className="cashline">
            Total {money2(t.total)} = sum of lines {money2(sum)}; COGS {money2(t.cogs)}. Cash ledger entry #{t.cashLedger?.seq}: +{money2(t.cashLedger?.amount)} → balance {money2(t.cashLedger?.balanceAfter)}. <Badge value={ok ? 'PASS' : 'FAIL'} />
          </div>
        </Section>
      );
    }}</Loader>
  );
}
