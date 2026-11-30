import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ANT_WWAN_GROUPS,antWwanColumns,antWwanPoints,antWwanScale} from '../src/lib/ant-wwan-chart-data.ts';

const headers=['Project','Top keepout','Bottom keepout',...ANT_WWAN_GROUPS.flatMap(g=>g.metrics.map(m=>m.title))];
const projects=[{project:'Zulu',launchDate:'2027-01'},{project:'Beta',launchDate:'2026-04'},{project:'Alpha',launchDate:'2026-04'}];
test('WWAN maps all six columns independently, never using Basic Information keepout columns',()=>{
 const columns=antWwanColumns(headers);assert.deepEqual(columns,{project:0,lbTrp:3,lbTis:4,mhbTrp:5,mhbTis:6,uhbTrp:7,uhbTis:8});
 const rows=[['Alpha','100','200','21','-91','22','-92','23','-93']];
 for(const [key,value]of Object.entries({lbTrp:21,lbTis:-91,mhbTrp:22,mhbTis:-92,uhbTrp:23,uhbTis:-93}))assert.equal(antWwanPoints(headers,rows,projects,key)[0].value,value);
 assert.equal(antWwanColumns(['Project',' LB Average\nTRP ']).lbTrp,1);
 assert.deepEqual(antWwanPoints(['Project','Top keepout'],[['Alpha','12']],projects,'lbTrp'),[]);
});
test('WWAN keeps signed values and zero, skips blanks and nonnumeric text and sorts by launch date then name',()=>{
 const rows=[['Zulu','1','2','25','-95'],['Beta','1','2','0','−92.5'],['Alpha','1','2','24.5','-93'],['Unknown','1','2','23','-94'],['Blank','1','2','',''],['Invalid','1','2','N/A','-'],['Overflow','1','2','9'.repeat(400),'text']];
 assert.deepEqual(antWwanPoints(headers,rows,projects,'lbTrp').map(p=>[p.project,p.value]),[['Alpha',24.5],['Beta',0],['Zulu',25],['Unknown',23]]);
 assert.equal(antWwanPoints(headers,rows,projects,'lbTis').find(p=>p.project==='Beta').value,-92.5);
 assert.deepEqual(antWwanPoints(['LB Average TRP'],[['12']],projects,'lbTrp'),[]);
});
test('signed bar domains include zero, preserve negative TIS and leave room for numeric labels',()=>{
 for(const values of [[24,26,28],[-91,-96],[-5,10],[0,0],[],[.01,.02]]){
  const scale=antWwanScale(values);assert.ok(scale.min<=0&&scale.max>=0&&scale.max>scale.min);
  assert.ok(values.every(v=>v>=scale.min&&v<=scale.max));assert.ok(scale.ticks.every(Number.isFinite));
  assert.equal(scale.ticks[0],scale.max);assert.equal(scale.ticks.at(-1),scale.min);assert.ok(scale.ticks.includes(0));
  if(Math.max(0,...values)>0)assert.ok(scale.max>Math.max(...values));
  if(Math.min(0,...values)<0)assert.ok(scale.min<Math.min(...values));
 }
});
