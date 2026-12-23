import { capabilities, type Capability } from "../types";
import { modalities, modes, taskCategories, type Classification, type Modality, type TaskCategory, type TaskRequest } from "./types";

const rules: [TaskCategory, RegExp, Capability[]][] = [
  ["image_generation", /\b(generate|create|draw|render)\b.*\b(image|picture|illustration|artwork)\b/i, ["image_generation"]],
  ["image_understanding", /\b(analy[sz]e|describe|inspect)\b.*\b(image|photo|picture)\b/i, ["image_understanding"]],
  ["speech_generation", /\b(text.to speech|synthesize speech|voiceover)\b/i, ["speech_generation"]],
  ["audio_processing", /\b(transcribe|transcription|audio analysis)\b/i, ["audio_processing"]],
  ["video_understanding", /\b(analy[sz]e|summarize|describe)\b.*\bvideo\b/i, ["video_understanding"]],
  ["embeddings", /\b(embeddings?|vectorize)\b/i, ["embeddings"]],
  ["debugging", /\b(debug|debugging|fix a bug|stack trace)\b/i, ["coding"]],
  ["architecture", /\b(software architecture|system design|architect a)\b/i, ["coding", "reasoning"]],
  ["coding", /\b(code|coding|programming|react|typescript|javascript|python|implement|website|software)\b/i, ["coding"]],
  ["mathematics", /\b(math|mathematics|equation|integral|calculus)\b/i, ["mathematics"]],
  ["reasoning", /\b(logical reasoning|reason through|logic puzzle)\b/i, ["reasoning"]],
  ["research", /\b(research|literature review|investigate)\b/i, ["research"]],
  ["summarization", /\b(summarize|summarise|summary)\b/i, []],
  ["documents", /\b(write a report|draft a document|document creation)\b/i, []]
];
const categoryCaps: Partial<Record<TaskCategory, Capability[]>> = {
  coding:["coding"], architecture:["coding","reasoning"], debugging:["coding"], mathematics:["mathematics"],
  reasoning:["reasoning"], research:["research"], image_understanding:["image_understanding"],
  image_generation:["image_generation"], audio_processing:["audio_processing"], speech_generation:["speech_generation"],
  video_understanding:["video_understanding"], embeddings:["embeddings"]
};
const inputFor: Partial<Record<TaskCategory, Modality>> = { image_understanding:"image", audio_processing:"audio", video_understanding:"video" };
const outputFor: Partial<Record<TaskCategory, Modality>> = { image_generation:"image", speech_generation:"audio", embeddings:"embedding" };
function integer(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= max;
}
export function validateTask(value: unknown): TaskRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Provide a task object.");
  const v = value as Record<string, unknown>;
  if (typeof v.task !== "string" || !v.task.trim() || v.task.length > 8000) throw new Error("Task must contain 1–8000 characters.");
  if (v.category !== undefined && !taskCategories.some(c => c === v.category)) throw new Error("Unknown task category.");
  if (v.requiredCapabilities !== undefined && (!Array.isArray(v.requiredCapabilities) || !v.requiredCapabilities.every(c => capabilities.some(k => k === c)))) throw new Error("Unknown capability.");
  for (const key of ["inputModalities","outputModalities"] as const) {
    const list = v[key];
    if (list !== undefined && (!Array.isArray(list) || !list.length || !list.every(m => modalities.some(k => k === m)))) throw new Error("Unknown modality.");
  }
  if (v.mode !== undefined && !modes.some(m => m === v.mode)) throw new Error("Unknown execution mode.");
  for (const [key, max] of [["inputTokens", 10000000],["maxOutputTokens",1000000],["maxLatencyMs",600000]] as const) {
    if (v[key] !== undefined && !integer(v[key], max)) throw new Error("Invalid " + key + ".");
  }
  for (const key of ["freeOnly","allowFallback"] as const) if (v[key] !== undefined && typeof v[key] !== "boolean") throw new Error("Invalid " + key + ".");
  if (v.preferredProvider !== undefined && (typeof v.preferredProvider !== "string" || v.preferredProvider.length > 100)) throw new Error("Invalid provider preference.");
  return { ...v, task: v.task.trim() } as unknown as TaskRequest;
}
export function classify(request: TaskRequest): Classification {
  const match = rules.find(([, pattern]) => pattern.test(request.task));
  const category = request.category ?? match?.[0] ?? "conversation";
  const required = [...new Set<Capability>(["text", ...(categoryCaps[category] ?? []), ...(request.requiredCapabilities ?? [])])];
  if (["image_generation","speech_generation","embeddings"].includes(category) && !(request.requiredCapabilities ?? []).includes("text")) {
    const index = required.indexOf("text"); if (index >= 0) required.splice(index, 1);
  }
  const tokens = request.inputTokens ?? Math.max(1, Math.ceil(request.task.length / 4));
  const input = [...new Set<Modality>([inputFor[category] ?? "text", ...(request.inputModalities ?? [])])];
  const output = [...new Set<Modality>([outputFor[category] ?? "text", ...(request.outputModalities ?? [])])];
  return { category, capabilities: required, inputModalities: input, outputModalities: output,
    inputTokens: tokens, tokenSource: request.inputTokens ? "provided" : "estimated",
    maxOutputTokens: request.maxOutputTokens ?? 1024,
    complexity: tokens > 4000 || category === "architecture" ? "complex" : tokens < 100 ? "simple" : "standard",
    mode: request.mode ?? (input.some(m => m !== "text") || output.some(m => m !== "text") ? "multimodal" : "text") };
}