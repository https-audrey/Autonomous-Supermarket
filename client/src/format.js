export const money = (x, dp = 0) => (x == null ? '–' : `A$${Number(x).toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`);
export const money2 = (x) => money(x, 2);
export const num = (x, dp = 0) => (x == null ? '–' : Number(x).toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
export const pct = (x, dp = 1) => (x == null ? '–' : `${Number(x).toFixed(dp)}%`);
export const hour = (h) => (h == null ? '–' : `${String(h).padStart(2, '0')}:00`);
// Categorical palette (fixed order, validated with the dataviz validator for both themes).
// Arrays are mutated in place on theme change; the app remounts its pages so charts pick up the new values.
const PALETTES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};
export const SERIES = [...PALETTES.light];
export const MISSION_COLORS = {};
const MISSION_SLOT = { LUNCH: 0, GRAB: 1, BREAKFAST: 2, TOPUP: 3, ESSENTIALS: 4, STOCKUP: 6 };
export function applyChartTheme(theme) {
  SERIES.splice(0, SERIES.length, ...PALETTES[theme === 'dark' ? 'dark' : 'light']);
  for (const [m, i] of Object.entries(MISSION_SLOT)) MISSION_COLORS[m] = SERIES[i];
}
applyChartTheme('light');
export const MISSION_LABELS = {
  LUNCH: 'Lunch / meal on the go', GRAB: 'Snack & drink grab', BREAKFAST: 'Breakfast / commuter',
  TOPUP: 'Evening top-up', ESSENTIALS: 'Household / personal essentials', STOCKUP: 'Weekend stock-up',
};
