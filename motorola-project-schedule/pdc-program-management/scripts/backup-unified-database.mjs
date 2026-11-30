import './lib/pdc-maintenance-env.mjs';
// Full worksheet copies into user-owned backup files. Never modifies sources.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { google } from 'googleapis';

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const auth = new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/drive', 'https://www.googleapis.com/auth/spreadsheets'] });
const sheets = google.sheets({ version: 'v4', auth });
const argument = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const sources = [
  { id: '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM', target: argument('generator-target') },
  { id: '1S6TstiTcW6zMFT55KShgl162YcpU-XSXEeuF9iNSGUw', target: argument('status-target') },
];
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const snapshot = async id => (await sheets.spreadsheets.get({ spreadsheetId: id, includeGridData: true })).data;
const settings = book => Object.fromEntries(['locale', 'timeZone', 'autoRecalc', 'iterativeCalculationSettings', 'spreadsheetTheme'].filter(key => book.properties[key] !== undefined).map(key => [key, book.properties[key]]));
const remap = (value, ids) => Array.isArray(value) ? value.map(item => remap(item, ids)) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'sheetId' && ids.has(item) ? ids.get(item) : remap(item, ids)])) : value;
const content = (book, ids = new Map()) => ({ settings: settings(book), sheets: remap(book.sheets, ids), namedRanges: remap(book.namedRanges || [], ids) });
const empty = book => book.sheets.length === 1 && !book.namedRanges?.length && !book.developerMetadata?.length && book.sheets.every(sheet => Object.keys(sheet).every(key => ['properties', 'data'].includes(key)) && (sheet.data || []).every(block => (block.rowData || []).every(row => (row.values || []).every(cell => !cell.userEnteredValue && !cell.note))));

if (!process.argv.includes('--apply')) {
  console.log('Read-only mode. Use --apply to create full backup copies; source files are never changed.');
} else {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'pdc-unified-backup-'));
  await fs.chmod(directory, 0o700);
  const manifest = { createdAt: new Date().toISOString(), sourceFilesModified: false, backups: [] };
  const saveManifest = () => fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  try {
    if (sources.some(source => !source.target || sources.some(other => other.id === source.target)) || sources[0].target === sources[1].target) throw new Error('InvalidBackupTargets');
    // Validate both destinations before starting any external write.
    const destinations = await Promise.all(sources.map(source => snapshot(source.target)));
    if (destinations.some(book => !empty(book))) throw new Error('BackupTargetNotEmpty');
    for (const source of sources) {
      const before = await snapshot(source.id);
      await fs.writeFile(path.join(directory, `${source.id}.json`), JSON.stringify(before), { mode: 0o600 });
      if (before.namedRanges?.length || before.developerMetadata?.length || before.dataSources?.length) throw new Error('WorkbookFeaturesRequireReview');
      const destination = destinations[sources.indexOf(source)];
      const entry = { sourceId: source.id, backupId: source.target, verified: false, copiedSheets: [] };
      manifest.backups.push(entry);
      await saveManifest();
      for (const sheet of before.sheets) {
        const copy = await sheets.spreadsheets.sheets.copyTo({ spreadsheetId: source.id, sheetId: sheet.properties.sheetId, requestBody: { destinationSpreadsheetId: source.target } });
        entry.copiedSheets.push({ sourceId: sheet.properties.sheetId, backupId: copy.data.sheetId, title: sheet.properties.title });
        await saveManifest();
      }
      const properties = settings(before);
      const requests = [{ updateSpreadsheetProperties: { properties, fields: Object.keys(properties).join(',') } }, ...before.sheets.map((sheet, i) => ({ updateSheetProperties: {
        properties: { sheetId: entry.copiedSheets[i].backupId, title: sheet.properties.title, index: i, hidden: sheet.properties.hidden || false }, fields: 'title,index,hidden',
      } }))];
      // Only the verified empty placeholder sheet is removed, never source data.
      requests.push({ deleteSheet: { sheetId: destination.sheets[0].properties.sheetId } });
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: source.target, requestBody: { requests } });
      const [backup, after] = await Promise.all([snapshot(entry.backupId), snapshot(source.id)]);
      entry.sourceHash = digest(content(before));
      const ids = new Map(entry.copiedSheets.map(sheet => [sheet.backupId, sheet.sourceId]));
      entry.backupHash = digest(content(backup, ids));
      entry.sourceUnchanged = entry.sourceHash === digest(content(after));
      entry.verified = entry.sourceUnchanged && entry.sourceHash === entry.backupHash;
      entry.sheets = before.sheets.length;
      await fs.writeFile(path.join(directory, `${entry.backupId}.json`), JSON.stringify(backup), { mode: 0o600 });
      await saveManifest();
      if (!entry.verified) throw new Error('BackupMismatch');
    }
    console.log(JSON.stringify({ ...manifest, directory }, null, 2));
  } catch (error) {
    await saveManifest();
    console.error(JSON.stringify({ error: error.code || error.name, reason: error.response?.data?.error?.errors?.[0]?.reason || null, directory, completedCopies: manifest.backups.length, verifiedCopies: manifest.backups.filter(entry => entry.verified).length, sourceFilesModified: false }));
    process.exitCode = 1;
  }
}
