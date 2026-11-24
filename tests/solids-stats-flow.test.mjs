import test from 'node:test';
import assert from 'node:assert/strict';
import {fiveNumber,regression,erf,normalCdf,median} from '../lib/diagram/stats.ts';
import {layoutFlow} from '../lib/diagram/flow.ts';
import {project,box,cylinder,cone,pyramid,sphere} from '../lib/diagram/solids.ts';

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
test('five-number summaries and outliers',()=>{
  const f=fiveNumber([70,85,90,85,100]);assert.deepEqual([f.min,f.q1,f.median,f.q3,f.max],[70,77.5,85,95,100]);assert.deepEqual(f.outliers,[]);
  const g=fiveNumber([1,2,3,4,5,6,7,8]);assert.deepEqual([g.q1,g.median,g.q3],[2.5,4.5,6.5]);
  const o=fiveNumber([1,2,2,3,3,3,4,4,50]);assert.deepEqual(o.outliers,[50]);assert.equal(o.whiskerHigh,4);assert.equal(o.max,50);
  assert.equal(median([1,2,3,4]),2.5);assert.deepEqual(fiveNumber([5,5,5]).outliers,[]);
});
test('regression and correlation',()=>{
  const r=regression([[1,2],[2,4],[3,6],[4,8]]);near(r.slope,2);near(r.intercept,0);near(r.r,1);
  const n=regression([[1,8],[2,6],[3,4]]);near(n.slope,-2);near(n.r,-1);near(regression([[1,1],[2,3],[3,2],[4,5]]).r,.8315,1e-3);
  assert.equal(regression([[2,1],[2,5]]),null);near(regression([[1,3],[2,3],[3,3]]).r,0);
});
test('normal distribution',()=>{
  near(erf(0),0,1e-9);near(erf(1),.8427007929,2e-7);near(normalCdf(0),.5,1e-7);near(normalCdf(1)-normalCdf(-1),.6826894921,3e-7);near(normalCdf(1.96)-normalCdf(-1.96),.9500042097,3e-7);near(normalCdf(-3),.0013498980,3e-7);
});
test('flowcharts layer top-down and route loops round the side',()=>{
  const nodes=[{id:'s',label:'Start',kind:'start'},{id:'a',label:'Read n',kind:'step'},{id:'d',label:'n > 0?',kind:'decision'},{id:'y',label:'Subtract 1',kind:'step'},{id:'e',label:'Done',kind:'end'}];
  const edges=[{from:'s',to:'a'},{from:'a',to:'d'},{from:'d',to:'y',label:'yes'},{from:'y',to:'d'},{from:'d',to:'e',label:'no'}];
  const {placed,loops}=layoutFlow(nodes,edges),at=id=>placed.find(p=>p.id===id);
  assert.deepEqual([...loops],[3]);assert.ok(at('s').y>at('a').y&&at('a').y>at('d').y);assert.ok(at('d').y>at('y').y&&at('d').y>at('e').y);
  assert.equal(at('y').y,at('e').y);assert.ok(Math.abs(at('y').x-at('e').x)>=80);assert.equal(at('d').h,58);
  const diamond=layoutFlow([{id:'a',label:'A',kind:'start'},{id:'b',label:'B',kind:'step'},{id:'c',label:'C',kind:'step'},{id:'d',label:'D',kind:'end'}],[{from:'a',to:'b'},{from:'a',to:'c'},{from:'b',to:'d'},{from:'c',to:'d'}]).placed;
  assert.equal(diamond.find(p=>p.id==='d').y,-164);near(diamond.find(p=>p.id==='d').x,(diamond.find(p=>p.id==='b').x+diamond.find(p=>p.id==='c').x)/2,1e-9);
});
test('solids: edge counts, hidden edges and measurement positions',()=>{
  const b=box(4,3,2,true),edges=b.lines.filter(l=>l.role==='edge');
  assert.equal(edges.length,12);assert.equal(edges.filter(l=>l.dashed).length,3);assert.equal(b.lines.filter(l=>l.role==='diagonal').length,1);assert.equal(b.faces.length,3);
  assert.deepEqual(b.lines.find(l=>l.role==='diagonal').a,project(0,0,0));assert.deepEqual(b.lines.find(l=>l.role==='diagonal').b,project(4,3,2));
  assert.deepEqual(Object.keys(b.labels).sort(),['depth','diagonal','height','width']);
  const front=b.lines.slice(0,4);assert.deepEqual(front[0].a,[0,0]);assert.deepEqual(front[0].b,[4,0]);assert.deepEqual(front[1].b,[4,2]);
  assert.equal(box(1,1,1,false).lines.filter(l=>l.role==='diagonal').length,0);
  const c=cylinder(2,5,true);assert.equal(c.loops.length,3);assert.equal(c.loops.filter(l=>l.dashed).length,1);assert.equal(c.lines.filter(l=>l.role==='axis').length,1);
  const top=c.loops[0].pts;near(Math.min(...top.map(p=>p[0])),c.lines[0].a[0],1e-9);near(Math.max(...top.map(p=>p[0])),c.lines[1].a[0],1e-9);
  for(const p of c.loops[1].pts)assert.ok(p[1]<=1e-9);for(const p of c.loops[2].pts)assert.ok(p[1]>=-1e-9);
  const k=cone(3,4,false);assert.equal(k.lines.filter(l=>l.role==='edge').length,2);assert.deepEqual(k.lines[0].a,project(0,0,4));assert.ok('slant' in k.labels);assert.equal(k.lines.filter(l=>l.role==='axis').length,0);
  const p=pyramid(4,4,3,true);assert.equal(p.lines.filter(l=>l.role==='edge').length,8);assert.equal(p.lines.filter(l=>l.dashed&&l.role==='edge').length,3);assert.deepEqual(p.lines.find(l=>l.role==='axis').a,project(2,2,3));
  const s=sphere(2);assert.equal(s.loops.length,3);assert.equal(s.loops.filter(l=>l.dashed).length,1);for(const pt of s.loops[0].pts)near(Math.hypot(...pt),2,1e-9);
});
