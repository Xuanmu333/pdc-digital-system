import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readIssueDocument,issuePlainText,issueFormatValue,cleanIssueDocument,issueLink,statusBulletDocument} from '../src/lib/issue-rich-text.ts';

test('status bodies convert legacy text, ordered items and deep children to at most three bullet levels without losing text or color',()=>{
 const text=(s)=>({type:'text',text:s,marks:[{type:'textStyle',attrs:{color:'red',fontSize:'30px'}}]});
 const nested=(s,child)=>({type:'orderedList',content:[{type:'listItem',content:[{type:'paragraph',content:[text(s)]},...(child?[child]:[])]}]});
 const doc={type:'doc',content:[{type:'paragraph',content:[text('plain'),{type:'hardBreak'},text('line')]},nested('one',nested('two',nested('three',nested('four'))))]};
 const result=statusBulletDocument(doc);
 assert.equal(issuePlainText(result),issuePlainText(doc));
 const roots=result.content[0].content;assert.equal(roots.length,3);
 const thirds=roots[2].content[1].content[0].content[1].content;
 assert.deepEqual(thirds.map(x=>x.content[0].content[0].text),['three','four']);
 assert.deepEqual(thirds[1].content[0].content[0].marks,[{type:'textStyle',attrs:{color:'red'}}]);
 assert.deepEqual(result,statusBulletDocument(result));
 assert.doesNotMatch(JSON.stringify(result),/fontSize|orderedList|hardBreak/);
});
import {ISSUE_FIELDS,SCHEDULE_TABLES} from '../src/lib/schedule-dashboard.ts';

test('existing text, box-wide formatting and Markdown links migrate without changing their stored source',()=>{
 const text='Alpha [review](https://example.test/review)\n下一步',format=JSON.stringify({color:'#B42318',size:18,bold:true});
 const doc=readIssueDocument(text,format);
 assert.equal(issuePlainText(doc),'Alpha review\n下一步');assert.equal(doc.content.length,2);
 const link=doc.content[0].content.find(node=>node.text==='review');
 assert.deepEqual(link.marks.find(mark=>mark.type==='link').attrs,{href:'https://example.test/review'});
 for(const paragraph of doc.content)for(const run of paragraph.content){assert.ok(run.marks.some(mark=>mark.type==='bold'));assert.deepEqual(run.marks.find(mark=>mark.type==='textStyle').attrs,{color:'#B42318',fontSize:'18px'});}
 const value=issuePlainText(doc),saved=issueFormatValue(doc);assert.deepEqual(readIssueDocument(value,saved),doc);
 assert.equal(text,'Alpha [review](https://example.test/review)\n下一步');assert.equal(format,JSON.stringify({color:'#B42318',size:18,bold:true}));
});
test('inline formatting and paragraph lists round trip through existing text and Format cells',()=>{
 const doc={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Alpha '},{type:'text',text:'Beta',marks:[{type:'bold'},{type:'textStyle',attrs:{color:'#DC2626',fontSize:'22px'}}]}]},{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Bullet'}]}]}]},{type:'orderedList',attrs:{start:3},content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Numbered'}]}]}]}]};
 const text=issuePlainText(doc);assert.equal(text,'Alpha Beta\nBullet\nNumbered');
 const decoded=readIssueDocument(text,issueFormatValue(doc));assert.deepEqual(decoded,doc);
 for(const [sheet,fields] of Object.entries(ISSUE_FIELDS))for(const field of fields){assert.ok(SCHEDULE_TABLES[sheet].includes(field));assert.ok(SCHEDULE_TABLES[sheet].includes(`${field} Format`));assert.deepEqual(readIssueDocument(text,issueFormatValue(decoded)),doc);}
});
test('external plain-text changes remain visible even when the saved document is older',()=>{
 const old=readIssueDocument('Old','');assert.equal(issuePlainText(readIssueDocument('New',issueFormatValue(old))),'New');
 for(const format of ['', 'invalid JSON', JSON.stringify({size:999,color:'url(javascript:alert(1))'})])assert.equal(issuePlainText(readIssueDocument('Text',format)),'Text');
});
test('legacy Sheets cells trimmed at the edges still use their matching rich document',()=>{
 const doc={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'  Important',marks:[{type:'bold'},{type:'textStyle',attrs:{color:'#DC2626'}}]}]},{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Action',marks:[{type:'bold'}]}]}]}]},{type:'paragraph'}]};
 assert.deepEqual(readIssueDocument(issuePlainText(doc).trim(),issueFormatValue(doc)),doc);
});
test('stored content accepts only supported styles and safe links; arbitrary HTML remains plain text',()=>{
 const unsafe={type:'doc',content:[{type:'script',content:[{type:'text',text:'injected'}]},{type:'paragraph',attrs:{onclick:'alert(1)'},content:[{type:'text',text:'<img src=x onerror=alert(1)>',marks:[{type:'link',attrs:{href:'javascript:alert(1)'}},{type:'textStyle',attrs:{color:'url(javascript:alert(1))',fontSize:'999px',onclick:'alert(1)'}}]}]}]};
 const doc=cleanIssueDocument(unsafe);assert.equal(issuePlainText(doc),'<img src=x onerror=alert(1)>');assert.equal(doc.content[0].content[0].marks,undefined);
 for(const href of ['javascript:alert(1)','data:text/html,test','https://test.invalid/\nscript'])assert.equal(issueLink(href),null);
 assert.equal(issueLink('example.test'),'https://example.test');assert.equal(issueLink('mailto:person@example.test'),'mailto:person@example.test');
});
