import type { ProjectType } from "../types";
export const categories = ["website","web_app","mobile","desktop","game_2d","game_3d","api","ai","research","business","software"] as const;
export type Category = typeof categories[number];
export interface Specification {
  name:string; category:Category; objective:string; audience:string; features:string[];
  requirements:string[]; nonFunctional:string[]; design:string; technologies:string[];
  database:string; authentication:string; api:string; assets:string[]; deployment:string;
  testing:string[]; constraints:string[]; assumptions:string[]; questions:string[]; originalRequest:string;
}
const rules: [Category,RegExp][] = [
  ["game_3d",/\b(3d|three\.js|three dimensional)\b.*\b(game|explor|world)|\b(game|explor)\b.*\b3d\b/i],
  ["game_2d",/\b(game|games|phaser|canvas)\b/i],
  ["mobile",/\b(mobile|android|ios|iphone|react native|expo)\b/i],
  ["desktop",/\b(desktop|electron|windows app|mac app)\b/i],
  ["api",/\b(api|backend|back.end|rest service)\b/i],
  ["ai",/\b(ai|llm|machine learning|chatbot)\b/i],
  ["research",/\b(research|literature review|study)\b/i],
  ["business",/\b(business|finance|inventory|productivity|ecommerce|e-commerce)\b/i],
  ["web_app",/\b(web app|dashboard|application)\b/i],
  ["website",/\b(website|portfolio|landing page|site)\b/i]
];
export function detectCategory(text:string): Category {
  const matches=rules.map(([category,pattern])=>({category,index:text.search(pattern)})).filter(m=>m.index>=0);
  const game3d=matches.find(m=>m.category==="game_3d");
  if (game3d) return game3d.category;
  return matches.sort((a,b)=>a.index-b.index)[0]?.category ?? "software";
}
export function projectType(category:Category): ProjectType {
  if (category==="website") return "Website";
  if (category.startsWith("game")) return "Game";
  if (category==="research") return "Research";
  if (category==="ai") return "AI tool";
  if (category==="business") return "Business";
  if (category==="software" || category==="api" || category==="desktop") return "Software";
  return "App";
}
const techPatterns: [string,RegExp][] = [["React",/\breact\b/i],["Next.js",/\bnext\.?(js)?\b/i],["Vite",/\bvite\b/i],
  ["TypeScript",/\btypescript\b/i],["JavaScript",/\bjavascript\b/i],["Three.js",/\bthree\.js\b/i],
  ["Phaser",/\bphaser\b/i],["Node.js",/\bnode\.?(js)?\b/i],["Python",/\bpython\b/i],["Cloudflare",/\bcloudflare\b/i]];
export function inferSpecification(request:string, name?:string, category?:Category): Specification {
  const text=request.trim();
  const detected=category ?? detectCategory(text);
  const title=name?.trim() || text.replace(/^(build|create|make|develop)\s+(a|an|the)?\s*/i,"").split(/[.!?\n]/)[0].trim().slice(0,70) || "Untitled project";
  const featureClause=text.match(/\bwith\s+([^.!?\n]+)/i)?.[1] ?? "";
  const features=featureClause.split(/,|\s+and\s+/i).map(s=>s.trim()).filter(Boolean).slice(0,12);
  const design=/\bresponsive\b/i.test(text) ? "Responsive layout" : /\bmodern\b/i.test(text) ? "Modern design" : "";
  return {name:title,category:detected,objective:text, audience:"",features,requirements:[],
    nonFunctional:/\bresponsive\b/i.test(text) ? ["Responsive across screen sizes"] : [],design,technologies:techPatterns.filter(([,p])=>p.test(text)).map(([t])=>t),
    database:/\b(database|sqlite|postgres|storage)\b/i.test(text) ? "Requested" : "",
    authentication:/\b(login|sign.in|authentication)\b/i.test(text) ? "Requested" : "",
    api:/\b(api|endpoint|rest)\b/i.test(text) ? "Requested" : "",assets:[],deployment:"",testing:[],
    constraints:[],assumptions:["Category inferred from the request unless supplied."],
    questions:text.length<35 ? ["What are the main features and intended audience?"] : [], originalRequest:text};
}
export function validateSpec(value:unknown): Specification {
  if (!value || typeof value!=="object" || Array.isArray(value)) throw new Error("Invalid specification.");
  const v=value as Record<string,unknown>;
  if (!categories.some(c=>c===v.category)) throw new Error("Unknown project category.");
  for (const k of ["name","objective","audience","design","database","authentication","api","deployment","originalRequest"]) {
    if (typeof v[k]!=="string" || (v[k] as string).length>6000) throw new Error("Invalid specification field: "+k);
  }
  if (!(v.name as string).trim() || (v.name as string).length>100 || !(v.objective as string).trim()) throw new Error("Name and objective are required.");
  for (const k of ["features","requirements","nonFunctional","technologies","assets","testing","constraints","assumptions","questions"]) {
    const a=v[k];
    if (!Array.isArray(a) || a.length>50 || !a.every(x=>typeof x==="string" && x.length<=1000)) throw new Error("Invalid specification field: "+k);
  }
  return v as unknown as Specification;
}
