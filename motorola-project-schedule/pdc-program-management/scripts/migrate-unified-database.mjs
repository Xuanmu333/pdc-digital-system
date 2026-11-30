import './lib/pdc-maintenance-env.mjs';
// Build a normalized candidate from verified backups. Default is offline dry-run.
// No source file is ever written or deleted by this script.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const root = new URL('../src/', import.meta.url);
registerHooks({ resolve(s, c, next) {
  if (s === 'server-only') return next('data:text/javascript,export{}', c);
  if (s.startsWith('@/')) return next(new URL(`${s.slice(2)}.ts`, root).href, c);
  if (s.startsWith('.') && !/\.(js|ts|mjs)$/.test(s) && c.parentURL?.startsWith(root.href)) return next(`${s}.ts`, c);
  return next(s, c);
} });
const { emptyDatabase, encodeSchedule, decodeSchedule, encodeReport, decodeReport, validateDatabase, databaseTables } = await import('../src/lib/unified-database-model.ts');
const { readScheduleRows } = await import('../src/lib/schedule-template-store.ts');
const { readPlan } = await import('../src/lib/schedule-generator-model.ts');
const { importLegacySchedules } = await import('../src/lib/project-schedule.ts');
const { readOnepageProjectMeta } = await import('../src/lib/sheets.ts');
const { productCategory } = await import('../src/lib/schedule-product-category.ts');
const { SCHEDULE_TABLES } = await import('../src/lib/schedule-dashboard.ts');
const { fieldOverviewPhase } = await import('../src/lib/project-overview-phase.ts');
const argument = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const stableId = (kind, value) => createHash('sha256').update(JSON.stringify([kind, value])).digest('hex');
const rows = (book, title) => {
  const sheet = book.sheets.find(item => item.properties.title === title);
  if (!sheet) throw new Error(`MissingSourceTable:${title}`);
  return (sheet.data?.[0]?.rowData ?? []).map(row => (row.values ?? []).map(cell => cell.effectiveValue?.stringValue ?? cell.effectiveValue?.numberValue ?? cell.effectiveValue?.boolValue ?? ''));
};
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

try {
  const backupDir = argument('backup-dir');
  if (!backupDir || !path.isAbsolute(backupDir)) throw new Error('VerifiedBackupDirectoryRequired');
  const manifest = JSON.parse(await fs.readFile(path.join(backupDir, 'manifest.json'), 'utf8'));
  if (manifest.backups?.length !== 2 || manifest.backups.some(entry => !entry.verified || entry.sourceHash !== entry.backupHash)) throw new Error('BackupsNotVerified');
  const generatorId = '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM', statusId = '1S6TstiTcW6zMFT55KShgl162YcpU-XSXEeuF9iNSGUw';
  if (![generatorId, statusId].every(id => manifest.backups.some(entry => entry.sourceId === id))) throw new Error('WrongBackupSources');
  const generator = JSON.parse(await fs.readFile(path.join(backupDir, `${generatorId}.json`), 'utf8'));
  const status = JSON.parse(await fs.readFile(path.join(backupDir, `${statusId}.json`), 'utf8'));
  const metadata = await readOnepageProjectMeta();
  const catalog = {}, data = emptyDatabase();
  let libraryVersion;
  for (const row of rows(generator, 'Standard Milestones').slice(1).filter(row => row[0])) {
    const identities = JSON.parse(row[3]);
    if (identities.version !== row[2] || (libraryVersion !== undefined && libraryVersion !== row[2])) throw new Error('InvalidLibraryRevision');
    libraryVersion = row[2]; catalog[row[0]] = identities.entries;
    identities.entries.forEach((field, index) => data.standard_fields.push({ field_id: field.id, category: row[0], sort_order: index, name: field.name, retired: field.retired === true, overview_stage: row[0] === 'Main' ? fieldOverviewPhase(field) ?? '' : '', aliases_json: JSON.stringify(field.aliases) }));
  }
  data.database_meta.push({ schema_version: 1, revision: 1, library_revision: libraryVersion });
  const records = {};
  for (const title of Object.keys(SCHEDULE_TABLES)) {
    const values = rows(status, title), header = values[0]; records[title] = {};
    for (const row of values.slice(1).filter(row => row[0])) {
      const name = String(row[0]).trim();
      if (records[title][name]) throw new Error(`DuplicateSourceProject:${title}`);
      records[title][name] = Object.fromEntries(header.slice(1).map((field, index) => {
        const value = row[index + 1];
        const dateField = title.endsWith(' Schedule') && !['Status', 'Phase', 'Owner', 'Regions Config'].includes(field) && !field.startsWith('Region ');
        const text = typeof value === 'number' && dateField ? new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000)).toISOString().slice(0, 10) : String(value ?? '');
        return [field, title.endsWith(' Issues') ? text : text.trim()];
      }));
    }
  }
  const published = readScheduleRows(rows(generator, 'Schedule overview'));
  const publishedNames = new Set(published.map(record => record.id.slice('schedule-overview:'.length)));
  for (const sheet of ['HW Schedule', 'SW Schedule', 'Camera Schedule']) for (const [name, record] of Object.entries(records[sheet])) {
    if (!publishedNames.has(name) && Object.entries(record).some(([field, value]) => !['', 'Status', 'Phase', 'Owner'].includes(field) && value)) throw new Error(`UnpublishedLegacyScheduleRequiresMigration:${sheet}:${name}`);
  }
  const history = rows(status, 'Status Versions').slice(1).filter(row => row[0]);
  const projectNames = new Set([...Object.values(records).flatMap(table => Object.keys(table)), ...published.map(record => record.id.slice('schedule-overview:'.length)), ...history.map(row => row[1])]);
  for (const name of projectNames) {
    const hw = records['HW Schedule'][name] || {};
    data.projects.push({ project_id: stableId('project', name), project_name: name, health_status: hw.Status || '', lifecycle_status: hw.Phase === 'Complete' ? 'complete' : 'active', hw_owner: hw.Owner || '', sw_owner: records['SW Schedule'][name]?.Owner || '', camera_owner: records['Camera Schedule'][name]?.Owner || '' });
  }
  const append = encoded => { for (const [table, values] of Object.entries(encoded)) data[table].push(...values); };
  const checkSchedule = (record, plan) => {
    const encoded = encodeSchedule(record, plan), decoded = decodeSchedule({ ...emptyDatabase(), ...encoded }, encoded.schedules[0]);
    if (!equal(encodeSchedule(record, decoded), encoded)) throw new Error(`ScheduleRoundTrip:${record.schedule_id}`);
    // Independently reconcile dates and identities, not only the codec's output.
    const dates = input => input.timelines.flatMap(lane => lane.milestones.map(point => [String(lane.id), String(point.id), point.date || '', point.cwvDate || '']));
    if (!equal(dates(plan), dates(decoded))) throw new Error(`ScheduleDateMismatch:${record.schedule_id}`);
    append(encoded);
  };
  const oldIndex = rows(generator, 'Schedule records');
  for (const record of readScheduleRows(rows(generator, 'ganttData'))) {
    const raw = JSON.parse(record.json), plan = raw.module === 'planning' ? raw.planningData : raw;
    const index = oldIndex.slice(1).find(row => row[1] === 'ganttData' && row[2] === record.id);
    plan.settings ??= {}; plan.settings.dateBasis ??= index?.[6] || 'POR';
    checkSchedule({ schedule_id: record.id, project_id: '', record_type: 'template', schedule_name: record.name, revision: record.version, updated_at: record.updatedAt }, readPlan(plan));
  }
  for (const record of published) {
    if (!record.id.startsWith('schedule-overview:')) throw new Error('InvalidPublishedIdentity');
    const name = record.id.slice('schedule-overview:'.length), family = metadata[name]?.productFamily || '';
    const prepared = importLegacySchedules(name, readPlan(JSON.parse(record.json)), { hw: records['HW Schedule'][name] || {}, sw: records['SW Schedule'][name] || {}, camera: records['Camera Schedule'][name] || {} }, catalog, productCategory(family));
    if (prepared.conflicts.length) throw new Error(`LegacyConflict:${name}`);
    checkSchedule({ schedule_id: record.id, project_id: stableId('project', name), record_type: 'project', schedule_name: name, revision: record.version, updated_at: record.updatedAt }, prepared.plan);
  }
  const revisions = new Map();
  const addReport = (name, sheet, week, record, savedAt, origin, sourceRow) => {
    const key = JSON.stringify([name, sheet, week, origin]), revision = (revisions.get(key) || 0) + 1; revisions.set(key, revision);
    const version = { report_version_id: stableId('report', [sheet, name, week, origin, sourceRow]), project_id: stableId('project', name), domain: sheet.split(' ')[0], section: sheet.endsWith('Heatmap') ? 'heatmap' : 'summary', week_start: week, revision, saved_at: String(savedAt || ''), origin };
    const encoded = encodeReport(version, record), decoded = decodeReport({ ...emptyDatabase(), ...encoded }, version);
    if (!equal(encodeReport(version, decoded), encoded)) throw new Error(`ReportRoundTrip:${sourceRow}`);
    for (const [field, value] of Object.entries(record)) {
      if (!value || field === 'Project' || field.endsWith(' Config')) continue;
      if (decoded[field] !== value) throw new Error(`ReportValueMismatch:${sheet}:${field}:${sourceRow}`);
    }
    for (const field of ['Options Config', 'Comments Config', 'Blocks Config']) {
      if (!record[field]) continue;
      const original = JSON.parse(record[field]), restored = JSON.parse(decoded[field]);
      if (field === 'Comments Config' && !equal(original, restored)) throw new Error(`ReportCommentMismatch:${sourceRow}`);
      if (field !== 'Comments Config') for (const key of Object.keys(original)) {
        // Default item order and titles may be expanded, but no configured item
        // or explicit field may disappear during normalization.
        if (key === 'order') {
          if (!equal(original.order, restored.order.filter(id => original.order.includes(id)))) throw new Error(`ReportOrderMismatch:${sourceRow}`);
        } else if (key === 'titles') {
          if (Object.entries(original.titles).some(([id, title]) => restored.titles[id] !== title)) throw new Error(`ReportTitleMismatch:${sourceRow}`);
        } else if (!equal(original[key], restored[key])) throw new Error(`ReportConfigMismatch:${key}:${sourceRow}`);
      }
    }
    append(encoded);
  };
  history.forEach((row, index) => {
    if (row[0] !== JSON.stringify([row[1], row[2], row[3]])) throw new Error(`HistoryIdentityMismatch:${index}`);
    addReport(row[1], row[2], row[3], JSON.parse(row[4]), row[5], 'weekly', index + 2);
  });
  for (const [sheet, projects] of Object.entries(records).filter(([sheet]) => !sheet.endsWith(' Schedule'))) for (const [name, record] of Object.entries(projects)) addReport(name, sheet, '', record, '', 'legacy_undated', 0);
  validateDatabase(data);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'pdc-unified-candidate-')); await fs.chmod(directory, 0o700);
  await fs.writeFile(path.join(directory, 'candidate.json'), JSON.stringify(data), { mode: 0o600 });
  const report = { readOnly: true, backupDirectory: backupDir, candidateDirectory: directory, counts: Object.fromEntries(databaseTables.map(table => [table, data[table].length])), originalWeeklyVersions: history.length, originalPublishedSchedules: published.length, productionChanged: false };
  await fs.writeFile(path.join(directory, 'validation.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  // Application validation messages are safe; SDK error messages may include data.
  console.error(JSON.stringify({ error: error.code || error.name, validation: error.response ? undefined : error.message, sourceFilesModified: false }));
  process.exitCode = 1;
}
