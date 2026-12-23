import type { Capability, Model } from "../types";

export const taskCategories = ["conversation","coding","architecture","debugging","mathematics","reasoning","research","summarization","documents","image_understanding","image_generation","audio_processing","speech_generation","video_understanding","embeddings"] as const;
export type TaskCategory = typeof taskCategories[number];
export const modalities = ["text","image","audio","video","embedding"] as const;
export type Modality = typeof modalities[number];
export const modes = ["text","stream","structured","tools","multimodal"] as const;
export type Mode = typeof modes[number];
export interface TaskRequest {
  task: string; category?: TaskCategory; requiredCapabilities?: Capability[];
  inputModalities?: Modality[]; outputModalities?: Modality[]; inputTokens?: number;
  maxOutputTokens?: number; maxLatencyMs?: number; preferredProvider?: string;
  freeOnly?: boolean; allowFallback?: boolean; mode?: Mode;
}
export interface Classification {
  category: TaskCategory; capabilities: Capability[]; inputModalities: Modality[];
  outputModalities: Modality[]; inputTokens: number; tokenSource: "provided" | "estimated";
  maxOutputTokens: number; complexity: "simple" | "standard" | "complex"; mode: Mode;
}
export interface QuotaSnapshot {
  remainingRequests: number | null; remainingTokens: number | null; resetAt: string | null;
  inputTokens: number | null; outputTokens: number | null; totalTokens: number | null;
  source: "provider" | "estimate" | "unknown"; observedAt: string;
}
export interface ProviderHealth {
  connection: "connected" | "disconnected" | "unknown";
  successes: number; failures: number; timeouts: number; rateLimits: number;
  averageLatencyMs: number | null; lastSuccessAt: string | null; lastFailureAt: string | null;
  cooldownUntil: string | null;
}
export interface RouterConfig {
  freeOnly: boolean; maxAttempts: number; timeoutMs: number; backoffMs: number; cooldownMs: number; retentionDays: number;
  weights: Record<"capability" | "availability" | "free" | "reliability" | "latency" | "context", number>;
}
export const defaultConfig: RouterConfig = {
  freeOnly: true, maxAttempts: 3, timeoutMs: 30000, backoffMs: 250, cooldownMs: 30000, retentionDays: 30,
  weights: { capability: 30, availability: 20, free: 15, reliability: 15, latency: 10, context: 10 }
};
export interface Candidate {
  model: Model; eligible: boolean; reasons: string[]; score: number;
  breakdown: Record<keyof RouterConfig["weights"], number>;
}
export interface Usage {
  inputTokens: number | null; outputTokens: number | null; totalTokens: number | null;
  source: "provider" | "estimate" | "unknown";
}
export type FailureCategory = "rate_limit" | "timeout" | "unavailable" | "network" | "service" | "model_unavailable" | "invalid_input" | "authentication" | "context_overflow" | "permanent" | "cancelled";
export class ProviderFailure extends Error {
  readonly category: FailureCategory;
  readonly retrySafe: boolean;
  constructor(category: FailureCategory, retrySafe = false) {
    super(category); this.name = "ProviderFailure"; this.category = category; this.retrySafe = retrySafe;
  }
}
export interface ProviderResult { mode: Mode; output: unknown; usage: Usage; quota?: QuotaSnapshot }
export interface InferenceAdapter {
  readonly providerId: string; readonly modes: readonly Mode[];
  invoke(model: Model, request: TaskRequest, signal: AbortSignal): Promise<ProviderResult>;
}
export interface RoutingAttempt {
  number: number; modelId: string; providerId: string; score: number; reason: string;
  durationMs: number; failure: FailureCategory | null;
}
export interface RoutingRecord {
  id: string; projectId: string | null; category: TaskCategory; selectedModel: string | null;
  selectedProvider: string | null; status: "success" | "failed" | "unavailable" | "cancelled";
  attempts: RoutingAttempt[]; fallback: boolean; durationMs: number; usage: Usage; createdAt: string;
}