ALTER TABLE ai_providers ADD COLUMN registry_metadata TEXT CHECK(registry_metadata IS NULL OR json_valid(registry_metadata));
ALTER TABLE ai_providers ADD COLUMN integration_status TEXT NOT NULL DEFAULT 'planned';
ALTER TABLE ai_models ADD COLUMN registry_metadata TEXT CHECK(registry_metadata IS NULL OR json_valid(registry_metadata));
ALTER TABLE ai_models ADD COLUMN model_key TEXT;
ALTER TABLE ai_models ADD COLUMN free_tier_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE ai_models ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE ai_models ADD COLUMN context_window INTEGER;
ALTER TABLE ai_models ADD COLUMN max_output_tokens INTEGER;
CREATE UNIQUE INDEX models_provider_key_idx ON ai_models(provider_id, model_key) WHERE model_key IS NOT NULL;
CREATE INDEX models_registry_status_idx ON ai_models(free_tier_status, verification_status);
CREATE TABLE provider_capabilities (
  provider_id TEXT NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
  capability TEXT NOT NULL, source_url TEXT NOT NULL, reviewed_at TEXT NOT NULL,
  PRIMARY KEY(provider_id, capability)
);
CREATE TABLE provider_quota_status (
  provider_id TEXT PRIMARY KEY REFERENCES ai_providers(id) ON DELETE CASCADE,
  status TEXT NOT NULL, notes TEXT NOT NULL, source_url TEXT NOT NULL,
  payment_required INTEGER CHECK(payment_required IS NULL OR payment_required IN (0,1)),
  region_notes TEXT, reviewed_at TEXT NOT NULL
);
CREATE TABLE provider_verification_logs (
  id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
  scope TEXT NOT NULL, result TEXT NOT NULL, checked_at TEXT NOT NULL, elapsed_ms INTEGER
);
CREATE INDEX verification_provider_date_idx ON provider_verification_logs(provider_id, checked_at DESC);
CREATE TABLE model_capability_tests (
  id TEXT PRIMARY KEY, model_id TEXT NOT NULL REFERENCES ai_models(id) ON DELETE CASCADE,
  capability TEXT NOT NULL, result TEXT NOT NULL, checked_at TEXT NOT NULL, source_url TEXT
);
CREATE INDEX model_tests_date_idx ON model_capability_tests(model_id, checked_at DESC);
