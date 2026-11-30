# Design QA — Resource matrix

- source visual truth: user-provided staffing matrix screenshot (weekly columns, function/project rows, colored Gap)
- implementation: `src/components/ResourceWorkspace.tsx`
- implementation screenshot: unavailable; the local browser is locked and the app requires a signed-in session
- target viewport: desktop browser, matching the Schedule page shell

## Required fidelity surfaces

- Resource uses the same viewport-height outer spacing and rounded fixed shell as Schedule.
- Only the shell's body scrolls vertically; the allocation matrix scrolls horizontally within it.
- PDI&II, PDIII, and PDIV remain top navigation tabs; Data entry is not a tab.
- Edit is a floating bottom-right action. The editor is one matrix with functions stacked vertically, project rows beneath each function, time columns, total demand, and colored Gap rows.
- The dashboard and editor read persisted Resource records from Google Sheets; the browser does not generate sample figures.

## Validation

- TypeScript, targeted ESLint, `git diff --check`, and production build: passed.
- Local route responds HTTP 200; protected data API correctly responds HTTP 401 without a session.
- Browser screenshot and interaction comparison: blocked by locked Mac and missing authenticated browser session.

final result: blocked
