CREATE TABLE routing_requests (
  id TEXT PRIMARY KEY, project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  category TEXT NOT NULL, selected_model TEXT, selected_provider TEXT, selection_reason TEXT,
  status TEXT NOT NULL, fallback INTEGER NOT NULL DEFAULT 0, duration_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX routing_requests_date_idx ON routing_requests(created_at DESC);
CREATE INDEX routing_requests_provider_idx ON routing_requests(selected_provider, created_at DESC);
CREATE TABLE routing_attempts (
  request_id TEXT NOT NULL REFERENCES routing_requests(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL, model_id TEXT NOT NULL, provider_id TEXT NOT NULL,
  score REAL NOT NULL, reason TEXT NOT NULL, duration_ms INTEGER NOT NULL, failure TEXT,
  PRIMARY KEY(request_id, attempt_number)
);
CREATE TABLE model_usage_records (
  request_id TEXT PRIMARY KEY REFERENCES routing_requests(id) ON DELETE CASCADE,
  input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER, source TEXT NOT NULL
);
CREATE TABLE provider_health_records (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES routing_requests(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL, duration_ms INTEGER NOT NULL, failure TEXT, observed_at TEXT NOT NULL
);
CREATE INDEX provider_health_date_idx ON provider_health_records(provider_id, observed_at DESC);
CREATE TABLE quota_snapshots (
  id TEXT PRIMARY KEY, provider_id TEXT NOT NULL, request_id TEXT REFERENCES routing_requests(id) ON DELETE CASCADE,
  remaining_requests INTEGER, remaining_tokens INTEGER, reset_at TEXT, input_tokens INTEGER,
  output_tokens INTEGER, total_tokens INTEGER, source TEXT NOT NULL, observed_at TEXT NOT NULL
);
CREATE INDEX quota_provider_date_idx ON quota_snapshots(provider_id, observed_at DESC);
CREATE TABLE routing_configuration (
  id TEXT PRIMARY KEY, configuration TEXT NOT NULL CHECK(json_valid(configuration)), updated_at TEXT NOT NULL
);
INSERT INTO routing_configuration (id, configuration, updated_at) VALUES
('default', '{"freeOnly":true,"maxAttempts":3,"timeoutMs":30000,"backoffMs":250,"cooldownMs":30000,"retentionDays":30,"weights":{"capability":30,"availability":20,"free":15,"reliability":15,"latency":10,"context":10}}', '2026-12-23');
