export const projectTypes = ["Website", "Game", "App", "Research", "Creative", "Software", "AI tool", "Business"] as const;
export const projectStatuses = ["Draft", "Active", "Completed", "Published"] as const;
export type ProjectType = typeof projectTypes[number];
export type ProjectStatus = typeof projectStatuses[number];
export type Project = { id: string; name: string; description: string; project_type: ProjectType; status: ProjectStatus; visibility: "shared"; created_at: string; updated_at: string };
export type Stats = { total: number; active: number; completed: number; published: number };
export type ProjectInput = Pick<Project, "name" | "description" | "project_type" | "status">;
export function validateProject(value: unknown): ProjectInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Provide a project object.");
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.trim().length > 100) throw new Error("Project name must contain 1–100 characters.");
  if (v.description !== undefined && (typeof v.description !== "string" || v.description.length > 2000)) throw new Error("Description must be at most 2,000 characters.");
  if (!projectTypes.includes(v.project_type as ProjectType)) throw new Error("Select a valid project type.");
  if (!projectStatuses.includes(v.status as ProjectStatus)) throw new Error("Select a valid project status.");
  return { name: v.name.trim(), description: typeof v.description === "string" ? v.description.trim() : "", project_type: v.project_type as ProjectType, status: v.status as ProjectStatus };
}