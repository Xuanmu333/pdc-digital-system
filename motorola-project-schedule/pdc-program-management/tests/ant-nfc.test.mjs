import assert from 'node:assert/strict';
import test from 'node:test';
import {NFC_NUMERIC_HEADERS,changeNfcCell,nfcFields,nfcRowError,inferNfcShape,initialNfcShape,nfcChangesError,nfcColumns,nfcValueError,parseNfcMeasurement} from '../src/lib/ant-nfc.ts';

test('structured NFC fields accept only shape-specific positive numbers and keep C-shaped dimensions',()=>{
 const headers=['Project','NFC Shape',...Object.values(NFC_NUMERIC_HEADERS)];
 for(const row of [['C','Circle','55','','',''],['R','Rectangle','','25','33',''],['I','Irregular','','','','750'],['C','C-shaped','','25','33',''],['Empty','','','','','']])assert.equal(nfcRowError(headers,row),null);
 for(const value of ['D=55','55mm','25*33','0','-1','NaN','Infinity','=A1','9'.repeat(400)])assert.ok(nfcRowError(headers,['C','Circle',value,'','','']));
 assert.ok(nfcRowError(headers,['I','Irregular','','25','33','']));
 assert.deepEqual(nfcFields('C-shaped'),['length','width']);
 assert.deepEqual(changeNfcCell(headers,['R','Rectangle','','25','33',''],1,'C-shaped'),['R','C-shaped','','25','33','']);
 assert.deepEqual(changeNfcCell(headers,['R','Rectangle','','25','33',''],1,'Circle'),['R','Circle','','','','']);
 assert.ok(nfcChangesError(headers,[['C','Circle','55','','','']],[{row:0,column:1,value:'Irregular'}]));
 assert.equal(nfcChangesError(headers,[['C','Circle','55','','','']],[{row:0,column:1,value:'Irregular'},{row:0,column:2,value:''},{row:0,column:5,value:'750'}]),null);
});

test('NFC measurements distinguish dimensions, diameter and explicit total area',()=>{
 assert.deepEqual(parseNfcMeasurement(' 25 × 33.5 '),{kind:'dimensions',x:25,y:33.5});
 assert.deepEqual(parseNfcMeasurement('D=55'),{kind:'diameter',diameter:55});
 assert.deepEqual(parseNfcMeasurement('750mm²'),{kind:'area',area:750,unit:'mm²'});
 assert.deepEqual(parseNfcMeasurement('7.5 cm^2'),{kind:'area',area:7.5,unit:'cm²'});
 for(const text of ['','55','25*33mm','D=55mm','0*20','-2*3','NaNmm²','0mm²','75mm','1*2*3','=A1','9'.repeat(400)+'mm²'])assert.equal(parseNfcMeasurement(text),null,text);
 assert.equal(inferNfcShape('25*33'),'Rectangle','Data owner approved provisional Rectangle for legacy X*Y');
 assert.equal(inferNfcShape('D=55'),'Circle');assert.equal(inferNfcShape('750mm²'),'Irregular');
 assert.equal(inferNfcShape(''),'');assert.equal(inferNfcShape('unknown'),'');
});
test('NFC validates four shape rules only on save, allowing blank values',()=>{
 for(const [shape,value]of [['Rectangle','25*33'],['Circle','D=55'],['Irregular','750mm²'],['Irregular','7.5cm2'],['Irregular','0.001m²'],['C-shaped','25*33'],['',''],['Rectangle',''],['Circle',''],['Irregular',''],['C-shaped','']])assert.equal(nfcValueError(shape,value),null,shape+value);
 for(const [shape,value]of [['','25*33'],['Circle','25*33'],['Rectangle','D=55'],['Rectangle','750mm²'],['Irregular','750'],['Irregular','25*33'],['C-shaped','D=55'],['C-shaped','750mm²'],['Unknown','25*33'],['Rectangle','25*33mm']])assert.ok(nfcValueError(shape,value),shape+value);
});
test('initial classification splits legacy Regular and preserves manually confirmed shapes',()=>{
 assert.equal(initialNfcShape('Regular','D=55'),'Circle');
 assert.equal(initialNfcShape('Regular','25*33'),'Rectangle');
 assert.equal(initialNfcShape('','25*33'),'Rectangle');
 assert.equal(initialNfcShape('','750mm²'),'Irregular');
 assert.equal(initialNfcShape('',''),'');
 assert.equal(initialNfcShape('C-shaped','25*33'),'C-shaped');
 assert.equal(initialNfcShape('Circle','25*33'),'Circle','Retain explicit incompatible choice so validation exposes the conflict');
});
test('NFC validation preserves untouched legacy rows, but rejects changed ambiguous or incompatible values',()=>{
 const headers=['Project','NFC Size (X*Y or D=x, mm)','NFC Shape'];
 const rows=[['Old','25*33',''],['Circle','D=55','Circle'],['Area','750mm²','Irregular']];
 assert.deepEqual(nfcColumns(headers),{size:1,shape:2});
 assert.equal(nfcChangesError(headers,rows,[{row:0,column:0,value:'Renamed'}]),null);
 assert.ok(nfcChangesError(headers,rows,[{row:0,column:1,value:'25*34'}]).includes('Row 2'));
 assert.equal(nfcChangesError(headers,rows,[{row:0,column:2,value:'C-shaped'}]),null);
 assert.ok(nfcChangesError(headers,rows,[{row:1,column:2,value:'C-shaped'}]));
 assert.equal(nfcChangesError(headers,rows,[{row:1,column:2,value:'C-shaped'},{row:1,column:1,value:'30*40'}]),null);
 assert.equal(nfcChangesError(headers,rows,[{row:0,column:1,value:''}]),null);
 assert.ok(nfcChangesError(headers,rows,[{row:2,column:1,value:'750'}]));
});
