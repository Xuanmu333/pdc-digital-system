import { COMPONENT_DATABASE_TABLES, componentTableView, type ComponentDatabase, type ComponentField, type ComponentProject, type ComponentRecord } from './component-database-model';

export const DETAIL_PAGE_SIZE = 50;
type Filters = Record<string, string>;
type ReadRanges = (ranges: string[]) => Promise<(string | number | boolean)[][][]>;

function matches(value: unknown, query: string) {
  const text = String(value ?? '').toLocaleLowerCase();
  return query.toLocaleLowerCase().trim().split(/\s+/).every(term => text.includes(term));
}

function letter(index: number): string {
  return (index >= 26 ? letter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26);
}

// The write API addresses records by rank in sort_order, not by their physical Sheets row.
export async function normalizedDetailPage(title: string, offset: number, filters: Filters, read: ReadRanges) {
  const sheet = COMPONENT_DATABASE_TABLES[title];
  const [meta, fields, projects, header, index, settings] = await read([
    'component_meta!A2:B2', 'component_fields!A2:E', 'component_projects!A2:B', sheet + '!1:1', sheet + '!A2:B', 'component_settings!A2:P',
  ]);
  if (meta[0]?.[0] !== 'normalized-v1' || !meta[0][1]) throw Error('Invalid Components database version');
  const revision = String(meta[0][1]);
  const db: ComponentDatabase = { revision, settings: [], fields: fields.filter(r => r[0] === title).map(r => ({
    category: title, field_key: String(r[1]), display_name: String(r[2]), data_type: r[3] as ComponentField['data_type'], sort_order: Number(r[4]),
  })).sort((a,b) => a.sort_order-b.sort_order), projects: projects.map(r => ({project_id:r[0], project_name:r[1]} as ComponentProject)), records: { [title]: [] } };
  const keys = header[0]?.map(String) ?? [];
  const ranked = index.map((row,i) => ({row:i+2, id:row[0], order:Number(row[1])})).filter(r => r.id).sort((a,b) => a.order-b.order)
    .map((r,sourceRow) => ({...r,sourceRow}));
  const checks = Object.entries(filters).filter(([,q]) => q.trim());
  let matching = ranked;
  if (checks.length) {
    // Only search the requested columns, plus the project/rule inputs needed for display values.
    const project = db.fields.find(f => f.field_key === 'project_id') ?? db.fields.find(f => f.data_type === 'project');
    const searchKeys = [...new Set(['derived_fields_json', ...(project ? [project.field_key] : []), ...checks.map(([c]) => db.fields[Number(c)]?.field_key).filter(Boolean)])];
    const cols = await read(searchKeys.map(key => {
      const i = keys.indexOf(key); if (i < 0) throw Error('Invalid Components column');
      const col = letter(i); return sheet + '!' + col + '2:' + col;
    }));
    db.records[title] = ranked.map(r => Object.fromEntries([['sort_order',r.order], ...searchKeys.map((key,i) => [key, cols[i][r.row-2]?.[0] ?? ''])]));
    const view = componentTableView(db,title);
    matching = ranked.filter((_,i) => checks.every(([c,q]) => matches(view.rows[i][Number(c)],q)));
  }
  const page = matching.slice(offset,offset+DETAIL_PAGE_SIZE);
  const runs: { start:number; end:number }[] = [];
  for (const n of page.map(r=>r.row).sort((a,b)=>a-b)) {
    const last=runs.at(-1); if (last && last.end+1 === n) last.end=n; else runs.push({start:n,end:n});
  }
  const [version,...blocks] = await read(['component_meta!B2',...runs.map(r=>sheet+'!'+r.start+':'+r.end)]);
  if (String(version[0]?.[0]) !== revision) throw Error('Components changed while loading. Please retry.');
  const records = new Map<number,ComponentRecord>();
  runs.forEach((run,i) => blocks[i].forEach((row,j) => records.set(run.start+j,Object.fromEntries(keys.map((key,k)=>[key,row[k] ?? ''])))));
  db.records[title] = page.map(r => {
    const record = records.get(r.row); if (!record || record.record_id !== r.id) throw Error('Components changed while loading. Please retry.');
    return record;
  });
  return {...componentTableView(db,title), settings, revision, pages:Math.max(1,Math.ceil(matching.length/DETAIL_PAGE_SIZE)), rowIndices:page.map(r=>r.sourceRow), nextOffset:offset+page.length < matching.length ? offset+page.length : null };
}

// Legacy workbooks have no record index. Scan bounded windows from the last cursor,
// not the beginning of the sheet. Empty physical rows never shift edit coordinates.
export async function legacyDetailPage(title:string, offset:number, filters:Filters, gridRows:number, read:ReadRanges) {
  const sheet = "'"+title+"'!";
  const [header] = await read([sheet+'1:1']);
  const headers = (header[0] ?? []).map(v=>String(v).trim());
  const rows:string[][]=[], rowIndices:number[]=[];
  const checks = Object.entries(filters);
  for (let start=offset+2;start<=gridRows;start+=DETAIL_PAGE_SIZE+1) {
    const [block] = await read([sheet+start+':'+Math.min(gridRows,start+DETAIL_PAGE_SIZE)]);
    for (const [i,row] of block.entries()) {
      if (!row.some(v=>String(v).trim()) || !checks.every(([c,q])=>matches(row[Number(c)],q))) continue;
      if (rows.length===DETAIL_PAGE_SIZE) return {headers,rows,rowIndices,nextOffset:start+i-2};
      rows.push(headers.map((_,c)=>String(row[c]??''))); rowIndices.push(start+i-2);
    }
  }
  return {headers,rows,rowIndices,nextOffset:null};
}
