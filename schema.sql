-- Cloudflare D1 schema for API Key Honeypot
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  ip TEXT,
  country TEXT,
  city TEXT,
  asn INTEGER,
  as_org TEXT,
  user_agent TEXT,
  api_key TEXT,
  model TEXT,
  is_stream INTEGER DEFAULT 0,
  messages_preview TEXT,
  response_status INTEGER,
  response_text TEXT,
  response_preview TEXT,
  headers_json TEXT,
  body_text TEXT,
  body_hash TEXT,
  body_bytes INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_requests_created_at ON requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_api_key ON requests(api_key);
CREATE INDEX IF NOT EXISTS idx_requests_ip ON requests(ip);
CREATE INDEX IF NOT EXISTS idx_requests_path ON requests(path);
CREATE INDEX IF NOT EXISTS idx_requests_body_hash ON requests(body_hash);

CREATE TABLE IF NOT EXISTS request_bodies (
  body_hash TEXT PRIMARY KEY,
  body_text TEXT NOT NULL,
  byte_len INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allowed_keys (
  api_key TEXT PRIMARY KEY,
  usage_limit REAL DEFAULT 100,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS harness_alerts (
  alert_key TEXT PRIMARY KEY,
  api_key TEXT,
  ip TEXT,
  user_agent TEXT,
  first_seen TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blocked_ips (
  ip TEXT PRIMARY KEY,
  reason TEXT,
  blocked_at TEXT NOT NULL
);
