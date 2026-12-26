# Free infrastructure audit

This is a configuration and pricing-documentation review, not an account-level billing or operational audit. The repository configuration names Cloudflare Workers and optional D1, R2, and Workers AI bindings. It does not prove that any resource exists, is connected, or is on a particular plan. Confirm current account plan, quotas, billing settings, and usage in the provider console before relying on a free allowance.

| Service | Purpose in this repository | Free-tier status | Configuration and verification |
| --- | --- | --- | --- |
| Cloudflare Workers | Hosts the application Worker | Cloudflare documents a Workers Free plan with daily and per-invocation limits. Exceeding a Free limit can stop requests; paid plans have separate charges. | Worker is configured through `cloudflare.config.ts`. No live account or deployment was checked. [Pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Cloudflare D1 | Optional project and workflow persistence | Cloudflare documents included Free usage with read, write, and storage limits. | Bound only when `FACTORY_D1_ID` is set at build time. `wrangler.database.example.jsonc` is a template, not a live binding. No account quota or database was checked. [Pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Limits](https://developers.cloudflare.com/d1/platform/limits/) |
| Cloudflare R2 | Optional project file storage | Standard storage has included monthly storage and operation allowances; usage beyond included amounts can be billed according to the account configuration. | Bound only when `FACTORY_R2_BUCKET` is set at build time. No bucket or account billing configuration was checked. [Pricing](https://developers.cloudflare.com/r2/pricing/) |
| Cloudflare Workers AI | Optional inference binding | Cloudflare documents a daily free allocation, while some models require paid billing. Free eligibility is model-specific and can change. | Enabled only when `FACTORY_WORKERS_AI=true`. This does not verify model access or prevent an account from using paid features. Do not enable it for free-only usage until model eligibility and account billing behavior are confirmed. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| GitHub public REST API | Public repository viewer data | Public unauthenticated requests have a published rate limit. This is a GitHub API allowance, not a guarantee of service availability. | The viewer makes unauthenticated reads only. No GitHub account connection or write integration is configured. [Rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) |

## Free-only conclusion

The application has no account-level billing guard or verified free-only enforcement across Cloudflare products. A local `FREE_ONLY_MODE` setting is not proof of billing protection. Workers AI is opt-in, but configuration alone cannot establish which models are free for an account. D1 and R2 are optional bindings; enabling either does not prove that usage will stay inside a free allowance. The checked configuration contains no explicit external AI API keys.

Operational status for all cloud services is **not verified**. The local build and tests do not establish remote bindings, quotas, pricing eligibility, or a production deployment.

