# Components database migration

Status: deployed and switched to normalized storage on November 6, 2026. Production editing is enabled. Original sheets and verified backups are retained; no source sheets were deleted.

## Storage

The workbook remains Components (`1SUxmW58TjHrko3i9Ujl91TPS-lAcFvEBkl7laSEvSvQ`).

- `component_projects`: stable local project ID, original project name and optional Roadmap project ID. Unmatched historical names are not guessed or added to Roadmap. Historical spelling variants retain their identities; a later global rename may make their display names equal, without changing record references.
- `component_fields`: category, stable SQL-safe field key, display label, data type, display order. Editing a display label or column order does not change stored field keys.
- Eleven typed category tables: `component_display`, `component_camera`, `component_battery`, `component_charger`, `component_fps`, `component_sensor`, `component_audio`, `component_connector`, `component_platform`, `component_memory`, `component_wireless_charger`.
- Each category record has `record_id`, `sort_order`, `derived_fields_json`, and ordinary named specification columns. Business records are not packed into a JSON blob or expanded into a cell-value/EAV table.
- `component_settings`: presentation settings with stable named columns. JSON is reserved for existing lists/maps of aggregation, colors, ordering and filter settings.
- `component_meta`: schema version and optimistic edit revision.

Blank values represent SQL NULL on eventual SQL import. Numbers and booleans use native Sheets values, never checkbox validation. Part numbers, dimensions with units/tolerances, mixed specifications and historical date descriptions remain lossless text. Only unambiguously numeric fields are converted. No units or dates are inferred.

The 127 Battery fiscal-year formulas and 16 Audio project-copy formulas become named application calculations (`project_fiscal_year`, `project_name`). Their computed field remains empty in storage, with the rule recorded in `derived_fields_json`. Explicit editing removes that field's rule and stores the override, including an explicit blank. There are no stored spreadsheet formulas. A future SQL implementation can implement these rules with a joined view. Unknown formulas block migration.

## Dependency audit

`/api/component` supplies all ten component detail/aggregation pages through `component-sheets.ts`. `/api/component-overview` supplies the matrix, KPI and settings views, and independently uses Roadmap/Onepage/reference metadata for project filters. Their existing response shape is preserved with an additional edit revision. Permissions are unchanged.

`project-rename-targets.ts` and `project-rename-store.ts` switch to `component_projects` and `component_settings` in normalized mode, preserving the global Roadmap rename workflow. A rename also advances the Components revision so a previously opened editor cannot overwrite renamed settings. All component caches are invalidated through the existing global invalidation hook.

No other active code reads this workbook directly, as checked by workbook ID, environment variable, legacy table name and reader imports. Wireless Charger SYS is not currently exposed by the component UI but is included in the migration. Platform and Memory remain valid empty categories.

## Validation and known source issues

The November 6 candidate preserves 1,476 records, 190 displayed columns after the approved Camera merge, 77 original project spellings and all nine settings rows. Ten actual legacy detail-reader results and the overview reader result match the candidate reader after applying that single intentional merge, including blank cells, row order, identifiers, aggregation settings, KPI settings, saved colors and card order. Sixty-eight project spellings uniquely match Roadmap.

Unmatched names: Urus JP, Falcon_26, Naples 108Mp, Naples 200Mp, SydneyLiteP_26, Sydneylite_26, SydneyP_26, Marseille 200Mp, Munich.

Camera row 32 Part Name contains an existing `#N/A` error. It is preserved as explicit text and reported, not converted to a plausible value. FPS has one merged notes cell; the original display values (including the second blank row) are preserved, while database cells are unmerged. Original formatting and formulas are retained in backups.

Camera's two Standard or Special columns have complementary blanks in 14 rows, with no conflicting nonblank values. The user approved their merge on November 6: retain the first nonblank value as `standard_or_special`, remove the duplicate field, and reject any conflicting nonblank values. The 245 Camera records remain separate. Audio Manufacturer and Wireless Charger SYS duplicate labels have differing data and remain distinct fields. Do not merge these by display label.

## Safe installation and cutover

1. Obtain deployment/cutover authorization. Resolve the Camera merge decision before producing the final candidate.
2. Deploy this code with `COMPONENT_STORAGE_MODE=legacy`, `COMPONENT_READ_ONLY=1`, revision name containing `components-prep-`. Keep one active Cloud Run revision and maximum one instance. The maintenance gate also blocks cross-system project renames. Finish existing rename journal operations before maintenance. Ask users not to directly edit the workbook during the cutover window.
3. Run `node scripts/verify-component-database.mjs`. It is read-only and writes a private candidate, full source snapshot, source values/formula hash and report to a new temporary directory. It compares the actual application readers and verifies underlying values/formulas remain unchanged.
4. Before the first workbook authoring operation, follow the spreadsheet skill's operation marker. Run `node scripts/migrate-component-database.mjs --candidate-dir=<verified-directory>` for preflight, then repeat with `--apply`. Candidate must be under 30 minutes old. The script checks the production maintenance revision and exact source hash, makes and verifies native backups, then atomically creates all normalized tables. Original sheets are not modified or deleted. Reread and compare installed records before cutover.
5. Recheck source values/formulas and the installed candidate before changing production to `COMPONENT_STORAGE_MODE=normalized-v1`, initially keeping read-only. Validate authenticated overview/detail/aggregation pages against their baseline. Then set `COMPONENT_READ_ONLY=0` and exercise a reversible edit/save/reload using an explicitly agreed test record. Verify project rename references without renaming real projects merely as a test.
6. Keep backup/original sheets until explicit cleanup authorization. After normalized writes begin, never simply switch back to stale legacy sheets: either reverse-migrate intervening changes or keep read-only and restore a verified matching backup.

## Concurrency and limits

One batch read loads the normalized snapshot for all component readers; concurrent reads coalesce and the snapshot has a 60-second TTL. Edits are serialized within the single process and validate the browser's revision against a fresh read. Data, schema/settings changes and a new revision commit in one Sheets batch. Uncertain writes are not automatically retried. Metadata changes invalidate cached/in-flight snapshots.

Sheets does not provide a conditional compare-and-swap transaction across multiple Cloud Run instances or direct human edits. Single-instance deployment and no direct spreadsheet edits during maintenance are requirements, not claims of distributed locking. A future SQL migration should replace this with database transactions and revision predicates.

Tests: `tests/component-database.test.mjs`, existing component card-order/color/API/UI tests, status-component-save regression, project-master-sync and Apple controls checks passed (35 targeted tests), along with the Roadmap, Resource and unified-storage regression suite. Local and Cloud production builds passed.

## Completed cutover evidence

- Twelve native backup worksheets were copied and verified, including source formatting and merged cells. Original worksheets remained unchanged.
- Fifteen normalized tables were installed and read back exactly: 1,476 records and 190 business fields. All ten detail readers and the overview reader passed comparison. New tables contain no formulas or checkbox validations.
- Authenticated production Camera detail displayed 245 records with exactly one Standard or Special column; its aggregation view loaded successfully.
- Cloud Run revision `pdc-program-management-components-live-1106` serves 100% of traffic, with `COMPONENT_STORAGE_MODE=normalized-v1`, `COMPONENT_READ_ONLY=0` and maximum one instance.
- Fields Explain received 15 table descriptions and 248 field descriptions, with workbook names and links. Existing dictionary entries were verified unchanged, with a full pre-update snapshot retained.
- Real business records were not edited just to test saving. Write behavior is covered by automated tests; a reversible live edit/save/reload awaits an explicitly agreed test record.
