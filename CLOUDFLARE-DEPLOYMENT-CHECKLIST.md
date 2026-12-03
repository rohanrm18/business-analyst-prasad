# Cloudflare deployment and security acceptance checklist

This checklist is for the Owner or trusted administrator who controls the Prasad Business Cloudflare account. **Do not paste secrets into GitHub, chat, source files or screenshots.** The Worker source is not live until these steps are completed.

## 1. Create infrastructure

From the repository's `cloudflare/` folder:

```powershell
npx wrangler login
npx wrangler d1 create prasad-business-analyst
npx wrangler r2 bucket create prasad-business-backups
```

Copy the D1 database ID returned by Wrangler into `wrangler.toml` in place of `REPLACE_WITH_YOUR_D1_DATABASE_ID`. Do not commit any account token or secret.

## 2. Apply database schema once, in order

```powershell
npx wrangler d1 execute prasad-business-analyst --remote --file=./schema.sql
npx wrangler d1 execute prasad-business-analyst --remote --file=./migrations/0002_security.sql
npx wrangler d1 execute prasad-business-analyst --remote --file=./migrations/0003_authentication-hardening.sql
npx wrangler d1 execute prasad-business-analyst --remote --file=./migrations/0004_snapshot_backups.sql
```

Verify each command reports success. Keep a pre-migration backup and never run the same ALTER migration twice.

## 3. Set Worker secrets

Generate these locally on the trusted Windows computer; do not send them to ChatGPT. Example PowerShell creates two independent 32-byte random values; save the first as the one-time bootstrap token and the second as the MFA key:

```powershell
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 32
$rng.GetBytes($bytes)
$BOOTSTRAP_TOKEN = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
$rng.GetBytes($bytes)
$MFA_ENCRYPTION_KEY = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
$rng.Dispose()
```

- `BOOTSTRAP_TOKEN`: long random one-time value.
- `MFA_ENCRYPTION_KEY`: exactly 32 cryptographically random bytes, encoded as base64url.
- `WHATSAPP_SERVICE_TOKEN`: only if the Meta WhatsApp API is being enabled.

Set them:

```powershell
npx wrangler secret put BOOTSTRAP_TOKEN
npx wrangler secret put MFA_ENCRYPTION_KEY
npx wrangler secret put WHATSAPP_SERVICE_TOKEN
```

Skip the WhatsApp secret if that integration is not being enabled. `APP_ORIGIN` and `BACKUP_RETENTION_DAYS` are non-secret variables in `wrangler.toml`.

## 4. Deploy and bootstrap

```powershell
npx wrangler deploy
```

Check `https://YOUR_WORKER_URL/health`. Then use the bootstrap request in `cloudflare/README.md` with the one-time bootstrap token and a unique Owner password. Configure Owner TOTP MFA immediately, save recovery codes offline, and verify that a second bootstrap attempt is rejected.

Invite the Accountant, CA, Manager and Worker accounts individually. Accountant accounts must complete MFA. Verify the role permissions using direct API requests, not only the screen.

## 5. Backup and restore acceptance

Using synthetic ciphertext only:

- Confirm an authenticated snapshot sync creates an R2 object and D1 backup metadata.
- Confirm sync is rejected if the R2 binding is unavailable.
- Confirm only the Owner can list, create and restore backups.
- Restore a selected snapshot and verify the pre-restore backup is created first.
- Corrupt a test R2 object and confirm SHA-256 validation blocks restore.
- Confirm expired backup objects and metadata are removed by the scheduled retention task.
- Keep an independent copy outside the same Cloudflare account; R2 in the same account is not full disaster recovery.

## 6. Release blockers that remain after Worker deployment

- The PWA is not yet connected to the authentication endpoints or server-side role-aware business APIs.
- Operational and financial modules still use browser-local storage. Do not enter real shared company data.
- Client-side encryption/key wrapping and key recovery/rotation are not integrated.
- Full D1 database/authentication-table backups and an off-provider disaster-recovery plan remain outstanding.
- Tally XML staging is only a first-pass parser. Complete field mapping, import batches, opening-balance reconciliation and signed-off totals before production migration.
- Windows printing, barcode scanner, thermal printer, Android/iPhone, and real-business acceptance must be run on the actual devices and printer models.

Do not mark the application production-ready until all of the above have passed and the Owner signs off.
