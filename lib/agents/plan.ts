import { isAgent, type AgentId } from "./profiles";

export interface PlanTask { key: string; title: string; description: string; agent: AgentId; dependsOn: string[] }
export interface Limits { maxTasks: number; concurrency: number; maxCalls: number; maxRetries: number; durationMs: number; contextChars: number; artifactChars: number; maxMessages: number }
export const defaultLimits: Limits = { maxTasks: 16, concurrency: 3, maxCalls: 3, maxRetries: 2,
  durationMs: 3600000, contextChars: 6000, artifactChars: 16000, maxMessages: 250 };
export function validateLimits(value: unknown): Limits {
  if (value === undefined) return { ...defaultLimits };
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid workflow limits.");
  const input = value as Record<string,unknown>, result = { ...defaultLimits };
  for (const key of Object.keys(defaultLimits) as (keyof Limits)[]) {
    if (input[key] === undefined) continue;
    const n = input[key], min = key === "maxRetries" ? 0 : key === "maxTasks" ? 2 : 1;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < min || n > defaultLimits[key]) throw new Error("Invalid limit: " + key);
    result[key] = n;
  }
  return result;
}
export function validatePlan(value: unknown, maxTasks: number): PlanTask[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as {tasks?: unknown}).tasks)) throw new Error("Plan must contain tasks.");
  const input = (value as {tasks: unknown[]}).tasks;
  if (!input.length || input.length > maxTasks) throw new Error("Task count exceeds the workflow limit.");
  const tasks: PlanTask[] = input.map(item => {
    if (!item || typeof item !== "object") throw new Error("Invalid task.");
    const t = item as Record<string,unknown>;
    if (typeof t.key !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(t.key) ||
      typeof t.title !== "string" || !t.title.trim() || t.title.length > 120 ||
      typeof t.description !== "string" || !t.description.trim() || t.description.length > 2000 ||
      !isAgent(t.agent) || t.agent === "planner" || t.agent === "manager" ||
      !Array.isArray(t.dependsOn) || t.dependsOn.length > 4 || !t.dependsOn.every(d => typeof d === "string")) throw new Error("Invalid task fields.");
    return { key:t.key, title:t.title.trim(), description:t.description.trim(), agent:t.agent, dependsOn:[...new Set(t.dependsOn)] as string[] };
  });
  const byKey = new Map(tasks.map(t => [t.key,t]));
  if (byKey.size !== tasks.length) throw new Error("Duplicate task key.");
  const visiting = new Set<string>(), done = new Set<string>();
  function visit(key: string) {
    if (done.has(key)) return;
    if (visiting.has(key)) throw new Error("Circular task dependency.");
    const t = byKey.get(key);
    if (!t) throw new Error("Unknown task dependency.");
    visiting.add(key); t.dependsOn.forEach(visit); visiting.delete(key); done.add(key);
  }
  tasks.forEach(t => visit(t.key));
  return tasks;
}
export function selectContext(request: string, artifacts: string[], maxChars: number) {
  const head = ("Request: " + request).slice(0, Math.max(0, Math.floor(maxChars * 0.35)));
  let result = head;
  for (const artifact of artifacts) {
    const remaining = maxChars - result.length;
    if (remaining < 20) break;
    result += ("\nDependency artifact: " + artifact).slice(0, remaining);
  }
  return result;
}
