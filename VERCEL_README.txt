Finora V6.0.2 - Vercel Hobby compatibility patch (apply over V6.0.1)

This uses Vite + file-based Python functions, same-origin API paths, no SQLite
account/session writes on Vercel. The actual access control is Vercel Authentication
with All Deployments, NOT FINORA_VERCEL_READY or the GitHub private repository.
Do not add sensitive records before testing the gate on production and preview URLs.
No shareable links, bypass secrets or protection exceptions should be enabled.

1. Copy patch files into project root; preserve .env.local and .gitignore.
2. Commit only listed patch files. Push main.
3. Import GitHub repo into Vercel Hobby (Vite preset, root project, dist).
4. Initial deploy: do NOT set FINORA_VERCEL_READY yet. Do not add Google keys yet.
   The UI will report workspace unavailable, and API routes return 503 if reached.
5. Project Security > Deployment Protection: Vercel Authentication, All Deployments.
   Test production and deployment URLs plus /api/auth/status and /api/prices in
   a fresh signed-out browser. Expect Vercel login/denial, not application content.
6. Only after verifying protection: set FINORA_VERCEL_READY=1, and add the three
   VITE_GOOGLE_* browser configuration variables. Redeploy. Register exact production
   HTTPS origin in Google OAuth and restrict the browser key to necessary referrers/APIs.
7. Test signed-in access, Google Picker, Sheets sync, market data, backup/restore.
   Retest signed-out access to the UI and API after redeploy.
Do not add FINORA_OWNER_VERIFIER, passwords, Render flags or service-account keys.
Vercel does not use the Finora SQLite login. Existing local/Render mode remains.
Active localStorage is unencrypted and per browser + origin, not synced. Transfer via
an encrypted backup manually, only after tests. No server cloud backup on Vercel.
Yahoo Finance can rate-limit or block cloud IPs; data endpoints may fail.
Real deployment/build and Google OAuth require testing on the target platform.
