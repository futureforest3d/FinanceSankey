# FinanceSankey

A one-page planner that shows a whole financial picture as a Sankey diagram: income → taxes → housing → living costs → savings and investments, for a salaried person (or couple) living in Montréal, Québec. It was built to answer home-buying questions: how much FHSA, RRSP (Home Buyers' Plan) and TFSA contribute to a down payment, what buying costs in the first year, and when there is enough equity to refinance.

**It's an estimate, not financial or tax advice.**

## Use it
- Open `index.html` in a browser (double-clicking works, no install needed), or use the GitHub Pages link once it's published.
- Fill in the gray settings box. Every change redraws the Sankey right away.
- **Years** (bottom of the settings box): raise it to add a tab for each year. Each year starts from the previous year's settings. Open a year's tab to change anything for that year and the years after it. Changed fields are marked ● and have a ↺ button to undo the change.
- **Timeline summary** combines every year into one Sankey, with a balance chart and a year-by-year table.
- **Sources (2026)** lists every built-in figure and where it came from.
- **Save CSV** downloads `FinanceSankey_DD-MM-YYYY_HH-MM.csv` (24-hour time; file names can't contain `/`). **Load CSV** fills in every field from a saved file. The CSV also includes computed results, so you can read it in a spreadsheet.
- Your numbers are also kept in this browser between visits. Nothing is sent anywhere.

## What it models (2026 rules)
- Federal and Québec income tax on salary, QPP, EI (Québec rate) and QPIP. RRSP/FHSA deductions produce a refund that arrives the next year (you can turn this off).
- TFSA room (starts at $109,000 cumulative, +$7,500 in 2027, and withdrawals come back the next year), RRSP room (18% of salary, up to the yearly limit), FHSA ($8k a year, $40k lifetime, carry-forward).
- Home purchase: down payment drawn from FHSA → HBP → TFSA → cash, Montréal welcome tax, CMHC premium plus 9% QST paid at closing, first-time buyer credits (federal, Québec, and Québec's new refundable credit for access to homeownership), stress test (GDS/TDS), mortgage with Canadian semi-annual compounding, municipal and school tax, insurance, condo fees, maintenance.
- Equity each year, refinance room (80% of value) and HELOC room (65%), checked against a repair budget.

## Files
| Path | Purpose |
|---|---|
| `index.html`, `css/style.css` | Page and styling |
| `js/data2026.js` | **All built-in 2026 figures, defaults and citations.** For a new year, update this file. |
| `js/engine.js` | Tax, mortgage and multi-year calculations |
| `js/state.js` | Settings, inheritance from year to year, local storage |
| `js/sankey.js`, `js/chart.js` | Sankey and line chart (no libraries) |
| `js/csv.js` | CSV save and load |
| `js/app.js` | Input panel, tabs and views |

## Updating for a new year (V2)
Copy `js/data2026.js` to a new year's file, update the brackets, limits, rates and `sources`, then point `index.html` at the new file.
