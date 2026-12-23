# Architecture

The App Router serves the workspace shell and versioned API. `lib/api/handler.ts` routes project operations to `ProjectRepository` and registry requests to `handleRegistryApi`. The D1 binding is described by `lib/db/types.ts`.

The registry reads from D1 when configured and otherwise serves an explicitly labeled snapshot. The model center consumes these API responses. The OpenRouter adapter reads public catalog metadata and exposes a preview. It does not connect an inference account.

The R2 file adapter remains available for future project file workflows. Agent orchestration, project execution, previews and GitHub publishing remain planned.

Workspace ownership and inference integration are unfinished. The shared project API should not be used for private data.
