# Roadmap project lifecycle and name changes

Roadmap is the project-creation entry point. Saving a placement creates any missing
Product Status `projects` row, reusing the Roadmap project ID for new records.
Existing Product Status IDs are never changed. No empty schedules or weekly
reports are manufactured during this synchronization.

- Cancel applies to every Roadmap placement of the project and completes Product Status.
- Restore applies to every placement and restores Product Status to `active`.
- An unrelated Roadmap save does not reopen a project manually completed in Product Status.
- Roadmap's project action is **Edit project**, not Delete. Saved names cannot be
  silently replaced in a placement input. Pending placement edits must be saved first.

## Rename scope

Names are changed in Onepage, Product Status projects and schedule settings,
Resource projects, Component project columns and saved project selections/KPI
filters/card order, Function project columns, Prototype products, and Manufacture
Weekly Report project references. The retired project-reference workbook is not read or updated. Backups, historical issue prose, dates, metrics, IDs and report
relationships remain unchanged. Duplicate/ambiguous master names are rejected.
Historical compact/case variants are matched only after master-name collision checks.

## Recovery

`project_sync_queue` in the Roadmap workbook is an operational outbox, written in
the same atomic Sheets batch as the Roadmap change. It retains Cancel/Restore
intent if the Product Status write fails, and is drained before the next Roadmap
write. Successfully delivered rows are cleared; its four headers remain.

`project_rename_log` records each affected cell's previous and requested value.
All reference tables are read before starting. Each workbook is checked before
writing and read back afterward. Onepage's name is published last. Repeating the
same rename resumes unfinished work, including after a process restart. If the
new name is already displayed, saving it unchanged resumes the final steps.
Conflicting cell changes are not overwritten. Project-related application writes
are blocked while a rename is pending. Non-project tools are unaffected.

Google Sheets cannot transact across workbooks. Keep the existing single-writer
Cloud Run configuration, and avoid direct spreadsheet edits during rename. Do not
manually clear a pending rename log; resolve its conflict or permissions and retry.
Existing open editor tabs should be refreshed after a rename.

## Verification and repair

`scripts/inspect-project-sync.mjs` is read-only. It reports missing master rows and
preflights a rename without changing it. `scripts/backfill-roadmap-projects.mjs
--apply` is guarded for the three reviewed missing names, saves a full local
workbook snapshot first, and verifies all original records and report tables.
It intentionally refuses a second application once those records exist.

Feature regression tests: `tests/project-master-sync.test.mjs`, together with the
existing Roadmap, unified-database, component and project-schedule suites.
