import type { Capability, Model, PublicCatalogAdapter } from "../types";

type Entry = {
  id?: unknown; canonical_slug?: unknown; name?: unknown; context_length?: unknown;
  architecture?: { input_modalities?: unknown; output_modalities?: unknown };
  top_provider?: { max_completion_tokens?: unknown };
  supported_parameters?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown };
};
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
function positive(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}
export function normalizeOpenRouter(entry: Entry, reviewedAt: string): Model | null {
  if (typeof entry.id !== "string" || !entry.id || typeof entry.name !== "string") return null;
  const input = strings(entry.architecture?.input_modalities);
  const output = strings(entry.architecture?.output_modalities);
  const parameters = strings(entry.supported_parameters);
  const caps: Capability[] = [];
  if (output.includes("text")) caps.push("text");
  if (input.includes("image")) caps.push("image_understanding");
  if (output.includes("image")) caps.push("image_generation");
  if (input.includes("audio")) caps.push("audio_processing");

  if (input.includes("video")) caps.push("video_understanding");
  if (parameters.includes("reasoning") || parameters.includes("reasoning_effort")) caps.push("reasoning");
  const zero = entry.id.endsWith(":free") && entry.pricing?.prompt === "0" && entry.pricing?.completion === "0";
  return {
    id: "openrouter:" + encodeURIComponent(entry.id), providerId: "openrouter", modelKey: entry.id, name: entry.name,
    version: typeof entry.canonical_slug === "string" ? entry.canonical_slug : null,
    description: "Model listed in the OpenRouter public catalog.", capabilities: caps,
    inputModalities: input, outputModalities: output, contextWindow: positive(entry.context_length),
    maxOutputTokens: positive(entry.top_provider?.max_completion_tokens), streaming: null,
    toolCalling: parameters.length ? parameters.includes("tools") : null,
    structuredOutput: parameters.length ? parameters.includes("structured_outputs") : null,
    availability: "catalog_listed", freeTierStatus: zero ? "free_documented" : "unverified",
    verificationStatus: "documented", verifiedAt: reviewedAt, rateLimits: null,
    sourceUrl: "https://openrouter.ai/api/v1/models"
  };
}
export class OpenRouterCatalog implements PublicCatalogAdapter {
  readonly providerId = "openrouter";
  private fetcher: typeof fetch;
  constructor(fetcher: typeof fetch = fetch) { this.fetcher = fetcher; }
  async listModels(): Promise<Model[]> {
    const response = await this.fetcher("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Public catalog is unavailable.");
    const body = await response.json() as { data?: unknown };
    if (!Array.isArray(body.data)) throw new Error("Public catalog format was unexpected.");
    const date = new Date().toISOString();
    return body.data.filter((item): item is Entry => !!item && typeof item === "object")
      .map(item => normalizeOpenRouter(item, date)).filter((item): item is Model => item !== null);
  }
}