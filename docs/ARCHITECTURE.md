# Architecture

## Request flow

The App Router serves a workspace shell and its sections. The client fetches `/api/v1/projects` and `/api/v1/dashboard/stats`. Route handlers delegate to `lib/api/handler.ts`, which uses `ProjectRepository` with the D1 binding. Responses use a `data` envelope or an `error` object with a code and message.

## Modules

- `components/` contains the shell, navigation, visual components and project forms.
- `lib/projects/` defines project types, validation and persistence.
- `lib/db/` describes the binding contracts used by services.
- `lib/storage/` contains the R2 file adapter.
- `lib/api/` maps versioned requests to services.

## Future boundaries

Identity and user management must be implemented before a multi-user release. The current API operates on shared records only. Provider and model endpoints return an unavailable response. Agent orchestration, execution, previews and GitHub publishing require future services. The database tables reserve space for those workflows.

## Runtime

vinext runs the App Router on Vite and targets Cloudflare Workers through the Cloudflare Vite plugin. The application uses Web APIs and binding interfaces in runtime code. The build produces Worker output under `.cloudflare/output`.
