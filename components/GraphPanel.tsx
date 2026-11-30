'use client';
import {useMemo,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react';
import {Minus,Plus,RotateCcw} from 'lucide-react';
import {compileCurve,substitute,toLatex} from '../lib/graph/expression';
import {parseGraphSpec,paramScope,type GraphSpec} from '../lib/graph/spec';
import {findFeatures,formatValue,implicitSegments,niceTicks,sampleCurve,shadeRegion,slopeAt,type Feature,type View} from '../lib/graph/plot';
import {Equation} from './Equation';

const W=480,H=320,COLORS=['#365b44','#b5651d','#3b6ea5','#8a4f7d'],MIN_SPAN=1e-3,MAX_SPAN=1e4;
const zero=()=>0,SNAP=.015;
const intervalText=(from:number|null,to:number|null)=>from===null&&to===null?'every x in this window':from===null?`x < ${formatValue(to!)}`:to===null?`x > ${formatValue(from)}`:`${formatValue(from)} < x < ${formatValue(to)}`;
const initialView=(spec:GraphSpec):View=>({x0:spec.x[0],x1:spec.x[1],y0:spec.y[0],y1:spec.y[1]});
const featureText=(f:Feature)=>{
  const point=`(${formatValue(f.x)}, ${formatValue(f.y)})`;
  switch(f.kind){
    case 'root': return `${f.label} crosses the x-axis at x = ${formatValue(f.x)}`;
    case 'y-intercept': return `${f.label} crosses the y-axis at ${point}`;
    case 'extremum': return `${f.label} has a local ${f.max?'maximum':'minimum'} at ${point}`;
    case 'intersection': return `${f.label} intersect at ${point}`;
  }
};

export default function GraphPanel({json}:{json:string}) {
  const parsed=useMemo(()=>{try{return {spec:parseGraphSpec(json)};}catch(error){return {error:error instanceof Error?error.message:'Invalid graph'};}},[json]);
  if(!parsed.spec)return <span className="graph-error" role="note">This graph could not be drawn.</span>;
  return <Graph key={json} spec={parsed.spec}/>;
}

function Graph({spec}:{spec:GraphSpec}) {
  const compiled=useMemo(()=>spec.expressions.map(e=>compileCurve(e.expr)),[spec]);
  const labels=spec.expressions.map((e,i)=>e.label||(compiled[i].kind==='implicit'?e.expr:spec.expressions.length>1?`Curve ${i+1}`:'y'));
  const [values,setValues]=useState<Record<string,number>>(()=>Object.fromEntries(spec.params.map(p=>[p.name,p.value])));
  const [view,setView]=useState<View>(()=>initialView(spec));
  const [hoverX,setHoverX]=useState<number|null>(null);
  const [pointX,setPointX]=useState(spec.point?.x??0);
  const drag=useRef<{x:number;y:number;view:View}|null>(null),pointDrag=useRef(false);

  const scope=useMemo(()=>paramScope(spec,values),[spec,values]);
  const curves=useMemo(()=>compiled.map(c=>c.kind==='implicit'?{segments:implicitSegments(c.evaluate,{...scope},view)}:{lines:sampleCurve(c.evaluate,{...scope},view)}),[compiled,scope,view]);
  const features=useMemo(()=>findFeatures(compiled.map(c=>({evaluate:c.evaluate,implicit:c.kind==='implicit'})),{...scope},view,labels),[compiled,scope,view]);// eslint-disable-line react-hooks/exhaustive-deps

  const shadings=useMemo(()=>spec.shade.map(sh=>shadeRegion(sh.above===undefined?zero:compiled[sh.above].evaluate,sh.below===undefined?zero:compiled[sh.below].evaluate,{...scope},view)),[spec,compiled,scope,view]);
  const shadeSentences=spec.shade.map((sh,i)=>{
    const subject=sh.above===undefined?labels[sh.below!]:labels[sh.above],relation=sh.above===undefined?'below the x-axis':sh.below===undefined?'above the x-axis':`above ${labels[sh.below]}`;
    const where=shadings[i].intervals.length?shadings[i].intervals.map(r=>intervalText(r.from,r.to)).join(' or '):'nowhere in this window';
    return `${subject} is ${relation} for ${where}`;
  });
  const pointFn=spec.point?compiled[spec.point.expression].evaluate:null;
  const pointY=pointFn?pointFn({...scope,x:pointX}):NaN;
  const slope=spec.point?.tangent&&pointFn?slopeAt(pointFn,{...scope},pointX):NaN;
  const snapTarget=spec.point?features.find(f=>f.expression===spec.point!.expression&&(f.kind==='root'||f.kind==='extremum')&&Math.abs(f.x-pointX)<1e-9):undefined;
  const movePoint=(x:number,snap=true)=>{
    if(!spec.point||!pointFn)return;
    let next=Math.min(view.x1,Math.max(view.x0,x));
    if(snap){const near=features.find(f=>f.expression===spec.point!.expression&&(f.kind==='root'||f.kind==='extremum')&&Math.abs(f.x-next)<(view.x1-view.x0)*SNAP);if(near)next=near.x;}
    if(Number.isFinite(pointFn({...scope,x:next})))setPointX(next);
  };
  const sx=(x:number)=>(x-view.x0)/(view.x1-view.x0)*W,sy=(y:number)=>H-(y-view.y0)/(view.y1-view.y0)*H;
  const segmentPath=(seg:number[])=>{
    let d='';
    for(let k=0;k<seg.length;k+=4)d+=`M${sx(seg[k]).toFixed(1)} ${sy(seg[k+1]).toFixed(1)}L${sx(seg[k+2]).toFixed(1)} ${sy(seg[k+3]).toFixed(1)}`;
    return d;
  };
  const xTicks=niceTicks(view.x0,view.x1),yTicks=niceTicks(view.y0,view.y1,5);
  const axisY=Math.min(H-14,Math.max(12,sy(0))),axisX=Math.min(W-6,Math.max(6,sx(0)));
  const modified=spec.params.some(p=>values[p.name]!==p.value)||(!!spec.point&&pointX!==spec.point.x);
  const viewChanged=JSON.stringify(view)!==JSON.stringify(initialView(spec));

  const zoom=(factor:number)=>setView(v=>{
    const cx=(v.x0+v.x1)/2,cy=(v.y0+v.y1)/2,hx=(v.x1-v.x0)/2*factor,hy=(v.y1-v.y0)/2*factor;
    return hx*2<MIN_SPAN||hx*2>MAX_SPAN||hy*2<MIN_SPAN||hy*2>MAX_SPAN?v:{x0:cx-hx,x1:cx+hx,y0:cy-hy,y1:cy+hy};
  });
  const shift=(dx:number,dy:number)=>setView(v=>({x0:v.x0+dx*(v.x1-v.x0),x1:v.x1+dx*(v.x1-v.x0),y0:v.y0+dy*(v.y1-v.y0),y1:v.y1+dy*(v.y1-v.y0)}));
  const reset=()=>{setValues(Object.fromEntries(spec.params.map(p=>[p.name,p.value])));setView(initialView(spec));setPointX(spec.point?.x??0);};
  const setParam=(name:string,raw:number)=>{
    const p=spec.params.find(item=>item.name===name)!;
    if(Number.isFinite(raw))setValues(v=>({...v,[name]:Math.min(p.max,Math.max(p.min,raw))}));
  };

  const onPointerDown=(e:PointerEvent<SVGSVGElement>)=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,view};};
  const onPointerMove=(e:PointerEvent<SVGSVGElement>)=>{
    const box=e.currentTarget.getBoundingClientRect();
    if(drag.current){
      const d=drag.current,dx=(e.clientX-d.x)/box.width*(d.view.x1-d.view.x0),dy=(e.clientY-d.y)/box.height*(d.view.y1-d.view.y0);
      setView({x0:d.view.x0-dx,x1:d.view.x1-dx,y0:d.view.y0+dy,y1:d.view.y1+dy});
    }else setHoverX(view.x0+(e.clientX-box.left)/box.width*(view.x1-view.x0));
  };
  const onKeyDown=(e:KeyboardEvent<SVGSVGElement>)=>{
    const moves:Record<string,[number,number]>={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]};
    if(moves[e.key]){e.preventDefault();shift(...moves[e.key]);}
    else if(e.key==='+'||e.key==='='){e.preventDefault();zoom(.8);}
    else if(e.key==='-'){e.preventDefault();zoom(1.25);}
    else if(e.key==='0'){e.preventDefault();setView(initialView(spec));}
  };

  // A function shows as "y = ..." (or f(x) = ... when the model named it that); an implicit curve as its own equation.
  const equations=compiled.map((c,i)=>c.kind==='implicit'?`${toLatex(substitute(c.lhs!,scope))}=${toLatex(substitute(c.rhs!,scope))}`:`${/^[a-z]\(x\)$/i.test(spec.expressions[i].label??'')?spec.expressions[i].label:'y'}=${toLatex(substitute(c.node,scope))}`);
  const description=`Graph of ${spec.expressions.map((e,i)=>`${labels[i]} = ${e.expr}`).join('; ')}`
    +(spec.params.length?`. ${spec.params.map(p=>`${p.name} = ${formatValue(values[p.name])}`).join(', ')}`:'')
    +`. Showing x from ${formatValue(view.x0)} to ${formatValue(view.x1)} and y from ${formatValue(view.y0)} to ${formatValue(view.y1)}. `
    +(features.length?features.map(featureText).join('. ')+'.':'No special points are visible.')
    +shadeSentences.map(t=>` Shaded: ${t}.`).join('')
    +(spec.point&&Number.isFinite(pointY)?` Movable point at (${formatValue(pointX)}, ${formatValue(pointY)})${Number.isFinite(slope)?` with slope ${formatValue(slope)}`:''}.`:'');
  const hover=hoverX===null?null:compiled.map(c=>{if(c.kind==='implicit')return null;const y=c.evaluate({...scope,x:hoverX});return Number.isFinite(y)?y:null;});

  return <span className="graph-panel" role="group" aria-label={spec.title||'Interactive graph'}>
    {spec.title&&<strong className="graph-title">{spec.title}</strong>}
    <span className="graph-caption">{spec.caption}</span>
    <span className="graph-equations">{equations.map((tex,i)=><span key={i} style={{color:COLORS[i]}}><Equation text={tex}/></span>)}</span>
    <svg viewBox={`0 0 ${W} ${H}`} className="graph-svg" role="img" aria-label={description} tabIndex={0} onKeyDown={onKeyDown}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onPointerLeave={()=>setHoverX(null)}>
      {xTicks.map(t=><line key={`gx${t}`} x1={sx(t)} x2={sx(t)} y1={0} y2={H} className="graph-grid"/>)}
      {yTicks.map(t=><line key={`gy${t}`} x1={0} x2={W} y1={sy(t)} y2={sy(t)} className="graph-grid"/>)}
      <line x1={0} x2={W} y1={axisY} y2={axisY} className="graph-axis"/><line x1={axisX} x2={axisX} y1={0} y2={H} className="graph-axis"/>
      {xTicks.filter(t=>t!==0).map(t=><text key={`tx${t}`} x={sx(t)} y={Math.min(H-3,axisY+12)} textAnchor="middle" className="graph-tick">{formatValue(t)}</text>)}
      {yTicks.filter(t=>t!==0).map(t=><text key={`ty${t}`} x={axisX+4} y={sy(t)-3} className="graph-tick">{formatValue(t)}</text>)}
      <g>
        {shadings.map((sh,i)=>sh.polygons.map((poly,j)=><polygon key={`s${i}-${j}`} points={poly.map(p=>`${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')} fill={COLORS[spec.shade[i].above??spec.shade[i].below!]} fillOpacity={.17} stroke="none"/>))}
        {curves.map((curve,i)=>curve.segments
          ?<path key={i} d={segmentPath(curve.segments)} fill="none" stroke={COLORS[i]} strokeWidth={2.2} strokeLinecap="round"/>
          :curve.lines!.map((line,j)=><polyline key={`${i}-${j}`} points={line.map(p=>`${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')} fill="none" stroke={COLORS[i]} strokeWidth={2.2} strokeLinejoin="round"/>))}
        {features.map((f,i)=><circle key={i} cx={sx(f.x)} cy={sy(f.y)} r={4.5} className={`graph-point graph-point-${f.kind}`}><title>{featureText(f)}</title></circle>)}
        {spec.point&&Number.isFinite(pointY)&&Number.isFinite(slope)&&Math.abs(slope)<1e6&&<line x1={0} x2={W} y1={sy(pointY+slope*(view.x0-pointX))} y2={sy(pointY+slope*(view.x1-pointX))} className="graph-tangent"/>}
        {hoverX!==null&&<line x1={sx(hoverX)} x2={sx(hoverX)} y1={0} y2={H} className="graph-hover"/>}
        {hover?.map((y,i)=>y!==null&&y>=view.y0&&y<=view.y1&&<circle key={i} cx={sx(hoverX!)} cy={sy(y)} r={3.5} fill={COLORS[i]}/>)}
      </g>
      {spec.point&&Number.isFinite(pointY)&&<circle cx={sx(pointX)} cy={sy(pointY)} r={8} className="graph-handle" fill={COLORS[spec.point.expression]} tabIndex={0} role="slider"
        aria-label="Movable point on the curve" aria-valuemin={view.x0} aria-valuemax={view.x1} aria-valuenow={pointX} aria-valuetext={`x = ${formatValue(pointX)}, y = ${formatValue(pointY)}`}
        onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);pointDrag.current=true;}}
        onPointerMove={e=>{
          e.stopPropagation();if(!pointDrag.current)return;
          const box=e.currentTarget.ownerSVGElement!.getBoundingClientRect();
          movePoint(view.x0+(e.clientX-box.left)/box.width*(view.x1-view.x0));
        }}
        onPointerUp={e=>{e.stopPropagation();pointDrag.current=false;}} onPointerCancel={()=>{pointDrag.current=false;}}
        onKeyDown={e=>{
          const step=(view.x1-view.x0)/100*(e.shiftKey?10:1);
          if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();movePoint(pointX+(e.key==='ArrowRight'?step:-step),false);}
        }}><title>Drag me along the curve</title></circle>}
    </svg>
    <span className="graph-readout" aria-live="off">{hover&&hoverX!==null?`x = ${formatValue(hoverX)}`+hover.map((y,i)=>y===null?'':`, ${labels[i]} = ${formatValue(y)}`).join(''):'Hover to read values · drag to pan · arrow keys pan, + and − zoom'}</span>
    {spec.point&&<span className="graph-point-info">
      <label>Point x <input autoComplete="off" type="number" step={(view.x1-view.x0)/100} value={+pointX.toFixed(4)} onChange={e=>Number.isFinite(e.currentTarget.valueAsNumber)&&movePoint(e.currentTarget.valueAsNumber,false)} aria-label="Movable point x value"/></label>
      <span>{Number.isFinite(pointY)?`(${formatValue(pointX)}, ${formatValue(pointY)})`:'undefined here'}{Number.isFinite(slope)&&`, slope ≈ ${formatValue(slope)}`}{snapTarget&&` — ${snapTarget.kind==='root'?'a root':snapTarget.max?'a local maximum':'a local minimum'}`}</span>
    </span>}
    <span className="graph-toolbar">
      <button type="button" onClick={()=>zoom(.8)} aria-label="Zoom in"><Plus size={14}/></button>
      <button type="button" onClick={()=>zoom(1.25)} aria-label="Zoom out"><Minus size={14}/></button>
      <button type="button" onClick={reset} disabled={!modified&&!viewChanged}><RotateCcw size={13}/> Reset</button>
    </span>
    {spec.params.length>0&&<span className="graph-params">{spec.params.map(p=>{
      const id=`param-${p.name}-${spec.expressions[0].expr.length}-${p.min}-${p.max}`;
      return <span key={p.name} className="graph-param">
        <label htmlFor={id}><i>{p.name}</i>{p.caption&&<small>{p.caption}</small>}</label>
        <input id={id} type="range" min={p.min} max={p.max} step={p.step} value={values[p.name]} onChange={e=>setParam(p.name,e.currentTarget.valueAsNumber)} aria-label={`${p.name}${p.caption?`: ${p.caption}`:''}`}/>
        <input autoComplete="off" type="number" min={p.min} max={p.max} step={p.step} value={+values[p.name].toFixed(6)} onChange={e=>setParam(p.name,e.currentTarget.valueAsNumber)} aria-label={`${p.name} value`}/>
      </span>;})}</span>}
    {shadeSentences.length>0&&<ul className="graph-features graph-shaded">{shadeSentences.map((t,i)=><li key={i}>Shaded: {t}.</li>)}</ul>}
    {features.length>0&&<ul className="graph-features">{features.map((f,i)=><li key={i}>{featureText(f)}</li>)}</ul>}
    {spec.experiments.length>0&&<span className="graph-experiment"><strong>Things to try</strong><ul>{spec.experiments.map((text,i)=><li key={i}>{text}</li>)}</ul></span>}
  </span>;
}
