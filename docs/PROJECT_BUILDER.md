# Project Builder

The Project Builder connects the existing project repository, D1 and R2 storage, model router and Phase 4 orchestrator. It creates a specification and a versioned workspace. Generated code is stored as text. No generated project is executed by the application Worker.

## Creation and planning

Create a project from a description, optionally supplying a name and category. Local inference extracts explicit technology mentions, a feature clause and a few design preferences. The draft records assumptions and questions. The optional AI suggestion uses the router and returns a specification for the user to save.

A draft plan contains the stack, architecture outline, file list, milestones, dependencies, design, testing and acceptance notes. These fields come from category templates. The Phase 4 planner supplies a validated task graph when an eligible model is available. The plan records its source and workflow ID. Approving the plan initializes missing starter files, creates a checkpoint and approves the planner task. Existing files are preserved.

Run the next task in Project Builder or run ready tasks in Agent Center. Review results in Agent Center. Approved developer output is applied explicitly using the existing Apply files action. A modification or refactor request creates a Phase 4 workflow. Relevant file contents and versions are selected from project metadata. An existing file can be changed by an agent only when its current version was included in that task's context and the output supplies the matching expectedVersion. Large files that do not fit the context budget cannot be modified by the agent.

## Templates

The catalog is in lib/projects/builder/templates.json. Each entry contains an ID, name, description, category, technologies, files, instructions and limitations. Available starters include static HTML, React/Vite, Next.js, Node HTTP and CLI, Cloudflare Workers, Canvas, Phaser, Three.js, Expo, Electron and Markdown research. Business and AI projects can start from the React application. The React starter has no AI provider integration. Templates contain initial files, not completed applications. Some dependency versions use npm's latest tag and need to be resolved and checked by the project owner.

To add a starter, add a catalog entry with unique ID and complete file contents. Update category selection in templates.ts and add tests for its file metadata. The template listing API exposes file names and instructions.

## Files and versions

D1 stores version metadata, directories, checkpoints, asset provenance and change logs. R2 stores file contents. Updates append revisions. Deletion appends a tombstone. Rename and copy reference the original content. Restoring a file or checkpoint creates new revisions. Checkpoints store file IDs and compare current file references with the snapshot. Existing project files from Phase 4 remain readable.

Search uses file names and terms extracted when text files are saved. This supports extension and basic symbol searches without reading every R2 object. Older files have no search terms until saved again. The editor provides tabs, basic syntax highlighting, save indicators, version restore, directory navigation and asset uploads. Binary assets retain source and optional license metadata through the API.

The overview also displays a read-only runtime preflight. It finds declared scripts and runtime clues in saved files. It does not execute build or test commands. See [Execution preflight](EXECUTION_PREFLIGHT.md).

## API

Paths below are relative to /api/v1.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /projects/create | Create with request and optional name, category, technologies, features and design |
| GET | /projects/templates | List starter metadata |
| GET, PATCH | /projects/:id/specification | Read or save specification |
| POST | /projects/:id/specification/derive | Request an AI specification suggestion |
| GET, POST | /projects/:id/plan | Read or generate a plan, optionally with templateId |
| POST | /projects/:id/plan/refresh | Retry planning after an unavailable model |
| POST | /projects/:id/build | Approve plan and initialize missing files |
| POST | /projects/:id/build/step | Run one ready workflow task |
| GET | /projects/:id/files | List current files with q, limit and offset |
| GET | /projects/:id/files/content?path=... | Read a text file |
| POST, PATCH | /projects/:id/files | Save path, content and expectedVersion |
| DELETE | /projects/:id/files | Record deletion with path and expectedVersion |
| POST | /projects/:id/files/rename or /copy | Transfer from, to and expectedVersion |
| GET, POST | /projects/:id/directories | List or create a directory |
| GET | /projects/:id/versions?path=... | List file revisions |
| POST | /projects/:id/versions/restore | Restore a file ID with expectedVersion |
| GET, POST | /projects/:id/checkpoints | List or create checkpoints |
| GET | /projects/:id/checkpoints/:id/compare | Compare with current files |
| POST | /projects/:id/rollback | Restore checkpoint by ID |
| GET, POST | /projects/:id/assets | List assets or upload bytes using path, version, source and license query parameters |
| GET | /projects/:id/assets/:fileId | Download asset content |
| GET | /projects/:id/activity | Read recorded file activity |
| POST | /projects/:id/ai/modify or /refactor | Create an agent workflow from request and optional path |
| POST | /projects/:id/ai/explain | Explain a selected path using the router |

## Limits and deployment

Apply migrations 0001 through 0007 to D1 and configure R2. Text files are limited to 64 KiB, uploaded assets to 2 MiB, and the default workspace to 200 current files and 50 MiB of distinct stored content. BUILDER_MAX_FILES and BUILDER_STORAGE_BYTES can lower the workspace limits at build time. Agent limits and free-only routing remain in force. Storage checks are approximate across concurrent writes. A failed metadata write can leave an unreferenced R2 object.

The existing workspace is shared. Per-user ownership and isolation are not implemented in this phase. Live model calls require the verified Workers AI configuration described in AGENT_ORCHESTRATION.md. No live provider calls, generated project builds, previews or deployments were performed. Background scheduling, isolated execution and comprehensive project testing remain future work.
