# AI FACTORY

**ONE PROMPT. MULTIPLE AI ENGINES. COMPLETE PROJECTS.**

AI Factory is a cloud development workspace with a responsive dashboard, project management, a model registry, a central router and persistent agent workflows. The optional Workers AI adapter requires verified model access. Project previews and GitHub publishing remain planned.

## What works

- Responsive workspace navigation, appearance settings and project search
- Prompt validation with an explicit unavailable-engine message
- Shared project creation, listing, editing, status changes and deletion when D1 is configured
- Database-backed dashboard metrics and recent projects
- D1 migrations, R2 file storage interface and health endpoint
- Model Center with provider and model browsing, filters and public catalog previews
- Agent Center with persistent task graphs, routed execution, reviews and approved project files
- Project Builder with specifications, starter templates, versioned files, checkpoints and an editor
- GitHub Center for live public repository, branch, commit and workflow data

## Architecture

The App Router renders React views. Versioned route handlers call a project repository backed by D1. Cloudflare bindings remain on the server. The R2 adapter is ready for future file workflows. See [architecture](docs/ARCHITECTURE.md) and [database](docs/DATABASE.md).

## Stack

TypeScript, React, Next.js App Router APIs via vinext, Vite, Tailwind CSS, Lucide, Cloudflare Workers, D1 and R2. Vitest, ESLint and Playwright cover checks.

## Development

Use Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Without a D1 binding, the dashboard shows a storage configuration state. For a local database or deployment, follow [Cloudflare deployment](docs/CLOUDFLARE_DEPLOYMENT.md).

## Checks

```sh
npm run check
npm run build
npx playwright install chromium
npm run test:browser
```

The unit suite runs the migration against SQLite and exercises the API lifecycle. Browser tests cover navigation, prompt states and mobile appearance.

## Configuration

`FACTORY_D1_ID` and `FACTORY_R2_BUCKET` are optional build-time resource identifiers read by `cloudflare.config.ts`. No AI API keys are required. The generated Worker receives bindings when configured.

## Current limitations

This is a shared workspace. Account authentication and per-user access control are not implemented. Published is a metadata status and does not perform a deployment. Generated projects are stored as files and are not executed by the application.

See the [development roadmap](docs/DEVELOPMENT_ROADMAP.md) for the remaining phases.

## Model registry

See [registry architecture](docs/AI_MODEL_REGISTRY.md), [provider status](docs/PROVIDER_INTEGRATION.md) and [free-tier verification](docs/FREE_TIER_VERIFICATION.md). The registry does not connect inference accounts or verify free access.

## AI router

See [router architecture](docs/AI_ROUTER.md), [API](docs/ROUTER_API.md) and [configuration](docs/ROUTER_CONFIGURATION.md). Workers AI is opt-in and requires verified model access.

## Agent orchestration

See [agent architecture, configuration and API](docs/AGENT_ORCHESTRATION.md). Workflows require D1. Applying approved files requires R2. Workflow steps are driven from the command center.

## Project Builder

See [Project Builder architecture and API](docs/PROJECT_BUILDER.md). Apply migration 0007 alongside the earlier migrations. File editing requires R2.

See the [free infrastructure audit](docs/FREE_INFRASTRUCTURE_AUDIT.md) and [production readiness decision](docs/PRODUCTION_READINESS.md) for service configuration limits and outstanding release requirements.

For browser installation steps, see [Installing AI Factory](docs/INSTALLATION.md). The site can be installed from localhost during development or from HTTPS after deployment.
