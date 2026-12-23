import type { Bindings } from "../../db/types";
import { routingContext } from "./context";
import { classify, validateTask } from "./classifier";
import { readTaskJson } from "./request";
import { executeRoute } from "./engine";
import { effectiveConfig, RoutingHistoryRepository, type HistoryFilter } from "./history";
import { selectCandidates } from "./selection";
import { defaultConfig, taskCategories } from "./types";

const reply = (data: unknown, status = 200) => Response.json(data, { status });
const fail = (code: string, message: string, status: number) => reply({ error: { code, message } }, status);
export async function handleRouterApi(request: Request, path: string[], bindings: Bindings): Promise<Response> {
  const operation = path[1];
  if (path.length !== 2) return fail("NOT_FOUND", "Endpoint not found.", 404);
  try {
    if (operation === "preview" || operation === "execute") {
      if (request.method !== "POST") return fail("METHOD_NOT_ALLOWED", "Method not supported.", 405);
      let task;
      try { task = validateTask(await readTaskJson(request)); }
      catch (e) { return fail("VALIDATION", e instanceof Error ? e.message : "Invalid task.", 400); }
      const { context: ctx, config } = await routingContext(bindings);
      if (operation === "preview") {
        const classification = classify(task);
        const candidates = selectCandidates(task, classification, ctx, config);
        return reply({ data: { classification, freeOnly: config.freeOnly || task.freeOnly === true,
          candidates: candidates.map(c => ({ modelId: c.model.id, providerId: c.model.providerId,
            eligible: c.eligible, score: c.score, breakdown: c.breakdown, reasons: c.reasons })) } });
      }
      const execution = await executeRoute(task, ctx, config, { signal: request.signal,
        sink: bindings.DB ? new RoutingHistoryRepository(bindings.DB) : undefined });
      if (execution.result) return reply({ data: { output: execution.result.output, mode: execution.result.mode,
        usage: execution.result.usage, record: execution.record, historyStored: execution.historyStored } });
      return reply({ error: { code: "NO_COMPATIBLE_MODEL", message: execution.explanation },
        data: { requestId: execution.record.id, status: execution.record.status, freeOnly: config.freeOnly || task.freeOnly === true } }, 503);
    }
    if (operation === "config" && request.method === "PATCH") return fail("NOT_IMPLEMENTED", "Routing configuration changes are not available through this API.", 501);
    if (request.method !== "GET") return fail("METHOD_NOT_ALLOWED", "Method not supported.", 405);
    const history = bindings.DB ? new RoutingHistoryRepository(bindings.DB) : null;
    if (operation === "config") return reply({ data: effectiveConfig(history ? await history.config() : defaultConfig, bindings.FREE_ONLY_MODE) });
    if (operation === "status") {
      const { context: ctx, config } = await routingContext(bindings);
      const health = [...ctx.health.entries()].map(([providerId, observation]) => ({ providerId, ...observation }));
      return reply({ data: { freeOnly: config.freeOnly, inferenceAdapters: ctx.adapters.size, availableProviders: ctx.adapters.size,
        coolingDownProviders: health.filter(h => h.cooldownUntil && Date.parse(h.cooldownUntil) > Date.now()).length, health,
        storage: history ? "configured" : "unconfigured" } });
    }
    if (operation !== "history" && operation !== "metrics") return fail("NOT_FOUND", "Endpoint not found.", 404);
    if (!history) return fail("STORAGE_UNAVAILABLE", "Routing history requires D1.", 503);
    if (operation === "metrics") return reply({ data: { ...await history.metrics(), modelUsage: await history.modelUsage() } });
    const params = new URL(request.url).searchParams;
    const filter: HistoryFilter = {};
    for (const key of ["provider","model","category","status","since"] as const) {
      const value = params.get(key);
      if (value && value.length > 200) return fail("VALIDATION", "Invalid history filter.", 400);
      if (value) filter[key] = value;
    }
    if (filter.category && !taskCategories.some(c => c === filter.category)) return fail("VALIDATION", "Unknown task category.", 400);
    if (filter.status && !["success","failed","unavailable","cancelled"].includes(filter.status)) return fail("VALIDATION", "Unknown status.", 400);
    if (filter.since) {
      if (!Number.isFinite(Date.parse(filter.since))) return fail("VALIDATION", "Invalid date.", 400);
      filter.since = new Date(filter.since).toISOString();
    }
    const limit = params.get("limit");
    if (limit !== null) {
      const n = Number(limit);
      if (!Number.isSafeInteger(n) || n < 1 || n > 100) return fail("VALIDATION", "Limit must be 1–100.", 400);
      filter.limit = n;
    }
    return reply({ data: await history.list(filter) });
  } catch { return fail("ROUTER_UNAVAILABLE", "Routing storage or configuration is unavailable.", 503); }
}
