# Prasad Business — Cloudflare backend

This folder contains the Cloudflare Worker and D1 schema for the future shared-data service. **The Worker is not deployed and the app is not yet connected to it. Do not enter real company data or treat the current PWA as a secure multi-user system.**

## Current backend capabilities in source

- First-owner bootstrap protected by a one-time `BOOTSTRAP_TOKEN` secret.
- Individual password accounts; PBKDF2-SHA-256 password hashes with random salts and 210,000 iterations.
- Login throttling and temporary lockout; generic invalid-credential responses.
- 12-hour absolute sessions, 30-minute idle expiry, logout and session revocation on suspension/password change.
- Mandatory TOTP MFA for Owner and Accountant roles; AES-GCM encrypted MFA secrets; single-use recovery codes; TOTP replay-step protection.
- Owner-created, 72-hour, one-use invitations for Accountant, CA, Manager and Worker accounts.
- Server-side role defaults and per-user permission overrides, with deny-by-default behavior.
- Server-side session and Owner permission checks for the encrypted snapshot sync endpoints.
- Security events and audit records for bootstrap, login, logout, MFA, invitations, permission changes, suspension and password changes.

## Required migrations

Apply in order to the D1 database:

1. `schema.sql` — encrypted snapshot table.
2. `migrations/0002_security.sql` — users, permissions, sessions, login throttling, audit and recovery-code tables.
3. `migrations/0003_authentication-hardening.sql` — invitation lifecycle, security events, MFA setup state and replay protection.
4. `migrations/0004_snapshot_backups.sql` — metadata index for R2-stored encrypted snapshot backups.

Example commands from this folder:

```powershell
npx wrangler d1 execute prasad-business-analyst --remote --file=./schema.sql
npx wrangler d1 execute prasad-business-analyst --remote --file=./migrations/0002_security.sql
npx wrangler d1 execute prasad-business-analyst --remote --file=./migrations/0003_authentication-hardening.sql
npx wrangler d1 execute prasad-business-analyst --remote --file=./migrations/0004_snapshot_backups.sql
```

Run each migration once, verify the D1 output, and take a database backup before schema changes. Do not run these against a production database until the D1 database ID and account have been reviewed.

## R2 backup bucket

The Worker now requires the separate R2 bucket `prasad-business-backups` for every encrypted snapshot sync. Create it before deploying:

```powershell
npx wrangler r2 bucket create prasad-business-backups
```

The Worker stores a new encrypted snapshot object before updating the D1 current snapshot. If the R2 write fails, the sync is rejected and the current snapshot is not changed. Owner-only endpoints list backups, create a manual backup, and restore a selected backup; restore first writes a pre-restore backup and verifies the selected object's SHA-256 before replacing the current snapshot. A scheduled cleanup removes backup objects and index rows older than `BACKUP_RETENTION_DAYS` (default 365, minimum 30). The R2 bucket is separate from D1 but still in the same Cloudflare account; this is not yet an independent off-provider disaster-recovery copy.

## Required Worker secrets

Set secrets using Wrangler; never commit them or paste them into source code:

- `BOOTSTRAP_TOKEN` — long random one-time secret for initial Owner creation.
- `MFA_ENCRYPTION_KEY` — 32 random bytes encoded as base64url, used only to encrypt TOTP secrets at rest.
- `WHATSAPP_SERVICE_TOKEN` — separate service credential for WhatsApp consent/reminder endpoints, if that integration is enabled.
- `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, and `WHATSAPP_PHONE_NUMBER_ID` — only if the Meta WhatsApp integration is configured.

`APP_ORIGIN` is a non-secret Worker variable in `wrangler.toml`; `BACKUP_RETENTION_DAYS` is optional and defaults to 365.

The old `SYNC_TOKEN` is not the authentication mechanism for `/api/sync` or `/api/latest`; those routes now require an authenticated session with server-side permission. WhatsApp service routes use their separate service token.

## First Owner setup

After deployment and after confirming all migrations:

```powershell
$body = @{ email = "OWNER_EMAIL"; display_name = "Owner"; password = "USE_A_UNIQUE_12+_CHAR_PASSWORD" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "https://YOUR_WORKER_URL/api/auth/bootstrap" -Headers @{ "x-bootstrap-token" = "YOUR_BOOTSTRAP_TOKEN" } -ContentType "application/json" -Body $body
```

Save the returned session token securely. Call `POST /api/auth/mfa/setup`, register the returned `otpauth_url` in an authenticator app, then call `POST /api/auth/mfa/confirm` with the current six-digit code. Save the one-time recovery codes offline. Owner and Accountant accounts cannot access protected APIs until MFA is verified.

The Owner can create staff invitations with `POST /api/auth/invites`. The returned invite token must be delivered to the intended person through a verified channel. The recipient accepts it with `POST /api/auth/accept-invite`. The Owner can inspect accounts at `GET /api/auth/users`, set explicit permission overrides at `POST /api/auth/users/{id}/permissions`, suspend accounts at `POST /api/auth/users/{id}/status`, inspect active/revoked sessions at `GET /api/auth/users/{id}/sessions`, and revoke sessions at `POST /api/auth/users/{id}/sessions/revoke`.

## Important unfinished production work

- The current PWA is not yet wired to these authentication endpoints. Front-end login, session handling, role-filtered screens, server-side business APIs and secure data migration are still required.
- The sync route stores ciphertext snapshots, but client-side encryption/key wrapping, key rotation and end-to-end recovery are not yet integrated.
- R2-backed encrypted snapshot versions, manual backups, owner-only restore, pre-restore copies, SHA-256 integrity checks and scheduled retention cleanup are implemented in source. The R2 bucket has not been created/bound in a real account; restore and retention have not been exercised against a live deployment. Full D1/authentication database backups, off-provider copies, key recovery/rotation and disaster-recovery drills remain outstanding.
- D1 migrations and Worker secrets have not been applied in a real Cloudflare account; no deployment or penetration test has been completed.
- The app's localStorage registers are not yet moved into a shared, normalized, permission-enforced company ledger.
- Historical Tally import, deduplication, opening-balance reconciliation and import sign-off remain separate release tasks.

## Security boundaries

Never expose Tally's local XML/HTTP port to the public internet. Never put bootstrap, MFA, session or WhatsApp secrets in the browser, GitHub or chat. Use synthetic data until deployment, front-end integration, cross-user authorization tests, backup restore tests and an independent security review are complete.


## Browser origin and CORS

`wrangler.toml` sets `APP_ORIGIN` to `https://rohanrm18.github.io`. The Worker returns CORS headers only for this exact origin and rejects other browser preflights. If the Pages site moves to a custom domain, update `APP_ORIGIN` to that exact origin before deployment. Do not use `*` for this authenticated API.


For the account-owner deployment steps and release gates, see [CLOUDFLARE-DEPLOYMENT-CHECKLIST.md](../CLOUDFLARE-DEPLOYMENT-CHECKLIST.md).
