# Resource database

## Scope and current status

Workbook: [Resource](https://docs.google.com/spreadsheets/d/1GMxINYpqPzCy4FZV3DGJylVCmsmy6cBR7qslE19_crw/edit).

Initial preparation was local-only. The user subsequently approved deployment and requested Resource definitions in Fields explain.
On 2026-11-05, the five normalized tables were installed and verified, and Cloud Run revision `pdc-program-management-resource-live-1105` was routed 100% of traffic with `RESOURCE_STORAGE_MODE=normalized-v1`, `RESOURCE_READ_ONLY=0`, and one writer instance.
Original `PDI&II`, `PDIII`, and `PDIV` sheets remain intact and hidden. Separate native copies named `PDI&II_backup_20261105T095309`, `PDIII_backup_20261105T095309`, and `PDIV_backup_20261105T095309` were verified against source cell data, formulas and formatting and retained hidden. No source sheets were deleted.

## Normalized tables

The existing team-specific sheets mix capacity, project allocation, blank project rows, and aggregate archived allocation. The candidate separates entities and facts; `group_id` replaces separate team tables. All columns use snake_case. No checkbox validation, merged cells, business formulas, or serialized JSON fields are needed.

| Table | Grain / key | Fields and database types |
| --- | --- | --- |
| `resource_projects` | One project; PK `resource_project_id`, unique `project_name` | `resource_project_id` UUID; `project_name` text; `roadmap_project_id` nullable text (external IDs are not all UUIDs) |
| `resource_assignments` | One project / team / function; PK `assignment_id`; unique `(group_id, function_code, resource_project_id)` | `assignment_id` UUID; `group_id` text; `function_code` text; `resource_project_id` FK; `is_archived` boolean |
| `resource_capacities` | One team / month / function; composite PK `(group_id, period, function_code)` | `group_id` text; `period` year-month; `function_code` text; `headcount` nonnegative numeric |
| `resource_allocations` | One assignment / month; composite PK `(assignment_id, period)` | `assignment_id` FK; `period` year-month; `allocated_fte` nullable nonnegative numeric; `source` nullable enum `roadmap` / `other`; `sort_order` nonnegative integer |
| `resource_unitemized_allocations` | One aggregate archived amount / team / month / function; composite PK `(group_id, period, function_code)` | `group_id` text; `period` year-month; `function_code` text; `allocated_fte` nonnegative numeric; `sort_order` nonnegative integer |

### Field semantics and constraints

- IDs are stable across saves. Assignments reference Resource project IDs; allocations reference assignment IDs. Removing allocation records does not remove reusable project/assignment master records.
- `roadmap_project_id` is an optional linkage populated from matching Onepage project names during preparation. It is not required for standalone Resource projects and is not used to change current page behavior. New projects created by the adapter may leave it null; adding a link is not a guessed name-based rename. A future SQL migration must verify external Roadmap IDs before enforcing a cross-database foreign key.
- `group_id`: `pdi-ii`, `pdiii`, `pdiv`. Allowed functions remain those in `RESOURCE_GROUPS`; no new administration UI is introduced.
- `period`: `YYYY-MM`. For SQL, use a first-of-month DATE with a first-day constraint, or a validated year-month column; do not store localized date strings.
- `headcount` and `allocated_fte`: actual numeric cell values, not strings. Preserve decimals; use NUMERIC in SQL, not rounded integers.
- Blank `allocated_fte` means an existing, unfilled project row. Zero means explicitly allocated zero. They must remain distinct. Blank cells become SQL NULL, never an empty string numeric value.
- Blank `source` retains the existing UI's automatic Roadmap-name inference. `other` and `roadmap` preserve explicit source selection. Blank becomes SQL NULL; it must not be silently rewritten as `other`.
- `is_archived`: actual boolean `true` / `false`, no checkbox rendering. The flag applies across all years for a team/function/project, matching existing behavior.
- `sort_order`: preserves the existing relative order, including blank rows. It need not be contiguous or unique. Sorting remains within the page's team/year/function context.
- `Archived (unitemized)` is not a real project. Store its numeric aggregates separately and reproduce the legacy label only at the API boundary.
- All normalized readers validate headers, uniqueness, foreign keys, enums, numeric types, and boolean types. Incomplete normalized data fails explicitly instead of silently falling back to old data.

## Compatibility and callers

Audited local workspace references to the workbook ID, `RESOURCE_SPREADSHEET_ID`, `/api/resource`, `readResourceData`, `saveResourceYear`, and `saveResourcePeriod`.

- `ResourceWorkspace.tsx` consumes `/api/resource`; GET and period/year save payloads remain unchanged.
- `src/app/api/resource/route.ts` retains team permissions, validation, and Roadmap project-option lookups.
- `src/lib/resource-sheets.ts` selects the storage adapter; existing legacy logic remains the default.
- Resource consumes Roadmap project options. Roadmap and other inspected pages do not read Resource storage directly. Navigation and access settings reference the Resource route/permissions only.
- This audit covers the available application workspace, not unknown external spreadsheet consumers.

## Read/write behavior

- `RESOURCE_STORAGE_MODE=normalized-v1` explicitly enables the new adapter and is enabled in production. Without it, the adapter still defaults to legacy mode. Local environment files were not changed.
- `RESOURCE_READ_ONLY=1` blocks both legacy and normalized saves during a future maintenance window.
- The existing 30-second read cache/in-flight coalescing remains. Normalized cold reads use one metadata request and one batch values request for five tables; no per-project or per-month request loop.
- Save reads fresh data, replaces only the requested team's period/year, preserves stable IDs and other teams/years, and writes changed tables in one atomic Sheets batch. Numeric/boolean cells use typed values; stale trailing rows are cleared within bounded table ranges. Successful saves invalidate the local cache.
- The adapter queues saves within one process. **A future Sheets rollout must use one application writer instance and prohibit simultaneous manual/external edits during writes.** Sheets is not a transactional SQL database; the local queue does not protect across instances or external writers. SQL migration should replace this with transactions and proper concurrent-write controls.

## Read-only verification

Run from the app directory with Node supporting TypeScript stripping:

```sh
node --experimental-strip-types scripts/verify-resource-database-migration.mjs
node --test tests/resource-database.test.mjs tests/resource-row-order.test.mjs
```

The verification script accepts no apply flag and authenticates with Sheets read-only scope. It reads the complete workbook cell snapshot, prepares the candidate locally, invokes the real legacy reader through a read-only client, and checks exact API equivalence and team/month/function totals. It verifies the source hash again before reporting success. It saves private local JSON files with file mode 0600 in a private temporary directory; it never writes business data into the repository.

Verified source on 2026-11-05:

| Check | Result |
| --- | ---: |
| Nonempty source records | 3,051 |
| Resource projects | 51 |
| Team/function/project assignments | 277 |
| Capacity facts | 526 |
| Project allocation facts, including blank entries | 2,142 |
| Unitemized archived aggregate facts | 383 |
| Blank project allocations preserved | 35 |
| Explicit zero allocations preserved | 19 |
| Project links found in Onepage | 45 |

The 21 formulas in PDIII column H are exactly `=VALUE(E<same row>)`, an old conversion helper ignored by the existing A:G reader. The full source snapshot preserves them. Normalized numeric fields need no such column. Any unexpected formula or extra-column business value aborts preparation rather than being discarded.

Local tests cover key/type validation, archive/unarchive behavior, blank versus zero, row order, stable IDs, team/year isolation, period saves, serialized fresh reads, typed atomic writes, maintenance mode, and failed-write recovery. Preparation passed 496 tests and a Webpack build; deployment rechecked Resource and Apple-controls tests. The Cloud Build Docker build succeeded.

## Production verification and documentation

During maintenance, `scripts/verify-resource-installed.mjs --roundtrip` performed a real atomic save of existing PDI&II November 2026 values through the production storage adapter, then read them back. It asserted that business values, IDs, blank values, sources and ordering remained equivalent to the candidate. It also verified 277 actual boolean cells and zero checkbox rules. Browser checks confirmed PDI&II, PDIII and PDIV load through the normalized release. After reopening editing, PDIV's existing 2026 values were saved unchanged through the actual browser form, exercising the authenticated PUT route; the page returned to its normal view without an error. No new project or test amount was entered.

Resource's five table descriptions and 22 field definitions were appended to [Fileds Expain](https://docs.google.com/spreadsheets/d/18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo/edit). Each includes workbook name and link. Existing descriptions were compared unchanged. The dictionary now covers 21 tables and 154 fields across three workbooks.

## Rollback and future migrations

Do not rerun the installation script against an already migrated workbook. It intentionally aborts if normalized tables or backups exist. The original read-only preparer also expects the pre-migration three-sheet workbook; use `verify-resource-installed.mjs` for installed data instead.

Before reverting storage, pause saves and back up the current normalized data. Original sheets are migration-time snapshots; once editing is reopened, switching back to them without reconciling later edits would lose those edits. Before any future migration, freeze writers, regenerate from current source, take durable backups, compare all data, verify reads and controlled writes, then reopen editing. Keep backups until an explicitly approved cleanup.
