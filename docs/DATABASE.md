# Database

Apply migrations in order.

- `0001_foundation.sql` creates the workspace and initial provider and model tables.
- `0002_model_registry.sql` adds registry metadata, indexed model fields, provider capabilities, quota records, verification logs and model capability tests.
- `0003_registry_seed.sql` inserts the reviewed catalog snapshot.

The registry stores structured metadata as JSON in `registry_metadata`. Model capabilities, provider IDs, context limits and free-tier status also have database fields for future queries. Keep these fields consistent when writing new migrations.

The seed migration preserves existing rows. The test suite applies all migrations to SQLite and exercises the registry API. Cloudflare D1 deployment requires applying the migrations to the intended database.

Workspace projects remain shared. Per-user ownership is not implemented.

Migration 0004 adds routing requests, attempts, usage, health, quota snapshots and configuration.
