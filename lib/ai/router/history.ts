import type { Database, Statement } from "../../db/types";
import { defaultConfig, type ProviderHealth, type QuotaSnapshot, type RouterConfig, type RoutingRecord } from "./types";
import type { RoutingSink } from "./engine";

export interface HistoryFilter { provider?: string; model?: string; category?: string; status?: string; since?: string; limit?: number }
export interface RoutingMetrics {
  total: number; successful: number; failed: number; fallback: number; averageLatencyMs: number | null;
  reportedTokens: number | null; estimatedTokens: number | null;
  modelUsage?: { model: string; provider: string; requests: number }[];
}
export interface HistoryRow {
  id: string; category: string; selected_model: string | null; selected_provider: string | null;
  selection_reason: string | null; status: string; fallback: number; duration_ms: number; created_at: string; attempts: number;
}
export class RoutingHistoryRepository implements RoutingSink {
  constructor(private db: Database, private retentionDays = defaultConfig.retentionDays) {}
  async save(record: RoutingRecord, quota?: QuotaSnapshot) {
    const statements: Statement[] = [
      this.db.prepare("INSERT INTO routing_requests (id,project_id,category,selected_model,selected_provider,selection_reason,status,fallback,duration_ms,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(record.id,record.projectId,record.category,record.selectedModel,record.selectedProvider,record.attempts.at(-1)?.reason ?? null,record.status,Number(record.fallback),record.durationMs,record.createdAt),
      this.db.prepare("INSERT INTO model_usage_records (request_id,input_tokens,output_tokens,total_tokens,source) VALUES (?,?,?,?,?)")
        .bind(record.id,record.usage.inputTokens,record.usage.outputTokens,record.usage.totalTokens,record.usage.source)
    ];
    for (const a of record.attempts) {
      statements.push(this.db.prepare("INSERT INTO routing_attempts (request_id,attempt_number,model_id,provider_id,score,reason,duration_ms,failure) VALUES (?,?,?,?,?,?,?,?)")
        .bind(record.id,a.number,a.modelId,a.providerId,a.score,a.reason,a.durationMs,a.failure));
      if (!["invalid_input","cancelled","context_overflow"].includes(a.failure ?? "")) statements.push(this.db.prepare("INSERT INTO provider_health_records (id,request_id,provider_id,duration_ms,failure,observed_at) VALUES (?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),record.id,a.providerId,a.durationMs,a.failure,record.createdAt));
    }
    if (quota && record.selectedProvider) statements.push(this.db.prepare("INSERT INTO quota_snapshots (id,provider_id,request_id,remaining_requests,remaining_tokens,reset_at,input_tokens,output_tokens,total_tokens,source,observed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),record.selectedProvider,record.id,quota.remainingRequests,quota.remainingTokens,quota.resetAt,quota.inputTokens,quota.outputTokens,quota.totalTokens,quota.source,quota.observedAt));
    const days = Math.max(1, Math.min(3650, Math.floor(this.retentionDays)));
    statements.push(this.db.prepare("DELETE FROM routing_requests WHERE created_at < ?").bind(new Date(Date.now()-days*86400000).toISOString()));
    if (this.db.batch) await this.db.batch(statements);
    else for (const statement of statements) await statement.run();
  }
  async list(filter: HistoryFilter = {}): Promise<HistoryRow[]> {
    const clauses: string[] = []; const values: (string | number | null)[] = [];
    for (const [column,value] of [["selected_provider",filter.provider],["selected_model",filter.model],["category",filter.category],["status",filter.status]] as const) {
      if (value) { clauses.push("r." + column + " = ?"); values.push(value); }
    }
    if (filter.since) { clauses.push("r.created_at >= ?"); values.push(filter.since); }
    values.push(Math.max(1,Math.min(100,filter.limit ?? 50)));
    const sql = "SELECT r.*, (SELECT COUNT(*) FROM routing_attempts a WHERE a.request_id = r.id) AS attempts FROM routing_requests r" +
      (clauses.length ? " WHERE " + clauses.join(" AND ") : "") + " ORDER BY r.created_at DESC LIMIT ?";
    return (await this.db.prepare(sql).bind(...values).all<HistoryRow>()).results;
  }
  async metrics(): Promise<RoutingMetrics> {
    const row = await this.db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(status='success'),0) AS successful, COALESCE(SUM(status='failed'),0) AS failed, COALESCE(SUM(fallback),0) AS fallback, AVG(duration_ms) AS averageLatencyMs FROM routing_requests").first<Omit<RoutingMetrics,"reportedTokens"|"estimatedTokens">>();
    const usage = await this.db.prepare("SELECT SUM(CASE WHEN source='provider' THEN total_tokens END) AS reportedTokens, SUM(CASE WHEN source='estimate' THEN total_tokens END) AS estimatedTokens FROM model_usage_records").first<Pick<RoutingMetrics,"reportedTokens"|"estimatedTokens">>();
    if (!row || !usage) throw new Error("Metrics unavailable.");
    return { ...row, ...usage };
  }
  async health(cooldownMs: number): Promise<Map<string, ProviderHealth>> {
    const rows = (await this.db.prepare("SELECT provider_id, SUM(failure IS NULL) AS successes, SUM(failure IS NOT NULL) AS failures, SUM(failure='timeout') AS timeouts, SUM(failure='rate_limit') AS rateLimits, AVG(duration_ms) AS averageLatencyMs, MAX(CASE WHEN failure IS NULL THEN observed_at END) AS lastSuccessAt, MAX(CASE WHEN failure IS NOT NULL THEN observed_at END) AS lastFailureAt, MAX(CASE WHEN failure IN ('rate_limit','timeout','unavailable','network','service') THEN observed_at END) AS lastTransientAt FROM provider_health_records GROUP BY provider_id").all<{
      provider_id: string; successes: number; failures: number; timeouts: number | null; rateLimits: number | null; averageLatencyMs: number | null; lastSuccessAt: string | null; lastFailureAt: string | null; lastTransientAt: string | null;
    }>()).results;
    return new Map(rows.map(r => [r.provider_id, { connection: "unknown" as const, successes: r.successes, failures: r.failures,
      timeouts: r.timeouts ?? 0, rateLimits: r.rateLimits ?? 0, averageLatencyMs: r.averageLatencyMs,
      lastSuccessAt: r.lastSuccessAt, lastFailureAt: r.lastFailureAt,
      cooldownUntil: r.lastTransientAt && (!r.lastSuccessAt || r.lastTransientAt > r.lastSuccessAt) ? new Date(Date.parse(r.lastTransientAt)+cooldownMs).toISOString() : null }]));
  }
  async modelUsage() { return (await this.db.prepare("SELECT selected_model AS model, selected_provider AS provider, COUNT(*) AS requests FROM routing_requests WHERE selected_model IS NOT NULL GROUP BY selected_model, selected_provider ORDER BY requests DESC LIMIT 100").all<{ model: string; provider: string; requests: number }>()).results; }
  async latestQuotas(): Promise<Map<string, QuotaSnapshot>> {
    const rows = (await this.db.prepare("SELECT * FROM quota_snapshots ORDER BY observed_at DESC").all<{
      provider_id: string; remaining_requests: number | null; remaining_tokens: number | null; reset_at: string | null;
      input_tokens: number | null; output_tokens: number | null; total_tokens: number | null; source: QuotaSnapshot["source"]; observed_at: string;
    }>()).results;
    const map = new Map<string,QuotaSnapshot>();
    for (const r of rows) if (!map.has(r.provider_id)) map.set(r.provider_id, { remainingRequests:r.remaining_requests, remainingTokens:r.remaining_tokens,
      resetAt:r.reset_at,inputTokens:r.input_tokens,outputTokens:r.output_tokens,totalTokens:r.total_tokens,source:r.source,observedAt:r.observed_at });
    return map;
  }
  async config(): Promise<RouterConfig> {
    const row = await this.db.prepare("SELECT configuration FROM routing_configuration WHERE id = 'default'").first<{ configuration: string }>();
    return row ? parseConfig(JSON.parse(row.configuration)) : structuredClone(defaultConfig);
  }
  async pruneBefore(cutoff: string) {
    if (!Number.isFinite(Date.parse(cutoff))) throw new Error("Invalid retention cutoff.");
    await this.db.prepare("DELETE FROM routing_requests WHERE created_at < ?").bind(new Date(cutoff).toISOString()).run();
  }
}
export function parseConfig(value: unknown): RouterConfig {
  if (!value || typeof value !== "object") throw new Error("Invalid routing configuration.");
  const c = value as RouterConfig;
  const ranges = { maxAttempts:[1,10], timeoutMs:[1,120000], backoffMs:[0,5000], cooldownMs:[0,3600000], retentionDays:[1,3650] } as const;
  if (typeof c.freeOnly !== "boolean" || !c.weights) throw new Error("Invalid routing configuration.");
  for (const [key,[min,max]] of Object.entries(ranges)) {
    const n = c[key as keyof typeof ranges];
    if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error("Invalid routing configuration.");
  }
  const keys = Object.keys(defaultConfig.weights) as (keyof RouterConfig["weights"])[];
  if (keys.some(k => !Number.isFinite(c.weights[k]) || c.weights[k] < 0) || !keys.some(k => c.weights[k] > 0)) throw new Error("Invalid routing weights.");
  return c;
}
export function effectiveConfig(config: RouterConfig, freeOnlySetting?: string): RouterConfig {
  return { ...config, freeOnly: freeOnlySetting === "false" ? config.freeOnly : true };
}