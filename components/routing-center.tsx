"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Route, Activity, Clock3, Layers3 } from "lucide-react";
import { taskCategories, type Classification } from "@/lib/ai/router/types";
import type { HistoryRow, RoutingMetrics } from "@/lib/ai/router/history";

type Status = { freeOnly: boolean; inferenceAdapters: number; availableProviders: number; coolingDownProviders: number; storage: string; health: { providerId: string; successes: number; failures: number; averageLatencyMs: number | null }[] };
type Preview = { classification: Classification; freeOnly: boolean; candidates: { modelId: string; providerId: string; eligible: boolean; score: number; reasons: string[] }[] };
export function RoutingCenter() {
  const [status, setStatus] = useState<Status | null>(null);
  const [metrics, setMetrics] = useState<RoutingMetrics | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyState, setHistoryState] = useState("Loading history…");
  const [task, setTask] = useState("");
  const [category, setCategory] = useState("");
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [since, setSince] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/v1/router/status").then(async r => { if (!r.ok) throw new Error(); const body = await r.json() as { data: Status }; setStatus(body.data); }).catch(() => setMessage("Router status unavailable."));
    fetch("/api/v1/router/metrics").then(async r => { if (!r.ok) { setMetrics(null); return; } const body = await r.json() as { data: RoutingMetrics }; setMetrics(body.data); }).catch(() => setMetrics(null));
  }, []);
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    for (const [k,v] of Object.entries({ provider, model, category: filterCategory, status: filterStatus, since })) if (v) params.set(k,v);
    fetch("/api/v1/router/history?" + params).then(async r => {
      if (!r.ok) { if (!cancelled) setHistoryState("Routing history requires configured storage."); return; }
      const data = await r.json() as { data: HistoryRow[] };
      if (!cancelled) { setHistory(data.data); setHistoryState(data.data.length ? "" : "No routing events recorded."); }
    }).catch(() => { if (!cancelled) setHistoryState("Routing history unavailable."); });
    return () => { cancelled = true; };
  }, [provider,model,filterCategory,filterStatus,since]);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage(""); setPreview(null);
    try {
      const r = await fetch("/api/v1/router/preview", { method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ task, ...(category ? { category } : {}) }) });
      const body = await r.json() as { data?: Preview; error?: { message: string } };
      if (!r.ok || !body.data) throw new Error(body.error?.message ?? "Preview unavailable.");
      setPreview(body.data);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Preview unavailable."); }
    finally { setBusy(false); }
  }
  const stats = [
    ["Routing requests",metrics?.total,Route],["Successful",metrics?.successful,Activity],
    ["Failed",metrics?.failed,Layers3],["Fallbacks",metrics?.fallback,Route],
    ["Average latency",metrics?.averageLatencyMs,Clock3]
  ] as const;
  return <>
    <div className="page-heading"><div><div className="eyebrow">MODEL MANAGEMENT</div><h1>AI Router</h1><p>Inspect model selection and routing activity.</p></div></div>
    <div className="registry-metrics">{stats.map(([label,value,Icon]) => <article className="stat-card" key={label}><div className="stat-icon blue"><Icon size={18}/></div><strong>{value == null ? "—" : Math.round(value).toLocaleString() + (label === "Average latency" ? " ms" : "")}</strong><span>{label}</span></article>)}</div>
    <p className="registry-note">Free-only mode · {status ? status.freeOnly ? "Enabled" : "Disabled" : "Unknown"} · Inference adapters · {status?.inferenceAdapters ?? "Unknown"} · Storage · {status?.storage ?? "Unknown"}</p>
    <p className="registry-note">Available providers · {status?.availableProviders ?? "Unknown"} · Cooling down · {status?.coolingDownProviders ?? "Unknown"}</p>
    <p className="registry-note">Reported tokens · {metrics?.reportedTokens?.toLocaleString() ?? "Unknown"} · Estimated tokens · {metrics?.estimatedTokens?.toLocaleString() ?? "Unknown"}</p>
    <section className="section-block"><div className="section-heading"><div><div className="eyebrow">SELECTION</div><h2>Preview a route</h2></div></div>
      <form className="detail-card project-form" onSubmit={submit}>
        <label>Task<textarea className="field" required maxLength={8000} value={task} onChange={e => setTask(e.target.value)} placeholder="Describe a task to classify…"/></label>
        <label>Category<select className="field" value={category} onChange={e => setCategory(e.target.value)}><option value="">Automatic</option>{taskCategories.map(c => <option key={c}>{c}</option>)}</select></label>
        <button className="primary" disabled={busy}>{busy ? "Previewing…" : "Preview selection"} <ArrowRight size={16}/></button>
      </form>
      {message && <p className="registry-note" role="alert">{message}</p>}
      {preview && <div className="detail-card" role="status"><h3>Classification · {preview.classification.category}</h3>
        <p>Required capabilities · {preview.classification.capabilities.join(", ")} · Context estimate {preview.classification.inputTokens} tokens</p>
        {!preview.candidates.length && <p>No registered candidates.</p>}
        {preview.candidates.map(c => <div className="cap-card" key={c.modelId}><strong>{c.modelId}</strong><p>{c.providerId} · {c.eligible ? "Eligible" : "Excluded"} · Score {c.score}</p><p>{c.reasons.join(" · ") || "Requirements met"}</p></div>)}
      </div>}
    </section>
    <section className="section-block"><div className="section-heading"><div><div className="eyebrow">OBSERVABILITY</div><h2>Provider health</h2></div></div>
      {status?.health.length ? <div className="registry-providers">{status.health.map(h => <article className="cap-card" key={h.providerId}><h3>{h.providerId}</h3><p>{h.successes} successes · {h.failures} failures</p><p>Average latency · {h.averageLatencyMs === null ? "Unknown" : Math.round(h.averageLatencyMs) + " ms"}</p></article>)}</div> : <div className="empty-card">No provider health observations available.</div>}
      {metrics?.modelUsage?.length ? <div className="detail-card"><h3>Model usage</h3>{metrics.modelUsage.map(m => <p key={m.model}>{m.model} · {m.requests} requests</p>)}</div> : null}
    </section>
    <section className="section-block"><div className="section-heading"><div><div className="eyebrow">OBSERVABILITY</div><h2>Routing history</h2></div></div>
      <div className="registry-filters">
        <input className="field" aria-label="Filter provider" placeholder="Provider ID" value={provider} onChange={e => setProvider(e.target.value)}/>
        <input className="field" aria-label="Filter model" placeholder="Model ID" value={model} onChange={e => setModel(e.target.value)}/>
        <select className="field" aria-label="Filter task" value={filterCategory} onChange={e => setFilterCategory(e.target.value)}><option value="">All tasks</option>{taskCategories.map(c => <option key={c}>{c}</option>)}</select>
        <select className="field" aria-label="Filter status" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}><option value="">All statuses</option>{["success","failed","unavailable","cancelled"].map(s => <option key={s}>{s}</option>)}</select>
        <input className="field" aria-label="Since date" type="date" value={since} onChange={e => setSince(e.target.value)}/>
      </div>
      {historyState ? <div className="empty-card">{historyState}</div> : <div className="table-wrap"><table><thead><tr><th>Task</th><th>Provider / model</th><th>Reason</th><th>Status</th><th>Attempts</th><th>Fallback</th><th>Duration</th><th>Date</th></tr></thead>
        <tbody>{history.map(h => <tr key={h.id}><td>{h.category}</td><td>{h.selected_provider ?? "—"} / {h.selected_model ?? "—"}</td><td>{h.selection_reason ?? "—"}</td><td>{h.status}</td><td>{h.attempts}</td><td>{h.fallback ? "Yes" : "No"}</td><td>{h.duration_ms} ms</td><td>{h.created_at}</td></tr>)}</tbody></table></div>}
    </section>
  </>;
}