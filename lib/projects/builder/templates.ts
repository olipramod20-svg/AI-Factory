import catalog from "./templates.json";
import type { Category, Specification } from "./specification";
export interface Template {
  id:string; name:string; description:string; category:Category; technologies:string[]; instructions:string; limitations:string; files:Record<string,string>;
}
export const templates=catalog as unknown as Template[];
export function selectTemplate(spec:Specification,requested?:string) {
  if (requested) {
    const t=templates.find(t=>t.id===requested); if (!t) throw new Error("Unknown template."); return t;
  }
  const tech=spec.technologies.map(t=>t.toLowerCase());
  const preferred=templates.find(t=>t.category===spec.category && t.technologies.some(x=>tech.includes(x.toLowerCase())));
  if (preferred) return preferred;
  if (spec.category==="website" || spec.category==="web_app" || spec.category==="business" || spec.category==="ai") {
    const web=templates.find(t=>["next","vite-react","static"].includes(t.id) && t.technologies.some(x=>tech.includes(x.toLowerCase())));
    if (web) return web;
  }
  return templates.find(t=>t.category===spec.category) ??
    templates.find(t=>t.id===(spec.category==="software" ? "node-cli" : "vite-react"))!;
}
