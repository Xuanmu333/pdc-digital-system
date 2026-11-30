import './lib/pdc-maintenance-env.mjs';
import { google } from 'googleapis';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { columns } from '../src/lib/project-milestones.ts';

const api = google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
const source = '18BOV7jA-ZDX44LWufXHyaOqKdxZKrEJ_tTJLzsdDWk0';
const dictionary = '18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo';
const roadmap = '1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ';
const name = 'project_milestones', sheetId = 740001;
const old = ['Project','TPM','Date','Type','Issues','Impact','Moto Owner','Remarks','Optimization Opptunity','Report'];
const header = ['event_id','roadmap_project_id',...['project','tpm','date','category','issue','impact','owner','remarks','solution','report'].map(k=>columns[k])];
const get = async (spreadsheetId,range,mode='UNFORMATTED_VALUE') => (await api.spreadsheets.values.get({spreadsheetId,range,valueRenderOption:mode})).data.values ?? [];
const meta = async spreadsheetId => (await api.spreadsheets.get({spreadsheetId,fields:'properties.title,sheets.properties(sheetId,title,gridProperties)'})).data;
const update = (spreadsheetId,requests) => api.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}},{retry:false});
const cell = value => ({userEnteredValue:{stringValue:String(value)}});
const write = (id,rowIndex,columnIndex,rows) => ({updateCells:{start:{sheetId:id,rowIndex,columnIndex},rows:rows.map(r=>({values:r.map(cell)})),fields:'userEnteredValue'}});
async function run() {
  const book = await meta(source);
  const archive = book.sheets.find(s=>s.properties.sheetId===0).properties.title;
  const originals = await get(source,archive);
  assert.deepEqual(originals[0],old);
  const projectRows = await get(roadmap,"'Onepage'!A:B");
  assert.deepEqual(projectRows[0],['project_id','project_name']);
  const projects = new Map(projectRows.slice(1).map(([id,label])=>[String(label).trim().toLowerCase(),id]));
  const apply = process.argv.includes('--apply');
  const rows = originals.slice(1);
  const keys = rows.map(r=>[randomUUID(),projects.get(String(r[0]).trim().toLowerCase()) ?? '']);
  const dictMeta = await meta(dictionary);
  const [tables,fields] = await Promise.all(['表说明','字段说明'].map(s=>get(dictionary,s,'FORMULA')));
  const insertAt = tables.findIndex(r=>r[0]==='使用约定');
  assert.ok(insertAt>3);
  const existing = book.sheets.find(s=>s.properties.title===name);
  if (!existing && apply) {
    assert.deepEqual(await get(source,archive), originals);
    await update(source,[
      {duplicateSheet:{sourceSheetId:0,newSheetName:name,newSheetId:sheetId,insertSheetIndex:0}},
      {insertDimension:{range:{sheetId,dimension:'COLUMNS',startIndex:0,endIndex:2},inheritFromBefore:false}},
      write(sheetId,0,0,[header]), write(sheetId,1,0,keys),
      {updateSheetProperties:{properties:{sheetId,gridProperties:{frozenRowCount:1}},fields:'gridProperties.frozenRowCount'}},
    ]);
  }
  if (apply || existing) {
    const installed = await get(source,name);
    assert.deepEqual(installed[0],header);
    if (!existing) {
      assert.deepEqual(installed.slice(1).map(r=>r.slice(2)),rows);
      assert.deepEqual(installed.slice(1).map(r=>r.slice(0,2)),keys);
    }
    assert.equal(new Set(installed.slice(1).map(r=>r[0])).size,installed.length-1);
  }
  const labels=['大事记标识','Roadmap 项目标识','发生时项目名','TPM','发生日期','问题分类','问题描述','影响','问题负责人','备注','解决对策','报告'];
  const meanings=['稳定 UUID，每条事件唯一','关联 Onepage.project_id，未匹配的历史项目允许为空','录入时从 Roadmap 选取，历史名称原样保留','项目 TPM 姓名','按该日期升序展示，新增使用 Sheets 日期','Capacity building/enhancement、Process optimization 或 Others','发生的问题','问题影响','问题 Owner 姓名','补充信息','原 Optimization Opptunity 列，记录改进或应对措施','原表的报告或链接'];
  const link = '=HYPERLINK("https://docs.google.com/spreadsheets/d/'+source+'/edit#gid='+sheetId+'","打开工作簿")';
  const prefix=[book.properties.title,link,name];
  const tableRow=[...prefix,'项目大事记','一条项目事件','event_id','roadmap_project_id → Onepage.project_id','按发生日期展示；旧表保留为迁移来源。'];
  const fieldRows=header.map((h,i)=>[...prefix,h,labels[i],i===4?'日期':'文本',i===4?'DATE':i===0?'UUID':'TEXT',meanings[i],i===0?'主键':i===1?'外部关联':'—',[1,7,9,10,11].includes(i)?'历史或可选字段允许空白':'不可空',i<2?'系统维护':'Project Milestones']);
  const present=fields.filter(r=>r[2]===name);
  if (!present.length && apply) {
    assert.ok(!tables.some(r=>r[2]===name));
    const requests=[];
    for(const [tab,index,data] of [['表说明',insertAt,[tableRow]],['字段说明',fields.length,fieldRows]]) {
      const props=dictMeta.sheets.find(s=>s.properties.title===tab).properties;
      const id=props.sheetId;
      if(tab==='表说明') requests.push({insertDimension:{range:{sheetId:id,dimension:'ROWS',startIndex:index,endIndex:index+1},inheritFromBefore:true}});
      else if(index+data.length>props.gridProperties.rowCount) requests.push({appendDimension:{sheetId:id,dimension:'ROWS',length:index+data.length-props.gridProperties.rowCount}});
      const req=write(id,index,0,data);
      for(const row of req.updateCells.rows) row.values[1]={userEnteredValue:{formulaValue:link}};
      requests.push(req);
    }
    await update(dictionary,requests);
  }
  if(apply || present.length) {
    assert.deepEqual((await get(dictionary,'字段说明','FORMULA')).filter(r=>r[2]===name),fieldRows);
    assert.deepEqual((await get(dictionary,'表说明','FORMULA')).filter(r=>r[2]===name),[tableRow]);
  }
  console.log(JSON.stringify({apply,sourceRecords:rows.length,linked:keys.filter(r=>r[1]).length,fields:header.length}));
}
run().catch(e=>{console.error('Migration check failed:',e.code??e.response?.status??e.name,e.stack?.split('\n').find(s=>s.includes('at run ('))?.trim()??'');process.exitCode=1});
