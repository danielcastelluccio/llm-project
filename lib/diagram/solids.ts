import type {Pt} from './geometry';

// Oblique ("cabinet") projection: the front face keeps its true shape and depth recedes up and to the right at half scale.
const DEPTH=.55,ANGLE=40*Math.PI/180;
export const project=(x:number,y:number,z:number):Pt=>[x+y*DEPTH*Math.cos(ANGLE),z+y*DEPTH*Math.sin(ANGLE)];

export type Solid={
  lines:{a:Pt;b:Pt;dashed:boolean;role:'edge'|'axis'|'diagonal'|'radius'}[];
  loops:{pts:Pt[];dashed:boolean;close:boolean}[];
  faces:Pt[][];
  // Where each named measurement is written, with a pixel nudge.
  labels:Record<string,{at:Pt;dx:number;dy:number;anchor:'start'|'middle'|'end'}>;
};
const empty=():Solid=>({lines:[],loops:[],faces:[],labels:{}});
const mid=(a:Pt,b:Pt):Pt=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const ring=(r:number,z:number,from=0,to=2*Math.PI,steps=72)=>Array.from({length:steps+1},(_,i)=>{const t=from+(to-from)*i/steps;return {t,p:project(r*Math.cos(t),r*Math.sin(t),z)};});
const extremes=(pts:{p:Pt}[])=>{
  let lo=pts[0].p,hi=pts[0].p;
  for(const {p} of pts){if(p[0]<lo[0])lo=p;if(p[0]>hi[0])hi=p;}
  return [lo,hi] as [Pt,Pt];
};

export function box(w:number,d:number,h:number,diagonal:boolean):Solid {
  const s=empty(),P=project;
  const edge=(a:Pt,b:Pt,dashed=false)=>s.lines.push({a,b,dashed,role:'edge'});
  const f=[P(0,0,0),P(w,0,0),P(w,0,h),P(0,0,h)],b=[P(0,d,0),P(w,d,0),P(w,d,h),P(0,d,h)];
  for(let i=0;i<4;i++)edge(f[i],f[(i+1)%4]);
  edge(b[3],b[2]);edge(f[3],b[3]);edge(b[2],f[2]);edge(f[1],b[1]);edge(b[1],b[2]);
  edge(f[0],b[0],true);edge(b[0],b[1],true);edge(b[0],b[3],true);
  s.faces.push(f,[f[3],f[2],b[2],b[3]],[f[1],b[1],b[2],f[2]]);
  if(diagonal)s.lines.push({a:f[0],b:b[2],dashed:false,role:'diagonal'});
  s.labels.width={at:mid(f[0],f[1]),dx:0,dy:16,anchor:'middle'};
  s.labels.depth={at:mid(f[1],b[1]),dx:8,dy:16,anchor:'start'};
  s.labels.height={at:mid(f[0],f[3]),dx:-8,dy:4,anchor:'end'};
  s.labels.diagonal={at:mid(f[0],b[2]),dx:-6,dy:-8,anchor:'end'};
  return s;
}

export function cylinder(r:number,h:number,axis:boolean):Solid {
  const s=empty(),top=ring(r,h),bottom=ring(r,0);
  s.loops.push({pts:top.map(q=>q.p),dashed:false,close:true});
  s.loops.push({pts:ring(r,0,Math.PI,2*Math.PI).map(q=>q.p),dashed:false,close:false});
  // The half of the bottom rim that faces away is hidden.
  s.loops.push({pts:ring(r,0,0,Math.PI).map(q=>q.p),dashed:true,close:false});
  const [tl,tr]=extremes(top),[bl,br]=extremes(bottom);
  s.lines.push({a:tl,b:bl,dashed:false,role:'edge'},{a:tr,b:br,dashed:false,role:'edge'});
  const c=project(0,0,h),base=project(0,0,0);
  if(axis)s.lines.push({a:c,b:base,dashed:true,role:'axis'});
  s.lines.push({a:c,b:project(r,0,h),dashed:true,role:'radius'});
  s.labels.radius={at:mid(c,project(r,0,h)),dx:0,dy:-8,anchor:'middle'};
  s.labels.height={at:mid(tl,bl),dx:-8,dy:4,anchor:'end'};
  return s;
}

export function cone(r:number,h:number,axis:boolean):Solid {
  const s=empty(),bottom=ring(r,0),apex=project(0,0,h),[bl,br]=extremes(bottom);
  s.loops.push({pts:ring(r,0,Math.PI,2*Math.PI).map(q=>q.p),dashed:false,close:false});
  s.loops.push({pts:ring(r,0,0,Math.PI).map(q=>q.p),dashed:true,close:false});
  s.lines.push({a:apex,b:bl,dashed:false,role:'edge'},{a:apex,b:br,dashed:false,role:'edge'});
  const base=project(0,0,0);
  if(axis)s.lines.push({a:apex,b:base,dashed:true,role:'axis'});
  s.lines.push({a:base,b:project(r,0,0),dashed:true,role:'radius'});
  s.labels.radius={at:mid(base,project(r,0,0)),dx:0,dy:16,anchor:'middle'};
  s.labels.height={at:mid(apex,base),dx:-6,dy:4,anchor:'end'};
  s.labels.slant={at:mid(apex,br),dx:10,dy:-4,anchor:'start'};
  return s;
}

export function pyramid(w:number,d:number,h:number,axis:boolean):Solid {
  const s=empty(),P=project,apex=P(w/2,d/2,h);
  const c=[P(0,0,0),P(w,0,0),P(w,d,0),P(0,d,0)];
  const edge=(a:Pt,b:Pt,dashed=false)=>s.lines.push({a,b,dashed,role:'edge'});
  edge(c[0],c[1]);edge(c[1],c[2]);edge(c[2],c[3],true);edge(c[3],c[0],true);
  edge(apex,c[0]);edge(apex,c[1]);edge(apex,c[2]);edge(apex,c[3],true);
  s.faces.push([apex,c[0],c[1]],[apex,c[1],c[2]]);
  const base=P(w/2,d/2,0);
  if(axis)s.lines.push({a:apex,b:base,dashed:true,role:'axis'});
  s.labels.width={at:mid(c[0],c[1]),dx:0,dy:16,anchor:'middle'};
  s.labels.depth={at:mid(c[1],c[2]),dx:8,dy:16,anchor:'start'};
  s.labels.height={at:mid(apex,base),dx:-6,dy:4,anchor:'end'};
  return s;
}

export function sphere(r:number):Solid {
  const s=empty(),k=.34;
  const circle=Array.from({length:73},(_,i)=>{const t=2*Math.PI*i/72;return [r*Math.cos(t),r*Math.sin(t)] as Pt;});
  const equator=(from:number,to:number)=>Array.from({length:37},(_,i)=>{const t=from+(to-from)*i/36;return [r*Math.cos(t),r*k*Math.sin(t)] as Pt;});
  s.loops.push({pts:circle,dashed:false,close:true});
  s.loops.push({pts:equator(Math.PI,2*Math.PI),dashed:false,close:false});
  s.loops.push({pts:equator(0,Math.PI),dashed:true,close:false});
  s.lines.push({a:[0,0],b:[r,0],dashed:true,role:'radius'});
  s.labels.radius={at:[r/2,0],dx:0,dy:-8,anchor:'middle'};
  return s;
}
