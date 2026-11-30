'use client';
import {useMemo,useState,useRef,type KeyboardEvent,type PointerEvent} from 'react';
import {ChevronLeft,ChevronRight,RotateCcw} from 'lucide-react';
import {parseDiagramSpec,COLORS,type DiagramSpec} from '../lib/diagram/spec';
import {buildScene,describeScene,dragPoint,initialState,sceneBounds,type Bounds,type Handle,type Prim,type Pt} from '../lib/diagram/scene';
import {formatValue} from '../lib/graph/plot';
import {Equation} from './Equation';

const colorOf=(c:string)=>COLORS[c]??c;
const MATH_W=170,MATH_H=34;

// Maps diagram units to canvas pixels. Geometry keeps equal x and y scales; layouts (trees, tables) use roughly one unit per pixel so text stays readable.
function frameFor(bounds:Bounds,layout:boolean) {
  const bw=bounds.x1-bounds.x0,bh=bounds.y1-bounds.y0,cx=(bounds.x0+bounds.x1)/2,cy=(bounds.y0+bounds.y1)/2;
  let W:number,H:number,scale:number;
  if(layout){
    const pad=26;scale=Math.min(1,(760-pad*2)/bw,(560-pad*2)/bh);
    W=Math.max(480,Math.round(bw*scale+pad*2));H=Math.max(130,Math.round(bh*scale+pad*2));
  }else{
    const pad=38;W=480;H=Math.min(420,Math.max(170,Math.round(W*bh/bw)));scale=Math.min((W-pad*2)/bw,(H-pad*2)/bh);
  }
  return {W,H,scale,toScreen:(p:Pt):Pt=>[W/2+(p[0]-cx)*scale,H/2-(p[1]-cy)*scale],toData:(sx:number,sy:number):Pt=>[(sx-W/2)/scale+cx,(H/2-sy)/scale+cy]};
}

function Arrow({from,to,color}:{from:Pt;to:Pt;color:string}) {
  const angle=Math.atan2(to[1]-from[1],to[0]-from[0]),size=9,spread=.42;
  const wing=(sign:number):Pt=>[to[0]-size*Math.cos(angle+sign*spread),to[1]-size*Math.sin(angle+sign*spread)];
  return <polygon points={[to,wing(1),wing(-1)].map(p=>p.join(',')).join(' ')} fill={color}/>;
}

export default function DiagramPanel({json}:{json:string}) {
  const parsed=useMemo(()=>{try{return {spec:parseDiagramSpec(json)};}catch{return {};}},[json]);
  if(!parsed.spec)return <span className="graph-error" role="note">This diagram could not be drawn.</span>;
  return <Diagram key={json} spec={parsed.spec}/>;
}

function Diagram({spec}:{spec:DiagramSpec}) {
  const [state,setState]=useState(()=>initialState(spec));
  const [stage,setStage]=useState(1);
  const dragging=useRef<string|null>(null);
  const {bounds,layout}=useMemo(()=>sceneBounds(spec),[spec]);
  const frame=useMemo(()=>frameFor(bounds,layout),[bounds,layout]);
  const scene=useMemo(()=>buildScene(spec,state,stage),[spec,state,stage]);
  const stages=spec.stages,changed=JSON.stringify(state)!==JSON.stringify(initialState(spec))||stage!==1;
  const S=(p:Pt)=>frame.toScreen(p);
  const description=describeScene(spec,scene,stage);

  const setParam=(name:string,raw:number)=>{
    const p=spec.params.find(item=>item.name===name)!;
    if(Number.isFinite(raw))setState(s=>({...s,values:{...s.values,[name]:Math.min(p.max,Math.max(p.min,raw))}}));
  };
  const keep=(p:Pt):Pt=>[Math.min(bounds.x1,Math.max(bounds.x0,p[0])),Math.min(bounds.y1,Math.max(bounds.y0,p[1]))];
  const onMove=(handle:Handle,e:PointerEvent<SVGCircleElement>)=>{
    if(dragging.current!==handle.id)return;
    const svg=e.currentTarget.ownerSVGElement!,box=svg.getBoundingClientRect();
    const to=frame.toData((e.clientX-box.left)/box.width*frame.W,(e.clientY-box.top)/box.height*frame.H);
    setState(s=>dragPoint(spec,s,handle,handle.mode==='angle'?to:keep(to)));
  };
  const onKey=(handle:Handle,e:KeyboardEvent<SVGCircleElement>)=>{
    const moves:Record<string,Pt|undefined>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]},dir=moves[e.key];
    if(!dir)return;
    e.preventDefault();
    if(handle.mode==='angle'&&handle.param){
      const p=spec.params.find(item=>item.name===handle.param)!;
      setParam(p.name,state.values[p.name]+(dir[0]+dir[1])*p.step);
      return;
    }
    const step=Math.max(bounds.x1-bounds.x0,bounds.y1-bounds.y0)/50;
    setState(s=>dragPoint(spec,s,handle,keep([handle.at[0]+dir[0]*step,handle.at[1]+dir[1]*step])));
  };

  const renderPrim=(prim:Prim,i:number)=>{
    switch(prim.k){
      case 'line': {
        let a=S(prim.a),b=S(prim.b);const c=colorOf(prim.color);
        if(prim.infinite){
          // A line runs off both edges of the canvas.
          const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,far=(frame.W+frame.H)*2;
          [a,b]=[[a[0]-dx/len*far,a[1]-dy/len*far],[b[0]+dx/len*far,b[1]+dy/len*far]];
        }
        return <g key={i}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={prim.width} strokeDasharray={prim.dashed?'6 4':undefined} strokeLinecap="round"/>
          {prim.arrow&&<Arrow from={a} to={b} color={c}/>}{prim.arrow==='both'&&<Arrow from={b} to={a} color={c}/>}</g>;
      }
      case 'poly': {
        const pts=prim.pts.map(p=>S(p).map(v=>v.toFixed(1)).join(',')).join(' '),c={stroke:colorOf(prim.color),strokeWidth:prim.width,strokeDasharray:prim.dashed?'6 4':undefined,strokeLinejoin:'round' as const};
        return prim.close
          ?<polygon key={i} points={pts} fill={prim.fill?colorOf(prim.fill):'none'} fillOpacity={prim.fillOpacity} {...c}/>
          :<polyline key={i} points={pts} fill="none" {...c}/>;
      }
      case 'circle': {
        const c=S(prim.c);
        return <circle key={i} cx={c[0]} cy={c[1]} r={prim.r*frame.scale} fill={prim.fill?colorOf(prim.fill):'none'} fillOpacity={prim.fillOpacity} stroke={colorOf(prim.color)} strokeWidth={prim.width} strokeDasharray={prim.dashed?'6 4':undefined}/>;
      }
      case 'dot': {
        const c=S(prim.at);
        return <circle key={i} cx={c[0]} cy={c[1]} r={prim.r} fill={prim.open?'#fff':colorOf(prim.color)} stroke={colorOf(prim.color)} strokeWidth={2}/>;
      }
      case 'text': {
        const p=S(prim.at),x=p[0]+prim.dx,y=p[1]+prim.dy;
        if(!prim.math)return <text key={i} x={x} y={y} textAnchor={prim.anchor} fontSize={prim.size} fill={colorOf(prim.color)} className={prim.halo?'diagram-text diagram-halo':'diagram-text'}>{prim.text}</text>;
        const left=prim.anchor==='start'?x:prim.anchor==='end'?x-MATH_W:x-MATH_W/2;
        return <foreignObject key={i} x={left} y={y-MATH_H/2-4} width={MATH_W} height={MATH_H} style={{overflow:'visible',pointerEvents:'none'}}>
          <div className="diagram-math" style={{justifyContent:prim.anchor==='start'?'flex-start':prim.anchor==='end'?'flex-end':'center',color:colorOf(prim.color),fontSize:prim.size+2}}><span className={prim.halo?'diagram-math-halo':undefined}><Equation text={prim.text}/></span></div>
        </foreignObject>;
      }
    }
  };

  return <span className="graph-panel diagram-panel" role="group" aria-label={spec.title||'Diagram'}>
    {spec.title&&<strong className="graph-title">{spec.title}</strong>}
    <span className="graph-caption">{spec.caption}</span>
    <svg viewBox={`0 0 ${frame.W} ${frame.H}`} className="graph-svg diagram-svg" role="group" aria-label={description}>
      {scene.prims.map(renderPrim)}
      {scene.handles.map(h=>{
        const c=S(h.at);
        return <circle key={h.id} cx={c[0]} cy={c[1]} r={13} className="diagram-handle" tabIndex={0} role="slider" aria-label={h.mode==='angle'?'Angle handle':`Draggable point ${h.id}`}
          aria-valuetext={h.mode==='angle'?`angle ${formatValue(state.values[h.param!])}`:`x = ${formatValue(h.at[0])}, y = ${formatValue(h.at[1])}`} aria-valuenow={h.mode==='angle'?state.values[h.param!]:h.at[0]}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);dragging.current=h.id;}} onPointerMove={e=>onMove(h,e)}
          onPointerUp={()=>{dragging.current=null;}} onPointerCancel={()=>{dragging.current=null;}} onKeyDown={e=>onKey(h,e)}><title>Drag me</title></circle>;
      })}
    </svg>
    {stages.length>0&&<span className="diagram-stages" aria-live="polite">
      {stages.length>1&&<span className="graph-toolbar">
        <button type="button" onClick={()=>setStage(s=>Math.max(1,s-1))} disabled={stage<=1} aria-label="Previous step"><ChevronLeft size={14}/></button>
        <button type="button" onClick={()=>setStage(s=>Math.min(stages.length,s+1))} disabled={stage>=stages.length} aria-label="Next step"><ChevronRight size={14}/></button>
        <span className="diagram-stage-count">Step {stage} of {stages.length}</span>
      </span>}
      <strong className="diagram-stage-title">{stages[stage-1].title}</strong>
      {stages[stage-1].note&&<span className="diagram-stage-note">{stages[stage-1].note}</span>}
    </span>}
    <span className="graph-toolbar"><button type="button" onClick={()=>{setState(initialState(spec));setStage(1);}} disabled={!changed}><RotateCcw size={13}/> Reset</button></span>
    {spec.params.length>0&&<span className="graph-params">{spec.params.map(p=>{
      const id=`diagram-param-${p.name}-${p.min}-${p.max}-${spec.caption.length}`;
      return <span key={p.name} className="graph-param">
        <label htmlFor={id}><i>{p.name}</i>{p.caption&&<small>{p.caption}</small>}</label>
        <input id={id} type="range" min={p.min} max={p.max} step={p.step} value={state.values[p.name]} onChange={e=>setParam(p.name,e.currentTarget.valueAsNumber)} aria-label={`${p.name}${p.caption?`: ${p.caption}`:''}`}/>
        <input autoComplete="off" type="number" min={p.min} max={p.max} step={p.step} value={+state.values[p.name].toFixed(6)} onChange={e=>setParam(p.name,e.currentTarget.valueAsNumber)} aria-label={`${p.name} value`}/>
      </span>;})}</span>}
    {spec.experiments.length>0&&<span className="graph-experiment"><strong>Things to try</strong><ul>{spec.experiments.map((t,i)=><li key={i}>{t}</li>)}</ul></span>}
  </span>;
}
