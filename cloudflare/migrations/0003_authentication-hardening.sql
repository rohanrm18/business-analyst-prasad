-- Authentication lifecycle hardening — D1 migration 0003
-- Apply once after 0002_security.sql.
PRAGMA foreign_keys = ON;

ALTER TABLE app_users ADD COLUMN mfa_pending_secret_ciphertext TEXT;
ALTER TABLE app_users ADD COLUMN mfa_setup_expires_at TEXT;
ALTER TABLE app_users ADD COLUMN password_changed_at TEXT;
ALTER TABLE app_users ADD COLUMN mfa_last_step INTEGER NOT NULL DEFAULT 0;
ALTER TABLE app_sessions ADD COLUMN mfa_verified INTEGER NOT NULL DEFAULT 0 CHECK (mfa_verified IN (0,1));

CREATE TABLE IF NOT EXISTS app_invites (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('accountant','ca','manager','worker')),
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES app_users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_app_invites_email ON app_invites(email, accepted_at, revoked_at);
CREATE INDEX IF NOT EXISTS idx_app_invites_expiry ON app_invites(expires_at);

CREATE TABLE IF NOT EXISTS app_security_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT REFERENCES app_users(id),
  identity_hash TEXT,
  event_type TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','failure')),
  metadata_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_security_events_time ON app_security_events(created_at);
CREATE INDEX IF NOT EXISTS idx_security_events_identity ON app_security_events(identity_hash, created_at);

-- User roles and permissions remain deny-by-default. The Worker supplies the
-- approved role defaults and checks per-user overrides server-side.
