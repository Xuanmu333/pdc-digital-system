import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateHeatmapModule, heatmapModules, matchingHeatmapModule, parseHeatmapConfig, heatmapRiskStyle } from '../src/lib/schedule-dashboard.ts';

const options = (labels,hidden=[]) => JSON.stringify({custom:labels.map((label,i)=>({id:'c'+i,label,risk:null})),hidden});
test('each heatmap rejects a copy of an existing visible module, including Camera short and grouped names', () => {
  for (const [sheet, names] of Object.entries({'HW Heatmap':[' ｍｅ '], 'SW Heatmap':['therMal'], 'Camera Heatmap':[' Phone ',' HW·Phone ']})) {
    for (const name of names) assert.equal(duplicateHeatmapModule(sheet,{'Options Config':options([name])}),name);
  }
  assert.equal(duplicateHeatmapModule('SW Heatmap',{'Overall Label':'  New  Name','Options Config':options(['new name'])}),'new name');
  assert.equal(duplicateHeatmapModule('HW Heatmap',{'Options Config':options(['New','NEW'])}),'NEW');
  assert.equal(duplicateHeatmapModule('Camera Heatmap',{'UX · KPI Label':'Phone'}),null);
  assert.equal(duplicateHeatmapModule('SW Heatmap',{'Options Config':options(['ME'])}),null);
});

test('a previously hidden standard module can be identified to restore it without a new ID', () => {
  const record={'Options Config':options([],['ME'])}, config=parseHeatmapConfig(record['Options Config']);
  const hidden=heatmapModules('HW Heatmap',record,config).filter(item=>config.hidden.includes(item.id));
  assert.equal(matchingHeatmapModule(hidden,{label:'me'}).id,'ME');
});

test('unrated is gray, including custom options after save/reload; explicit low stays green', () => {
  for (const risk of [null,'',undefined]) {
    const [item]=parseHeatmapConfig(JSON.stringify({custom:[{id:'c1',label:'A',risk}]})).custom;
    assert.equal(item.risk,null);
    assert.equal(heatmapRiskStyle(item.risk).tint,'#F1F2F4');
  }
  assert.equal(heatmapRiskStyle('low').tint,'#EAF8F0');
});
