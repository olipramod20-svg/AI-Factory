export const capabilities = ["text", "coding", "reasoning", "mathematics", "research", "image_understanding", "image_generation", "audio_processing", "speech_generation", "video_understanding", "embeddings"] as const;
export const freeStatuses = ["verified_free", "free_documented", "unverified", "paid_only", "temporarily_unavailable", "docs_unavailable"] as const;
export type Capability = typeof capabilities[number];
export type FreeStatus = typeof freeStatuses[number];
export interface Provider {
  id: string; name: string; protocol: string; baseUrl: string | null; docsUrl: string;
  freeTierStatus: FreeStatus; quotaNotes: string; quotaSource: string; paymentRequired: boolean | null;
  regionNotes: string | null; status: "listed" | "retired"; docsReviewedAt: string;
  integrationStatus: "catalog_only" | "planned";
}
export interface Model {
  id: string; providerId: string; modelKey: string; name: string; version: string | null; description: string;
  capabilities: Capability[]; inputModalities: string[]; outputModalities: string[];
  contextWindow: number | null; maxOutputTokens: number | null; streaming: boolean | null;
  toolCalling: boolean | null; structuredOutput: boolean | null; availability: string;
  freeTierStatus: FreeStatus; verificationStatus: string; verifiedAt: string | null;
  rateLimits: string | null; sourceUrl: string;
}
export interface Catalog { providers: Provider[]; models: Model[] }
export interface RegistryResult<T> { data: T; source: "database" | "snapshot" | "public_catalog" }
export interface PublicCatalogAdapter {
  readonly providerId: string;
  listModels(): Promise<Model[]>;
}