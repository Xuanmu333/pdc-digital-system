import { randomInt, randomUUID } from 'node:crypto';
import { google, type sheets_v4 } from 'googleapis';
import { ProjectNameError, projectNameKey, validateProjectName } from './project-master';
import { projectReferenceTargets } from './project-rename-targets';
import { projectCellAddress, quoteProjectSheet, renameProjectCells, renameComponentProjectSettings, type ProjectCellChange } from './project-rename-model';
import { readRoadmapDatabase } from './roadmap-database-store';
import { readUnifiedDatabase, renameStatusProject } from './unified-database-store';

const journal = 'project_rename_log';
const headers = ['operation_id', 'old_name', 'new_name', 'spreadsheet_id', 'cell_range', 'before_json', 'after_json', 'status'];
let pending: Promise<unknown> = Promise.resolve();
export let projectRenameInProgress = false;
let renameExecuting = false;
let journalInspected = false;
let journalInspection: Promise<void> | null = null;
type JournalPatch = ProjectCellChange & { row: number };

async function journalRows(sheets: sheets_v4.Sheets, spreadsheetId: string) {
  const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title)' });
  if (!metadata.data.sheets?.some(sheet => sheet.properties?.title === journal)) return null;
  const result = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${journal}'!A:H` });
  const rows = result.data.values ?? [];
  if (JSON.stringify(rows[0]) !== JSON.stringify(headers)) throw new Error('Project rename log headers changed.');
  return rows;
}

export async function assertProjectWritesAvailable() {
  if (!process.env.PDC_DATABASE_ID || !process.env.ROADMAP_SPREADSHEET_ID) return;
  if (!journalInspected) {
    journalInspection ??= (async () => {
      const sheets = google.sheets({ version: 'v4', timeout: 15_000, auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }) });
      const rows = await journalRows(sheets, process.env.ROADMAP_SPREADSHEET_ID!);
      projectRenameInProgress = renameExecuting || !!rows?.slice(1).some(row => row[7] === 'pending');
      journalInspected = true;
    })().finally(() => { journalInspection = null; });
    await journalInspection;
  }
  if (projectRenameInProgress) throw new Error('项目改名同步尚未完成，请在 Roadmap 重试原来的改名后继续编辑。');
}

/** Preflight all active project references before writing any names. Backups are excluded. */
export async function planProjectRename(sheets: sheets_v4.Sheets, roadmapId: string, oldName: string, newName: string) {
  const snapshot = await readRoadmapDatabase(sheets, roadmapId, 'Roadmap');
  if (!snapshot.data) throw new Error('Project rename requires the normalized Roadmap database.');
  const master = snapshot.data.projects.find(row => row.project_name === oldName);
  if (!master) throw new ProjectNameError('Project changed. Refresh Roadmap before editing.');
  if (snapshot.data.projects.some(row => row !== master && projectNameKey(row.project_name) === projectNameKey(newName))) throw new ProjectNameError('A project with that name already exists.');
  if (snapshot.data.projects.filter(row => projectNameKey(row.project_name) === projectNameKey(oldName)).length !== 1) throw new ProjectNameError('Ambiguous project names. Resolve duplicates before renaming.');
  const status = await readUnifiedDatabase(true);
  if (status.projects.some(row => row.project_name !== oldName && projectNameKey(String(row.project_name)) === projectNameKey(newName))) throw new ProjectNameError('That name already exists in Product Status.');
  const targets = projectReferenceTargets();
  const changes: ProjectCellChange[] = [];
  for (const spreadsheetId of new Set(targets.map(target => target.spreadsheetId))) {
    const previousChangeCount = changes.length;
    const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
    const names = new Set(metadata.data.sheets?.map(sheet => sheet.properties?.title));
    const tables = targets.filter(target => target.spreadsheetId === spreadsheetId).filter(target => {
      if (names.has(target.title)) return true;
      if (!target.optional) throw new Error(`Missing project reference table: ${target.title}`);
      return false;
    });
    if (!tables.length) continue;
    const response = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges: tables.map(target => quoteProjectSheet(target.title)), valueRenderOption: 'FORMULA' });
    tables.forEach((target, i) => {
      const rows = response.data.valueRanges?.[i].values ?? [];
      if (target.title === 'Component Settings' || target.title === 'component_settings') {
        for (const field of ['Overview Default Projects', 'Overview KPI Rules', 'Card Order']) {
          const index = (rows[0] ?? []).indexOf(target.title === 'component_settings' ? field.toLowerCase().replaceAll(' ', '_') : field);
          if (index >= 0) rows.slice(1).forEach((row, r) => {
            const before = String(row[index] ?? '');
            if (!before) return;
            const after = renameComponentProjectSettings(field, before, oldName, newName);
            if (after !== before) changes.push({ spreadsheetId, range: `${quoteProjectSheet(target.title)}!${projectCellAddress(index, r + 1)}`, before, after });
          });
        }
      } else {
        if (rows.length > 1 && !target.columns.some(column => (rows[0] ?? []).some(value => String(value).trim().toLowerCase() === column.toLowerCase()))) throw new Error(`Project column not found: ${target.title}`);
        changes.push(...renameProjectCells(spreadsheetId, target.title, rows, target.columns, oldName, newName, target.compact));
      }
    });
    if (process.env.COMPONENT_STORAGE_MODE === 'normalized-v1' && spreadsheetId === process.env.COMPONENT_SPREADSHEET_ID && changes.length > previousChangeCount) {
      const result = await sheets.spreadsheets.values.get({ spreadsheetId, range: "'component_meta'!A1:B2", valueRenderOption: 'UNFORMATTED_VALUE' });
      const rows = result.data.values ?? [];
      if (rows[0]?.[0] !== 'schema_version' || rows[0]?.[1] !== 'revision' || rows[1]?.[0] !== 'normalized-v1' || !rows[1]?.[1]) throw new Error('Invalid Components database revision');
      changes.push({ spreadsheetId, range: "'component_meta'!B2", before: String(rows[1][1]), after: randomUUID() });
    }
  }
  // The master name is published last, after references and Product Status succeed.
  changes.push({ spreadsheetId: roadmapId, range: `'Onepage'!B${snapshot.data.projects.indexOf(master) + 2}`, before: oldName, after: newName });
  return changes;
}

/** Compare before writing and verify after writing. A journal supports retries after a restart. */
export async function applyProjectNamePatches(sheets: sheets_v4.Sheets, patches: ProjectCellChange[]) {
  for (const spreadsheetId of new Set(patches.map(patch => patch.spreadsheetId))) {
    const batch = patches.filter(patch => patch.spreadsheetId === spreadsheetId);
    const current = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges: batch.map(patch => patch.range), valueRenderOption: 'FORMULA' });
    const updates = batch.filter((patch, i) => {
      const value = current.data.valueRanges?.[i].values?.[0]?.[0] ?? '';
      if (value === patch.after) return false;
      if (value !== patch.before) throw new Error('A project reference changed during rename. No conflicting cells were overwritten. Please contact the administrator.');
      return true;
    });
    if (updates.length) await sheets.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'RAW', data: updates.map(patch => ({ range: patch.range, values: [[patch.after]] })) } });
    const verified = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges: batch.map(patch => patch.range), valueRenderOption: 'FORMULA' });
    if (batch.some((patch, i) => verified.data.valueRanges?.[i].values?.[0]?.[0] !== patch.after)) throw new Error('Project rename verification failed. Retry the same rename to resume.');
  }
}

export async function renameProjectAcrossPdc(oldInput: string, newInput: string) {
  const originalName = validateProjectName(oldInput), newName = validateProjectName(newInput);
  if (process.env.ROADMAP_READ_ONLY === '1' || process.env.PDC_SCHEDULE_READ_ONLY === '1' || process.env.RESOURCE_READ_ONLY === '1' || process.env.COMPONENT_READ_ONLY === '1') throw new Error('Project data is under maintenance.');
  const roadmapId = process.env.ROADMAP_SPREADSHEET_ID;
  if (!roadmapId || !process.env.PDC_DATABASE_ID) throw new Error('Project databases are not configured.');
  const task = pending.catch(() => {}).then(async () => {
    let oldName = originalName;
    projectRenameInProgress = true; renameExecuting = true;
    let needsResume = false;
    try {
      const sheets = google.sheets({ version: 'v4', timeout: 30_000, auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
      let rows = await journalRows(sheets, roadmapId);
      let active = rows?.slice(1).map((row, index) => ({ row, index: index + 2 })).filter(item => item.row[7] === 'pending') ?? [];
      needsResume = active.length > 0;
      // A lost response can leave the master already renamed. Saving that same
      // displayed name resumes the original operation instead of creating a new one.
      if (active.length && oldName === newName && active[0].row[2] === newName) oldName = String(active[0].row[1]);
      if (active.some(item => item.row[1] !== oldName || item.row[2] !== newName)) throw new ProjectNameError(`A previous rename is unfinished: ${active[0].row[1]} → ${active[0].row[2]}. Save that name again to resume.`);
      if (!active.length) {
        if (oldName === newName) return;
        if (rows?.some(row => row[1] === oldName && row[2] === newName && row[7] === 'complete')) {
          const current = await readRoadmapDatabase(sheets, roadmapId, 'Roadmap');
          if (!current.data?.projects.some(row => row.project_name === oldName) && current.data?.projects.some(row => row.project_name === newName)) return;
        }
        const changes = await planProjectRename(sheets, roadmapId, oldName, newName);
        if (!rows) {
          const sheetId = randomInt(1, 2_000_000_000);
          await sheets.spreadsheets.batchUpdate({ spreadsheetId: roadmapId, requestBody: { requests: [
            { addSheet: { properties: { sheetId, title: journal, gridProperties: { rowCount: 1000, columnCount: headers.length, frozenRowCount: 1 } } } },
            { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: [{ values: headers.map(value => ({ userEnteredValue: { stringValue: value } })) }], fields: 'userEnteredValue' } },
          ] } });
          rows = [headers];
        }
        const id = randomUUID();
        const values = changes.map(patch => [id, oldName, newName, patch.spreadsheetId, patch.range, JSON.stringify(patch.before), JSON.stringify(patch.after), 'pending']);
        needsResume = true;
        await sheets.spreadsheets.values.append({ spreadsheetId: roadmapId, range: `'${journal}'!A:H`, valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS', requestBody: { values } });
        active = values.map((row, index) => ({ row, index: rows!.length + index + 1 }));
      }
      const patches: JournalPatch[] = active.map(({ row, index }) => ({ row: index, spreadsheetId: String(row[3]), range: String(row[4]), before: JSON.parse(String(row[5])), after: JSON.parse(String(row[6])) }));
      // Journals can outlive a workbook. Never replay writes to a retired target.
      const allowedBooks = new Set([roadmapId, ...projectReferenceTargets().map(target => target.spreadsheetId)]);
      if (patches.some(patch => !allowedBooks.has(patch.spreadsheetId))) {
        throw new ProjectNameError('A pending rename references a retired workbook. Review the rename log before retrying.');
      }
      const master = patches.filter(patch => patch.spreadsheetId === roadmapId && patch.range.startsWith("'Onepage'!"));
      await applyProjectNamePatches(sheets, patches.filter(patch => !master.includes(patch)));
      const roadmap = await readRoadmapDatabase(sheets, roadmapId, 'Roadmap');
      await renameStatusProject(oldName, newName, true, roadmap.data ?? undefined);
      await applyProjectNamePatches(sheets, master);
      const { invalidateProjectNameCaches } = await import('./project-name-cache');
      await invalidateProjectNameCaches();
      await sheets.spreadsheets.values.batchUpdate({ spreadsheetId: roadmapId, requestBody: { valueInputOption: 'RAW', data: patches.map(patch => ({ range: `'${journal}'!H${patch.row}`, values: [['complete']] })) } });
      needsResume = false;
    } finally { renameExecuting = false; projectRenameInProgress = needsResume; journalInspected = false; }
  });
  pending = task;
  return task;
}
