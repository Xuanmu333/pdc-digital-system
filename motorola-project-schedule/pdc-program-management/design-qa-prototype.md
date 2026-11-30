# Design QA — Prototype overview

- Source visual: Component Standards page in the local app; the earlier Prototypes Overview screenshot supplies information architecture, not styling.
- Implementation: `src/components/PrototypeWorkspace.tsx`.
- Viewports reviewed: 1280 × 720 and the in-app browser's default narrow viewport.

## Checks

- Schedule-style rounded page shell remains fixed; its content scrolls internally: passed.
- Project Mode, Scope, BU, New/Refresh, Product Family, and FY filters render and respond; narrow-screen filters collapse: passed.
- FY comes only from the project's trailing `_YY` or `_YYYY`; Roadmap is used solely for project inclusion and Product Family: passed (for example, Artura_27 appears in FY27).
- Annual averages and YoY update after changing FY and Reset: passed by browser interaction.
- Family charts use ranked horizontal bars with readable project names and values: passed.
- Prototype's Request Access row offers View only; administrator grant control also offers View only: passed by browser interaction.
- TypeScript, targeted ESLint, production build, and `git diff --check`: passed.

final result: passed
