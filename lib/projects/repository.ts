import type { Database } from "../db/types";
import type { Project, ProjectInput, Stats } from "./types";
const columns = "id, name, description, project_type, status, visibility, created_at, updated_at";
export class ProjectRepository {
  constructor(private db: Database) {}
  async list(): Promise<Project[]> {
    return (await this.db.prepare("SELECT " + columns + " FROM projects WHERE visibility = 'shared' ORDER BY updated_at DESC, id").all<Project>()).results;
  }
  get(id: string): Promise<Project | null> {
    return this.db.prepare("SELECT " + columns + " FROM projects WHERE id = ? AND visibility = 'shared'").bind(id).first<Project>();
  }
  async create(input: ProjectInput): Promise<Project> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await this.db.prepare("INSERT INTO projects (id, name, description, project_type, status, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'shared', ?, ?)")
      .bind(id, input.name, input.description, input.project_type, input.status, now, now).run();
    const project = await this.get(id);
    if (!project) throw new Error("Project could not be loaded after creation.");
    return project;
  }
  async update(id: string, input: ProjectInput): Promise<Project | null> {
    if (!await this.get(id)) return null;
    await this.db.prepare("UPDATE projects SET name = ?, description = ?, project_type = ?, status = ?, updated_at = ? WHERE id = ? AND visibility = 'shared'")
      .bind(input.name, input.description, input.project_type, input.status, new Date().toISOString(), id).run();
    return this.get(id);
  }
  async delete(id: string): Promise<boolean> {
    if (!await this.get(id)) return false;
    await this.db.prepare("DELETE FROM projects WHERE id = ? AND visibility = 'shared'").bind(id).run();
    return true;
  }
  async stats(): Promise<Stats> {
    const row = await this.db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(status = 'Active'), 0) AS active, COALESCE(SUM(status = 'Completed'), 0) AS completed, COALESCE(SUM(status = 'Published'), 0) AS published FROM projects WHERE visibility = 'shared'").first<Stats>();
    if (!row) throw new Error("Statistics unavailable.");
    return row;
  }
}