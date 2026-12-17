# Swanston St Autonomous Supermarket — 60-Day Simulation, Store Brain & Commercial Assurance

CSE3CWA / CSE5006 Assignment 4 · Semester 2, 2026

A full-stack web application that builds a small autonomous IGA-style supermarket near Swanston Street / Melbourne Town Hall (a fictional educational scenario), runs it for 60 simulated days, and gives the remote manager:

- a **Model Declaration**,
- a **60-Day Commercial Report** (Parts 1–4),
- a **Daily Report** for every day, and
- a **Commercial Assurance** view that reconciles every reported figure against the stored history.

**Submitted Run ID: `RUN-001-S20261212`** (seed 20261212, model `asm-model-1.1`)

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite 6, React Router, Recharts; Barlow / Barlow Condensed fonts bundled locally (works offline); light and dark mode (toggle in the sidebar, remembered per browser, defaults to the OS setting) |
| Backend | Node.js + Express 4 |
| Storage | SQLite via `better-sqlite3` (single file `server/data/supermarket.db`) |
| Seed data | `server/src/config/catalogue.seed.json` (import only; never the application database) |

---

## 1. Install and run (localhost)

**Requirements:** Node.js **20 LTS or 22 LTS** (tested on 22.x) and npm 10. No environment variables are required.
`better-sqlite3` downloads a prebuilt binary for Windows, macOS and Linux (x64/arm64). If no prebuilt binary matches your platform, it needs a C++ build toolchain.

```bash
# from the project root (the folder containing this README)
npm install          # installs root, server and client (npm workspaces)
npm start            # builds the React client, then serves app + API on http://localhost:3001
```

Open **http://localhost:3001**. The app opens on the Submitted Run.

Development mode (hot reload):

```bash
npm run dev          # API on :3001 + Vite dev server on http://localhost:5173 (proxies /api to :3001)
```

Optional environment variables: `PORT` (default `3001`) and `DB_PATH` (default `server/data/supermarket.db`).

## 2. Database, Submitted Run and new runs

- **Database:** `server/data/supermarket.db`. It contains the complete Submitted Run `RUN-001-S20261212` and one additional development run, `RUN-002-S7`, which is stored separately and labelled as not submitted.
- **How the Submitted Run is loaded:** the `submission_log` table records which run is submitted (latest entry wins). The server reads it at start-up, and the UI opens it by default with a green **Submitted Run** badge.
- **Create a new run (marker testing):**
  - in the app: **Manage runs** (top right) → *Run 60-day simulation* (optional seed). It takes about 1 second.
  - or from the CLI: `npm run new-run -- [seed] [label]`
  - New runs never change existing runs. Because the model is stochastic, results differ by seed. Re-using seed `20261212` reproduces the Submitted Run's history exactly (same model version).
- **Change the Submitted Run (CLI only, appended to the log):** `npm run submit-run -- RUN-ID`
- **Self-check:** `npm run verify` runs every assurance check on the Submitted Run. It also runs an in-memory cash-constraint stress test (A$0 opening cash plus a A$4,500 reserve) that shows orders are reduced or skipped and never exceed spendable cash.
- If the database file is missing, the server creates a new run automatically on start-up, so the app is never empty. That run is not the Submitted Run.

## 3. Where to find things in the app

| Requirement | Location |
|---|---|
| Submitted Run + Run ID | Header run selector (badge) and the **Overview** tab |
| Model / setup screen (budget, cash, product data) | **Model Declaration** tab (expand *Full product table*) |
| 60-Day Commercial Report | **60-Day Report** tab → Part 1 Business Performance, Part 2 Inventory & Autonomous Operations, Part 3 Diagnosis & Recommendations, Part 4 Commercial Assurance |
| Daily Reports (Days 1–60) | **Daily Reports** tab: day selector, previous/next, 60-day strip. Each page is the *stored* Daily Report for that day, with a PASS badge showing it matches the recorded history |
| Store Brain decisions | **Store Brain Log** tab (filter by type/day); Part 2 "Material cases" |
| Commercial Assurance | **Commercial Assurance** tab (same as Part 4) |
| Traceability | Product names → **product trace** (daily stock, events, orders, lot movements); day numbers → Daily Report; transaction numbers → line items + cash-ledger entry |

## 4. Architecture and data flow

```
server/src/config/            MODEL CONFIGURATION (inputs)
  catalogueBase.js              product range, prices, costs, shelf life, case packs, popularity
  catalogue.seed.json           frozen planning demand + opening quantities (made by `npm run calibrate`)
  model.js                      client conditions, customer/shopping model, Store Brain rules
server/src/sim/               SIMULATION
  world.js                      Simulated Store World: footfall, missions, baskets (does not know stock)
  brain.js                      Autonomous Store Brain: forecast, alerts, replenishment proposals
  simulate.js                   daily cycle: receive -> expire -> trade -> Brain close review/order
server/src/runService.js      RUN MANAGEMENT: freeze config, simulate, insert ALL history in one
                              SQLite transaction, seal with a SHA-256 history fingerprint
server/src/db.js              SQLITE SCHEMA: append-only triggers block UPDATE/DELETE on config + history
server/src/reports/           DERIVED REPORTS (never stored, computed from history on request)
  report.js  findings.js  daily.js  assurance.js
server/src/index.js           Express API (read-only over history; only POST /api/runs writes)
client/src/                   React UI (pages/*), Recharts charts
```

**Three separated layers.**

1. **Configuration** is copied into `runs.config_json` and `run_products` when the run starts, and is frozen from then on.
2. **Recorded history** is held in append-only tables: `day_summary`, `customers`, `transactions`, `transaction_lines`, `inventory_movements`, `inventory_daily`, `demand_misses`, `brain_events`, `replenishment_orders`, `replenishment_lines`, `cash_ledger` and `daily_reports`.
   - `daily_reports` **retains the Daily Report of every simulated day (60 rows per run)**, stored when the run is sealed. The Daily Reports page shows the stored report, and Commercial Assurance checks that all 60 exist and still match a fresh rebuild from the recorded history.
3. **Reports** are derived from history on request.

Money is stored in integer cents, so reconciliations are exact.

**Append-only / non-editable.**

- SQLite triggers reject every `UPDATE` and `DELETE` on the configuration and history tables.
- The API has no update or delete routes.
- A run is written in a single transaction, so it is either complete or absent.
- `run_integrity` stores a SHA-256 hash of the run's configuration and every history row. The assurance view recomputes and compares it.

**Assurance** (`reports/assurance.js`) compares independently recorded sources:

- transactions vs line items vs daily summary vs cash ledger;
- inventory movements vs daily snapshots vs transaction lines;
- orders vs receipts;
- cash ledger running balance.

It reports PASS/FAIL, discloses failures, and lists business exceptions (stockouts, expiry, slow movers, cash constraint) separately from integrity failures.

## 5. Model summary

**Product world.** There are 77 products in 9 categories: ready-to-eat, bakery, fresh produce, dairy & chilled, drinks, snacks, pantry, household, personal/convenience. Each product has an ID, name with pack size, category, unit cost and price, a perishable flag, shelf life (1–30 days), supplier case pack and a popularity weight.

Each product also has a **storage capacity** (shelf plus backroom): max(2 cases, 10 days of planned demand) for non-perishables, and max(2 cases, 4 days) for perishables. Stock may never exceed it.

The opening inventory costs **A$22,103** (budget A$40,000; the unused budget does not become cash):

- non-perishables open full to storage capacity;
- perishables open with 1–3 days of *full* planned demand, rounded up to cases (so Day 1 does not open short);
- the umbrella opens at its min/max maximum.

**Special product rules:**
- Paracetamol is a **16-tablet pack**, the legal limit for general sale since 1 Feb 2025 (TGA), limited to one pack per transaction.
- Barista Oat Milk is UHT, so it sits in **Grocery & Pantry**.
- The Compact Umbrella has weather-driven demand, so it uses a **fixed min/max (10/30)** rule instead of the forecast, and is excluded from the slow-mover rule.

**Customers and demand.** Expected footfall = 520 × day-of-week factor (Fri 1.10 … Sun 0.70) × opening ramp-up (0.78 → 1.0 by Day 21) × rain (28% of days, ×0.93) × lognormal noise. It is split into **six shopping missions**: lunch, snack/drink grab, breakfast, evening top-up, essentials and weekend stock-up. Each mission has its own weekday/weekend share and hourly profile.

The mission drives:

- basket size,
- category preferences,
- product affinities,
- willingness to substitute.

Product choice = popularity × *local appeal* × affinity × weather. Local appeal represents CBD tastes that the pre-opening plan does not know, so the Store Brain must learn them.

Customers arrive in time order, so stock is consumed realistically. Unavailable items are substituted or recorded as lost demand.

**Perishables.** Stock is held in lots, each with a received day and an expiry day. Sales are FEFO. Expired lots are removed before opening and written off at cost. Every sale line records the earliest expiry it drew from.

**Store Brain (rule-based).**

- **Forecast:** a 7-day average, corrected for stockouts using the sold-out hour, blended with the planning estimate for the first two weeks.
- **Alerts:** intraday STOCKOUT, SOLD_OUT, LOW_STOCK, EXPIRY_WARNING, EXPIRED_REMOVED, SLOW_MOVER (cover > 21 days), STORAGE_CAPPED, and adaptive perishable safety-buffer changes.
- **Replenishment** runs nightly with a one-day lead time:
  - non-perishables: order up to 10 days of cover when at or below 4 days, trimmed to storage capacity;
  - perishables: target cover of 1–3 days plus a safety buffer, rounded to cases.
- **Cash:** lines are prioritised (sold out > low > top-up, then by gross profit per day) and placed only while spendable cash remains. Otherwise they are reduced or skipped and logged as CASH_CONSTRAINED. No order is placed after Day 60.

## 6. AI collaboration

> **Student to complete/confirm:** edit this section so it accurately describes *your own* use of AI and *your own* review decisions. The assignment requires that you can explain them in the video.

- **Tools:** Claude (Anthropic) for drafting the product catalogue, scaffolding the React/Express/SQLite code, the simulation and Store Brain logic, the report and assurance queries, and documentation.
- **Main tasks assisted:** catalogue drafting, the code architecture, SQL reconciliation queries, the chart layout, and README drafting.
- **Examples of AI output that was reviewed and changed or rejected:**
  1. **Gross margins too high.** The first catalogue gave a blended gross margin of about 53%, which is implausible even for a CBD convenience supermarket. Unit costs were raised per category to reach about 44% blended (34–58% by category).
  2. **Weekend trade implausible.** The first customer model made weekend revenue *higher* than weekday revenue, driven by large stock-up baskets. That does not suit a CBD office-district site, so the weekend stock-up share and the Sat/Sun footfall factors were reduced.
  3. **Opening inventory over budget.** Right after the cost correction, a 21-day opening cover went over the A$40,000 budget, and the calibration script refused to write it. In the final model the opening depth is set by storage capacity instead (10 days of planned demand for non-perishables), costing A$22,103.
  4. **No slow movers.** The planning estimate originally equalled true demand, so the Store Brain never met a slow mover or an under-planned product. A declared "local appeal" factor, hidden from the planner, was added to represent real pre-opening uncertainty.
  5. **Paracetamol pack size illegal.** The AI-drafted catalogue listed "Paracetamol 20 pk". Checking TGA rules showed general-sale packs have been limited to 16 tablets since 1 Feb 2025, so it was corrected to 16 pk with a one-pack-per-transaction limit. Other consistency fixes in the same review: oat milk (UHT) moved from Dairy & Chilled to Grocery & Pantry; opening stock limited by a storage-capacity rule (the earlier 18-day opening put about 960 bottles of water in a small store); perishables opened below one day's demand; and umbrellas were given a min/max rule.
  6. **Bug caught by the assurance checks.** The first min/max version rounded umbrella orders *up* to whole cases, which pushed stock to 35 against a 30-unit capacity. The new "stock never exceeded storage capacity" check failed on it, and the rule was changed to round down.
  7. **Report too slow.** The first report query took about 43 seconds because a join had no index on `transactions(run_id, txn_no)`. Indexes were added (the report now takes about 0.1 seconds).
- **What remains my responsibility:** the modelling assumptions, checking that the Store Brain behaves as declared, and every claim in the commercial findings. The findings are computed from the stored run and were checked against the Daily Reports and the product traces.

## 7. Known limitations

- **Demand parameters are assumptions.** Footfall, mission shares, hourly profiles and local appeal are judgement-based and have not been calibrated with real data.
- **Lost demand cannot be measured in a real store.** It is observable in the simulation but not directly in a real store. The Brain itself uses only sales and sold-out times.
- **Simplified commercial setting:**
  - no markdowns, promotions, price elasticity, seasonality or public holidays;
  - unlimited, on-time supplier supply;
  - no theft or shrinkage, returns or GST.
- **Costs outside the model boundary:** rent and other excluded costs mean that gross profit and cash growth are not profitability.
- **Store Brain weaknesses (discussed in Part 3):**
  - the forecast has no day-of-week factors, which causes weekday short-life stockouts and weekend waste;
  - storage capacity is a simple days-of-demand rule (not a measured planogram) and is sized on the pre-opening plan, so lines selling above plan get their orders trimmed;
  - the min/max levels for umbrellas are fixed judgements, not learned.
- **Single store, single delivery per day, no intraday replenishment.**
- **Recalibrating changes new runs only.** Re-running `npm run calibrate` changes the seed data for *new* runs; existing runs keep their frozen snapshot.
