CREATE TABLE agent_workflows (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  request TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active','paused','completed','cancelled','failed')),
  limits_json TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
ALTER TABLE agent_tasks ADD COLUMN workflow_id TEXT REFERENCES agent_workflows(id) ON DELETE CASCADE;
ALTER TABLE agent_tasks ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE agent_tasks ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agent_tasks ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agent_tasks ADD COLUMN started_at TEXT;
ALTER TABLE agent_tasks ADD COLUMN completed_at TEXT;
ALTER TABLE agent_tasks ADD COLUMN failure TEXT;
ALTER TABLE agent_tasks ADD COLUMN lease_id TEXT;
ALTER TABLE agent_tasks ADD COLUMN lease_until TEXT;
ALTER TABLE agent_tasks ADD COLUMN model_id TEXT;
ALTER TABLE agent_tasks ADD COLUMN calls INTEGER NOT NULL DEFAULT 0;
CREATE INDEX agent_tasks_workflow_idx ON agent_tasks(workflow_id, status, priority);
CREATE INDEX agent_workflows_project_idx ON agent_workflows(project_id, created_at DESC);
CREATE TABLE agent_dependencies (
  task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  depends_on TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  PRIMARY KEY(task_id, depends_on), CHECK(task_id <> depends_on)
);
CREATE TABLE agent_artifacts (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  workflow_id TEXT NOT NULL REFERENCES agent_workflows(id) ON DELETE CASCADE,
  content TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE agent_messages (
  id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES agent_workflows(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES agent_tasks(id) ON DELETE CASCADE,
  sender TEXT NOT NULL, recipient TEXT NOT NULL, type TEXT NOT NULL,
  content TEXT NOT NULL, artifact_refs TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL
);
CREATE INDEX agent_messages_workflow_idx ON agent_messages(workflow_id, created_at DESC);
CREATE TABLE agent_reviews (
  id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES agent_workflows(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  reviewer TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('approved','warnings','changes_requested','rejected')),
  feedback TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX agent_reviews_workflow_idx ON agent_reviews(workflow_id, created_at DESC);
