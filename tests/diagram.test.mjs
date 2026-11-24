import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseDiagramSpec} from '../lib/diagram/spec.ts';
import {buildScene,initialState,sceneBounds,dragPoint,describeScene} from '../lib/diagram/scene.ts';
import {validateContent,plainText} from '../lib/tutor/contract.ts';
import {RichContent} from '../components/MathText.tsx';

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const make=(over={})=>JSON.stringify({caption:'A diagram.',elements:[{id:'A',point:[0,0],label:'A'}],...over});
const build=(over,state,stage=1)=>{const spec=parseDiagramSpec(make(over));return {spec,scene:buildScene(spec,state??initialState(spec),stage)};};
const triangle=()=>({elements:[
  {id:'A',point:[0,0],label:'A'},{id:'B',point:[6,0],label:'B'},{id:'C',point:[6,8],label:'C'},
  {segment:['A','B'],label:'{len A B}'},{segment:['B','C'],label:'{len B C}'},{segment:['A','C'],label:'c = {len A C}'},
  {rightangle:['A','B','C']},{angle:['B','A','C'],label:'{ang B A C:1}°'}]});
const texts=scene=>scene.prims.filter(p=>p.k==='text').map(p=>p.text);

test('a valid scene parses and measures itself from its points',()=>{
  const {scene}=build(triangle());
  assert.deepEqual(texts(scene).slice(0,3),['A','B','C']);
  assert.ok(texts(scene).includes('6'));assert.ok(texts(scene).includes('8'));assert.ok(texts(scene).includes('c = 10'));assert.ok(texts(scene).includes('53.1°'));
  assert.equal(scene.prims.filter(p=>p.k==='line').length,3);
});
test('specs are validated strictly',()=>{
  const bad=[
    '{"elements":[{"point":[0,0]}]}',// no caption
    make({elements:[]}),make({extra:1}),make({elements:[{point:[0,0],segment:['A','B']}]}),make({elements:[{label:'x'}]}),
    make({elements:[{point:[0,0],bogus:1}]}),make({elements:[{point:[0,0],color:'chartreuse'}]}),
    make({elements:[{id:'A',point:[0,0]},{segment:['A','Z']}]}),make({elements:[{id:'A',point:[0,0]},{id:'S',segment:['A',[1,1]]},{segment:['A','S']}]}),
    make({elements:[{id:'A',point:[0,0]},{id:'A',point:[1,1]}]}),make({elements:[{point:[0,0],drag:'free'}]}),make({elements:[{point:[0,0],drag:'sideways',id:'A'}]}),
    make({elements:[{point:[0,0],stage:2}]}),make({stages:[{title:'one'}],elements:[{point:[0,0],stage:2}]}),make({stages:[{title:'a'},{title:'b'}],elements:[{point:[0,0],stage:2,until:1}]}),
    make({elements:[{point:['q',0]}]}),make({elements:[{point:[0,'alert(1)']}]}),make({let:{a:'b*2'},elements:[{point:[0,0]}]}),make({let:{ab:'1'},elements:[{point:[0,0]}]}),
    make({params:[{name:'a',value:1,min:0,max:2}],let:{a:'1'},elements:[{point:[0,0]}]}),
    make({params:[{name:'x',value:1,min:0,max:2}],elements:[{curve:'x^2'}]}),
    make({elements:Array.from({length:41},(_,i)=>({point:[i,0]}))}),
    make({elements:[{tree:{label:'r',children:Array.from({length:6},()=>({label:'a',children:Array.from({length:6},()=>({label:'b'}))}))}}]}),
    make({elements:[{table:{header:['a','b'],rows:[['1']]}}]}),make({elements:[{table:{rows:[]}}]}),make({elements:[{text:'hi'}]}),make({elements:[{polygon:['A','B']}]}),
    make({elements:[{axes:{range:[1,0,0,1]}}]}),make({elements:[{numberline:{range:[0,1],marks:[{at:0,style:'star'}]}}]}),
    make({elements:[{unitcircle:{angle:'t',show:['sec']}}]}),'x'.repeat(8000),'not json'];
  bad.forEach((b,i)=>assert.throws(()=>parseDiagramSpec(b),`case ${i}: ${b.slice(0,80)}`));
});
test('numbers are expressions of sliders and let values',()=>{
  const spec={params:[{name:'a',value:3,min:1,max:5},{name:'b',value:4,min:1,max:5}],let:{c:'sqrt(a^2+b^2)'},elements:[{id:'P',point:[0,0]},{id:'Q',point:['a','b']},{segment:['P','Q'],label:'{c} vs {len P Q} vs {a*b:0}'}]};
  assert.ok(texts(build(spec).scene).includes('5 vs 5 vs 12'));
  const moved={...initialState(parseDiagramSpec(make(spec)))};moved.values={a:6,b:8};
  assert.ok(texts(build(spec,moved).scene).includes('10 vs 10 vs 48'));
  assert.ok(texts(build({...spec,elements:[{text:'{zz}',at:[0,0]}]}).scene).includes('?'));
});
test('stages show elements from their stage until theirs, and unstaged elements always',()=>{
  const over={stages:[{title:'One'},{title:'Two'},{title:'Three'}],elements:[{id:'A',point:[0,0],label:'always'},{text:'later',at:[1,1],stage:2},{text:'brief',at:[2,2],stage:2,until:2},{text:'last',at:[3,3],stage:3}]};
  assert.deepEqual(texts(build(over,undefined,1).scene),['always']);
  assert.deepEqual(texts(build(over,undefined,2).scene),['always','later','brief']);
  assert.deepEqual(texts(build(over,undefined,3).scene),['always','later','last']);
  assert.equal(texts(buildScene(parseDiagramSpec(make(over)),initialState(parseDiagramSpec(make(over))),null)).length,0===1?0:4);
});
test('dragging a point moves what is attached; slider-bound coordinates move the slider',()=>{
  const over={params:[{name:'r',value:3,min:1,max:6}],elements:[{id:'O',point:[0,0]},{id:'P',point:['r',2],drag:'free'},{id:'Q',point:[1,1],drag:'x'},{segment:['O','P'],label:'{len O P:2}'}]};
  const {spec,scene}=build(over);
  assert.deepEqual(scene.handles.map(h=>[h.id,h.mode,h.bindX,h.bindY]),[['P','free','r',undefined],['Q','x',undefined,undefined]]);
  let state=dragPoint(spec,initialState(spec),scene.handles[0],[10,5]);
  assert.equal(state.values.r,6);assert.equal(state.drags.P.y,5);
  assert.ok(texts(buildScene(spec,state,1)).includes('7.81'));
  state=dragPoint(spec,state,scene.handles[0],[0,5]);assert.equal(state.values.r,1);
  state=dragPoint(spec,initialState(spec),scene.handles[1],[4,9]);assert.equal(state.drags.Q.x,4);assert.equal(state.drags.Q.y,undefined);
  const q=buildScene(spec,state,1).prims.filter(p=>p.k==='dot');near(q[2].at[0],4);near(q[2].at[1],1);
});
test('a tree lays itself out: leaves evenly spaced, parents centred',()=>{
  const tree={label:'Start',children:[{label:'H',edge:'1/2',children:[{label:'H'},{label:'T'}]},{label:'T',edge:'1/2',children:[{label:'H'},{label:'T'}]}]};
  const {scene}=build({elements:[{tree}]});
  const at=label=>scene.prims.filter(p=>p.k==='text'&&p.text===label).map(p=>p.at);
  assert.equal(scene.layout,true);assert.equal(scene.prims.filter(p=>p.k==='line').length,6);assert.equal(texts(scene).length,9);
  assert.deepEqual(at('Start'),[[0,-66]]);near(at('H')[0][1],-22);near(at('T')[1][1],-110);near(at('H')[0][0],130);near(at('H')[1][0],260);
  const down=build({elements:[{tree,direction:'down'}]}).scene.prims.filter(p=>p.k==='text'&&p.text==='Start')[0].at;assert.equal(down[1],0);near(down[0],(0+70*3)/2);
});
test('tables, rows and truth tables are ordinary content now, not diagram elements',()=>{
  for(const element of [{table:{header:['x'],rows:[['1']]}},{row:{items:['a','b']}},{truthtable:{vars:['P'],columns:[{label:'not P',expr:'1-P'}]}}])
    assert.throws(()=>parseDiagramSpec(make({elements:[element]})),JSON.stringify(element));
});
test('number lines draw intervals with open and closed ends and infinite arrows',()=>{
  const {scene}=build({elements:[{numberline:{range:[-6,6],marks:[{at:0,label:'0',style:'closed'}],intervals:[{from:null,to:-2,toOpen:true},{from:2,to:5,fromOpen:true}]}}]});
  const dots=scene.prims.filter(p=>p.k==='dot');
  assert.deepEqual(dots.map(d=>[d.at[0],d.open]),[[-2,true],[2,true],[5,false],[0,false]]);
  assert.ok(scene.prims.some(p=>p.k==='line'&&p.arrow==='end'));assert.ok(texts(scene).includes('-6')&&texts(scene).includes('0'));
});
test('area models size their cells from the sliders',()=>{
  const {scene}=build({params:[{name:'s',value:3,min:1,max:5}],elements:[{areamodel:{cols:[{size:4,label:'x'},{size:'s',label:'3'}],rows:[{size:4,label:'x'},{size:'s',label:'3'}]}}]});
  const cells=scene.prims.filter(p=>p.k==='poly'),area=pts=>Math.abs((pts[2][0]-pts[0][0])*(pts[2][1]-pts[0][1]));
  assert.deepEqual(cells.map(c=>area(c.pts)),[16,12,12,9]);assert.ok(texts(scene).includes('x\\cdot x')&&texts(scene).includes('3\\cdot 3'));
});
test('a balance tilts towards the heavier side',()=>{
  const tilt=(left,right)=>{const {scene}=build({elements:[{balance:{left,right}}]});const beam=scene.prims.find(p=>p.k==='line'&&p.width===3.5);return beam.a[1]-beam.b[1];};
  assert.ok(tilt([{label:'x',weight:5}],[{label:'1',weight:1}])<0);assert.ok(tilt([{label:'1',weight:1}],[{label:'x',weight:5}])>0);near(tilt([{label:'a',weight:2}],[{label:'b',weight:2}]),0);
  assert.ok(texts(build({elements:[{balance:{left:[{label:'a',weight:2}],right:[{label:'b',weight:2}]}}]}).scene).includes('='));
});
test('a unit circle shows sine and cosine and can be dragged by its angle slider',()=>{
  const {spec,scene}=build({params:[{name:'t',value:30,min:0,max:360}],elements:[{unitcircle:{angle:'t',drag:true,show:['sin','cos','tan']}}]});
  assert.ok(texts(scene).includes('cos θ = 0.866')&&texts(scene).includes('sin θ = 0.5')&&texts(scene).includes('tan θ = 0.577')&&texts(scene).includes('θ = 30°'));
  assert.equal(scene.handles[0].mode,'angle');
  const to=(deg)=>[Math.cos(deg*Math.PI/180),Math.sin(deg*Math.PI/180)];
  near(dragPoint(spec,initialState(spec),scene.handles[0],to(120)).values.t,120,1e-6);
  near(dragPoint(spec,initialState(spec),scene.handles[0],to(-60)).values.t,300,1e-6);
  assert.equal(build({params:[{name:'t',value:1,min:0,max:6.3}],elements:[{unitcircle:{angle:'t',unit:'rad'}}]}).scene.handles.length,0);
});
test('curves and axes draw; scene bounds hold every slider position and stage',()=>{
  const {scene}=build({elements:[{axes:{range:[-5,5,-5,5],grid:true}},{curve:'x^2/3'}]});
  assert.ok(scene.prims.some(p=>p.k==='poly'&&p.pts.length>100));assert.ok(texts(scene).includes('4')&&texts(scene).includes('-2'));
  const spec=parseDiagramSpec(make({params:[{name:'r',value:1,min:1,max:10}],stages:[{title:'a'},{title:'b'}],elements:[{circle:[[0,0],'r']},{text:'late',at:[40,0],stage:2}]}));
  const {bounds,layout}=sceneBounds(spec);assert.ok(bounds.x1>=40&&bounds.x0<=-10&&bounds.y1>=10);assert.equal(layout,false);
});
test('scenes can be described in text',()=>{
  const {spec,scene}=build(triangle());const d=describeScene(spec,scene,1);
  assert.match(d,/A diagram\. Shows 3 points, 3 segments, 1 right-angle mark, 1 angle mark\./);assert.match(d,/c = 10/);
});

const diagram=over=>({type:'diagram',value:make(over)});
test('diagram segments render with their caption, stage steps, sliders and experiments',()=>{
  const html=renderToStaticMarkup(createElement(RichContent,{content:[diagram({...triangle(),title:'Right triangle',stages:[{title:'The triangle',note:'Two legs.'},{title:'The hypotenuse'}],params:[{name:'k',value:1,min:0,max:2,caption:'scale'}],experiments:['Drag A.']})]}));
  for(const part of ['A diagram.','Right triangle','Step 1 of 2','The triangle','Two legs.','type="range"','Things to try','Drag A.','<polyline'])assert.ok(html.includes(part),part);
  assert.ok(html.includes('role="group"'));
});
test('a tree and math labels render',()=>{
  const html=renderToStaticMarkup(createElement(RichContent,{content:[diagram({elements:[{tree:{label:'S',children:[{label:'\\frac{1}{2}'}]},math:true}]})]}));
  assert.ok(html.includes('katex'));assert.ok(html.includes('foreignObject'));
});
test('bad diagrams degrade instead of failing the response',()=>{
  const good=diagram(triangle()),bad={type:'diagram',value:'{"caption":"x","elements":[{"segment":["A","B"]}]}'};
  const content=[{type:'text',value:'See '},bad,good,good,good,good];validateContent(content);
  assert.deepEqual(content.map(p=>p.type),['text','diagram','diagram','diagram']);assert.equal(plainText(content),'See ');
  assert.match(renderToStaticMarkup(createElement(RichContent,{content:[{type:'diagram',value:'nope'}]})),/could not be drawn/);
  const mixed=[{type:'graph',value:JSON.stringify({caption:'c',expressions:[{expr:'x'}],x:[-1,1],y:[-1,1]})},good];validateContent(mixed);assert.equal(mixed.length,2);
});

import {diagramInstructions} from '../lib/diagram/instructions.ts';
import {graphInstructions} from '../lib/graph/instructions.ts';
import {parseGraphSpec} from '../lib/graph/spec.ts';
test('every example embedded in the prompts is accepted by its validator',()=>{
  const find=(text,type)=>[...text.matchAll(/\{"type":"(diagram|graph)","value":"(?:\\.|[^"\\])*"\}/g)].map(m=>JSON.parse(m[0])).filter(segment=>segment.type===type).map(segment=>segment.value);
  const diagrams=find(diagramInstructions,'diagram'),graphs=find(graphInstructions,'graph');
  assert.equal(diagrams.length,2);assert.equal(graphs.length,1);
  diagrams.forEach(parseDiagramSpec);graphs.forEach(parseGraphSpec);
});
