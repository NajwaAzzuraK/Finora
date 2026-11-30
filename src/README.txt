FINORA V3.1 — FINANCIAL FORECASTING

Full source update for an existing Finora Vite + React + TypeScript project.
All previous Google Sheets connection and write forms are retained from V3.0.

INSTALL
1. Back up the existing project folder.
2. Extract this ZIP. Copy every .ts, .tsx and .css file into finora/src, replacing existing files.
3. Keep .env.local, main.tsx, package.json and Vite configuration unchanged.
4. Stop Vite with Ctrl+C and run npm.cmd run dev from the finora folder.
5. Open the local URL printed by Vite, refresh with Ctrl+F5, connect Google Sheets.
6. Look for Finora V3.1 in the sidebar. Select the Forecasting tab beside Analytics.

FORECASTING
- Uses recorded spending in the selected Report year, January through the selected month,
  capped at the last completed calendar month (Asia/Jakarta). Current/future months excluded.
- Six completed months minimum. Empty months require explicit confirmation of zero spending.
- Four methods: SMA(3), WMA(1:2:3), SES(alpha=0.3), ordinary least-squares linear trend.
- Nonnegative predictions, fixed parameters, one-month horizon.
- Expanding-window one-step backtest starts with January-April training, then predicts May,
  adds actual May, predicts June, etc. Same test months across all models.
- MAE, RMSE, MAPE (excludes zero actuals, denominator count shown). Auto selects minimum MAE,
  with RMSE tie-break. Manual selection is also available.
- Actual, historical predictions and next-month forecast chart; backtest detail table.
- No seasonal model or probability interval because the available series is short.
- Estimates are historical-model comparisons, not guaranteed outcomes. Recorded data may be
  incomplete. A completed calendar month does not guarantee complete bookkeeping.
- The existing Analytics panel now filters transactions to the selected Report year.

FILES
New: ForecastPanel.tsx, forecasting.ts. Updated: App.tsx, FinanceDashboard.tsx,
AnalyticsPanel.tsx, index.css. Remaining source files unchanged from V3.0.

TESTING
Pure forecasting and date-cutoff logic compiled under TypeScript strict mode; synthetic tests
for constant and linear series, moving averages, backtest evaluation, zero MAPE and year/month
filtering passed. All TS/TSX files passed syntax transpilation. Full React build, browser
rendering and live Google OAuth still need testing in the user's environment.

PRIVACY
Forecasting is read-only. No Spreadsheet cells are written by this feature. The ZIP contains
source code only; no credentials or personal transaction records. Existing Google Sheets forms
still retain their existing write behavior. Keep .env.local out of Git commits.

V3.2 — Financial Health Score
Replace all source files in finora/src (not README.txt). Keep .env.local and main.tsx.
Connect Sheets, select a month, then click Health Score. Uses recorded monthly totals and three-month cash flow history; read-only. Score rubric is illustrative (35/25/25/15 points). No overall score if a dimension is unavailable or month is in future; current month and workbook import issues are flagged as provisional. Historical values can change on refresh. Does not measure debt, actual bank transfers or emergency fund adequacy.
