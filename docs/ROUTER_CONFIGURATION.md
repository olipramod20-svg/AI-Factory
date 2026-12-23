# Router configuration

Free-only mode is enabled by default. The optional build-time `FREE_ONLY_MODE` value can keep it enabled. Disabling it requires both an explicit false value and a false `freeOnly` in the stored routing configuration. The public API cannot change configuration.

The default D1 configuration is inserted by migration 0004. It includes scoring weights, maximum attempts, timeout, backoff, cooldown and retention days. The configuration reader validates supported ranges.

No inference credentials or provider adapters are configured by this phase. The existing Cloudflare resource bindings are described in [deployment](CLOUDFLARE_DEPLOYMENT.md).

## Troubleshooting

- **No compatible model** — Check the preview reasons. Catalog-only records do not establish availability or verified free access.
- **Storage unconfigured** — Apply migrations to the intended D1 database and configure the existing D1 binding.
- **History unavailable** — The history and metrics endpoints require migrated D1 storage.
- **Configuration changes unavailable** — The public PATCH endpoint is intentionally unavailable while account ownership is unfinished.
- **Unexpected quota values** — Only provider-reported remaining values affect hard quota filtering. Estimates and unknown values are not remaining quota.
