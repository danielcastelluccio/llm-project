import type {Scope} from './expression';

export type View={x0:number;x1:number;y0:number;y1:number};
export type Point={x:number;y:number};
export type Evaluator=(scope:Scope)=>number;
export type FeatureKind='root'|'extremum'|'y-intercept'|'intersection';
export type Feature={kind:FeatureKind;x:number;y:number;expression:number;label:string;max?:boolean};

const SAMPLES=600,CLAMP=1e9;
const sign=(v:number)=>v>0?1:v<0?-1:0;
const at=(fn:Evaluator,scope:Scope,x:number)=>{scope.x=x;return fn(scope);};

// Narrows a sign change on [a,b] to a point; reports the residual so poles can be told apart from roots.
function bisect(fn:Evaluator,scope:Scope,a:number,b:number):{x:number;residual:number} {
  let fa=at(fn,scope,a);
  for(let i=0;i<50;i++){
    const m=(a+b)/2,fm=at(fn,scope,m);
    if(!Number.isFinite(fm))return {x:m,residual:Infinity};
    if(sign(fm)===sign(fa)){a=m;fa=fm;}else b=m;
  }
  const x=(a+b)/2;
  return {x,residual:Math.abs(at(fn,scope,x))};
}

// Polylines for the visible x range. A line is never drawn across a gap in the domain or a vertical asymptote.
export function sampleCurve(fn:Evaluator,scope:Scope,view:View):Point[][] {
  const lines:Point[][]=[];let line:Point[]=[];
  const yRange=view.y1-view.y0;let prev:Point|null=null;
  const flush=()=>{if(line.length>1)lines.push(line);line=[];};
  for(let i=0;i<=SAMPLES;i++){
    const x=view.x0+(view.x1-view.x0)*i/SAMPLES,y=at(fn,scope,x);
    if(!Number.isFinite(y)){flush();prev=null;continue;}
    const point={x,y:Math.max(-CLAMP,Math.min(CLAMP,y))};
    if(prev&&sign(prev.y)*sign(point.y)<0&&Math.abs(point.y-prev.y)>yRange*.5){
      const {residual}=bisect(fn,scope,prev.x,point.x);
      if(residual>yRange)flush();
    }
    line.push(point);prev=point;
  }
  flush();
  return lines;
}

function roots(fn:Evaluator,scope:Scope,view:View,yRange:number):number[] {
  const found:number[]=[];let prevX=view.x0,prevY=at(fn,scope,prevX);
  if(prevY===0)found.push(prevX);
  for(let i=1;i<=SAMPLES;i++){
    const x=view.x0+(view.x1-view.x0)*i/SAMPLES,y=at(fn,scope,x);
    if(Number.isFinite(prevY)&&Number.isFinite(y)){
      if(y===0)found.push(x);
      else if(sign(prevY)*sign(y)<0){const r=bisect(fn,scope,prevX,x);if(r.residual<=1e-6*(1+yRange))found.push(r.x);}
    }
    prevX=x;prevY=y;
  }
  return found;
}

function extrema(fn:Evaluator,scope:Scope,view:View):{x:number;y:number;max:boolean}[] {
  const found:{x:number;y:number;max:boolean}[]=[],step=(view.x1-view.x0)/SAMPLES;
  const ys=Array.from({length:SAMPLES+1},(_,i)=>at(fn,scope,view.x0+step*i));
  for(let i=1;i<SAMPLES;i++){
    const d1=ys[i]-ys[i-1],d2=ys[i+1]-ys[i];
    if(![d1,d2].every(Number.isFinite))continue;
    const max=d1>0&&d2<=0,min=d1<0&&d2>=0;
    if(!max&&!min)continue;
    let lo=view.x0+step*(i-1),hi=view.x0+step*(i+1);const better=(p:number,q:number)=>max?p>q:p<q;
    for(let k=0;k<60;k++){
      const m1=lo+(hi-lo)/3,m2=hi-(hi-lo)/3;
      if(better(at(fn,scope,m1),at(fn,scope,m2)))hi=m2;else lo=m1;
    }
    const x=(lo+hi)/2;
    found.push({x,y:at(fn,scope,x),max});
  }
  return found;
}

const dedupe=(xs:number[],tolerance:number)=>xs.filter((x,i)=>i===0||Math.abs(x-xs[i-1])>tolerance);
const MAX_FEATURES=12;

// Notable points computed numerically from the curves, so they stay correct whatever expression the model supplies.
export function findFeatures(fns:Evaluator[],scope:Scope,view:View,labels:string[]):Feature[] {
  const yRange=view.y1-view.y0,tolerance=(view.x1-view.x0)/SAMPLES*2,features:Feature[]=[];
  const inView=(p:Point)=>Number.isFinite(p.y)&&p.y>=view.y0&&p.y<=view.y1;
  fns.forEach((fn,index)=>{
    for(const x of dedupe(roots(fn,scope,view,yRange),tolerance))features.push({kind:'root',x,y:0,expression:index,label:labels[index]});
    for(const e of extrema(fn,scope,view).slice(0,6))if(inView(e))features.push({kind:'extremum',x:e.x,y:e.y,expression:index,label:labels[index],max:e.max});
    if(view.x0<=0&&view.x1>=0){const y=at(fn,scope,0);if(inView({x:0,y}))features.push({kind:'y-intercept',x:0,y,expression:index,label:labels[index]});}
  });
  for(let i=0;i<fns.length;i++)for(let j=i+1;j<fns.length;j++){
    const difference:Evaluator=s=>{return fns[i](s)-fns[j](s);};
    for(const x of dedupe(roots(difference,scope,view,yRange),tolerance)){
      const y=at(fns[i],scope,x);
      if(inView({x,y}))features.push({kind:'intersection',x,y,expression:i,label:`${labels[i]} and ${labels[j]}`});
    }
  }
  return features.slice(0,MAX_FEATURES);
}

// Rounds to a few significant digits and drops trailing zeros, for readouts.
export const formatValue=(v:number)=>{
  if(Math.abs(v)<1e-9)return '0';
  return String(+v.toPrecision(3));
};

export function niceTicks(lo:number,hi:number,target=6):number[] {
  const raw=(hi-lo)/target,magnitude=10**Math.floor(Math.log10(raw)),unit=raw/magnitude;
  const step=(unit<1.5?1:unit<3.5?2:unit<7.5?5:10)*magnitude,ticks:number[]=[];
  for(let t=Math.ceil(lo/step)*step;t<=hi+step*1e-9;t+=step)ticks.push(Math.abs(t)<step*1e-9?0:+t.toPrecision(12));
  return ticks;
}

export type Shading={polygons:Point[][];intervals:{from:number|null;to:number|null}[]};

// The region where `upper` is above `lower`. Boundaries are refined by bisection so the shading starts exactly at
// the crossings; an interval end of null means the region continues to the edge of the window.
export function shadeRegion(upper:Evaluator,lower:Evaluator,scope:Scope,view:View):Shading {
  const difference:Evaluator=s=>upper(s)-lower(s);
  const isInside=(x:number)=>{const d=at(difference,scope,x);return Number.isFinite(d)&&d>0;};
  // Where the region begins or ends between a point outside it and a point inside it; works at roots, poles and domain edges.
  const boundary=(outside:number,inside:number)=>{
    for(let k=0;k<50;k++){const m=(outside+inside)/2;if(isInside(m))inside=m;else outside=m;}
    return inside;
  };
  const span=view.y1-view.y0,clampY=(y:number)=>Math.max(view.y0-span,Math.min(view.y1+span,y));
  const polygons:Point[][]=[],intervals:Shading['intervals']=[];
  let run:number[]|null=null,startsAtEdge=false,prevX=view.x0,prevFinite=false;
  const close=(end:number,atEdge:boolean)=>{
    if(!run)return;
    if(run[run.length-1]!==end)run.push(end);
    const top:Point[]=[],bottom:Point[]=[];
    for(const x of run){
      const a=at(upper,scope,x),b=at(lower,scope,x);
      if(Number.isFinite(a))top.push({x,y:clampY(a)});
      if(Number.isFinite(b))bottom.push({x,y:clampY(b)});
    }
    if(top.length+bottom.length>=3)polygons.push([...top,...bottom.reverse()]);
    intervals.push({from:startsAtEdge?null:run[0],to:atEdge?null:end});
    run=null;
  };
  for(let i=0;i<=SAMPLES;i++){
    const x=view.x0+(view.x1-view.x0)*i/SAMPLES,d=at(difference,scope,x),finite=Number.isFinite(d),inside=finite&&d>0;
    if(inside&&!run){
      startsAtEdge=i===0;
      run=[i>0?boundary(prevX,x):x];
    }
    if(inside&&run&&run[run.length-1]!==x)run.push(x);
    if(!inside&&run)close(boundary(x,prevX),false);
    prevX=x;prevFinite=finite;
  }
  if(run)close(view.x1,true);
  return {polygons,intervals};
}

// Central-difference slope, used for the tangent line on a draggable point.
export function slopeAt(fn:Evaluator,scope:Scope,x:number):number {
  const h=1e-5*Math.max(1,Math.abs(x));
  return (at(fn,scope,x+h)-at(fn,scope,x-h))/(2*h);
}
