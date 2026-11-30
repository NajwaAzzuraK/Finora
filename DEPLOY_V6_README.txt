FINORA V6.0 — PRIVATE ONLINE DEPLOYMENT
=======================================

IMPORTANT: This ZIP is an update overlay, not a complete standalone project.
Merge its contents into the existing Finora project root beside package.json,
package-lock.json, index.html and vite.config.ts. Do not replace .env.local,
local browser data, node_modules or .venv313. Keep a separate V5.9 backup.

WHAT V6.0 ADDS
--------------
- Optional private account gate (enabled only when FINORA_AUTH_ENABLED=1).
- One owner account created from the server command line; no public registration.
- PBKDF2-HMAC-SHA256 password hashes with random salts.
- Opaque random session cookies: HttpOnly, Secure, SameSite=Strict, 12-hour expiry.
- Login attempt throttling (5 failed attempts per client IP per 15 minutes per app process).
- Authentication required for non-public /api routes when private mode is enabled.
- Encrypted cloud backup transfer. The browser encrypts a V5.9/V6.0 backup with
  AES-256-GCM before upload. The server stores the ciphertext envelope only.
- Docker Compose + Caddy reverse proxy with automatic HTTPS.
- SQLite account/session metadata and encrypted-backup ciphertext on a persistent
  Docker volume. No plaintext financial records are written to the server database.

IMPORTANT DATA MODEL LIMIT
--------------------------
Finora's four data groups (Personal Local transactions, Portfolio holdings,
Dividend Tracker receipts and Wealth Management records) still use browser
localStorage on each device. V6.0 does NOT provide live multi-device database
synchronization. Use Security & Backups > Private cloud backup to upload an
encrypted snapshot, then load/decrypt/restore that snapshot on another device.
The latest cloud snapshot replaces the previous cloud snapshot. Do not edit the
same data independently on two devices and expect automatic conflict resolution.
Google Sheets remains in your Google account and is not copied to the cloud
backup. Market data is fetched from its external provider.

PREREQUISITES
-------------
- A Linux VPS with Docker Engine and Docker Compose plugin.
- A domain name whose DNS A record (and optional AAAA record) points to the VPS.
- Inbound TCP ports 80 and 443 open to the VPS. Keep port 8000 private; the app
  container is not published to the host. Secure SSH separately.
- Your existing complete Finora project folder, including package.json and
  package-lock.json. Docker builds the frontend from that folder.

WINDOWS / POWERSHELL PREPARATION
--------------------------------
1. Stop the local Finora launcher with Ctrl+C.
2. Make a full copy of your current finora folder and keep your latest encrypted
   V5.9 backup in a separate safe location.
3. Extract this ZIP and merge its contents into the existing finora project root.
   Replace same-name files. Keep .env.local, package files, node_modules,
   .venv313, index.html, main.tsx and vite.config.ts.
4. Copy .env.production.example to .env in the project root. Edit .env and set:
      FINORA_DOMAIN=your-real-domain.example
      VITE_GOOGLE_CLIENT_ID=your OAuth browser client ID
      VITE_GOOGLE_API_KEY=your restricted browser API key
      VITE_GOOGLE_APP_ID=your Google app ID
   The Google values are public browser identifiers, not secrets. They are
   embedded in the browser bundle. Never put a Google client secret or refresh
   token in VITE variables. If you do not use Google Sheets, leave these empty.
5. Copy the merged project folder to your VPS using a secure method (for example
   scp or your hosting provider's private deployment workflow). Do not upload
   .env.local, browser backup JSON files, .venv313, node_modules, or local data.
6. On the VPS, enter the project root and run:
      docker compose up -d --build
   Caddy requests and renews the HTTPS certificate automatically. This requires
   correct DNS and reachable ports 80/443. The app service itself is not exposed
   directly to the Internet.
7. Create the first owner account:
      docker compose exec finora python backend/create_owner.py
   Enter the private email and a unique password of at least 14 characters.
   There is no public sign-up route. The owner-creation command refuses to add a
   second account. Keep the password manager-backed and do not reuse passwords.
8. Open https://your-real-domain.example and sign in.
9. Update Google Cloud OAuth Authorized JavaScript origins to include the exact
   HTTPS origin (https://your-real-domain.example). Restrict the browser API key
   to the domain and only the APIs required by the app. Google OAuth consent and
   Sheets permissions remain managed in your Google account.

MIGRATE YOUR EXISTING V5.9 DATA
-------------------------------
1. Before moving to the online app, open the existing V5.9 local app in the same
   browser profile that contains your current records.
2. Security & Backups > Encrypted backup: create and download a new encrypted
   backup with a passphrase of at least 12 characters. Keep the file and
   passphrase separately. Do not send either to anyone.
3. Sign in to the V6.0 HTTPS app. Open Security & Backups > Restore a backup,
   choose the encrypted V5.9 file, enter its passphrase, click Decrypt & validate,
   review the record counts, and confirm Restore.
4. In Private cloud backup, enter and confirm a strong backup passphrase in the
   Encrypted backup section above, then click Encrypt & upload current data.
   This stores a ciphertext-only snapshot in your private server account.
5. On another device, sign in to the same private account. Open Security &
   Backups > Load latest cloud backup. Enter the backup passphrase, decrypt and
   validate, review the counts, then confirm Restore.
6. After making meaningful changes, create and upload a new encrypted snapshot.
   Keep separate offline encrypted copies too. Cloud backup is manual, not
   automatic or real-time synchronization.

SECURITY MODEL AND LIMITATIONS
------------------------------
- HTTPS is provided by Caddy. The Secure, HttpOnly, SameSite=Strict session
  cookie is scoped to the site. Session lifetime is 12 hours.
- Passwords are stored as PBKDF2-HMAC-SHA256 hashes with random 16-byte salts
  and 600,000 iterations. There is no password reset email or public signup.
  If the owner password is lost, use your server administration process to
  arrange recovery; do not delete the database casually.
- The server stores account metadata and the encrypted cloud-backup envelope.
  The backup's AES-256-GCM encryption key is derived in the browser from your
  separate backup passphrase. The server cannot decrypt the cloud snapshot.
- The browser's active localStorage remains unencrypted at rest and device-local.
  Protect the device, OS account and browser profile. Sign out on shared devices.
- The cloud backup endpoint stores one latest snapshot per owner and overwrites
  the previous cloud snapshot. Keep offline backup versions.
- Login throttling is in-memory per app process; use a single app process as in
  the supplied Compose setup. It resets on container restart. Monitor logs and
  protect the VPS, SSH and Docker administration access.
- SQLite is intended for this single-owner, single-instance deployment. Do not
  run multiple app replicas against the same SQLite file. Back up the Docker
  volume and test restore before relying on it.
- This package does not configure VPS accounts, DNS, firewall, domain purchase,
  Google Cloud OAuth consent, or hosting billing. It does not deploy itself.
- Do not expose port 8000 directly. Do not disable HTTPS or Secure cookies.
- A private login does not make the site undiscoverable: the domain is reachable
  but application access is gated by the private owner login.

LOCAL DESKTOP MODE
------------------
The existing Start_Finora.cmd remains loopback-only for local use. With
FINORA_AUTH_ENABLED unset (the default), it opens the local desktop workspace
without a login. Do not change its bind address to 0.0.0.0 and do not use a
public tunnel as a shortcut. Use the Docker/Caddy deployment for remote access.

TROUBLESHOOTING
---------------
- Build fails at npm ci: confirm the complete project root contains both
  package.json and package-lock.json and that the lock file is consistent.
- Caddy cannot issue a certificate: confirm DNS points to the VPS and ports
  80/443 are reachable. Check: docker compose logs caddy.
- Login fails: confirm owner account was created in the same persistent volume,
  FINORA_PUBLIC_ORIGIN matches the exact HTTPS origin, and browser time is sane.
- Cloud backup shows 401: sign in again. A session lasts up to 12 hours.
- Google Sheets cannot connect: add the exact HTTPS origin to Google OAuth
  Authorized JavaScript origins and check API key restrictions.
- Check app logs with: docker compose logs --tail=100 finora
- Restart services with: docker compose restart
- Rebuild after source changes with: docker compose up -d --build
