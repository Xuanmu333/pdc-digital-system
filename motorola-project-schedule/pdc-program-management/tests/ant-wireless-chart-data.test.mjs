import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ANT_WIRELESS_GROUPS} from '../src/lib/ant-wireless-chart-data.ts';
import {antPerformancePoints} from '../src/lib/ant-wwan-chart-data.ts';

const metrics=ANT_WIRELESS_GROUPS.flatMap(group=>group.metrics);
test('WLAN/GPS maps all five requested columns independently from WWAN and keepout',()=>{
 const names=['WiFi2.4G Average 11b, 11M TRP','WiFi2.4G Average 11b, 11M TIS','WiFi5G Average 11a, 6M TRP','WiFi5G Average 11a, 6M TIS','GPS only L1'];
 assert.deepEqual(ANT_WIRELESS_GROUPS.map(group=>[group.title,group.metrics.length]),[['Wifi 2.4G',2],['Wifi 5G',2],['GPS only L1',1]]);
 assert.deepEqual(metrics.map(metric=>metric.title),names);
 const headers=['Project','Top keepout','LB Average TRP',...names],values=[21,-91,25,-95,42.5];
 for(const [i,metric]of metrics.entries())assert.equal(antPerformancePoints(headers,[['Alpha','999','888',...values.map(String)]],[],metric.title)[0].value,values[i]);
});
test('wireless values preserve negatives and zero, ignore empty values and sort by roadmap date then name',()=>{
 const headers=['Project',' WiFi2.4G Average\n11b, 11M TIS ','GPS only L1'];
 const rows=[['Zulu','−94.5','42'],['Beta','-93','0'],['Alpha','-92','41'],['Unknown','-91','43'],['Blank','',''],['Invalid','N/A','--']];
 const projects=[{project:'Zulu',launchDate:'2027-01'},{project:'Alpha',launchDate:'2026-01'},{project:'Beta',launchDate:'2026-01'}];
 assert.deepEqual(antPerformancePoints(headers,rows,projects,metrics[1].title).map(point=>[point.project,point.value]),[['Alpha',-92],['Beta',-93],['Zulu',-94.5],['Unknown',-91]]);
 assert.equal(antPerformancePoints(headers,rows,projects,'GPS only L1').find(point=>point.project==='Beta').value,0);
 assert.deepEqual(antPerformancePoints(['Project'],[['Alpha']],projects,metrics[0].title),[]);
 assert.deepEqual(antPerformancePoints(['GPS only L1'],[['42']],projects,'GPS only L1'),[]);
});
