import {compileExpression,CONSTANTS,ExpressionError,type Compiled} from '../graph/expression';
import {finite,optionalText,parseParams,record,type GraphParam} from '../graph/spec';

export const MAX_DIAGRAM_JSON=7000,MAX_DIAGRAMS_PER_CONTENT=3;
export const COLORS:Record<string,string>={ink:'#26342d',gray:'#8b9285',green:'#365b44',blue:'#3b6ea5',orange:'#b5651d',purple:'#8a4f7d',red:'#c0563b',gold:'#b5851d'};

export type Expr=number|string;
export type Coord=[Expr,Expr];
// An endpoint is the id of a point element (so dragging the point moves everything attached) or explicit coordinates.
export type End=string|Coord;
export type TreeNode={label:string;edge?:string;children:TreeNode[]};
export type Interval={from:Expr|null;to:Expr|null;fromOpen:boolean;toOpen:boolean;color?:string};
export type Mark={at:Expr;label?:string;style:'point'|'open'|'closed'};
export type Item={label:string;weight:Expr};
export type Size={size:Expr;label?:string};

export type Shape=
  |{type:'point';at:Coord;drag?:'free'|'x'|'y'}
  |{type:'segment'|'arrow';ends:[End,End];ticks?:number;parallel?:number}
  |{type:'polygon';pts:End[]}
  |{type:'rect';box:[Expr,Expr,Expr,Expr]}
  |{type:'circle';center:End;radius:Expr}
  |{type:'arc';center:End;radius:Expr;from:Expr;to:Expr}
  |{type:'angle'|'rightangle';ends:[End,End,End];ticks?:number}
  |{type:'dimension';ends:[End,End];offset:number}
  |{type:'text';text:string;at:End}
  |{type:'curve';expr:string;from?:Expr;to?:Expr}
  |{type:'axes';range:[number,number,number,number];grid:boolean}
  |{type:'tree';root:TreeNode;at:Coord;direction:'right'|'down'}
  |{type:'numberline';range:[Expr,Expr];step?:Expr;marks:Mark[];intervals:Interval[];y:Expr}
  |{type:'areamodel';cols:Size[];rows:Size[];at:Coord}
  |{type:'balance';left:Item[];right:Item[];at:Coord}
  |{type:'unitcircle';angle:Expr;unit:'deg'|'rad';show:('sin'|'cos'|'tan')[];drag:boolean}
  |{type:'line';ends:[End,End]}
  |{type:'region';between:[Expr,Expr];from:Expr;to:Expr}
  |{type:'vector';delta:Coord;from:End}
  |{type:'vectorsum';vectors:Coord[];from:End;parallelogram:boolean;labels:string[];sum?:string}
  |{type:'transform';shape:End[];kind:'reflect'|'rotate'|'dilate'|'translate';axis?:'x'|'y'|[End,End];center?:End;angle?:Expr;factor?:Expr;by?:Coord;names:string[]}
  |{type:'midpoint';ends:[End,End]}
  |{type:'foot';ends:[End,End,End]}
  |{type:'along';from:End;to:End;t:Expr}
  |{type:'intersect';of:[string,string];index:number}
  |{type:'rotated';point:End;center:End;angle:Expr}
  |{type:'reflected';ends:[End,End,End]}
  |{type:'center';ends:[End,End,End];kind:'centroid'|'circumcenter'|'incenter'|'orthocenter'}
  |{type:'venn';sets:string[];regions:Record<string,string>;universe:boolean}
  |{type:'bars';values:Expr[];labels:string[];histogram:boolean;yLabel?:string}
  |{type:'fractionbar';rows:{parts:Expr;shaded:Expr;label?:string}[]}
  |{type:'riemann';expr:string;from:Expr;to:Expr;n:Expr;method:'left'|'right'|'mid'}
  |{type:'ellipse';center:End;a:Expr;b:Expr;angle:Expr;foci:boolean}
  |{type:'parabola';focus:End;directrix:[End,End];reach:number}
  |{type:'implicit';equation:string;expr:string;range:[number,number,number,number]}
  |{type:'sector'|'circlesegment';center:End;radius:Expr;from:Expr;to:Expr}
  |{type:'overlap';of:[string,string]}
  |{type:'halfplane';ends:[End,End];side:'left'|'right'}
  |{type:'box';dims:[Expr,Expr,Expr];at:Coord;diagonal:boolean;labels:Record<string,string>}
  |{type:'cylinder'|'cone';dims:[Expr,Expr];at:Coord;axis:boolean;labels:Record<string,string>}
  |{type:'pyramid';dims:[Expr,Expr,Expr];at:Coord;axis:boolean;labels:Record<string,string>}
  |{type:'sphere';radius:Expr;at:Coord;labels:Record<string,string>}
  |{type:'boxplot';groups:{label?:string;values?:Expr[];summary?:Expr[]}[]}
  |{type:'scatter';points:Coord[];fit:boolean;xLabel?:string;yLabel?:string}
  |{type:'pie';slices:{label:string;value:Expr}[]}
  |{type:'normal';mean:Expr;sd:Expr;from:Expr|null;to:Expr|null}
  |{type:'flowchart';nodes:{id:string;label:string;kind:'start'|'step'|'decision'|'end'}[];edges:{from:string;to:string;label?:string}[];at:Coord};
export type Element={id?:string;stage:number;until:number;color:string;fill?:string;label?:string;math:boolean;dashed:boolean;shape:Shape};
export type Stage={title:string;note?:string};
export type DiagramSpec={
  title?:string;caption:string;params:GraphParam[];lets:{name:string;expr:string}[];elements:Element[];stages:Stage[];experiments:string[];
  compiled:Map<string,Compiled>;
};

const COMMON=['id','stage','until','color','fill','label','math','dashed'];
// The key that names an element's type, and the extra keys that type accepts.
const TYPES:Record<string,string[]>={
  point:['drag'],segment:['ticks','parallel'],arrow:[],polygon:[],rect:[],circle:[],arc:[],angle:['ticks'],rightangle:[],dimension:['offset'],text:['at'],curve:['from','to'],axes:[],
  tree:['at','direction'],numberline:['y'],areamodel:['at'],balance:['at'],unitcircle:[],
  line:[],region:[],vector:['from'],vectorsum:[],transform:[],midpoint:[],foot:[],along:[],intersect:['index'],rotated:[],reflected:[],center:['kind'],
  venn:[],bars:[],fractionbar:[],riemann:[],
  ellipse:['rotate','foci'],parabola:[],implicit:['range'],sector:[],circlesegment:[],overlap:[],halfplane:['side'],
  box:['at','diagonal','labels'],cylinder:['at','axis','labels'],cone:['at','axis','labels'],pyramid:['at','axis','labels'],sphere:['at','labels'],
  boxplot:[],scatter:[],pie:[],normal:[],flowchart:['at']
};
const SOLID_LABELS:Record<string,string[]>={box:['width','depth','height','diagonal'],cylinder:['radius','height'],cone:['radius','height','slant'],pyramid:['width','depth','height'],sphere:['radius']};
// Elements that define a point other than the plain `point`; they need an id and may only use points defined before them.
export const POINT_MAKERS=['midpoint','foot','along','intersect','rotated','reflected','center'];
const VENN_KEYS:Record<number,string[]>={2:['A','B','AB','none'],3:['A','B','C','AB','AC','BC','ABC','none']};
const KEYS=['title','caption','params','let','elements','stages','experiments'];
const ID=/^[A-Za-z][A-Za-z0-9_]{0,15}$/,NAME=/^[a-zA-Z]$/;
const LIMITS={nodes:12,edges:24,groupValues:30,points:30,slices:8,elements:40,treeNodes:40,treeDepth:6,side:6,sizes:5,marks:10,intervals:4,polygon:12,stages:8,lets:8};

const fail=(what:string):never=>{throw new Error(`Invalid diagram ${what}`);};
const list=(value:unknown,max:number,what:string):unknown[]=>{if(!Array.isArray(value)||value.length>max)fail(what);return value as unknown[];};
const text=(value:unknown,max:number,what:string)=>{if(typeof value!=='string'||!value.trim()||value.length>max)fail(what);return value as string;};
const expr=(value:unknown,what:string):Expr=>{
  if(typeof value==='number')return finite(value,what);
  return text(value,120,what);
};
const coord=(value:unknown,what:string):Coord=>{const a=list(value,2,what);if(a.length!==2)fail(what);return [expr(a[0],what),expr(a[1],what)];};
const end=(value:unknown,what:string):End=>typeof value==='string'?(ID.test(value)?value:fail(what)):coord(value,what);
const ends=(value:unknown,count:number,what:string):End[]=>{const a=list(value,count,what);if(a.length!==count)fail(what);return a.map(item=>end(item,what));};
const color=(value:unknown,what:string)=>{if(typeof value!=='string'||!(value in COLORS))fail(what);return value as string;};
const bool=(value:unknown,fallback:boolean,what:string)=>{if(value===undefined)return fallback;if(typeof value!=='boolean')fail(what);return value as boolean;};

const mark=(value:unknown,what:string)=>{if(value===undefined)return undefined;if(!Number.isInteger(value)||(value as number)<1||(value as number)>3)fail(what);return value as number;};
const labelsOf=(type:string,value:unknown)=>{
  const out:Record<string,string>={};
  if(value===undefined)return out;
  for(const [key,v] of Object.entries(record(value,SOLID_LABELS[type],`${type} labels`)))out[key]=text(v,30,`${type} label`);
  return out;
};

function node(value:unknown,depth:number,count:{n:number}):TreeNode {
  const v=record(value,['label','edge','children'],'tree node');
  if(++count.n>LIMITS.treeNodes||depth>LIMITS.treeDepth)fail('tree: too large');
  const children=v.children===undefined?[]:list(v.children,6,'tree children');
  return {label:text(v.label,60,'tree label'),edge:optionalText(v.edge,30,'tree edge'),children:children.map(child=>node(child,depth+1,count))};
}

function shape(type:string,value:unknown,extra:Record<string,unknown>):Shape {
  const at=():Coord=>extra.at===undefined?[0,0]:coord(extra.at,'position');
  switch(type){
    case 'point': {
      if(extra.drag!==undefined&&!['free','x','y'].includes(extra.drag as string))fail('drag mode');
      return {type,at:coord(value,'point'),drag:extra.drag as 'free'|'x'|'y'|undefined};
    }
    case 'segment': case 'arrow': return {type,ends:ends(value,2,type) as [End,End],ticks:mark(extra.ticks,'ticks'),parallel:mark(extra.parallel,'parallel marks')};
    case 'polygon': {const a=list(value,LIMITS.polygon,'polygon');if(a.length<3)fail('polygon');return {type,pts:a.map(item=>end(item,'polygon'))};}
    case 'rect': {const a=list(value,4,'rect');if(a.length!==4)fail('rect');return {type,box:a.map(item=>expr(item,'rect')) as [Expr,Expr,Expr,Expr]};}
    case 'circle': {const a=list(value,2,'circle');if(a.length!==2)fail('circle');return {type,center:end(a[0],'circle'),radius:expr(a[1],'circle')};}
    case 'arc': {const a=list(value,4,'arc');if(a.length!==4)fail('arc');return {type,center:end(a[0],'arc'),radius:expr(a[1],'arc'),from:expr(a[2],'arc'),to:expr(a[3],'arc')};}
    case 'angle': case 'rightangle': return {type,ends:ends(value,3,type) as [End,End,End],ticks:mark(extra.ticks,'ticks')};
    case 'dimension': return {type,ends:ends(value,2,'dimension') as [End,End],offset:extra.offset===undefined?.5:finite(extra.offset,'dimension offset')};
    case 'text': return {type,text:text(value,120,'text'),at:extra.at===undefined?fail('text needs at'):end(extra.at,'text position')};
    case 'curve': return {type,expr:text(value,120,'curve'),from:extra.from===undefined?undefined:expr(extra.from,'curve range'),to:extra.to===undefined?undefined:expr(extra.to,'curve range')};
    case 'axes': {
      const v=record(value,['range','grid'],'axes'),r=list(v.range,4,'axes range');
      if(r.length!==4||r.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e4)||!((r[0] as number)<(r[1] as number))||!((r[2] as number)<(r[3] as number)))fail('axes range');
      return {type,range:r as [number,number,number,number],grid:bool(v.grid,false,'axes grid')};
    }
    case 'tree': {
      const direction=extra.direction===undefined?'right':extra.direction;
      if(direction!=='right'&&direction!=='down')return fail('tree direction');
      return {type,root:node(value,1,{n:0}),at:at(),direction};
    }
    case 'numberline': {
      const v=record(value,['range','step','marks','intervals'],'number line'),r=list(v.range,2,'number line range');
      if(r.length!==2)fail('number line range');
      const marks=(v.marks===undefined?[]:list(v.marks,LIMITS.marks,'marks')).map(item=>{
        const m=record(item,['at','label','style'],'mark');
        if(m.style!==undefined&&!['point','open','closed'].includes(m.style as string))fail('mark style');
        return {at:expr(m.at,'mark'),label:optionalText(m.label,30,'mark label'),style:(m.style??'point') as Mark['style']};
      });
      const intervals=(v.intervals===undefined?[]:list(v.intervals,LIMITS.intervals,'intervals')).map(item=>{
        const i=record(item,['from','to','fromOpen','toOpen','color'],'interval');
        return {from:i.from===null||i.from===undefined?null:expr(i.from,'interval'),to:i.to===null||i.to===undefined?null:expr(i.to,'interval'),fromOpen:bool(i.fromOpen,false,'interval'),toOpen:bool(i.toOpen,false,'interval'),color:i.color===undefined?undefined:color(i.color,'interval color')};
      });
      return {type,range:[expr(r[0],'number line range'),expr(r[1],'number line range')],step:v.step===undefined?undefined:expr(v.step,'number line step'),marks,intervals,y:extra.y===undefined?0:expr(extra.y,'number line position')};
    }
    case 'areamodel': {
      const v=record(value,['cols','rows'],'area model');
      const sizes=(raw:unknown)=>list(raw,LIMITS.sizes,'area model sizes').map(item=>{const s=record(item,['size','label'],'size');return {size:expr(s.size,'size'),label:optionalText(s.label,30,'size label')};});
      const cols=sizes(v.cols),rows=sizes(v.rows);
      if(!cols.length||!rows.length)fail('area model');
      return {type,cols,rows,at:at()};
    }
    case 'balance': {
      const v=record(value,['left','right'],'balance');
      const side=(raw:unknown)=>list(raw,LIMITS.side,'balance items').map(item=>{const i=record(item,['label','weight'],'balance item');return {label:text(i.label,30,'balance label'),weight:expr(i.weight,'balance weight')};});
      return {type,left:side(v.left),right:side(v.right),at:at()};
    }
    case 'unitcircle': {
      const v=record(value,['angle','unit','show','drag'],'unit circle');
      if(v.unit!==undefined&&v.unit!=='deg'&&v.unit!=='rad')fail('unit circle unit');
      const show=v.show===undefined?['sin','cos']:list(v.show,3,'unit circle show');
      if(show.some(item=>!['sin','cos','tan'].includes(item as string)))fail('unit circle show');
      return {type,angle:expr(v.angle,'unit circle angle'),unit:(v.unit??'deg') as 'deg'|'rad',show:show as ('sin'|'cos'|'tan')[],drag:bool(v.drag,false,'unit circle drag')};
    }
    case 'line': return {type,ends:ends(value,2,'line') as [End,End]};
    case 'region': {
      const v=record(value,['between','from','to'],'region'),b=list(v.between,2,'region');
      if(b.length!==2)fail('region');
      return {type,between:[expr(b[0],'region'),expr(b[1],'region')],from:expr(v.from,'region'),to:expr(v.to,'region')};
    }
    case 'vector': return {type,delta:coord(value,'vector'),from:extra.from===undefined?[0,0]:end(extra.from,'vector start')};
    case 'vectorsum': {
      const v=record(value,['vectors','from','parallelogram','sum','labels'],'vector sum'),vectors=list(v.vectors,4,'vectors').map(c=>coord(c,'vector'));
      if(vectors.length<2)fail('vector sum');
      const labels=v.labels===undefined?[]:list(v.labels,4,'vector labels').map(l=>text(l,30,'vector label'));
      return {type,vectors,from:v.from===undefined?[0,0]:end(v.from,'vector start'),parallelogram:bool(v.parallelogram,false,'parallelogram'),labels,sum:optionalText(v.sum,40,'sum label')};
    }
    case 'transform': {
      const v=record(value,['shape','kind','axis','center','angle','factor','by','names'],'transform'),pts=list(v.shape,8,'transform shape');
      if(pts.length<2||!['reflect','rotate','dilate','translate'].includes(v.kind as string))fail('transform');
      const kind=v.kind as 'reflect'|'rotate'|'dilate'|'translate',out:Shape={type,shape:pts.map(item=>end(item,'transform shape')),kind,names:v.names===undefined?[]:list(v.names,8,'names').map(n=>text(n,10,'name'))};
      if(kind==='reflect'){
        if(v.axis==='x'||v.axis==='y')out.axis=v.axis;
        else out.axis=ends(v.axis,2,'reflection axis') as [End,End];
      }
      if(kind==='rotate'){out.center=end(v.center,'rotation centre');out.angle=expr(v.angle,'rotation angle');}
      if(kind==='dilate'){out.center=end(v.center,'dilation centre');out.factor=expr(v.factor,'dilation factor');}
      if(kind==='translate')out.by=coord(v.by,'translation');
      return out;
    }
    case 'midpoint': return {type,ends:ends(value,2,type) as [End,End]};
    case 'foot': case 'reflected': return {type,ends:ends(value,3,type) as [End,End,End]} as Shape;
    case 'along': {const a=list(value,3,'along');if(a.length!==3)fail('along');return {type,from:end(a[0],'along'),to:end(a[1],'along'),t:expr(a[2],'along')};}
    case 'intersect': {
      const a=list(value,2,'intersect');
      if(a.length!==2||a.some(item=>typeof item!=='string'||!ID.test(item)))fail('intersect: two element ids are needed');
      if(extra.index!==undefined&&extra.index!==0&&extra.index!==1)fail('intersect index');
      return {type,of:[a[0],a[1]] as [string,string],index:(extra.index??0) as number};
    }
    case 'rotated': {const a=list(value,3,'rotated');if(a.length!==3)fail('rotated');return {type,point:end(a[0],'rotated'),center:end(a[1],'rotated'),angle:expr(a[2],'rotated')};}
    case 'center': {
      const kind=extra.kind===undefined?'centroid':extra.kind;
      if(!['centroid','circumcenter','incenter','orthocenter'].includes(kind as string))fail('centre kind');
      return {type,ends:ends(value,3,'center') as [End,End,End],kind:kind as 'centroid'};
    }
    case 'venn': {
      const v=record(value,['sets','regions','universe'],'venn'),sets=list(v.sets,3,'venn sets').map(n=>text(n,24,'set name'));
      if(sets.length<2)fail('venn');
      const rawRegions=record(v.regions===undefined?{}:v.regions,VENN_KEYS[sets.length],'venn regions'),regions:Record<string,string>={};
      for(const [key,val] of Object.entries(rawRegions))regions[key]=text(val,30,'region text');
      return {type,sets,regions,universe:bool(v.universe,false,'universe')};
    }
    case 'bars': {
      const v=record(value,['values','labels','histogram','yLabel'],'bars'),values=list(v.values,12,'bar values').map(item=>expr(item,'bar value'));
      const labels=v.labels===undefined?[]:list(v.labels,12,'bar labels').map(l=>text(l,20,'bar label'));
      if(!values.length||(labels.length&&labels.length!==values.length))fail('bars');
      return {type,values,labels,histogram:bool(v.histogram,false,'histogram'),yLabel:optionalText(v.yLabel,30,'axis label')};
    }
    case 'fractionbar': {
      const rows=list(value,4,'fraction bars').map(item=>{const r=record(item,['parts','shaded','label'],'fraction bar');return {parts:expr(r.parts,'parts'),shaded:expr(r.shaded,'shaded'),label:optionalText(r.label,20,'label')};});
      if(!rows.length)fail('fraction bars');
      return {type,rows};
    }
    case 'riemann': {
      const v=record(value,['expr','from','to','n','method'],'riemann');
      if(v.method!==undefined&&!['left','right','mid'].includes(v.method as string))fail('riemann method');
      return {type,expr:text(v.expr,120,'riemann expression'),from:expr(v.from,'riemann'),to:expr(v.to,'riemann'),n:expr(v.n,'riemann'),method:(v.method??'left') as 'left'};
    }
    case 'ellipse': {
      const a=list(value,3,'ellipse');
      if(a.length!==3)fail('ellipse');
      return {type,center:end(a[0],'ellipse'),a:expr(a[1],'ellipse'),b:expr(a[2],'ellipse'),angle:extra.rotate===undefined?0:expr(extra.rotate,'ellipse rotation'),foci:bool(extra.foci,false,'foci')};
    }
    case 'parabola': {
      const v=record(value,['focus','directrix','reach'],'parabola');
      return {type,focus:end(v.focus,'parabola focus'),directrix:ends(v.directrix,2,'parabola directrix') as [End,End],reach:v.reach===undefined?6:finite(v.reach,'parabola reach')};
    }
    case 'implicit': {
      const equation=text(value,120,'equation'),parts=equation.split(/(?<![<>=!])=(?!=)/);
      if(parts.length!==2||!parts[0].trim()||!parts[1].trim())fail('implicit: write an equation with one =');
      const r=extra.range===undefined?[-10,10,-10,10]:list(extra.range,4,'implicit range');
      if(r.length!==4||r.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e4)||!((r[0] as number)<(r[1] as number))||!((r[2] as number)<(r[3] as number)))fail('implicit range');
      return {type,equation,expr:`(${parts[0]})-(${parts[1]})`,range:r as [number,number,number,number]};
    }
    case 'sector': case 'circlesegment': {
      const a=list(value,4,type);
      if(a.length!==4)fail(type);
      return {type,center:end(a[0],type),radius:expr(a[1],type),from:expr(a[2],type),to:expr(a[3],type)};
    }
    case 'overlap': {
      const a=list(value,2,'overlap');
      if(a.length!==2||a.some(item=>typeof item!=='string'||!ID.test(item)))fail('overlap: two element ids are needed');
      return {type,of:[a[0],a[1]] as [string,string]};
    }
    case 'halfplane': {
      if(extra.side!==undefined&&extra.side!=='left'&&extra.side!=='right')fail('halfplane side');
      return {type,ends:ends(value,2,'halfplane') as [End,End],side:(extra.side??'left') as 'left'|'right'};
    }
    case 'box': case 'pyramid': {
      const a=list(value,3,type);
      if(a.length!==3)fail(type);
      return {type,dims:a.map(item=>expr(item,type)) as [Expr,Expr,Expr],at:at(),diagonal:bool(extra.diagonal,false,'diagonal'),axis:bool(extra.axis,false,'axis'),labels:labelsOf(type,extra.labels)} as Shape;
    }
    case 'cylinder': case 'cone': {
      const a=list(value,2,type);
      if(a.length!==2)fail(type);
      return {type,dims:a.map(item=>expr(item,type)) as [Expr,Expr],at:at(),axis:bool(extra.axis,false,'axis'),labels:labelsOf(type,extra.labels)};
    }
    case 'sphere': return {type,radius:expr(value,'sphere'),at:at(),labels:labelsOf(type,extra.labels)};
    case 'boxplot': {
      const v=record(value,['groups','values','summary','label'],'box plot');
      const group=(raw:unknown)=>{
        const g=record(raw,['label','values','summary'],'box plot group');
        const values=g.values===undefined?undefined:list(g.values,LIMITS.groupValues,'box plot values').map(item=>expr(item,'box plot value'));
        const summary=g.summary===undefined?undefined:list(g.summary,5,'box plot summary').map(item=>expr(item,'box plot summary'));
        if((values===undefined)===(summary===undefined)||(values&&values.length<2)||(summary&&summary.length!==5))fail('box plot group');
        return {label:optionalText(g.label,24,'group label'),values,summary};
      };
      const groups=v.groups===undefined?[group({label:v.label,values:v.values,summary:v.summary})]:list(v.groups,3,'box plot groups').map(group);
      if(!groups.length)fail('box plot');
      return {type,groups};
    }
    case 'scatter': {
      const v=record(value,['points','fit','xLabel','yLabel'],'scatter'),points=list(v.points,LIMITS.points,'scatter points').map(item=>coord(item,'scatter point'));
      if(points.length<2)fail('scatter');
      return {type,points,fit:bool(v.fit,true,'fit'),xLabel:optionalText(v.xLabel,30,'x label'),yLabel:optionalText(v.yLabel,30,'y label')};
    }
    case 'pie': {
      const slices=list(value,LIMITS.slices,'pie').map(item=>{const r=record(item,['label','value'],'pie slice');return {label:text(r.label,24,'slice label'),value:expr(r.value,'slice value')};});
      if(slices.length<2)fail('pie');
      return {type,slices};
    }
    case 'normal': {
      const v=record(value,['mean','sd','from','to'],'normal');
      const bound=(raw:unknown)=>raw===undefined||raw===null?null:expr(raw,'normal bound');
      return {type,mean:expr(v.mean,'normal mean'),sd:expr(v.sd,'normal sd'),from:bound(v.from),to:bound(v.to)};
    }
    case 'flowchart': {
      const v=record(value,['nodes','edges'],'flowchart'),nodes=list(v.nodes,LIMITS.nodes,'flowchart nodes').map(item=>{
        const n=record(item,['id','label','kind'],'flowchart node');
        if(typeof n.id!=='string'||!ID.test(n.id)||(n.kind!==undefined&&!['start','step','decision','end'].includes(n.kind as string)))fail('flowchart node');
        return {id:n.id as string,label:text(n.label,40,'node label'),kind:(n.kind??'step') as 'start'|'step'|'decision'|'end'};
      });
      if(nodes.length<2||new Set(nodes.map(n=>n.id)).size!==nodes.length)fail('flowchart nodes');
      const edges=list(v.edges,LIMITS.edges,'flowchart edges').map(item=>{
        const e=record(item,['from','to','label'],'flowchart edge');
        if(typeof e.from!=='string'||typeof e.to!=='string'||!nodes.some(n=>n.id===e.from)||!nodes.some(n=>n.id===e.to))fail('flowchart edge');
        return {from:e.from as string,to:e.to as string,label:optionalText(e.label,24,'edge label')};
      });
      return {type,nodes,edges,at:at()};
    }
  }
  return fail('element type');
}

function element(raw:unknown,stageCount:number):Element {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('element');
  const keys=Object.keys(raw as object),typeKeys=keys.filter(k=>k in TYPES);
  if(typeKeys.length!==1)fail('element: exactly one type key is needed');
  const type=typeKeys[0],v=record(raw,[...COMMON,type,...TYPES[type]],`${type} element`);
  const extra:Record<string,unknown>={};
  for(const key of TYPES[type])extra[key]=v[key];
  const stage=v.stage===undefined?1:v.stage,until=v.until===undefined?stageCount:v.until;
  if(!Number.isInteger(stage)||(stage as number)<1||(stage as number)>stageCount||!Number.isInteger(until)||(until as number)<(stage as number)||(until as number)>stageCount)fail('stage');
  if(v.id!==undefined&&(typeof v.id!=='string'||!ID.test(v.id)))fail('id');
  if(POINT_MAKERS.includes(type)&&v.id===undefined)fail(`${type}: it defines a point, so it needs an id`);
  return {id:v.id as string|undefined,stage:stage as number,until:until as number,color:v.color===undefined?'ink':color(v.color,'color'),fill:v.fill===undefined?undefined:color(v.fill,'fill'),label:optionalText(v.label,80,'label'),math:bool(v.math,false,'math'),dashed:bool(v.dashed,false,'dashed'),shape:shape(type,v[type],extra)};
}

export function parseDiagramSpec(json:string):DiagramSpec {
  if(typeof json!=='string'||json.length>MAX_DIAGRAM_JSON)throw new Error('Diagram specification is too long');
  let data:unknown;try{data=JSON.parse(json);}catch{throw new Error('Diagram specification is not valid JSON');}
  const v=record(data,KEYS,'specification');
  const caption=optionalText(v.caption,300,'caption');
  if(!caption?.trim())throw new Error('A diagram needs a caption saying what it shows');
  const params=parseParams(v.params,NAME,'Parameter names are single letters');
  const rawLets=v.let===undefined?{}:v.let;
  if(!rawLets||typeof rawLets!=='object'||Array.isArray(rawLets)||Object.keys(rawLets).length>LIMITS.lets)fail('let');
  const lets=Object.entries(rawLets as Record<string,unknown>).map(([name,e])=>{
    if(!NAME.test(name)||typeof e!=='string'||params.some(p=>p.name===name))fail('let');
    return {name,expr:e as string};
  });
  if(new Set(lets.map(l=>l.name)).size!==lets.length)fail('let');
  const stages=(v.stages===undefined?[]:list(v.stages,LIMITS.stages,'stages')).map(item=>{
    const s=record(item,['title','note'],'stage');
    return {title:text(s.title,60,'stage title'),note:optionalText(s.note,300,'stage note')};
  });
  const rawElements=list(v.elements,LIMITS.elements,'elements');
  if(!rawElements.length)throw new Error('A diagram needs at least one element');
  const elements=rawElements.map(item=>element(item,Math.max(1,stages.length)));
  const rawExperiments=v.experiments===undefined?[]:list(v.experiments,4,'experiments');
  const experiments=rawExperiments.map(item=>text(item,200,'experiment'));

  // Every numeric field is an expression over sliders and earlier lets, so check it compiles and uses only those names.
  const compiled=new Map<string,Compiled>(),known=new Set<string>(params.map(p=>p.name));
  const compile=(source:string,allowed:Set<string>)=>{
    let c=compiled.get(source);
    if(!c){try{c=compileExpression(source);}catch(error){throw error instanceof ExpressionError?error:new Error('Invalid diagram expression');}compiled.set(source,c);}
    for(const name of c.vars)if(!allowed.has(name)&&!(name in CONSTANTS))throw new Error(`Diagram uses "${name}", which is not a slider or a let value`);
  };
  for(const l of lets){compile(l.expr,known);known.add(l.name);}
  const usesX=(type:string)=>['curve','region','riemann','implicit'].includes(type);
  if(elements.some(e=>usesX(e.shape.type))&&known.has('x'))throw new Error('A diagram with a curve, region, sum or equation cannot also use x as a slider or let name');
  if(elements.some(e=>e.shape.type==='implicit')&&known.has('y'))throw new Error('A diagram with an equation in x and y cannot also use y as a slider or let name');
  const byId=new Map<string,{element:Element;index:number}>();
  elements.forEach((element,index)=>{if(element.id){if(byId.has(element.id))fail('id: duplicate');byId.set(element.id,{element,index});}});
  for(const e of elements)if(e.shape.type==='point'&&e.shape.drag&&!e.id)fail('point: a draggable point needs an id');
  const withX=new Set([...known,'x']),withXY=new Set([...known,'x','y']);
  const check=(e:Expr,allowed=known)=>{if(typeof e==='string')compile(e,allowed);};
  const checkCoord=(c:Coord)=>c.forEach(e=>check(e));
  // A point reference must name a point element. A constructed point may only use plain points and constructions before it,
  // so every construction can be worked out in order.
  const checkEnd=(item:End,before=Infinity)=>{
    if(typeof item!=='string')return checkCoord(item);
    const target=byId.get(item);
    if(!target||(target.element.shape.type!=='point'&&!POINT_MAKERS.includes(target.element.shape.type)))throw new Error(`Diagram refers to "${item}", which is not a point element`);
    if(target.element.shape.type!=='point'&&target.index>=before)throw new Error(`"${item}" is constructed after it is used; define it earlier`);
  };
  elements.forEach(({shape:s},index)=>{
    const point=(item:End)=>checkEnd(item,POINT_MAKERS.includes(s.type)?index:Infinity);
    switch(s.type){
      case 'point': checkCoord(s.at);break;
      case 'segment': case 'arrow': case 'dimension': case 'angle': case 'rightangle': case 'line': case 'midpoint': case 'foot': case 'reflected': case 'center': s.ends.forEach(point);break;
      case 'polygon': s.pts.forEach(point);break;
      case 'rect': s.box.forEach(e=>check(e));break;
      case 'circle': point(s.center);check(s.radius);break;
      case 'arc': point(s.center);[s.radius,s.from,s.to].forEach(e=>check(e));break;
      case 'text': point(s.at);break;
      case 'curve': compile(s.expr,withX);[s.from,s.to].forEach(e=>e!==undefined&&check(e));break;
      case 'tree': checkCoord(s.at);break;
      case 'numberline': s.range.forEach(e=>check(e));if(s.step!==undefined)check(s.step);check(s.y);s.marks.forEach(m=>check(m.at));s.intervals.forEach(i=>{if(i.from!==null)check(i.from);if(i.to!==null)check(i.to);});break;
      case 'areamodel': checkCoord(s.at);[...s.cols,...s.rows].forEach(z=>check(z.size));break;
      case 'balance': checkCoord(s.at);[...s.left,...s.right].forEach(i=>check(i.weight));break;
      case 'unitcircle': check(s.angle);break;
      case 'axes': break;
      case 'region': s.between.forEach(e=>check(e,withX));check(s.from);check(s.to);break;
      case 'vector': checkCoord(s.delta);point(s.from);break;
      case 'vectorsum': s.vectors.forEach(checkCoord);point(s.from);break;
      case 'transform': s.shape.forEach(point);if(Array.isArray(s.axis))s.axis.forEach(point);if(s.center!==undefined)point(s.center);if(s.angle!==undefined)check(s.angle);if(s.factor!==undefined)check(s.factor);if(s.by)checkCoord(s.by);break;
      case 'along': point(s.from);point(s.to);check(s.t);break;
      case 'rotated': point(s.point);point(s.center);check(s.angle);break;
      case 'intersect':
        for(const id of s.of){
          const target=byId.get(id);
          if(!target||!['segment','line','circle'].includes(target.element.shape.type))throw new Error(`intersect uses "${id}", which is not a segment, line or circle`);
          if(target.index>=index)throw new Error(`intersect must come after "${id}"`);
          const t=target.element.shape;
          if(t.type==='circle')checkEnd(t.center,index);else if(t.type==='segment'||t.type==='line')t.ends.forEach(e=>checkEnd(e,index));
        }
        break;
      case 'venn': break;
      case 'bars': s.values.forEach(e=>check(e));break;
      case 'fractionbar': s.rows.forEach(r=>{check(r.parts);check(r.shaded);});break;
      case 'riemann': compile(s.expr,withX);check(s.from);check(s.to);check(s.n);break;
      case 'ellipse': point(s.center);[s.a,s.b,s.angle].forEach(e=>check(e));break;
      case 'parabola': point(s.focus);s.directrix.forEach(point);break;
      case 'implicit': compile(s.expr,withXY);break;
      case 'sector': case 'circlesegment': point(s.center);[s.radius,s.from,s.to].forEach(e=>check(e));break;
      case 'overlap':
        for(const id of s.of){
          const target=byId.get(id);
          if(!target||!['circle','polygon','rect','ellipse'].includes(target.element.shape.type))throw new Error(`overlap uses "${id}", which is not a circle, polygon, rectangle or ellipse`);
          if(target.index>=index)throw new Error(`overlap must come after "${id}"`);
        }
        break;
      case 'halfplane': s.ends.forEach(point);break;
      case 'box': case 'pyramid': s.dims.forEach(e=>check(e));checkCoord(s.at);break;
      case 'cylinder': case 'cone': s.dims.forEach(e=>check(e));checkCoord(s.at);break;
      case 'sphere': check(s.radius);checkCoord(s.at);break;
      case 'boxplot': s.groups.forEach(g=>[...(g.values??[]),...(g.summary??[])].forEach(e=>check(e)));break;
      case 'scatter': s.points.forEach(checkCoord);break;
      case 'pie': s.slices.forEach(sl=>check(sl.value));break;
      case 'normal': check(s.mean);check(s.sd);if(s.from!==null)check(s.from);if(s.to!==null)check(s.to);break;
      case 'flowchart': checkCoord(s.at);break;
    }
  });
  return {title:optionalText(v.title,80,'title'),caption,params,lets,elements,stages,experiments,compiled};
}
