// Simulated Store World: generates the day's customers and their intended baskets.
// It knows nothing about stock – availability is resolved by the store (simulate.js).
import { WEEKDAYS } from '../config/model.js';

export function dayContext(day, model, rng) {
  const weekday = WEEKDAYS[(day - 1) % 7];
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  const rain = rng.next() < model.weather.rainProbability;
  const ramp = day >= model.rampUp.fullByDay
    ? 1
    : model.rampUp.startFactor + (1 - model.rampUp.startFactor) * ((day - 1) / (model.rampUp.fullByDay - 1));
  const sigma = model.dailyNoiseSigma;
  const noise = Math.exp(sigma * rng.normal() - (sigma * sigma) / 2);
  const expected = model.weekdayBaseCustomers * model.dayOfWeekFactor[weekday] * ramp
    * (rain ? model.weather.rainFootfallFactor : 1) * noise;
  return { day, weekday, isWeekend, rain, ramp, noise, expectedCustomers: expected };
}

export function generateCustomers(ctx, model, rng) {
  const dayType = ctx.isWeekend ? 'weekend' : 'weekday';
  const customers = [];
  for (const [mission, share] of Object.entries(model.missionShare[dayType])) {
    const profile = model.missions[mission].hourly[dayType];
    const sum = profile.reduce((a, b) => a + b, 0);
    profile.forEach((w, h) => {
      if (w === 0) return;
      const n = rng.poisson(ctx.expectedCustomers * share * (w / sum));
      for (let i = 0; i < n; i++) {
        customers.push({ mission, hour: 7 + h, minute: Math.floor(rng.next() * 60), tie: rng.next() });
      }
    });
  }
  customers.sort((a, b) => a.hour - b.hour || a.minute - b.minute || a.tie - b.tie);
  return customers;
}

// Build the list of products the customer intends to buy (before checking stock)
export function intendedBasket(customer, ctx, model, productsByCategory, rng) {
  const m = model.missions[customer.mission];
  const nItems = Number(rng.pick(Object.entries(m.basketItems).map(([k, w]) => [k, w])));
  const catPairs = Object.entries(m.categoryWeights);
  const wanted = new Map();
  for (let i = 0; i < nItems; i++) {
    const category = rng.pick(catPairs);
    const pool = productsByCategory[category];
    const product = rng.pick(pool.map((p) => [p, productWeight(p, customer.mission, ctx, model)]));
    let qty = 1;
    const bulk = model.multiUnit.stockupBulk;
    const pTwo = customer.mission === 'STOCKUP' && bulk.categories.includes(category)
      ? bulk.prob
      : (model.multiUnit.byCategory[category] ?? model.multiUnit.default);
    if (rng.next() < pTwo) qty = 2;
    let total = (wanted.get(product.id) ?? 0) + qty;
    if (product.maxPerTransaction) total = Math.min(total, product.maxPerTransaction); // store-enforced purchase limit
    wanted.set(product.id, total);
  }
  return wanted; // Map productId -> qty
}

export function productWeight(p, mission, ctx, model) {
  let w = p.popularity * (model.localAppeal?.[p.id] ?? 1);
  if (model.missions[mission].affinity.includes(p.id)) w *= model.affinityMultiplier;
  if (ctx.rain && p.id === 'HOU07') w *= model.weather.umbrellaDemandMultiplier;
  return w;
}
