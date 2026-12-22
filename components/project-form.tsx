"use client";
import { useState, type FormEvent } from "react";
import { projectTypes, projectStatuses, type Project } from "@/lib/projects/types";
type Values = { name: string; description: string; project_type: string; status: string };
export function ProjectForm({ initial, busy, error, onSave }: { initial?: Project; busy: boolean; error: string; onSave: (v: Values) => void }) {
  const [values, setValues] = useState<Values>({ name: initial?.name ?? "", description: initial?.description ?? "", project_type: initial?.project_type ?? "Website", status: initial?.status ?? "Draft" });
  function submit(e: FormEvent) { e.preventDefault(); onSave(values); }
  return <form className="project-form" onSubmit={submit}>
    <label>Project name<input className="field" required maxLength={100} value={values.name} onChange={e => setValues({ ...values, name: e.target.value })}/></label>
    <label>Description<textarea className="field" maxLength={2000} value={values.description} onChange={e => setValues({ ...values, description: e.target.value })}/></label>
    <label>Project type<select className="field" value={values.project_type} onChange={e => setValues({ ...values, project_type: e.target.value })}>{projectTypes.map(t => <option key={t}>{t}</option>)}</select></label>
    <label>Status<select className="field" value={values.status} onChange={e => setValues({ ...values, status: e.target.value })}>{projectStatuses.map(t => <option key={t}>{t}</option>)}</select></label>
    {error && <p role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? "Saving…" : "Save project"}</button>
  </form>;
}