# Database

The first migration is `migrations/0001_foundation.sql`. It creates users, projects, project files, AI providers, AI models, agent tasks, project runs and GitHub repository records. Foreign keys and indexes support the relationships and common project queries.

The shared project API reads and writes only records with shared visibility. User IDs remain nullable until account integration is available. Private records are not exposed by this API. This phase does not implement per-user authorization.

Apply the migration to a local or remote D1 database with Wrangler. The example migration configuration is `wrangler.database.example.jsonc`. Replace its placeholder database ID with the ID of your database in a local copy before running the commands in the deployment guide.

Project files store object keys for R2 rather than file contents. Provider credentials do not belong in these tables.

The Vitest suite applies the migration to an in-memory SQLite database and checks project creation, listing, updates, statistics and deletion.
