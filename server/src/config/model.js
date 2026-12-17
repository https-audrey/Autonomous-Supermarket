// Model configuration: client conditions, customer/shopping model and Store Brain rules.
// Everything here is copied into the run's frozen config_json when a run starts, so a completed run
// always carries the exact assumptions that produced it. Change anything here => start a NEW run.

export const MODEL_VERSION = 'asm-model-1.1';

export const CLIENT_CONDITIONS = {
  location: 'Swanston Street / Melbourne Town Hall vicinity, Melbourne CBD',
  storeFormat: 'Small autonomous IGA-style supermarket (fictional educational scenario)',
  staffing: 'No on-site staff; company manager monitors remotely',
  simulationDays: 60,
  openingInventoryBudget: 40000,
  openingOperatingCash: 15000,
  replenishmentLeadTimeDays: 1,
  tradingHours: { open: 7, close: 23 }, // 07:00 – 23:00, 16 trading hours
};

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Hours index 0..15 => 07:00..22:00 (start of each trading hour)
export const CUSTOMER_MODEL = {
  description:
    'Customers arrive as a non-homogeneous Poisson process: expected daily footfall = weekday base x day-of-week ' +
    'factor x opening ramp-up x weather factor x daily noise, split across six shopping missions whose shares and ' +
    'hourly profiles differ between weekdays and weekends. Each mission sets basket size, category preferences, ' +
    'product affinities and willingness to substitute.',
  weekdayBaseCustomers: 520,
  dayOfWeekFactor: { Mon: 0.92, Tue: 0.97, Wed: 1.0, Thu: 1.04, Fri: 1.1, Sat: 0.84, Sun: 0.70 },
  rampUp: { startFactor: 0.78, fullByDay: 21, note: 'New-store awareness: footfall builds linearly to steady state by Day 21' },
  dailyNoiseSigma: 0.07, // lognormal day-to-day variation
  weather: { rainProbability: 0.28, rainFootfallFactor: 0.93, umbrellaDemandMultiplier: 15 },
  missionShare: {
    weekday: { LUNCH: 0.30, GRAB: 0.27, BREAKFAST: 0.12, TOPUP: 0.20, ESSENTIALS: 0.07, STOCKUP: 0.04 },
    weekend: { LUNCH: 0.20, GRAB: 0.34, BREAKFAST: 0.07, TOPUP: 0.19, ESSENTIALS: 0.08, STOCKUP: 0.12 },
  },
  missions: {
    LUNCH: {
      label: 'Lunch / meal on the go',
      who: 'CBD office workers, students and visitors buying a meal to eat now',
      hourly: {
        weekday: [0, 0, 0, 1, 3, 12, 26, 24, 10, 4, 3, 4, 5, 4, 2, 1],
        weekend: [0, 0, 0, 1, 3, 8, 16, 18, 14, 8, 5, 6, 8, 7, 4, 2],
      },
      basketItems: { 1: 0.40, 2: 0.42, 3: 0.15, 4: 0.03 },
      categoryWeights: { 'Ready-to-Eat': 0.55, Drinks: 0.25, 'Snacks & Confectionery': 0.12, Bakery: 0.05, 'Fresh Produce': 0.03 },
      affinity: ['DRK01', 'DRK03', 'DRK04', 'DRK09', 'FRU01'],
      substituteProb: 0.6,
    },
    GRAB: {
      label: 'Snack & drink grab',
      who: 'Passers-by and commuters buying an impulse drink or snack',
      hourly: {
        weekday: [3, 6, 6, 6, 7, 9, 9, 9, 8, 8, 8, 7, 6, 4, 3, 2],
        weekend: [1, 2, 4, 6, 8, 9, 10, 10, 10, 9, 8, 8, 7, 6, 5, 4],
      },
      basketItems: { 1: 0.62, 2: 0.32, 3: 0.06 },
      categoryWeights: { Drinks: 0.5, 'Snacks & Confectionery': 0.4, 'Dairy & Chilled': 0.03, 'Fresh Produce': 0.04, Bakery: 0.03 },
      affinity: ['DRK06', 'FRU01', 'BAK05'],
      substituteProb: 0.7,
    },
    BREAKFAST: {
      label: 'Breakfast / commuter',
      who: 'Morning commuters and CBD residents picking up breakfast or coffee milk',
      hourly: {
        weekday: [22, 30, 22, 10, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        weekend: [6, 14, 24, 26, 18, 8, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      basketItems: { 1: 0.45, 2: 0.38, 3: 0.17 },
      categoryWeights: { Bakery: 0.32, 'Dairy & Chilled': 0.23, Drinks: 0.2, 'Fresh Produce': 0.1, 'Ready-to-Eat': 0.1, 'Grocery & Pantry': 0.05 },
      affinity: ['DAI01', 'DAI02', 'GRO14', 'DAI05', 'DAI11', 'DRK06', 'BAK03', 'BAK04', 'BAK05', 'FRU01', 'RTE07'],
      substituteProb: 0.5,
    },
    TOPUP: {
      label: 'Evening top-up shop',
      who: 'CBD apartment residents and workers buying dinner ingredients and staples',
      hourly: {
        weekday: [1, 1, 1, 1, 2, 3, 3, 3, 4, 6, 12, 16, 15, 12, 8, 5],
        weekend: [1, 1, 2, 3, 5, 7, 8, 8, 8, 9, 11, 11, 9, 7, 5, 3],
      },
      basketItems: { 2: 0.12, 3: 0.22, 4: 0.24, 5: 0.18, 6: 0.12, 7: 0.08, 8: 0.04 },
      categoryWeights: {
        'Dairy & Chilled': 0.25, 'Fresh Produce': 0.18, Bakery: 0.12, 'Grocery & Pantry': 0.25,
        'Ready-to-Eat': 0.08, Drinks: 0.06, 'Snacks & Confectionery': 0.06,
      },
      affinity: ['RTE05', 'RTE06', 'DAI01', 'BAK01', 'GRO02', 'GRO03', 'GRO13'],
      substituteProb: 0.45,
    },
    ESSENTIALS: {
      label: 'Household / personal essentials',
      who: 'Residents, hotel guests and visitors needing a specific non-food item',
      hourly: {
        weekday: [2, 4, 5, 5, 6, 7, 7, 7, 7, 8, 9, 10, 9, 7, 4, 3],
        weekend: [1, 2, 4, 6, 8, 9, 9, 9, 9, 8, 8, 8, 7, 6, 4, 2],
      },
      basketItems: { 1: 0.55, 2: 0.32, 3: 0.13 },
      categoryWeights: { Household: 0.45, 'Personal & Convenience': 0.45, Drinks: 0.05, 'Snacks & Confectionery': 0.05 },
      affinity: [],
      substituteProb: 0.35,
    },
    STOCKUP: {
      label: 'Weekend stock-up',
      who: 'CBD residents doing a larger planned shop, mostly at weekends',
      hourly: {
        weekday: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 9, 7, 4, 2],
        weekend: [0, 1, 3, 6, 9, 11, 12, 12, 11, 10, 9, 7, 5, 3, 2, 1],
      },
      basketItems: { 5: 0.1, 6: 0.15, 7: 0.18, 8: 0.18, 9: 0.14, 10: 0.11, 11: 0.08, 12: 0.06 },
      categoryWeights: {
        'Grocery & Pantry': 0.3, 'Dairy & Chilled': 0.2, 'Fresh Produce': 0.15, Household: 0.12,
        'Personal & Convenience': 0.06, Bakery: 0.07, Drinks: 0.05, 'Snacks & Confectionery': 0.05,
      },
      affinity: ['DAI01', 'DAI08', 'BAK01', 'HOU01', 'GRO04', 'GRO11', 'FRU02'],
      substituteProb: 0.4,
    },
  },
  affinityMultiplier: 3,
  // Local appeal: how CBD shoppers near Town Hall differ from generic small-supermarket popularity.
  // The pre-opening planning estimate (scripts/calibrate.js) deliberately does NOT know these factors – it
  // represents the uncertainty of opening a store with no history. The Store Brain must learn them from sales.
  localAppeal: {
    RTE03: 1.4, RTE08: 1.4, DRK05: 1.5, DRK06: 1.3, SNK03: 1.4, GRO01: 1.5,
    GRO12: 0.35, PER07: 0.3, HOU04: 0.4, GRO09: 0.5, BAK06: 0.4, DAI06: 0.5, FRU06: 0.5,
    HOU08: 0.5, GRO10: 0.5, DRK07: 0.5, PER05: 0.5, GRO04: 0.6,
  },
  multiUnit: {
    // chance a basket line is for 2 units instead of 1
    default: 0.06,
    byCategory: { Drinks: 0.12, 'Snacks & Confectionery': 0.12 },
    stockupBulk: { categories: ['Grocery & Pantry', 'Household'], prob: 0.25 },
  },
};

export const BRAIN_RULES = {
  description:
    'Rule-based Store Brain. Reviews closing state each night, raises alerts and places one replenishment order ' +
    '(cash permitting) that arrives before opening the next day.',
  forecast: {
    windowDays: 7,
    priorWeightDays: 3, // planning estimate counts as 3 days of evidence, fading as sales history builds
    stockoutCensoring: 'If a product sold out during the day, observed sales are scaled by tradingHours / hoursAvailable (max x4)',
    minAvailabilityFraction: 0.25,
  },
  nonPerishable: {
    reorderPointDays: 4, // 1-day lead time + 3 days safety cover
    orderUpToDays: 10,
    rounding: 'Round up to whole supplier cases',
  },
  perishable: {
    coverDays: 'min(3, max(1, shelfLife - 1)) days of forecast demand',
    initialSafetyZ: 1.0,
    safetyZMin: 0.0,
    safetyZMax: 1.65,
    wasteRateCutThreshold: 0.15, // 7-day expired units / (sold+expired) above this => reduce safety buffer
    zStepDown: 0.25,
    zStepUp: 0.25, // after a stockout with low waste
    lowWasteThreshold: 0.05,
    rounding: 'Round to nearest case (round up if remainder >= half a case); at least one case if nothing usable is left and forecast >= 0.3/day',
    usableStock: 'Only units that will still be in date tomorrow count toward cover',
  },
  lowStock: {
    nonPerishable: 'closing stock <= reorder point (4 days of forecast demand)',
    perishable: 'usable stock for tomorrow < 1 day of forecast demand',
  },
  slowMoving: {
    fromDay: 7,
    nonPerishableCoverDays: 21, // > 2x the 10-day order-up-to level => slow mover
    minStockValue: 40,
    perishableWasteExceedsSales: true, // 7-day expired units > 7-day sold units
    response: 'Hold replenishment (order nothing until cover falls below the reorder point) and flag capital tied up for range review',
    realertEveryDays: 7,
  },
  expiry: {
    removal: 'Lots whose expiry day has arrived are removed before opening and written off at cost',
    warningHorizonDays: 1, // warn at close about units that will expire before next opening
    sellingOrder: 'FIFO by expiry (oldest lot sold first)',
  },
  cash: {
    reserveFloor: 0,
    priority: 'Sold out > low stock > top-up; within tier by forecast daily gross profit (highest first)',
    rule: 'An order line is only placed if its cost <= remaining operating cash; otherwise reduced to the affordable whole cases or skipped and logged as CASH_CONSTRAINED',
  },
  storage: {
    rule: 'Each product has a storage capacity (shelf + backroom) of max(2 supplier cases, 10 days of planned demand rounded up to cases) for non-perishables, and max(2 cases, 4 days) for perishables. Opening stock and every order are capped so that stock never exceeds capacity.',
    nonPerishableDays: 10,
    perishableDays: 4,
    minCases: 2,
  },
  minMax: {
    rule: 'Products with intermittent, weather-driven demand (Compact Umbrella) use a fixed min/max rule: when stock <= min, order up to max in whole cases, rounded down so stock never exceeds max. They are excluded from the rolling-average forecast ordering and from the slow-mover rule, because long dry spells are expected.',
  },
  purchaseLimits: 'Paracetamol is limited to one 16-tablet pack per transaction (TGA general-sale pack limit and single-pack guidance).',
  noOrderAfterDay: 60,
};
