import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import ts from 'typescript';
import { ESLint } from 'eslint';
import { calendarDays, parseCalendarDate, shiftCalendarMonth } from '../src/lib/apple-calendar.ts';

test('all React business pages avoid native select and date menus',async()=>{
  const violations=[];
  async function scan(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const path=join(dir,entry.name);
      if(entry.isDirectory()) await scan(path);
      else if(/\.[jt]sx$/.test(path)){
        const source=ts.createSourceFile(path,await readFile(path,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
        function visit(node){
          if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
            const tag=node.tagName.getText(source);
            const type=node.attributes.properties.find(p=>ts.isJsxAttribute(p)&&p.name.getText(source)==='type')?.initializer;
            if(tag==='select'||tag==='input'&&type&&ts.isStringLiteral(type)&&['date','datetime-local','month','week'].includes(type.text)) violations.push(`${path}:${source.getLineAndCharacterOfPosition(node.pos).line+1}`);
            if(tag==='title'||path.endsWith('ScheduleGeneratorChart.tsx')&&node.attributes.properties.some(p=>ts.isJsxAttribute(p)&&p.name.getText(source)==='title')) violations.push(`${path}:${source.getLineAndCharacterOfPosition(node.pos).line+1}: native tooltip`);
          }
          ts.forEachChild(node,visit);
        }
        visit(source);
      }
    }
  }
  await scan('src');assert.deepEqual(violations,[]);
});
test('ESLint rejects native SVG tooltips and chart HTML title fallbacks',async()=>{
  const lint=new ESLint();
  for(const jsx of ['<svg><g><title>Milestone</title></g></svg>','<g title="Milestone" />','<div title="Milestone" />']){
    const [result]=await lint.lintText(`function ScheduleGeneratorChart(){return ${jsx};}`,{filePath:'src/components/ScheduleGeneratorChart.tsx'});
    assert.ok(result.messages.some(m=>m.ruleId==='no-restricted-syntax'),jsx);
  }
  const [result]=await lint.lintText('const view = <ApplePopover open role="tooltip" ariaLabel="Details" />;',{filePath:'src/components/DesignGuardProbe.tsx'});
  assert.equal(result.messages.some(m=>m.ruleId==='no-restricted-syntax'),false);
});
test('ESLint rejects future native controls and accepts the shared components',async()=>{
  const lint=new ESLint();
  for(const jsx of ['<select />','<select><option>Native</option></select>','<input type="date" />','<input type="datetime-local" />','<input type="month" />','<input type="week" />']){
    const [result]=await lint.lintText(`const view = ${jsx};`,{filePath:'src/components/DesignGuardProbe.tsx'});
    assert.ok(result.messages.some(m=>m.ruleId==='no-restricted-syntax'),jsx);
  }
  const [result]=await lint.lintText('const view = <AppleSelect ariaLabel="Example" options={[]} />;',{filePath:'src/components/DesignGuardProbe.tsx'});
  assert.equal(result.messages.some(m=>m.ruleId==='no-restricted-syntax'),false);
});
test('calendar validates actual dates, leap days and Monday-aligned month grids',()=>{
  assert.notEqual(parseCalendarDate('2028-02-29'),null);assert.equal(parseCalendarDate('2027-02-29'),null);assert.equal(parseCalendarDate('2027-02-31'),null);
  assert.equal(parseCalendarDate('2027-13-01'),null);assert.equal(parseCalendarDate('07/09/2027'),null);
  const cells=calendarDays(Date.parse('2028-02-10T00:00:00Z'));
  assert.equal(cells[0],null);assert.equal(cells[1],'2028-02-01');assert.equal(cells.filter(Boolean).length,29);assert.equal(cells.length%7,0);
});
test('calendar month and year navigation clamps days without overflowing',()=>{
  assert.equal(shiftCalendarMonth('2027-01-31',1),'2027-02-28');assert.equal(shiftCalendarMonth('2028-01-31',1),'2028-02-29');
  assert.equal(shiftCalendarMonth('2028-02-29',12),'2029-02-28');assert.equal(shiftCalendarMonth('2027-01-09',-1),'2026-12-09');
});
