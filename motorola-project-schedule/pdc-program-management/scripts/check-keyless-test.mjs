import './lib/pdc-maintenance-env.mjs';
import { randomUUID } from 'node:crypto';
import { google } from 'googleapis';

// This probe never takes a spreadsheet ID from arguments or production configuration.
const spreadsheetId = '1s1n5-cHBqu6lfVp_MIS7a2NLmjCInvYTZfvtxVnyfgg';
const range = "'Sheet1'!A1";
const spreadsheets = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
}) }).spreadsheets;
const read = async () => (await spreadsheets.values.get({spreadsheetId, range,
  valueRenderOption: 'FORMULA'})).data.values?.[0]?.[0];
let step = 'check workbook identity';
try {
  const { data } = await spreadsheets.get({ spreadsheetId, fields: 'properties/title,sheets/properties(sheetId,title)' });
  if (data.properties?.title !== 'PDC Keyless Test' ||
      !data.sheets?.some(s => s.properties?.sheetId === 0 && s.properties.title === 'Sheet1')) throw new Error();
  step = 'check that Sheet1!A1 is empty';
  if (await read() !== undefined) throw new Error();
  const marker = 'pdc-keyless-' + randomUUID();
  try {
    step = 'write test marker';
    await spreadsheets.values.update({spreadsheetId, range, valueInputOption: 'RAW',
      requestBody: {values: [[marker]]}}, {retry: false});
    step = 'read back test marker';
    if (await read() !== marker) throw new Error();
  } finally {
    // Delete only our marker, never a concurrent user's entry.
    await spreadsheets.batchUpdate({spreadsheetId, requestBody: {requests: [{findReplace: {
      range: {sheetId: 0, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1},
      find: marker, replacement: '', matchCase: true, matchEntireCell: true,
    }}]}}, {retry: false}).catch(() => { step = 'remove test marker'; throw new Error(); });
  }
  step = 'verify Sheet1!A1 is empty again';
  if (await read() !== undefined) throw new Error();
  console.log('PASS: verified keyless write, read-back, and cleanup on PDC Keyless Test.');
} catch (error) {
  console.error('Keyless test failed:', step, error.response?.status ?? '');
  process.exitCode = 1;
}
