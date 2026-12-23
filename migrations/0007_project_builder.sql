CREATE TABLE project_specifications (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  specification TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE project_plans (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workflow_id TEXT REFERENCES agent_workflows(id) ON DELETE SET NULL,
  plan TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','proposed','approved')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX project_plans_project_idx ON project_plans(project_id,created_at DESC);
ALTER TABLE project_files ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
ALTER TABLE project_files ADD COLUMN created_by TEXT NOT NULL DEFAULT 'user';
ALTER TABLE project_files ADD COLUMN change_description TEXT NOT NULL DEFAULT '';
ALTER TABLE project_files ADD COLUMN parent_version INTEGER;
ALTER TABLE project_files ADD COLUMN byte_size INTEGER NOT NULL DEFAULT 0;
ALTER TABLE project_files ADD COLUMN search_terms TEXT NOT NULL DEFAULT '';
CREATE INDEX project_file_history_idx ON project_files(project_id,file_path,version DESC);
CREATE TABLE project_directories (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  path TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(project_id,path)
);
CREATE TABLE project_checkpoints (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES project_checkpoints(id) ON DELETE SET NULL,
  description TEXT NOT NULL, created_by TEXT NOT NULL, snapshot TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX project_checkpoints_project_idx ON project_checkpoints(project_id,created_at DESC);
CREATE TABLE project_assets (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES project_files(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL, byte_size INTEGER NOT NULL, source TEXT NOT NULL, license TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX project_assets_project_idx ON project_assets(project_id,created_at DESC);
CREATE TABLE project_change_logs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX project_change_logs_project_idx ON project_change_logs(project_id,created_at DESC);
CREATE TABLE project_task_context_files (
  task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES project_files(id) ON DELETE CASCADE,
  PRIMARY KEY(task_id,file_id)
);
