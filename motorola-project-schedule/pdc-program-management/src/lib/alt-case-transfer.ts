import { ALT_VERDICTS, altCaseRows, altRowLabel, altResultValue, altStageColumns, isAltNumeric, resultKey, resultRuleName, type AltData } from "./alt-dvt";

const headers=["Include in project","Source","Category","Testing standard","Case ID","Testing item"];
const legacyColumns=["Project","Original scope and results"];
const eligible=(d:AltData)=>altCaseRows(d).filter(t=>t.source==="custom"||Boolean(d.projectType)&&t.productType?.toLowerCase()===d.projectType.toLowerCase()||d.selected.includes(t.id));

export function altTemplate(project:string,d:AltData,full:boolean,editorEmail:string){
 const cols=altStageColumns(d),tests=eligible(d).filter(t=>full?(t.source==="custom"||t.productType?.toLowerCase()===d.projectType?.toLowerCase()):d.selected.includes(t.id));
 if(!tests.length)throw Error("No cases in this template scope.");
 if(!cols.length)throw Error("Choose at least one stage and supplier.");
 const resultStart=headers.length,resultEnd=resultStart+cols.length;
 const titles=[...headers,...cols.map(c=>c.label)],end=titles.length;
 const cell=(value:string,extra:object={})=>({userEnteredValue:{stringValue:value},...extra});
 const rows=tests.map((t,i)=>{
  const selected=d.selected.includes(t.id),base=Object.fromEntries(cols.map(c=>[c.label,d.results[resultKey(t.id,c.stage,c.rank)]??""]));
  const numeric=isAltNumeric(resultRuleName(t));
  // Native checkbox values travel with the CSV; no extra project or baseline columns are needed.
  const context=JSON.stringify([project,t.id,selected,base]);
  const values=["TRUE","FALSE"].map(flag=>({userEnteredValue:flag+"|"+context}));
  return {values:[cell(values[selected?0:1].userEnteredValue,{dataValidation:{condition:{type:"BOOLEAN",values},strict:true,showCustomUi:true}}),
   ...[t.source==="custom"?"Custom":"Standard",t.category,t.standard,t.id,altRowLabel(t)].map(v=>cell(v)),
   ...cols.map((_,j)=>({dataValidation:{strict:true,showCustomUi:!numeric,condition:numeric?
    {type:"CUSTOM_FORMULA",values:[{userEnteredValue:`=ISNUMBER(INDIRECT(ADDRESS(ROW(),COLUMN())))`}]}:
    {type:"ONE_OF_LIST",values:ALT_VERDICTS.map(userEnteredValue=>({userEnteredValue}))}},...(i===0&&j===0?{note:"Fill only results to update. Blank cells keep existing results."}:{})}))]};
 });
 return {properties:{title:project+" · ALT-DVT test cases",locale:"en_US"},sheets:[{properties:{sheetId:0,title:"Test cases",gridProperties:{rowCount:Math.max(2,rows.length+1),columnCount:end,frozenRowCount:1}},
  data:[{rowData:[{values:titles.map(s=>cell(s,{userEnteredFormat:{backgroundColor:{red:.08,green:.14,blue:.23},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}}))},...rows],
   columnMetadata:titles.map((_,i)=>({pixelSize:[145,90,110,150,210,420][i]??140}))}],
  protectedRanges:[{range:{sheetId:0},editors:{users:[editorEmail]},description:"Edit only scope and results",unprotectedRanges:[
   {sheetId:0,startRowIndex:1,startColumnIndex:0,endColumnIndex:1},{sheetId:0,startRowIndex:1,startColumnIndex:resultStart,endColumnIndex:resultEnd}]}]}]};
}

// Google Sheets CSV: UTF-8 BOM, quoted commas/newlines and doubled quotes.
function csvRows(input:string){
 const s=input.replace(/^\uFEFF/,""), rows:string[][]=[];let row:string[]=[],v="",quoted=false,closed=false;
 const end=()=>{row.push(v);v="";closed=false;};
 for(let i=0;i<s.length;i++){const c=s[i];
  if(quoted){if(c!=='"')v+=c;else if(s[i+1]==='"'){v+='"';i++;}else{quoted=false;closed=true;}continue;}
  if(c===","){end();continue;}
  if(c==="\r"||c==="\n"){end();rows.push(row);row=[];if(c==="\r"&&s[i+1]==="\n")i++;continue;}
  if(c==='"'&&!v&&!closed){quoted=true;continue;}
  if(closed||c==='"')throw Error("Malformed CSV near row "+(rows.length+1)+".");
  v+=c;
 }
 if(quoted)throw Error("Unclosed quoted CSV cell.");
 if(row.length||v||closed){end();rows.push(row);}return rows;
}
export function previewAltCsv(project:string,d:AltData,text:string){
 const [h,...rows]=csvRows(text),issues:string[]=[],added:string[]=[],removed:string[]=[];
 const changes:{name:string;column:string;before:string|number;after:string|number}[]=[];
 if(!h||headers.some(v=>!h.includes(v))||new Set(h).size!==h.length)throw Error("Missing or duplicate template headers. Export the Test cases tab as CSV.");
 const legacy=legacyColumns.every(v=>h.includes(v));
 if(!legacy&&legacyColumns.some(v=>h.includes(v)))throw Error("Incomplete legacy template. Export the original Test cases tab as CSV.");
 const cols=altStageColumns(d),provided=h.filter(v=>!headers.includes(v)&&!legacyColumns.includes(v)).map(label=>{const c=cols.find(x=>x.label===label);if(!c)throw Error("Unknown or no longer active stage / supplier: "+label);return c;});
 const tests=new Map(eligible(d).map(t=>[t.id,t])),seen=new Set<string>(),selected=new Set(d.selected),results={...d.results};
 rows.forEach((row,index)=>{
  if(row.every(v=>!v.trim()))return;
  const get=(name:string)=>row[h.indexOf(name)]??"",fail=(msg:string)=>issues.push("Row "+(index+2)+" · "+msg);
  if(row.length!==h.length){fail("Wrong number of columns.");return;}
  const id=get("Case ID"),t=tests.get(id);if(!t||seen.has(id)){fail(!t?"Unknown Case ID. Add custom cases in the project first.":"Duplicate Case ID: "+id);return;}seen.add(id);
  if(get("Source")!==(t.source==="custom"?"Custom":"Standard")){fail("Incorrect source for "+t.name);return;}
  const scope=get("Include in project").trim(),split=scope.indexOf("|");
  const flag=(legacy?scope:scope.slice(0,split)).toUpperCase();
  if(!["TRUE","FALSE"].includes(flag)){fail("Invalid Include in project checkbox. Use the checkbox in the generated template.");return;}
  let base;
  try{
   if(legacy){
    if(get("Project")!==project){fail("Different project.");return;}
    base=JSON.parse(get("Original scope and results"));
   }else{
    const [sourceProject,sourceCase,original,results]=JSON.parse(scope.slice(split+1));
    if(sourceProject!==project){fail("Different project.");return;}
    if(sourceCase!==id){fail("Checkbox does not belong to this Case ID.");return;}
    base=[original,results];
   }
  }catch{/* invalid below */}
  if(!Array.isArray(base)||typeof base[0]!=="boolean"||!base[1]||typeof base[1]!=="object"||Array.isArray(base[1])){fail("Missing original scope or results.");return;}
  const include=flag==="TRUE",was=d.selected.includes(id);
  if(include!==base[0]&&include!==was){if(include){selected.add(id);added.push(altRowLabel(t));}else{selected.delete(id);removed.push(altRowLabel(t));}}
  for(const c of provided){
   const raw=get(c.label).trim();if(!Object.hasOwn(base[1],c.label)){fail(c.label+": column not in original template.");continue;}
   if(!raw)continue;
   if(!include||!selected.has(id)){fail(c.label+": result for an excluded case.");continue;}
   const value=altResultValue(resultRuleName(t),raw);if(value===null){fail(c.label+": "+(isAltNumeric(resultRuleName(t))?"enter a number.":"choose a listed verdict."));continue;}
   const key=resultKey(id,c.stage,c.rank),current=results[key]??"";
   if(String(current)===String(value))continue;
   if(String(current)!==String(base[1][c.label])){fail(c.label+": conflict for "+t.name+" (current: "+(current===""?"blank":current)+", CSV: "+value+").");continue;}
   results[key]=value;changes.push({name:altRowLabel(t),column:c.label,before:current,after:value});
  }
  if(!include&&was&&!selected.has(id)&&cols.some(c=>String(results[resultKey(id,c.stage,c.rank)]??"")!==String(base[1][c.label]??""))){fail("Scope conflict: results changed after this template was issued.");}
 });
 if(!seen.size&&!issues.length)issues.push("No test case rows to import.");
 return {draft:{...d,selected:[...selected],results},issues,added,removed,changes};
}
