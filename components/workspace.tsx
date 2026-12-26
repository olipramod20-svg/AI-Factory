"use client";
import { ModelCenter } from "./model-center";
import { RoutingCenter } from "./routing-center";
import { AgentCenter } from "./agent-center";
import { ProjectBuilder } from "./project-builder";
import { GithubBrowser } from "./github-browser";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowDownLeft, ArrowRight, Bell, Check, ChevronDown, ChevronRight, CircleHelp, CirclePlus, Clock3, Command, Database, FileStack, FolderOpen, Layers3, Menu, Moon, PanelLeftClose, Plus, Rocket, Search, Settings2, Sparkles, Sun, Trash2, UserRound, X } from "lucide-react";
import { navigation, capabilities } from "./navigation";
import { FactoryIllustration } from "./illustration";
import { ProjectForm } from "./project-form";
import { projectTypes, type Project, type Stats } from "@/lib/projects/types";

type Data = { projects: Project[]; stats: Stats };
const emptyStats: Stats = { total: 0, active: 0, completed: 0, published: 0 };
const promptPlaceholder = "Describe what you want to build... For example, create a modern 3D racing game with realistic environments, multiple cars and a playable menu.";

function Logo() {
  return <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 40 40" fill="none"><path d="M20 5 34 13 20 21 6 13 20 5Z" fill="#a8c7ff"/><path d="M6 13 20 21v14L6 27V13Z" fill="#4086ff"/><path d="m20 21 14-8v14l-14 8V21Z" fill="#7163ff"/><path d="m11 13 9-5 9 5-9 5-9-5Z" stroke="#e0ecff"/></svg></span>;
}

export function Workspace({ path }: { path: string[] }) {
  const section = path[0] ?? "";
  const current = navigation.find(n => n.path === (section ? "/" + section : "/"));
  const title = current?.label ?? "Workspace";
  const [data, setData] = useState<Data>({ projects: [], stats: emptyStats });
  const [state, setState] = useState<"loading" | "ready" | "unconfigured" | "error">("loading");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [panel, setPanel] = useState<"search" | "notifications" | "account" | "theme" | "create" | "edit" | "delete" | null>(null);
  const [mobile, setMobile] = useState(false);
  const [query, setQuery] = useState("");
  const [prompt, setPrompt] = useState("");
  const [type, setType] = useState<string>("Website");
  const [mode, setMode] = useState("Automatic");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [revision, setRevision] = useState(0);
  const project = data.projects.find(p => p.id === path[1]);
  useEffect(() => {
    const saved = localStorage.getItem("factory-theme");
    if (saved === "light" || saved === "dark") setTheme(saved);
  }, []);
  useEffect(() => {
    let cancelled = false;
    setState("loading");
    Promise.all([fetch("/api/v1/projects"), fetch("/api/v1/dashboard/stats")]).then(async ([p,s]) => {
      if (p.status === 503 || s.status === 503) { if (!cancelled) setState("unconfigured"); return; }
      if (!p.ok || !s.ok) throw new Error("Unable to load workspace");
      const projects = await p.json() as { data: Project[] };
      const stats = await s.json() as { data: Stats };
      if (!cancelled) { setData({ projects: projects.data, stats: stats.data }); setState("ready"); }
    }).catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, [revision]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") { setPanel(null); setMobile(false); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPanel("search"); }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function changeTheme(t: "dark" | "light") { setTheme(t); localStorage.setItem("factory-theme", t); setPanel(null); }
  function openPanel(p: typeof panel) { setActionError(""); setPanel(panel === p ? null : p); }
  async function saveProject(values: { name: string; description: string; project_type: string; status: string }) {
    setBusy(true); setActionError("");
    try {
      const response = await fetch(panel === "edit" && project ? "/api/v1/projects/" + project.id : "/api/v1/projects", {
        method: panel === "edit" ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values)
      });
      const result = await response.json() as { error?: { message: string } };
      if (!response.ok) throw new Error(result.error?.message ?? "Could not save project.");
      setPanel(null); setRevision(v => v + 1);
      if (panel === "create") window.location.assign("/projects");
    } catch (e) { setActionError(e instanceof Error ? e.message : "Could not save project."); }
    finally { setBusy(false); }
  }
  async function deleteProject() {
    if (!project) return;
    setBusy(true); setActionError("");
    try {
      const r = await fetch("/api/v1/projects/" + project.id, { method: "DELETE" });
      if (!r.ok) throw new Error("Could not delete project.");
      window.location.assign("/projects");
    } catch (e) { setActionError(e instanceof Error ? e.message : "Could not delete project."); setBusy(false); }
  }
  function submitPrompt(e: FormEvent) {
    e.preventDefault();
    if (prompt.trim().length < 12) { setNotice("Enter at least 12 characters to describe your project."); return; }
    window.location.assign("/project-builder?request="+encodeURIComponent(prompt.trim()));
  }
  const stats = [
    { label: "Total projects", value: data.stats.total, icon: Layers3, color: "blue" },
    { label: "Active projects", value: data.stats.active, icon: Activity, color: "violet" },
    { label: "Completed", value: data.stats.completed, icon: Check, color: "cyan" },
    { label: "Published", value: data.stats.published, icon: Rocket, color: "amber" },
  ];
  const statusText = state === "unconfigured" ? "Storage not connected" : state === "error" ? "Storage unavailable" : state === "loading" ? "Loading workspace" : "Storage connected";
  let body: ReactNode;
  if (!section) {
    body = <>
      <div className="welcome"><div className="eyebrow"><span className="eyebrow-line"/> WORKSPACE OVERVIEW</div>
        <h1>Welcome to AI Factory<span className="heading-dot">.</span></h1>
        <p>Your autonomous AI development workspace.</p>
      </div>
      <section className="command-card">
        <div className="command-head"><div className="command-icon"><Sparkles size={20}/></div>
          <div><div className="eyebrow">AI COMMAND CENTER</div><h2>What would you like to build?</h2></div>
        </div>
        <FactoryIllustration/>
        <form onSubmit={submitPrompt}>
          <label className="sr-only" htmlFor="prompt">Project prompt</label>
          <textarea id="prompt" value={prompt} onChange={e => { setPrompt(e.target.value); setNotice(""); }} placeholder={promptPlaceholder} maxLength={8000}/>
          <div className="command-actions">
            <div className="select-wrap"><Layers3 size={15}/><select aria-label="Project type" value={type} onChange={e => setType(e.target.value)}>{projectTypes.map(t => <option key={t}>{t}</option>)}</select><ChevronDown size={14}/></div>
            <div className="select-wrap"><Settings2 size={15}/><select aria-label="Execution mode" value={mode} onChange={e => setMode(e.target.value)}><option>Automatic</option><option>Manual</option></select><ChevronDown size={14}/></div>
            <button className="primary generate" type="submit"><Sparkles size={16}/> Generate project <ArrowRight size={16}/></button>
          </div>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
        </form>
      </section>
      <section className="section-block"><div className="section-heading"><div><div className="eyebrow">WORKSPACE METRICS</div><h2>Project overview</h2></div><span className="connection"><i/> {statusText}</span></div>
        <div className="stats-grid">{stats.map(({label,value,icon:Icon,color}) => <article className="stat-card" key={label}><div className={"stat-icon " + color}><Icon size={19}/></div><strong>{state === "ready" ? value : "—"}</strong><span>{label}</span></article>)}</div>
      </section>
      <section className="section-block"><div className="section-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>Recent projects</h2></div><a className="text-link" href="/projects">View all <ArrowRight size={15}/></a></div>
        <ProjectList projects={data.projects.slice(0,5)} state={state} onCreate={() => openPanel("create")}/>
      </section>
      <section className="section-block"><div className="section-heading"><div><div className="eyebrow">PLATFORM ROADMAP</div><h2>Factory capabilities</h2></div><span className="subtle-pill">Planned</span></div>
        <div className="cap-grid">{capabilities.map(({title,description,icon:Icon}) => <article className="cap-card" key={title}><div className="cap-icon"><Icon size={19}/></div><h3>{title}</h3><p>{description}</p></article>)}</div>
      </section>
    </>;
  } else if (section === "projects" && !path[1]) {
    body = <><div className="page-heading"><div><div className="eyebrow">WORKSPACE</div><h1>My projects</h1><p>Manage your project workspace.</p></div><button className="primary" onClick={() => openPanel("create")}><Plus size={17}/> New project</button></div>
      <ProjectList projects={data.projects} state={state} onCreate={() => openPanel("create")}/></>;
  } else if (section === "projects" && path[1]) {
    body = <><a href="/projects" className="text-link"><ArrowDownLeft size={16}/> All projects</a>
      {state === "loading" ? <p>Loading project…</p> : project ? <><div className="page-heading"><div><div className="eyebrow">PROJECT DETAILS</div><h1>{project.name}</h1><p>{project.description || "No description provided."}</p></div></div>
        <div className="detail-card"><div className="detail-meta"><span>{project.project_type}</span><span>{project.status}</span><span>Created {formatDate(project.created_at)}</span><span>Updated {formatDate(project.updated_at)}</span></div>
          <div className="command-actions"><a className="primary" href={"/project-builder?id="+project.id}>Open workspace</a><button className="secondary" onClick={() => openPanel("edit")}>Edit project</button><button className="secondary" onClick={() => openPanel("delete")}><Trash2 size={16}/> Delete</button></div>
        </div></> : <p role="status">Project unavailable or not found.</p>}</>;
  } else if (section === "router") {
    body = <RoutingCenter/>;
  } else if (section === "project-builder") {
    body = <ProjectBuilder/>;
  } else if (section === "github-center") {
    body = <GithubBrowser/>;
  } else if (section === "agent-center") {
    body = <AgentCenter/>;
  } else if (section === "model-center") {
    body = <ModelCenter/>;
  } else if (section === "settings") {
    body = <><div className="page-heading"><div><div className="eyebrow">WORKSPACE</div><h1>Settings</h1><p>Personalize this browser’s workspace appearance.</p></div></div>
      <div className="detail-card"><h2>Appearance</h2><div className="command-actions"><button className="secondary" onClick={() => changeTheme("dark")}><Moon size={16}/> Dark {theme === "dark" && <Check size={14}/>}</button><button className="secondary" onClick={() => changeTheme("light")}><Sun size={16}/> Light {theme === "light" && <Check size={14}/>}</button></div></div></>;
  } else {
    body = <><div className="page-heading"><div><div className="eyebrow">FACTORY WORKSPACE</div><h1>{title}</h1><p>{current ? "A planned part of the AI Factory platform." : "This page could not be found."}</p></div></div>
      <div className="empty-card"><div className="empty-icon"><Clock3 size={24}/></div><h2>{current ? "In development" : "Page not found"}</h2><p>{current ? "This workspace is planned for a later phase. Its tools are not available yet." : "Return to the dashboard to continue."}</p><a className="secondary" href="/">Back to dashboard <ArrowRight size={15}/></a></div></>;
  }
  return <div className={"app-shell " + theme}>
    {mobile && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobile(false)}/>}
    <aside className={"sidebar " + (mobile ? "shown" : "")}>
      <a className="brand" href="/"><Logo/><span>AI FACTORY<small>DEVELOPMENT WORKSPACE</small></span></a>
      <button className="mobile-close icon-button" aria-label="Close navigation" onClick={() => setMobile(false)}><PanelLeftClose size={18}/></button>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Main navigation">{navigation.map(({label,path:href,icon:Icon},i) => <div key={href}>{(i === 3 || i === 9 || href === "/settings") && <div className="nav-caption">{i === 3 ? "BUILD TOOLS" : i === 9 ? "MANAGEMENT" : "PREFERENCES"}</div>}
        <a href={href} className={"nav-link " + ((section === "" && href === "/") || (section && href === "/" + section) ? "active" : "")} aria-current={((section === "" && href === "/") || href === "/" + section) ? "page" : undefined}><Icon size={18}/><span>{label}</span></a></div>)}</nav>
      <div className="sidebar-footer"><div className="footer-symbol"><Command size={17}/></div><div>AI Factory<small>Foundation · v0.1</small></div></div>
    </aside>
    <div className="main-column">
      <header className="topbar"><div className="top-title"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu size={20}/></button><span>Workspace</span><ChevronRight size={14}/><strong>{title}</strong></div>
        <div className="top-actions"><button className="search-trigger" onClick={() => { setQuery(""); openPanel("search"); }}><Search size={16}/><span>Search projects</span><kbd>⌘ K</kbd></button>
          <button className="icon-button" aria-label="Notifications" onClick={() => openPanel("notifications")}><Bell size={18}/></button>
          <button className="icon-button" aria-label="Theme settings" onClick={() => openPanel("theme")}><Sun size={18}/></button>
          <button className="account-trigger" aria-label="Account menu" onClick={() => openPanel("account")}><span><UserRound size={17}/></span><ChevronDown size={13}/></button>
        </div>
      </header>
      <main className="content">{body}</main>
    </div>
    {panel && <div className="overlay" onMouseDown={() => setPanel(null)}><section className="dialog" role="dialog" aria-modal="true" aria-label={panel} onMouseDown={e => e.stopPropagation()}>
      <button className="dialog-close icon-button" aria-label="Close dialog" onClick={() => setPanel(null)}><X size={18}/></button>
      {panel === "search" && <><h2>Search projects</h2><input autoFocus className="field" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by project name…"/>
        {state !== "ready" ? <p>{statusText}</p> : data.projects.filter(p => p.name.toLowerCase().includes(query.toLowerCase())).map(p => <a className="search-result" key={p.id} href={"/projects/" + p.id}><FolderOpen size={16}/>{p.name}<ChevronRight size={14}/></a>)}
        {state === "ready" && !data.projects.some(p => p.name.toLowerCase().includes(query.toLowerCase())) && <p>No matching projects.</p>}</>}
      {panel === "notifications" && <><h2>Notifications</h2><p><Bell size={16}/> No notifications yet. Activity notifications are planned.</p></>}
      {panel === "account" && <><h2>Account</h2><p><CircleHelp size={16}/> Account management is not connected in this phase.</p></>}
      {panel === "theme" && <><h2>Appearance</h2><div className="command-actions"><button className="secondary" onClick={() => changeTheme("dark")}><Moon size={16}/> Dark</button><button className="secondary" onClick={() => changeTheme("light")}><Sun size={16}/> Light</button></div></>}
      {(panel === "create" || panel === "edit") && <><h2>{panel === "create" ? "Create project" : "Edit project"}</h2>
        {state !== "ready" ? <p><Database size={16}/> Connect workspace storage before creating projects.</p> : <ProjectForm initial={panel === "edit" ? project : undefined} busy={busy} error={actionError} onSave={saveProject}/>}</>}
      {panel === "delete" && <><h2>Delete project?</h2><p>This permanently deletes {project?.name} and its related records.</p><button className="danger" disabled={busy} onClick={deleteProject}>{busy ? "Deleting…" : "Confirm deletion"}</button>{actionError && <p role="alert">{actionError}</p>}</>}
    </section></div>}
  </div>;
}

function formatDate(date: string) {
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
function ProjectList({ projects, state, onCreate }: { projects: Project[]; state: string; onCreate: () => void }) {
  if (state !== "ready" || !projects.length) return <div className="empty-card">
    <div className="empty-icon"><FileStack size={23}/></div>
    <div><h3>{state === "loading" ? "Loading projects…" : state === "error" ? "Projects unavailable" : state === "unconfigured" ? "Connect your workspace storage" : "No projects yet"}</h3>
      <p>{state === "unconfigured" ? "Configure a D1 binding to store and view projects." : state === "error" ? "Check the workspace connection and try again." : state === "loading" ? "Fetching workspace data." : "Create your first project to start organizing your work."}</p></div>
    {state === "ready" && <button className="secondary" onClick={onCreate}><CirclePlus size={16}/> Create project</button>}
  </div>;
  return <div className="table-wrap"><table><thead><tr><th>Project</th><th>Type</th><th>Status</th><th>Created</th><th>Updated</th><th><span className="sr-only">Open</span></th></tr></thead>
    <tbody>{projects.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.project_type}</td><td><span className="subtle-pill">{p.status}</span></td><td>{formatDate(p.created_at)}</td><td>{formatDate(p.updated_at)}</td><td><a className="text-link" href={"/projects/" + p.id}>Open <ArrowRight size={14}/></a></td></tr>)}</tbody></table></div>;
}
