import {CONSTANTS,compileExpression,type Compiled,type Scope} from '../graph/expression';
import {formatValue,implicitSegments,niceTicks,sampleCurve} from '../graph/plot';
import {COLORS,POINT_MAKERS,type DiagramSpec,type Element,type End,type Expr,type TreeNode} from './spec';
import {centroid,circleCircle,circumcenter,clipConvex,dilate,foot,incenter,lineCircle,lineLine,midpoint,orthocenter,reflect,rotate} from './geometry';
import {box,cone,cylinder,pyramid,sphere,type Solid} from './solids';
import {fiveNumber,normalCdf,normalPdf,regression} from './stats';
import {layoutFlow} from './flow';

export type Pt=[number,number];
export type Prim=
  |{k:'line';a:Pt;b:Pt;color:string;width:number;dashed:boolean;arrow?:'end'|'both';infinite?:boolean}
  |{k:'poly';pts:Pt[];color:string;width:number;close:boolean;fill?:string;fillOpacity:number;dashed:boolean;unbounded?:boolean}
  |{k:'circle';c:Pt;r:number;color:string;width:number;fill?:string;fillOpacity:number;dashed:boolean}
  |{k:'dot';at:Pt;color:string;r:number;open:boolean}
  |{k:'text';at:Pt;text:string;math:boolean;dx:number;dy:number;anchor:'start'|'middle'|'end';size:number;color:string;halo:boolean};
// A draggable thing. A coordinate that is exactly a slider's name moves that slider; any other coordinate is moved freely.
export type Handle={id:string;at:Pt;mode:'free'|'x'|'y'|'angle';bindX?:string;bindY?:string;param?:string;unit?:'deg'|'rad'};
export type State={values:Record<string,number>;drags:Record<string,{x?:number;y?:number}>};
export type Scene={prims:Prim[];handles:Handle[];layout:boolean;texts:string[]};
export type Bounds={x0:number;x1:number;y0:number;y1:number};

export const initialState=(spec:DiagramSpec):State=>({values:Object.fromEntries(spec.params.map(p=>[p.name,p.value])),drags:{}});

const FONT=13,LAYOUT_TYPES=['tree','flowchart'];
const TONES=['blue','orange','green','purple','gold','red','gray','ink'];
const FILLS=['blue','green','orange','purple'];
const VECTOR_COLORS=['blue','orange','purple','green'];
const hex=(name:string)=>COLORS[name]??COLORS.ink;
const finitePt=(p:Pt|null):p is Pt=>!!p&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const templateCache=new Map<string,Compiled|null>();
const compileTemplate=(body:string)=>{
  if(!templateCache.has(body)){let c:Compiled|null=null;try{c=compileExpression(body);}catch{}if(templateCache.size<500)templateCache.set(body,c);return c;}
  return templateCache.get(body)!;
};

export function makeScope(spec:DiagramSpec,values:Record<string,number>):Scope {
  const scope:Scope={...CONSTANTS,...values};
  for(const l of spec.lets)scope[l.name]=spec.compiled.get(l.expr)!.evaluate(scope);
  return scope;
}

export function buildScene(spec:DiagramSpec,state:State,stage:number|null):Scene {
  const scope=makeScope(spec,state.values);
  const num=(e:Expr)=>typeof e==='number'?e:spec.compiled.get(e)!.evaluate(scope);
  const prims:Prim[]=[],handles:Handle[]=[],texts:string[]=[];
  const points=new Map<string,Pt>();
  const coordOf=(c:[Expr,Expr],id?:string):Pt=>{const d=id?state.drags[id]:undefined;return [d?.x??num(c[0]),d?.y??num(c[1])];};
  for(const el of spec.elements)if(el.shape.type==='point'&&el.id)points.set(el.id,coordOf(el.shape.at,el.id));
  const pos=(e:End):Pt|null=>{const p=typeof e==='string'?points.get(e)??null:[num(e[0]),num(e[1])] as Pt;return finitePt(p)?p:null;};

  // Constructed points (midpoints, feet of perpendiculars, intersections...) are worked out in element order, so dragging a
  // base point moves everything built from it.
  const byId=new Map(spec.elements.filter(e=>e.id).map(e=>[e.id!,e]));
  const shapeOf=(id:string):{kind:'line';a:Pt;b:Pt}|{kind:'circle';c:Pt;r:number}|null=>{
    const sh=byId.get(id)?.shape;
    if(sh?.type==='segment'||sh?.type==='line'){const a=pos(sh.ends[0]),b=pos(sh.ends[1]);return finitePt(a)&&finitePt(b)?{kind:'line',a,b}:null;}
    if(sh?.type==='circle'){const c=pos(sh.center),r=num(sh.radius);return finitePt(c)&&Number.isFinite(r)&&r>0?{kind:'circle',c,r}:null;}
    return null;
  };
  const makePoint=(el:Element):Pt|null=>{
    const sh=el.shape;
    switch(sh.type){
      case 'midpoint': {const a=pos(sh.ends[0]),b=pos(sh.ends[1]);return finitePt(a)&&finitePt(b)?midpoint(a,b):null;}
      case 'foot': {const p=pos(sh.ends[0]),a=pos(sh.ends[1]),b=pos(sh.ends[2]);return finitePt(p)&&finitePt(a)&&finitePt(b)?foot(p,a,b):null;}
      case 'reflected': {const p=pos(sh.ends[0]),a=pos(sh.ends[1]),b=pos(sh.ends[2]);return finitePt(p)&&finitePt(a)&&finitePt(b)?reflect(p,a,b):null;}
      case 'along': {const a=pos(sh.from),b=pos(sh.to),t=num(sh.t);return finitePt(a)&&finitePt(b)&&Number.isFinite(t)?[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]:null;}
      case 'rotated': {const p=pos(sh.point),c=pos(sh.center),deg=num(sh.angle);return finitePt(p)&&finitePt(c)&&Number.isFinite(deg)?rotate(p,c,deg*Math.PI/180):null;}
      case 'center': {
        const [a,b,c]=sh.ends.map(pos);
        if(!finitePt(a)||!finitePt(b)||!finitePt(c))return null;
        return sh.kind==='centroid'?centroid(a,b,c):sh.kind==='circumcenter'?circumcenter(a,b,c):sh.kind==='incenter'?incenter(a,b,c):orthocenter(a,b,c);
      }
      case 'intersect': {
        const [x,y]=[shapeOf(sh.of[0]),shapeOf(sh.of[1])];
        if(!x||!y)return null;
        const hits=x.kind==='line'&&y.kind==='line'?[lineLine(x.a,x.b,y.a,y.b)].filter(finitePt)
          :x.kind==='line'&&y.kind==='circle'?lineCircle(x.a,x.b,y.c,y.r):x.kind==='circle'&&y.kind==='line'?lineCircle(y.a,y.b,x.c,x.r)
          :x.kind==='circle'&&y.kind==='circle'?circleCircle(x.c,x.r,y.c,y.r):[];
        return hits[sh.index]??null;
      }
    }
    return null;
  };
  for(const el of spec.elements){
    if(!el.id||!POINT_MAKERS.includes(el.shape.type))continue;
    const p=makePoint(el);
    if(finitePt(p))points.set(el.id,p);
  }

  // {expr}, {expr:2}, {len A B}, {ang A B C} (degrees at B), {x A} and {y A} in any label.
  const fill=(src:string,extra?:Scope)=>src.replace(/\{([^{}]{1,80})\}/g,(_,body:string)=>{
    const digits=/:(\d)\s*$/.exec(body),inner=digits?body.slice(0,digits.index):body;
    const show=(v:number)=>!Number.isFinite(v)?'?':digits?String(Number(v.toFixed(Number(digits[1])))):formatValue(v);
    const measure=/^\s*(len|ang|x|y)\s+([A-Za-z][A-Za-z0-9_]*)(?:\s+([A-Za-z][A-Za-z0-9_]*))?(?:\s+([A-Za-z][A-Za-z0-9_]*))?\s*$/.exec(inner);
    if(measure){
      const [,kind,a,b,c]=measure,pa=points.get(a),pb=b?points.get(b):undefined,pc=c?points.get(c):undefined;
      if(kind==='x'&&pa&&!b)return show(pa[0]);
      if(kind==='y'&&pa&&!b)return show(pa[1]);
      if(kind==='len'&&pa&&pb&&!c)return show(Math.hypot(pa[0]-pb[0],pa[1]-pb[1]));
      if(kind==='ang'&&pa&&pb&&pc){
        const u=Math.atan2(pa[1]-pb[1],pa[0]-pb[0]),w=Math.atan2(pc[1]-pb[1],pc[0]-pb[0]);
        let d=Math.abs(u-w);if(d>Math.PI)d=2*Math.PI-d;
        return show(d*180/Math.PI);
      }
      return '?';
    }
    const compiled=compileTemplate(inner);
    return compiled?show(compiled.evaluate(extra?{...scope,...extra}:scope)):'?';
  });

  const text=(at:Pt,raw:string,o:{math?:boolean;dx?:number;dy?:number;anchor?:'start'|'middle'|'end';size?:number;color?:string;halo?:boolean;extra?:Scope}={})=>{
    const value=fill(raw,o.extra);texts.push(value);
    prims.push({k:'text',at,text:value,math:!!o.math,dx:o.dx??0,dy:o.dy??0,anchor:o.anchor??'middle',size:o.size??FONT,color:o.color??COLORS.ink,halo:o.halo??true});
  };
  const line=(a:Pt,b:Pt,color:string,o:{width?:number;dashed?:boolean;arrow?:'end'|'both';infinite?:boolean}={})=>prims.push({k:'line',a,b,color,width:o.width??2,dashed:!!o.dashed,arrow:o.arrow,infinite:o.infinite});
  const poly=(pts:Pt[],color:string,o:{close?:boolean;fill?:string;fillOpacity?:number;width?:number;dashed?:boolean;unbounded?:boolean}={})=>prims.push({k:'poly',pts,color,width:o.width??2,close:o.close??false,fill:o.fill,fillOpacity:o.fillOpacity??.16,dashed:!!o.dashed,unbounded:o.unbounded});
  const dot=(at:Pt,color:string,o:{r?:number;open?:boolean}={})=>prims.push({k:'dot',at,color,r:o.r??4.5,open:!!o.open});
  const rect=(x:number,y:number,w:number,h:number,color:string,o:{fill?:string;fillOpacity?:number;width?:number}={})=>poly([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],color,{close:true,...o});
  const sampleArc=(c:Pt,r:number,a0:number,a1:number):Pt[]=>Array.from({length:41},(_,i)=>{const a=a0+(a1-a0)*i/40;return [c[0]+r*Math.cos(a),c[1]+r*Math.sin(a)] as Pt;});

  const ellipsePts=(c:Pt,a:number,b:number,deg:number,steps=96):Pt[]=>{
    const t=deg*Math.PI/180,ct=Math.cos(t),st=Math.sin(t);
    return Array.from({length:steps},(_,i)=>{const u=2*Math.PI*i/steps,x=a*Math.cos(u),y=b*Math.sin(u);return [c[0]+x*ct-y*st,c[1]+x*st+y*ct] as Pt;});
  };
  // The outline of a circle, polygon, rectangle or ellipse element, for overlaps.
  const outlineOf=(id:string):Pt[]|null=>{
    const sh=byId.get(id)?.shape;
    if(sh?.type==='circle'){const c=pos(sh.center),r=num(sh.radius);return finitePt(c)&&r>0?sampleArc(c,r,0,2*Math.PI).slice(0,40):null;}
    if(sh?.type==='ellipse'){const c=pos(sh.center),a=num(sh.a),b=num(sh.b),d=num(sh.angle);return finitePt(c)&&a>0&&b>0&&Number.isFinite(d)?ellipsePts(c,a,b,d):null;}
    if(sh?.type==='polygon'){const pts=sh.pts.map(pos);return pts.every(finitePt)?pts as Pt[]:null;}
    if(sh?.type==='rect'){const [x,y,w,h]=sh.box.map(num);return [x,y,w,h].every(Number.isFinite)?[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]:null;}
    return null;
  };
  const drawSolid=(el:Element,sol:Solid,origin:Pt,names:Record<string,string>)=>{
    const color=hex(el.color),move=(p:Pt):Pt=>[p[0]+origin[0],p[1]+origin[1]];
    if(el.fill||sol.faces.length)for(const f of sol.faces)poly(f.map(move),color,{close:true,fill:el.fill??'blue',fillOpacity:el.fill?.18:.07,width:0});
    for(const l of sol.loops)poly(l.pts.map(move),color,{close:l.close,dashed:l.dashed,width:l.dashed?1.4:2});
    const roles:Record<string,string>={edge:color,axis:COLORS.gray,diagonal:COLORS.orange,radius:COLORS.gray};
    for(const l of sol.lines)line(move(l.a),move(l.b),roles[l.role],{dashed:l.dashed,width:l.role==='edge'?2:l.role==='diagonal'?2.6:1.5});
    for(const [key,words] of Object.entries(names)){
      const spot=sol.labels[key];
      if(spot)text(move(spot.at),words,{math:el.math,dx:spot.dx,dy:spot.dy,anchor:spot.anchor,color});
    }
  };

  function build(el:Element) {
    const s=el.shape,color=hex(el.color),fillColor=el.fill,dashed=el.dashed;
    const label=(at:Pt,o:Parameters<typeof text>[2]={})=>{if(el.label)text(at,el.label,{math:el.math,color,...o});};
    switch(s.type){
      case 'point': {
        const c=el.id?points.get(el.id)!:coordOf(s.at);
        if(!finitePt(c))return;
        dot(c,color);label(c,{dx:8,dy:-8,anchor:'start'});
        if(s.drag&&el.id){
          const bound=(e:Expr)=>typeof e==='string'&&spec.params.some(p=>p.name===e)?e:undefined;
          handles.push({id:el.id,at:c,mode:s.drag,bindX:bound(s.at[0]),bindY:bound(s.at[1])});
        }
        return;
      }
      case 'segment': case 'arrow': {
        const a=pos(s.ends[0]),b=pos(s.ends[1]);
        if(!finitePt(a)||!finitePt(b))return;
        line(a,b,color,{dashed,arrow:s.type==='arrow'?'end':undefined});
        const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1,ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len;
        label([(a[0]+b[0])/2,(a[1]+b[1])/2],{dx:-uy*12,dy:-ux*12});
        // Equal-length ticks and parallel chevrons sit on the middle of the segment.
        const m:Pt=[(a[0]+b[0])/2,(a[1]+b[1])/2],unit=Math.min(.22,Math.max(.1,len*.05)),step=unit*.8;
        for(let k=0;k<(s.ticks??0);k++){
          const along=(k-((s.ticks??1)-1)/2)*step,c:Pt=[m[0]+ux*along,m[1]+uy*along];
          line([c[0]-uy*unit,c[1]+ux*unit],[c[0]+uy*unit,c[1]-ux*unit],color,{width:1.8});
        }
        for(let k=0;k<(s.parallel??0);k++){
          const along=(k-((s.parallel??1)-1)/2)*step*1.5,c:Pt=[m[0]+ux*along,m[1]+uy*along];
          line([c[0]-ux*unit-uy*unit,c[1]-uy*unit+ux*unit],c,color,{width:1.8});line([c[0]-ux*unit+uy*unit,c[1]-uy*unit-ux*unit],c,color,{width:1.8});
        }
        return;
      }
      case 'polygon': {
        const pts=s.pts.map(pos);
        if(!pts.every(finitePt))return;
        poly(pts as Pt[],color,{close:true,fill:fillColor,dashed});
        label([(pts as Pt[]).reduce((n,p)=>n+p[0],0)/pts.length,(pts as Pt[]).reduce((n,p)=>n+p[1],0)/pts.length]);
        return;
      }
      case 'rect': {
        const [x,y,w,h]=s.box.map(num);
        if(![x,y,w,h].every(Number.isFinite))return;
        rect(x,y,w,h,color,{fill:fillColor});label([x+w/2,y+h/2]);
        return;
      }
      case 'circle': {
        const c=pos(s.center),r=num(s.radius);
        if(!finitePt(c)||!Number.isFinite(r)||r<=0)return;
        prims.push({k:'circle',c,r,color,width:2,fill:fillColor,fillOpacity:.14,dashed});
        label(c);
        return;
      }
      case 'arc': {
        const c=pos(s.center),r=num(s.radius),a0=num(s.from),a1=num(s.to);
        if(!finitePt(c)||![r,a0,a1].every(Number.isFinite)||r<=0)return;
        poly(sampleArc(c,r,a0*Math.PI/180,a1*Math.PI/180),color,{dashed});
        label(sampleArc(c,r,(a0+a1)/2*Math.PI/180,(a0+a1)/2*Math.PI/180)[0],{dy:-8});
        return;
      }
      case 'angle': case 'rightangle': {
        const a=pos(s.ends[0]),b=pos(s.ends[1]),c=pos(s.ends[2]);
        if(!finitePt(a)||!finitePt(b)||!finitePt(c))return;
        const la=Math.hypot(a[0]-b[0],a[1]-b[1]),lc=Math.hypot(c[0]-b[0],c[1]-b[1]);
        if(!la||!lc)return;
        const shortest=Math.min(la,lc);
        if(s.type==='rightangle'){
          const k=Math.min(.5,.28*shortest),ua:Pt=[(a[0]-b[0])/la*k,(a[1]-b[1])/la*k],uc:Pt=[(c[0]-b[0])/lc*k,(c[1]-b[1])/lc*k];
          poly([[b[0]+ua[0],b[1]+ua[1]],[b[0]+ua[0]+uc[0],b[1]+ua[1]+uc[1]],[b[0]+uc[0],b[1]+uc[1]]],color,{width:1.5});
          return;
        }
        const t1=Math.atan2(a[1]-b[1],a[0]-b[0]);let delta=Math.atan2(c[1]-b[1],c[0]-b[0])-t1;
        while(delta>Math.PI)delta-=2*Math.PI;while(delta<-Math.PI)delta+=2*Math.PI;
        const r=Math.min(.8,.32*shortest);
        const arcs=s.ticks??1;
        for(let k=0;k<arcs;k++)poly(sampleArc(b,r*(1+k*.2),t1,t1+delta),color,{width:1.8});
        const mid=t1+delta/2,out=r*(1+(arcs-1)*.2)+r*.9;label([b[0]+Math.cos(mid)*out,b[1]+Math.sin(mid)*out]);
        return;
      }
      case 'dimension': {
        const a=pos(s.ends[0]),b=pos(s.ends[1]);
        if(!finitePt(a)||!finitePt(b))return;
        const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1,n:Pt=[-(b[1]-a[1])/len*s.offset,(b[0]-a[0])/len*s.offset];
        const a2:Pt=[a[0]+n[0],a[1]+n[1]],b2:Pt=[b[0]+n[0],b[1]+n[1]];
        line(a,a2,COLORS.gray,{width:1});line(b,b2,COLORS.gray,{width:1});
        line(a2,b2,color,{width:1.5,arrow:'both'});
        // The label sits just beyond the measurement line, away from the figure.
        const nu:Pt=[n[0]/(Math.abs(s.offset)||1),n[1]/(Math.abs(s.offset)||1)];
        label([(a2[0]+b2[0])/2,(a2[1]+b2[1])/2],{dx:nu[0]*14,dy:-nu[1]*14});
        return;
      }
      case 'text': {
        const at=pos(s.at);
        if(finitePt(at))text(at,s.text,{math:el.math,color});
        return;
      }
      case 'curve': {
        const compiled=spec.compiled.get(s.expr)!,x0=s.from===undefined?-10:num(s.from),x1=s.to===undefined?10:num(s.to);
        if(!Number.isFinite(x0)||!Number.isFinite(x1)||!(x0<x1))return;
        for(const run of sampleCurve(compiled.evaluate,{...scope},{x0,x1,y0:-10,y1:10}))poly(run.map(p=>[p.x,p.y] as Pt),color,{dashed});
        return;
      }
      case 'axes': {
        const [x0,x1,y0,y1]=s.range,ay=Math.min(y1,Math.max(y0,0)),ax=Math.min(x1,Math.max(x0,0));
        if(s.grid){
          for(const t of niceTicks(x0,x1))line([t,y0],[t,y1],'#e4e8dc',{width:1});
          for(const t of niceTicks(y0,y1,5))line([x0,t],[x1,t],'#e4e8dc',{width:1});
        }
        line([x0,ay],[x1,ay],COLORS.gray,{width:1.4});line([ax,y0],[ax,y1],COLORS.gray,{width:1.4});
        for(const t of niceTicks(x0,x1))if(t!==0)text([t,ay],formatValue(t),{dy:14,size:10,color:COLORS.gray});
        for(const t of niceTicks(y0,y1,5))if(t!==0)text([ax,t],formatValue(t),{dx:-6,dy:4,anchor:'end',size:10,color:COLORS.gray});
        return;
      }
      case 'tree': {
        const right=s.direction==='right',D=right?130:80,S=right?44:70;
        const nodes:{label:string;edge?:string;pt:Pt;parent:number}[]=[],breadth:number[]=[];
        let leaf=0;
        // Leaves are spaced evenly; a parent sits halfway between its first and last child.
        const lay=(n:TreeNode,depth:number,parent:number):number=>{
          const index=nodes.length;nodes.push({label:n.label,edge:n.edge,pt:[0,0],parent});breadth.push(0);
          if(!n.children.length)breadth[index]=leaf++*S;
          else{const kids=n.children.map(child=>lay(child,depth+1,index));breadth[index]=(breadth[kids[0]]+breadth[kids[kids.length-1]])/2;}
          nodes[index].pt=right?[depth*D,-breadth[index]]:[breadth[index],-depth*D];
          return index;
        };
        lay(s.root,0,-1);
        const [ox,oy]=coordOf(s.at);
        const at=(i:number):Pt=>[nodes[i].pt[0]+ox,nodes[i].pt[1]+oy];
        nodes.forEach((n,i)=>{if(n.parent>=0)line(at(n.parent),at(i),COLORS.gray,{width:1.5});});
        nodes.forEach((n,i)=>{
          if(n.edge&&n.parent>=0){const a=at(n.parent),b=at(i);text([(a[0]+b[0])/2,(a[1]+b[1])/2],n.edge,{math:el.math,size:11,color:COLORS.gray,dy:-7});}
        });
        nodes.forEach((n,i)=>text(at(i),n.label,{math:el.math,color}));
        return;
      }
      case 'numberline': {
        const a=num(s.range[0]),b=num(s.range[1]),y=num(s.y);
        if(![a,b,y].every(Number.isFinite)||!(a<b))return;
        const span=b-a,tick=span*.012+.02;
        line([a,y],[b,y],COLORS.ink,{width:2,arrow:'both'});
        const step=s.step===undefined?undefined:num(s.step);
        const ticks=step&&step>0?Array.from({length:Math.floor(span/step)+1},(_,i)=>+(Math.ceil(a/step)*step+i*step).toPrecision(12)).filter(t=>t<=b+1e-9):niceTicks(a,b,10);
        for(const t of ticks){line([t,y-tick*3],[t,y+tick*3],COLORS.ink,{width:1.4});text([t,y],formatValue(t),{dy:20,size:11,color:COLORS.ink,halo:false});}
        for(const iv of s.intervals){
          const from=iv.from===null?a:num(iv.from),to=iv.to===null?b:num(iv.to),c=iv.color?hex(iv.color):color==COLORS.ink?COLORS.green:color;
          if(![from,to].every(Number.isFinite)||from>to)continue;
          line([from,y],[to,y],c,{width:6});
          if(iv.from===null)line([a+span*.001,y],[a,y],c,{width:6,arrow:'end'});else dot([from,y],c,{r:6.5,open:iv.fromOpen});
          if(iv.to===null)line([b-span*.001,y],[b,y],c,{width:6,arrow:'end'});else dot([to,y],c,{r:6.5,open:iv.toOpen});
        }
        for(const m of s.marks){
          const at=num(m.at);
          if(!Number.isFinite(at))continue;
          dot([at,y],color,{r:m.style==='point'?4.5:6.5,open:m.style==='open'});
          if(m.label)text([at,y],m.label,{math:el.math,dy:-14,color});
        }
        return;
      }
      case 'areamodel': {
        const [ox,oy]=coordOf(s.at),cols=s.cols.map(c=>num(c.size)),rows=s.rows.map(r=>num(r.size));
        if(![...cols,...rows].every(v=>Number.isFinite(v)&&v>0))return;
        let top=oy;
        rows.forEach((h,r)=>{
          let x=ox;
          cols.forEach((w,c)=>{
            const name=FILLS[(r+c)%FILLS.length],cl=s.cols[c].label,rl=s.rows[r].label;
            rect(x,top-h,w,h,hex(name),{fill:name,fillOpacity:.2,width:1.5});
            text([x+w/2,top-h/2],cl&&rl?`${cl}\\cdot ${rl}`:`{${w}*${h}}`,{math:cl&&rl?true:el.math,dy:4,halo:false});
            x+=w;
          });
          top-=h;
        });
        let x=ox;
        cols.forEach((w,c)=>{const l=s.cols[c].label;if(l)text([x+w/2,oy],l,{math:true,dy:-12});x+=w;});
        let y=oy;
        rows.forEach((h,r)=>{const l=s.rows[r].label;if(l)text([ox,y-h/2],l,{math:true,dx:-12,dy:4,anchor:'end'});y-=h;});
        return;
      }
      case 'balance': {
        const [ox,oy]=coordOf(s.at),wl=s.left.reduce((n,i)=>n+num(i.weight),0),wr=s.right.reduce((n,i)=>n+num(i.weight),0);
        if(!Number.isFinite(wl)||!Number.isFinite(wr))return;
        const tilt=(wl===wr?0:Math.max(-14,Math.min(14,(wl-wr)/Math.max(wl,wr,1e-9)*14)))*Math.PI/180,L=3.2,py=oy+2.2;
        poly([[ox-.6,oy],[ox+.6,oy],[ox,py]],COLORS.gray,{close:true,fill:'gray',fillOpacity:.25,width:1.5});
        const ends:[Pt,Pt]=[[ox-L*Math.cos(tilt),py-L*Math.sin(tilt)],[ox+L*Math.cos(tilt),py+L*Math.sin(tilt)]];
        line(ends[0],ends[1],COLORS.ink,{width:3.5});dot([ox,py],COLORS.ink,{r:5});
        [s.left,s.right].forEach((items,side)=>{
          const [ex,ey]=ends[side],base=ey-1.7,tone=side?'orange':'blue';
          line([ex,ey],[ex-1.7,base],COLORS.gray,{width:1.2});line([ex,ey],[ex+1.7,base],COLORS.gray,{width:1.2});
          poly([[ex-1.9,base],[ex+1.9,base],[ex+1.5,base-.35],[ex-1.5,base-.35]],COLORS.ink,{close:true,fill:'gray',fillOpacity:.3,width:1.5});
          items.forEach((item,i)=>{
            const row=Math.floor(i/3),inRow=Math.min(3,items.length-row*3),col=i%3,cx=ex+(col-(inRow-1)/2)*1.25;
            rect(cx-.55,base+.05+row*.95,1.1,.85,hex(tone),{fill:tone,fillOpacity:.22,width:1.5});
            text([cx,base+.05+row*.95+.42],item.label,{math:el.math,dy:4,halo:false});
          });
        });
        text([ox,oy],wl===wr?'=':'≠',{dy:18,size:18,color:wl===wr?COLORS.green:COLORS.orange});
        return;
      }
      case 'midpoint': case 'foot': case 'along': case 'intersect': case 'rotated': case 'reflected': case 'center': {
        const c=el.id?points.get(el.id):undefined;
        if(c){dot(c,color);label(c,{dx:8,dy:-8,anchor:'start'});}
        return;
      }
      case 'line': {
        const a=pos(s.ends[0]),b=pos(s.ends[1]);
        if(finitePt(a)&&finitePt(b)){line(a,b,color,{dashed,infinite:true});label(a,{dx:8,dy:-8,anchor:'start'});}
        return;
      }
      case 'region': {
        const x0=num(s.from),x1=num(s.to);
        if(!Number.isFinite(x0)||!Number.isFinite(x1)||!(x0<x1))return;
        const at=(e:Expr,x:number)=>typeof e==='number'?e:spec.compiled.get(e)!.evaluate({...scope,x});
        const top:Pt[]=[],bottom:Pt[]=[];
        for(let i=0;i<=120;i++){
          const x=x0+(x1-x0)*i/120,a=at(s.between[0],x),b=at(s.between[1],x);
          if(Number.isFinite(a)&&Number.isFinite(b)){top.push([x,a]);bottom.push([x,b]);}
        }
        if(top.length<2)return;
        poly([...top,...[...bottom].reverse()],color,{close:true,fill:fillColor??el.color,fillOpacity:.26,width:1.2,dashed});
        const mid=Math.floor(top.length/2);
        label([top[mid][0],(top[mid][1]+bottom[mid][1])/2]);
        return;
      }
      case 'vector': {
        const a=pos(s.from),dx=num(s.delta[0]),dy=num(s.delta[1]);
        if(!finitePt(a)||!Number.isFinite(dx)||!Number.isFinite(dy))return;
        const b:Pt=[a[0]+dx,a[1]+dy],len=Math.hypot(dx,dy)||1;
        line(a,b,color,{width:2.6,arrow:'end',dashed});
        label([(a[0]+b[0])/2,(a[1]+b[1])/2],{dx:-dy/len*12,dy:-dx/len*12});
        return;
      }
      case 'vectorsum': {
        const origin=pos(s.from),deltas=s.vectors.map(c=>[num(c[0]),num(c[1])] as Pt);
        if(!finitePt(origin)||!deltas.every(finitePt))return;
        const tone=(i:number)=>hex(VECTOR_COLORS[i%VECTOR_COLORS.length]);
        const tag=(a:Pt,b:Pt,words:string|undefined,side:number)=>{
          if(!words)return;
          const len=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
          text([(a[0]+b[0])/2,(a[1]+b[1])/2],words,{math:el.math,dx:-(b[1]-a[1])/len*13*side,dy:-(b[0]-a[0])/len*13*side});
        };
        const total:Pt=[origin[0]+deltas.reduce((n,d)=>n+d[0],0),origin[1]+deltas.reduce((n,d)=>n+d[1],0)];
        if(s.parallelogram&&deltas.length===2){
          const [u,v]=deltas,tipU:Pt=[origin[0]+u[0],origin[1]+u[1]],tipV:Pt=[origin[0]+v[0],origin[1]+v[1]];
          line(tipU,total,tone(1),{width:1.6,dashed:true});line(tipV,total,tone(0),{width:1.6,dashed:true});
          line(origin,tipU,tone(0),{width:2.6,arrow:'end'});line(origin,tipV,tone(1),{width:2.6,arrow:'end'});
          tag(origin,tipU,s.labels[0],1);tag(origin,tipV,s.labels[1],-1);
        }else{
          let at=origin;
          deltas.forEach((d,i)=>{const next:Pt=[at[0]+d[0],at[1]+d[1]];line(at,next,tone(i),{width:2.6,arrow:'end'});tag(at,next,s.labels[i],1);at=next;});
        }
        line(origin,total,COLORS.ink,{width:3.2,arrow:'end'});tag(origin,total,s.sum,-1);
        return;
      }
      case 'transform': {
        const pts=s.shape.map(pos);
        if(!pts.every(finitePt))return;
        const deg=s.angle===undefined?0:num(s.angle),factor=s.factor===undefined?1:num(s.factor);
        const center=s.center===undefined?null:pos(s.center);
        const axis=Array.isArray(s.axis)?[pos(s.axis[0]),pos(s.axis[1])]:null;
        const by:Pt=s.by?[num(s.by[0]),num(s.by[1])]:[0,0];
        if(!Number.isFinite(deg)||!Number.isFinite(factor)||!Number.isFinite(by[0])||!Number.isFinite(by[1]))return;
        const image=(p:Pt):Pt|null=>{
          switch(s.kind){
            case 'reflect': return s.axis==='x'?[p[0],-p[1]]:s.axis==='y'?[-p[0],p[1]]:axis&&finitePt(axis[0])&&finitePt(axis[1])?reflect(p,axis[0],axis[1]):null;
            case 'rotate': return center?rotate(p,center,deg*Math.PI/180):null;
            case 'dilate': return center?dilate(p,center,factor):null;
            case 'translate': return [p[0]+by[0],p[1]+by[1]];
          }
        };
        const moved=(pts as Pt[]).map(image);
        if(!moved.every(finitePt))return;
        const draw=(shapePts:Pt[],stroke:string,o:{fill?:string;dashed?:boolean})=>shapePts.length>=3?poly(shapePts,stroke,{close:true,fill:o.fill,fillOpacity:.2,dashed:o.dashed}):poly(shapePts,stroke,{dashed:o.dashed});
        if(s.kind==='reflect'){
          if(s.axis==='x')line([0,0],[1,0],COLORS.gray,{width:1.2,dashed:true,infinite:true});
          else if(s.axis==='y')line([0,0],[0,1],COLORS.gray,{width:1.2,dashed:true,infinite:true});
          else if(axis&&finitePt(axis[0])&&finitePt(axis[1]))line(axis[0],axis[1],COLORS.gray,{width:1.2,dashed:true,infinite:true});
        }
        if(center){dot(center,COLORS.gray,{r:4});}
        draw(pts as Pt[],COLORS.gray,{dashed:true});
        draw(moved as Pt[],color,{fill:fillColor??el.color});
        s.names.forEach((name,i)=>{
          if(pts[i])text(pts[i] as Pt,name,{dx:8,dy:-8,anchor:'start',color:COLORS.gray,math:el.math});
          if(moved[i])text(moved[i] as Pt,`${name}′`,{dx:8,dy:-8,anchor:'start',color,math:el.math});
        });
        label(moved[0] as Pt,{dy:-22});
        return;
      }
      case 'venn': {
        const two=s.sets.length===2;
        const centers:Pt[]=two?[[-.6,0],[.6,0]]:[[-.6,.35],[.6,.35],[0,-.7]],r=two?1.1:1,tones=['blue','orange','green'];
        const spots:Record<string,Pt>=two?{A:[-1.1,0],B:[1.1,0],AB:[0,0],none:[1.85,-1.35]}:{A:[-1,.6],B:[1,.6],C:[0,-1.3],AB:[0,.78],AC:[-.55,-.35],BC:[.55,-.35],ABC:[0,.1],none:[1.9,-1.9]};
        if(s.universe){const w=2.3,h=two?1.7:2.2;rect(-w,-h,w*2,h*2+(two?0:.3),COLORS.gray,{width:1.4});}
        s.sets.forEach((name,i)=>{
          prims.push({k:'circle',c:centers[i],r,color:hex(tones[i]),width:2,fill:tones[i],fillOpacity:.18,dashed:false});
          text([centers[i][0]+(i===0?-.55:i===1?.55:0)*0.9,centers[i][1]+(i===2?-r-.18:r+.18)],name,{math:el.math,dy:i===2?16:-6,color:hex(tones[i])});
        });
        for(const [key,value] of Object.entries(s.regions))if(spots[key])text(spots[key],value,{math:el.math,dy:4,halo:false});
        return;
      }
      case 'bars': {
        const values=s.values.map(num);
        if(!values.every(v=>Number.isFinite(v)&&v>=0))return;
        const n=values.length,max=Math.max(...values,1e-9),ticks=niceTicks(0,max,5),top=Math.max(max,ticks[ticks.length-1]??max),H=Math.max(3,n*.55),yOf=(v:number)=>v/top*H,w=s.histogram?1:.7;
        line([-.2,0],[n+.2,0],COLORS.ink,{width:1.6});line([-.2,0],[-.2,H*1.02],COLORS.ink,{width:1.6});
        for(const t of ticks){line([-.2,yOf(t)],[n+.2,yOf(t)],'#e4e8dc',{width:1});text([-.2,yOf(t)],formatValue(t),{dx:-7,dy:4,anchor:'end',size:10,color:COLORS.gray});}
        values.forEach((v,i)=>{
          const x=i+(1-w)/2;
          rect(x,0,w,yOf(v),color,{fill:fillColor??'blue',fillOpacity:.32,width:1.5});
          text([x+w/2,yOf(v)],formatValue(v),{dy:-6,size:11});
          if(s.labels[i])text([x+w/2,0],s.labels[i],{dy:16,size:11,math:el.math,halo:false});
        });
        if(s.yLabel)text([-.2,H*1.02],s.yLabel,{dy:-12,anchor:'start',size:11,color:COLORS.gray});
        return;
      }
      case 'fractionbar': {
        s.rows.forEach((row,r)=>{
          const parts=Math.floor(num(row.parts)),shaded=Math.floor(num(row.shaded));
          if(!Number.isFinite(parts)||!Number.isFinite(shaded)||parts<1||parts>24)return;
          const y=-r*1.4,W=8,k=Math.min(parts,Math.max(0,shaded));
          for(let i=0;i<parts;i++)rect(i*W/parts,y-.8,W/parts,.8,color,{fill:i<k?(fillColor??'blue'):undefined,fillOpacity:.4,width:1.5});
          text([-.3,y-.4],row.label??`${k}/${parts}`,{dy:4,anchor:'end',math:el.math,halo:false});
        });
        return;
      }
      case 'riemann': {
        const compiled=spec.compiled.get(s.expr)!,x0=num(s.from),x1=num(s.to),n=Math.floor(num(s.n));
        if(![x0,x1,n].every(Number.isFinite)||!(x0<x1)||n<1||n>200)return;
        const dx=(x1-x0)/n,f=(x:number)=>compiled.evaluate({...scope,x});
        let sum=0,top=0;
        for(let i=0;i<n;i++){
          const at=s.method==='left'?x0+i*dx:s.method==='right'?x0+(i+1)*dx:x0+(i+.5)*dx,h=f(at);
          if(!Number.isFinite(h))continue;
          sum+=h*dx;top=Math.max(top,h);
          rect(x0+i*dx,Math.min(0,h),dx,Math.abs(h),color,{fill:fillColor??'blue',fillOpacity:.28,width:n>60?.5:1.2});
        }
        line([x0,0],[x1,0],COLORS.gray,{width:1.4});
        for(const run of sampleCurve(compiled.evaluate,{...scope},{x0,x1,y0:-10,y1:10}))poly(run.map(p=>[p.x,p.y] as Pt),COLORS.ink,{width:2.2});
        text([(x0+x1)/2,top],el.label?el.label:`n = ${n}, sum ≈ ${formatValue(sum)}`,{dy:-10,color});
        return;
      }
      case 'ellipse': {
        const c=pos(s.center),a=num(s.a),b=num(s.b),deg=num(s.angle);
        if(!finitePt(c)||![a,b,deg].every(Number.isFinite)||a<=0||b<=0)return;
        poly(ellipsePts(c,a,b,deg),color,{close:true,fill:fillColor,fillOpacity:.14,dashed});
        if(s.foci){
          const f=Math.sqrt(Math.abs(a*a-b*b)),t=(deg+(a>=b?0:90))*Math.PI/180,u:Pt=[Math.cos(t)*f,Math.sin(t)*f];
          const f1:Pt=[c[0]-u[0],c[1]-u[1]],f2:Pt=[c[0]+u[0],c[1]+u[1]];
          dot(f1,COLORS.gray,{r:3.5});dot(f2,COLORS.gray,{r:3.5});
          text(f1,'F₁',{dy:16,size:11,color:COLORS.gray});text(f2,'F₂',{dy:16,size:11,color:COLORS.gray});
        }
        label(c);
        return;
      }
      case 'parabola': {
        const F=pos(s.focus),D1=pos(s.directrix[0]),D2=pos(s.directrix[1]);
        if(!finitePt(F)||!finitePt(D1)||!finitePt(D2))return;
        const len=Math.hypot(D2[0]-D1[0],D2[1]-D1[1]);
        if(len<1e-9)return;
        const u:Pt=[(D2[0]-D1[0])/len,(D2[1]-D1[1])/len];
        let n:Pt=[-u[1],u[0]],p=(F[0]-D1[0])*n[0]+(F[1]-D1[1])*n[1];
        if(p<0){n=[-n[0],-n[1]];p=-p;}
        if(p<1e-9)return;
        // Every point is as far from the focus as from the directrix: h = (s² + p²) / 2p above the line, s along it.
        const base:Pt=[F[0]-n[0]*p,F[1]-n[1]*p];
        const pts=Array.from({length:121},(_,i)=>{const t=-s.reach+2*s.reach*i/120,h=(t*t+p*p)/(2*p);return [base[0]+u[0]*t+n[0]*h,base[1]+u[1]*t+n[1]*h] as Pt;});
        line(D1,D2,COLORS.gray,{width:1.4,dashed:true,infinite:true});
        poly(pts,color,{dashed});
        dot(F,color,{r:4});text(F,'F',{dx:8,dy:-8,anchor:'start',size:11,color:COLORS.gray});
        label(pts[60],{dy:-12});
        return;
      }
      case 'implicit': {
        const compiled=spec.compiled.get(s.expr)!,[x0,x1,y0,y1]=s.range;
        const seg=implicitSegments(compiled.evaluate,{...scope},{x0,x1,y0,y1},160,100);
        for(let i=0;i<seg.length;i+=4)line([seg[i],seg[i+1]],[seg[i+2],seg[i+3]],color,{dashed});
        if(el.label&&seg.length)label([seg[0],seg[1]],{dx:8,dy:-8,anchor:'start'});
        return;
      }
      case 'sector': case 'circlesegment': {
        const c=pos(s.center),r=num(s.radius),a0=num(s.from),a1=num(s.to);
        if(!finitePt(c)||![r,a0,a1].every(Number.isFinite)||r<=0)return;
        const arc=sampleArc(c,r,a0*Math.PI/180,a1*Math.PI/180);
        poly(s.type==='sector'?[c,...arc]:arc,color,{close:true,fill:fillColor??el.color,fillOpacity:.26,width:1.6,dashed});
        const mid=(a0+a1)/2*Math.PI/180,k=s.type==='sector'?.55:.78;
        label([c[0]+Math.cos(mid)*r*k,c[1]+Math.sin(mid)*r*k]);
        return;
      }
      case 'overlap': {
        const a=outlineOf(s.of[0]),b=outlineOf(s.of[1]);
        if(!a||!b)return;
        const common=clipConvex(a,b);
        if(common.length<3)return;
        poly(common,color,{close:true,fill:fillColor??el.color,fillOpacity:.35,width:1.4,dashed});
        label([common.reduce((n,p)=>n+p[0],0)/common.length,common.reduce((n,p)=>n+p[1],0)/common.length]);
        return;
      }
      case 'halfplane': {
        const a=pos(s.ends[0]),b=pos(s.ends[1]);
        if(!finitePt(a)||!finitePt(b))return;
        const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len<1e-9)return;
        const u:Pt=[(b[0]-a[0])/len,(b[1]-a[1])/len],sign=s.side==='left'?1:-1,n:Pt=[-u[1]*sign,u[0]*sign],K=1e3;
        const p1:Pt=[a[0]-u[0]*K,a[1]-u[1]*K],p2:Pt=[b[0]+u[0]*K,b[1]+u[1]*K];
        poly([p1,p2,[p2[0]+n[0]*K,p2[1]+n[1]*K],[p1[0]+n[0]*K,p1[1]+n[1]*K]],color,{close:true,fill:fillColor??el.color,fillOpacity:.16,width:0,unbounded:true});
        line(a,b,color,{width:2,dashed,infinite:true});
        label(a,{dx:8,dy:-8,anchor:'start'});
        return;
      }
      case 'box': case 'pyramid': {
        const [x,y,z]=s.dims.map(num),origin=coordOf(s.at);
        if(![x,y,z].every(v=>Number.isFinite(v)&&v>0))return;
        drawSolid(el,s.type==='box'?box(x,y,z,s.diagonal):pyramid(x,y,z,s.axis),origin,s.labels);
        return;
      }
      case 'cylinder': case 'cone': {
        const [r,h]=s.dims.map(num),origin=coordOf(s.at);
        if(![r,h].every(v=>Number.isFinite(v)&&v>0))return;
        drawSolid(el,s.type==='cylinder'?cylinder(r,h,s.axis):cone(r,h,s.axis),origin,s.labels);
        return;
      }
      case 'sphere': {
        const r=num(s.radius),origin=coordOf(s.at);
        if(!Number.isFinite(r)||r<=0)return;
        drawSolid(el,sphere(r),origin,s.labels);
        return;
      }
      case 'boxplot': {
        const data=s.groups.map(g=>{
          const nums=(g.values??g.summary!).map(num);
          if(!nums.every(Number.isFinite))return null;
          if(g.values)return {label:g.label,...fiveNumber(nums)};
          const [min,q1,m,q3,max]=nums;
          return {label:g.label,min,q1,median:m,q3,max,outliers:[] as number[],whiskerLow:min,whiskerHigh:max};
        });
        if(!data.every(Boolean))return;
        const groups=data as NonNullable<typeof data[number]>[],lo=Math.min(...groups.map(g=>Math.min(g.min,...g.outliers))),hi=Math.max(...groups.map(g=>Math.max(g.max,...g.outliers)));
        const ticks=niceTicks(lo,hi,6),a=Math.min(lo,ticks[0]),b=Math.max(hi,ticks[ticks.length-1]),X=(v:number)=>(v-a)/((b-a)||1)*10;
        const bottom=-(groups.length-1)*2-1.3;
        line([0,bottom],[10,bottom],COLORS.ink,{width:1.6});
        for(const t of ticks){line([X(t),bottom],[X(t),bottom-.15],COLORS.ink,{width:1.2});text([X(t),bottom],formatValue(t),{dy:16,size:11,halo:false});}
        groups.forEach((g,i)=>{
          const y=-i*2,half=.45;
          line([X(g.whiskerLow),y],[X(g.q1),y],color,{width:2});line([X(g.q3),y],[X(g.whiskerHigh),y],color,{width:2});
          line([X(g.whiskerLow),y-half/2],[X(g.whiskerLow),y+half/2],color,{width:2});line([X(g.whiskerHigh),y-half/2],[X(g.whiskerHigh),y+half/2],color,{width:2});
          rect(X(g.q1),y-half,X(g.q3)-X(g.q1),half*2,color,{fill:fillColor??'blue',fillOpacity:.25,width:2});
          line([X(g.median),y-half],[X(g.median),y+half],COLORS.orange,{width:3});
          for(const o of g.outliers)dot([X(o),y],color,{r:3.5,open:true});
          for(const [v,name] of [[g.min,'min'],[g.q1,'Q1'],[g.median,'median'],[g.q3,'Q3'],[g.max,'max']] as [number,string][])text([X(v),y+half],`${name} ${formatValue(v)}`,{dy:-8,size:10,color:COLORS.gray});
          if(g.label)text([0,y],g.label,{dx:-10,dy:4,anchor:'end',math:el.math});
        });
        return;
      }
      case 'scatter': {
        const pts=s.points.map(c=>[num(c[0]),num(c[1])] as Pt);
        if(!pts.every(finitePt))return;
        const pad=(lo:number,hi:number):[number,number]=>{const d=(hi-lo)||1;return [lo-d*.08,hi+d*.08];};
        const [x0,x1]=pad(Math.min(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[0]))),[y0,y1]=pad(Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[1])));
        const X=(v:number)=>(v-x0)/(x1-x0)*10,Y=(v:number)=>(v-y0)/(y1-y0)*6;
        line([0,0],[10,0],COLORS.ink,{width:1.6});line([0,0],[0,6],COLORS.ink,{width:1.6});
        for(const t of niceTicks(x0,x1,6))if(t>=x0&&t<=x1){line([X(t),0],[X(t),6],'#e4e8dc',{width:1});text([X(t),0],formatValue(t),{dy:16,size:10,color:COLORS.gray,halo:false});}
        for(const t of niceTicks(y0,y1,5))if(t>=y0&&t<=y1){line([0,Y(t)],[10,Y(t)],'#e4e8dc',{width:1});text([0,Y(t)],formatValue(t),{dx:-7,dy:4,anchor:'end',size:10,color:COLORS.gray,halo:false});}
        const fit=s.fit?regression(pts):null;
        if(fit){
          let xa=x0,xb=x1;
          if(Math.abs(fit.slope)>1e-12){const t0=(y0-fit.intercept)/fit.slope,t1=(y1-fit.intercept)/fit.slope;xa=Math.max(x0,Math.min(t0,t1));xb=Math.min(x1,Math.max(t0,t1));}
          if(xa<xb)line([X(xa),Y(fit.slope*xa+fit.intercept)],[X(xb),Y(fit.slope*xb+fit.intercept)],COLORS.orange,{width:2.2});
        }
        for(const p of pts)dot([X(p[0]),Y(p[1])],color,{r:4});
        if(fit)text([0,6.6],`y = ${formatValue(fit.slope)}x ${fit.intercept<0?'−':'+'} ${formatValue(Math.abs(fit.intercept))},  r = ${formatValue(fit.r)}`,{anchor:'start',size:12,color:COLORS.orange});
        if(s.xLabel)text([5,0],s.xLabel,{dy:34,size:11,color:COLORS.gray});
        if(s.yLabel)text([0,6],s.yLabel,{dy:-34,dx:-4,anchor:'start',size:11,color:COLORS.gray});
        return;
      }
      case 'pie': {
        const values=s.slices.map(sl=>num(sl.value));
        if(!values.every(v=>Number.isFinite(v)&&v>=0))return;
        const total=values.reduce((n,v)=>n+v,0);
        if(total<=0)return;
        let angle=Math.PI/2;
        s.slices.forEach((sl,i)=>{
          const sweep=values[i]/total*2*Math.PI;
          if(sweep<=0)return;
          const arc=sampleArc([0,0],2.2,angle,angle-sweep).map(p=>p);
          const tone=TONES[i%TONES.length];
          poly([[0,0],...arc],hex(tone),{close:true,fill:tone,fillOpacity:.3,width:1.6});
          const mid=angle-sweep/2,cx=Math.cos(mid),cy=Math.sin(mid);
          text([cx*2.5,cy*2.5],`${sl.label} ${formatValue(values[i]/total*100)}%`,{anchor:cx>=0?'start':'end',dx:cx>=0?4:-4,dy:4,math:el.math});
          angle-=sweep;
        });
        return;
      }
      case 'normal': {
        const mean=num(s.mean),sd=num(s.sd),from=s.from===null?null:num(s.from),to=s.to===null?null:num(s.to);
        if(!Number.isFinite(mean)||!Number.isFinite(sd)||sd<=0||(from!==null&&!Number.isFinite(from))||(to!==null&&!Number.isFinite(to)))return;
        const X=(z:number)=>z*1.25,Y=(z:number)=>normalPdf(z)/normalPdf(0)*4;
        const curve=Array.from({length:161},(_,i)=>{const z=-4+8*i/160;return [X(z),Y(z)] as Pt;});
        const z1=from===null?-4:Math.max(-4,(from-mean)/sd),z2=to===null?4:Math.min(4,(to-mean)/sd);
        if(from!==null||to!==null){
          if(z1<z2){const region=curve.filter(p=>p[0]>=X(z1)-1e-9&&p[0]<=X(z2)+1e-9);poly([[X(z1),0],[X(z1),Y(z1)],...region,[X(z2),Y(z2)],[X(z2),0]],color,{close:true,fill:fillColor??'blue',fillOpacity:.3,width:0});}
          const p=Math.max(0,normalCdf(((to??Infinity)-mean)/sd)-normalCdf(((from??-Infinity)-mean)/sd));
          const range=from===null?`X < ${formatValue(to!)}`:to===null?`X > ${formatValue(from)}`:`${formatValue(from)} < X < ${formatValue(to)}`;
          text([0,4.7],`P(${range}) = ${(Math.round(p*10000)/10000).toString()}`,{size:13,color});
        }
        poly(curve,COLORS.ink,{width:2.2});
        line([-5,0],[5,0],COLORS.gray,{width:1.4});
        for(let k=-3;k<=3;k++){line([X(k),0],[X(k),-.12],COLORS.gray,{width:1.2});text([X(k),0],formatValue(mean+k*sd),{dy:16,size:11,color:k===0?COLORS.ink:COLORS.gray,halo:false});}
        line([0,0],[0,Y(0)],COLORS.gray,{width:1,dashed:true});
        label([X(1.6),Y(1.6)+.5],{dx:8,anchor:'start'});
        return;
      }
      case 'flowchart': {
        const {placed,loops}=layoutFlow(s.nodes,s.edges),[ox,oy]=coordOf(s.at);
        const by=new Map(placed.map(p=>[p.id,p])),at=(p:Pt):Pt=>[p[0]+ox,p[1]+oy];
        const right=Math.max(...placed.map(p=>p.x+p.w/2))+38;
        s.edges.forEach((e,i)=>{
          const a=by.get(e.from),b=by.get(e.to);
          if(!a||!b)return;
          if(loops.has(i)){
            const pts:Pt[]=[[a.x+a.w/2,a.y],[right,a.y],[right,b.y],[b.x+b.w/2,b.y]];
            for(let k=0;k<3;k++)line(at(pts[k]),at(pts[k+1]),COLORS.gray,{width:1.6,arrow:k===2?'end':undefined});
            if(e.label)text(at([right,(a.y+b.y)/2]),e.label,{dx:6,anchor:'start',size:11,color:COLORS.gray});
            return;
          }
          const p:Pt=[a.x,a.y-a.h/2],q:Pt=[b.x,b.y+b.h/2];
          line(at(p),at(q),COLORS.gray,{width:1.6,arrow:'end'});
          if(e.label)text(at([p[0]+(q[0]-p[0])*.35,p[1]+(q[1]-p[1])*.35]),e.label,{dx:p[0]>q[0]?-8:8,anchor:p[0]>q[0]?'end':'start',dy:-2,size:11,color:COLORS.gray});
        });
        for(const n of placed){
          const cx=n.x+ox,cy=n.y+oy,x0=cx-n.w/2,y0=cy-n.h/2;
          if(n.kind==='decision')poly([[cx,cy+n.h/2],[cx+n.w/2,cy],[cx,cy-n.h/2],[cx-n.w/2,cy]],color,{close:true,fill:'gold',fillOpacity:.2,width:1.8});
          else if(n.kind==='step')rect(x0,y0,n.w,n.h,color,{fill:'blue',fillOpacity:.1,width:1.8});
          else{
            const r=n.h/2,pill:Pt[]=[...sampleArc([cx+n.w/2-r,cy],r,-Math.PI/2,Math.PI/2).slice(0,21),...sampleArc([cx-n.w/2+r,cy],r,Math.PI/2,3*Math.PI/2).slice(0,21)];
            poly(pill,color,{close:true,fill:n.kind==='start'?'green':'red',fillOpacity:.14,width:1.8});
          }
          text([cx,cy],n.label,{math:el.math,dy:4,halo:false});
        }
        return;
      }
      case 'unitcircle': {
        const raw=num(s.angle);
        if(!Number.isFinite(raw))return;
        const t=s.unit==='deg'?raw*Math.PI/180:raw,c=Math.cos(t),sn=Math.sin(t),P:Pt=[c,sn];
        prims.push({k:'circle',c:[0,0],r:1,color:COLORS.gray,width:1.6,fillOpacity:.04,fill:'gray',dashed:false});
        line([-1.3,0],[1.3,0],COLORS.gray,{width:1.2});line([0,-1.3],[0,1.3],COLORS.gray,{width:1.2});
        line([0,0],P,color,{width:2.2});
        if(s.show.includes('cos')){line([0,0],[c,0],COLORS.blue,{width:3.4});text([c/2,0],`cos θ = ${formatValue(c)}`,{dy:Math.abs(sn)<.25?-14:16,color:COLORS.blue,size:12});}
        if(s.show.includes('sin')){line([c,0],P,COLORS.green,{width:3.4});text([c,sn/2],`sin θ = ${formatValue(sn)}`,{dx:c>=0?8:-8,anchor:c>=0?'start':'end',color:COLORS.green,size:12});}
        if(s.show.includes('tan')){const tn=Math.tan(t);if(Number.isFinite(tn)&&Math.abs(tn)<4){line([1,0],[1,tn],COLORS.orange,{width:3,dashed:true});text([1,tn/2],`tan θ = ${formatValue(tn)}`,{dx:8,anchor:'start',color:COLORS.orange,size:12});}}
        poly(sampleArc([0,0],.28,0,t),COLORS.ink,{width:1.6});
        text([.42*Math.cos(t/2),.42*Math.sin(t/2)],s.unit==='deg'?`θ = ${formatValue(raw)}°`:`θ = ${formatValue(raw)} rad`,{size:12});
        dot(P,color,{r:6});
        if(s.drag&&typeof s.angle==='string'&&spec.params.some(p=>p.name===s.angle))handles.push({id:el.id??'unitcircle',at:P,mode:'angle',param:s.angle,unit:s.unit});
        return;
      }
    }
  }

  for(const el of spec.elements)if(stage===null||(stage>=el.stage&&stage<=el.until))build(el);
  return {prims,handles,layout:spec.elements.some(e=>LAYOUT_TYPES.includes(e.shape.type)),texts};
}

const plainLength=(text:string)=>text.replace(/\\[a-zA-Z]+|[{}^_]/g,'').length;

export function primBounds(prims:Prim[],layout:boolean):Bounds|null {
  let b:Bounds|null=null;
  const add=(x:number,y:number,px=0)=>{
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    b=b?{x0:Math.min(b.x0,x-px),x1:Math.max(b.x1,x+px),y0:Math.min(b.y0,y),y1:Math.max(b.y1,y)}:{x0:x-px,x1:x+px,y0:y,y1:y};
  };
  for(const p of prims){
    if(p.k==='line'){add(...p.a);add(...p.b);}
    else if(p.k==='poly'){if(!p.unbounded)for(const q of p.pts)if(Math.abs(q[1])<=60&&Math.abs(q[0])<=1e4)add(...q);}
    else if(p.k==='circle'){add(p.c[0]-p.r,p.c[1]-p.r);add(p.c[0]+p.r,p.c[1]+p.r);}
    else if(p.k==='dot')add(...p.at);
    else add(p.at[0],p.at[1],layout?plainLength(p.text)*3.8+6:0);
  }
  return b;
}

// A view that holds every stage and every slider position, so it never jumps while exploring.
export function sceneBounds(spec:DiagramSpec):{bounds:Bounds;layout:boolean} {
  const base=initialState(spec),states:State[]=[base];
  for(const p of spec.params)for(const v of [p.min,p.max])states.push({...base,values:{...base.values,[p.name]:v}});
  let bounds:Bounds|null=null,layout=false;
  for(const state of states){
    const scene=buildScene(spec,state,null);layout=scene.layout;
    const b=primBounds(scene.prims,scene.layout);
    if(b)bounds=bounds?{x0:Math.min(bounds.x0,b.x0),x1:Math.max(bounds.x1,b.x1),y0:Math.min(bounds.y0,b.y0),y1:Math.max(bounds.y1,b.y1)}:b;
  }
  const out=bounds??{x0:-1,x1:1,y0:-1,y1:1};
  if(out.x1-out.x0<1e-6){out.x0-=1;out.x1+=1;}
  if(out.y1-out.y0<1e-6){out.y0-=1;out.y1+=1;}
  return {bounds:out,layout};
}

export function dragPoint(spec:DiagramSpec,state:State,handle:Handle,to:Pt):State {
  const values={...state.values};
  const clamp=(name:string,v:number)=>{const p=spec.params.find(item=>item.name===name)!;return Math.min(p.max,Math.max(p.min,v));};
  if(handle.mode==='angle'&&handle.param){
    const p=spec.params.find(item=>item.name===handle.param)!,full=handle.unit==='rad'?2*Math.PI:360;
    const raw=Math.atan2(to[1],to[0])/(2*Math.PI)*full,current=values[handle.param];
    let best=NaN;
    for(let k=-4;k<=4;k++){const v=raw+k*full;if(v>=p.min&&v<=p.max&&(Number.isNaN(best)||Math.abs(v-current)<Math.abs(best-current)))best=v;}
    values[handle.param]=Number.isNaN(best)?clamp(handle.param,raw):best;
    return {values,drags:state.drags};
  }
  const drag={...state.drags[handle.id]};
  if(handle.mode!=='y'){if(handle.bindX)values[handle.bindX]=clamp(handle.bindX,to[0]);else drag.x=to[0];}
  if(handle.mode!=='x'){if(handle.bindY)values[handle.bindY]=clamp(handle.bindY,to[1]);else drag.y=to[1];}
  return {values,drags:{...state.drags,[handle.id]:drag}};
}

const noun:Record<string,string>={point:'point',segment:'segment',arrow:'arrow',polygon:'polygon',rect:'rectangle',circle:'circle',arc:'arc',angle:'angle mark',rightangle:'right-angle mark',dimension:'measurement',text:'label',curve:'curve',axes:'set of axes',tree:'tree',numberline:'number line',areamodel:'area model',balance:'balance scale',unitcircle:'unit circle',line:'line',region:'shaded region',vector:'vector',vectorsum:'vector sum',transform:'transformation',midpoint:'midpoint',foot:'perpendicular foot',along:'point',intersect:'intersection point',rotated:'rotated point',reflected:'reflected point',center:'triangle centre',venn:'Venn diagram',bars:'bar chart',fractionbar:'fraction bar',riemann:'Riemann sum',ellipse:'ellipse',parabola:'parabola',implicit:'curve',sector:'sector',circlesegment:'circle segment',overlap:'overlap',halfplane:'half-plane',box:'box',cylinder:'cylinder',cone:'cone',pyramid:'pyramid',sphere:'sphere',boxplot:'box plot',scatter:'scatter plot',pie:'pie chart',normal:'normal curve',flowchart:'flowchart'};
export function describeScene(spec:DiagramSpec,scene:Scene,stage:number|null):string {
  const counts=new Map<string,number>();
  for(const el of spec.elements){
    if(stage!==null&&(stage<el.stage||stage>el.until))continue;
    counts.set(el.shape.type,(counts.get(el.shape.type)??0)+1);
  }
  const shown=[...counts].map(([type,n])=>`${n} ${noun[type]}${n>1?'s':''}`).join(', ');
  const labels=scene.texts.filter(t=>t.trim()).slice(0,14).join('; ');
  return `Diagram: ${spec.caption} Shows ${shown||'nothing yet'}.${labels?` Labels: ${labels}.`:''}`;
}
