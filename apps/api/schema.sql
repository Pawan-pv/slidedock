CREATE TABLE IF NOT EXISTS licenses (
  license_key TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'revoked'
  plan TEXT NOT NULL DEFAULT 'lifetime',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS social_accounts (
  id TEXT PRIMARY KEY,
  license_key TEXT NOT NULL,
  platform TEXT NOT NULL,                -- 'instagram'
  platform_user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  access_token TEXT NOT NULL,
  token_expires_at INTEGER NOT NULL,     -- Unix timestamp (seconds)
  created_at INTEGER NOT NULL,
  FOREIGN KEY (license_key) REFERENCES licenses(license_key)
);

CREATE TABLE IF NOT EXISTS scheduled_posts (
  id TEXT PRIMARY KEY,
  license_key TEXT NOT NULL,
  social_account_id TEXT NOT NULL,
  caption TEXT NOT NULL,
  r2_keys_json TEXT NOT NULL,            -- JSON array of R2 object keys (1 to 10 JPEGs)
  scheduled_at INTEGER NOT NULL,         -- Unix timestamp (seconds)
  status TEXT NOT NULL DEFAULT 'pending',-- 'pending' | 'publishing' | 'published' | 'failed'
  published_media_id TEXT,
  error_message TEXT,
  cleanup_after INTEGER,                 -- Unix timestamp when R2 files should be deleted
  r2_cleaned INTEGER NOT NULL DEFAULT 0, -- 0 or 1
  created_at INTEGER NOT NULL,
  FOREIGN KEY (social_account_id) REFERENCES social_accounts(id)
);

CREATE INDEX IF NOT EXISTS idx_scheduled_due ON scheduled_posts(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_r2_cleanup ON scheduled_posts(r2_cleaned, cleanup_after);

-- Local dev seed (uncomment after applying the schema):
-- INSERT INTO licenses (license_key, email, status, plan, created_at) VALUES ('TEST-PRO-KEY-2026', 'dev@slidedock.local', 'active', 'lifetime', 1767225600);

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_due ON scheduled_posts(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_cleanup ON scheduled_posts(r2_cleaned, cleanup_after);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_license ON scheduled_posts(license_key, created_at);
CREATE INDEX IF NOT EXISTS idx_social_accounts_license ON social_accounts(license_key);
