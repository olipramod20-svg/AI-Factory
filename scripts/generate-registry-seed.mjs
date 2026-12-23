import { readFileSync, writeFileSync } from "node:fs";
const { providers, models } = JSON.parse(readFileSync("lib/ai/catalog.json", "utf8"));
const quote = value => value === null || value === undefined ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
const json = value => quote(JSON.stringify(value));
const statements = ["-- Snapshot of the reviewed catalog. Existing rows are preserved."];
for (const p of providers) {
  const date = quote(p.docsReviewedAt);
  statements.push("INSERT OR IGNORE INTO ai_providers (id, provider_name, provider_type, enabled, created_at, updated_at, integration_status, registry_metadata) VALUES (" +
    [quote(p.id),quote(p.name),quote(p.protocol),"0",date,date,quote(p.integrationStatus),json(p)].join(",") + ");");
  statements.push("INSERT OR IGNORE INTO provider_quota_status (provider_id, status, notes, source_url, payment_required, region_notes, reviewed_at) VALUES (" +
    [quote(p.id),quote(p.freeTierStatus),quote(p.quotaNotes),quote(p.quotaSource),p.paymentRequired === null ? "NULL" : p.paymentRequired ? "1" : "0",quote(p.regionNotes),date].join(",") + ");");
}
for (const m of models) {
  const date = quote(m.verifiedAt ?? "2026-12-23");
  statements.push("INSERT OR IGNORE INTO ai_models (id, provider_id, model_name, capabilities, access_type, enabled, health_status, created_at, updated_at, model_key, free_tier_status, verification_status, context_window, max_output_tokens, registry_metadata) VALUES (" +
    [quote(m.id),quote(m.providerId),quote(m.name),json(m.capabilities),"'catalog'", "0","'unknown'",date,date,quote(m.modelKey),quote(m.freeTierStatus),quote(m.verificationStatus),m.contextWindow ?? "NULL",m.maxOutputTokens ?? "NULL",json(m)].join(",") + ");");
  for (const cap of m.capabilities) {
    statements.push("INSERT OR IGNORE INTO provider_capabilities (provider_id, capability, source_url, reviewed_at) VALUES (" +
      [quote(m.providerId),quote(cap),quote(m.sourceUrl),date].join(",") + ");");
  }
}
writeFileSync("migrations/0003_registry_seed.sql", statements.join("\n") + "\n");
