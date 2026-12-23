import type { QuotaSnapshot, Usage } from "./types";

export const unknownUsage: Usage = { inputTokens: null, outputTokens: null, totalTokens: null, source: "unknown" };
const count = (n: unknown): number | null => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
export function normalizeUsage(value?: Partial<Usage>): Usage {
  if (!value || value.source !== "provider" && value.source !== "estimate") return { ...unknownUsage };
  const inputTokens = count(value.inputTokens);
  const outputTokens = count(value.outputTokens);
  const totalTokens = count(value.totalTokens) ?? (inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null);
  return { inputTokens, outputTokens, totalTokens, source: value.source };
}
export function unknownQuota(now = new Date().toISOString()): QuotaSnapshot {
  return { remainingRequests: null, remainingTokens: null, resetAt: null, inputTokens: null, outputTokens: null,
    totalTokens: null, source: "unknown", observedAt: now };
}
export function reportedQuota(values: Partial<QuotaSnapshot>, now = new Date().toISOString()): QuotaSnapshot {
  const resetAt = typeof values.resetAt === "string" && Number.isFinite(Date.parse(values.resetAt)) ? values.resetAt : null;
  return { remainingRequests: count(values.remainingRequests), remainingTokens: count(values.remainingTokens),
    resetAt, inputTokens: count(values.inputTokens), outputTokens: count(values.outputTokens),
    totalTokens: count(values.totalTokens), source: "provider", observedAt: now };
}
export function estimatedUsage(inputCharacters: number, outputCharacters?: number): Usage {
  const inputTokens = Math.ceil(Math.max(0,inputCharacters) / 4);
  const outputTokens = outputCharacters === undefined ? null : Math.ceil(Math.max(0,outputCharacters) / 4);
  return { inputTokens, outputTokens, totalTokens: outputTokens === null ? null : inputTokens + outputTokens, source: "estimate" };
}