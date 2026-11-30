import './lib/pdc-maintenance-env.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { google } from 'googleapis';

nextEnv.loadEnvConfig(process.cwd(), false, { info(){}, error(){} });
const dictionaryId = '18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo';
const roadmapId = '1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ';
const statusId = '15SE1GOVjXgeCfgQ6wMROsO8LLncuJwcxiLm-MDAeKOk';
const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
const edit = '通过应用页面编辑，后台按类型写入';
const system = '系统维护，不要手动更改标识或关系';
const fields = [];
const add = (table, field, label, type, sql, meaning, key='—', empty='不可空', owner=edit) => fields.push([table,field,label,type,sql,meaning,key,empty,owner]);
add('Roadmap','entry_id','排期记录标识','文本','TEXT','一条项目排期的唯一标识；不能用项目名或单元格位置代替。','主键','不可空',system);
add('Roadmap','project_id','所属项目标识','文本','TEXT','引用 Onepage 中的项目；项目名称从主表读取，不重复存储。','外键：Onepage.project_id','不可空',system);
add('Roadmap','price','价格档位','数值','NUMERIC','非负价格数值，关联价格轴；未定义币种，不擅自假设。','外键：Roadmap_prices.price');
add('Roadmap','launch_month','上市月份','文本（YYYY-MM）','TEXT + 月份格式检查','精确到月，例如 2027-06；不是日期序号，不补造具体日。','外键：Roadmap_months.launch_month');
add('Roadmap','is_cancelled','是否取消','布尔值','BOOLEAN','TRUE=已取消；FALSE=未取消。底层为逻辑值，不是文本、0/1 或勾选符号；直接显示 TRUE/FALSE，不使用复选框。');
add('Roadmap','sort_order','同格项目顺序','整数','INTEGER','从 0 开始的非负整数；控制同一价格、同一月份内多个项目的显示顺序。','—','不可空',system);
add('Onepage','project_id','项目标识','文本','TEXT','稳定项目身份；迁移时同名项目复用 Product Status 标识，其他项目生成新标识；不保证全部为 UUID。','主键；被 Roadmap / Onepage_skus 引用','不可空',system);
add('Onepage','project_name','项目名称','文本','TEXT','Roadmap 及规格页使用的项目名称；此表内唯一且不可含换行。','唯一键');
add('Onepage','design_team','设计团队','文本','TEXT','对应原 Design Team，用于页面展示与团队筛选。','—','空字符串表示尚未填写');
add('Onepage','product_family','产品系列','文本','TEXT','对应原 Product Family，用于系列分类与筛选。','—','空字符串表示尚未填写');
const specs = [
  ['network_spec','网络制式','Network'],['dimensions_spec','外形尺寸','Dimensions'],['weight_spec','重量','Weight'],
  ['sim_spec','SIM 规格','SIM'],['display_spec','显示屏规格','Display'],['operating_system','操作系统','OS'],
  ['chipset_spec','芯片平台','Chipset'],['memory_spec','内存与存储','Memory'],['main_camera_spec','后置摄像头','Main Camera'],
  ['front_camera_spec','前置摄像头','Front Camera'],['sound_spec','声音规格','Sound'],['wlan_spec','无线局域网','WLAN'],
  ['bluetooth_spec','蓝牙规格','Bluetooth'],['sensor_spec','传感器','Sensor'],['nfc_spec','NFC 规格','NFC'],
  ['usb_spec','USB 规格','USB'],['biometrics_spec','生物识别','Biometrics'],['waterproof_spec','防水规格','Water Proof'],
  ['battery_spec','电池规格','Battery'],['charging_spec','充电规格','Charging'],['cmf_spec','颜色材质工艺','CMF'],['colors_spec','颜色选项','Colors'],
];
for(const [field,label,legacy] of specs) add('Onepage',field,label,'文本','TEXT',`对应原 ${legacy}；保留原始规格描述、单位和多版本组合，不强行拆成单一数值。`,'—','空字符串表示尚未填写；不是 0 或否');
add('Roadmap_prices','price','可用价格档位','数值','NUMERIC','价格轴上的一个非负数值档位；即使没有项目，也保留该档位。','主键；被 Roadmap.price 引用');
add('Roadmap_prices','sort_order','价格轴顺序','整数','INTEGER','从 0 开始的非负整数；按此顺序显示价格轴。','—','不可空',system);
add('Roadmap_months','launch_month','可用月份','文本（YYYY-MM）','TEXT + 月份格式检查','月份轴上的一个月份；即使没有项目，也保留该月份。','主键；被 Roadmap.launch_month 引用');
add('Roadmap_months','sort_order','月份轴顺序','整数','INTEGER','从 0 开始的非负整数；按此顺序显示月份轴。','—','不可空',system);
add('Onepage_skus','project_id','所属项目标识','文本','TEXT','SKU 所属项目，一个项目可有多个 SKU。','外键：Onepage.project_id；联合主键的一部分','不可空',system);
add('Onepage_skus','sku','SKU / 区域名称','文本','TEXT','一个原始 SKU 或区域值一行，不在一个单元格中存逗号列表；India 与 IN 保留原始区别，不擅自合并。','联合唯一键：(project_id,sku)');
add('Onepage_skus','sort_order','项目内 SKU 顺序','整数','INTEGER','从 0 开始的非负整数；控制同一项目内 SKU 展示顺序。','—','不可空',system);
const tables = [
  ['Roadmap','产品上市排期','一个项目在一个价格和月份下的排期记录','entry_id','project_id → Onepage；price → Roadmap_prices；launch_month → Roadmap_months','矩阵只在页面生成；取消状态使用 BOOLEAN，不用删除线或复选框存储。'],
  ['Onepage','项目主表与产品规格','一个项目','project_id；project_name 唯一','1→N Roadmap / Onepage_skus','名称和规格集中维护；删除排期不删除规格。现有组合规格保留文本，SKU 独立存储。'],
  ['Roadmap_prices','价格轴','一个可用价格档位','price','1→N Roadmap','保存数值价格与顺序；保留没有项目的档位，不推断币种。'],
  ['Roadmap_months','月份轴','一个可用月份','launch_month','1→N Roadmap','YYYY-MM 文本月键；保留没有项目的月份，不虚构具体日期。'],
  ['Onepage_skus','项目 SKU 关联','一个项目与一个 SKU / 区域的关联','(project_id,sku)','project_id → Onepage.project_id','一个值一行；保留原始区域名称；sort_order 为项目内展示顺序。'],
];
const quote = title => `'${title.replaceAll("'","''")}'`;
const cell = value => ({ userEnteredValue: { stringValue: value } });
const link = id => ({ userEnteredValue: { formulaValue: `=HYPERLINK("https://docs.google.com/spreadsheets/d/${id}/edit","打开工作簿")` } });
const write = (sheetId,rowIndex,columnIndex,rows) => ({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:rows.map(values=>({values:values.map(v=>typeof v==='string'?cell(v):v)})),fields:'userEnteredValue'}});
try {
  const [before, roadMeta, statusMeta, old] = await Promise.all([
    api.spreadsheets.get({spreadsheetId:dictionaryId,includeGridData:true}),
    api.spreadsheets.get({spreadsheetId:roadmapId,fields:'properties.title'}),
    api.spreadsheets.get({spreadsheetId:statusId,fields:'properties.title'}),
    api.spreadsheets.values.batchGet({spreadsheetId:dictionaryId,ranges:['表说明','字段说明'],valueRenderOption:'FORMULA'}),
  ]);
  const oldTables=old.data.valueRanges[0].values, oldFields=old.data.valueRanges[1].values;
  assert.equal(oldTables[2][0],'数据表');assert.equal(oldFields[0][0],'数据表');
  assert.equal(oldTables.length,23);assert.equal(oldFields.length,94);
  assert.equal(fields.length,39);assert(!oldFields.some(r=>r[0]==='Roadmap'));
  const sourceHeaders=(await api.spreadsheets.values.batchGet({spreadsheetId:roadmapId,ranges:tables.map(t=>`${quote(t[0])}!1:1`)})).data.valueRanges;
  tables.forEach((t,i)=>assert.deepEqual(fields.filter(f=>f[0]===t[0]).map(f=>f[1]),sourceHeaders[i].values[0]));
  if(!process.argv.includes('--apply')) {console.log(JSON.stringify({mode:'dry-run',workbooks:[statusMeta.data.properties.title,roadMeta.data.properties.title],newTables:5,newFields:39,sourceHeadersVerified:true}));process.exit(0);}
  const backup=await fs.mkdtemp(path.join(os.tmpdir(),'pdc-field-dictionary-'));await fs.chmod(backup,0o700);
  await fs.writeFile(path.join(backup,'before.json'),JSON.stringify(before.data),{mode:0o600});
  const sourceRow = id => [cell(id===statusId?statusMeta.data.properties.title:roadMeta.data.properties.title),link(id)];
  const requests=[{insertDimension:{range:{sheetId:0,dimension:'ROWS',startIndex:14,endIndex:19},inheritFromBefore:true}}];
  for(const sheetId of [0,100]) requests.push({insertDimension:{range:{sheetId,dimension:'COLUMNS',startIndex:0,endIndex:2},inheritFromBefore:false}});
  requests.push({appendDimension:{sheetId:100,dimension:'ROWS',length:39}});
  const copyFormat=(sheetId,start,end,colEnd,sourceRow)=>({copyPaste:{source:{sheetId,startRowIndex:sourceRow,endRowIndex:sourceRow+1,startColumnIndex:2,endColumnIndex:colEnd},destination:{sheetId,startRowIndex:start,endRowIndex:end,startColumnIndex:2,endColumnIndex:colEnd},pasteType:'PASTE_FORMAT'}});
  requests.push(copyFormat(0,14,19,8,13),copyFormat(100,94,133,11,93));
  requests.push(write(0,14,2,tables),write(100,94,2,fields));
  for(const [sheetId,headerRow,endRow,oldCount] of [[0,2,19,11],[100,0,133,93]]){
    requests.push(write(sheetId,headerRow,0,[['Workbook 名称','Google Sheets 链接']]));
    requests.push(write(sheetId,headerRow+1,0,Array.from({length:endRow-headerRow-1},(_,i)=>sourceRow(i<oldCount?statusId:roadmapId))));
    requests.push({copyPaste:{source:{sheetId,startRowIndex:headerRow,endRowIndex:headerRow+1,startColumnIndex:2,endColumnIndex:3},destination:{sheetId,startRowIndex:headerRow,endRowIndex:headerRow+1,startColumnIndex:0,endColumnIndex:2},pasteType:'PASTE_FORMAT'}});
    requests.push({repeatCell:{range:{sheetId,startRowIndex:headerRow+1,endRowIndex:endRow,startColumnIndex:0,endColumnIndex:2},cell:{userEnteredFormat:{textFormat:{fontFamily:'Arial',fontSize:11},verticalAlignment:'TOP',wrapStrategy:'WRAP'}},fields:'userEnteredFormat'}});
    requests.push({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:0,endIndex:1},properties:{pixelSize:145},fields:'pixelSize'}},{updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:1,endIndex:2},properties:{pixelSize:135},fields:'pixelSize'}});
    requests.push({setBasicFilter:{filter:{range:{sheetId,startRowIndex:headerRow,endRowIndex:endRow,startColumnIndex:0,endColumnIndex:sheetId===0?8:11}}}});
  }
  requests.push(write(0,0,2,[['数据库字段说明 · Product Status / Schedule Generator / Roadmap'],['核对日期：2026-11-05｜2 个工作簿｜16 张数据表｜132 个字段（按所属表计数）']]));
  requests.push({autoResizeDimensions:{dimensions:{sheetId:0,dimension:'ROWS',startIndex:14,endIndex:19}}},{autoResizeDimensions:{dimensions:{sheetId:100,dimension:'ROWS',startIndex:94,endIndex:133}}});
  await api.spreadsheets.batchUpdate({spreadsheetId:dictionaryId,requestBody:{requests}});
  const checked=(await api.spreadsheets.values.batchGet({spreadsheetId:dictionaryId,ranges:['表说明','字段说明'],valueRenderOption:'FORMULA'})).data.valueRanges.map(r=>r.values);
  assert.deepEqual(checked[0].slice(2,14).map(r=>r.slice(2)),oldTables.slice(2,14));
  assert.deepEqual(checked[0].slice(19).map(r=>r.slice(2)),oldTables.slice(14));
  assert.deepEqual(checked[1].slice(0,94).map(r=>r.slice(2)),oldFields);
  assert.deepEqual(checked[0].slice(14,19).map(r=>r.slice(2)),tables);
  assert.deepEqual(checked[1].slice(94).map(r=>r.slice(2)),fields);
  for(const [rows,start,end,split] of [[checked[0],3,19,14],[checked[1],1,133,94]])for(let i=start;i<end;i++){
    const source=i<split?statusId:roadmapId;
    assert.equal(rows[i][0],source===statusId?statusMeta.data.properties.title:roadMeta.data.properties.title);
    assert.equal(rows[i][1],link(source).userEnteredValue.formulaValue);
  }
  console.log(JSON.stringify({verified:true,newTables:5,newFields:39,totalTables:16,totalFields:132,existingContentPreserved:true,sourceColumnsVerified:true,backup}));
} catch(error) { console.error(error.response?.data?.error?.message??error.message);process.exitCode=1; }
