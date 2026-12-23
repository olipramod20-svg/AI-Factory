# Routing API

- `POST /api/v1/router/preview` accepts a task object and returns classification, eligibility reasons and scores. It makes no provider calls.
- `POST /api/v1/router/execute` currently returns 503 because no inference adapters are registered.
- `GET /api/v1/router/status` returns mode, adapter count and observed health.
- `GET /api/v1/router/history` requires D1 and accepts provider, model, category, status, since and limit filters.
- `GET /api/v1/router/metrics` requires D1 and reports recorded counts, latency and usage.
- `GET /api/v1/router/config` returns effective configuration. PATCH is unavailable.

Example preview body

```json
{
  "task": "Build a React website",
  "maxOutputTokens": 1024,
  "freeOnly": true,
  "allowFallback": true
}
```

The request can include category, requiredCapabilities, inputModalities, outputModalities, inputTokens, maxLatencyMs, preferredProvider and mode. Preview results are metadata only. A catalog listing does not establish a working inference connection.

Responses use the existing data or error envelopes. Request bodies are limited to 32 KiB and task text to 8,000 characters.
