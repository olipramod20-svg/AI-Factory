# Adding a provider

1. Review the provider's official documentation and pricing terms.
2. Add a record to `lib/ai/catalog.json` with its documentation URL, protocol, review date and the evidence for any quota claim. Use null for unknown values.
3. Add model records only when a documented source identifies the model and its capabilities.
4. Add a public catalog adapter under `lib/ai/providers/` if a documented public catalog is available. Implement `PublicCatalogAdapter` and register it in `index.ts`.
5. Add normalization and failure tests. Run `npm run check` and `npm run build`.
6. For an existing database, create a new migration for the new records. The seed generator can regenerate the initial snapshot migration for fresh installations, but already applied migrations must remain unchanged.

Directory registration alone does not provide inference integration.
