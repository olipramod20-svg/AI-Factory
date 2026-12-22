PRAGMA foreign_keys = ON;
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
  avatar_url TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE projects (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id),
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  project_type TEXT NOT NULL CHECK(project_type IN ('Website','Game','App','Research','Creative','Software','AI tool','Business')),
  status TEXT NOT NULL CHECK(status IN ('Draft','Active','Completed','Published')),
  visibility TEXT NOT NULL DEFAULT 'shared' CHECK(visibility IN ('shared','private')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX projects_user_idx ON projects(user_id);
CREATE INDEX projects_updated_idx ON projects(visibility, updated_at DESC);
CREATE TABLE project_files (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL, file_type TEXT NOT NULL, storage_key TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(project_id, file_path, version)
);
CREATE INDEX files_project_idx ON project_files(project_id);
CREATE TABLE ai_providers (
  id TEXT PRIMARY KEY, provider_name TEXT NOT NULL, provider_type TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE ai_models (
  id TEXT PRIMARY KEY, provider_id TEXT NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
  model_name TEXT NOT NULL, capabilities TEXT NOT NULL DEFAULT '[]', access_type TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)), health_status TEXT NOT NULL DEFAULT 'unknown',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX models_provider_idx ON ai_models(provider_id);
CREATE TABLE agent_tasks (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_type TEXT NOT NULL, task_description TEXT NOT NULL, status TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX tasks_project_idx ON agent_tasks(project_id);
CREATE TABLE project_runs (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  run_type TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT
);
CREATE INDEX runs_project_idx ON project_runs(project_id);
CREATE TABLE github_repositories (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  repository_name TEXT NOT NULL, repository_url TEXT NOT NULL, visibility TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX repositories_project_idx ON github_repositories(project_id);
CREATE INDEX repositories_user_idx ON github_repositories(user_id);
