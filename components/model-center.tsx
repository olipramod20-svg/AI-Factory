"use client";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Check, ExternalLink, RefreshCw } from "lucide-react";
import { capabilities, freeStatuses, type Model, type Provider, type RegistryResult } from "@/lib/ai/types";

export function ModelCenter() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [source, setSource] = useState<"database" | "snapshot" | "public_catalog">("snapshot");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("");
  const [capability, setCapability] = useState("");
  const [free, setFree] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(30);
  const [original, setOriginal] = useState<Model[]>([]);
  const [originalSource, setOriginalSource] = useState<"database" | "snapshot">("snapshot");
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetch("/api/v1/providers"), fetch("/api/v1/models")]).then(async ([p,m]) => {
      if (!p.ok || !m.ok) throw new Error("Registry unavailable.");
      const ps = await p.json() as RegistryResult<Provider[]>;
      const ms = await m.json() as RegistryResult<Model[]>;
      if (!cancelled) {
        setProviders(ps.data); setModels(ms.data); setOriginal(ms.data);
        const origin = ms.source === "database" ? "database" : "snapshot";
        setSource(origin); setOriginalSource(origin); setState("ready");
      }
    }).catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, []);
  const filtered = useMemo(() => models.filter(m =>
    (!provider || m.providerId === provider) && (!capability || m.capabilities.some(c => c === capability)) &&
    (!free || m.freeTierStatus === free) && (m.name + " " + m.modelKey).toLowerCase().includes(query.toLowerCase())
  ), [models, provider, capability, free, query]);
  async function checkCatalog() {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/v1/providers/openrouter/test", { method: "POST" });
      const result = await r.json() as { data?: { status: string; modelCount?: number; elapsedMs: number } };
      if (!r.ok || result.data?.status !== "catalog_reachable") throw new Error();
      setMessage("Public catalog reachable · " + result.data.modelCount + " entries · " + result.data.elapsedMs + " ms. Inference was not tested.");
    } catch { setMessage("Public catalog unavailable. No inference connection was tested."); }
    finally { setBusy(false); }
  }
  async function previewCatalog() {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/v1/providers/openrouter/catalog");
      if (!r.ok) throw new Error();
      const result = await r.json() as RegistryResult<Model[]>;
      setModels(result.data); setSource("public_catalog"); setProvider("openrouter"); setLimit(30);
      setMessage("Showing a live public catalog preview. Changes are not saved.");
    } catch { setMessage("Public catalog preview is unavailable."); }
    finally { setBusy(false); }
  }
  function restore() {
    setModels(original); setSource(originalSource); setProvider(""); setMessage("Restored the registered catalog.");
  }
  const metrics = [
    ["Registered providers", providers.length],
    ["Docs reviewed", providers.filter(p => !!p.docsReviewedAt).length],
    ["Connected providers", 0],
    [source === "public_catalog" ? "Preview models" : "Registered models", models.length],
    ["Verified free access", models.filter(m => m.freeTierStatus === "verified_free").length],
    ["Unverified free access", models.filter(m => m.freeTierStatus !== "verified_free").length],
    ["Unavailable models", models.filter(m => m.availability === "temporarily_unavailable").length]
  ];
  return <>
    <div className="page-heading"><div><div className="eyebrow">MODEL MANAGEMENT</div><h1>AI Model Center</h1><p>Explore providers, model metadata and verification records.</p></div></div>
    {state === "loading" && <p role="status">Loading registry…</p>}
    {state === "error" && <div className="empty-card" role="alert">Registry unavailable. Check the database migrations.</div>}
    {state === "ready" && <>
      <div className="registry-metrics">{metrics.map(([label, count]) => <article className="stat-card" key={label}>
        <div className="stat-icon blue"><Boxes size={18}/></div><strong>{count}</strong><span>{label}</span></article>)}</div>
      <p className="registry-note">Source · {source === "database" ? "D1 registry" : source === "snapshot" ? "Reviewed snapshot" : "Live public catalog preview"}. Connection and inference verification are not configured.</p>
      <section className="section-block"><div className="section-heading"><div><div className="eyebrow">PROVIDERS</div><h2>Provider directory</h2></div></div>
        <div className="registry-providers">{providers.map(p => <article className="cap-card" key={p.id}>
          <div className="registry-card-head"><h3>{p.name}</h3><span className="subtle-pill">{p.status === "retired" ? "Retired" : "Not connected"}</span></div>
          <p>{p.quotaNotes}</p><p className="registry-note">Free tier · {p.freeTierStatus.replaceAll("_", " ")} · {models.filter(m => m.providerId === p.id).length} models</p>
          <p className="registry-note">Docs reviewed {p.docsReviewedAt}</p>
          <p className="registry-note">Registered capabilities · {[...new Set(models.filter(m => m.providerId === p.id).flatMap(m => m.capabilities))].join(", ") || "None documented"}</p>
          <a className="text-link" href={p.docsUrl} target="_blank" rel="noreferrer">Official docs <ExternalLink size={13}/></a>
          {p.id === "openrouter" && <div className="command-actions">
            <button className="secondary" disabled={busy} onClick={checkCatalog}><Check size={15}/> Check public catalog</button>
            <button className="secondary" disabled={busy} onClick={previewCatalog}><RefreshCw size={15}/> Preview latest</button>
          </div>}
        </article>)}</div>
      </section>
      {message && <p className="registry-note" role="status">{message}</p>}
      {source === "public_catalog" && <button className="secondary" onClick={restore}>Restore registered catalog</button>}
      <section className="section-block"><div className="section-heading"><div><div className="eyebrow">MODEL REGISTRY</div><h2>Models</h2></div><span className="subtle-pill">{filtered.length} results</span></div>
        <div className="registry-filters">
          <input className="field" aria-label="Search models" placeholder="Search models…" value={query} onChange={e => { setQuery(e.target.value); setLimit(30); }}/>
          <select className="field" aria-label="Filter provider" value={provider} onChange={e => { setProvider(e.target.value); setLimit(30); }}><option value="">All providers</option>{providers.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select>
          <select className="field" aria-label="Filter capability" value={capability} onChange={e => setCapability(e.target.value)}><option value="">All capabilities</option>{capabilities.map(c => <option key={c}>{c}</option>)}</select>
          <select className="field" aria-label="Filter free tier" value={free} onChange={e => setFree(e.target.value)}><option value="">All free-tier statuses</option>{freeStatuses.map(f => <option key={f} value={f}>{f.replaceAll("_", " ")}</option>)}</select>
        </div>
        {filtered.length === 0 && <div className="empty-card">No models match these filters.</div>}
        <div className="registry-models">{filtered.slice(0,limit).map(m => <details className="cap-card" key={m.id}>
          <summary><strong>{m.name}</strong><span className="subtle-pill">{m.freeTierStatus.replaceAll("_", " ")}</span></summary>
          <p>{m.description}</p><dl className="model-details">
            <dt>Provider</dt><dd>{providers.find(p => p.id === m.providerId)?.name ?? m.providerId}</dd>
            <dt>Model ID</dt><dd>{m.modelKey}</dd><dt>Version</dt><dd>{m.version ?? "Unknown"}</dd>
            <dt>Capabilities</dt><dd>{m.capabilities.join(", ") || "Unknown"}</dd>
            <dt>Modalities</dt><dd>{m.inputModalities.join(", ") || "Unknown"} → {m.outputModalities.join(", ") || "Unknown"}</dd>
            <dt>Context / output</dt><dd>{m.contextWindow?.toLocaleString() ?? "Unknown"} / {m.maxOutputTokens?.toLocaleString() ?? "Unknown"}</dd>
            <dt>Streaming</dt><dd>{m.streaming === null ? "Unknown" : m.streaming ? "Listed" : "Not listed"}</dd>
            <dt>Tools / structured output</dt><dd>{m.toolCalling === null ? "Unknown" : m.toolCalling ? "Listed" : "Not listed"} / {m.structuredOutput === null ? "Unknown" : m.structuredOutput ? "Listed" : "Not listed"}</dd>
            <dt>Verification</dt><dd>{m.verificationStatus} · {m.verifiedAt ?? "No date"}</dd>
          </dl><a className="text-link" href={m.sourceUrl} target="_blank" rel="noreferrer">Metadata source <ExternalLink size={13}/></a>
        </details>)}</div>
        {filtered.length > limit && <button className="secondary" onClick={() => setLimit(v => v + 30)}>Show more</button>}
      </section>
    </>}
  </>;
}
