# Design QA — Multi-page Access Request

## 2026-11-28 — Admin classification and Heatmap settings

- Reference: supplied `codex-clipboard-647eaa08-3bf1-446e-9bc3-f248e87eac0e.png`, the Schedule standards panel. Compared its content region with the live Product Family and Phone / Camera panels at the same displayed panel width. These are different catalogs, not expected to have identical labels or row counts.
- Captures: `design-qa-assets/admin-project-classification-options.jpg` and `design-qa-assets/admin-camera-standards.jpg`, each 1512 × 773. The reference is a high-density panel crop; the comparison normalizes all three panels to 670 px wide.
- Typography, spacing and colors: the panels reuse the schedule editor's tabs, count badges, numbered rows, action icons and footer. Camera needs an additional group column. Classifications use a pencil instead of a destructive action. No illustrative images are required.
- First pass: the product-category selector looked like a primary Add action and the classification footer hint fell below the viewport. Restored neutral selector styling and matched the reference's list height. Recaptured both panels; the selector is visually secondary and the entire footer is visible. The focused comparison checked tab labels, column alignment and footer actions.
- Verified local Inhouse disclosure, product category chooser, Camera group suggestions, moving a field and canceling. The save test uses a simulated endpoint and checks the exact order, IDs and group; no shared data was written.
- final result: passed

## 2026-11-11: 项目大事记 — Roadmap and Table

- Visual targets: exec-35770ce0-c8ce-4e83-82d9-d1ebe30474ea.png and exec-d2495016-4f4f-4bb9-b5f0-4c6a92cb1d8e.png in the thread's generated images.
- Local screenshots and normalized side-by-side proof: /tmp/pdc-ms-accept.B3SnMsJl/{roadmap,table,drawer,final-compare}.png. Desktop captures at 1586 × 994 CSS pixels, DPR 1; comparison tiles at 750 × 470. Sample records only.
- First pass: wide-screen text and row heights were too small. Increased responsive sizes and gutters, then recaptured both views. Each now has its own surface; dates descend on the month timeline, the table preserves its ascending order, and the columns and labels remain readable. Existing PDC navigation is intentionally retained.
- Verified desktop filter/reset, both view switches, date and project pickers, nested Escape, cancel and an isolated save; neither view overflows the document at 390px. Long category labels wrap instead of truncating.
- final result: passed

- source visual truth path: `/var/folders/sv/gnv4f34n27sg8k8kq7g_t3dh0000gn/T/codex-clipboard-6818e107-9e02-4a5f-90a7-1bbb49bde734.png` plus the existing PDC Request Access modal
- implementation screenshot path: `design-qa-assets/access-request-multi-page-final.png`
- viewport: 1280 × 720 CSS px
- source pixels: 764 × 230 focused crop; implementation pixels: 1280 × 720 full view
- CSS size: 1280 × 720, device scale factor: 1; the source is a focused problem crop, so density normalization is not applicable
- state: Schedule View, Roadmap Edit, and ME View selected simultaneously

## Full-view comparison evidence

The rejected one-page/two-select pattern has been removed. The replacement keeps the existing centered white modal and PDC visual language while presenting Database, Function, and Toolbox as three compact permission groups. Personal details and the primary action remain visible without page scrolling at the tested desktop viewport.

## Focused region comparison evidence

All 20 pages are readable in one modal. Each row has a native checkbox and an independent View/Edit segmented control. Selected rows receive a subtle white elevation state; unselected permission controls remain visible but de-emphasized. The three selected test pages retain three independent permission values.

## Required fidelity surfaces

- Fonts and typography: existing Inter sizes, weights, and neutral hierarchy retained.
- Spacing and layout rhythm: 30px rows and three equal group columns keep the form compact without crowding.
- Colors and visual tokens: existing ink, white, pale neutral panels, blue selection, and dark CTA retained.
- Image quality and asset fidelity: Motorola logo and digital-earth background remain unchanged.
- Copy and content: the instruction explicitly says multiple pages can be selected and each permission can be set independently.

## Findings

No remaining P0, P1, or P2 issues.

## Interaction and validation checks

- Deep link preselects Schedule with View permission.
- Roadmap can independently switch to Edit while ME remains View.
- Selected state readback: `roadmap/edit`, `schedule/view`, `function-me/view`.
- Duplicate page payloads are rejected with HTTP 400 and do not write to Google Sheets.
- A valid submission is represented as one request batch and multiple page rows for independent approval.
- Browser console errors checked: none.
- Production build and TypeScript checks: passed.

## Comparison history

- Pass 1: CTA was partially below the 720px viewport (P2). Reduced panel row height, modal padding, section gaps, and label spacing.
- Pass 2: all groups, applicant fields, reason, and Submit Request are visible together; the P2 is resolved.

## Follow-up polish

- P3: on very narrow mobile screens the modal intentionally scrolls vertically because three permission groups collapse to one column.

final result: passed

---

# Design QA — Native Schedule Generator

- source visual truth: `design-qa-assets/schedule-generator-selected-reference.png` (selected third monochrome option).
- arrow interaction revision: `design-qa-assets/schedule-generator-arrow-reference.png`.
- implementation screenshot: `design-qa-assets/schedule-generator-native.png`.
- full-view comparison: `design-qa-assets/schedule-generator-comparison.png` (reference left, implementation right).
- focused arrow comparison: `design-qa-assets/schedule-generator-arrows-comparison.png`.
- interaction evidence: `design-qa-assets/schedule-generator-directed-connection.png`, `schedule-generator-reverse-connection.png`, and `schedule-generator-preview.png` in the same folder.
- source pixels: 1487 × 1058. Browser viewport and capture: 1280 × 720 CSS/pixels, density 1. Reference normalized to 1280px width and top-aligned beside the implementation. The reference has a taller viewport; fewer rows are visible on the tested screen and both panels scroll internally. This is a responsive comparison, not a claim of identical-height captures.
- state: real Time Plan Template, 12 lanes, shared/view-only. DVT1 selected with related arrowheads visible. No fake fixture replaced the project data.

## Findings and comparison history

1. [P2, fixed] Close dates initially overlapped labels. The implementation now allocates separate name/date tiers and resolves overlapping hit areas by the nearest node center. Updated full-view evidence shows the clustered PCL / ID Fix and TR / EVB labels separated.
2. [P1, fixed] Pointer capture initially allowed the synthetic click after release to clear the selection. The click is consumed after a pointer gesture. Direct forward and reverse drags now retain the selected connection and its inspector.
3. [P2, fixed] Native date input could retain an older controlled value during automated input. Generate reads the committed native date field and updates the anchor state. Browser re-test generated from 2027-01-01 and showed the correct preview date.
4. [P1, fixed] Recomputing the whole legacy graph during a single-node move could alter unrelated legacy branches. The move now propagates only to descendants. A dedicated regression test verifies that unrelated dates stay untouched.
5. [P2, fixed] Crowded headers and unreadable muted dates were corrected through explicit header row height, label tiers, and darker neutral secondary text. Updated source/implementation and focused arrow comparisons were inspected.

No remaining actionable P0/P1/P2 visual differences. Intentional adaptations: keep the existing PDC global navigation; use actual imported dates and Chinese holiday entries rather than the mock's illustrative dates/default calendar; expose Save/Save as and shared permissions; support all 12 source disciplines; retain a compact contextual inspector only on demand. The SVG is the interactive data chart, not a replacement logo or raster illustration. Existing PDC branding and Phosphor UI icons are reused.

## Required fidelity surfaces

- Typography: system-font editor, clear 14px workspace heading, restrained 12–13px form/lane text, 11px milestone labels and 10px dates; title and date tiers avoid overlap. A zoom control preserves readable text at larger time scales.
- Layout: one rounded PDC workspace, composer left, dominant canvas right, fixed compact toolbar and timeline axis, sticky lane labels, independent sidebar/canvas scroll, persistent Generate/Reset and preview Apply/Cancel controls. No extra heading banner or one-item module navigation remains.
- Colors: white/porcelain/graphite, neutral track markers and dependency paths, blue limited to selected/connection feedback. No rainbow department colors or colored phase bands.
- Assets: established Motorola/global navigation and installed Phosphor icons. SVG/canvas export represents the actual editable schedule. JSON retains unknown legacy fields and original freeform objects; the redesigned UI centers milestone dependencies rather than the old freeform drawing toolbox.
- Copy: Schedule Generator is retained throughout the product. Connections identify both lane and milestone, avoiding ambiguous “DVT1 → DVT1”. The calendar-day/holiday calculation policy, negative offsets, read-only state, and local-unsaved state are explicit.

## Primary interactions and verification

- Browser: drag Main → ROW Build; marker-end points at the target. Drag ROW Build → Main; reverse marker appears and the previous direction disappears. Undo restores the source project.
- Browser: single click, on-demand inspector, cancel date preview, generate with a new start date, forward-date impact preview, keyboard arrow-key movement, focus transfer to Apply/Cancel.
- Browser: the document has no outer scrolling. After a 720px internal scroll, the timeline axis stays at the toolbar's bottom (156px), while the document scroll position remains 0.
- Browser: JSON, SVG and PNG downloads completed. Exported JSON re-imported with 56 points and 55 connections. Exported SVG contains the directed marker and marker-end attributes.
- Browser: console error check returned an empty list.
- Automated: 19 model/service tests cover orientation, reverse replacement, duplicate/self/cyclic edges, descendant propagation, independent branches, multiple incoming constraints, holiday arithmetic, backward planning, legacy migration, deletion, lossless JSON round trips, and persistence through the save/load service contract.
- TypeScript, targeted ESLint and production build passed. Persistence tests use an isolated in-memory sheet; no production/shared project was changed during interaction testing.

## Limits and follow-up polish

- Full assistive-technology testing and a separate narrow-mobile browser capture were not performed. This report does not claim complete WCAG compliance.
- [P3] Very dense dates can benefit from additional zoom; tiering and internal horizontal scrolling are available.
- Unknown legacy freeform geometry is preserved in editable JSON but is not presented as a separate drawing toolbox in the new editor.


## Cloud Run verification

- Final revision: `pdc-program-management-generator-native-final-1022`; 100% traffic, Ready / ConfigurationsReady / RoutesReady all true.
- URL: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate
- Deployed CSS/JS contain the native workspace, composer, drag interaction and directed arrow marker. The homepage Toolbox entry remains present.
- Same-origin anonymous API requests return 401; foreign-origin requests return 403.
- The production browser session was signed out and correctly displayed Sign in required. Authenticated interaction tests above were performed locally against the real readable template; this is not a claim of a signed-in production CRUD test.
- The source staging hashes matched the final local component/model/style files. Browser Undo/Redo was re-tested after capturing immutable snapshots: Undo returned Saved, Redo returned Unsaved changes and restored the reverse arrow.

final result: passed

## Schedule Generator — local editing corrections (2026-10-22)

- Scope: local only. No Google Cloud upload, build submission, traffic change, or shared-sheet write was performed for these corrections.
- Composer now has exactly two source controls: Project searches Roadmap names after a nonblank query; From template uses the saved schedules formerly listed under Project. The temporary Saved schedule control was removed. Loading a template creates a draft and preserves the selected Roadmap project.
- Dependency paths use horizontal/vertical segments with quadratic rounding confined to corners, directed arrowheads, and routing around intermediate milestone dots. Browser inspection of all 56 links after insertion found no cubic/diagonal path commands. Closely spaced dots are staggered with side labels while retaining their dates.
- Single-click connection editing was exercised locally: color, dashed line style, and midpoint milestone insertion. Inserting Build review in the 7-day Main DVT1 to ROW Build DVT1 connection produced +3d and +4d arrows, preserving the original 2027-07-16 target date and both line styles. Milestone blue emphasis rendered correctly.
- Browser Roadmap search: Art returned direct/fuzzy Roadmap matches; selecting Artura_27 linked the plan. Clearing the query removed the dropdown. Exported JSON contained that project association, the inserted 2027-07-12 milestone, the custom dot color, and both styled edges.
- Automated: 26 tests passed, including orthogonal routes, reverse directions, insertion with signed/zero offsets and holidays, style preservation, blank-safe matching, and style/project persistence through the real save/load implementation with an in-memory sheet. Targeted ESLint, TypeScript/build and diff whitespace checks passed.
- Verification limit: this pass's browser file re-import attempt was blocked by the automation file chooser/confirmation flow. JSON round-trip and service persistence are covered by automated tests; no claim of a completed browser re-import in this pass. Existing prior browser import/export evidence above belongs to the earlier implementation.
- Preview: design-qa-assets/schedule-generator-orthogonal.png. Cloud Run remains on the previously deployed implementation until the user requests an upload.

## Schedule Generator — toolbar and timeline ordering (local only)

- Removed the Composer sidebar, its discipline/anchor/backward controls, and the Schedule preview heading. Top controls now run Project → From template → Start date → Holidays, with Generate/Reset and existing edit/export actions alongside them. Holidays opens as a restrained floating panel; outside click and Escape dismiss it.
- Timeline labels accept vertical pointer dragging with a live row preview, pointer capture, edge auto-scroll, Escape cancellation, and a single undoable drop. Alt + Up/Down provides keyboard ordering. Main retains its role and diamond markers regardless of row position. Browser scroll anchoring is disabled in the canvas so row edits do not move the viewport unexpectedly.
- Right-click a timeline label to add a timeline directly below it. The same menu is available with Enter or Shift+F10, and Add timeline remains accessible from the actions menu or the empty canvas.
- Browser verified: EE dragged above ROW Build; right-click created Validation immediately below EE; two Undo actions restored the original rows. Moving Main below ROW Build kept Main's diamond and ROW Build's circular marker. Holidays opened at the top and closed on outside click/Escape. No outer-page horizontal overflow or scrolling; browser console errors were empty.
- 28 automated model/service tests passed, including order persistence, immutable row changes, Main anchor stability, and insertion below the selected row. Targeted ESLint, TypeScript, production build, and whitespace checks passed. No shared plan was saved and no Google Cloud upload/deployment was performed.
- Screenshots: schedule-generator-toolbar.png, schedule-generator-timeline-menu.png, schedule-generator-holiday-toolbar.png under design-qa-assets/.

## Schedule Generator — month / week / day display (local only)

- Added a restrained 月 / 周 / 日 segmented control in the sticky upper-left timeline header. Month retains the overall schedule; week expands to weekly columns with ISO week numbers; day expands to daily columns. The date at the viewport center is retained when changing scale or zoom. This is a display preference and does not change plan dates or the saved-state/history.
- Browser verified against the readable template: 14 month ticks → 62 weekly ticks → 427 daily ticks. Daily dragging by one 36px column previewed DVT1 from 2027-07-09 to 2027-07-10; Cancel restored the date. Returning to month restored horizontal scroll to zero with Undo disabled. Daily SVG export retained all 427 ticks and directed arrows. Large PNG export resolution is capped at 16384px per dimension.
- 32 model/service/axis tests passed, including leap day, uninterrupted UTC days, ISO week/year boundaries and scale spacing. Targeted ESLint, whitespace checks and production build passed. No deployment or shared-plan write was performed.
- Local previews: design-qa-assets/schedule-generator-week.png and schedule-generator-day.png.


## Cloud Run — latest Schedule Generator deployment (2026-10-22)

- User explicitly requested Google Cloud upload after local approval. Revision `pdc-program-management-generator-1022-035931` built successfully and now receives 100% of service traffic; Ready, ConfigurationsReady and RoutesReady are all True.
- Online URL: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate
- Live HTML/static-resource verification passed for the top toolbar, month/week/day control, timeline ordering, Roadmap picker, directed-arrow marker and drag interactions. The old Composer heading is absent, and the landing-page Toolbox entry points to Schedule Generator.
- Page HTTP 200; anonymous same-origin schedule API and Roadmap-picker requests HTTP 401; foreign-origin schedule API HTTP 403. Authenticated interactions were verified locally earlier; this smoke check does not claim signed-in production CRUD testing.
- Deployment source hashes match the current component/model/style/API/navigation files. Staging excluded environment and credential files, and deployment did not replace runtime environment settings.

## PDC shared Apple controls — design enforcement (local only)

- Added DESIGN_SYSTEM.md as the project-wide baseline and linked its mandatory control rules from AGENTS.md. Native select/date/month/week controls are now rejected by ESLint; tests verify rejection of representative future regressions and scan all React business sources.
- Reused and consolidated AppleSelect/AppleMultiSelect, added shared ApplePopover and AppleDatePicker. Dropdown surfaces use subtle borders, near-white material, rounded options, graphite checks and quiet focus feedback. Portals avoid sidebar/modal clipping, nested popovers close in order, and reduced-motion/transparency/contrast preferences are supported.
- Replaced every native select/date field currently present in React business pages, including Generator template/line-type/timeline/dialog pickers, all Generator dates, and both Admin Page selectors. Holiday and Export use the same floating surface; secondary toolbar actions no longer have hard outlined boxes. Project search retains blank-query and fuzzy Roadmap behavior with the shared surface.
- Browser verified: actual template dropdown and calendar appearance, keyboard calendar navigation, Generate receiving 2026-12-10, Holiday nested calendar remaining open while the child closes on Escape/selection, and adding an EE milestone dated 2027-02-15 through the modal's real form values. The local test milestone was undone. RF Design Team multi-select changed to IoT and restored All. No shared schedule or permissions were saved.
- Browser native select/date count is zero; blank Roadmap query produced no dropdown; browser console errors were empty. All 36 control/calendar/schedule/service tests, targeted ESLint, TypeScript and production build passed.
- Evidence: schedule-generator-apple-dropdown.png, schedule-generator-apple-calendar.png, schedule-generator-apple-export.png and pdc-apple-multiselect.png in design-qa-assets/.
- These corrections are local. The prior Cloud Run revision is unchanged; this pass did not upload or deploy.

## Schedule Generator — create blank schedule (local only)

- From template now includes Create blank schedule. It opens a new draft with one empty Main timeline, retaining the selected Roadmap Project and Start date without carrying template milestones, connections or holidays. Existing saved schedules are not overwritten.
- Unsaved edits trigger the existing styled dialog with Cancel/Create. Browser verified Cancel retained all 56 template milestones and the selected Project; Create produced zero milestones and zero active holidays while retaining Artura_27 and 2026-12-09.
- Browser verified adding the first Kickoff milestone used 2026-12-09, right-clicking Main added an EE timeline, and Save as proposed Artura_27. The save dialog was cancelled and test additions undone; no shared data was saved.
- Targeted ESLint, all 4 Apple control checks, production build and whitespace checks passed. Actual screenshot: design-qa-assets/schedule-generator-blank.png. No Google Cloud upload or deployment performed.

## Schedule Generator — date/grid alignment (local only)

- Removed the header's extra horizontal inset and centered each date label on its grid coordinate. SVG date/year labels use the same coordinate and middle anchor for exported images.
- Browser measured all 14 month, 62 week and 427 day label centers against their corresponding vertical lines; maximum error stayed below 0.01px, including day view at 125% zoom with horizontal scrolling. Returned to month view at 100%. SVG labels have zero coordinate offset from their lines.
- Targeted ESLint, 8 control/calendar/axis tests, production build and whitespace checks passed. Screenshot: design-qa-assets/schedule-generator-axis-aligned.png. No shared data write or cloud deployment.

## Schedule Generator — close details clears selection (local only)

- The inspector's Close details button now clears the selected milestone and connection together with closing the panel.
- Browser verified selecting EVB showed its inspector and one selected node; closing left zero inspectors, zero selected nodes and zero focused dependency arrows. Selecting EVB again reopened its details normally, then closing cleared selection again. No plan data was changed.
- Evidence: design-qa-assets/schedule-generator-details-closed.png. Targeted ESLint, all 4 control checks, production build and whitespace checks passed. No cloud deployment.
- Follow-up browser verification selected the EVB → EE EVB GR connection, confirmed the Connection inspector opened, then closed it. Result: zero detail panels, zero selected nodes and zero focused arrows. The shared close handler already clears both selection states; no further implementation change was needed. Screenshot: design-qa-assets/schedule-generator-line-details-closed.png.

## Cloud Run — Apple controls and final Generator corrections (2026-10-22)

- Explicit upload request completed: revision `pdc-program-management-generator-1022-051102` receives 100% traffic. Service Ready, ConfigurationsReady and RoutesReady are True.
- Cloud build and all 36 local control/calendar/schedule/service tests passed. All 132 staged source/configuration/asset hashes match the deployment snapshot; environment and credential files were excluded. Existing runtime configuration was retained.
- Online page returned HTTP 200. Delivered assets confirm shared Apple controls, Create blank schedule, centered date/grid labels, close-details clearing both selection states, directed arrows, timeline ordering, month/week/day controls and Roadmap matching. Landing Toolbox links to Schedule Generator.
- Anonymous same-origin schedule API and Roadmap-picker requests return 401; foreign-origin schedule API returns 403. This deployment smoke check verifies served code and access boundaries; signed-in editing was verified locally in the earlier sections, without writing shared schedule data.
- Live page: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate

## Schedule Generator — equal toolbar fields and immediate date choice (local only)

- Project, From template, Start date and Holidays now share Start date's 135px desktop width. Holidays is a field title above the trigger; its content shows only the active count with calendar/caret icons.
- Start date uses AppleDatePicker's immediate confirmation mode: calendar-day clicks and complete valid typed dates update the value and close the calendar without an Apply button. Invalid/incomplete input stays open without changing the chosen date. Other date pickers retain their existing manual input confirmation.
- Browser measured all four controls at 135 × 36px with identical vertical positions and no outer horizontal overflow. A single day click updated to 2026-12-10 and closed the calendar. Invalid 2026-02-30 did not change the value; valid typed 2026-12-11 applied immediately and Generate read that exact date. Generation preview was cancelled. Holiday preview changed 3 active to 2 active, and Cancel restored 3 active. Start date was restored to 2026-12-09; no shared data was saved.
- Targeted ESLint, 4 shared control/calendar checks, production build and whitespace checks passed. Evidence: design-qa-assets/schedule-generator-equal-toolbar.png and schedule-generator-start-date-instant.png. No Google Cloud upload or deployment.

## Schedule Generator — six chart and editing refinements (local only)

- Date grid lines are now very faint dashed lines. Each timeline's horizontal span stops at the first and last visible dated milestone; empty and single-point rows have no span. Browser measured every rendered span against its endpoints with zero coordinate error.
- Timeline context menu now reuses ApplePopover and includes Remove this timeline. Removing a row deletes its milestones and incident connections, clears stale legacy dependency references, and preserves other milestone dates. Main removal promotes a remaining anchor; removing the final row leaves an empty plan that can accept a new timeline. Undo restores the whole row.
- Project search is 100px wide at the tested 1280px viewport (previous default 150px), with a shorter placeholder; the Roadmap results keep a readable floating width. Browser verified Art search still returns matching Roadmap projects, with no outer horizontal overflow.
- Removed the Timeline selector from existing milestone details. Creation/insertion dialogs retain their destination field. Line selection now highlights only the exact connection, while related connections remain neutral and associated milestones are not selected visually.
- Browser verified: selecting EVB → EE EVB GR with a mouse produced exactly one highlighted line among 55 visible dependencies and zero selected nodes. Removing EE changed 12 timelines / 56 nodes / 55 edges to 11 / 48 / 47, removed all EE references, and Undo restored 12 / 56 / 55. Add timeline below still inserted Validation immediately after EE, then Undo removed the test row. Escape closed the shared menu and returned focus to EE.
- All 38 control/calendar/model/service/editing tests, targeted ESLint, production build and whitespace checks passed. No shared data was saved and no Google Cloud deployment was performed.
- Evidence: design-qa-assets/schedule-generator-refined-overview.png, schedule-generator-single-line.png, schedule-generator-remove-timeline-menu.png, schedule-generator-milestone-simplified.png.

## Cloud Run — six refinements deployed (2026-10-22)

- Explicit update request completed: revision `pdc-program-management-generator-1022-054214` receives 100% traffic. Ready, ConfigurationsReady and RoutesReady are True. Cloud Build `ca46849c-c74d-491f-b15a-0453cb1f5e60` completed successfully.
- All 38 local checks passed again; all 132 staged file hashes were verified against the local deployment source. Environment and credential files were excluded; runtime configuration was retained.
- Online page HTTP 200; delivered assets contain faint dashed grid, bounded timeline spans, Remove this timeline, shortened Project search, the removed milestone Timeline field, and shared Apple controls. The deployed chart source includes exact-connection-only highlighting verified interactively in the local section above.
- Same-origin anonymous schedule API and Roadmap requests remain HTTP 401; foreign-origin schedule API remains HTTP 403. No shared schedule data was modified during deployment checks.
- Live page: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate

## Schedule Generator — editable natural timeline segments (local only)

- Replaced the continuous background spans with individually selectable directed segments between adjacent visible, dated milestones in every timeline. Existing connections between the same endpoints take precedence, preserving their direction and appearance without duplicate arrows. The selected segment alone highlights and opens the shared Connection inspector.
- Natural segments retain the existing scheduling calculations: viewing a template or editing line appearance introduces no new date constraints. Appearance, reversal and removed gaps persist in generator.timelineLinks. Explicit scheduling arrows still use the existing cycle-safe dependency model. A drag between naturally connected endpoints keeps its appearance and requested direction.
- Default segments support color, solid/dashed/dotted type, reverse, removal and insertion. Inserting on a natural row segment keeps the milestone on that timeline and splits the segment with the same appearance/direction, including coincident and one-day intervals. Removed lines remain disconnected after serialization/reload; Undo restores them. Removing rows or milestones cleans their saved segment overrides.
- Browser verified 44 natural/adjacent segments in the template. A mouse click on ROW Build EVT → DVT1 opened its Connection editor with exactly one selected line and zero selected nodes. A 48-day interval preview changed only DVT1 and was cancelled. Graphite + dashed + reverse worked; inserting Build review split the reverse segment into -24/-23 day parts while keeping the original dates. Removal left a gap and Undo restored the segment. All test edits were undone; no shared plan was saved.
- All 46 control/calendar/model/service/editing tests, targeted ESLint, production build and whitespace checks passed. Screenshot: design-qa-assets/schedule-generator-natural-segment-editor.png. No Google Cloud upload/deployment.

## Schedule Generator — project Schedule overview and simplified editing (local only)

- Moved Month / Week / Day to the upper-right toolbar. Removed Generate, Reset changes and the top Add milestone action, including their obsolete generation/save-as/menu code. Double-clicking a timeline still adds a milestone. Save is graphite with white text; direct SVG and PNG actions remain. Start date now shifts the existing schedule immediately while retaining calendar intervals.
- Added Schedule overview immediately before HW Status in Product Status → Project workspace. Generator Save publishes the full editable plan to the selected Roadmap project. Reused the same editor in the new tab; its Project field is read-only and bound to the enclosing workspace project.
- Added a separate Schedule overview sheet in the existing schedule database, chunked editable-plan persistence, project binding validation, existing page permissions, same-origin write protection and version conflict handling. Existing private templates remain separate. Version checks serialize within one Node process; deployments with concurrent replicas still require a shared lock for cross-instance writes.
- Browser verification used a secondary local production server whose Sheets adapter stored all Schedule overview writes in a disposable local fixture and blocked remote writes. Saved the 56-point Time Plan Template to Artura_27, opened it from Project workspace, edited EVB's name/color, saved again, switched tabs and reopened: both edits persisted, and Project remained read-only. Saving the older Generator window displayed the newer-version conflict dialog without overwriting the updated plan. No real project data was written.
- Verified Month/Week/Day actions, SVG/PNG export entry points, exact black/white Save styling, absence of removed toolbar actions, no outer horizontal overflow, and no browser console errors. Anonymous overview reads returned 401; foreign-origin overview writes returned 403. All 50 related tests, targeted ESLint, production build and whitespace checks passed.
- Screenshot: design-qa-assets/schedule-overview-editable.png (isolated test data). No Google Cloud upload or deployment performed.

## Cloud Run — Schedule overview deployed (2026-10-22)

- Explicit upload request completed. Revision `pdc-program-management-overview-1022-064328` receives 100% traffic; Ready, ConfigurationsReady and RoutesReady are True. Build `a066ca89-85f4-4ab3-84a2-e0ea7cb3edde` succeeded. All 50 related tests and targeted ESLint passed before upload; the cloud Docker build completed compilation and type checking.
- Verified all 134 staged file hashes against the local snapshot. Environment and credential files were excluded; existing runtime configuration was retained. Revision and service maximum instances are both 1 for the current in-process save queue. The service cap was temporarily 2 while old/new revisions switched, then restored to 1 and re-verified.
- Live Generator and Product Status pages returned HTTP 200. Served resources confirm English Month/Week/Day, black Save, direct SVG/PNG, removal of obsolete toolbar actions, natural timeline segments, Schedule overview tab, locked Project field and newer-version conflict handling. Landing Toolbox still links to Schedule Generator.
- Anonymous Schedule overview GET/POST return 401; foreign-origin POST returns 403. Existing template API retains the same 401/403 boundaries. These production checks verify delivered code and access controls; authenticated save/reopen/edit behavior was verified with isolated local data above. No shared project record was written during deployment verification.
- Live page: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate

## Schedule Generator — sliding date scale, Export menu and offset labels (local only)

- Month / Week / Day uses a shared white motion indicator with a component-scoped layout ID and reduced-motion handling. Save sits immediately to the right of Holidays, aligned to its 36px control height. SVG and PNG are menu items inside the shared Apple Export popover.
- Added Offset days immediately left of Export. It shows signed day intervals above the horizontal sections of adjacent milestone connections, including routed short segments, and hides them on a second click. The preference is included in the saved plan and restored when opening Schedule overview. Export clones the visible chart, so the chosen label visibility carries through to SVG/PNG.
- Browser verified a continuously changing indicator transform during date-scale switching, 44 visible labels for 44 timeline segments when enabled, zero labels when disabled, Save/Holidays alignment, no page horizontal overflow, Export keyboard navigation and Escape returning focus to its trigger. SVG/PNG menu actions completed without browser console errors. No shared schedule was saved.
- All 50 related tests, targeted ESLint, final production build and whitespace checks passed. Screenshot: design-qa-assets/schedule-generator-offset-export.png. These changes have not been deployed to Google Cloud.

## Schedule Generator — Apple icon tooltips (local only)

- Replaced the Offset days text control with a compact calendar icon matching the adjacent dependency control. Its hover text reads `show all offset days`; the existing toggle still controls the timeline interval labels.
- Undo, Redo, Show all dependencies and Show all offset days now use the shared near-white Apple tooltip on hover and keyboard focus instead of native `title` bubbles. The shared rule is recorded in `DESIGN_SYSTEM.md`.
- Browser screenshot confirms the icon, its active state, and the pale rounded tooltip without a black border: `design-qa-assets/schedule-generator-apple-tooltips.png`. The Apple controls test, targeted ESLint, production build, and whitespace check passed. No Google Cloud deployment was performed.

## Schedule overview — read-only chart and floating view controls (local only)

- Product Status now mounts a read-only Schedule overview rather than the Generator editor. The project/template/date/holiday toolbar, Save, undo/redo, Export and editing panel are absent there. A bottom floating dock contains Month/Week/Day, dependency and offset-day visibility toggles, and zoom. Edit sits at the bottom right; viewers without edit permission see it disabled.
- Edit opens Schedule Generator with the selected project locked and loads that project's saved overview through the existing read API. The Generator remains the only place to modify and save the schedule. Clicking a milestone in Overview does not open an editor.
- Browser checked layout, Week switching, offset label toggling, read-only milestone interaction, and the Edit transition into a populated Generator. The visual check used a temporary local GET fixture because the local selected project had no published schedule; the fixture was removed immediately afterward, and no shared project was written. Screenshot: `design-qa-assets/schedule-overview-readonly-dock.png`.
- All 68 tests, targeted ESLint, production build and whitespace checks passed after removing the fixture. No Google Cloud deployment was performed.

## Cloud Run — read-only Schedule overview deployed (2026-10-22)

- Explicit upload request completed. Revision `pdc-program-management-schedule-view-1022-0804` is Ready and receives 100% of service traffic. Regional Cloud Build `af1577aa-8b63-43e4-af0f-f9afe7f8925c` succeeded, including the container's webpack compilation and TypeScript check.
- Built from a separate 133-file source snapshot whose hashes matched the local runtime files. No environment or credential files were staged. The new revision retained all 15 existing runtime environment entries and the service account. The service's temporary instance cap of 2 was restored to 1; the new revision cap is also 1. The temporary QA tag was removed.
- The tagged revision and final service URL returned HTTP 200 for Product Status and Schedule Generator. Served JavaScript included the read-only Overview dock, Edit project link, and offset-day control. The landing Toolbox still links to Schedule Generator. Unauthenticated Schedule overview data requests returned 401. Browser interaction validation used the isolated local fixture above; no shared schedule was saved during deployment checks.
- Live page: https://pdc-program-management-yji4fivn2a-de.a.run.app/schedule

## Schedule Generator — fresh entry without a default template (local only)

- Normal Generator entry starts with an unselected Roadmap project, an unselected template, and an empty Main timeline. Removed the automatic first-template load. Explicit Schedule overview Edit links still load their selected project's saved plan; the page key resets editor state when switching between that entry and a normal entry.
- Removed Create blank schedule from the template menu together with its constant, action handler and confirmation dialog branch.
- Browser loaded Time Plan Template and selected Artura_27, then opened Generator again: both controls were unselected and the chart was empty. The expanded Apple template menu contained only the placeholder and existing templates. No schedule was saved. Screenshot: `design-qa-assets/schedule-generator-fresh-start.png`.
- Targeted ESLint, all four Apple control checks, production build and whitespace checks passed. These changes have not been deployed to Google Cloud.

## Schedule Generator — complete offset digits (local only)

- Removed the 4px white glyph outline from offset labels. At a 10px font size, that outline can cover neighboring characters; labels now render with a plain fill above the horizontal line. The shared chart change also applies to Schedule overview and cloned SVG/PNG exports.
- Browser checked Time Plan Template with offset labels enabled, including `60d`, `-28d`, `-56d` and `148d`. No schedule was saved. Screenshot: `design-qa-assets/schedule-generator-offset-digits.png`.
- Targeted ESLint, all four Apple control checks, production build and whitespace checks passed. This fix has not been deployed to Google Cloud.

## Schedule Generator — Start date calendar without text entry (local only)

- Start date uses the shared date picker's calendar-only mode: the bottom manual date field is absent, while month navigation, day selection, keyboard navigation and Today remain. Removed the now-unused text-entry auto-apply branch; other date pickers retain their existing manual entry and Apply action. Recorded the Start date exception in `DESIGN_SYSTEM.md`.
- Browser selected December 10 and confirmed the calendar closed immediately and Kickoff shifted to December 10, then used Undo to restore the local draft. Verified the Milestone date calendar still has its manual date field and Apply button. No shared schedule was saved. Screenshot: `design-qa-assets/schedule-generator-start-calendar-only.png`.
- Targeted ESLint, all four Apple control checks, production build and whitespace checks passed. No Google Cloud deployment was performed.

## Schedule overview — matching blue Edit action (local only)

- Matched the HW Status Edit action's blue fill (`#2563EB`), white 14px semibold text, 48px height, pill corners, spacing, shadow, hover treatment, and bold pencil icon. Preserved the Overview link to Schedule Generator and its permission handling.
- Browser verified the updated action on Harmony_27 Schedule overview. Screenshot: `design-qa-assets/schedule-overview-blue-edit.png`. Targeted ESLint, all four Apple control checks, production build and whitespace checks passed. No Google Cloud deployment was performed.

## Product Status — stable project tabs (local only)

- Unified the main workspace top padding to 32px. Schedule overview previously used 16px while the other project workspaces used 32px. The tab row is now a non-shrinking sibling of the scrollable content region, so scrolling a status page cannot move it. Content scroll resets on workspace/project changes.
- Browser compared Harmony_27's Schedule overview, HW Status, SW Status and Camera Status. The tab strip remained at the same viewport position in each case; scrolling HW content moved only the content below it. No project data was changed. Screenshots: `design-qa-assets/product-status-overview-fixed-tabs.png` and `design-qa-assets/product-status-hw-fixed-tabs.png`.
- Targeted ESLint, all four Apple control checks, production build and whitespace checks passed. This fix has not been deployed to Google Cloud.


## Schedule Generator — Apple milestone tooltips (local only)

- Replaced browser SVG title hints with the shared ApplePopover tooltip surface. Node name, full date and notes remain available on pointer hover and keyboard focus, including the shared read-only overview chart. Removed native hints from the connection handle, axis and timeline labels. Tooltip uses a near-white material, 14px corners, soft shadow and zero border, and remains outside SVG exports.
- Browser verified EVB hover/focus, Escape dismissal, scrolling dismissal and a late TMO milestone near the viewport edge. Confirmed no native title attributes/elements remain within the chart, the tooltip stays inside the viewport and computed border width is 0px. No schedule was saved. Screenshot: design-qa-assets/schedule-generator-apple-milestone-tooltip.png.
- Updated DESIGN_SYSTEM.md and AGENTS.md to cover SVG milestones and read-only previews, not just toolbar icons. Added ESLint restrictions and regression scanning for native SVG/chart title tooltips. Targeted ESLint, all 79 tests, production build and whitespace checks passed. No Google Cloud deployment was performed.


## Schedule Generator — latest project schedules as templates (local only)

- From template now combines permitted legacy templates with every saved project Schedule overview. Project entries reference the current saved schedule rather than a duplicate JSON record; reopening the dropdown and saving refreshes the directory, and every project-template load reads current content without caching it. Published project entries replace same-name legacy entries.
- Template loads create a deep copy bound to the selected destination. Saving uses the destination version and writes only its overview. Both UI and POST validation reject using a project template to overwrite that same project; explicit Overview Edit remains available. Source changes affect future loads, not already copied drafts or saved destination projects. Existing controls and fresh-open blank Project/template defaults are retained.
- Five new service-backed tests cover catalog membership/latest versions, source JSON and revision preservation, independent destination records, source updates versus existing drafts, stale destination rejection, same-project rejection and read-only legacy sources. All 84 tests, targeted ESLint, production build and whitespace checks passed.
- Browser verified the Apple template list, legacy template loading, unchanged source/target selection and the local Stockholm_26 destination draft. Browser verification did not click Save or change shared schedule data. Project-template save/update isolation was exercised with in-memory sheets, not production writes. Screenshot: design-qa-assets/schedule-generator-live-project-templates.png. No Google Cloud deployment was performed.


## Schedule Generator — bridges at connection crossings (2026-10-22)

- Vertical dependency connections now use a small rightward semicircular hop where they cross visible horizontal connections. A white underlay keeps the crossing legible regardless of SVG paint order. Orthogonal routes, rounded corners, endpoint arrows, dates and dependency data are preserved. Shared endpoints and grid lines do not create bridges; closely spaced intersections reduce their radius.
- Shared chart rendering covers Generator, read-only Schedule overview, live drag previews and SVG/PNG exports. Bridge overlays select their owning connection when clicked; read-only overlays remain inert.
- Browser loaded Time Plan Template without saving, inspected all dependencies and the selected EVT dependencies, then clicked a ROW Build crossing: only Main EVT to ANT Active Tuning was selected and its Connection editor opened. Screenshot: design-qa-assets/schedule-generator-crossing-bridges.png.
- Four new geometric tests cover crossings, reverse direction, non-crossings/shared endpoints, spacing and retained rounded corners. All 88 tests, targeted ESLint, production build and whitespace checks passed.


## Cloud Run — latest Schedule updates and crossing bridges deployed (2026-10-22)

- Regional Cloud Build d68f5dd3-fbd2-4b11-a0d9-df2019df583b succeeded. Revision pdc-program-management-schedule-bridge-1022-v2 is Ready and receives 100% of production traffic. The intermediate pre-bridge revision was never promoted; the superseded first bridge build was cancelled. Temporary Schedule QA tags were removed.
- A separate 138-file source snapshot matched local runtime file hashes and excluded environment files, credentials, logs and QA assets. All 15 runtime environment entries, service account and both instance limits (1) were verified unchanged without printing secret values.
- Both tagged revision and final service URL passed HTTP checks for Generator, Product Status and landing page plus all 14 referenced script assets. Served bundles contain the bridge overlays and click handlers, live project templates and Apple tooltips. Anonymous schedule-data requests return 401 and foreign-origin writes return 403. No shared schedule was saved during checks.
- Live Generator: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate


## Schedule Generator — one project with POR / CWV / Compare (2026-10-23, local only)

- Added a shared Apple sliding POR/CWV/Compare control to Generator and read-only Schedule overview. Each project still saves one overview record, revision and stable set of milestone IDs. POR remains the editor's date; cwvDate stores independent actuals. Serialization writes explicit porDate/cwvDate aliases into existing storage fields.
- POR scheduling, Start date and holiday recalculation preserve all actual dates. CWV entry, clearing, dragging, arrow-key adjustments and undo affect only that milestone's actual date, never other actuals, POR or dependency offsets. Missing CWV appears as a hollow POR-position reference with no actual date label; that fallback is never saved. Legacy CWV-only dates migrate only to actual fields, without inventing POR constraints or changing source records.
- Compare shows one connection network with pale hollow POR references only where dates differ. Selecting a point reveals the two dates and calendar-day variance; dragging and arrow-key editing are disabled. The inspector reserves chart space, retains an accessible Close action, and the entire focused date-pair area can be selected. SVG/PNG export clones the active mode's chart and filenames include the mode.
- Browser verified a real Time Plan Template draft: EVB POR remained 2027-04-24 after CWV entry at 2027-05-01; variance was 7 days late. Arrow-key movement, drag movement, clearing, undo and mode switches preserved the planned date and other missing actuals. Parker_CWV loaded its existing 193 actual nodes in CWV, with no POR nodes fabricated. No shared Save was clicked.
- A temporary localhost-only GET fixture, after normal authorization, exercised populated Harmony_27 Schedule overview with illustrative data. Verified read-only POR/CWV, selected comparison, zero editable inputs in the comparison panel, and Edit CWV navigation into the same locked project with CWV selected. The original API was restored byte-for-byte before final checks. No fixture or synthetic dates were written to any shared sheet.
- Five new tests exercise legacy and explicit dual-date normalization, isolated CWV edits, POR propagation preserving actuals, fallback projections/variance and actual save/reload/indexing by the same project and milestone IDs. All 93 tests, targeted ESLint, production build and whitespace checks passed. Screenshots use illustrative local data: design-qa-assets/schedule-generator-por-mode.png, schedule-generator-cwv-mode.png, schedule-generator-compare-mode.png and schedule-overview-compare-mode.png.
- Original Parker_POR / Parker_CWV template records remain untouched for the user's later correction. HW Schedule synchronization remains a separate follow-up; no Google Cloud deployment was performed for these changes.

## POR / CWV visual QA against the approved images (2026-10-23)

Source visual truth:
- POR: /Users/xuanmu/.codex/generated_images/01a160ab-b5cc-76a2-b3eb-c26e1dccf20a/exec-9fe6cf6e-8641-4f71-9d13-a3598108a678.png
- CWV: /Users/xuanmu/.codex/generated_images/01a160ab-b5cc-76a2-b3eb-c26e1dccf20a/exec-4802aa76-1852-410f-b4bd-baee5feb0c66.png
- Compare: /Users/xuanmu/.codex/generated_images/01a160ab-b5cc-76a2-b3eb-c26e1dccf20a/exec-b54e9367-5bc5-4a90-8308-5a3b3721e55b.png

Implementation: http://localhost:3100/toolbox/schedule-generate; actual screenshots are design-qa-assets/schedule-generator-{por,cwv,compare}-mode.png. States are POR with no inspector, CWV selected EVB, and Compare selected EVB with POR 2026-10-07 / CWV 2026-10-14. The illustrative local fixture uses three lanes; these are not the real project's saved dates. The fixture was removed after capture and the original GET API restored byte-for-byte.

Normalization: source images are 1487x1058 pixels; browser screenshots are 1280x720 pixels at 1280x720 CSS pixels (1x). Source images were resized proportionally to width 1280 (height 911) for the combined boards. The browser has a shorter fixed viewport and its available API has no viewport resize capability. Full-page height and the number of visible lanes are therefore not treated as pixel-exact comparisons. Focused same-state regions compare the actual controls and selected inspector. Existing PDC shell, equal-width toolbar fields and real chart layout remain authoritative where the mock's illustrative geometry differs.

Full-view comparison evidence, opened together:
- design-qa-assets/schedule-date-por-comparison.png
- design-qa-assets/schedule-date-cwv-comparison.png
- design-qa-assets/schedule-date-compare-comparison-final.png
Focused comparison evidence: design-qa-assets/schedule-date-compare-inspector-final.png (source and implemented inspector in the same image).

Findings / comparison history:
- [P2, fixed] Initial Compare inspector put Edit CWV below the fold at 720px height. Evidence: schedule-date-compare-inspector.png. Added compact spacing for comparison panels on short viewports and removed redundant helper copy there. The post-fix full-view and focused boards show dates, variance and Edit CWV together above the fold.
- [P2, fixed] Selecting a comparison point could be cleared when opening the inspector resized the chart. Selection now commits on click, with a hit area spanning the POR/CWV pair. Verified selecting from the full-width chart, repeated selection and keyboard focus; the panel remains open and arrow keys leave both dates unchanged.
- No remaining actionable P0/P1/P2 issue was observed in the desktop states tested.

Required fidelity surfaces:
- Typography: system/SF fallback, restrained weight hierarchy and existing PDC 11-13px control/chart labels retained. Selected milestone heading remains 20px. Short-screen comparison spacing is compact; normal-height panels keep the existing rhythm. Minor scale differences from raster mock type are expected from the real product's existing type system.
- Spacing/layout: one workspace, compact top controls, sliding mode strip, one lane per timeline, reserved inspector space, faint dashed grid and selected-only dual-date detail match the selected direction. Short viewport keeps Save, Close and Edit CWV reachable. Existing date-axis formatting and three-lane illustrative fixture are intentional constraints, not extra screens.
- Colors/tokens: white, fog gray and graphite surfaces with muted blue selection; no black tooltip/menu border. Neutral variance replaces the mock's amber badge to honor the user's restrained-color preference. No red/green status network was added.
- Assets: existing Motorola logo and Phosphor icon system reused. No new raster asset is needed. The Gantt remains the existing functional SVG chart (not a replacement illustration), with editable data and current-mode SVG/PNG export.
- Copy/content: POR, CWV, Compare, Planned dates, Actual dates, Plan vs actual, Date comparison, Variance and Edit CWV are English and specific. Empty actuals explicitly say CWV not entered; no actual date is printed for a fallback reference. Unknown POR is not inferred from old CWV records.

Interaction checks: template load, CWV calendar text entry and Apply, actual drag and arrow-key moves, clear/undo, sliding switches, comparison selection, no Compare edits, close clears selection, Overview read-only modes and Edit CWV navigation to the same locked project. Save/reload/project isolation and normalized storage indexes are tested with the real service and in-memory sheets, not production writes. No shared schedule was saved during browser checks. Mobile-specific visual QA and a live Google Sheets save are residual test gaps; this is an existing desktop tool and no database overwrite was needed to verify this change.

Implementation checklist: source/API fixture restored; no native chart titles; existing schema columns reused; old Parker source records preserved; run final lint, 93 tests, production build and whitespace check. No Cloud deployment requested in this implementation pass.

Follow-up polish: none required for the approved desktop flow.

final result: passed
Final post-QA targeted ESLint, all 93 tests, production build and whitespace check passed. The original API byte comparison also passed.


## Cloud Run — POR / CWV / Compare deployed (2026-10-23)

- Explicit Google Cloud upload request completed. Regional Cloud Build 2647e992-a1e7-4061-9d21-c537bb3950e9 succeeded; revision pdc-program-management-schedule-dates-1023-0229 is Ready and receives 100% of production traffic. Image digest: sha256:d5fa837ecb1999858ac027bb712631a446befe5fd4fdc34f399df9e8ac94eeaf.
- Deployed a separately staged, hash-verified 140-file runtime snapshot. Compared with the previous deployed snapshot, the only runtime changes are the Schedule date model, Generator/Overview/chart, their CSS, the existing Generator route and two new shared date-mode/detail components. Environment files, credentials, desktop metadata, docs and screenshots were excluded. All 15 existing runtime environment entries, service account and instance caps (1) were verified unchanged without displaying credential values.
- Before promotion, the tagged revision passed three page HTTP checks, all 14 referenced script assets, deployed date-mode/detail code markers and prior bridge/template/Apple-tooltip markers. Anonymous data APIs returned 401 and foreign-origin writes returned 403. The same checks passed again at the final production URL after promotion. The temporary QA tag was removed; unrelated service tags were preserved.
- Re-ran targeted ESLint, all 93 tests and whitespace checks before deployment. The cloud container build also passed webpack compilation and TypeScript checks. No migrations, shared Save requests or sheet writes were used in deployment checks. Original Parker_POR and Parker_CWV records were not merged or modified.
- Live Generator: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate
- final result: passed


## Parker_27 — real database merge and display (2026-10-23)

- User explicitly requested merging the old POR/CWV records. Prepared and tested a one-off database migration before applying. All 95 tests, targeted migration ESLint and whitespace checks passed. The migration used the existing chunked overview service, a pre-write snapshot comparison and one atomic batch containing native backups, archive operations and source/index writes.
- Read-back passed for all four hidden backup sheets, remaining ganttData records, the published Parker_27 schedule and all structured indexes. Result: 30 timelines, 205 nodes, 190 POR dates and 199 CWV dates. Original two Parker records are preserved in Backup Parker 20261023025300703 1; other source records were unchanged. This is a data migration, not another application deployment.
- Browser verified the actual shared database via localhost Generator, selected Compare and Main OK2P, then switched to Week for a readable view. POR 2026-10-09 / CWV 2026-10-06 displays 3 days early. From template now lists Parker_27; Parker_POR and Parker_CWV no longer appear as active entries. No browser Save was clicked. Screenshot: design-qa-assets/parker-merged-real-dates.png.
- The production URL requires the user's approved Google sign-in, so visual verification used localhost with the same shared database and no fixture. Live link: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate?project=Parker_27&mode=compare
- final result: passed

### Parker legacy default colors corrected — 2026-10-23

The merge had promoted legacy base blues (`#2176bd`, `#247bc2`) into explicit milestone highlights, unlike modern template loading. Corrected only 196 unchanged imported defaults in live Parker_27 (revision 1 → 2), preserving 9 custom highlights. Source/index snapshots were backed up in hidden sheets and verified; the saved plan round-tripped with no other changes. Updated merge regression coverage; 16 targeted merge/storage/overview tests and targeted ESLint passed. Real-database localhost verification confirmed graphite Main nodes, gray secondary nodes, and normal blue selection feedback. Screenshot: `design-qa-assets/parker-default-colors-corrected.png`. No application deployment was needed for this data correction.

## Unified POR / CWV / Gap chart — 2026-10-23 (local implementation)

Source visual truth: `/Users/xuanmu/.codex/generated_images/01a160ab-b5cc-76a2-b3eb-c26e1dccf20a/exec-c6ad4974-0a8e-4aa1-b176-8b34fa1d5774.png`, plus the user's subsequent instructions: remove all POR/CWV/Gap switches; use one chart; allow no diagonal gap connectors. The reference uses illustrative May–July milestones. Verification uses the real Parker_27 record and its October date differences, without replacing or saving its dates.

Implementation: `http://localhost:3100/toolbox/schedule-generate?project=Parker_27`. Screenshots: `design-qa-assets/schedule-unified-gap-real-data.png`, `schedule-unified-gap-late-real-data.png`, `schedule-overview-unified-gap.png`.

Viewport and normalization: browser 1280×720 CSS px, screenshot 1280×720 px (1×); source 1642×958 px, proportionally normalized to 1280×747 for the full comparison. Full-view comparison evidence: `design-qa-assets/schedule-unified-gap-comparison.png`. Focused same-early-gap geometry comparison: `design-qa-assets/schedule-unified-gap-detail-comparison.png`. These boards were opened and reviewed together. Different names, dates, empty later EE lanes and shorter viewport are real-data/viewport differences, not substituted fixture content.

Findings and comparison history:
- [P2, fixed] A wide paired-node hit region plus nearest-node re-selection could open adjacent HW lock when choosing 2nd Build. Removed the wide intercepting rectangle and nearest-node substitution. POR and elevated CWV now have local hit targets tied to their stable milestone ID. Re-tested 2nd Build: detail heading/date fields are correctly 2nd Build, POR 2026-10-15, CWV 2026-10-27, Gap -12.
- [P2, fixed] In Bright white, the -12 and +1 annotations could collide with milestone names. Sort labels by their visible dates, reserve separate name/gap/date bands, and provide 180px rows. CWV dates sit beneath their elevated hollow nodes to separate them from gap numbers. Revised evidence: `schedule-unified-gap-late-real-data.png`; both signs, names and dates are legible with flat rounded bracket rails.
- No outstanding P0/P1/P2 finding for the requested unified view. Dense full-project Month views retain the existing need to zoom or use Week/Day for long labels; the final proof uses Week.

Required fidelity surfaces:
- Typography: preserved the project's system font, shared toolbar sizes and 11px chart names/10px dates. Gap uses tabular integer text and restrained weight; full milestone names remain available in Apple tooltips/details.
- Layout/rhythm: preserved equal-width fields, Save placement, Month/Week/Day sliding controls and contained chart scrolling. Removed the entire date-mode row, explanatory legends/captions and idle status footer. Taller rows and separate annotation bands accommodate the elevated actual nodes. Overview keeps its floating view dock and blue Edit action.
- Colors/tokens: POR uses existing graphite/custom milestone colors. Actual nodes have white fill and the matching border color. Only measured gaps use green positive/red negative text; zero differences have no duplicate point/label. Selected-node feedback remains a pale ring without turning default dots blue.
- Assets/rendering: existing Motorola image and Phosphor icons retained. Live SVG data geometry stays vector-based; gap connector straight segments use H/V exclusively, with small quadratic corner rounding. No chart image is substituted for real data.
- Copy/content: removed the three date-mode buttons and their obsolete component/types/projection branches. One editable inspector contains POR and CWV dates and Gap. Read-only overview contains no date inputs or mode controls. Missing dates yield no fabricated gap.

Functional verification:
- Real chart: 200 visible nodes, five unequal-date pairs; all five actual nodes are hollow and lifted above POR. Gaps are +3, -2, -12, +1, -4 with the correct colors. Every rendered gap path contains only orthogonal straight commands and corner curves.
- On Main OK2P, changing CWV from 10/6 to 10/12 showed red -3 while POR stayed 10/9. Setting CWV to 10/9 produced one POR node, no hollow duplicate and no chart Gap label. Undo restored 10/6. Changing POR to 10/10 previewed green +4 while CWV stayed 10/6; Cancel restored the saved dates. No Save action was performed. Reload cleared all temporary edit/redo history.
- Clicking a natural segment opens its editor and selects one edge only; closing clears both node/edge selection. Timeline actions retain Add timeline below/Remove this timeline. SVG and PNG menu actions were exercised without an export error; the exporter uses the live row height for lane labels.
- Product Status → Parker_27 → Schedule overview uses the same geometry, exposes read-only dates/Gap on selection, and links Edit to the locked-project Generator. No date-mode controls remain in either surface.
- Browser console inspected: transient CSS compile errors during obsolete footer-style cleanup were fixed; the current view has no error overlay or subsequent runtime error. Final production build succeeds, targeted ESLint succeeds, 80 schedule/design-control tests pass, and scoped whitespace checks pass.
- Local development server remains on port 3100. No Cloud Run deployment or database write was performed for this change.

Follow-up polish: full-project Month views with many adjacent labels can be inspected at a closer scale; no additional layout redesign was included.

final result: passed


## Unified chart Cloud Run deployment — 2026-10-23

- Service: pdc-program-management, project pdc-digital-system, region asia-east1.
- Ready revision: `pdc-program-management-unified-gap-1023-053421`, 100% production traffic. Build `37ce6a8f-0bcc-4416-9b9f-ad60cb7c49b2` succeeded; image digest `sha256:ba7285ff47f300e1b0689d274dd1b5d59e6a6914188b3486373dc0d32eb980f7`.
- Released an immutable allowlisted source snapshot (139 files), with only eight application files changed and the obsolete ScheduleDateMode component removed. No environment files, credentials, migration scripts, database snapshots or QA images were uploaded.
- Staging and production checks passed: three pages and 14 JavaScript assets; unified gap markers present and obsolete date-mode control absent; anonymous data requests blocked and foreign-origin writes rejected.
- All 15 runtime environment settings, service account, service/revision single-instance limits and existing unrelated traffic tags were preserved. Temporary QA tag removed. No database migration/write was performed.
- Production: https://pdc-program-management-yji4fivn2a-de.a.run.app/toolbox/schedule-generate?project=Parker_27

final result: passed


### 2026-10-23 — Milestone labels and floating inspector correction

User reference: supplied `9361898F-AA95-488A-9E72-13DE3908A1EC` screenshots. Restored milestone names to 19px above their POR baseline (existing collision staggering retained), with a white stroke backing where names cross the POR/CWV bracket. Orthogonal bracket geometry and date values remain unchanged. Removed inspector-dependent chart width and zoom position overrides, including the obsolete wrapper classes in Generator and Overview. The existing absolute Apple-style inspector now overlays the full-width chart.

Actual local verification: Parker_27 at 1280×720, Week view. Before opening, during milestone editing, during connection editing, and after closing, chart viewport stayed 1200px wide, SVG 5662px wide, horizontal scroll 3580px and vertical scroll 0. The OK2P POR dot remained at x=711/y=381 with a 14×14px box. Closing cleared node selection. No schedule was saved and no cloud deployment was performed. Screenshot: `design-qa-assets/schedule-near-label-floating-inspector.png`.

Validation: targeted ESLint passed; Apple control checks 5/5 passed; production build passed; whitespace check passed. Visual inspection confirms labels sit close to the planned nodes, white text backing keeps the bracket intersection readable, and the editor floats above the right side of the unchanged chart.


### 2026-10-23 — CWV status fill and direct inspection

Updated only the shared chart: unequal-date CWV markers use white outlines and status fills (early green #39765a, late red #b34d51), matching their existing Gap text. This applies to Main diamonds and secondary timeline circles. Same-date points and POR colors remain unchanged. The CWV hit area explicitly opens the same milestone inspector without starting a POR drag.

Real Parker_27 browser verification at 1280×720: all five nonzero gaps had white outlines and the correct sign-based fill. Native click on the green Main OK2P CWV diamond opened OK2P with POR 2026-10-09/CWV 2026-10-06. Native click on the red Bright white 2nd Build CWV circle opened 2nd Build with POR 2026-10-15/CWV 2026-10-27. The floating editor retained the chart width and scrolling. Screenshots: `design-qa-assets/schedule-cwv-green-click-editor.png`, `design-qa-assets/schedule-cwv-red-click-editor.png`. No dates were edited, no Save was clicked, and nothing was deployed.

Validation: chart ESLint passed; Apple controls and schedule date tests 11/11 passed; production build passed; whitespace check passed.


### 2026-10-23 — POR/CWV calendars without entry footer

Applied the existing AppleDatePicker calendarOnly option to both milestone date fields. Each calendar retains month navigation, day grid and Today; neither renders a manual text input or Apply button. Added these two fields to the existing calendar-only design rule. Other date pickers are unchanged.

Real Parker_27 browser checks: both calendars contained zero textboxes and no Apply action. Clicking POR 2026-10-16 closed its calendar and entered the existing schedule-change preview; canceled that preview. Clicking CWV 2026-10-28 immediately updated the field and closed its calendar while POR remained 2026-10-15; Undo restored CWV to 2026-10-27. No Save was clicked or database date changed. Screenshot: `design-qa-assets/schedule-milestone-calendar-only.png`. Targeted ESLint, Apple controls 5/5, production build and whitespace checks passed. Not deployed.


### 2026-10-23 — Consistent viewport action position

Root cause: Schedule overview Edit was positioned within the chart (right 90px/bottom 66px in the 1280×720 browser), while HW Status used viewport right/bottom 28px. Added the shared `.workspace-floating-actions` position rule, used by all existing bottom-right Edit/Details anchors in Product Status, Roadmap, resources, prototype, component standards and Function data workspaces. Schedule overview renders its action via a body portal to avoid chart clipping and ancestor transforms; its local position and mobile offset overrides were removed. Button actions, permissions and existing appearance are preserved. Design rule documented in DESIGN_SYSTEM.md.

Live measurements at 1280×720: Schedule overview, HW Status, SW Status, Camera Status and ME Details each had right=28px, bottom=28px, height=48px. Schedule overview and HW Status Edit were both x=1154.859375/y=644. Scrolling the overview chart and HW workspace did not change action coordinates. ME Details is wider by label length but retains the same right edge and height. Screenshots: `design-qa-assets/schedule-overview-edit-position.png`, `hw-status-edit-position.png`, `me-details-position.png`. No editing or saving performed.

Validation: ESLint completed with zero errors (four existing Roadmap warnings unrelated to anchor-class changes); Apple controls 5/5 passed; production build passed; whitespace check passed. Not deployed.


### 2026-10-23 — Default Generator canvas stays blank

The new Generator draft now initializes with zero timelines instead of an automatic Main row. A project with no published schedule uses the same empty plan. Removed the visible empty-state message/button from the chart while preserving its existing right-click Add timeline action. Without lanes, the chart already omits its date axis, grid and SVG; no loaded/template data is suppressed.

Browser verification: fresh `/toolbox/schedule-generate` at 1280×720 had an empty Project, unselected template, zero schedule SVGs, zero timeline labels and no canvas text. Right-click opened Add timeline and its name dialog; Cancel returned to the blank canvas. Existing Parker_27 editor still had its chart and Main timeline. Screenshot: `design-qa-assets/schedule-generator-default-blank.png`. No project data was saved.

Targeted ESLint passed; Apple controls and schedule editing tests passed; production build passed; whitespace check passed. Not deployed.


### 2026-10-23 — Timeline uniqueness, protected Main and controlled stage names

Added duplicate Timeline-name validation (trimmed, case insensitive, repeated whitespace normalized). Main deletion is rejected in the model, including after reordering and for legacy first-row Main identity; its menu omits Remove this timeline. Other rows retain removal. Main milestone creation, insertion and renaming validate against the user's exact 24-name catalog. Canonical casing/spacing is stored when a catalog item is chosen. Legacy imported names are not silently rewritten and other timelines retain free naming.

New ScheduleMilestoneNamePicker uses the existing fuzzy matcher and ApplePopover search-combobox pattern. Search text stays local until a candidate is selected; unmatched text cannot overwrite the stage. Supports arrows, Enter, Escape, outside click/blur and matching options with no system menus/tooltips. The existing add/insert dialog now validates before closing and retains the dialog on invalid Timeline names.

Browser evidence: Main menu contained Add timeline below only; adding ` main ` was rejected in the open dialog, then changing to EE succeeded. EE retained Remove this timeline and was removable. Main Add milestone rejected `random`; `d1a` matched only DVT1A and created that canonical node. Editing with unmatched `my stage` preserved DVT1A; choosing EVB renamed it. Adding PVT and inserting TR into its natural connection both used the same controlled field. Open edit picker matched DVT1/DVT1A/DVT1B/DVT1C for `dvt1`. All seven temporary edits were undone, returning the test tab to zero nodes/timelines. No Save or cloud deployment occurred. Screenshots: `design-qa-assets/schedule-duplicate-timeline-rejected.png`, `schedule-main-node-name-candidates.png`, `schedule-main-name-edit-picker.png`.

Validation: targeted ESLint passed; 82 schedule and Apple-control tests passed; production build and whitespace checks passed. Tests cover duplicate-name normalization, Main protection before/after reorder and singleton Main, catalog-only naming, legacy name preservation and non-Main free names. Updated former Main-removal and arbitrary-name insertion expectations to the new rules while retaining ordinary-row cleanup checks.


### 2026-10-23 — Remove action notice bar

Removed the Generator's action notice state, success/info message producers and the commit message argument. Normal template loads, saves, node/row/line removals, connection creation and applied previews no longer render an action banner. The existing error alert and dismiss action remain; validation errors and pending-change previews are unchanged.

Live Parker_27 verification: deleted a milestone locally, observed zero `.sg-message` elements and unchanged chart top at 180px, then Undo restored the node count from 198 to 199. No Save was clicked. Screenshot: `design-qa-assets/schedule-generator-no-action-banner.png`. Targeted ESLint, Apple controls 5/5, production build and whitespace checks passed. Not deployed.


### 2026-10-23 — Confirm milestone and timeline deletion

Delete milestone (including keyboard Delete) and Remove this timeline now request confirmation before mutating the draft. The shared local confirmation surface reuses the existing Apple dialog style, with English titles, the target name, scope of affected connections, and Cancel/Delete buttons. Timeline copy explicitly covers all its milestones and connections. Cancel is initially focused, Tab/Shift+Tab are contained, Escape and backdrop click cancel, and editor shortcuts are suppressed while confirmation is open. Main protection remains unchanged.

Actual Parker_27 browser checks: milestone confirmation opened with 199 nodes still present; Cancel retained 199 nodes and the EVB inspector selection. Confirm removed one node and Undo restored it. Timeline confirmation opened before EE removal, Cancel and Escape both retained all 29 visible lanes/199 nodes; Shift+Tab cycled from Cancel to Delete. Confirm removed EE (28 lanes), and Undo restored 29 lanes/199 nodes. No Save was clicked and no database writes were performed. Screenshots: `design-qa-assets/schedule-delete-milestone-confirm.png`, `schedule-delete-timeline-confirm.png`.

Validation: targeted ESLint passed; Apple controls and editing tests passed; production build and whitespace checks passed. Not deployed.


### 2026-10-23 — Today navigation and blue dashed date marker

Added a visible Today button before Month/Week/Day in the Generator's top-right toolbar. It scrolls the chart to today's date and can be used repeatedly after manual scrolling. Today is calculated using the existing Asia/Shanghai calendar-day convention. The shared marker now uses muted blue #4c7fba, 1.2px dashed stroke (4/5), matching blue Today text, and a sticky-axis label aligned with the marker. It does not intercept chart clicks. If Today is requested outside the existing date range, only the displayed range expands; no plan dates are changed. Viewport scrolling respects reduced-motion. Blank drafts keep no axis/SVG and disable Today until a visible timeline exists.

Live Parker_27 Week verification: the 2026-10-23 marker used #4c7fba/4 5 and moved from offscreen to x=705, exactly the usable chart center. Repeated Today after scrolling left was accepted. The blank Generator retained zero chart SVGs and a disabled Today button. Screenshot: `design-qa-assets/schedule-generator-today-marker.png`. No Save or database change.

Validation: targeted ESLint passed; Apple control and time-scale tests 9/9 passed; production build and whitespace checks passed. Not deployed.


### 2026-10-23 — Arrowheads only between timelines

Chart connections now classify endpoints by their owning timeline, independent of whether a line was automatic or manually created. Paths within the same timeline omit marker-end; paths crossing timelines retain the directional arrowhead. Drag previews use the same ownership rule when a target is reached. Selection/editing, paths/crossing bridges, styles, offsets and dependency data remain unchanged. Shared chart usage and cloned SVG exports retain these marker attributes.

Live Parker_27 checks: all 161 initial same-timeline paths had no arrowheads. Dragged Main DVT1A to EE DVT1A GR and verified its cross-timeline path retained `url(#schedule-generator-arrow)`. A manual nonadjacent Main DVT1A to Main DVT2B connection also had no arrowhead. Undid both temporary connections; restored 199 visible nodes, no new cross links and zero same-timeline arrows. No Save or database change. Screenshot demonstrating both forms: `design-qa-assets/schedule-same-timeline-no-arrows.png`.

Targeted ESLint, Apple-control/editing/timeline-link tests, production build and whitespace checks passed. Not deployed.


### 2026-10-23 — Overview Today and aligned bottom controls

Added Today to the Schedule overview view-control dock using the existing shared chart request/navigation behavior. The dock now uses `.workspace-floating-actions` and renders in a body portal, matching Edit's viewport baseline instead of the nested chart. Desktop dock height is 48px; on narrow screens it reserves room beside Edit and wraps controls while retaining the same 28px bottom baseline. Updated the established alignment design rule. Existing controls, read-only behavior and Edit navigation remain unchanged.

Actual 1280×720 browser measurements: toolbar x=423.7265625/y=644/height=48, Edit y=644/height=48; both bottom=28px. Today in Week view marked 2026-10-23 in #4c7fba with dash 4/5, positioned at x=705, equal to the usable chart center. Scrolling kept dock y=644/bottom=28. After the tab transition to HW Status completed, the overview toolbar was absent. Screenshot: `design-qa-assets/schedule-overview-today-aligned-toolbar.png`. No schedule data changed or saved.

Targeted ESLint, Apple/time-scale tests 9/9, production build and whitespace checks passed. Narrow-screen wrapping was implemented but not browser-verified. Not deployed.


### 2026-10-23 — Overview has no click inspector

Removed Overview selection state, milestone-inspector markup and its unused comparison-only responsive styles. The read-only shared chart exposes point labels without the former Enter-to-inspect action and does not select POR/CWV nodes on click or Enter. Generator editing remains active. Existing hover/focus date tooltips, bottom view controls and Edit navigation are retained.

Actual Parker_27 verification: clicked a POR dot, a timeline connection and the green CWV dot. Each left zero inspector elements and no selected node/edge. Edit still links to the locked Parker_27 Generator; its EVB inspector opened normally in the Generator and closed normally. Screenshot: `design-qa-assets/schedule-overview-no-inspector.png`. No plan values changed or saved.

Targeted ESLint, Apple-control/Overview tests 10/10, production build and whitespace checks passed. Not deployed.


### 2026-10-23 — Schedule interaction refinements deployed

Published a hash-verified 140-file runtime snapshot containing the 14 modified runtime files and one new controlled milestone name picker; environment files, credentials, tests, docs and QA images were excluded. Cloud Build 203d6fd9-4e28-4833-b1d8-a65a6d2fd96b succeeded. Cloud Run revision `pdc-program-management-schedule-ui-1023-064428` is Ready and serves 100% of production traffic. Immutable image digest: `sha256:642b765b2cc6f5139d4f04613b703a9c9388cdb16b6e0f2fb0e89b20f42bc1db`.

Staging and production smoke checks passed for three pages, 14 JavaScript assets and three stylesheets. Confirmed current Today, arrow classification, controlled node names and delete-confirmation markers; obsolete action-banner text and Overview inspector marker are absent. Anonymous data requests returned 401 and invalid-origin writes returned 403. All 15 runtime environment entries, service account and both instance caps (1) remained unchanged. Removed only this release temporary QA tag; the three existing RF/UI/ME tags remain intact. Final integrated local tests: 82/82. No database migration or schedule writes were performed. Release metadata retained outside the repository at `/var/folders/sv/gnv4f34n27sg8k8kq7g_t3dh0000gn/T/pdc-schedule-refinements-release-rro33ve8`.

### 2026-10-23 - Today badge, lane baseline, Main naming

Today uses a muted blue rounded badge with white semibold text, centered on the dashed marker near the top of the date header. Generator, Overview and SVG export use matching placement. Lane label contents align with the chart's 132px row baseline; export labels use the same baseline instead of the row midpoint. Actual DOM measurements in Generator and Overview show zero pixels between label center and milestone baseline. Screenshots: `design-qa-assets/schedule-today-badge-timeline-aligned.png`, `design-qa-assets/schedule-overview-today-badge-aligned.png`.

Added DVT Exit, PVT Exit and POR to the Main catalog; standardized OK2Ship spelling. The tested migration normalized explicit aliases in four original schedules, split PCL/ID Fix and TR/POR into separate same-date nodes, preserved POR/CWV, styling, notes and dependency behavior, and left ambiguous DVT untouched. Source sheets and derived indexes were updated atomically with hidden backups and verified by read-back. Parker is version 4 and Time Plan Template version 60. No HW dates were overwritten; bidirectional sync is not yet enabled. The architecture and updated 13-cell conflict list are in `docs/hw-schedule-integration-plan.md`.

Targeted ESLint, Apple controls and relevant model/editing/storage tests passed (29/29), as did the production build and diff whitespace checks. UI code remains local; no new Cloud Run deployment.


### 2026-10-23 - Today and Main catalog release deployed

Cloud Build 3c916e9d-db48-4b17-a322-dbfe1bb1729e succeeded for the verified 140-file runtime snapshot (four runtime files changed). Cloud Run revision `pdc-program-management-schedule-today-1023-073515` is Ready and serves 100% of production traffic. Image digest: `sha256:9c9765c95a2655ac853a08278461d57616690d9c8772be374d10a8b3dddf14e7`.

Staging and production smoke checks passed for three pages, 14 JavaScript assets and three stylesheets, including the new Today axis badge, lane baseline offset, export baseline metadata and approved Main stage names. Anonymous data requests returned 401; invalid-origin writes returned 403. All 15 environment entries, service account, instance caps and three existing RF/UI/ME tags were preserved. The temporary QA tag was removed. No additional database writes or migration were performed during deployment; HW bidirectional sync remains unimplemented. Release evidence is retained at `/var/folders/sv/gnv4f34n27sg8k8kq7g_t3dh0000gn/T/pdc-today-main-release-vokcobcw`.

### 2026-10-23 - Today location icon and concise history tooltips

Replaced the Today text button with the existing icon system's MapPin in Generator and read-only Overview. Both appear immediately after the Month/Week/Day group, retain the accessible Today name and Apple-style Go to today tooltip, and preserve marker/recentering behavior. Removed the now-unused Overview text-button styling. Undo and Redo tooltips contain only their names; keyboard handling remains unchanged.

Actual browser checks confirmed an SVG icon with no visible button text and direct sibling placement after Date display in both toolbars. Clicking each still displayed the Today marker. Generator DOM tooltip values were exactly Undo and Redo. Screenshots: `design-qa-assets/schedule-generator-today-icon.png`, `design-qa-assets/schedule-overview-today-icon.png`. Targeted ESLint, Apple controls 5/5, production build and diff whitespace checks passed. No database changes or Cloud Run deployment.

### 2026-10-23 - Public Admin navigation with owner-only access and request badge

Desktop/mobile business navigation and the standalone landing page now always include Admin. The pending-request count is fetched and rendered only when /api/me reports the server-computed canAdmin capability. That capability checks the existing code-level owner account, not an admin or super_admin role supplied by the client or another role assignment. All Admin GET/POST/PATCH routes independently require the owner; the separate administrator guard used by Prototype is unchanged. The Admin page gate uses the same capability and does not offer an ordinary page-access request for this owner-only area.

New guard/API tests cover the owner, anonymous users, and non-owner user/admin/super_admin roles, including every Admin data/write handler and the /api/me capability. They also confirm the separate Prototype administrator guard still allows its existing admin role. Combined with Apple controls: 8/8 tests passed. Targeted ESLint passed with one existing Next img recommendation; production build and whitespace checks passed.

Actual unauthenticated landing navigation shows Admin and no badge. The production preview of /admin shows Sign in required and no management controls or Request access link. Anonymous live data endpoints return 401, and /api/me reports canAdmin=false. Screenshots: `design-qa-assets/admin-public-link-no-badge.png`, `design-qa-assets/admin-public-entry-restricted.png`. No approval records, role assignments or database permissions were changed. Not deployed to Cloud Run.

## Shared standard schedules — 2026-10-27 (local, visual acceptance pending)

Status schedules now share the Generator record and standard library, including regional/joint-PD SW rows, cropped fields and Camera dates. Roadmap exposes the Phone/IoT family mapping. The controls reuse AppleSelect, AppleMultiSelect, AppleDatePicker and the existing right-side standard-library drawer; no new native selects/date menus were introduced.

Validation: all 235 tests passed, including shared revision conflicts, no resurrection of cleared dates, restore/rename of standard identities, regional combinations, template-to-new-project saves, read/write permission boundaries and Apple controls. Production build and TypeScript passed. Targeted changed-module ESLint and whitespace checks passed; Roadmap retains four pre-existing lint warnings unrelated to the new mapping button.

Visual QA is not signed off: the existing in-app browser tab was an inaccessible browser error page and its inspection was blocked by browser policy. No alternate browser route or simulated screenshot was used. User was asked to open http://localhost:3000/toolbox/schedule-generate for follow-up visual checks. Verify the regional multi-select, two-PD limit, cropped field picker, cancel/save behavior, readonly domain tables and responsive drawer before release.

The live-data audit was read-only. No Cloud Run deployment, migration write or test-data save occurred. Historical mapping/PD questions remain documented in docs/schedule-storage.md.

## Status save-week calendar — 2026-10-27 (local)

The save dialog now opts into an inline AppleDatePicker calendar. This avoids viewport-based fixed coordinates being offset by the transformed/backdrop-filter modal ancestor. HW, SW and Camera share this dialog. Its height is bounded by the viewport and excess content scrolls inside the dialog; existing date-picker popovers elsewhere are unchanged.

Targeted ESLint, seven calendar/Apple-control tests, production build and whitespace checks passed. Regression checks cover last-row date selection, Monday/week conversion, Escape closing only the calendar, focus restoration and maximum-date disabling. Browser component QA verified the actual shared calendar in an isolated reproduction of the transformed save dialog at 1280x720 and 390x560: October 25 selects W43 (October 19–25), and October 31 remains clickable on the short viewport and selects W44. Screenshot: `design-qa-assets/status-save-week-inline-component.png`. The temporary QA route was removed and had no save handler or data access.

Full Product Status integration visual QA remains blocked locally by a missing optional REFERENCE_SPREADSHEET_ID causing /api/schedule-dashboard to fail. No unrelated backend/configuration changes, real saves or Cloud Run deployment were made. The screenshot is component QA, not a production screenshot.

## Status issue headers and Component grouping — 2026-10-27

Read-only live inspection confirmed Camera Issues uses alternating body/Format columns and has no Blocks Config column, while the legacy write guard incorrectly required all body columns before all format columns. Issue writes now validate the Project key and unique headers, preserve existing positions, append missing required fields after the rightmost existing data, and resolve the target by its actual header. Empty headers over populated rows and duplicate headers still block writes. Existing HW/SW layouts remain unchanged; custom titles/order remain in Blocks Config rather than renaming shared columns.

Audio's saved groupBy was `["Box Type","Category","Category value"]` although Box Type is no longer a header. Component config reads and saves now filter grouping fields against the current headers, including category grouping; valid empty values still render Unspecified. Real-data local browser verification shows Box Type · Full box with no leading placeholder and retains Box Type · Unspecified for an empty value. Screenshot: `design-qa-assets/component-audio-stale-field-fixed.png`. No Sheets data was modified during verification.

All 241 local tests, targeted ESLint, production build and whitespace checks passed. Ten tests also passed against the isolated release source, including interleaved Camera writes to L2/D2/E2, preserved RAW rich-text values, duplicate/empty-header guards, obsolete Audio grouping cleanup, real blank-value preservation and inline calendar behavior. Release source is the verified current online snapshot plus seven scoped files, excluding the unshipped shared-domain scheduling work.

Cloud Build `052f5e33-d8e8-43a4-b74f-f2832531566e` succeeded. Revision `pdc-program-management-status-fix-20261027101412` is Ready and serves 100% of production traffic, using immutable image digest `sha256:d32b0017132ed63bd26ec1ce343e48121db68c728bbdc9a3b9a7102d9fb800cf`. Staging and production checks passed for four pages, 20 script assets, four stylesheets, inline calendar markers and anonymous/cross-origin access boundaries. Runtime environment, service account, instance caps, resources and mounts were preserved. Evidence: `/tmp/pdc-status-component-release-Ifaxyw`. No shared project was saved and no Sheets migration was run during deployment; persistence verification used mocked Sheets with the exact observed Camera header layout. Component visual verification used real data locally.

## Function / TPM Workspace — 2026-11-12 (local only)

- Sources: attached 3525.mov (1232 × 454; expanded frame at 2.4s: /tmp/pdc-workspace.erEkJZBr/reference.jpg), attached 478 × 154 headline image. Reviewed the sequence of compact, opening, expanded and switching cards.
- Browser comparison: /tmp/pdc-workspace.erEkJZBr/comparison-final.jpg pairs the same 1232px-wide reference with the local 1232 × 825 CSS viewport; both images normalized to 616px wide. The recording is a crop of the card interaction, not a full-page layout. /tmp/pdc-workspace.erEkJZBr/desktop-final.jpg shows the complete sample-data view.
- Iteration: the first 360 × 166 expanded panel looked too shallow; changed it to 360 × 216 with a 132 × 198 portrait. Image and name stay within the expanding pill; other entries keep their positions.
- Hero: original variable-weight heading effect, two lines, warm highlight behind Work and small sparkle; exact requested copy. The lighter PDC background and local destination actions replace the reference's black demo canvas and unrelated product text.
- Assets: built-in generated originals in public/tpm-workspace (project: centered graphite prototype phone on cobalt and brushed silver; daily: amber lamp and notebook on a warm desk). Both 600 × 900 WebP. Each group uses one provisional cover.
- Verified in Codex browser with isolated sample entries: image loaded in both states, disclosure, Open link target, pin appearing in shortcuts, Escape collapsing the card. Browser reported no errors. No live account or workbook mutations. Existing owner guard and legacy Toolbox route retained.
- Remaining scope: permanent per-entry artwork and final copy are not specified. Touch hardware not separately tested.
- final result: passed
