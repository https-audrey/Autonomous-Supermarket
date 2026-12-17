// Autonomous Store Brain: rule-based. Observes closing state, raises alerts, decides replenishment
// within available operating cash. Pure decision logic – the orchestrator (simulate.js) records everything.

const TRADING_HOURS = 16;

export function planningWeight(day) {
  if (day < 7) return 3;
  if (day < 14) return 1;
  return 0;
}

// Demand estimate per product: mean of stockout-corrected sales over the last N valid days, blended with
// the pre-opening planning estimate while history is short.
export function forecastDemand(state, day, rules) {
  const window = state.history.slice(-rules.forecast.windowDays).filter((h) => h.valid);
  const sumAdj = window.reduce((a, h) => a + h.adjusted, 0);
  const w = planningWeight(day);
  const denom = window.length + w;
  if (denom === 0) return state.product.planningDailyUnits;
  return (sumAdj + w * state.product.planningDailyUnits) / denom;
}

export function recordDayObservation(state, sold, expired, received) {
  // availability: hours the product was on sale today
  let frac = 1;
  if (state.soldOutHour != null) frac = Math.max(0, (state.soldOutHour - 7 + 0.5) / TRADING_HOURS);
  if (state.openedEmpty) frac = 0;
  const valid = frac >= 0.25;
  const adjusted = valid ? sold / Math.max(frac, 0.25) : 0;
  state.history.push({ sold, expired, received, frac, valid, adjusted });
}

function last(state, n, key) {
  return state.history.slice(-n).reduce((a, h) => a + h[key], 0);
}

function roundPerishable(need, casePack, usable, forecast) {
  if (need <= 0) return 0;
  let cases = Math.floor(need / casePack);
  const rem = need - cases * casePack;
  if (rem >= casePack / 2) cases += 1;
  if (cases === 0 && usable === 0 && forecast >= 0.3) cases = 1;
  return cases * casePack;
}

/**
 * Review one product at close of `day`. Returns { status, alerts[], proposal|null, metrics }.
 * alerts: { type, severity, message, metrics }
 */
export function reviewProduct(state, day, rules) {
  const p = state.product;
  const f = forecastDemand(state, day, rules);
  const closing = state.lots.reduce((a, l) => a + l.qty, 0);
  const alerts = [];
  let proposal = null;
  let status = 'OK';
  const sold7 = last(state, 7, 'sold');
  const exp7 = last(state, 7, 'expired');
  const margin = (p.unitPriceCents - p.unitCostCents) / 100;
  const metrics = { forecast: round2(f), closing, sold7, expired7: exp7 };

  if (p.perishable) {
    const usable = state.lots.filter((l) => l.expiryDay > day + 1).reduce((a, l) => a + l.qty, 0);
    const expiringTomorrow = state.lots.filter((l) => l.expiryDay === day + 1).reduce((a, l) => a + l.qty, 0);
    metrics.usableTomorrow = usable;
    metrics.expiringAtNextOpening = expiringTomorrow;
    metrics.safetyZ = state.z;

    if (expiringTomorrow > 0) {
      alerts.push({
        type: 'EXPIRY_WARNING', severity: 'warning',
        message: `${expiringTomorrow} unit(s) reach expiry before tomorrow's opening (A$${(expiringTomorrow * p.unitCostCents / 100).toFixed(2)} at cost); they will be removed from sale. No markdown capability in this prototype, so they are excluded from tomorrow's cover.`,
        metrics: { ...metrics },
      });
    }

    // adaptive safety buffer
    const wasteRate = sold7 + exp7 > 0 ? exp7 / (sold7 + exp7) : 0;
    metrics.wasteRate7 = round2(wasteRate);
    if (day >= 3) {
      if (wasteRate > rules.perishable.wasteRateCutThreshold && state.z > rules.perishable.safetyZMin) {
        const old = state.z;
        state.z = Math.max(rules.perishable.safetyZMin, state.z - rules.perishable.zStepDown);
        alerts.push({
          type: 'PERISHABLE_BUFFER_CUT', severity: 'info',
          message: `7-day waste rate ${(wasteRate * 100).toFixed(0)}% > ${rules.perishable.wasteRateCutThreshold * 100}%: safety buffer reduced z ${old} -> ${state.z}.`,
          metrics: { ...metrics, safetyZ: state.z },
        });
      } else if (state.soldOutHour != null && wasteRate < rules.perishable.lowWasteThreshold && state.z < rules.perishable.safetyZMax) {
        const old = state.z;
        state.z = Math.min(rules.perishable.safetyZMax, state.z + rules.perishable.zStepUp);
        alerts.push({
          type: 'PERISHABLE_BUFFER_RAISE', severity: 'info',
          message: `Sold out today with low waste (${(wasteRate * 100).toFixed(0)}%): safety buffer raised z ${old} -> ${state.z}.`,
          metrics: { ...metrics, safetyZ: state.z },
        });
      }
    }

    // slow-moving perishable: wasting more than selling
    let cover = Math.min(3, Math.max(1, p.shelfLifeDays - 1));
    const slow = day >= rules.slowMoving.fromDay && exp7 > sold7 && exp7 > 0;
    if (slow) {
      cover = 1;
      status = 'SLOW';
      if (state.lastSlowAlertDay == null || day - state.lastSlowAlertDay >= rules.slowMoving.realertEveryDays) {
        state.lastSlowAlertDay = day;
        alerts.push({
          type: 'SLOW_MOVER', severity: 'warning',
          message: `Perishable slow mover: ${exp7} unit(s) expired vs ${sold7} sold in the last 7 days. Cover cut to 1 day and safety buffer to minimum; flagged for range review.`,
          metrics: { ...metrics },
        });
      }
      state.z = rules.perishable.safetyZMin;
    }

    const base = f * cover;
    const target = base + state.z * Math.sqrt(base);
    metrics.coverDays = cover;
    metrics.target = round2(target);
    const need = target - usable;
    let qty = roundPerishable(need, p.casePack, usable, f);
    let capped = false;
    const room = Math.max(0, Math.floor((p.storageCapacity - usable) / p.casePack) * p.casePack);
    if (qty > room) { qty = room; capped = true; }
    metrics.storageCapacity = p.storageCapacity;

    if (closing === 0) {
      status = 'SOLD_OUT';
      alerts.push({ type: 'SOLD_OUT', severity: 'critical', message: `Sold out at close (sold out from ${fmtHour(state.soldOutHour)}).`, metrics: { ...metrics } });
    } else if (usable < f) {
      if (status !== 'SLOW') status = 'LOW';
      alerts.push({ type: 'LOW_STOCK', severity: 'warning', message: `Usable stock for tomorrow (${usable}) is below one day of forecast demand (${f.toFixed(1)}).`, metrics: { ...metrics } });
    }
    if (qty > 0) {
      const tier = closing === 0 ? 1 : usable < f ? 2 : 3;
      proposal = { qty, tier, reason: tier === 1 ? 'SOLD_OUT' : tier === 2 ? 'LOW_STOCK' : 'PERISHABLE_TOPUP', priority: f * margin, capped };
    }
  } else if (p.minMax) {
    // intermittent, weather-driven demand: fixed min/max, no forecast-based ordering, no slow-mover rule
    metrics.min = p.minMax.min; metrics.max = p.minMax.max;
    metrics.daysCover = round2(closing / Math.max(f, 0.05));
    if (closing === 0) {
      status = 'SOLD_OUT';
      alerts.push({ type: 'SOLD_OUT', severity: 'critical', message: `Sold out at close (sold out from ${fmtHour(state.soldOutHour)}).`, metrics: { ...metrics } });
    } else if (closing <= p.minMax.min) {
      status = 'LOW';
      alerts.push({ type: 'LOW_STOCK', severity: 'warning', message: `Stock ${closing} at or below min ${p.minMax.min} (min/max rule for weather-driven demand).`, metrics: { ...metrics } });
    }
    if (closing <= p.minMax.min) {
      const qty = Math.floor((p.minMax.max - closing) / p.casePack) * p.casePack; // round DOWN so stock never exceeds max/capacity
      if (qty > 0) proposal = { qty, tier: closing === 0 ? 1 : 2, reason: closing === 0 ? 'SOLD_OUT' : 'LOW_STOCK', priority: f * margin, capped: false };
    }
  } else {
    const rop = f * rules.nonPerishable.reorderPointDays;
    const upTo = f * rules.nonPerishable.orderUpToDays;
    const daysCover = closing / Math.max(f, 0.05);
    metrics.reorderPoint = round2(rop);
    metrics.orderUpTo = round2(upTo);
    metrics.daysCover = round2(daysCover);
    if (closing === 0) {
      status = 'SOLD_OUT';
      alerts.push({ type: 'SOLD_OUT', severity: 'critical', message: `Sold out at close (sold out from ${fmtHour(state.soldOutHour)}).`, metrics: { ...metrics } });
    } else if (closing <= rop) {
      status = 'LOW';
      alerts.push({ type: 'LOW_STOCK', severity: 'warning', message: `Stock ${closing} at or below reorder point ${rop.toFixed(1)} (4 days of forecast demand).`, metrics: { ...metrics } });
    }
    metrics.storageCapacity = p.storageCapacity;
    if (closing <= rop) {
      let qty = Math.ceil(Math.max(upTo - closing, 1) / p.casePack) * p.casePack;
      if (qty < p.casePack) qty = p.casePack;
      let capped = false;
      const room = Math.max(0, Math.floor((p.storageCapacity - closing) / p.casePack) * p.casePack);
      if (qty > room) { qty = room; capped = true; }
      if (qty > 0) proposal = { qty, tier: closing === 0 ? 1 : 2, reason: closing === 0 ? 'SOLD_OUT' : 'LOW_STOCK', priority: f * margin, capped };
    }
    const value = closing * p.unitCostCents / 100;
    const slow = day >= rules.slowMoving.fromDay && daysCover > rules.slowMoving.nonPerishableCoverDays && value >= rules.slowMoving.minStockValue;
    if (slow) {
      status = 'SLOW';
      if (state.lastSlowAlertDay == null || day - state.lastSlowAlertDay >= rules.slowMoving.realertEveryDays) {
        state.lastSlowAlertDay = day;
        alerts.push({
          type: 'SLOW_MOVER', severity: 'warning',
          message: `Slow mover: ${closing} units = ${Math.round(daysCover)} days of cover at ${f.toFixed(2)}/day (A$${value.toFixed(2)} at cost tied up). Replenishment held; flagged for range review.`,
          metrics: { ...metrics, stockValue: round2(value) },
        });
      }
    }
  }
  return { status, alerts, proposal, metrics, forecast: f, closing };
}

export function fmtHour(h) {
  if (h == null) return 'opening';
  return `${String(h).padStart(2, '0')}:00`;
}
function round2(x) { return Math.round(x * 100) / 100; }
