FINORA V6.0 - Private Desktop + Optional Private Online Edition (Windows / Docker)

LOCAL DESKTOP UPDATE
1. Export an encrypted backup from Security & Backups and keep it separately. Retain your Google Sheets backup too. Do not clear browser site data.
2. Stop old Finora/Vite/Python terminals with Ctrl+C. Make a full copy of your existing finora folder.
3. Extract this update ZIP and merge its contents into the existing finora project root. Replace same-name files; do not copy an extra enclosing folder.
4. Preserve main.tsx, index.html, vite.config.ts, package.json, package-lock.json, .env.local, node_modules and .venv313.
5. Double-click Start_Finora.cmd. It builds the installed Vite frontend and starts FastAPI on 127.0.0.1:5173. Keep the window open; Ctrl+C stops it. Open http://localhost:5173/ if the browser does not open automatically.
6. Continue using the SAME browser profile and origin http://localhost:5173/ so existing localStorage records remain available. Reconnect Google Sheets if needed. Test Personal Local, Portfolio, Dividends, Wealth, Command Center and market modules.

LOCAL MODE PRIVACY
- Start_Finora.cmd remains loopback-only and does not accept LAN or Internet connections. Authentication is disabled by default in local desktop mode. Do not bind it to 0.0.0.0 or expose it through a public tunnel.
- Browser-local financial records remain unencrypted at rest and device-specific. The encrypted backup protects exported files, not the active browser storage.
- The Google browser API key, OAuth client ID and app ID are visible in the frontend bundle. Keep origin/API restrictions. Never place a Google client secret or refresh token in VITE variables.
- Do not publish project folders, .env.local, browser backup files, dist or local financial data. Google Sheets stays in your Google account; Yahoo Finance data requires internet and may be delayed.

OPTIONAL PRIVATE ONLINE MODE
- V6.0 adds an authenticated Docker/Caddy deployment and manual encrypted cloud-backup transfer. It requires a VPS, domain, DNS and Docker; the ZIP does not deploy itself.
- Read DEPLOY_V6_README.txt before using Docker. Do not expose the backend port 8000 directly.
- The online version still stores active personal records in each browser profile. The server stores account/session metadata and encrypted backup ciphertext only. Cross-device transfer is manual; there is no live sync or conflict resolution.

TROUBLESHOOTING
If port 5173 is occupied, stop the old Vite/Finora process with Ctrl+C and retry. If the launcher window is open but the browser fails, open http://localhost:5173/ manually. Check http://localhost:5173/api/desktop-status for mode=desktop and version=6.0. Use the original localhost address, not 127.0.0.1, for normal local use.

DEVELOPER MODE (optional; stop desktop launcher first)
Terminal 1: .\.venv313\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
Terminal 2: npm.cmd run dev -- --port 5173 --strictPort
Production API calls use same-origin URLs; Vite development mode uses 127.0.0.1:8000.

V5.1 FINANCIAL PLANNER
- Full update from V5.0. Stop existing launcher, merge files into existing project root, preserve .env.local, package.json, node_modules, .venv313, main.tsx. Double-click Start_Finora.cmd. If running Vite manually, refresh as usual; backend is unchanged.
- Financial Planner under Workspace. Optionally connect/sync Google Sheets first for last 3 completed calendar months' recorded spending reference. Manually confirm essential expenses, actual emergency reserve, freely available cash, near-term obligations, high-interest debt, near-term goals, horizon and tolerance. The reference is not automatically treated as essential spending.
- Priority waterfall: obligations, one-month starter reserve, expensive debt, full emergency reserve, near-term goal, remaining funds. If monthly surplus is negative, hold remaining cash liquid. The three asset-class splits are illustrative rules, not an official standard or personalized investment recommendation. Does not save input, send it to any API, trade, or write to Google Sheets.
- Tested allocation arithmetic, zero/invalid inputs, multiple horizons and profiles, negative surplus, TypeScript transpilation and relative imports. Browser/full build not tested in this environment.

V5.2 MONTHLY ACTION PLAN & GOAL FORECASTING
- Full source update. Stop old launcher and merge the ZIP into project root as above. Preserve existing environment and original main.tsx. No dependency changes; backend protocol unchanged.
- Open Financial Planner, enter verified balances and estimated monthly surplus after routine costs, confirm and Generate allocation plan. Scroll to section 4, enter one additional goal (not already included in prior goal/earmarked cash), its separately saved balance, contribution percentage and deadline. Confirm and Generate monthly action plan.
- Model assumes today's proposed allocation is carried out and monthly surplus stays constant, available from next month. Unfunded obligations, starter reserve, high-cost debt, full reserve and existing near-term goal precede the additional goal. The additional goal starts the month AFTER all priorities are completed. Unallocated surplus is shown, not treated as investable automatically. No returns, fees, interest or inflation are modeled. 12-month table is a projection; ETA may be longer. Negative/unknown surplus cannot fund additional contributions. Not a guarantee or personalized professional advice.
- Inputs are not saved or transmitted; no changes to Sheets or local portfolio records. Re-enter actual balances next month. Model tests and TS transpilation/import checks passed; no complete browser build or Windows runtime testing.

V5.3 SMART SPENDING INSIGHTS
- Full update from V5.2; merge into existing root and preserve original environment, dependencies, main.tsx, and browser data. Restart Start_Finora.cmd or refresh Vite. Backend protocol unchanged.
- Workspace > Spending Insights. Connect/Sync Google Sheets first or choose Personal Local. Sources are intentionally separate; no duplicate aggregation. Select a completed calendar month. Last snapshot may be stale; re-sync when needed. No writes to Google Sheets or local data.
- Net recorded expenses include negative corrections/refunds. Missing months are unknown, not zero; prior category absent in a recorded month is zero recorded. Percent change is undefined with nonpositive baseline. The 3-month average requires recorded rows in each month, and is not proof of complete coverage. Past categories are matched by exact trimmed label.
- Select reductions only for flexible categories; all default to 0%. Scenario uses positive net category spending for the selected month, assumes repetition and actual savings, annualizes by 12, and does not automatically adjust Planner or treat the estimate as investable cash. No guaranteed savings. Choices reset on changing source/month and are not persisted.

V5.4 INVESTMENT ROADMAP
- Merge into existing Finora project root; retain .env.local, package.json, package-lock.json, node_modules, .venv313 and original main.tsx. No new dependencies or backend changes. Restart Start_Finora.cmd or refresh Vite.
- Workspace > Investment Roadmap. Enter verified investment capital and affordable monthly contribution, horizon (1–30 years), inflation and three ordered annual effective return assumptions (-50% to +50%). Default rates are examples, not forecasts. Optional goal is in today's purchasing power. Confirm funds are not earmarked for other priorities.
- Model assumes constant effective monthly return, fixed end-of-month deposits, reinvestment, and constant inflation. Input returns should already reflect assumed fees/taxes. Shows nominal and real balance, contribution, growth, first goal crossing, required contribution to attain real goal by horizon, and yearly base-case table. First crossing does not imply permanent achievement. Scenarios have no assigned probabilities and do not model volatility or changing contributions. No trades, automatic allocations, Google Sheets writes, or persistent input storage.

V5.5 PORTFOLIO REBALANCING
- Full source update from V5.4. Stop launcher, merge contents into project root; preserve .env.local, package.json, node_modules, .venv313, original main.tsx. Restart Start_Finora.cmd or refresh Vite. Backend unchanged.
- Market Analytics > Portfolio Rebalancing. Actual holdings are read from the existing browser-local Portfolio; no writes. Add actual holdings in Portfolio first. Refresh market prices; all prices must be available. Different quote dates are flagged; latest daily close is not live. Select target weights yourself (100%); equal weights are an optional example. Confirm free additional funds, optionally zero, and a user-chosen drift tolerance.
- Scenario A funds post-deposit target deficits proportionally without selling. Scenario B calculates exact theoretical target position changes with buys/sells, net of new cash before fees. Neither scenario rounds to lots or places orders. Results exclude cash and other assets outside the entered holdings; no target-only new securities are supported. HHI measures weight concentration, not market risk. Drift is half L1 weight distance including unused cash if any. Inputs reset when leaving the page. No broker action, Sheets write, or automatic investment recommendation.

V5.6 FINANCIAL SCENARIO ANALYSIS & STRESS TESTING
- Full source update from V5.5. Stop launcher, merge into existing project root, preserve .env.local, original main.tsx, package files, node_modules and .venv313. Restart Start_Finora.cmd or refresh Vite. No backend or dependency change.
- Workspace > Scenario Analysis. Manually confirm liquid cash (including available emergency reserve, excluding inaccessible funds), net monthly income, living costs, separate fixed obligations and risky investment value. Set horizon 1–36 months and reserve target 1–12 months. Moderate and severe shocks are editable illustrative assumptions; severe must be at least moderate for each shock.
- Baseline has no shock. One-off emergency expense and market decline occur at month 0. Income decline and living cost increase are constant for all simulated months; fixed obligations unchanged. All monthly surpluses are retained; shortfalls are cumulative unmet financing, not actual debt or negative bank balance. Investment is never sold or added to cash. Cash runway is remaining initial cash divided by constant monthly deficit (may exceed horizon); first gap uses end-of-month timing. Immediate gap needs separate financing. No returns after initial market shock, probabilities, interest, debt funding, taxes, fees or recovery dynamics. Reserve gap includes unmet funding plus target reserve. No writes, network calls or persistent inputs for this module.

V5.7 PROFESSIONAL UI/UX REDESIGN
- Full cumulative source update based on V5.6. Stop launcher; merge into existing project root and keep .env.local, original src/main.tsx, package files, node_modules and .venv313. No dependency or backend protocol changes. Restart Start_Finora.cmd (builds frontend) or refresh Vite. Keep http://localhost:5173/ and the same browser profile for local records.
- Shared navigation across all 15 modules, searchable labels, active-state markers, grouped sidebar, accessible keyboard focus, separate personal Overview/Transactions subnavigation, consistent top breadcrumb and quick links. Command Center prioritizes metric cards and planning shortcuts; data source status remains visible. Dark navy/emerald design, refreshed cards, tables, inputs, typography and status colors. Narrow-screen fallback is retained; a dedicated mobile UX pass is planned for V5.8.
- Financial calculation modules, data keys, Google Sheets writes, storage and backend are unchanged. No demo balances added. No authentication/encryption/remote hosting added. Browser local data still requires backup.
- Static TypeScript transpilation/import checks and CSS parsing are not a substitute for a complete Vite build or real Windows browser test.

V5.8 MOBILE RESPONSIVE DESIGN
- Full source update from V5.7. Stop launcher, merge the ZIP into the existing project root and preserve .env.local, package.json, package-lock.json, node_modules, .venv313, index.html, main.tsx and vite.config.ts. No dependency or backend changes.
- At viewport widths <=850px the desktop sidebar becomes a compact brand row with a Menu button. The menu starts collapsed; all 15 modules remain available. Selecting a module/subpage or pressing Escape while open closes the menu. At desktop widths the existing sidebar remains visible.
- Mobile forms use larger controls, single-column KPIs on small phones, stacked charts, wrapped actions and locally scrollable tables/large SVG charts. Swipe inside wide tables/charts to read remaining data. No calculations, storage keys or API routes changed.
- Ensure the original index.html has a normal viewport meta tag (<meta name="viewport" content="width=device-width, initial-scale=1.0">). Do not replace your existing index.html just for this release. Check on desktop in Chrome DevTools (Ctrl+Shift+M after F12), at 320/375/390/430/768/1024/1440 px. Test menu toggle, module navigation, forms, chart and table scrolling. Browser-local data remains on the same browser/origin.
- This is responsive UI, NOT remote deployment. Launcher remains loopback-only. Phone access requires a later authenticated private deployment; do not expose ports or change the bind address. Browser records are still not encrypted.

V5.9 SECURITY & BACKUPS
- Full cumulative source update based on V5.8. Stop launcher, merge contents into the existing project root and preserve .env.local, package.json, package-lock.json, node_modules, .venv313, index.html, original main.tsx and vite.config.ts. No new dependencies or backend changes. Restart Start_Finora.cmd or refresh Vite. Keep the same localhost origin and browser profile for existing browser-local records.
- New sidebar module: Security & Backups. Encrypted export uses Web Crypto AES-256-GCM with a random 96-bit IV and PBKDF2-SHA-256 (310,000 iterations) with a random 128-bit salt. Use a passphrase of at least 12 characters. Finora does not store or recover the passphrase. If it is lost, the encrypted file cannot be decrypted. Encryption protects the exported file only, not current localStorage contents.
- Backup includes only Finora-owned browser-local records: Personal Local transactions, Portfolio holdings, Dividend Tracker receipts, and Wealth Management assets/liabilities/snapshots. Backup excludes Google Sheets contents, market-price caches, browser settings, and .env.local/API credentials. Google Sheets remains in the user's Google account; manage its own retention and access separately.
- Plain JSON export is available only after a warning confirmation. It is not encrypted and should be stored only in a protected location. Prefer encrypted backup and store the backup file separately from the laptop.
- Restore accepts Finora V1 plain JSON or encrypted JSON. Encrypted files require the original passphrase. Every record group is validated before writing. Preview counts are shown; explicit confirmation is required. Restore replaces all four local data groups. Writes are attempted with rollback to previous values if a storage write fails. After restore, Personal Local and the mounted Portfolio React state are refreshed; Wealth and Dividends re-read on navigation. Keep a separate backup before restoring.
- Limits: maximum 10 MB backup payload, 12 MB selected file, 50,000 personal transactions, 30 portfolio holdings (using existing portfolio validator), 10,000 dividend receipts, 200 wealth records and 120 wealth snapshots. Browser localStorage capacity varies; restore is refused above the 4 MB serialized data safety threshold.
- This release does NOT add login, multi-user authentication, server-side encryption, encrypted-at-rest localStorage, cloud backup, remote deployment or device-to-device sync. Local browser records remain accessible to anyone who can access the same unlocked browser profile. Protect the Windows account and device. Never upload a backup or .env.local to an untrusted service.
- Test backup creation, encrypted round-trip, wrong-passphrase rejection, corrupted/unsupported payload rejection, record counts, restore replacement and rollback behavior. TypeScript transpilation/import and ZIP integrity checks are not a substitute for a complete Vite build or Windows browser test.


V6.0 PRIVATE ONLINE DEPLOYMENT
- Full cumulative source update based on V5.9. Merge into the existing project root; preserve .env.local, package files, node_modules, .venv313, index.html, main.tsx and vite.config.ts. Local Start_Finora.cmd remains loopback-only with authentication disabled by default.
- Optional online mode uses Docker Compose and Caddy HTTPS. Set FINORA_AUTH_ENABLED=1, FINORA_PUBLIC_ORIGIN, FINORA_ALLOWED_HOSTS and FINORA_DB_PATH in the container. The app container is not published to the host; only Caddy exposes 80/443.
- The first owner account is created interactively with `docker compose exec finora python backend/create_owner.py`. There is no public registration route. Passwords use PBKDF2-HMAC-SHA256 with random salt; session cookie is HttpOnly, Secure, SameSite=Strict and expires after 12 hours. API routes are protected while private mode is enabled.
- Private cloud backup is manual: the browser encrypts a Finora backup with AES-256-GCM before upload. The server stores only the encrypted envelope. Downloading loads the encrypted backup into the restore panel; user must decrypt, validate and explicitly confirm restore. Upload replaces the previous cloud snapshot.
- Important: Finora's personal transactions, portfolio, dividends and wealth data still use browser localStorage on each device. V6.0 does not provide live multi-device synchronization or server-side plaintext financial-data storage. Use manual encrypted cloud snapshots to transfer data between devices. Google Sheets remains in the user's Google account and is not included.
- The SQLite database stores account/session metadata and encrypted backup ciphertext. Use a persistent Docker volume and keep offline volume backups. This is a single-owner, single-instance setup; do not run multiple replicas against the same SQLite file.
- Google browser API key, OAuth client ID and app ID are build-time VITE identifiers and are visible in the browser. Restrict them to the HTTPS domain; never use a client secret or refresh token in VITE variables.
- Deployment requires a VPS, domain, DNS, inbound ports 80/443 and Docker. The ZIP does not create a VPS, purchase a domain, set DNS or publish the app automatically. Read DEPLOY_V6_README.txt before deployment.
- Static TypeScript/source checks and API tests do not replace a full Vite build, Docker deployment test, Windows browser test or independent security review.
