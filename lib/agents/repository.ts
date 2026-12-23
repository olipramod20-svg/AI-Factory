import type { Database, Statement } from "../db/types";
import { defaultLimits, type Limits, type PlanTask } from "./plan";
import { isAgent, type AgentId } from "./profiles";

export interface Workflow { id: string; project_id: string; request: string; status: "active"|"paused"|"completed"|"cancelled"|"failed"; limits_json: string; reason: string|null; created_at: string; updated_at: string }
export interface Task { id: string; project_id: string; workflow_id: string; agent_type: AgentId; title: string; task_description: string; status: string; priority: number; retry_count: number; calls: number; lease_id: string|null; lease_until: string|null; model_id: string|null; failure: string|null; created_at: string; started_at: string|null; completed_at: string|null }
export interface Artifact { id: string; task_id: string; workflow_id: string; content: string; created_at: string }
export type ReviewOutcome = "approved"|"warnings"|"changes_requested"|"rejected";
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
export class AgentRepository {
  constructor(private db: Database) {}
  private async batch(statements: Statement[]) {
    if (!this.db.batch) throw new Error("Atomic database batches are required.");
    await this.db.batch(statements);
  }
  private statement(sql: string, ...values: (string|number|null)[]) { return this.db.prepare(sql).bind(...values); }
  async workflow(workflowId: string) {
    return this.statement("SELECT * FROM agent_workflows WHERE id=?", workflowId).first<Workflow>();
  }
  async workflows() {
    return (await this.db.prepare("SELECT * FROM agent_workflows ORDER BY created_at DESC LIMIT 50").all<Workflow>()).results;
  }
  async tasks(workflowId?: string, agent?: AgentId) {
    const filters: string[] = []; const values: string[] = [];
    if (workflowId) { filters.push("workflow_id=?"); values.push(workflowId); }
    if (agent) { filters.push("agent_type=?"); values.push(agent); }
    return (await this.statement("SELECT * FROM agent_tasks WHERE workflow_id IS NOT NULL" +
      (filters.length ? " AND " + filters.join(" AND ") : "") + " ORDER BY priority DESC, created_at LIMIT 200", ...values).all<Task>()).results;
  }
  async task(taskId: string) { return this.statement("SELECT * FROM agent_tasks WHERE id=? AND workflow_id IS NOT NULL", taskId).first<Task>(); }
  async dependencies(workflowId: string) {
    return (await this.statement("SELECT d.task_id,d.depends_on FROM agent_dependencies d JOIN agent_tasks t ON t.id=d.task_id WHERE t.workflow_id=?", workflowId).all<{task_id:string; depends_on:string}>()).results;
  }
  async artifacts(workflowId: string) {
    return (await this.statement("SELECT * FROM agent_artifacts WHERE workflow_id=? ORDER BY created_at DESC LIMIT 100", workflowId).all<Artifact>()).results;
  }
  async messages(workflowId?: string) {
    return (await this.statement("SELECT * FROM agent_messages" + (workflowId ? " WHERE workflow_id=?" : "") + " ORDER BY created_at DESC LIMIT 100", ...(workflowId ? [workflowId] : [])).all()).results;
  }
  async reviews(workflowId?: string) {
    return (await this.statement("SELECT * FROM agent_reviews" + (workflowId ? " WHERE workflow_id=?" : "") + " ORDER BY created_at DESC LIMIT 100", ...(workflowId ? [workflowId] : [])).all()).results;
  }
  async feedback(taskId: string) {
    const row = await this.statement("SELECT feedback FROM agent_reviews WHERE task_id=? ORDER BY created_at DESC LIMIT 1",taskId).first<{feedback:string}>();
    return row?.feedback ?? "";
  }
  private message(w: Workflow, taskId: string, sender: string, recipient: string, type: string, content: string, refs: string[] = []) {
    return this.statement("INSERT INTO agent_messages (id,workflow_id,project_id,task_id,sender,recipient,type,content,artifact_refs,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM agent_messages WHERE workflow_id=?) < ?",
      id(),w.id,w.project_id,taskId,sender,recipient,type,content.slice(0,2000),JSON.stringify(refs),now(),w.id,(JSON.parse(w.limits_json) as Limits).maxMessages);
  }
  async create(projectId: string, request: string, limits: Limits = defaultLimits) {
    const at = now(), workflowId = id(), taskId = id();
    const w: Workflow = { id: workflowId, project_id: projectId, request, status: "active", limits_json: JSON.stringify(limits), reason: null, created_at: at, updated_at: at };
    await this.batch([
      this.statement("INSERT INTO agent_workflows (id,project_id,request,status,limits_json,created_at,updated_at) VALUES (?,?,?,'active',?,?,?)",workflowId,projectId,request,w.limits_json,at,at),
      this.statement("INSERT INTO agent_tasks (id,project_id,workflow_id,agent_type,task_description,title,status,created_at,updated_at) VALUES (?,?,?,'planner',?,?,'ready',?,?)",taskId,projectId,workflowId,request,"Plan project",at,at),
      this.message(w,taskId,"manager","planner","assignment","Create a dependency-based plan.")
    ]);
    return w;
  }
  async control(workflowId: string, action: "pause"|"resume"|"cancel") {
    const status = action === "pause" ? "paused" : action === "resume" ? "active" : "cancelled";
    const allowed = action === "resume" ? "status='paused'" : "status IN ('active','paused')";
    await this.statement("UPDATE agent_workflows SET status=?,reason=NULL,updated_at=? WHERE id=? AND " + allowed,status,now(),workflowId).run();
    if (action === "cancel") await this.statement("UPDATE agent_tasks SET status='cancelled',lease_id=NULL,lease_until=NULL,updated_at=? WHERE workflow_id=? AND status NOT IN ('completed','cancelled')",now(),workflowId).run();
    if (action === "resume") await this.statement("UPDATE agent_tasks SET status='pending',failure=NULL,updated_at=? WHERE workflow_id=? AND status='waiting'",now(),workflowId).run();
    return this.workflow(workflowId);
  }
  async claim(w: Workflow, leaseMs = 180000) {
    const limits = JSON.parse(w.limits_json) as Limits;
    const at = now();
    if (Date.now() - Date.parse(w.created_at) > limits.durationMs) {
      await this.pause(w.id,"Workflow duration limit reached."); return null;
    }
    // Text-only calls can be retried after a Worker stops. The lease token fences late results.
    await this.statement("UPDATE agent_tasks SET status='pending',lease_id=NULL,lease_until=NULL,failure='Interrupted execution',updated_at=? WHERE workflow_id=? AND status='running' AND lease_until < ? AND calls < ?",
      at,w.id,at,limits.maxCalls).run();
    await this.statement("UPDATE agent_tasks SET status='waiting',lease_id=NULL,lease_until=NULL,failure='Execution limit reached',updated_at=? WHERE workflow_id=? AND status='running' AND lease_until < ? AND calls >= ?",
      at,w.id,at,limits.maxCalls).run();
    const exhausted = await this.statement("SELECT id FROM agent_tasks WHERE workflow_id=? AND status='waiting' AND failure='Execution limit reached' LIMIT 1",w.id).first();
    if (exhausted) { await this.pause(w.id,"An interrupted task reached its execution limit."); return null; }
    const token = id(), until = new Date(Date.now()+leaseMs).toISOString();
    const task = await this.statement("UPDATE agent_tasks SET status='running',lease_id=?,lease_until=?,started_at=COALESCE(started_at,?),updated_at=?,calls=calls+1 WHERE id=(SELECT t.id FROM agent_tasks t WHERE t.workflow_id=? AND t.status IN ('pending','ready') AND t.calls < ? AND NOT EXISTS (SELECT 1 FROM agent_dependencies d JOIN agent_tasks p ON p.id=d.depends_on WHERE d.task_id=t.id AND p.status <> 'completed') ORDER BY t.priority DESC,t.created_at LIMIT 1) AND EXISTS (SELECT 1 FROM agent_workflows WHERE id=? AND status='active') AND (SELECT COUNT(*) FROM agent_tasks WHERE workflow_id=? AND (status='running' OR (status='review' AND lease_until > ?))) < ? RETURNING *",
      token,until,at,at,w.id,limits.maxCalls,w.id,w.id,at,limits.concurrency).first<Task>();
    if (task) await this.message(w,task.id,task.agent_type,"manager","progress","Task started.").run();
    return task;
  }
  async pause(workflowId: string, reason: string) {
    await this.statement("UPDATE agent_workflows SET status='paused',reason=?,updated_at=? WHERE id=? AND status='active'",reason,now(),workflowId).run();
  }
  async fail(w: Workflow, t: Task, reason: string, waiting: boolean) {
    const status = waiting ? "waiting" : "failed";
    await this.statement("UPDATE agent_tasks SET status=?,failure=?,calls=calls-?,lease_id=NULL,lease_until=NULL,updated_at=? WHERE id=? AND lease_id=?",
      status,reason.slice(0,1000),Number(waiting),now(),t.id,t.lease_id).run();
    await this.pause(w.id,reason.slice(0,1000));
  }
  async account(t: Task, attempts: number) {
    if (attempts > 1) await this.statement("UPDATE agent_tasks SET calls=calls+? WHERE id=? AND lease_id=?",attempts-1,t.id,t.lease_id).run();
  }
  async event(w: Workflow, t: Task, type: string, content: string) {
    await this.message(w,t.id,t.agent_type,"manager",type,content).run();
  }
  async cancelTask(w: Workflow, t: Task) {
    if (!["pending","ready","waiting","failed","review"].includes(t.status)) throw new Error("Task cannot be cancelled in its current state.");
    await this.statement("WITH RECURSIVE affected(id) AS (SELECT ? UNION SELECT d.task_id FROM agent_dependencies d JOIN affected a ON d.depends_on=a.id) UPDATE agent_tasks SET status='cancelled',lease_id=NULL,lease_until=NULL,updated_at=? WHERE id IN (SELECT id FROM affected) AND status IN ('pending','ready','waiting','failed','review')",t.id,now()).run();
    await this.pause(w.id,"A task and its dependents were cancelled.");
    return this.task(t.id);
  }
  async assign(w: Workflow, t: Task, agent: AgentId) {
    if (!["pending","ready"].includes(t.status) || ["planner","manager"].includes(agent) || t.agent_type === "planner") throw new Error("Task cannot be reassigned.");
    await this.statement("UPDATE agent_tasks SET agent_type=?,updated_at=? WHERE id=? AND status IN ('pending','ready')",agent,now(),t.id).run();
    await this.message(w,t.id,"manager",agent,"assignment","Task reassigned.").run();
    return this.task(t.id);
  }
  async claimReview(w: Workflow, t: Task, leaseMs = 180000) {
    const limits = JSON.parse(w.limits_json) as Limits;
    const token = id();
    return this.statement("UPDATE agent_tasks SET lease_id=?,lease_until=?,calls=calls+1 WHERE id=? AND status='review' AND (lease_id IS NULL OR lease_until < ?) AND calls < ? AND (SELECT COUNT(*) FROM agent_tasks WHERE workflow_id=? AND (status='running' OR (status='review' AND lease_until > ?))) < ? RETURNING *",
      token,new Date(Date.now()+leaseMs).toISOString(),t.id,now(),limits.maxCalls,w.id,now(),limits.concurrency).first<Task>();
  }
  async saveAgentReview(w: Workflow, t: Task, reviewer: string, outcome: ReviewOutcome, feedback: string) {
    await this.batch([
      this.statement("INSERT INTO agent_reviews (id,workflow_id,task_id,reviewer,outcome,feedback,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE id=? AND lease_id=? AND status='review')",
        id(),w.id,t.id,reviewer,outcome,feedback.slice(0,2000),now(),t.id,t.lease_id),
      this.statement("UPDATE agent_tasks SET lease_id=NULL,lease_until=NULL,updated_at=? WHERE id=? AND lease_id=?",now(),t.id,t.lease_id),
      this.message(w,t.id,reviewer,"manager","review_feedback",outcome + ": " + feedback)
    ]);
  }
  async releaseReview(t: Task, unused: boolean) {
    await this.statement("UPDATE agent_tasks SET lease_id=NULL,lease_until=NULL,calls=calls-? WHERE id=? AND lease_id=?",Number(unused),t.id,t.lease_id).run();
  }
  async finish(w: Workflow, t: Task, content: string, model: string|null, plan?: PlanTask[]) {
    const at = now(), artifactId = id(), ids = new Map((plan ?? []).map(p => [p.key,id()]));
    const guard = "EXISTS (SELECT 1 FROM agent_tasks WHERE id=? AND lease_id=? AND status='running')";
    const statements = [
      this.statement("INSERT INTO agent_artifacts (id,task_id,workflow_id,content,created_at) SELECT ?,?,?,?,? WHERE " + guard,artifactId,t.id,w.id,content,at,t.id,t.lease_id)
    ];
    for (const p of plan ?? []) {
      statements.push(this.statement("INSERT INTO agent_tasks (id,project_id,workflow_id,agent_type,task_description,title,status,created_at,updated_at) SELECT ?,?,?,?,?,?,'pending',?,? WHERE " + guard,
        ids.get(p.key)!,w.project_id,w.id,p.agent,p.description,p.title,at,at,t.id,t.lease_id));
    }
    for (const p of plan ?? []) {
      statements.push(this.statement("INSERT INTO agent_dependencies (task_id,depends_on) SELECT ?,? WHERE " + guard,ids.get(p.key)!,t.id,t.id,t.lease_id));
      for (const d of p.dependsOn) statements.push(this.statement("INSERT INTO agent_dependencies (task_id,depends_on) SELECT ?,? WHERE " + guard,ids.get(p.key)!,ids.get(d)!,t.id,t.lease_id));
    }
    statements.push(this.statement("UPDATE agent_tasks SET status='review',model_id=?,lease_id=NULL,lease_until=NULL,updated_at=? WHERE id=? AND lease_id=? AND status='running'",model,at,t.id,t.lease_id));
    statements.push(this.message(w,t.id,t.agent_type,"manager","review_request","Result is ready for review.",[artifactId]));
    await this.batch(statements);
  }
  async review(w: Workflow, t: Task, outcome: ReviewOutcome, feedback: string) {
    if (t.status !== "review") throw new Error("Task is not awaiting review.");
    if (t.lease_id && t.lease_until && t.lease_until > now()) throw new Error("An agent review is in progress.");
    const limits = JSON.parse(w.limits_json) as Limits;
    const approved = outcome === "approved" || outcome === "warnings";
    const retry = outcome === "changes_requested" && t.retry_count < limits.maxRetries && t.calls < limits.maxCalls;
    const status = approved ? "completed" : retry ? "pending" : "failed";
    const at = now();
    await this.batch([
      this.statement("INSERT INTO agent_reviews (id,workflow_id,task_id,reviewer,outcome,feedback,created_at) SELECT ?,?,?,'human',?,?,? WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE id=? AND status='review')",id(),w.id,t.id,outcome,feedback,at,t.id),
      ...(retry && t.agent_type === "planner" ? [
        this.statement("DELETE FROM agent_tasks WHERE workflow_id=? AND id<>? AND status IN ('pending','ready') AND EXISTS (SELECT 1 FROM agent_tasks WHERE id=? AND status='review')",w.id,t.id,t.id)
      ] : []),
      this.statement("UPDATE agent_tasks SET status=?,retry_count=retry_count+?,completed_at=?,failure=?,updated_at=? WHERE id=? AND status='review'",
        status,Number(retry),approved ? at : null,approved ? null : feedback,at,t.id),
      this.message(w,t.id,"manager",t.agent_type,"review_feedback",outcome + ": " + feedback)
    ]);
    if (status === "failed") await this.pause(w.id,"Review requires attention.");
    if (approved) {
      await this.statement("UPDATE agent_tasks SET status='ready',updated_at=? WHERE workflow_id=? AND status='pending' AND NOT EXISTS (SELECT 1 FROM agent_dependencies d JOIN agent_tasks p ON p.id=d.depends_on WHERE d.task_id=agent_tasks.id AND p.status <> 'completed')",at,w.id).run();
      await this.statement("UPDATE agent_workflows SET status='completed',updated_at=? WHERE id=? AND status='active' AND NOT EXISTS (SELECT 1 FROM agent_tasks WHERE workflow_id=? AND status NOT IN ('completed','cancelled'))",at,w.id,w.id).run();
    }
    return this.task(t.id);
  }
  async retry(w: Workflow, t: Task, agent?: AgentId) {
    const limits = JSON.parse(w.limits_json) as Limits;
    if (!["failed","waiting"].includes(t.status) || t.retry_count >= limits.maxRetries || t.calls >= limits.maxCalls) throw new Error("Task cannot be retried within its limits.");
    if (agent && (t.agent_type === "planner" || !isAgent(agent) || agent === "planner" || agent === "manager")) throw new Error("Invalid reassignment.");
    await this.batch([
      this.statement("UPDATE agent_tasks SET status='pending',agent_type=?,retry_count=retry_count+1,failure=NULL,updated_at=? WHERE id=? AND status IN ('failed','waiting')",agent ?? t.agent_type,now(),t.id),
      this.message(w,t.id,"manager",agent ?? t.agent_type,"assignment","Task queued for another attempt.")
    ]);
    return this.task(t.id);
  }
}
