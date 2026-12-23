# AI model registry

The registry separates provider directory entries, catalog metadata and inference connectivity. A documented model is a catalog record. It is not a successful inference test.

## Data flow

`lib/ai/catalog.json` is the reviewed snapshot. Without D1, the API serves this snapshot and identifies its source. With D1, `RegistryRepository` reads the migrated records. A configured database error is surfaced as an error.

The model center searches and filters the registry by provider, capability and free-tier status. Expand a model to view its metadata and source. The OpenRouter public catalog preview loads current metadata into the browser for that view. It does not persist the preview.

## API

- `GET /api/v1/providers` and `GET /api/v1/providers/:id` return provider records.
- `GET /api/v1/models` accepts `q`, `provider`, `capability` and `free` filters.
- `GET /api/v1/models/:id` returns a model record. Encode the record ID as a URL segment.
- `GET /api/v1/models/capabilities` lists supported filter categories.
- `GET /api/v1/providers/verification` returns stored verification records.
- `POST /api/v1/providers/openrouter/test` checks the public catalog only.
- `GET /api/v1/providers/openrouter/catalog` returns a live public catalog preview.

The public catalog check does not verify credentials, account access, inference or free usage. Other providers have no live adapter in this phase.

## Persistence

Migration 0002 extends the existing tables and adds capability, quota and verification tables. Migration 0003 inserts the reviewed snapshot with existing rows preserved. Apply both after 0001. Registry metadata is stored as JSON alongside indexed fields used for future queries. Changes to metadata must keep the indexed fields consistent.

The verification log and model capability test tables are reserved for future persisted results. No inference tests have been run.
