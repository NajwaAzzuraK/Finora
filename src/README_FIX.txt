Finora V3.2.1 - Health Score Fix

Replace only finora/src/HealthPanel.tsx with the file from this archive.
Do not replace .env.local or modify Google Cloud settings.
Stop Vite (Ctrl+C), run npm.cmd run dev, refresh and reconnect Google Sheets.

Root cause: the history object spread overwrote the numeric month property with a Month object; monthNames[x.month-1] became undefined, so .slice() threw. The history now uses a separate monthNumber field for its label and key.

Checks: reproduced the original exception and tested the corrected component with a mock JSX runtime across 48 scenarios (12 months, four data states). Strict TypeScript check with temporary JSX types passed. No browser/Google account test was performed. No private data or credentials are included.
