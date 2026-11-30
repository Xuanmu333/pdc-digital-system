import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bridgedPath, roundedPath, gapRoute } from '../src/lib/schedule-generator-routing.ts';
const vertical=[{x:50,y:0},{x:50,y:100}];
const horizontal=y=>[{x:0,y},{x:100,y}];
test('vertical crossings get a rightward semicircular bridge while horizontal paths stay straight',()=>{
  const result=bridgedPath(vertical,[horizontal(50)]);
  assert.equal(result.path,'M50,0V44A6,6 0 0 1 50,56V100');
  assert.deepEqual(result.bridges,['M50,44A6,6 0 0 1 50,56']);
  assert.deepEqual(bridgedPath(horizontal(50),[vertical]),{path:'M0,50H100',bridges:[]});
});
test('reversing the arrow preserves endpoints and the same physical side of the crossing',()=>{
  assert.equal(bridgedPath([...vertical].reverse(),[horizontal(50)]).path,'M50,100V56A6,6 0 0 0 50,44V0');
});
test('shared endpoints, parallel lines, hidden/absent routes and corner joins do not get false bridges',()=>{
  for(const routes of [[],[horizontal(0)],[horizontal(100)],[[{x:50,y:50},{x:100,y:50}]],[vertical]]) assert.equal(bridgedPath(vertical,routes).bridges.length,0);
  const corner=[{x:0,y:0},{x:0,y:50},{x:55,y:50},{x:55,y:100}];
  assert.equal(bridgedPath(vertical,[corner]).bridges.length,0);
});
test('multiple crossings deduplicate and keep enough room between arcs and rounded corners',()=>{
  const result=bridgedPath(vertical,[horizontal(35),horizontal(35),horizontal(43),horizontal(80)]);
  assert.equal(result.bridges.length,3);assert.ok(!result.path.includes('NaN'));
  assert.equal(result.bridges[0],'M50,32A3,3 0 0 1 50,38');
  const route=[{x:50,y:0},{x:50,y:50},{x:100,y:50}];
  const path=bridgedPath(route,[horizontal(20)]).path;
  assert.ok(path.includes('A6,6'));assert.ok(path.endsWith('Q50,50 59,50H100'));
  assert.equal(bridgedPath(route,[]).path,roundedPath(route));
});

test('Gap brackets lift actual dates while keeping every straight segment orthogonal at all scales',()=>{
  for(const actualX of [18,99.5,100.5,182])for(const lift of [32,46,60]){
    const por={x:100,y:188},route=gapRoute(por,actualX,lift);
    assert.deepEqual(route[0],{x:100,y:180});
    assert.deepEqual(route.at(-1),{x:actualX,y:188-lift-7});
    for(let i=1;i<route.length;i++)assert.ok(route[i].x===route[i-1].x || route[i].y===route[i-1].y);
    const path=roundedPath(route,4);
    assert.ok(!/[LlCc]/.test(path));assert.ok(!path.includes('NaN'));
    assert.equal(route[1].y,route[2].y); // The bracket rail stays flat for early and late actuals.
  }
});
