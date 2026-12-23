# AI router

## Current scope

The router implements deterministic classification, eligibility checks, scoring, bounded fallback and metadata persistence behind an inference adapter interface. No production inference adapters are registered. The Phase 2 OpenRouter adapter lists public catalog metadata only. The deployed execute endpoint therefore returns an unavailable response.

## Selection

The classifier uses an explicit category when supplied and otherwise applies ordered keyword rules. It combines category requirements with requested capabilities and modalities. Input token counts are supplied by the caller or estimated at one token per four characters. Estimates are not tokenizer measurements.

The selector excludes disconnected providers, unverified or unavailable models, incompatible capabilities and modalities, unsupported modes, insufficient context, known exhausted reported quota, active cooldowns and unmet latency limits. Free-only mode additionally requires `verified_free` metadata. The existing catalog snapshot does not contain a verified free model.

Scores use configurable weights for capability, availability, free access, reliability, latency and context headroom. Unknown reliability and latency receive a neutral score. Provider preference breaks equal scores. Eligibility always takes precedence over scoring.

## Execution and fallback

An injected adapter receives the original task, selected model and cancellation signal. Transient rate limits, timeouts, network failures, service failures and model unavailability can trigger another eligible attempt. Context overflow can retry only when the adapter marks retry safe and the next model has a larger context window. Invalid input, authentication and permanent failures stop the route.

Attempts are bounded by configuration, with exponential backoff capped at five seconds. Cancellation stops retries. A stream is handed to the caller once returned; the router cannot retry after streaming begins. Stream completion and final usage require adapter-specific integration.

## Quota and health

Provider-reported quota is stored separately from estimates. Missing values remain null. A reported reset time in the past makes the old remaining value stale. No extra quota requests are made. When an adapter reports no usage, text lengths can produce explicitly labeled token estimates. Stream output remains unknown until consumed. Internal estimates do not establish remaining quota.

Health is derived from recorded attempts. Transient failures create a cooldown until the configured interval passes or a later success is recorded. No health observations are synthesized. The runtime must supply connected adapters and verified model availability before selection can succeed.

## Persistence and retention

Migration 0004 adds routing requests, attempts, usage, health, quota snapshots and configuration. Records contain selection metadata and categories without the task text. The history repository uses a D1 batch when available. Its save operation prunes records older than the configured retention period, default 30 days.

The API currently does not persist previews or unavailable executions. Production execution requires a future adapter integration and an authorized caller. The repository can be supplied as the execution sink when that integration is available.
