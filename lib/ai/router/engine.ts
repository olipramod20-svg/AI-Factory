import { classify } from "./classifier";
import { selectCandidates, type RoutingContext } from "./selection";
import { estimatedUsage, normalizeUsage, unknownUsage } from "./quota";
import { defaultConfig, ProviderFailure, type FailureCategory, type ProviderResult, type QuotaSnapshot, type RouterConfig, type RoutingRecord, type TaskRequest } from "./types";

export interface RoutingSink { save(record: RoutingRecord, quota?: QuotaSnapshot): Promise<void> }
export interface ExecutionResult {
  record: RoutingRecord; result: ProviderResult | null; historyStored: boolean; explanation: string;
}
const transient = new Set<FailureCategory>(["rate_limit","timeout","unavailable","network","service","model_unavailable"]);
export function mayFallback(error: ProviderFailure) {
  return transient.has(error.category) || error.category === "context_overflow" && error.retrySafe;
}
function validOutput(output: ProviderResult) {
  if (output.mode === "text") return typeof output.output === "string";
  if (output.mode === "stream") return output.output instanceof ReadableStream;
  if (output.mode === "structured") return !!output.output && typeof output.output === "object" && !Array.isArray(output.output);
  return Array.isArray(output.output);
}
function failure(error: unknown): ProviderFailure {
  return error instanceof ProviderFailure ? error : new ProviderFailure("permanent");
}
async function invokeWithTimeout(run: (signal: AbortSignal) => Promise<ProviderResult>, ms: number, parent?: AbortSignal) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  const stop = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new ProviderFailure("timeout")); }, ms);
    cancel = () => { controller.abort(); reject(new ProviderFailure("cancelled")); };
    if (parent?.aborted) cancel();
    else parent?.addEventListener("abort", cancel, { once: true });
  });
  try { return await Promise.race([stop, Promise.resolve().then(() => {
    if (controller.signal.aborted) throw new ProviderFailure("cancelled");
    return run(controller.signal);
  })]); }
  finally { if (timer) clearTimeout(timer); if (cancel) parent?.removeEventListener("abort", cancel); }
}
function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new ProviderFailure("cancelled"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener("abort", cancel); resolve(); }, ms);
    function cancel() { clearTimeout(timer); reject(new ProviderFailure("cancelled")); }
    signal?.addEventListener("abort", cancel, { once: true });
  });
}
export async function executeRoute(request: TaskRequest, context: RoutingContext,
  config: RouterConfig = defaultConfig, options: { signal?: AbortSignal; sink?: RoutingSink; projectId?: string } = {}): Promise<ExecutionResult> {
  const started = Date.now();
  const task = classify(request);
  const record: RoutingRecord = { id: crypto.randomUUID(), projectId: options.projectId ?? null, category: task.category,
    selectedModel: null, selectedProvider: null, status: "unavailable", attempts: [], fallback: false,
    durationMs: 0, usage: { ...unknownUsage }, createdAt: new Date(started).toISOString() };
  const excluded = new Set<string>();
  const health = new Map(context.health);
  const routing = { ...context, health };
  let result: ProviderResult | null = null;
  let quota: QuotaSnapshot | undefined;
  let explanation = "No compatible, connected model is available.";
  let minContext = 0;
  const maxAttempts = request.allowFallback === false ? 1 : Math.max(1, Math.min(10, Math.floor(config.maxAttempts)));
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) { record.status = "cancelled"; explanation = "Request cancelled."; break; }
    const candidate = selectCandidates(request, task, routing, config, Date.now(), excluded)
      .find(c => c.eligible && (c.model.contextWindow ?? 0) > minContext);
    if (!candidate) break;
    const model = candidate.model;
    const adapter = context.adapters.get(model.providerId)!;
    excluded.add(model.id);
    record.selectedModel = model.id; record.selectedProvider = model.providerId;
    record.fallback = attempt > 1;
    const at = Date.now();
    const reason = "Matched required capabilities, modalities, context and availability.";
    try {
      const output = await invokeWithTimeout(signal => adapter.invoke(model, request, signal), Math.max(1, config.timeoutMs), options.signal);
      if (output.mode !== task.mode || !validOutput(output)) throw new ProviderFailure("service");
      const reported = normalizeUsage(output.usage);
      result = { ...output, usage: reported.source === "unknown" ? estimatedUsage(request.task.length, typeof output.output === "string" ? output.output.length : undefined) : reported };
      quota = output.quota;
      record.usage = result.usage;
      record.attempts.push({ number: attempt, modelId: model.id, providerId: model.providerId, score: candidate.score,
        reason, durationMs: Date.now()-at, failure: null });
      record.status = "success"; explanation = "A compatible model completed the request.";
      break;
    } catch (e) {
      const err = failure(e);
      record.attempts.push({ number: attempt, modelId: model.id, providerId: model.providerId, score: candidate.score,
        reason, durationMs: Date.now()-at, failure: err.category });
      record.status = err.category === "cancelled" ? "cancelled" : "failed";
      explanation = "Provider attempt failed: " + err.category + ".";
      const prior = health.get(model.providerId);
      if (prior) {
        const cool = ["rate_limit","timeout","unavailable","network","service"].includes(err.category);
        health.set(model.providerId, { ...prior, failures: prior.failures + 1,
          timeouts: prior.timeouts + Number(err.category === "timeout"), rateLimits: prior.rateLimits + Number(err.category === "rate_limit"),
          connection: err.category === "authentication" ? "disconnected" : prior.connection,
          cooldownUntil: cool ? new Date(Date.now()+Math.max(0,config.cooldownMs)).toISOString() : prior.cooldownUntil });
      }
      if (!mayFallback(err) || request.allowFallback === false || attempt >= maxAttempts) break;
      if (err.category === "context_overflow") minContext = model.contextWindow ?? 0;
      try { await delay(Math.min(5000, Math.max(0, config.backoffMs) * 2 ** (attempt-1)), options.signal); }
      catch { record.status = "cancelled"; explanation = "Request cancelled."; break; }
    }
  }
  record.durationMs = Date.now()-started;
  let historyStored = false;
  if (options.sink) {
    try { await options.sink.save(record, quota); historyStored = true; } catch { /* Report persistence failure to the caller. */ }
  }
  return { record, result, historyStored, explanation };
}