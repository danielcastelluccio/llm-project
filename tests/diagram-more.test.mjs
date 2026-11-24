import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseDiagramSpec} from '../lib/diagram/spec.ts';
import {buildScene,initialState,sceneBounds,dragPoint,describeScene} from '../lib/diagram/scene.ts';
import {RichContent} from '../components/MathText.tsx';

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const nearPt=(p,q,eps=1e-6)=>{assert.ok(p,'missing point');near(p[0],q[0],eps);near(p[1],q[1],eps);};
const make=(over={})=>JSON.stringify({caption:'A diagram.',elements:[{id:'A',point:[0,0]}],...over});
const build=(over,state)=>{const spec=parseDiagramSpec(make(over));return {spec,scene:buildScene(spec,state??initialState(spec),1)};};
const texts=scene=>scene.prims.filter(p=>p.k==='text').map(p=>p.text);
const area=pts=>Math.abs(pts.reduce((n,p,i)=>{const q=pts[(i+1)%pts.length];return n+p[0]*q[1]-q[0]*p[1];},0))/2;
const dots=scene=>scene.prims.filter(p=>p.k==='dot').map(p=>p.at);

test('a shaded region fills exactly the area between two curves',()=>{
  const {scene}=build({elements:[{region:{between:['x','x^2'],from:0,to:1},label:'area'}]});
  const poly=scene.prims.find(p=>p.k==='poly');near(area(poly.pts),1/6,1e-4);assert.equal(poly.close,true);assert.ok(texts(scene).includes('area'));
  const flat=build({elements:[{region:{between:['sin(x)',0],from:0,to:'p'}}],params:[{name:'p',value:3.141592653589793,min:1,max:6}]}).scene.prims.find(p=>p.k==='poly');
  near(area(flat.pts),2,1e-3);
  assert.equal(build({elements:[{region:{between:['sqrt(x)',0],from:-4,to:-1}}]}).scene.prims.length,0);
});
test('vectors: single arrows, tip-to-tail sums and parallelograms',()=>{
  const one=build({elements:[{vector:[3,4],from:[1,1],label:'v'}]}).scene.prims.find(p=>p.k==='line');
  assert.deepEqual([one.a,one.b,one.arrow],[[1,1],[4,5],'end']);
  const chain=build({elements:[{vectorsum:{vectors:[[2,1],[1,3],[-1,1]],labels:['u','v','w'],sum:'u+v+w'}}]}).scene;
  const arrows=chain.prims.filter(p=>p.k==='line');assert.equal(arrows.length,4);assert.deepEqual(arrows[1].a,[2,1]);assert.deepEqual(arrows[2].a,[3,4]);
  assert.deepEqual(arrows[3].b,[2,5]);assert.deepEqual(texts(chain),['u','v','w','u+v+w']);
  const para=build({elements:[{vectorsum:{vectors:[[4,0],[1,3]],parallelogram:true,sum:'u+v'}}]}).scene.prims.filter(p=>p.k==='line');
  assert.equal(para.length,5);assert.equal(para.filter(p=>p.dashed).length,2);assert.deepEqual(para[4].b,[5,3]);
  assert.equal(build({params:[{name:'a',value:2,min:0,max:5}],elements:[{vectorsum:{vectors:[['a',0],[0,'a']]}}]}).scene.prims.at(-1).b[0],2);
});
test('transformations draw the image beside the pre-image',()=>{
  const tri=[[1,1],[3,1],[1,4]],shape=tri.map(p=>p),names=['A','B','C'];
  const image=(extra,state)=>{const {scene}=build({elements:[{transform:{shape,names,...extra}}]},state);const polys=scene.prims.filter(p=>p.k==='poly');return {scene,pre:polys[0],img:polys[1]};};
  let r=image({kind:'reflect',axis:'y'});assert.deepEqual(r.img.pts,[[-1,1],[-3,1],[-1,4]]);assert.equal(r.pre.dashed,true);assert.ok(texts(r.scene).includes('A′')&&texts(r.scene).includes('C′'));
  assert.ok(r.scene.prims.some(p=>p.k==='line'&&p.infinite));
  r=image({kind:'reflect',axis:'x'});assert.deepEqual(r.img.pts,[[1,-1],[3,-1],[1,-4]]);
  r=image({kind:'rotate',center:[0,0],angle:90});nearPt(r.img.pts[0],[-1,1]);nearPt(r.img.pts[1],[-1,3]);nearPt(r.img.pts[2],[-4,1]);
  r=image({kind:'dilate',center:[0,0],factor:2});assert.deepEqual(r.img.pts,[[2,2],[6,2],[2,8]]);near(area(r.img.pts),4*area(r.pre.pts));
  r=image({kind:'translate',by:[-5,2]});assert.deepEqual(r.img.pts,[[-4,3],[-2,3],[-4,6]]);
  const diag=build({elements:[{id:'P',point:[0,0]},{id:'Q',point:[1,1]},{transform:{shape,kind:'reflect',axis:['P','Q']}}]}).scene.prims.filter(p=>p.k==='poly');
  nearPt(diag[1].pts[0],[1,1]);nearPt(diag[1].pts[1],[1,3]);nearPt(diag[1].pts[2],[4,1]);
  for(const bad of [{kind:'reflect'},{kind:'rotate',angle:5},{kind:'dilate',center:[0,0]},{kind:'translate'},{kind:'shear'},{kind:'reflect',axis:'z'}])assert.throws(()=>parseDiagramSpec(make({elements:[{transform:{shape,...bad}}]})),JSON.stringify(bad));
});
test('constructed points are computed from the points they depend on',()=>{
  const over={elements:[
    {id:'A',point:[0,0],label:'A',drag:'free'},{id:'B',point:[6,0]},{id:'C',point:[0,8]},
    {id:'M',midpoint:['B','C'],label:'M'},{id:'F',foot:['A','B','C']},{id:'T',along:['A','B',0.25]},
    {id:'R',rotated:['B','A',90]},{id:'X',reflected:['B','A','C']},
    {id:'G',center:['A','B','C']},{id:'O',center:['A','B','C'],kind:'circumcenter'},{id:'I',center:['A','B','C'],kind:'incenter'},{id:'H',center:['A','B','C'],kind:'orthocenter'},
    {segment:['A','M'],label:'{len A M}'}]};
  const {spec,scene}=build(over);const d=dots(scene);
  nearPt(d[3],[3,4]);nearPt(d[4],[3.84,2.88]);nearPt(d[5],[1.5,0]);nearPt(d[6],[0,6]);nearPt(d[7],[-6,0]);nearPt(d[8],[2,8/3]);nearPt(d[9],[3,4]);nearPt(d[10],[2,2]);nearPt(d[11],[0,0]);
  assert.ok(texts(scene).includes('5'));
  const moved=dragPoint(spec,initialState(spec),scene.handles[0],[2,2]),after=dots(buildScene(spec,moved,1));
  nearPt(after[5],[2+(6-2)*.25,2-2*.25]);assert.ok(texts(buildScene(spec,moved,1)).includes('2.24'));
});
test('intersections of lines and circles',()=>{
  const lc=build({elements:[{id:'O',point:[0,0]},{id:'P',point:[-8,1]},{id:'Q',point:[8,1]},{id:'c',circle:['O',5]},{id:'l',line:['P','Q']},{id:'S',intersect:['l','c']},{id:'T',intersect:['c','l'],index:1}]}).scene;
  const d=dots(lc);nearPt(d.at(-2),[-Math.sqrt(24),1]);nearPt(d.at(-1),[Math.sqrt(24),1]);
  const cc=build({elements:[{id:'A',point:[0,0]},{id:'B',point:[6,0]},{id:'a',circle:['A',5]},{id:'b',circle:['B',5]},{id:'X',intersect:['a','b']},{id:'Y',intersect:['a','b'],index:1}]}).scene;
  nearPt(dots(cc).at(-2),[3,-4]);nearPt(dots(cc).at(-1),[3,4]);
  const ll=build({elements:[{id:'A',point:[0,0]},{id:'B',point:[4,4]},{id:'C',point:[0,4]},{id:'D',point:[4,0]},{id:'p',segment:['A','B']},{id:'q',segment:['C','D']},{id:'X',intersect:['p','q'],label:'X'}]}).scene;
  nearPt(dots(ll).at(-1),[2,2]);
  const none=build({elements:[{id:'A',point:[0,0]},{id:'B',point:[1,0]},{id:'p',line:['A','B']},{id:'C',point:[0,1]},{id:'D',point:[1,1]},{id:'q',line:['C','D']},{id:'X',intersect:['p','q'],label:'X'},{text:'{len A X}',at:'A'}]}).scene;
  assert.equal(dots(none).length,4);assert.ok(texts(none).includes('?'));
});
test('construction mistakes are rejected',()=>{
  const A={id:'A',point:[0,0]},B={id:'B',point:[1,0]},C={id:'C',point:[0,1]};
  for(const elements of [
    [A,B,{midpoint:['A','B']}],// no id
    [A,{id:'M',midpoint:['A','Z']}],// unknown point
    [A,B,{id:'M',midpoint:['A','N']},{id:'N',midpoint:['A','B']}],// uses a later construction
    [A,B,{id:'X',intersect:['s','t']}],// nothing to intersect
    [A,B,{id:'s',segment:['A','B']},{id:'X',intersect:['s','A']}],// not a line or circle
    [A,B,{id:'X',intersect:['p','q']},{id:'p',segment:['A','B']},{id:'q',segment:['B','A']}],// before its objects
    [A,B,{id:'M',midpoint:['A','B']},{id:'M',point:[2,2]}],// duplicate id
    [A,B,C,{id:'G',center:['A','B','C'],kind:'median'}],[A,B,{id:'X',along:['A','B','t']}],
    [A,B,{id:'s',segment:['A','B']},{id:'X',intersect:['s','s'],index:2}]])
    assert.throws(()=>parseDiagramSpec(make({elements})),JSON.stringify(elements).slice(0,70));
  const ok=parseDiagramSpec(make({elements:[A,B,C,{id:'M',midpoint:['A','B']},{id:'N',midpoint:['M','C']},{segment:['N','M']}]}));assert.equal(ok.elements.length,6);
});
test('lines run off the canvas without stretching the view',()=>{
  const spec=parseDiagramSpec(make({elements:[{id:'A',point:[0,0]},{id:'B',point:[2,1]},{line:['A','B']}]}));
  const {bounds}=sceneBounds(spec);assert.ok(bounds.x1<=2.001&&bounds.y1<=1.001);
  assert.ok(buildScene(spec,initialState(spec),1).prims.some(p=>p.k==='line'&&p.infinite));
});
test('Venn diagrams place region text and set names',()=>{
  const two=build({elements:[{venn:{sets:['Dogs','Cats'],regions:{A:'12',B:'8',AB:'5',none:'3'},universe:true}}]}).scene;
  assert.equal(two.prims.filter(p=>p.k==='circle').length,2);for(const t of ['Dogs','Cats','12','8','5','3'])assert.ok(texts(two).includes(t),t);
  const three=build({elements:[{venn:{sets:['A','B','C'],regions:{ABC:'2',AB:'{3+1}'}}}]}).scene;
  assert.equal(three.prims.filter(p=>p.k==='circle').length,3);assert.ok(texts(three).includes('4'));
  for(const bad of [{sets:['A'],regions:{}},{sets:['A','B'],regions:{C:'1'}},{sets:['A','B','C','D'],regions:{}},{sets:['A','B'],regions:{A:''}}])assert.throws(()=>parseDiagramSpec(make({elements:[{venn:bad}]})),JSON.stringify(bad));
});
test('bar charts scale to their largest value and follow sliders',()=>{
  const {scene}=build({params:[{name:'k',value:10,min:0,max:40}],elements:[{bars:{values:[5,'k',20],labels:['a','b','c'],yLabel:'count'}}]});
  const bars=scene.prims.filter(p=>p.k==='poly'&&p.close),h=p=>p.pts[2][1]-p.pts[0][1];
  assert.equal(bars.length,3);near(h(bars[1])/h(bars[2]),.5);near(h(bars[0])/h(bars[2]),.25);for(const t of ['a','b','c','count','20','10','5'])assert.ok(texts(scene).includes(t),t);
  const hist=build({elements:[{bars:{values:[1,2],histogram:true}}]}).scene.prims.filter(p=>p.k==='poly');near(hist[1].pts[0][0],1);near(hist[0].pts[1][0],1);
  assert.equal(build({elements:[{bars:{values:[-1,2]}}]}).scene.prims.length,0);
  assert.throws(()=>parseDiagramSpec(make({elements:[{bars:{values:[1,2],labels:['a']}}]})));
});
test('fraction bars shade the right number of equal parts',()=>{
  const {scene}=build({elements:[{fractionbar:[{parts:4,shaded:3},{parts:8,shaded:6,label:'six eighths'}]}]});
  const cells=scene.prims.filter(p=>p.k==='poly'),filled=cells.filter(c=>c.fill);
  assert.equal(cells.length,12);assert.equal(filled.length,9);assert.ok(texts(scene).includes('3/4')&&texts(scene).includes('six eighths'));
  near(cells[0].pts[1][0]-cells[0].pts[0][0],2);near(cells[4].pts[1][0]-cells[4].pts[0][0],1);
  assert.equal(build({elements:[{fractionbar:[{parts:0,shaded:0}]}]}).scene.prims.length,0);
});
test('Riemann sums converge on the integral as n grows',()=>{
  const sumOf=(n,method='left')=>{const {scene}=build({params:[{name:'n',value:n,min:1,max:200}],elements:[{riemann:{expr:'x^2',from:0,to:1,n:'n',method}}]});return {scene,sum:Number(/sum ≈ (-?[\d.e-]+)/.exec(texts(scene).find(t=>t.includes('sum')))[1])};};
  const a=sumOf(4),b=sumOf(100),c=sumOf(100,'mid'),d=sumOf(100,'right');
  near(a.sum,.219,5e-3);near(b.sum,.328,5e-3);near(c.sum,1/3,1e-3);near(d.sum,.338,5e-3);assert.ok(b.sum<1/3&&d.sum>1/3);
  assert.equal(a.scene.prims.filter(p=>p.k==='poly'&&p.close).length,4);assert.equal(b.scene.prims.filter(p=>p.k==='poly'&&p.close).length,100);
  assert.equal(build({elements:[{riemann:{expr:'x',from:0,to:1,n:500}}]}).scene.prims.length,0);
  assert.throws(()=>parseDiagramSpec(make({params:[{name:'x',value:1,min:0,max:2}],elements:[{riemann:{expr:'x^2',from:0,to:1,n:4}}]})));
});
test('every new element type renders and is described',()=>{
  const all=[{id:'A',point:[0,0],label:'A'},{id:'B',point:[4,0]},{id:'C',point:[0,3]},{id:'M',midpoint:['B','C'],label:'M'},{line:['A','M']},
    {region:{between:['x/4','0'],from:0,to:4}},{vector:[1,1]},{vectorsum:{vectors:[[1,0],[0,1]],parallelogram:true}},{transform:{shape:['A','B','C'],kind:'rotate',center:'A',angle:90,names:['A','B','C']}},
    {venn:{sets:['x','y'],regions:{AB:'1'}}},{bars:{values:[1,2]}},{fractionbar:[{parts:3,shaded:1}]},{riemann:{expr:'x',from:0,to:2,n:4}}];
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'diagram',value:make({elements:all})}]}));
  assert.ok(html.includes('<svg')&&html.includes('<polygon')&&html.includes('<line'));assert.ok(!html.includes('could not be drawn'));
  const {spec,scene}=build({elements:all});assert.match(describeScene(spec,scene,1),/midpoint.*shaded region.*Riemann sum|Riemann sum/);
});

test('draggable points render as focusable handles and live angle labels follow them',()=>{
  const value=make({elements:[{id:'A',point:[0,0],drag:'free'},{id:'B',point:[6,0],drag:'free'},{id:'C',point:[2,5],drag:'free'},{polygon:['A','B','C']},
    {angle:['B','A','C'],label:'{ang B A C:0}°'},{angle:['A','B','C'],label:'{ang A B C:0}°'},{angle:['A','C','B'],label:'{ang A C B:0}°'},
    {text:'sum = {ang B A C}+{ang A B C}+{ang A C B}',at:[3,-1.5]}]});
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'diagram',value}]}));
  assert.equal((html.match(/role="slider"/g)??[]).length,3);assert.ok(html.includes('diagram-handle'));assert.ok(html.includes('Draggable point A'));
  const spec=parseDiagramSpec(value);
  const sum=state=>{const t=buildScene(spec,state,1).texts.filter(x=>x.endsWith('°')).map(x=>parseInt(x));return t.reduce((a,b)=>a+b,0);};
  assert.ok(Math.abs(sum(initialState(spec))-180)<=1.5);
  const handles=buildScene(spec,initialState(spec),1).handles;
  for(const to of [[-3,4],[9,7],[1,-2]]){const moved=dragPoint(spec,initialState(spec),handles[2],to);assert.ok(Math.abs(sum(moved)-180)<=1.5,`${to}`);}
});

import {validateEvaluation,validateInterpretation} from '../lib/work-check/contract.ts';
import {hasContent} from '../lib/tutor/contract.ts';
test('a table or a diagram can be the whole final answer, as for "build a truth table"',()=>{
  const table={type:'table',value:JSON.stringify({header:['P','Q','P and not Q'],rows:[['T','T','F'],['T','F','T'],['F','T','F'],['F','F','F']]})};
  const venn={type:'diagram',value:make({elements:[{venn:{sets:['A','B'],regions:{AB:'1'}}}]})};
  assert.equal(hasContent([table]),true);assert.equal(hasContent([venn]),true);assert.equal(hasContent([{type:'graph',value:'{}'}]),true);
  assert.equal(hasContent([]),false);assert.equal(hasContent([{type:'text',value:'  '},{type:'paragraph_break',value:''},{type:'line_break',value:''}]),false);assert.equal(hasContent([{type:'text',value:'x'}]),true);
  const m=value=>[{type:'display_math',value}],t=value=>[{type:'text',value}];
  const interpretation={status:'ready',problem:t('Build the truth table for P and (not Q).'),steps:[],submitted_answer:[],clarification:[]};
  const response=answer=>({kind:'solution',title:'Truth table',formatted_problem:t('Build the truth table for P and (not Q).'),intro:[],steps:[{content:m('P \\wedge \\neg Q')}],answer,intuition:[],closing:[]});
  const evaluation=answer=>validateEvaluation({interpretation,response:response(answer),review:null});
  for(const visual of [table,venn]){const ok=evaluation([visual]);assert.equal(ok.response.answer.length,1);assert.equal(ok.response.answer[0].type,visual.type);}
  assert.throws(()=>evaluation([]),/complete solution and final answer/);assert.throws(()=>evaluation([{type:'text',value:'  '}]),/complete solution and final answer/);
  assert.throws(()=>evaluation([{type:'table',value:'{"rows":[]}'}]),/complete solution and final answer/);// an invalid table is dropped, leaving no answer
});
