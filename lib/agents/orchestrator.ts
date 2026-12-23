import { executeRoute, type RoutingSink } from "../ai/router/engine";
import type { RoutingContext } from "../ai/router/selection";
import type { RouterConfig } from "../ai/router/types";
import { AgentRepository, type Task, type Workflow } from "./repository";
import { selectContext, validatePlan, type Limits } from "./plan";
import { profile } from "./profiles";
import type { ReviewOutcome } from "./repository";

export function validateResult(value: unknown, maxChars: number) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid agent output.");
  const result = value as Record<string, unknown>;
  if (typeof result.summary !== "string" || !result.summary.trim() ||
      typeof result.artifact !== "string" || !result.artifact.trim() ||
      JSON.stringify(result).length > maxChars) throw new Error("Invalid or oversized agent output.");
  return { summary: result.summary.trim(), artifact: result.artifact };
}
export function validateFiles(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new Error("Developer output must include 1–20 files.");
  const paths = new Set<string>();
  return value.map((file: unknown) => {
    if (!file || typeof file !== "object") throw new Error("Invalid file.");
    const f = file as Record<string,unknown>;
    if (typeof f.path !== "string" || f.path.length > 200 || !/^[a-zA-Z0-9_./-]+$/.test(f.path) ||
      f.path.split("/").some(p => !p || p === "." || p === "..") || paths.has(f.path) ||
      typeof f.content !== "string" || f.content.length > 16000) throw new Error("Invalid project file.");
    paths.add(f.path);
    if (f.expectedVersion !== undefined && (typeof f.expectedVersion !== "number" || !Number.isSafeInteger(f.expectedVersion) || f.expectedVersion < 0)) throw new Error("Invalid file version.");
    return { path:f.path, content:f.content, ...(f.expectedVersion === undefined ? {} : {expectedVersion:f.expectedVersion as number}) };
  });
}
export function taskPrompt(w: Workflow, t: Task, artifacts: string[], limits: Limits) {
  const p = profile(t.agent_type);
  const schema = t.agent_type === "planner"
    ? 'Return JSON with tasks, an array of {key,title,description,agent,dependsOn}. Agent must be research, architect, developer, assets, tester or deployment. Dependencies are task keys. Use only necessary tasks.'
    : t.agent_type === "developer"
      ? 'Return JSON with summary and artifact strings, and files as an array of {path,content,expectedVersion}. Use the supplied existing file version for changes and 0 for new files. Preserve unrelated content.'
      : 'Return JSON with summary and artifact, both nonempty strings.';
  const header = p.instructions + "\n" + schema + "\nTask: " + t.task_description + "\n";
  return header + selectContext(w.request, artifacts, Math.max(0,Math.min(limits.contextChars,8000-header.length)));
}
export class Orchestrator {
  constructor(private repo: AgentRepository, private routing: RoutingContext, private config: RouterConfig, private sink?: RoutingSink,
    private loadContext?: (w:Workflow,t:Task,maxChars:number)=>Promise<string[]>) {}
  async review(workflowId: string, taskId: string) {
    const w = await this.repo.workflow(workflowId), task = await this.repo.task(taskId);
    if (!w || !task || task.workflow_id !== w.id || w.status !== "active") throw new Error("Workflow is unavailable.");
    const t = await this.repo.claimReview(w,task,this.config.timeoutMs+30000);
    if (!t) throw new Error("Review is unavailable or the model call limit has been reached.");
    try {
      const artifact = (await this.repo.artifacts(w.id)).find(a=>a.task_id===t.id);
      if (!artifact) throw new Error("Artifact not found.");
      const reviewer = t.agent_type === "planner" || t.agent_type === "tester" ? "architect" : "tester";
      const prompt = "Review this " + t.agent_type + " result for correctness and completeness. Return JSON with outcome (approved, warnings, changes_requested or rejected) and feedback string. Distinguish proposed tests from executed tests.\nRequest: " +
        w.request.slice(0,2000) + "\nArtifact: " + artifact.content.slice(0,5000);
      const execution = await executeRoute({task:prompt,category:profile(reviewer).category,mode:"structured",freeOnly:true,allowFallback:false},
        this.routing,{...this.config,maxAttempts:1},{projectId:w.project_id,sink:this.sink});
      if (!execution.result) {
        await this.repo.releaseReview(t,execution.record.attempts.length === 0);
        throw new Error(execution.explanation);
      }
      const result = execution.result.output as {outcome?:unknown;feedback?:unknown};
      if (!result || !["approved","warnings","changes_requested","rejected"].includes(String(result.outcome)) ||
        typeof result.feedback !== "string" || result.feedback.length > 2000) throw new Error("Invalid review output.");
      await this.repo.saveAgentReview(w,t,reviewer,result.outcome as ReviewOutcome,result.feedback);
    } catch (e) {
      await this.repo.releaseReview(t,false);
      throw e;
    }
  }
  async step(workflowId: string) {
    const w = await this.repo.workflow(workflowId);
    if (!w) return null;
    if (w.status !== "active") return { workflow: w, executed: false };
    const limits = JSON.parse(w.limits_json) as Limits;
    const t = await this.repo.claim(w,limits.maxCalls*(this.config.timeoutMs+5000)+30000);
    if (!t) return { workflow: await this.repo.workflow(w.id), executed: false };
    try {
      const deps = await this.repo.dependencies(w.id);
      const wanted = new Set(deps.filter(d => d.task_id === t.id).map(d => d.depends_on));
      const artifacts = (await this.repo.artifacts(w.id)).filter(a => wanted.has(a.task_id)).map(a => a.content);
      if (this.loadContext) artifacts.unshift(...await this.loadContext(w,t,Math.max(0,Math.min(limits.contextChars,7600-t.task_description.length))));
      const feedback = await this.repo.feedback(t.id);
      if (feedback) artifacts.unshift("Review feedback: " + feedback);
      const p = profile(t.agent_type);
      const request = { task: taskPrompt(w,t,artifacts,limits), category: p.category,
        mode: "structured" as const, freeOnly: true, allowFallback: true, maxOutputTokens: 1024 };
      const remaining = Math.max(1, limits.maxCalls - t.calls + 1);
      const execution = await executeRoute(request,this.routing,{ ...this.config, maxAttempts: Math.min(remaining,this.config.maxAttempts) },{ projectId: w.project_id,sink:this.sink });
      await this.repo.account(t,execution.record.attempts.length);
      if (!execution.result) {
        const unavailable = execution.record.status === "unavailable";
        await this.repo.fail(w,t,execution.explanation,unavailable);
        return { workflow: await this.repo.workflow(w.id), executed: false };
      }
      const output = execution.result.output;
      if (JSON.stringify(output).length > limits.artifactChars) throw new Error("Agent output exceeds the artifact limit.");
      if (t.agent_type === "planner") {
        const plan = validatePlan(output,limits.maxTasks-1);
        await this.repo.finish(w,t,JSON.stringify(output),execution.record.selectedModel,plan);
      } else {
        const result = validateResult(output,limits.artifactChars);
        const files = t.agent_type === "developer" ? validateFiles((output as {files?:unknown}).files) : undefined;
        await this.repo.finish(w,t,JSON.stringify({ ...result, ...(files ? {files} : {}) }),execution.record.selectedModel);
      }
    } catch (e) {
      await this.repo.fail(w,t,e instanceof Error ? e.message : "Agent execution failed.",false);
    }
    return { workflow: await this.repo.workflow(w.id), executed: true };
  }
}
