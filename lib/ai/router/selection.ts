import type { Model } from "../types";
import type { Candidate, InferenceAdapter, ProviderHealth, QuotaSnapshot, RouterConfig, TaskRequest, Classification } from "./types";
export interface RoutingContext {
  models: Model[]; adapters: ReadonlyMap<string, InferenceAdapter>;
  health: ReadonlyMap<string, ProviderHealth>; quotas: ReadonlyMap<string, QuotaSnapshot>;
}
export function effectiveFreeOnly(config: RouterConfig, request: TaskRequest) {
  return config.freeOnly || request.freeOnly === true;
}
export function selectCandidates(request: TaskRequest, task: Classification, context: RoutingContext,
  config: RouterConfig, now = Date.now(), excluded: ReadonlySet<string> = new Set()): Candidate[] {
  const weights = config.weights;
  const total = Object.values(weights).reduce((a,b) => a + Math.max(0,b), 0) || 1;
  return context.models.map(model => {
    const health = context.health.get(model.providerId);
    const adapter = context.adapters.get(model.providerId);
    const quota = context.quotas.get(model.providerId);
    const reasons: string[] = [];
    if (excluded.has(model.id)) reasons.push("Previously attempted");
    if (!adapter || health?.connection !== "connected") reasons.push("Provider is not connected");
    if (health?.cooldownUntil && Date.parse(health.cooldownUntil) > now) reasons.push("Provider is cooling down");
    if (model.availability !== "available") reasons.push("Model availability is not verified");
    if (model.verificationStatus !== "verified") reasons.push("Model is not verified");
    if (!task.capabilities.every(c => model.capabilities.includes(c))) reasons.push("Required capabilities are missing");
    if (!task.inputModalities.every(m => model.inputModalities.includes(m)) || !task.outputModalities.every(m => model.outputModalities.includes(m))) reasons.push("Modality mismatch");
    if (!adapter?.modes.includes(task.mode) || (task.mode === "stream" && model.streaming !== true) ||
      (task.mode === "tools" && model.toolCalling !== true) || (task.mode === "structured" && model.structuredOutput !== true)) reasons.push("Execution mode is unsupported");
    const requiredTokens = task.inputTokens + task.maxOutputTokens;
    if (model.contextWindow === null || model.contextWindow < requiredTokens) reasons.push("Insufficient or unknown context window");
    if (model.maxOutputTokens !== null && model.maxOutputTokens < task.maxOutputTokens) reasons.push("Output limit exceeded");
    if (request.maxOutputTokens && model.maxOutputTokens === null) reasons.push("Output limit is unknown");
    if (effectiveFreeOnly(config, request) && model.freeTierStatus !== "verified_free") reasons.push("Free access is not verified");
    const currentQuota = quota && (!quota.resetAt || Date.parse(quota.resetAt) > now) ? quota : undefined;
    if (currentQuota?.source === "provider" && ((currentQuota.remainingRequests !== null && currentQuota.remainingRequests < 1) ||
      (currentQuota.remainingTokens !== null && currentQuota.remainingTokens < requiredTokens))) reasons.push("Reported quota is insufficient");
    if (request.maxLatencyMs && (health?.averageLatencyMs == null || health.averageLatencyMs > request.maxLatencyMs)) reasons.push("Latency requirement is not met");
    const observations = (health?.successes ?? 0) + (health?.failures ?? 0);
    const fractions: RouterConfig["weights"] = {
      capability: 1, availability: model.availability === "available" ? 1 : 0,
      free: model.freeTierStatus === "verified_free" ? 1 : 0,
      reliability: observations ? (health?.successes ?? 0) / observations : 0.5,
      latency: health?.averageLatencyMs != null ? Math.min(1, 5000 / Math.max(1,health.averageLatencyMs)) : 0.5,
      context: model.contextWindow ? Math.min(1, model.contextWindow / Math.max(1, requiredTokens * 2)) : 0
    };
    const breakdown = Object.fromEntries(Object.entries(fractions).map(([key,value]) =>
      [key, Math.round(value * Math.max(0, weights[key as keyof typeof weights]) / total * 10000) / 100])) as Candidate["breakdown"];
    const score = Math.round(Object.values(breakdown).reduce((a,b) => a+b,0)*100)/100;
    return { model, eligible: reasons.length === 0, reasons, score, breakdown };
  }).sort((a,b) => Number(b.eligible)-Number(a.eligible) || b.score-a.score ||
    Number(b.model.providerId === request.preferredProvider)-Number(a.model.providerId === request.preferredProvider) ||
    a.model.id.localeCompare(b.model.id));
}