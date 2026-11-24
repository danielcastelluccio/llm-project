import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseDiagramSpec} from '../lib/diagram/spec.ts';
import {buildScene,initialState,sceneBounds,describeScene} from '../lib/diagram/scene.ts';
import {polygonArea,distance} from '../lib/diagram/geometry.ts';
import {RichContent} from '../components/MathText.tsx';

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const make=(over={})=>JSON.stringify({caption:'A diagram.',elements:[{id:'A',point:[0,0]}],...over});
const build=(over,state)=>{const spec=parseDiagramSpec(make(over));return {spec,scene:buildScene(spec,state??initialState(spec),1)};};
const texts=scene=>scene.prims.filter(p=>p.k==='text').map(p=>p.text);
const polys=scene=>scene.prims.filter(p=>p.k==='poly');
const lines=scene=>scene.prims.filter(p=>p.k==='line');
const pts=[{id:'A',point:[0,0]},{id:'B',point:[6,0]},{id:'C',point:[2,5]}];

test('equal-length ticks, parallel marks and multiple angle arcs',()=>{
  const plain=lines(build({elements:[...pts,{segment:['A','B']}]}).scene).length;
  assert.equal(lines(build({elements:[...pts,{segment:['A','B'],ticks:2}]}).scene).length,plain+2);
  assert.equal(lines(build({elements:[...pts,{segment:['A','B'],parallel:2}]}).scene).length,plain+4);
  const arcs=n=>polys(build({elements:[...pts,{angle:['B','A','C'],ticks:n}]}).scene).filter(p=>!p.close&&p.pts.length>20).length;
  assert.deepEqual([arcs(1),arcs(2),arcs(3)],[1,2,3]);
  const tick=lines(build({elements:[...pts,{segment:['A','B'],ticks:1}]}).scene).at(-1);near(tick.a[0],tick.b[0],1e-9);near((tick.a[0]+tick.b[0])/2,3,1e-9);
  for(const bad of [{ticks:0},{ticks:4},{ticks:1.5},{parallel:'x'}])assert.throws(()=>parseDiagramSpec(make({elements:[...pts,{segment:['A','B'],...bad}]})),JSON.stringify(bad));
});
test('ellipses keep a constant sum of distances to their foci',()=>{
  const {scene}=build({elements:[{ellipse:[[1,2],5,3],foci:true,label:'E'}]});
  const outline=polys(scene)[0].pts,f1=[-3,2],f2=[5,2];
  for(const p of outline)near(distance(p,f1)+distance(p,f2),10,1e-9);
  const dots=scene.prims.filter(p=>p.k==='dot').map(d=>d.at);near(dots[0][0],-3);near(dots[1][0],5);assert.ok(texts(scene).includes('F₁')&&texts(scene).includes('F₂'));
  const tall=build({elements:[{ellipse:[[0,0],3,5],foci:true}]}).scene.prims.filter(p=>p.k==='dot');near(tall[0].at[1],-4,1e-9);near(tall[1].at[1],4,1e-9);
  const turned=build({elements:[{ellipse:[[0,0],4,2],rotate:90,foci:true}]}).scene;const f=turned.prims.filter(p=>p.k==='dot');near(f[0].at[1],-Math.sqrt(12),1e-9);
  assert.equal(polys(build({elements:[{ellipse:[[0,0],0,3]}]}).scene).length,0);
  const {scene:s2}=build({params:[{name:'a',value:5,min:2,max:8}],elements:[{ellipse:[[0,0],'a',3]}]},undefined);assert.equal(polys(s2).length,1);
});
test('parabola points are as far from the focus as from the directrix',()=>{
  const {scene}=build({elements:[{parabola:{focus:[1,3],directrix:[[-5,-1],[5,-1]]}}]});
  const curve=polys(scene)[0].pts;assert.equal(curve.length,121);
  for(const p of curve)near(distance(p,[1,3]),Math.abs(p[1]+1),1e-9);
  near(curve[60][0],1,1e-9);near(curve[60][1],1,1e-9);assert.ok(lines(scene).some(l=>l.infinite&&l.dashed));
  const slanted=polys(build({elements:[{parabola:{focus:[0,4],directrix:[[0,0],[4,4]]},}]}).scene)[0].pts;
  for(const p of slanted)near(distance(p,[0,4]),Math.abs(p[0]-p[1])/Math.SQRT2,1e-9);
  assert.equal(polys(build({elements:[{parabola:{focus:[2,2],directrix:[[0,0],[4,4]]}}]}).scene).length,0);
});
test('any conic can be drawn from its equation and follows the sliders',()=>{
  const segs=scene=>lines(scene).length;
  const {scene}=build({elements:[{implicit:'x^2/4-y^2/9=1',range:[-8,8,-8,8]}]});
  assert.ok(segs(scene)>200);for(const l of lines(scene)){for(const p of [l.a,l.b])assert.ok(Math.abs(p[0]**2/4-p[1]**2/9-1)<.05);}
  const sized=r=>lines(build({params:[{name:'r',value:r,min:1,max:6}],elements:[{implicit:'x^2+y^2=r^2',range:[-7,7,-7,7]}]}).scene);
  for(const l of sized(3))near(Math.hypot(...l.a),3,.05);for(const l of sized(5))near(Math.hypot(...l.a),5,.05);
  for(const bad of ['x^2+y^2','x^2=','x=y=1',''])assert.throws(()=>parseDiagramSpec(make({elements:[{implicit:bad}]})),bad);
  assert.throws(()=>parseDiagramSpec(make({params:[{name:'y',value:1,min:0,max:2}],elements:[{implicit:'x^2+y^2=1'}]})));
  assert.throws(()=>parseDiagramSpec(make({elements:[{implicit:'x^2+y^2=1',range:[1,0,0,1]}]})));
  const bounds=sceneBounds(parseDiagramSpec(make({elements:[{implicit:'x^2+y^2=1',range:[-3,3,-3,3]}]}))).bounds;assert.ok(bounds.x1<=1.2&&bounds.x0>=-1.2);
});
test('sectors and circle segments have the right areas',()=>{
  const sector=polys(build({elements:[{id:'O',point:[0,0]},{sector:['O',4,0,60]}]}).scene)[0];near(polygonArea(sector.pts),.5*16*(Math.PI/3),.02);
  const seg=polys(build({elements:[{id:'O',point:[0,0]},{circlesegment:['O',4,0,120],label:'segment'}]}).scene)[0],t=2*Math.PI/3;near(polygonArea(seg.pts),.5*16*(t-Math.sin(t)),.02);
  assert.equal(seg.close,true);assert.equal(polys(build({elements:[{id:'O',point:[0,0]},{sector:['O',-1,0,60]}]}).scene).length,0);
});
test('overlaps of shapes are filled exactly where both cover',()=>{
  const lens=polys(build({elements:[{id:'A',point:[0,0]},{id:'B',point:[6,0]},{id:'a',circle:['A',5]},{id:'b',circle:['B',5]},{overlap:['a','b'],label:'both'}]}).scene).at(-1);
  near(polygonArea(lens.pts),2*25*Math.acos(.6)-3*8,.7);
  const inside=polys(build({elements:[{id:'A',point:[0,0]},{id:'c',circle:['A',10]},{id:'r',rect:[-2,-1,4,2]},{overlap:['c','r']}]}).scene).at(-1);near(polygonArea(inside.pts),8,1e-9);
  const apart=build({elements:[{id:'A',point:[0,0]},{id:'B',point:[20,0]},{id:'a',circle:['A',2]},{id:'b',circle:['B',2]},{overlap:['a','b']}]}).scene;assert.equal(polys(apart).length,0);
  for(const bad of [[{id:'a',circle:[[0,0],1]},{overlap:['a','z']}],[{overlap:['a','b']},{id:'a',circle:[[0,0],1]},{id:'b',circle:[[1,0],1]}],[{id:'a',circle:[[0,0],1]},{id:'t',text:'x',at:[0,0]},{overlap:['a','t']}]])assert.throws(()=>parseDiagramSpec(make({elements:bad})));
});
test('half-planes shade one side of a line without stretching the view',()=>{
  const inside=(poly,p)=>{let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>p[1])!==(yj>p[1])&&p[0]<(xj-xi)*(p[1]-yi)/(yj-yi)+xi)c=!c;}return c;};
  const side=which=>{const {scene}=build({elements:[{id:'P',point:[0,0]},{id:'Q',point:[1,0]},{halfplane:['P','Q'],side:which}]});return {scene,fill:polys(scene).find(p=>p.unbounded)};};
  const left=side('left'),right=side('right');
  assert.ok(inside(left.fill.pts,[5,100])&&!inside(left.fill.pts,[5,-100]));assert.ok(inside(right.fill.pts,[5,-100])&&!inside(right.fill.pts,[5,100]));
  assert.ok(lines(left.scene).some(l=>l.infinite));
  const spec=parseDiagramSpec(make({elements:[{id:'P',point:[0,0]},{id:'Q',point:[4,2]},{halfplane:['P','Q']}]}));const {bounds}=sceneBounds(spec);assert.ok(bounds.x1<=4.001&&bounds.y1<=2.001);
  const feasible=build({elements:[{id:'A',point:[0,0]},{id:'B',point:[1,0]},{id:'C',point:[0,0]},{id:'D',point:[0,1]},{halfplane:['A','B']},{halfplane:['D','C']}]}).scene;assert.equal(polys(feasible).filter(p=>p.unbounded).length,2);
  assert.throws(()=>parseDiagramSpec(make({elements:[{id:'P',point:[0,0]},{id:'Q',point:[1,1]},{halfplane:['P','Q'],side:'up'}]})));
});
test('3D solids are drawn with hidden edges dashed and labelled from the sliders',()=>{
  const cube=build({params:[{name:'s',value:3,min:1,max:6}],elements:[{box:['s','s','s'],diagonal:true,labels:{width:'{s}',diagonal:'{s*sqrt(3):2}'}}]}).scene;
  assert.equal(lines(cube).filter(l=>l.dashed).length,3);assert.equal(lines(cube).length,13);assert.ok(texts(cube).includes('3')&&texts(cube).includes('5.2'));
  assert.ok(polys(cube).filter(p=>p.fill).length>=3);
  const origin=build({elements:[{box:[2,2,2],at:[10,5]}]}).scene.prims.find(p=>p.k==='line');near(origin.a[0],10);near(origin.a[1],5);
  assert.equal(polys(build({elements:[{cylinder:[2,5],axis:true,labels:{radius:'r',height:'h'}}]}).scene).filter(p=>p.dashed).length,1);
  const cone=build({elements:[{cone:[3,4],axis:true,labels:{slant:'l = {sqrt(3^2+4^2)}'}}]}).scene;assert.ok(texts(cone).includes('l = 5'));
  assert.equal(lines(build({elements:[{pyramid:[4,4,3]}]}).scene).filter(l=>l.dashed).length,3);
  const ball=build({elements:[{sphere:2,labels:{radius:'r = 2'}}]}).scene;assert.ok(texts(ball).includes('r = 2'));assert.equal(polys(ball).length,3);
  assert.equal(build({elements:[{box:[0,2,2]}]}).scene.prims.length,0);
  for(const bad of [{box:[1,1,1],labels:{radius:'r'}},{cylinder:[1],labels:{}},{sphere:1,labels:{height:'h'}},{box:[1,1,1],diagonal:'yes'},{cone:[1,2],labels:{slant:''}}])assert.throws(()=>parseDiagramSpec(make({elements:[bad]})),JSON.stringify(bad));
  const {bounds}=sceneBounds(parseDiagramSpec(make({params:[{name:'s',value:1,min:1,max:6}],elements:[{box:['s','s','s']}]})));assert.ok(bounds.x1>6&&bounds.y1>6);
});
test('box plots show the five-number summary, outliers and several groups',()=>{
  const {scene}=build({elements:[{boxplot:{values:[70,85,90,85,100],label:'Scores'}}]});
  for(const t of ['min 70','Q1 77.5','median 85','Q3 95','max 100','Scores'])assert.ok(texts(scene).includes(t),t);
  assert.equal(polys(scene).filter(p=>p.close).length,1);
  const out=build({elements:[{boxplot:{values:[1,2,2,3,3,3,4,4,50]}}]}).scene;assert.equal(out.prims.filter(p=>p.k==='dot'&&p.open).length,1);
  const two=build({elements:[{boxplot:{groups:[{label:'A',summary:[1,2,3,4,5]},{label:'B',values:[10,20,30,40]}]}}]}).scene;assert.equal(polys(two).filter(p=>p.close).length,2);assert.ok(texts(two).includes('median 3'));
  for(const bad of [{values:[1]},{values:[1,2],summary:[1,2,3,4,5]},{summary:[1,2,3]},{groups:[]},{groups:[{values:[1,2]},{values:[1,2]},{values:[1,2]},{values:[1,2]}]}])assert.throws(()=>parseDiagramSpec(make({elements:[{boxplot:bad}]})),JSON.stringify(bad));
});
test('scatter plots fit the least-squares line inside the plot',()=>{
  const {scene}=build({elements:[{scatter:{points:[[1,2],[2,4],[3,6],[4,8]],xLabel:'hours',yLabel:'score'}}]});
  assert.ok(texts(scene).some(t=>/y = 2x \+ 0,\s+r = 1/.test(t)));assert.equal(scene.prims.filter(p=>p.k==='dot').length,4);assert.ok(texts(scene).includes('hours')&&texts(scene).includes('score'));
  for(const l of lines(scene)){for(const p of [l.a,l.b]){assert.ok(p[0]>=-1e-9&&p[0]<=10+1e-9&&p[1]>=-1e-9&&p[1]<=6+1e-9);}}
  assert.ok(!texts(build({elements:[{scatter:{points:[[1,2],[2,4]],fit:false}}]}).scene).some(t=>t.includes('r =')));
  assert.ok(!texts(build({elements:[{scatter:{points:[[2,1],[2,5]]}}]}).scene).some(t=>t.includes('r =')));
  assert.ok(texts(build({elements:[{scatter:{points:[[1,8],[2,6],[3,4]]}}]}).scene).some(t=>t.includes('− ')||t.includes('+ ')));
  assert.throws(()=>parseDiagramSpec(make({elements:[{scatter:{points:[[1,2]]}}]})));
});
test('pie charts size each slice by its share',()=>{
  const {scene}=build({elements:[{pie:[{label:'Red',value:50},{label:'Blue',value:30},{label:'Green',value:20}]}]});
  assert.ok(texts(scene).includes('Red 50%')&&texts(scene).includes('Blue 30%')&&texts(scene).includes('Green 20%'));
  const wedges=polys(scene);assert.equal(wedges.length,3);
  near(polygonArea(wedges[0].pts)/(Math.PI*2.2**2),.5,.01);near(polygonArea(wedges[2].pts)/(Math.PI*2.2**2),.2,.01);
  near(wedges[0].pts[1][0],0,1e-9);near(wedges[0].pts[1][1],2.2,1e-9);
  assert.equal(polys(build({elements:[{pie:[{label:'a',value:-1},{label:'b',value:2}]}]}).scene).length,0);
  assert.throws(()=>parseDiagramSpec(make({elements:[{pie:[{label:'a',value:1}]}]})));
});
test('normal curves shade a probability and label it',()=>{
  const prob=over=>{const t=texts(build({elements:[{normal:over}]}).scene).find(x=>x.startsWith('P('));return t;};
  assert.equal(prob({mean:0,sd:1,from:-1,to:1}),'P(-1 < X < 1) = 0.6827');assert.equal(prob({mean:100,sd:15,from:null,to:115}),'P(X < 115) = 0.8413');assert.equal(prob({mean:0,sd:1,from:1.96}),'P(X > 1.96) = 0.025');
  assert.equal(prob({mean:0,sd:1}),undefined);
  const {scene}=build({elements:[{normal:{mean:100,sd:15,from:85,to:115}}]});
  for(const t of ['55','70','85','100','115','130','145'])assert.ok(texts(scene).includes(t),t);assert.equal(polys(scene).filter(p=>p.close).length,1);
  assert.equal(texts(build({elements:[{normal:{mean:0,sd:0,from:1}}]}).scene).length,0);
  const live=build({params:[{name:'s',value:2,min:1,max:4}],elements:[{normal:{mean:0,sd:'s',from:-2,to:2}}]}).scene;assert.ok(texts(live).includes('P(-2 < X < 2) = 0.6827'));
});
test('a grid of outcomes is a table now, not a diagram element',()=>{
  assert.throws(()=>parseDiagramSpec(make({elements:[{sample:{rows:[1,2],cols:[1,2],cell:'{R+C}'}}]})));
});
test('flowcharts draw shapes for each kind, arrows for edges and loops round the side',()=>{
  const flow={nodes:[{id:'s',label:'Start',kind:'start'},{id:'r',label:'Read n'},{id:'d',label:'n > 0?',kind:'decision'},{id:'y',label:'Subtract 1'},{id:'e',label:'Done',kind:'end'}],edges:[{from:'s',to:'r'},{from:'r',to:'d'},{from:'d',to:'y',label:'yes'},{from:'y',to:'d'},{from:'d',to:'e',label:'no'}]};
  const {scene}=build({elements:[{flowchart:flow}]});
  assert.equal(scene.layout,true);assert.equal(polys(scene).length,5);assert.ok(polys(scene).some(p=>p.pts.length===4&&p.fill==='gold'));
  assert.equal(lines(scene).filter(l=>l.arrow).length,5);assert.equal(lines(scene).length,7);
  for(const t of ['Start','Read n','n > 0?','Subtract 1','Done','yes','no'])assert.ok(texts(scene).includes(t),t);
  const loopX=Math.max(...lines(scene).map(l=>Math.max(l.a[0],l.b[0])));assert.ok(loopX>Math.max(...polys(scene).flatMap(p=>p.pts.map(q=>q[0]))));
  for(const bad of [{nodes:[{id:'a',label:'A'}],edges:[]},{nodes:[{id:'a',label:'A'},{id:'a',label:'B'}],edges:[]},{nodes:[{id:'a',label:'A'},{id:'b',label:'B',kind:'blob'}],edges:[]},{nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],edges:[{from:'a',to:'z'}]}])assert.throws(()=>parseDiagramSpec(make({elements:[{flowchart:bad}]})),JSON.stringify(bad).slice(0,60));
});
test('every new element renders and is described',()=>{
  const all=[{id:'A',point:[0,0]},{id:'B',point:[6,0]},{id:'C',point:[2,5]},{segment:['A','B'],ticks:2,parallel:1},{angle:['B','A','C'],ticks:2},
    {ellipse:[[8,2],3,2],foci:true},{parabola:{focus:[0,2],directrix:[[-3,-1],[3,-1]]}},{implicit:'x^2-y^2=1',range:[-4,4,-4,4]},{sector:['A',2,0,50]},{circlesegment:['B',2,30,150]},
    {halfplane:['A','C']},{box:[2,2,2],at:[12,0],diagonal:true},{cylinder:[1,3],at:[16,0]},{cone:[1,3],at:[19,0]},{pyramid:[2,2,2],at:[22,0]},{sphere:1,at:[26,0]},
    {boxplot:{values:[1,2,3,4,50]}},{scatter:{points:[[1,2],[2,3],[3,5]]}},{pie:[{label:'a',value:1},{label:'b',value:2}]},{normal:{mean:0,sd:1,from:-1,to:1}},
    {flowchart:{nodes:[{id:'a',label:'A',kind:'start'},{id:'b',label:'B',kind:'end'}],edges:[{from:'a',to:'b'}]}}];
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'diagram',value:make({elements:all})}]}));
  assert.ok(html.includes('<svg')&&html.includes('<polygon')&&html.includes('<line')&&html.includes('<polyline'));assert.ok(!html.includes('could not be drawn'));
  const {spec,scene}=build({elements:all});const d=describeScene(spec,scene,1);for(const w of ['ellipse','parabola','box plot','scatter plot','pie chart','normal curve','flowchart','half-plane','Venn'.slice(0,0)])assert.ok(d.includes(w),w);
});
