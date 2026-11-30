import type { sheets_v4 } from "googleapis";
import { createReadCache } from "./read-cache";

type Sheets = sheets_v4.Resource$Spreadsheets;
type Grid = NonNullable<sheets_v4.Schema$ValueRange["values"]>;
/** Index owners once, then read only their rows. Sparse grids retain physical sheet row indices. */
export function createProjectTableRead(api: Sheets, book: string, tables: readonly string[]) {
  const fetchRows = async (ranges: string[]) => (await api.values.batchGet({
    spreadsheetId: book, ranges, valueRenderOption: "UNFORMATTED_VALUE",
  })).data.valueRanges ?? [];
  const index = createReadCache(30_000, async () => {
    const ranges = await fetchRows(tables.flatMap(t => [t+"!1:1", t+"!A2:A"]));
    return tables.map((t,i) => {
      const header=ranges[i*2]?.values?.[0];
      if (!header) throw Error("Missing table header: "+t);
      const spans = new Map<string, [number, number][]>();
      (ranges[i*2+1]?.values ?? []).forEach(([id], j) => {
        if (!id) return;
        const rows=spans.get(id) ?? [], n=j+2, last=rows.at(-1);
        if (last && last[1]===n-1) last[1]=n;
        else rows.push([n,n]);
        spans.set(id,rows);
      });
      return {header,spans};
    });
  });
  type Index = Awaited<ReturnType<typeof index.get>>;
  const pages = new WeakMap<Index, Map<string, Promise<Grid[]>>>();
  async function read(keys: Index, id: string) {
    const grids:Grid[]=keys.map(k=>[k.header]);
    const spans=keys.flatMap((k,i)=>(k.spans.get(id)??[]).map(([start,end])=>({i,start,end})));
    for(let offset=0;offset<spans.length;offset+=60){
      const group=spans.slice(offset,offset+60);
      const parts=await fetchRows(group.map(({i,start,end})=>tables[i]+"!"+start+":"+end));
      group.forEach(({i,start,end},j)=>{
        const rows=parts[j]?.values;
        if(rows?.length!==end-start+1 || rows.some(row=>row[0]!==id)){
          index.invalidate();
          throw Error("Project rows changed. Please retry.");
        }
        rows.forEach((r,n)=>{grids[i][start-1+n]=r;});
      });
    }
    return grids;
  }
  return {
    invalidate: index.invalidate,
    async get(id: string) {
      const keys=await index.get();
      let cache=pages.get(keys);
      if(!cache){cache=new Map();pages.set(keys,cache);}
      const hit=cache.get(id);if(hit)return hit;
      if(cache.size>=40)cache.delete(cache.keys().next().value!);
      const request=read(keys,id).catch(error=>{if(cache.get(id)===request)cache.delete(id);throw error;});
      cache.set(id,request);
      return request;
    },
  };
}
