import { randomInt, randomUUID } from 'node:crypto';
import type { sheets_v4 } from 'googleapis';
import { changeRoadmap, ROADMAP_COLUMNS, validateRoadmapDatabase, type OnepageChange, type RoadmapChange, type RoadmapDatabase } from './roadmap-database-model';
import { createReadCache } from './read-cache';

export const roadmapTableTitles = (title = 'Roadmap') => ({ entries: title, prices: `${title}_prices`, months: `${title}_months`, projects: 'Onepage', skus: 'Onepage_skus' });
const quote = (title: string) => `'${title.replaceAll("'", "''")}'`;
type Table = keyof RoadmapDatabase;
const assignmentTitle="Onepage_design_assignments",assignmentHeader=["project_id","design_option_key"];

export async function readRoadmapDatabase(sheets: sheets_v4.Sheets, spreadsheetId: string, title: string) {
  const titles = roadmapTableTitles(title);
  const response = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title,gridProperties)' });
  const properties = response.data.sheets?.map(sheet => sheet.properties!) ?? [];
  const main = properties.find(sheet => sheet.title?.toLowerCase() === title.toLowerCase());
  const prices = properties.find(sheet => sheet.title === titles.prices), months = properties.find(sheet => sheet.title === titles.months);
  const skus = properties.find(sheet => sheet.title === titles.skus);
  if (!prices && !months && !skus) return { data: null, exists: !!main, properties };
  if (Object.values(titles).some(title => !properties.some(sheet => sheet.title === title))) throw new Error('Roadmap 数据表不完整，请联系管理员；不会回退到旧数据。');
  const tables = Object.keys(titles) as Table[];
  const assignmentSheet=properties.find(p=>p.title===assignmentTitle);
  const ranges=tables.map(table=>quote(titles[table]));
  if(assignmentSheet)ranges.push(quote(assignmentTitle));
  const values = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'UNFORMATTED_VALUE' });
  const data = {} as RoadmapDatabase;
  const projectRowIndexes=new Map<string,number>();
  tables.forEach((table, i) => {
    const rows = values.data.valueRanges?.[i].values ?? [];
    if (JSON.stringify(rows[0]) !== JSON.stringify(ROADMAP_COLUMNS[table])) throw new Error(`Roadmap 字段不匹配: ${titles[table]}`);
    if(table==='projects')rows.slice(1).forEach((row,i)=>{if(row[0])projectRowIndexes.set(String(row[0]),i+1);});
    const records = rows.slice(1).filter(row => row.some(cell => cell !== '')).map(row => {
      if (row.length > ROADMAP_COLUMNS[table].length) throw new Error(`Unknown Roadmap column: ${titles[table]}`);
      return Object.fromEntries(ROADMAP_COLUMNS[table].map((column, index) => [column, row[index] ?? '']));
    });
    Object.assign(data, { [table]: records });
  });
  validateRoadmapDatabase(data);
  const assignments=new Map<string,{row:number;value:string}>();
  if(assignmentSheet){
    const [header,...items]=values.data.valueRanges?.[tables.length]?.values??[];
    if(JSON.stringify(header)!==JSON.stringify(assignmentHeader))throw Error("Unexpected design assignment columns.");
    items.forEach(([id,value],i)=>{
      if(!id&&!value)return;
      if(!projectRowIndexes.has(id)||assignments.has(id)||typeof value!=="string"||!/^(pd|vendor):./.test(value))throw Error("Invalid or duplicate project design assignment.");
      assignments.set(id,{row:i+1,value});
    });
  }
  return { data, exists: true, properties, projectRowIndexes,assignmentSheet,assignments };
}

type Snapshot = Awaited<ReturnType<typeof readRoadmapDatabase>>;
const readCaches = new Map<string, ReturnType<typeof createReadCache<Snapshot>>>();
function readCache(sheets: sheets_v4.Sheets, spreadsheetId: string, title: string) {
  const key = `${spreadsheetId}:${title}`;
  let cache = readCaches.get(key);
  if (!cache) { cache = createReadCache(30_000, () => readRoadmapDatabase(sheets, spreadsheetId, title), 5_000); readCaches.set(key, cache); }
  return cache;
}
export function cachedRoadmapDatabase(sheets: sheets_v4.Sheets, spreadsheetId: string, title: string) {
  return readCache(sheets, spreadsheetId, title).get();
}
export function invalidateRoadmapDatabaseCaches() { for (const cache of readCaches.values()) cache.invalidate(); }

const queues = new Map<string, Promise<unknown>>();
/** One fresh read and atomic batch per save. Cloud Run must retain one writer instance. */
export async function writeRoadmapDatabase(sheets: sheets_v4.Sheets, spreadsheetId: string, title: string, change: RoadmapChange | OnepageChange): Promise<boolean> {
  if (process.env.ROADMAP_READ_ONLY === '1') throw new Error('Roadmap 正在维护，请稍后重试。');
  const key = `${spreadsheetId}:${title}`;
  const run = async () => {
    const sync = process.env.PDC_DATABASE_ID ? await import('./roadmap-project-sync') : null;
    if (sync) await sync.drainProjectSync(sheets, spreadsheetId);
    const snapshot = await readRoadmapDatabase(sheets, spreadsheetId, title);
    if (!snapshot.data) return false; // The compatible release can run before the migration.
    const before = snapshot.data, after = changeRoadmap(before, change, randomUUID), titles = roadmapTableTitles(title);
    const requests: sheets_v4.Schema$Request[] = [];
    if(change.action==="saveDetails"){
      const project=after.projects.find(p=>p.project_name===change.project.trim())!;
      const original=before.projects.find(p=>p.project_id===project.project_id);
      const previous=snapshot.assignments!.get(project.project_id);
      const teamChanged=(original?.design_team??"")!==project.design_team;
      const value=change.fields["Design Assignment"]??(teamChanged?"":previous?.value??"");
      if(value!==(previous?.value??"")){
        let sheetId=snapshot.assignmentSheet?.sheetId;
        const row=(values:string[])=>({values:values.map(stringValue=>({userEnteredValue:{stringValue}}))});
        if(sheetId==null){
          sheetId=randomInt(1,2**30);
          requests.push({addSheet:{properties:{sheetId,title:assignmentTitle,gridProperties:{frozenRowCount:1}}}},
            {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},fields:"userEnteredValue",rows:[row(assignmentHeader)]}});
        }
        if(previous&&!value)requests.push({deleteDimension:{range:{sheetId,dimension:"ROWS",startIndex:previous.row,endIndex:previous.row+1}}});
        else if(previous)requests.push({updateCells:{start:{sheetId,rowIndex:previous.row,columnIndex:1},fields:"userEnteredValue",rows:[row([value])]}});
        else requests.push({appendCells:{sheetId,fields:"userEnteredValue",rows:[row([project.project_id,value])]}});
      }
    }
    for (const table of Object.keys(titles) as Table[]) {
      if (JSON.stringify(before[table]) === JSON.stringify(after[table])) continue;
      const properties = snapshot.properties.find(sheet => sheet.title === titles[table])!;
      if (table === 'projects' && change.action === 'renameClassification') {
        const columnIndex=ROADMAP_COLUMNS.projects.indexOf(change.column);
        after.projects.forEach((project,i)=>{
          if(project[change.column]!==before.projects[i][change.column])requests.push({updateCells:{
            start:{sheetId:properties.sheetId,rowIndex:snapshot.projectRowIndexes.get(project.project_id)!,columnIndex},
            rows:[{values:[{userEnteredValue:{stringValue:project[change.column]}}]}],fields:'userEnteredValue',
          }});
        });
        continue;
      }
      const endRowIndex = Math.max(before[table].length, after[table].length) + 1;
      if (endRowIndex > properties.gridProperties!.rowCount!) requests.push({ appendDimension: { sheetId: properties.sheetId, dimension: 'ROWS', length: endRowIndex - properties.gridProperties!.rowCount! } });
      requests.push({ updateCells: {
        range: { sheetId: properties.sheetId, startRowIndex: 1, endRowIndex, startColumnIndex: 0, endColumnIndex: ROADMAP_COLUMNS[table].length },
        rows: after[table].map(row => ({ values: ROADMAP_COLUMNS[table].map(column => {
          const value = (row as unknown as Record<string, string | number | boolean>)[column];
          return { userEnteredValue: typeof value === 'number' ? { numberValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } };
        }) })), fields: 'userEnteredValue',
      } });
    }
    if (sync && change.action === 'setCell') requests.push(...await sync.prepareProjectSync(sheets, spreadsheetId, before, after));
    if (requests.length) await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
    readCache(sheets, spreadsheetId, title).invalidate();
    if (sync) await sync.drainProjectSync(sheets, spreadsheetId);
    return true;
  };
  const request = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(run);
  queues.set(key, request);
  try { return await request; } finally { if (queues.get(key) === request) queues.delete(key); }
}
