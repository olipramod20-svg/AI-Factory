"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bot, Play, Pause, RefreshCw } from "lucide-react";
import type { AgentProfile, AgentId } from "@/lib/agents/profiles";
import type { Workflow, Task, Artifact } from "@/lib/agents/repository";
import type { Project } from "@/lib/projects/types";

type Detail = { workflow: Workflow; tasks: Task[]; dependencies: {task_id:string;depends_on:string}[];
  artifacts: Artifact[]; reviews: {id:string;task_id:string;reviewer:string;outcome:string;feedback:string}[];
  messages: {id:string;sender:string;recipient:string;type:string;content:string;created_at:string}[] };
async function api<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch("/api/v1/" + path, data === undefined ? undefined :
    { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data) });
  const result = await response.json() as {data:T;error?:{message:string}};
  if (!response.ok) throw new Error(result.error?.message ?? "Request failed.");
  return result.data;
}
export function AgentCenter() {
  const [agents,setAgents] = useState<AgentProfile[]>([]);
  const [projects,setProjects] = useState<Project[]>([]);
  const [workflows,setWorkflows] = useState<Workflow[]>([]);
  const [detail,setDetail] = useState<Detail|null>(null);
  const [selected,setSelected] = useState("");
  const [project,setProject] = useState("");
  const [request,setRequest] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState<Record<string,string>>({});
  const [assignment,setAssignment] = useState<Record<string,string>>({});
  useEffect(() => { setSelected(new URLSearchParams(window.location.search).get("workflowId") ?? ""); },[]);
  const refresh = useCallback(async (id: string) => {
    const a = await api<AgentProfile[]>("agents");
    setAgents(a);
    const p = await api<Project[]>("projects");
    setProjects(p);
    const w = await api<Workflow[]>("agents/workflows");
    setWorkflows(w);
    if (id) setDetail(await api<Detail>("agents/workflows/" + id)); else setDetail(null);
  },[]);
  useEffect(() => { refresh(selected).catch(e => setError(e.message)); },[refresh,selected]);
  async function action(fn: () => Promise<void>) {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    await action(async () => {
      const w = await api<Workflow>("agents/workflows",{projectId:project,request});
      setRequest(""); setSelected(w.id);
    });
  }
  async function control(op: string) {
    await action(async () => { await api("agents/workflows/" + selected + "/" + op,{}); await refresh(selected); });
  }
  async function run() {
    await action(async () => {
      // Each request claims at most one task. D1 enforces the concurrency limit.
      for (let i=0;i<20;i++) {
        const results = await Promise.all(Array.from({length:3},() =>
          api<{executed:boolean}>("agents/workflows/" + selected + "/step",{})));
        if (!results.some(r => r.executed)) break;
      }
      await refresh(selected);
    });
  }
  async function taskAction(id:string, op:string, data:unknown = {}) {
    await action(async () => { await api("agents/tasks/" + id + "/" + op,data); await refresh(selected); });
  }
  return <>
    <div className="page-heading"><div><div className="eyebrow">ORCHESTRATION</div><h1>Agent Center<span className="heading-dot">.</span></h1>
      <p>Manage persistent workflows and review agent results.</p></div></div>
    {error && <p className="inline-notice" role="alert">{error}</p>}
    <section className="section-block"><div className="section-heading"><h2>Start a workflow</h2></div>
      <form className="detail-card" onSubmit={create}>
        <label>Project<select className="field" required value={project} onChange={e=>setProject(e.target.value)}>
          <option value="">Select a project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Request<textarea required minLength={12} maxLength={6000} value={request} onChange={e=>setRequest(e.target.value)}/></label>
        <button className="primary" disabled={busy || !project || request.trim().length<12}>Create workflow</button>
      </form>
    </section>
    <section className="section-block"><div className="section-heading"><h2>Workflows</h2>
      <button className="text-link" disabled={busy} onClick={()=>action(()=>refresh(selected))}><RefreshCw size={15}/> Refresh</button></div>
      {workflows.length ? <select className="field" aria-label="Select workflow" value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">Select a workflow</option>{workflows.map(w=><option key={w.id} value={w.id}>{w.request.slice(0,60)} · {w.status}</option>)}</select>
        : <div className="empty-card">No workflows yet.</div>}
      {detail && <div className="detail-card"><h3>{detail.workflow.status}</h3><p>{detail.workflow.request}</p>
        {detail.workflow.reason && <p role="status">{detail.workflow.reason}</p>}
        <div className="command-actions">
          <button className="primary" disabled={busy || detail.workflow.status!=="active"} onClick={run}><Play size={15}/> Run ready tasks</button>
          <button disabled={busy || detail.workflow.status!=="active"} onClick={()=>control("pause")}><Pause size={15}/> Pause</button>
          <button disabled={busy || detail.workflow.status!=="paused"} onClick={()=>control("resume")}>Resume</button>
          <button disabled={busy || !["active","paused"].includes(detail.workflow.status)} onClick={()=>control("cancel")}>Cancel</button>
          <a className="text-link" href={"/api/v1/agents/workflows/" + selected + "/report"} target="_blank" rel="noreferrer">Workflow report</a>
        </div>
        {detail.tasks.map(t=><article className="cap-card" key={t.id}>
          <h3>{t.title}</h3><p>{t.agent_type} · {t.status} · {t.model_id ?? "No model selected"}</p>
          <p>Dependencies · {detail.dependencies.filter(d=>d.task_id===t.id).map(d=>detail.tasks.find(x=>x.id===d.depends_on)?.title ?? d.depends_on).join(", ") || "None"}</p>
          {t.failure && <p>{t.failure}</p>}
          {detail.artifacts.filter(a=>a.task_id===t.id).map(a=><details key={a.id}><summary>View artifact</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{a.content}</pre></details>)}
          {t.agent_type==="developer" && t.status==="completed" && <button disabled={busy} onClick={()=>taskAction(t.id,"apply")}>Apply files to project</button>}
          {t.status==="review" && <>
            <button disabled={busy} onClick={()=>taskAction(t.id,"review-check")}>Request agent review</button>
            {detail.reviews.filter(r=>r.task_id===t.id).map(r=><p key={r.id}>{r.reviewer} · {r.outcome} · {r.feedback}</p>)}
            <input className="field" aria-label={"Review feedback for " + t.title} value={feedback[t.id] ?? ""} onChange={e=>setFeedback({...feedback,[t.id]:e.target.value})}/>
            {(["approved","warnings","changes_requested","rejected"] as const).map(outcome=><button key={outcome} disabled={busy} onClick={()=>taskAction(t.id,"review",{outcome,feedback:feedback[t.id] ?? ""})}>{outcome.replace("_"," ")}</button>)}
          </>}
          {["failed","waiting"].includes(t.status) && <>
            <button disabled={busy} onClick={()=>taskAction(t.id,"retry")}>Retry</button>
            {t.agent_type!=="planner" && <><select className="field" aria-label="Reassign agent" value={assignment[t.id] ?? ""} onChange={e=>setAssignment({...assignment,[t.id]:e.target.value as AgentId})}>
              <option value="">Choose agent</option>{agents.filter(a=>!["manager","planner"].includes(a.id)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
              <button disabled={busy || !assignment[t.id]} onClick={()=>taskAction(t.id,"reassign",{agent:assignment[t.id]})}>Reassign</button></>}
          </>}
          {["pending","ready"].includes(t.status) && t.agent_type!=="planner" && <>
            <select className="field" aria-label="Assign pending task" value={assignment[t.id] ?? ""} onChange={e=>setAssignment({...assignment,[t.id]:e.target.value})}>
              <option value="">Choose agent</option>{agents.filter(a=>!["manager","planner"].includes(a.id)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <button disabled={busy || !assignment[t.id]} onClick={()=>taskAction(t.id,"reassign",{agent:assignment[t.id]})}>Reassign</button>
          </>}
          {["pending","ready","waiting","failed","review"].includes(t.status) && <button disabled={busy} onClick={()=>taskAction(t.id,"cancel")}>Cancel task</button>}
        </article>)}
      </div>}
    </section>
    <section className="section-block"><div className="section-heading"><h2>Agent profiles</h2></div>
      <div className="cap-grid">{agents.map(a=><article className="cap-card" key={a.id}><Bot size={19}/><h3>{a.name}</h3><p>{a.role}</p><p>{a.description}</p></article>)}</div>
    </section>
    {detail && <section className="section-block"><div className="section-heading"><h2>Activity</h2></div>
      {detail.messages.map(m=><p className="detail-card" key={m.id}>{m.created_at} · {m.sender} → {m.recipient} · {m.type} · {m.content}</p>)}
    </section>}
  </>;
}
