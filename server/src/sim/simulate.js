// Orchestrates one complete 60-day run in memory and returns every history record to be persisted.
// Daily operating cycle:  receive yesterday's order -> remove expired stock -> trade -> Store Brain close review & order.
import { createRng } from './rng.js';
import { dayContext, generateCustomers, intendedBasket, productWeight } from './world.js';
import { reviewProduct, recordDayObservation, forecastDemand } from './brain.js';

export function simulate({ products, model, rules, conditions, seed }) {
  const rng = createRng(seed);
  const days = conditions.simulationDays;
  const out = {
    daySummary: [], customers: [], transactions: [], lines: [], movements: [], inventoryDaily: [],
    misses: [], brainEvents: [], orders: [], orderLines: [], cashLedger: [],
  };
  const byCategory = {};
  const state = new Map();
  for (const p of products) {
    (byCategory[p.category] ??= []).push(p);
    state.set(p.id, {
      product: p, lots: [], history: [], z: rules.perishable.initialSafetyZ,
      soldOutHour: null, openedEmpty: false, lastSlowAlertDay: null,
    });
  }

  let cash = Math.round(conditions.openingOperatingCash * 100);
  let ledgerSeq = 0;
  out.cashLedger.push({ seq: ++ledgerSeq, day: 1, type: 'OPENING', amount: cash, balance: cash, ref: 'Opening operating cash (client condition)' });

  // Opening inventory (funded from the separate A$40k inventory budget, not operating cash)
  for (const p of products) {
    const s = state.get(p.id);
    if (p.initialQty > 0) {
      s.lots.push({ receivedDay: 1, expiryDay: p.perishable ? 1 + p.shelfLifeDays : null, qty: p.initialQty });
      out.movements.push(mv(1, p, 'OPENING', p.initialQty, 1, p.perishable ? 1 + p.shelfLifeDays : null, 'Opening inventory'));
    }
  }

  let pending = null; // order placed last night
  let txnNo = 0, custNo = 0, orderNo = 0;
  let prevClosing = new Map(products.map((p) => [p.id, p.initialQty]));

  for (let day = 1; day <= days; day++) {
    const ctx = dayContext(day, model, rng);
    const openingCash = cash;
    const daily = new Map(products.map((p) => [p.id, { received: 0, expired: 0, sold: 0, requested: 0, substituted: 0, lost: 0 }]));

    // 1. Receive replenishment ordered at close of previous day
    if (pending) {
      for (const l of pending.lines) {
        const p = l.product;
        const s = state.get(p.id);
        const expiryDay = p.perishable ? day + p.shelfLifeDays : null;
        s.lots.push({ receivedDay: day, expiryDay, qty: l.qty });
        daily.get(p.id).received += l.qty;
        out.movements.push(mv(day, p, 'RECEIPT', l.qty, day, expiryDay, `Order #${pending.orderNo}`));
      }
      pending = null;
    }

    // 2. Remove expired stock before opening
    for (const s of state.values()) {
      const p = s.product;
      if (!p.perishable) continue;
      const keep = [];
      let expUnits = 0;
      for (const lot of s.lots) {
        if (lot.expiryDay <= day && lot.qty > 0) {
          out.movements.push(mv(day, p, 'EXPIRY', lot.qty, lot.receivedDay, lot.expiryDay, 'Expired – removed from sale, written off at cost'));
          expUnits += lot.qty;
        } else if (lot.qty > 0) keep.push(lot);
      }
      s.lots = keep;
      if (expUnits > 0) {
        daily.get(p.id).expired += expUnits;
        out.brainEvents.push(ev(day, 7, p.id, 'EXPIRED_REMOVED', 'warning',
          `${expUnits} expired unit(s) removed from sale before opening; written off A$${(expUnits * p.unitCostCents / 100).toFixed(2)} at cost.`,
          { units: expUnits, valueCents: expUnits * p.unitCostCents }, 'Removed from sale and written off'));
      }
    }
    for (const s of state.values()) {
      s.soldOutHour = null;
      s.openedEmpty = stockOf(s) === 0;
      if (s.openedEmpty) s.soldOutHour = 7;
    }

    // 3. Trading: customers arrive and shop
    const customers = generateCustomers(ctx, model, rng);
    let dayRevenue = 0, dayTxns = 0;
    for (const c of customers) {
      custNo++;
      const wanted = intendedBasket(c, ctx, model, byCategory, rng);
      const bought = new Map(); // productId -> {qty, earliestExpiry, substitutedFor}
      let unitsLost = 0, itemsWanted = 0;
      for (const [pid, qty] of wanted) {
        itemsWanted += qty;
        const s = state.get(pid);
        const d = daily.get(pid);
        const got = sell(s, qty, day, c.hour, out, bought, null);
        const short = qty - got;
        if (short > 0) {
          d.requested += short;
          // try substitution within category
          let subGot = 0;
          if (rng.next() < model.missions[c.mission].substituteProb) {
            const alts = byCategory[s.product.category].filter((p) => p.id !== pid && stockOf(state.get(p.id)) > 0);
            if (alts.length) {
              const alt = rng.pick(alts.map((p) => [p, productWeight(p, c.mission, ctx, model)]));
              subGot = sell(state.get(alt.id), short, day, c.hour, out, bought, pid);
            }
          }
          d.substituted += subGot;
          d.lost += short - subGot;
          unitsLost += short - subGot;
        }
      }
      let txn = null;
      if (bought.size > 0) {
        txnNo++;
        let total = 0, cogs = 0, units = 0;
        for (const [pid, b] of bought) {
          const p = state.get(pid).product;
          const lineTotal = b.qty * p.unitPriceCents;
          const lineCost = b.qty * p.unitCostCents;
          total += lineTotal; cogs += lineCost; units += b.qty;
          daily.get(pid).sold += b.qty;
          out.lines.push({ txnNo, day, productId: pid, qty: b.qty, unitPrice: p.unitPriceCents, unitCost: p.unitCostCents,
            lineTotal, lineCost, earliestExpiryDay: b.earliestExpiry, substitutedFor: b.substitutedFor });
        }
        txn = txnNo;
        out.transactions.push({ txnNo, day, hour: c.hour, minute: c.minute, customerNo: custNo, mission: c.mission,
          items: bought.size, units, total, cogs });
        cash += total;
        dayRevenue += total;
        dayTxns++;
        out.cashLedger.push({ seq: ++ledgerSeq, day, type: 'SALE', amount: total, balance: cash, ref: `T${txnNo}` });
      }
      out.customers.push({ customerNo: custNo, day, hour: c.hour, minute: c.minute, mission: c.mission, itemsWanted,
        unitsBought: [...bought.values()].reduce((a, b) => a + b.qty, 0), unitsLost, txnNo: txn });
    }

    // aggregated daily SALE movements (traceable to transaction_lines)
    for (const p of products) {
      const d = daily.get(p.id);
      if (d.sold > 0) out.movements.push(mv(day, p, 'SALE', d.sold, null, null, `Sum of day ${day} transaction lines`));
      if (d.requested > 0) out.misses.push({ day, productId: p.id, requested: d.requested, substituted: d.substituted, lost: d.lost });
    }

    // 4. Store Brain close-of-day review
    const proposals = [];
    const reviews = new Map();
    for (const p of products) {
      const s = state.get(p.id);
      const d = daily.get(p.id);
      recordDayObservation(s, d.sold, d.expired, d.received);
      const r = reviewProduct(s, day, rules);
      reviews.set(p.id, r);
      for (const a of r.alerts) out.brainEvents.push(ev(day, 23, p.id, a.type, a.severity, a.message, a.metrics, null));
      if (r.proposal) {
        proposals.push({ product: p, ...r.proposal, forecast: r.forecast, closing: r.closing });
        if (r.proposal.capped) out.brainEvents.push(ev(day, 23, p.id, 'STORAGE_CAPPED', 'info',
          `Order limited to ${r.proposal.qty} so stock stays within storage capacity of ${p.storageCapacity} units.`,
          { capacity: p.storageCapacity, ordered: r.proposal.qty }, 'Order capped at storage capacity'));
      }
    }

    const ordered = new Map();
    if (day < rules.noOrderAfterDay && day < days) {
      proposals.sort((a, b) => a.tier - b.tier || b.priority - a.priority);
      const cashBefore = cash;
      const lines = [];
      for (const pr of proposals) {
        const unit = pr.product.unitCostCents;
        let qty = pr.qty;
        let constrained = 0;
        if (qty * unit > cash - rules.cash.reserveFloor * 100) {
          const caseCost = unit * pr.product.casePack;
          const affordableCases = Math.floor((cash - rules.cash.reserveFloor * 100) / caseCost);
          qty = Math.max(0, affordableCases) * pr.product.casePack;
          constrained = 1;
        }
        if (constrained) {
          out.brainEvents.push(ev(day, 23, pr.product.id, 'CASH_CONSTRAINED', 'critical',
            `Requested ${pr.qty} (A$${(pr.qty * unit / 100).toFixed(2)}) but only A$${(Math.max(0, cash - rules.cash.reserveFloor * 100) / 100).toFixed(2)} spendable cash remained after higher-priority lines; ordered ${qty}.`,
            { requested: pr.qty, ordered: qty, cashCents: cash }, qty > 0 ? `Reduced order to ${qty}` : 'Order skipped'));
        }
        if (qty > 0) {
          cash -= qty * unit;
          lines.push({ product: pr.product, qty, requested: pr.qty, reason: pr.reason, constrained, forecast: pr.forecast, closing: pr.closing });
          ordered.set(pr.product.id, qty);
        }
      }
      if (lines.length) {
        orderNo++;
        const total = lines.reduce((a, l) => a + l.qty * l.product.unitCostCents, 0);
        out.orders.push({ orderNo, dayPlaced: day, dayDue: day + 1, lines: lines.length, units: lines.reduce((a, l) => a + l.qty, 0),
          total, cashBefore, cashAfter: cash, constrained: lines.some((l) => l.constrained) ? 1 : 0 });
        for (const l of lines) {
          out.orderLines.push({ orderNo, productId: l.product.id, reason: l.reason, requested: l.requested, qty: l.qty,
            unitCost: l.product.unitCostCents, lineCost: l.qty * l.product.unitCostCents, constrained: l.constrained,
            forecast: Math.round(l.forecast * 100) / 100, stockAtClose: l.closing });
        }
        out.cashLedger.push({ seq: ++ledgerSeq, day, type: 'REPLENISHMENT', amount: -total, balance: cash, ref: `Order #${orderNo}` });
        out.brainEvents.push(ev(day, 23, null, 'REPLENISHMENT_ORDER', 'info',
          `Order #${orderNo}: ${lines.length} lines, ${lines.reduce((a, l) => a + l.qty, 0)} units, A$${(total / 100).toFixed(2)} (cash A$${(cashBefore / 100).toFixed(2)} -> A$${(cash / 100).toFixed(2)}). Arrives before opening Day ${day + 1}.`,
          { orderNo, totalCents: total, cashBefore, cashAfter: cash }, 'Order placed'));
        pending = { orderNo, lines };
      }
    }
    // attach actions to alerts raised tonight
    for (const e of out.brainEvents) {
      if (e.day !== day || e.action != null || !e.productId) continue;
      const q = ordered.get(e.productId);
      if (['SOLD_OUT', 'LOW_STOCK'].includes(e.type)) {
        e.action = day >= days ? 'No order: end of simulation horizon (no Day 61)'
          : q ? `Replenishment ordered: ${q} units (order #${orderNo}), arrives Day ${day + 1}` : 'No order placed (see cash/slow-mover events)';
      } else if (e.type === 'SLOW_MOVER') e.action = 'Replenishment held / cover reduced; flagged to manager for range review';
      else if (e.type === 'EXPIRY_WARNING') e.action = 'Excluded from tomorrow\'s usable cover; will be removed at next opening';
      else if (e.type.startsWith('PERISHABLE_BUFFER')) e.action = 'Safety buffer adjusted for future orders';
      else e.action = 'Recorded';
    }

    // 5. Daily inventory snapshot
    for (const p of products) {
      const s = state.get(p.id);
      const d = daily.get(p.id);
      const r = reviews.get(p.id);
      const closing = stockOf(s);
      out.inventoryDaily.push({
        day, productId: p.id, opening: prevClosing.get(p.id), received: d.received, sold: d.sold, expired: d.expired,
        closing, closingValue: closing * p.unitCostCents,
        nearExpiry: p.perishable ? s.lots.filter((l) => l.expiryDay <= day + 2).reduce((a, l) => a + l.qty, 0) : 0,
        onOrder: ordered.get(p.id) ?? 0, status: r.status, forecast: Math.round(r.forecast * 100) / 100,
        daysCover: Math.round((closing / Math.max(r.forecast, 0.05)) * 10) / 10,
        lostUnits: d.lost, soldOutHour: s.soldOutHour,
      });
      prevClosing.set(p.id, closing);
    }

    out.daySummary.push({
      day, weekday: ctx.weekday, isWeekend: ctx.isWeekend ? 1 : 0, rain: ctx.rain ? 1 : 0,
      expectedCustomers: Math.round(ctx.expectedCustomers * 10) / 10, customers: customers.length, transactions: dayTxns,
      openingCash, salesRevenue: dayRevenue, replenishmentSpend: openingCash + dayRevenue - cash, closingCash: cash,
    });
  }
  return out;

  // ---- helpers (closure over out/state)
  function mv(day, p, type, qty, lotReceivedDay, lotExpiryDay, ref) {
    return { day, productId: p.id, type, qty, unitCost: p.unitCostCents, value: qty * p.unitCostCents, lotReceivedDay, lotExpiryDay, ref };
  }
  function ev(day, hour, productId, type, severity, message, metrics, action) {
    return { day, hour, productId, type, severity, message, metrics, action };
  }
}

function stockOf(s) { return s.lots.reduce((a, l) => a + l.qty, 0); }

// Sell up to qty units FIFO-by-expiry from in-date lots; records intraday STOCKOUT detection.
function sell(s, qty, day, hour, out, bought, substitutedFor) {
  const lots = s.lots.filter((l) => l.qty > 0 && (l.expiryDay == null || l.expiryDay > day))
    .sort((a, b) => (a.expiryDay ?? Infinity) - (b.expiryDay ?? Infinity) || a.receivedDay - b.receivedDay);
  let remaining = qty, got = 0, earliest = null;
  for (const lot of lots) {
    if (remaining === 0) break;
    const take = Math.min(lot.qty, remaining);
    lot.qty -= take; remaining -= take; got += take;
    if (lot.expiryDay != null && (earliest == null || lot.expiryDay < earliest)) earliest = lot.expiryDay;
  }
  s.lots = s.lots.filter((l) => l.qty > 0);
  if (got > 0) {
    const b = bought.get(s.product.id) ?? { qty: 0, earliestExpiry: null, substitutedFor };
    b.qty += got;
    if (earliest != null && (b.earliestExpiry == null || earliest < b.earliestExpiry)) b.earliestExpiry = earliest;
    bought.set(s.product.id, b);
    if (stockOf(s) === 0 && s.soldOutHour == null) {
      s.soldOutHour = hour;
      out.brainEvents.push({ day, hour, productId: s.product.id, type: 'STOCKOUT', severity: 'critical',
        message: `Last unit sold at ${String(hour).padStart(2, '0')}:00 – product unavailable for the rest of the day (no intraday replenishment).`,
        metrics: { hour }, action: 'Detected in real time; replenishment decided at close' });
    }
  }
  return got;
}

export { forecastDemand };
