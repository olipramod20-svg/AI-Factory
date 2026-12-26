# Production readiness

## Decision

**Requires additional implementation.** The repository has a working local application and automated checks, but it is not production ready as an autonomous development platform. Authentication and per-user ownership, provider account connections, isolated execution, live previews, GitHub publishing, Cloudflare deployment, and their approval flows are not available as complete end-to-end product capabilities.

## Local evidence

Run these checks from the repository root:

```sh
npm run check
npm run build
npm run test:browser
```

These validate local code and mocked/browser behavior only. They do not validate a deployed Worker, live D1/R2 bindings, third-party account permissions, free-tier eligibility, production secrets, or a real execution sandbox. Record fresh results when preparing a release; results from an earlier commit do not validate later changes.

## Readiness checklist

- [x] Application can be built for the configured Cloudflare Worker target.
- [x] Local TypeScript, lint, and unit-test scripts are available.
- [x] A browser test suite is configured.
- [x] Public GitHub repository metadata can be viewed without an account connection.
- [ ] User sign-in and per-user project ownership are implemented and verified.
- [ ] AI provider connections and free-only routing are verified against real accounts and quotas.
- [ ] Generated code runs in a separately isolated execution service with resource limits.
- [ ] Supported runtimes produce and verify real previews.
- [ ] GitHub publishing and CI status are verified against a connected account.
- [ ] Cloudflare deployments and production URLs are verified against a connected account.
- [ ] Production billing and free-tier boundaries are enforced and monitored.
- [ ] A complete lifecycle acceptance test has passed against configured external services.

## Release evidence to collect

Before production use, attach a commit-specific check report, a successful deployment record, and evidence for each configured external binding. Keep unavailable integrations visibly unavailable. Do not infer production readiness from a successful local build.

