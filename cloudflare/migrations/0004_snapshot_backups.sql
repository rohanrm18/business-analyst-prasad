-- Encrypted snapshot backup index — D1 migration 0004
-- Apply once after 0003. Actual backup objects are stored in the separate R2 bucket.
CREATE TABLE IF NOT EXISTS sync_snapshot_backups (
  id TEXT PRIMARY KEY NOT NULL,
  company_key TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  payload_sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('sync-version','manual','pre-restore')),
  created_by TEXT,
  created_at TEXT NOT NULL,
  restored_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_snapshot_backups_company_time
  ON sync_snapshot_backups(company_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_snapshot_backups_retention
  ON sync_snapshot_backups(created_at);
