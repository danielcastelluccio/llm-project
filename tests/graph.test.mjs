import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {compileExpression,substitute,toLatex} from '../lib/graph/expression.ts';
import {parseGraphSpec} from '../lib/graph/spec.ts';
import {sampleCurve,findFeatures} from '../lib/graph/plot.ts';
import {validateContent,plainText} from '../lib/tutor/contract.ts';
import {RichContent} from '../components/MathText.tsx';

const run=(source,scope={})=>compileExpression(source).evaluate({x:2,...scope});
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const spec=(over={})=>JSON.stringify({caption:'Shows the curve.',expressions:[{expr:'a*(x-h)^2+k'}],params:[{name:'a',value:1,min:-3,max:3},{name:'h',value:2,min:-4,max:4},{name:'k',value:-1,min:-4,max:4}],x:[-6,6],y:[-6,6],...over});

test('expressions follow precedence and associativity',()=>{
  near(run('1+2*3'),7);near(run('2^3^2'),512);near(run('-x^2'),-4);near(run('2^-1'),.5);near(run('10-4-3'),3);near(run('8/4/2'),1);near(run('(1+2)(3+4)'),21);
});
test('implicit multiplication, functions, constants and prefixes',()=>{
  near(run('3x'),6);near(run('2x^2'),8);near(run('a(x-1)',{a:5}),5);near(run('2sin(pi/2)'),2);near(run('y = x+1'),3);near(run('f(x)=x*x'),4);near(run('ln(e)'),1);near(run('sqrt(abs(-16))'),4);near(run('x²'),4);
});
test('hostile or malformed text is rejected, never executed',()=>{
  for(const bad of ['','x+','(x','x)','sin','sin)','2**','|x','x|','if(x)','if(x>0,1)','max(1)','x==','sin^x','x;1','x=y=2','a.b','[x]','1+'+'('.repeat(60)+'x'+')'.repeat(60),'x+'.repeat(300)+'1','x'.repeat(250)])assert.throws(()=>compileExpression(bad),bad.slice(0,20));
});
test('domain errors give NaN rather than throwing',()=>{
  assert.ok(Number.isNaN(run('sqrt(x-5)')));assert.ok(Number.isNaN(run('ln(x-5)')));assert.equal(run('1/(x-2)'),Infinity);
});
test('equations are shown as LaTeX with live parameter values',()=>{
  const {node}=compileExpression('a*(x-h)^2+k');
  assert.equal(toLatex(substitute(node,{a:2,h:-1,k:3})),String.raw`2\left(x-\left(-1\right)\right)^{2}+3`);
  assert.equal(toLatex(compileExpression('1/x').node),String.raw`\frac{1}{x}`);
  assert.equal(toLatex(substitute(compileExpression('k*x').node,{k:-2})),String.raw`\left(-2\right)x`);
  assert.equal(toLatex(compileExpression('x^2^3').node),String.raw`x^{{x}^{3}}`.replace('x^{{x}^{3}}','x^{2^{3}}'));
});

test('graph specs validate strictly',()=>{
  const ok=parseGraphSpec(spec());assert.equal(ok.params.length,3);assert.equal(ok.params[0].step,.05);
  assert.equal(parseGraphSpec(spec({params:[{name:'a',value:99,min:-3,max:3}],expressions:[{expr:'a*x'}]})).params[0].value,3);
  for(const bad of ['not json','[]',spec({extra:1}),spec({expressions:[]}),spec({expressions:[{expr:'b*x'}]}),spec({expressions:[{expr:'alert(1)'}]}),spec({expressions:[{expr:'constructor'}]}),spec({params:[{name:'x',value:1,min:0,max:2}],expressions:[{expr:'x'}]}),spec({x:[3,3]}),spec({x:[-1e9,1e9]}),spec({expressions:[{expr:'sqrt(-1-x^2)'}]}),spec({expressions:[{expr:'x',extra:1}]}),'x'.repeat(4000)])assert.throws(()=>parseGraphSpec(bad));
});

const view={x0:-6,x1:6,y0:-6,y1:6};
test('curves break at asymptotes and domain gaps',()=>{
  const tan=compileExpression('tan(x)').evaluate;assert.ok(sampleCurve(tan,{},view).length>=3);
  for(const line of sampleCurve(compileExpression('1/x').evaluate,{},view))assert.ok(line.every(p=>p.x>0)||line.every(p=>p.x<0));
  assert.equal(sampleCurve(compileExpression('x+1').evaluate,{},view).length,1);
  assert.ok(sampleCurve(compileExpression('sqrt(x)').evaluate,{},view)[0][0].x>=0);
});
test('features: roots, vertex, intercept, intersections come out numerically',()=>{
  const f=compileExpression('(x-2)^2-1').evaluate,features=findFeatures([{evaluate:f}],{},view,['y']);
  const by=kind=>features.filter(x=>x.kind===kind);
  assert.equal(by('root').length,2);near(by('root')[0].x,1,1e-4);near(by('root')[1].x,3,1e-4);
  assert.equal(by('extremum').length,1);near(by('extremum')[0].x,2,1e-4);near(by('extremum')[0].y,-1,1e-4);assert.equal(by('extremum')[0].max,false);
  near(by('y-intercept')[0].y,3);
  const cross=findFeatures([{evaluate:compileExpression('2x+3').evaluate},{evaluate:compileExpression('11').evaluate}],{},{x0:-10,x1:10,y0:-12,y1:14},['a','b']).filter(x=>x.kind==='intersection');
  assert.equal(cross.length,1);near(cross[0].x,4,1e-4);near(cross[0].y,11,1e-4);
  assert.equal(findFeatures([{evaluate:compileExpression('1/x').evaluate}],{},view,['y']).filter(x=>x.kind==='root').length,0);
});

test('a graph needs a caption and explains itself without surrounding prose',()=>{
  const {caption,...noCaption}=JSON.parse(spec());assert.throws(()=>parseGraphSpec(JSON.stringify(noCaption)));assert.throws(()=>parseGraphSpec(spec({caption:'  '})));
  const alone=[{type:'graph',value:spec({experiments:['Drag the sliders.']})}];validateContent(alone);assert.equal(alone.length,1);
  const html=renderToStaticMarkup(createElement(RichContent,{content:alone}));assert.match(html,/Shows the curve\./);assert.match(html,/Drag the sliders\./);
  for(const bad of [{experiments:'x'},{experiments:['a','b','c','d','e']},{experiments:['']},{experiments:[1]}])assert.throws(()=>parseGraphSpec(spec(bad)),JSON.stringify(bad));
});
test('graph segments are validated per segment and removed when bad',()=>{
  const t={type:'text',value:'See '},good={type:'graph',value:spec()},bad={type:'graph',value:'{"expressions":[{"expr":"zz"}]}'};
  const content=[t,bad,good,good,good,good];validateContent(content);
  assert.deepEqual(content.map(p=>p.type),['text','graph','graph','graph']);assert.equal(plainText(content),'See ');
  assert.throws(()=>validateContent([{type:'graph',value:1}]));
});
test('graph segments render as an interactive panel; unusable ones degrade',()=>{
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'text',value:'Look.'},{type:'graph',value:spec({experiments:['Set h to 2.','Make a negative.']})}]}));
  assert.ok(html.includes('Look.'));assert.ok(html.includes('type="range"'));assert.ok(html.includes('Things to try'));assert.ok(html.includes('<li>Set h to 2.</li>'));assert.ok(html.includes('<li>Make a negative.</li>'));assert.ok(html.includes('<polyline'));assert.match(html,/local minimum at \(2, -1\)/);
  assert.ok(renderToStaticMarkup(createElement(RichContent,{content:[{type:'graph',value:'nope'}]})).includes('could not be drawn'));
});

import {shadeRegion,slopeAt} from '../lib/graph/plot.ts';
const fn=source=>compileExpression(source).evaluate;
test('shade and point specs validate',()=>{
  const ok=parseGraphSpec(spec({shade:[{above:0}],point:{expression:0,tangent:true}}));
  assert.deepEqual(ok.shade,[{above:0,below:undefined}]);assert.equal(ok.point.x,0);assert.equal(ok.point.tangent,true);
  assert.equal(parseGraphSpec(spec({point:{x:99}})).point.x,6);assert.equal(parseGraphSpec(spec()).point,undefined);
  for(const bad of [{shade:[{}]},{shade:[{above:0,below:0}]},{shade:[{above:3}]},{shade:[{above:'a'}]},{shade:[{above:0},{above:0},{above:0}]},{point:{expression:2}},{point:{tangent:'yes'}},{point:{extra:1}}])assert.throws(()=>parseGraphSpec(spec(bad)),JSON.stringify(bad));
});
test('shading finds the exact solution intervals of an inequality',()=>{
  const outside=shadeRegion(fn('x^2-4'),()=>0,{},view);
  assert.equal(outside.intervals.length,2);assert.equal(outside.intervals[0].from,null);near(outside.intervals[0].to,-2,1e-6);near(outside.intervals[1].from,2,1e-6);assert.equal(outside.intervals[1].to,null);
  assert.equal(outside.polygons.length,2);
  const between=shadeRegion(()=>0,fn('x^2-4'),{},view);
  assert.equal(between.intervals.length,1);near(between.intervals[0].from,-2,1e-6);near(between.intervals[0].to,2,1e-6);
  const lines=shadeRegion(fn('2x+1'),fn('-x+7'),{},view);
  assert.equal(lines.intervals.length,1);near(lines.intervals[0].from,2,1e-6);assert.equal(lines.intervals[0].to,null);
  assert.equal(shadeRegion(fn('x^2+1'),()=>0,{},view).intervals[0].from,null);
  assert.equal(shadeRegion(fn('-1-x^2'),()=>0,{},view).intervals.length,0);
});
test('shading does not cross a vertical asymptote',()=>{
  const r=shadeRegion(fn('1/x'),()=>0,{},view);
  assert.equal(r.intervals.length,1);near(r.intervals[0].from,0,1e-3);assert.equal(r.intervals[0].to,null);
});
test('slope of a curve at a point',()=>{
  near(slopeAt(fn('x^2'),{},3),6,1e-4);near(slopeAt(fn('sin(x)'),{},0),1,1e-6);near(slopeAt(fn('2x+1'),{},-7),2,1e-6);
});
test('panel renders shading, a movable point, its tangent and the solution text',()=>{
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'graph',value:spec({expressions:[{expr:'x^2-4'}],params:[],shade:[{above:0}],point:{expression:0,x:1,tangent:true}})}]}));
  assert.ok(html.includes('<polygon'));assert.ok(html.includes('role="slider"'));assert.ok(html.includes('graph-tangent'));
  assert.match(html,/is above the x-axis for x &lt; -2 or x &gt; 2/);assert.match(html,/slope ≈ 2/);assert.match(html,/\(1, -3\)/);
});

import {validateResponse} from '../lib/tutor/contract.ts';
test('intuition is an optional, validated section that can hold a graph',()=>{
  const base={kind:'solution',title:'Solve',formatted_problem:[{type:'text',value:'Solve x'}],intro:[],steps:[],answer:[],closing:[]};
  assert.deepEqual(validateResponse({...base}).intuition,[]);
  const prose={type:'text',value:'The lines meet where both equations agree.'};
  const ok=validateResponse({...base,intuition:[prose,{type:'graph',value:spec()}]});assert.equal(ok.intuition.length,2);
  assert.throws(()=>validateResponse({...base,intuition:[{type:'text',value:1}]}));
  assert.equal(validateResponse({...base,intuition:[{type:'graph',value:spec()}]}).intuition.length,1);
  const step=validateResponse({...base,steps:[{content:[prose,{type:'graph',value:spec()}]}]});assert.equal(step.steps[0].content.length,2);
});

import {compileCurve} from '../lib/graph/expression.ts';
import {implicitSegments} from '../lib/graph/plot.ts';
test('absolute value bars, including nesting and implicit multiplication',()=>{
  near(run('|x-5|'),3);near(run('2|x|'),4);near(run('||x|-5|'),3);near(run('|x||x-4|'),4);near(run('|x|+|x-4|'),4);near(run('abs(x-5)+|1-x|'),4);near(run('|-x^2|'),4);
});
test('trig functions without parentheses and with exponents',()=>{
  near(run('sin x',{x:Math.PI/2}),1);near(run('sin 2x',{x:Math.PI/4}),1);near(run('2 sin x cos x',{x:Math.PI/4}),1);near(run('sin x+1',{x:0}),1);near(run('sin^2 x',{x:Math.PI/2}),1);near(run('sin^2(x)+cos^2(x)',{x:1.3}),1);near(run('cos x^2',{x:2}),Math.cos(4));near(run('sin x/2',{x:Math.PI/2}),.5);near(run('sqrt x',{x:9}),3);near(run('sin(x)^2',{x:Math.PI/2}),1);near(run('tan^-1 x',{x:1}),Math.PI/4);near(run('sin^-1(x)',{x:1}),Math.PI/2);near(run('sin^(-1)(x)',{x:1}),Math.PI/2);near(run('sin^3 x',{x:Math.PI/2}),1);
});
test('piecewise functions with if, comparisons, max, min and rounding',()=>{
  near(run('if(x<0,-x,x^2)',{x:-3}),3);near(run('if(x<0,-x,x^2)',{x:3}),9);near(run('if(x<-1,2,if(x<1,x^2+1,3-x))',{x:0}),1);near(run('if(x<-1,2,if(x<1,x^2+1,3-x))',{x:2}),1);
  near(run('if(x>=2,1,0)'),1);near(run('if(x==2,7,0)'),7);near(run('if(x<=1,1,0)'),0);near(run('max(x,3)'),3);near(run('min(x,3)'),2);near(run('floor(2.7)+ceil(2.1)+sign(-5)'),4);
  assert.equal(run('if(x>0,ln(x),0)',{x:-1}),0);assert.ok(Number.isNaN(run('if(x>0,1,2)',{x:NaN})));
});
test('equations in x and y compile as implicit curves; functions stay functions',()=>{
  assert.equal(compileCurve('x^2+y^2=25').kind,'implicit');assert.equal(compileCurve('y=2x+1').kind,'function');assert.equal(compileCurve('f(x)=x^2').kind,'function');assert.equal(compileCurve('x^2').kind,'function');assert.equal(compileCurve('x=3').kind,'implicit');assert.equal(compileCurve('2x+1=y').kind,'implicit');
  assert.equal(compileCurve('y=if(x<0,1,2)').kind,'function');assert.equal(compileCurve('y=if(x<=0,1,2)').kind,'function');
  for(const bad of ['x=y=1','=3','x^2+y^2=','x=']) assert.throws(()=>compileCurve(bad),bad);
  assert.equal(compileCurve('x^2+y^2=25').evaluate({x:3,y:4}),0);
});
test('piecewise LaTeX reads as one definition',()=>{
  const tex=toLatex(compileExpression('if(x<-1,2,if(x<1,x^2+1,3-x))').node);
  assert.ok(tex.startsWith(String.raw`\begin{cases}`));assert.equal(tex.split(String.raw`\text{if }`).length,3);assert.ok(tex.includes(String.raw`\text{otherwise}`));
  assert.equal(toLatex(compileExpression('max(x,2)').node),String.raw`\max\left(x,2\right)`);
});
test('marching squares traces a circle and other implicit curves',()=>{
  const win={x0:-8,x1:8,y0:-6,y1:6},seg=implicitSegments(compileCurve('x^2+y^2=25').evaluate,{},win);
  assert.ok(seg.length>400);
  for(let k=0;k<seg.length;k+=2)near(Math.hypot(seg[k],seg[k+1]),5,.08);
  assert.equal(implicitSegments(compileCurve('x^2+y^2=-1').evaluate,{},win).length,0);
  const vertical=implicitSegments(compileCurve('x=3').evaluate,{},win);assert.ok(vertical.length>0);for(let k=0;k<vertical.length;k+=2)near(vertical[k],3,1e-9);
  const hyperbola=implicitSegments(compileCurve('x*y=1').evaluate,{},win);assert.ok(hyperbola.length>0);
});
test('features for implicit curves: x-intercepts and intersections with a line',()=>{
  const win={x0:-8,x1:8,y0:-8,y1:8},items=[{evaluate:compileCurve('x^2+y^2=25').evaluate,implicit:true},{evaluate:compileCurve('y=x+1').evaluate}];
  const f=findFeatures(items,{},win,['circle','line']);
  const roots=f.filter(p=>p.kind==='root').map(p=>p.x).sort((a,b)=>a-b);near(roots[0],-5,1e-4);near(roots.at(-1),5,1e-4);
  const cross=f.filter(p=>p.kind==='intersection').sort((a,b)=>a.x-b.x);assert.equal(cross.length,2);
  near(cross[0].x,(-1-Math.sqrt(49))/2,1e-4);near(cross[1].x,(-1+Math.sqrt(49))/2,1e-4);for(const p of cross)near(p.x*p.x+p.y*p.y,25,1e-4);
  assert.equal(findFeatures([items[0],{evaluate:compileCurve('x^2+y^2=9').evaluate,implicit:true}],{},win,['a','b']).filter(p=>p.kind==='intersection').length,0);
});
test('piecewise curves break at jumps but steep continuous curves stay whole',()=>{
  assert.equal(sampleCurve(fn('if(x<0,-1,1)'),{},view).length,2);
  assert.equal(sampleCurve(fn('floor(x)'),{},view).length>=10,true);
  assert.equal(sampleCurve(fn('100x'),{},view).length,1);
  assert.equal(sampleCurve(fn('abs(x)'),{},view).length,1);
  assert.equal(sampleCurve(fn('if(x<0,-x,x^2)'),{},view).length,1);
  assert.equal(findFeatures([{evaluate:fn('if(x<0,-1,1)')}],{},view,['s']).filter(p=>p.kind==='root').length,0);
});
test('graph specs accept implicit curves but not shading or points on them',()=>{
  const circle=spec({expressions:[{expr:'x^2+y^2=r^2'}],params:[{name:'r',value:3,min:1,max:6}]});
  assert.equal(parseGraphSpec(circle).expressions.length,1);
  assert.throws(()=>parseGraphSpec(spec({expressions:[{expr:'x^2+y^2=r^2'}],params:[{name:'r',value:3,min:1,max:6}],shade:[{above:0}]})));
  assert.throws(()=>parseGraphSpec(spec({expressions:[{expr:'x^2+y^2=r^2'}],params:[{name:'r',value:3,min:1,max:6}],point:{expression:0}})));
  assert.throws(()=>parseGraphSpec(spec({expressions:[{expr:'y^2+y=-9'}],params:[]})));// nothing to draw in the window
  assert.throws(()=>parseGraphSpec(spec({expressions:[{expr:'x+y'}],params:[]})),/y/);// a function may not use y
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'graph',value:circle}]}));
  assert.ok(html.includes('<path'));assert.match(html,/x\^\{2\}/);assert.ok(html.includes('x-intercept')||html.includes('crosses the x-axis at x = -3'));
});
test('piecewise and absolute value graphs render with their own explanation',()=>{
  const value=spec({expressions:[{expr:'if(x<0,-x,x^2)'}],params:[],caption:'Absolute value on the left, a parabola on the right.',experiments:['Trace across x = 0.']});
  const html=renderToStaticMarkup(createElement(RichContent,{content:[{type:'graph',value}]}));
  assert.ok(html.includes('cases'));assert.ok(html.includes('Trace across x = 0.'));assert.ok(html.includes('Absolute value on the left'));
});

test('only a solution keeps an answer box; other responses move that text into the body',()=>{
  const t=value=>[{type:'text',value}];
  const base={title:'T',formatted_problem:t('Why is a square a rectangle?'),intro:t('Intro.'),steps:[],intuition:[]};
  const solution=validateResponse({...base,kind:'solution',answer:t('x = 4'),closing:t('Done.')});
  assert.deepEqual(solution.answer,t('x = 4'));assert.deepEqual(solution.closing,t('Done.'));
  const explanation=validateResponse({...base,kind:'explanation',answer:t('A square has four right angles.'),closing:t('Hope that helps.')});
  assert.deepEqual(explanation.answer,[]);assert.equal(plainText(explanation.closing),'A square has four right angles.\n\nHope that helps.');
  const noClosing=validateResponse({...base,kind:'clarification',answer:t('Which problem?'),closing:[]});
  assert.deepEqual(noClosing.answer,[]);assert.deepEqual(noClosing.closing,t('Which problem?'));
  const hint=validateResponse({...base,kind:'explanation',answer:[],closing:[]});assert.deepEqual(hint.closing,[]);
});
