import type { TaskCategory } from "../ai/router/types";

export const agentIds = ["manager","planner","research","architect","developer","assets","tester","deployment"] as const;
export type AgentId = typeof agentIds[number];
export interface AgentProfile {
  id: AgentId; name: string; role: string; description: string; instructions: string;
  category: TaskCategory; capabilities: string[]; modelPreference: string;
  inputSchema: Record<string,unknown>; outputSchema: Record<string,unknown>; maxRetries: number;
}
const resultSchema = {type:"object",properties:{summary:{type:"string"},artifact:{type:"string"}},required:["summary","artifact"]};
const planSchema = {type:"object",properties:{tasks:{type:"array",items:{type:"object",
  properties:{key:{type:"string"},title:{type:"string"},description:{type:"string"},agent:{type:"string"},
    dependsOn:{type:"array",items:{type:"string"}}},required:["key","title","description","agent","dependsOn"]}}},required:["tasks"]};
const fileSchema = {...resultSchema,properties:{...resultSchema.properties,files:{type:"array",items:{type:"object",
  properties:{path:{type:"string"},content:{type:"string"}},required:["path","content"]}}},required:["summary","artifact","files"]};
const make = (id: AgentId, name: string, role: string, description: string, instructions: string,
  category: TaskCategory, capabilities: string[], modelPreference: string): AgentProfile =>
  ({ id, name, role, description, instructions, category, capabilities, modelPreference,
    inputSchema: {type:"object",properties:{request:{type:"string"},artifacts:{type:"array",items:{type:"string"}}},required:["request"]}, outputSchema: resultSchema,
    maxRetries: 2 });
export const agents: readonly AgentProfile[] = [
  make("manager","Manager Agent","Coordination","Coordinates workflow and reviews.","Summarize progress and coordinate the next steps.","reasoning",["reasoning"],"reasoning"),
  { ...make("planner","Planner Agent","Planning","Produces a dependency-based plan.","Break the request into a concise task graph.","reasoning",["reasoning"],"reasoning"), outputSchema: planSchema },
  make("research","Research Agent","Research","Analyzes provided material and identifies constraints.","Analyze supplied material. Do not invent sources or claim retrieval.","research",["research"],"research"),
  make("architect","Architect Agent","Architecture","Designs application structures.","Describe components, data structures and interfaces.","architecture",["coding","reasoning"],"reasoning"),
  { ...make("developer","Developer Agent","Implementation","Produces implementation proposals and code artifacts.","Produce the requested implementation as a text artifact. Do not claim files were applied or code executed.","coding",["coding"],"coding"), outputSchema:fileSchema },
  make("assets","Asset Creator Agent","Assets","Plans assets and records provenance.","Describe needed assets and known provenance. Do not claim assets were generated.","documents",["text"],"text"),
  make("tester","Tester Agent","Testing","Designs tests and evaluates supplied results.","Propose test cases. Distinguish proposed tests from actual results.","reasoning",["reasoning"],"reasoning"),
  make("deployment","Deployment Agent","Deployment preparation","Prepares deployment checklists.","Prepare a deployment checklist. Do not deploy or claim deployment occurred.","documents",["text"],"text")
];
export function isAgent(value: unknown): value is AgentId { return agentIds.some(id => id === value); }
export function profile(id: AgentId) { return agents.find(a => a.id === id)!; }
