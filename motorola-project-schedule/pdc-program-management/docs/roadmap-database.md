# Roadmap and Onepage storage

The workbook remains `1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ`. Existing Roadmap and Onepage sheet IDs remain unchanged. The matrix is a UI view, not the stored data model.

| Table | One row | Key | Fields |
| --- | --- | --- | --- |
| Roadmap | One project placement | entry_id | project_id, price, launch_month, is_cancelled, sort_order |
| Onepage | One project and its specifications | project_id; project_name unique | design_team, product_family and named specification fields |
| Roadmap_prices | One available price tier | price | sort_order |
| Roadmap_months | One available calendar month | launch_month | sort_order |
| Onepage_skus | One project/region association | (project_id, sku) | sort_order |

Roadmap.project_id and Onepage_skus.project_id reference Onepage.project_id. Roadmap.price and Roadmap.launch_month reference the corresponding axis tables. Empty price tiers and months remain available even without placements. A project can have more than one placement; removing a placement or month does not delete specifications. The two cancellation markers formerly encoded with `~~` are stored as booleans.

Names are maintained once in Onepage. Existing Product Status project IDs are reused when exact project names match; other projects receive UUIDs. This does not authorize renaming projects across other systems, whose existing API contracts still use names. The migration adds an empty specification record for Ares because it previously existed only in Roadmap.

Prices are numeric; no currency is inferred. launch_month is a `YYYY-MM` monthly key, not a fabricated launch day. sort_order is a zero-based integer. Specification columns are deliberately TEXT: values such as multiple memory options, combined dimensions, camera combinations and units cannot safely be interpreted as one number. The original displayed text is preserved, including numeric-looking Bluetooth versions. `_spec` names make this explicit. SKU values are individual rows; India and IN are preserved as distinct original values rather than silently reclassified.

In a future SQL database use TEXT/UUID-compatible project and entry IDs (existing Product Status IDs may be hashes, not UUIDs), NUMERIC for price, BOOLEAN for cancellation, INTEGER for order, and TEXT with a month-format check for launch_month. Add actual foreign keys and unique constraints. Price currency and structured specification variants require a separate confirmed business definition before splitting them further.

## Compatibility and reads

`sheets.ts` keeps the public `readRoadmap`, Onepage metadata/details and existing mutation interfaces. The normalized model reconstructs the same `prices/months/cells` view and legacy-labelled detail objects only at the UI boundary. No duplicate matrix is kept in active storage. Five normalized tables are retrieved together, with one shared 30-second coalescing cache. Writes use fresh data, a per-workbook queue and one atomic Sheets batch; this requires the existing single Cloud Run writer instance. Multiple instances or external manual writers require a transactional database or a shared lock.

Audited consumers:

- Roadmap and project details: `/api/roadmap`, `/api/project-details`.
- Product Status: `/api/schedule-dashboard`, plus project schedule context.
- Schedule Generator and schedule overview: `/api/projects`, `/api/project-schedule`, `/api/schedule-main`, `/api/schedule-overview`.
- Component overview and editing: `/api/component-overview`, `/api/component`.
- Function pages: `/api/function-data`.
- Resource allocation: `/api/resource`.
- Prototype overview: `prototype-sheets.ts`, including launch-month derivation.

The project-option cache may retain a previous list for up to 60 seconds, as before. This migration is not a real-time collaboration feature.

## Migration and recovery

1. Run `scripts/migrate-roadmap-database.mjs` without flags for read-only comparison. It checks every Roadmap cell against the existing reader and all existing Onepage detail fields, normalizing only SKU delimiter whitespace.
2. Deploy the compatible release with `ROADMAP_READ_ONLY=1`, route all traffic to it, and allow previous saves to finish. This pauses both Roadmap and Onepage writes while all reads remain available.
3. Run with `--apply --maintenance-confirmed`. It saves a full local snapshot, duplicates both original sheets natively, checks copied values/formats/merged ranges, and checks the source is unchanged before converting all five tables in one atomic batch.
4. Re-read normalized rows and compare the reconstructed views, then restore writes with `ROADMAP_READ_ONLY=0` on the compatible release. Never route legacy-only code to a migrated workbook.

The original sheets are retained as hidden `Roadmap_backup_20261105` and `Onepage_backup_20261105` for recovery, not used by the application. Do not re-run migration on an already migrated workbook. To recover, pause writes, preserve all post-migration changes, then restore from the verified backup under a reviewed recovery procedure; blindly restoring the old snapshot would lose later edits.

Legacy initialization and old end-to-end matrix-write scripts now reject normalized data. Historical one-off migration scripts reading matrix positions must not be rerun against this workbook; they are not runtime dependencies.

Do not rename headers, remove axis tables, alter IDs, or edit the backup tabs. Use application editors for normal changes. Keep field explanations separate from database rows.

## Verified cutover — 2026-11-05

- Migrated and read back: 212 placements, 33 price tiers, 96 months, 214 projects, 143 SKU associations; 107 existing Product Status IDs reused.
- Full native backup values, cell metadata and merges verified before conversion; both backup sheets remain hidden in the workbook.
- Production revision `pdc-program-management-roadmap-live-1105` is Ready and serves 100% of traffic, with `ROADMAP_READ_ONLY=0` and maximum instances 1.
- Authenticated production reads passed for Roadmap, project details, Schedule Generator project options, Product Status, Component overview, ANT Phone, Resource and Prototype. Roadmap UI loaded successfully. No business data was edited merely to test a save.
- Full suite: 489 tests passed; TypeScript, targeted lint, production build and diff checks passed.
