import "server-only";
import type { sheets_v4 } from "googleapis";
import { createReadCache } from "./read-cache";

type Sheets = sheets_v4.Resource$Spreadsheets;
export { createProjectTableRead } from "./project-table-read";
async function activeDirectory(api: Sheets) {
  const response = await api.values.batchGet({ spreadsheetId: process.env.ROADMAP_SPREADSHEET_ID, ranges: ["Onepage!A:B", "Roadmap!B:B"] });
  const [names, entries] = response.data.valueRanges ?? [];
  const active = new Set(entries?.values?.slice(1).map(row => row[0]));
  const ids = new Map<string, string | null>();
  for (const [id, name] of names?.values?.slice(1) ?? []) {
    if (active.has(id)) ids.set(name, ids.has(name) ? null : String(id));
  }
  return ids;
}
let directory: ReturnType<typeof createReadCache<Awaited<ReturnType<typeof activeDirectory>>>>;
export async function qualityProjectId(api: Sheets, project: string, fresh = false) {
  directory ??= createReadCache(30_000, () => activeDirectory(api));
  if (fresh) directory.invalidate();
  return (await directory.get()).get(project);
}


