This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

### Local Google Sheets maintenance

Local Sheets scripts require a dedicated login for the PDC maintenance service account.
From this directory, sign in with your authorized company account (do not download a service-account key):

```sh
(umask 077 && mkdir -p "$HOME/.config/pdc-program-management/sheets-auth" && \
  CLOUDSDK_CONFIG="$HOME/.config/pdc-program-management/sheets-auth" ../.tools/bin/gcloud auth application-default login \
    --project=pdc-digital-system --impersonate-service-account=pdc-sheets-maint@pdc-digital-system.iam.gserviceaccount.com)
node scripts/check-keyless-test.mjs
```

This login is stored outside the repository and separate from your default credentials.
The probe writes only to an empty A1 on the shared PDC Keyless Test sheet and removes its marker.
Share only required workbooks with the maintenance account. `npm run dev` uses the same keyless login. Cloud Run continues to use its attached service account.
Maintenance scripts that also check Cloud Run use the separate `pdc-keyless` gcloud configuration.

From this checkout, run `bash scripts/deploy.sh --verify` to validate the existing Cloud Run service
using the company user in `pdc-keyless`. Without the flag the script stages the current source
as a revision with no traffic. Neither command replaces the service environment or its identity.

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Automation Tools

Toolbox → Schedule Generator → Automation Tools (`/toolbox/automation`) is a native PDC page with the shared navigation, page access catalog, Apple controls, and scoped GSAP animation lifecycle. It does not call the former localhost:8766 preview server. The original full-width showcase and page scroll transitions are intentional for this presentation page.

Grant `toolbox-automation` view/edit permission through the existing access workflow. All `/api/automation/*` reads require page access. Tool and cover writes require page edit access; category and delivery-plan writes require the existing administration owner account. The owner-only Edit control enters the same editing mode as Component, with Categories, Delivery plan, Cancel and Save. Every write is authorized again server-side.

The module uses the existing server-side Google credentials and D team spreadsheet `1SPN5QLEAo6YKhGSpGfPf-RKV_c6CFlvraQ3MFnTZ1sY`: Automation Tools, Automation Categories, and Automation Plan. In owner edit mode, Apply updates a local draft; Cancel discards category, plan, card and cover changes. Cover images remain local previews until the global Save. The owner-only `/api/automation/workspace` endpoint checks both revisions and commits categories, tools and plan changes in one atomic Sheets batch, then reads back the result. Failed saves preserve the draft. The sample collection appears only while both the plan and collection are empty. Completed tools may be saved as Live without a subtask. Tool profiles include problem/scenario, solution (the existing Description column), benefits/time savings, contributors, version, language and SOP URL. Existing 11-column tool sheets remain readable; saving tool changes appends the five new profile columns in L:P and preserves existing fields.

Local cover uploads are stored in `.automation-uploads/` (Git-ignored), with authenticated image reads. `AUTOMATION_UPLOAD_DIR` can point to a persistent mounted directory. On Cloud Run, new uploads are refused until this persistent path is configured; an ordinary container filesystem is not durable. The UI accepts file uploads only; existing external image URLs remain readable. After a verified tool/workspace save, replaced or removed local covers are physically deleted unless another card still references the file. Failed/stale saves never delete the previous cover. Cleanup failures return a visible warning and queue filenames in `.pending-deletions.json` for the next save; this queue is checked against current card references before deletion. New local cover references must exist before saving. External images are never deleted. Production Cloud Run mounts the private Cloud Storage bucket `pdc-digital-system-automation-covers` at `/mnt/automation-covers`, with `AUTOMATION_UPLOAD_DIR` set to that path and mount UID/GID 1001. Public access is prevented; soft delete and object versioning are disabled so replaced covers are not retained as historical copies. Preserve this mount and environment setting on later deployments. The Automation Tools release `pdc-program-management-automation-plan-1101` was deployed on 2026-11-01 and receives 100% of service traffic. Cloud storage write/read/delete and unauthenticated API rejection were verified; a signed-in production editing session still needs user login.

Validation: targeted ESLint; `node --experimental-strip-types --test tests/apple-controls.test.mjs tests/admin-owner-access.test.mjs tests/automation-*.test.mjs`; `npm run build -- --webpack` when the local Turbopack CSS worker cannot bind its port.

Automation plan progress is calculated from elapsed calendar dates in Asia/Shanghai, clamped to 0–100% (0% on the start date; 100% on the end date; same-day tasks become 100% on that day). The editor is read-only for progress, and the page updates when the local date changes. Saves store the calculated percentage; reads recalculate it from dates, so the sheet percentage is a save-time snapshot rather than a manually controlled value.
