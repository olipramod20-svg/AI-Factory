import type { Model } from "../types";
import { ProviderFailure, type InferenceAdapter, type TaskRequest, type ProviderResult } from "../router/types";
export const workersModelKey = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export interface WorkersAiBinding {
  run(model: string, input: { messages: {role:string;content:string}[]; max_tokens:number; response_format?: {type:"json_object"} }): Promise<unknown>;
}
export class WorkersAiAdapter implements InferenceAdapter {
  readonly providerId = "cloudflare";
  readonly modes = ["text","structured"] as const;
  constructor(private binding: WorkersAiBinding) {}
  async invoke(model: Model, request: TaskRequest, signal: AbortSignal): Promise<ProviderResult> {
    if (model.modelKey !== workersModelKey || model.providerId !== this.providerId) throw new ProviderFailure("model_unavailable");
    if (signal.aborted) throw new ProviderFailure("cancelled");
    try {
      const response = await this.binding.run(model.modelKey, {
        messages:[{role:"user",content:request.task}], max_tokens:request.maxOutputTokens ?? 1024,
        ...(request.mode === "structured" ? {response_format:{type:"json_object" as const}} : {})
      }) as {response?:unknown;usage?:{prompt_tokens?:number;completion_tokens?:number;total_tokens?:number}};
      if (signal.aborted) throw new ProviderFailure("cancelled");
      let output = response.response;
      if (request.mode === "structured" && typeof output === "string") {
        try { output = JSON.parse(output); } catch { throw new ProviderFailure("service"); }
      }
      const u = response.usage;
      const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
      return { mode:request.mode === "structured" ? "structured" : "text", output,
        usage:{inputTokens:number(u?.prompt_tokens),outputTokens:number(u?.completion_tokens),
          totalTokens:number(u?.total_tokens),source:u ? "provider" : "unknown"} };
    } catch (e) {
      if (e instanceof ProviderFailure) throw e;
      const code = (e as {status?:number})?.status;
      throw new ProviderFailure(code === 429 ? "rate_limit" : "service");
    }
  }
}
