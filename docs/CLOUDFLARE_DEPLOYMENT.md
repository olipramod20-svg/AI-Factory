# Cloudflare deployment

Cloudflare recommends vinext for new Next.js applications on Workers. This repository uses the official vinext scaffold and `cloudflare.config.ts` as its active configuration. The Cloudflare Vite plugin generates Wrangler-compatible output during the build.

## Build and preview

```sh
npm ci
npm run check
npm run build
npm run preview
```

## Optional storage

Create a D1 database in your Cloudflare account. Set `FACTORY_D1_ID` to its database ID in the build environment. Set `FACTORY_R2_BUCKET` to an existing R2 bucket name if file storage is needed. These values are resource identifiers, not credentials. Without them the corresponding bindings are omitted.

For local development, set the same environment variables in the shell before starting Vite. Create a local copy of `wrangler.database.example.jsonc` named `wrangler.database.jsonc` and replace the database ID and name. Apply migrations with

```sh
npx wrangler d1 migrations apply ai-factory --local --config wrangler.database.jsonc
npx wrangler d1 migrations apply ai-factory --remote --config wrangler.database.jsonc
```

The local and remote commands target different databases. Use the remote command only for the intended Cloudflare database. The local configuration file is ignored by Git.

## Deploy

After configuring the Cloudflare account and resources, set the build environment variables and run `npm run deploy`. The script uses the vinext Cloudflare deployment CLI. Cloudflare Workers Builds can run the build and deploy scripts from GitHub.

## Release limitation

The project API currently provides a shared workspace without account authentication. Do not expose a configured database-backed workspace publicly until identity and access controls are implemented. No Cloudflare resources were provisioned by this phase.

Reference [Cloudflare Next.js guidance](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/).
