// Product range for the simulated small autonomous IGA-style supermarket (Swanston St / Town Hall, Melbourne CBD).
// Drafted with AI assistance, then reviewed: prices are CBD-convenience level (above large-format supermarket
// shelf prices), costs give category-typical gross margins, and shelf lives reflect chilled/fresh reality.
//
// Fields: id, name (incl. pack size), category, unitCost (A$ ex supplier), unitPrice (A$ shelf), perishable,
// shelfLifeDays (perishable only), casePack (supplier order multiple), popularity (relative pick weight
// within its category; drives non-uniform product demand).
//
// initialQty and planningDailyUnits are NOT set here – they are produced by `npm run calibrate`
// (scripts/calibrate.js) and frozen in catalogue.seed.json, which is what a run actually uses.

const P = (id, name, category, unitCost, unitPrice, shelfLifeDays, casePack, popularity, extra = {}) => ({
  id, name, category, unitCost, unitPrice,
  perishable: shelfLifeDays != null,
  shelfLifeDays: shelfLifeDays ?? null,
  casePack, popularity,
  maxPerTransaction: extra.maxPerTransaction ?? null,
  minMax: extra.minMax ?? null,
});

export const CATEGORIES = [
  'Ready-to-Eat', 'Bakery', 'Fresh Produce', 'Dairy & Chilled', 'Drinks',
  'Snacks & Confectionery', 'Grocery & Pantry', 'Household', 'Personal & Convenience',
];

export const catalogueBase = [
  // ---- Ready-to-Eat (short-life, high margin, lunch-driven)
  P('RTE01', 'Chicken & Avocado Sandwich (1 ea)', 'Ready-to-Eat', 4.41, 8.50, 2, 6, 10),
  P('RTE02', 'Ham, Cheese & Tomato Toastie (1 ea)', 'Ready-to-Eat', 3.78, 7.50, 3, 6, 7),
  P('RTE03', 'Salmon Avocado Sushi Roll (6 pc)', 'Ready-to-Eat', 5.04, 9.90, 1, 6, 9),
  P('RTE04', 'Chicken Caesar Salad Bowl (350 g)', 'Ready-to-Eat', 5.35, 10.90, 2, 6, 6),
  P('RTE05', 'Beef Lasagne Ready Meal (400 g)', 'Ready-to-Eat', 5.15, 9.50, 5, 6, 5),
  P('RTE06', 'Butter Chicken & Rice (400 g)', 'Ready-to-Eat', 4.94, 9.50, 5, 6, 6),
  P('RTE07', 'Fresh Fruit Cup (300 g)', 'Ready-to-Eat', 2.52, 5.50, 3, 6, 4),
  P('RTE08', 'Vegetarian Rice Paper Rolls (3 pc)', 'Ready-to-Eat', 3.26, 7.50, 2, 6, 4),

  // ---- Bakery
  P('BAK01', 'White Sandwich Bread (700 g)', 'Bakery', 2.31, 4.20, 5, 8, 8),
  P('BAK02', 'Wholemeal Sourdough Loaf (650 g)', 'Bakery', 3.74, 6.50, 4, 6, 5),
  P('BAK03', 'Butter Croissants (2 pk)', 'Bakery', 2.42, 5.00, 2, 6, 6),
  P('BAK04', 'Blueberry Muffins (2 pk)', 'Bakery', 2.75, 5.50, 4, 6, 4),
  P('BAK05', 'Banana Bread Slice (1 ea)', 'Bakery', 1.76, 4.00, 4, 8, 4),
  P('BAK06', 'Plain Bagels (4 pk)', 'Bakery', 2.53, 4.80, 5, 6, 3),

  // ---- Fresh Produce
  P('FRU01', 'Bananas (1 kg bag)', 'Fresh Produce', 2.76, 4.50, 5, 10, 9),
  P('FRU02', 'Pink Lady Apples (1 kg bag)', 'Fresh Produce', 3.84, 6.00, 14, 8, 5),
  P('FRU03', 'Baby Spinach (120 g)', 'Fresh Produce', 2.04, 3.50, 5, 8, 4),
  P('FRU04', 'Cherry Tomatoes (250 g punnet)', 'Fresh Produce', 2.28, 4.00, 6, 8, 4),
  P('FRU05', 'Hass Avocado (1 ea)', 'Fresh Produce', 1.56, 2.80, 5, 12, 5),
  P('FRU06', 'Brown Onions (1 kg bag)', 'Fresh Produce', 1.68, 3.20, 21, 8, 2),

  // ---- Dairy & Chilled
  P('DAI01', 'Full Cream Milk (2 L)', 'Dairy & Chilled', 2.81, 3.90, 10, 9, 10),
  P('DAI02', 'Light Milk (1 L)', 'Dairy & Chilled', 1.56, 2.50, 10, 12, 5),
  P('DAI04', 'Greek Yoghurt (1 kg tub)', 'Dairy & Chilled', 4.68, 6.80, 14, 6, 4),
  P('DAI05', 'Vanilla Yoghurt Pot (170 g)', 'Dairy & Chilled', 1.32, 2.40, 14, 12, 6),
  P('DAI06', 'Tasty Cheese Block (500 g)', 'Dairy & Chilled', 5.76, 8.50, 30, 6, 4),
  P('DAI07', 'Salted Butter (250 g)', 'Dairy & Chilled', 3.12, 4.80, 30, 10, 3),
  P('DAI08', 'Free Range Eggs (12 pk)', 'Dairy & Chilled', 5.40, 7.50, 21, 6, 5),
  P('DAI09', 'Sliced Leg Ham (200 g)', 'Dairy & Chilled', 3.48, 5.50, 7, 8, 3),
  P('DAI10', 'Classic Hummus Dip (200 g)', 'Dairy & Chilled', 2.52, 4.20, 10, 8, 3),
  P('DAI11', 'Fresh Orange Juice (1 L)', 'Dairy & Chilled', 3.12, 5.20, 7, 6, 4),

  // ---- Drinks
  P('DRK01', 'Spring Water (600 ml)', 'Drinks', 0.61, 2.50, null, 24, 12),
  P('DRK02', 'Sparkling Mineral Water (1.25 L)', 'Drinks', 1.22, 2.80, null, 12, 4),
  P('DRK03', 'Cola Soft Drink (600 ml)', 'Drinks', 1.89, 4.50, null, 24, 9),
  P('DRK04', 'Zero Sugar Cola (600 ml)', 'Drinks', 1.89, 4.50, null, 24, 6),
  P('DRK05', 'Energy Drink (500 ml)', 'Drinks', 2.56, 4.80, null, 24, 6),
  P('DRK06', 'Chilled Iced Coffee (500 ml)', 'Drinks', 2.84, 4.80, 21, 12, 7),
  P('DRK07', 'Ginger Kombucha (330 ml)', 'Drinks', 2.70, 4.90, null, 12, 3),
  P('DRK08', 'Sports Drink (600 ml)', 'Drinks', 2.03, 4.30, null, 24, 3),
  P('DRK09', 'Lemon Iced Tea (500 ml)', 'Drinks', 1.62, 3.90, null, 24, 3),

  // ---- Snacks & Confectionery
  P('SNK01', 'Salted Potato Chips (170 g)', 'Snacks & Confectionery', 2.47, 4.50, null, 18, 7),
  P('SNK02', 'Milk Chocolate Bar (50 g)', 'Snacks & Confectionery', 1.30, 2.80, null, 36, 9),
  P('SNK03', 'Protein Bar (60 g)', 'Snacks & Confectionery', 2.21, 3.90, null, 24, 6),
  P('SNK04', 'Roasted Mixed Nuts (150 g)', 'Snacks & Confectionery', 3.64, 5.50, null, 12, 3),
  P('SNK05', 'Choc Chip Cookies (200 g)', 'Snacks & Confectionery', 2.34, 4.00, null, 12, 4),
  P('SNK06', 'Gummy Lollies (180 g)', 'Snacks & Confectionery', 1.82, 3.50, null, 12, 4),
  P('SNK07', 'Muesli Bars (6 pk)', 'Snacks & Confectionery', 2.86, 4.50, null, 12, 3),
  P('SNK08', 'Rice Crackers (100 g)', 'Snacks & Confectionery', 1.69, 3.00, null, 12, 3),

  // ---- Grocery & Pantry
  P('GRO01', 'Instant Noodles (5 pk)', 'Grocery & Pantry', 2.73, 4.20, null, 12, 7),
  P('GRO02', 'Spaghetti (500 g)', 'Grocery & Pantry', 1.43, 2.50, null, 20, 5),
  P('GRO03', 'Tomato Pasta Sauce (500 g)', 'Grocery & Pantry', 2.47, 4.00, null, 12, 5),
  P('GRO04', 'Basmati Rice (1 kg)', 'Grocery & Pantry', 2.99, 4.50, null, 10, 4),
  P('GRO05', 'Tuna Chunks in Oil (95 g can)', 'Grocery & Pantry', 1.56, 2.60, null, 24, 5),
  P('GRO06', 'Baked Beans (420 g can)', 'Grocery & Pantry', 1.43, 2.40, null, 24, 3),
  P('GRO07', 'Rolled Oats (750 g)', 'Grocery & Pantry', 2.34, 3.80, null, 12, 3),
  P('GRO08', 'Smooth Peanut Butter (375 g)', 'Grocery & Pantry', 3.38, 5.00, null, 12, 2),
  P('GRO09', 'Instant Coffee (100 g)', 'Grocery & Pantry', 6.76, 9.50, null, 6, 3),
  P('GRO10', 'Black Tea Bags (100 pk)', 'Grocery & Pantry', 3.64, 5.50, null, 12, 2),
  P('GRO11', 'Breakfast Cereal (500 g)', 'Grocery & Pantry', 4.03, 6.00, null, 10, 3),
  P('GRO12', 'Extra Virgin Olive Oil (750 ml)', 'Grocery & Pantry', 8.28, 11.50, null, 6, 1.5),
  P('GRO14', 'Barista Oat Milk UHT (1 L)', 'Grocery & Pantry', 2.64, 4.20, null, 12, 4), // long-life (UHT), ambient shelf
  P('GRO13', 'Microwave Rice Pouch (250 g)', 'Grocery & Pantry', 1.82, 3.20, null, 12, 4),

  // ---- Household
  P('HOU01', 'Toilet Paper (4 pk)', 'Household', 3.25, 5.50, null, 10, 5),
  P('HOU02', 'Paper Towel (2 pk)', 'Household', 3.00, 4.80, null, 10, 2),
  P('HOU03', 'Dishwashing Liquid (500 ml)', 'Household', 2.00, 3.80, null, 12, 3),
  P('HOU04', 'Laundry Liquid (1 L)', 'Household', 6.50, 10.50, null, 6, 2),
  P('HOU05', 'Garbage Bags (30 pk)', 'Household', 2.88, 4.90, null, 12, 2),
  P('HOU06', 'AA Batteries (4 pk)', 'Household', 5.25, 9.50, null, 10, 1.5),
  // Weather-driven, intermittent demand: managed by a fixed min/max rule instead of the rolling-average forecast.
  P('HOU07', 'Compact Umbrella (1 ea)', 'Household', 7.50, 15.00, null, 10, 0.2, { minMax: { min: 10, max: 30 } }),
  P('HOU08', 'USB-C Charging Cable (1 m)', 'Household', 5.62, 14.00, null, 10, 1.2),

  // ---- Personal & Convenience
  P('PER01', 'Toothpaste (110 g)', 'Personal & Convenience', 2.62, 4.50, null, 12, 3),
  P('PER02', 'Deodorant Spray (150 ml)', 'Personal & Convenience', 4.00, 6.50, null, 6, 2),
  // TGA: from 1 Feb 2025 non-pharmacy retailers may only sell paracetamol packs of up to 16 tablets.
  // The store also limits it to one pack per transaction (TGA-encouraged single-pack sale).
  P('PER03', 'Paracetamol Tablets (16 pk)', 'Personal & Convenience', 1.50, 3.20, null, 12, 3, { maxPerTransaction: 1 }),
  P('PER04', 'Hand Sanitiser (250 ml)', 'Personal & Convenience', 3.00, 5.50, null, 12, 1),
  P('PER05', 'Shampoo (400 ml)', 'Personal & Convenience', 4.50, 7.50, null, 6, 1.5),
  P('PER06', 'Pocket Tissues (6 pk)', 'Personal & Convenience', 1.62, 3.20, null, 12, 3),
  P('PER07', 'Sunscreen SPF50 (200 ml)', 'Personal & Convenience', 9.38, 14.50, null, 6, 1),
  P('PER08', 'Disposable Face Masks (10 pk)', 'Personal & Convenience', 2.75, 6.00, null, 10, 0.8),
];
