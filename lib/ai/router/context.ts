import type { Bindings } from "../../db/types";
import { RegistryRepository } from "../registry";
import { RoutingHistoryRepository, effectiveConfig } from "./history";
import { defaultConfig } from "./types";
import type { RoutingContext } from "./selection";
import type { InferenceAdapter } from "./types";
import { WorkersAiAdapter } from "../providers/workers-ai";

export async function routingContext(bindings: Bindings, supplied?: ReadonlyMap<string, InferenceAdapter>) {
  const adapters = supplied ?? new Map<string,InferenceAdapter>(
    bindings.AI && bindings.WORKERS_AI_FREE_PLAN === "confirmed" ? [["cloudflare",new WorkersAiAdapter(bindings.AI)]] : []
  );
  const registry = new RegistryRepository(bindings.DB);
  const history = bindings.DB ? new RoutingHistoryRepository(bindings.DB) : null;
  const config = effectiveConfig(history ? await history.config() : defaultConfig, bindings.FREE_ONLY_MODE);
  const health = history ? await history.health(config.cooldownMs) : new Map();
  for (const providerId of adapters.keys()) {
    const prior = health.get(providerId);
    health.set(providerId, { successes: 0, failures: 0, timeouts: 0, rateLimits: 0, averageLatencyMs: null,
      lastSuccessAt: null, lastFailureAt: null, cooldownUntil: null, ...prior, connection: "connected" });
  }
  const context: RoutingContext = { models: await registry.models(), adapters, health,
    quotas: history ? await history.latestQuotas() : new Map() };
  return { context, config };
}
