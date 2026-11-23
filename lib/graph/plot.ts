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

// A big change between two neighbouring samples is a real jump (an asymptote or a piecewise step) only if it survives
// zooming in on the interval; a steep but continuous curve flattens out as the interval shrinks.
function isJump(fn:Evaluator,scope:Scope,a:number,b:number,yRange:number):boolean {
  let lo=a,hi=b,flo=at(fn,scope,lo),fhi=at(fn,scope,hi);
  for(let i=0;i<24;i++){
    const m=(lo+hi)/2,fm=at(fn,scope,m);
    if(!Number.isFinite(fm))return true;
    if(Math.abs(fm-flo)>Math.abs(fhi-fm)){hi=m;fhi=fm;}else{lo=m;flo=fm;}
  }
  return Math.abs(fhi-flo)>yRange*.02;
}

// Polylines for the visible x range. A line is never drawn across a gap in the domain, a vertical asymptote or a jump.
export function sampleCurve(fn:Evaluator,scope:Scope,view:View):Point[][] {
  const lines:Point[][]=[];let line:Point[]=[];
  const yRange=view.y1-view.y0;let prev:Point|null=null;
  const flush=()=>{if(line.length>1)lines.push(line);line=[];};
  for(let i=0;i<=SAMPLES;i++){
    const x=view.x0+(view.x1-view.x0)*i/SAMPLES,y=at(fn,scope,x);
    if(!Number.isFinite(y)){flush();prev=null;continue;}
    const point={x,y:Math.max(-CLAMP,Math.min(CLAMP,y))};
    if(prev&&Math.abs(point.y-prev.y)>yRange*.05&&isJump(fn,scope,prev.x,x,yRange))flush();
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

export type CurveEval={evaluate:Evaluator;implicit?:boolean};

// Notable points computed numerically from the curves, so they stay correct whatever expression the model supplies.
// An implicit curve (evaluated as F(x, y) with scope.y set) contributes its x-intercepts and where it meets a function.
export function findFeatures(curves:CurveEval[],scope:Scope,view:View,labels:string[]):Feature[] {
  const yRange=view.y1-view.y0,tolerance=(view.x1-view.x0)/SAMPLES*2,features:Feature[]=[];
  const inView=(p:Point)=>Number.isFinite(p.y)&&p.y>=view.y0&&p.y<=view.y1;
  const withY=(fn:Evaluator,implicit:Evaluator):Evaluator=>s=>{s.y=fn(s);return implicit(s);};
  curves.forEach((curve,index)=>{
    const label=labels[index];
    if(curve.implicit){
      const onAxis:Evaluator=s=>{s.y=0;return curve.evaluate(s);};
      for(const x of dedupe(roots(onAxis,scope,view,yRange),tolerance))features.push({kind:'root',x,y:0,expression:index,label});
      return;
    }
    const fn=curve.evaluate;
    for(const x of dedupe(roots(fn,scope,view,yRange),tolerance))features.push({kind:'root',x,y:0,expression:index,label});
    for(const e of extrema(fn,scope,view).slice(0,6))if(inView(e))features.push({kind:'extremum',x:e.x,y:e.y,expression:index,label,max:e.max});
    if(view.x0<=0&&view.x1>=0){const y=at(fn,scope,0);if(inView({x:0,y}))features.push({kind:'y-intercept',x:0,y,expression:index,label});}
  });
  for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++){
    const a=curves[i],b=curves[j];
    if(a.implicit&&b.implicit)continue;
    const difference:Evaluator=a.implicit?withY(b.evaluate,a.evaluate):b.implicit?withY(a.evaluate,b.evaluate):s=>a.evaluate(s)-b.evaluate(s);
    const fn=a.implicit?b.evaluate:a.evaluate;
    for(const x of dedupe(roots(difference,scope,view,yRange),tolerance)){
      const y=at(fn,scope,x);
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

// Marching squares: line segments [x1,y1,x2,y2,...] (data coordinates) along F(x, y) = 0 across the window.
export function implicitSegments(F:Evaluator,scope:Scope,view:View,cols=160,rows=100):number[] {
  const width=cols+1,values=new Float64Array(width*(rows+1));
  const xAt=(i:number)=>view.x0+(view.x1-view.x0)*i/cols,yAt=(j:number)=>view.y1-(view.y1-view.y0)*j/rows;
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){scope.x=xAt(i);scope.y=yAt(j);values[j*width+i]=F(scope);}
  const out:number[]=[];
  const segment=(p:number[],q:number[])=>out.push(p[0],p[1],q[0],q[1]);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const a=values[j*width+i],b=values[j*width+i+1],c=values[(j+1)*width+i+1],d=values[(j+1)*width+i];
    if(![a,b,c,d].every(Number.isFinite))continue;
    const pa=a>=0,pb=b>=0,pc=c>=0,pd=d>=0;
    if(pa===pb&&pb===pc&&pc===pd)continue;
    const x0=xAt(i),x1=xAt(i+1),y0=yAt(j),y1=yAt(j+1);
    const top=pa!==pb?[x0+(x1-x0)*(a/(a-b)),y0]:null,right=pb!==pc?[x1,y0+(y1-y0)*(b/(b-c))]:null;
    const bottom=pd!==pc?[x0+(x1-x0)*(d/(d-c)),y1]:null,left=pa!==pd?[x0,y0+(y1-y0)*(a/(a-d))]:null;
    const points=[top,right,bottom,left].filter((p):p is number[]=>p!==null);
    if(points.length===2)segment(points[0],points[1]);
    else if(points.length===4){
      // Saddle: the centre value decides which pair of corners the curve separates.
      if(((a+b+c+d)/4>=0)===pa){segment(top!,right!);segment(bottom!,left!);}
      else{segment(top!,left!);segment(right!,bottom!);}
    }
  }
  return out;
}
