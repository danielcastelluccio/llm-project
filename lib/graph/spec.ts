import {compileCurve,CONSTANTS,ExpressionError} from './expression';
import {implicitSegments} from './plot';

export type GraphParam={name:string;value:number;min:number;max:number;step:number;caption?:string};
export type GraphExpression={expr:string;label?:string};
// Shade where the `above` curve is higher than the `below` curve; an omitted side is the x-axis (y = 0).
export type GraphShade={above?:number;below?:number};
// A point the learner can drag along one curve, optionally with its tangent line.
export type GraphPoint={expression:number;x:number;tangent:boolean};
export type GraphSpec={title?:string;caption:string;expressions:GraphExpression[];params:GraphParam[];x:[number,number];y:[number,number];shade:GraphShade[];point?:GraphPoint;experiments:string[]};

export const MAX_GRAPH_JSON=3000,MAX_GRAPHS_PER_CONTENT=3;
const KEYS=['title','caption','expressions','params','x','y','shade','point','experiments'],SHADE_KEYS=['above','below'],POINT_KEYS=['expression','x','tangent'],PARAM_KEYS=['name','value','min','max','step','caption'],EXPRESSION_KEYS=['expr','label'];
const LIMIT=1e4,MAX_EXPERIMENTS=4;

export const record=(value:unknown,keys:string[],what:string)=>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key)))throw new Error(`Invalid graph ${what}`);
  return value as Record<string,unknown>;
};
export const optionalText=(value:unknown,max:number,what:string)=>{
  if(value===undefined||value===null||value==='')return undefined;
  if(typeof value!=='string'||value.length>max)throw new Error(`Invalid graph ${what}`);
  return value;
};
export const finite=(value:unknown,what:string)=>{
  if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>LIMIT)throw new Error(`Invalid graph ${what}`);
  return value;
};
const range=(value:unknown,what:string):[number,number]=>{
  if(!Array.isArray(value)||value.length!==2)throw new Error(`Invalid graph ${what} range`);
  const lo=finite(value[0],`${what} range`),hi=finite(value[1],`${what} range`);
  if(!(lo<hi))throw new Error(`Invalid graph ${what} range`);
  return [lo,hi];
};
// A slider step is about 1/100 of the range, rounded to a power of ten times 1, 2 or 5.
const defaultStep=(min:number,max:number)=>{
  const raw=(max-min)/100,magnitude=10**Math.floor(Math.log10(raw)),unit=raw/magnitude;
  return (unit<1.5?1:unit<3.5?2:unit<7.5?5:10)*magnitude;
};

// Slider parameters, shared by graphs and diagrams; `names` says which single letters a parameter may be called.
export function parseParams(raw:unknown,names:RegExp,nameError:string):GraphParam[] {
  const list=raw===undefined?[]:raw;
  if(!Array.isArray(list)||list.length>6)throw new Error('At most 6 parameters are allowed');
  const params=list.map(item=>{
    const p=record(item,PARAM_KEYS,'parameter');
    if(typeof p.name!=='string'||!names.test(p.name))throw new Error(nameError);
    const min=finite(p.min,'parameter range'),max=finite(p.max,'parameter range');
    if(!(min<max))throw new Error('Invalid graph parameter range');
    const value=Math.min(max,Math.max(min,finite(p.value,'parameter value')));
    const step=p.step===undefined?defaultStep(min,max):finite(p.step,'parameter step');
    if(!(step>0))throw new Error('Invalid graph parameter step');
    return {name:p.name,value,min,max,step,caption:optionalText(p.caption,120,'parameter caption')};
  });
  if(new Set(params.map(p=>p.name)).size!==params.length)throw new Error('Duplicate parameter');
  return params;
}

export function paramScope(spec:GraphSpec,values?:Record<string,number>) {
  const scope:Record<string,number>={...CONSTANTS};
  for(const param of spec.params)scope[param.name]=values?.[param.name]??param.value;
  return scope;
}

export function parseGraphSpec(json:string):GraphSpec {
  if(typeof json!=='string'||json.length>MAX_GRAPH_JSON)throw new Error('Graph specification is too long');
  let data:unknown;try{data=JSON.parse(json);}catch{throw new Error('Graph specification is not valid JSON');}
  const v=record(data,KEYS,'specification');
  if(!Array.isArray(v.expressions)||v.expressions.length<1||v.expressions.length>4)throw new Error('A graph needs 1 to 4 expressions');
  const expressions=v.expressions.map(item=>{
    const e=record(item,EXPRESSION_KEYS,'expression');
    if(typeof e.expr!=='string')throw new Error('Invalid graph expression');
    return {expr:e.expr,label:optionalText(e.label,60,'label')};
  });
  const params=parseParams(v.params,/^[a-wzA-Z]$/,'Parameter names are single letters other than x and y');
  const x=range(v.x,'x'),index=(value:unknown,what:string)=>{
    if(value===undefined||value===null)return undefined;
    if(!Number.isInteger(value)||(value as number)<0||(value as number)>=expressions.length)throw new Error(`Invalid graph ${what}`);
    return value as number;
  };
  const rawShade=v.shade===undefined?[]:v.shade;
  if(!Array.isArray(rawShade)||rawShade.length>2)throw new Error('A graph allows at most 2 shaded regions');
  const shade=rawShade.map(item=>{
    const r=record(item,SHADE_KEYS,'shaded region'),above=index(r.above,'shaded region'),below=index(r.below,'shaded region');
    if((above===undefined&&below===undefined)||above===below)throw new Error('Invalid graph shaded region');
    return {above,below};
  });
  let point:GraphPoint|undefined;
  if(v.point!==undefined&&v.point!==null){
    const r=record(v.point,POINT_KEYS,'point');
    if(r.tangent!==undefined&&typeof r.tangent!=='boolean')throw new Error('Invalid graph point');
    const px=r.x===undefined?(x[0]+x[1])/2:finite(r.x,'point');
    point={expression:index(r.expression,'point')??0,x:Math.min(x[1],Math.max(x[0],px)),tangent:r.tangent===true};
  }
  const caption=optionalText(v.caption,300,'caption');
  if(!caption?.trim())throw new Error('A graph needs a caption saying what it shows');
  const rawExperiments=v.experiments===undefined?[]:v.experiments;
  if(!Array.isArray(rawExperiments)||rawExperiments.length>MAX_EXPERIMENTS)throw new Error(`A graph allows at most ${MAX_EXPERIMENTS} suggested experiments`);
  const experiments=rawExperiments.map(item=>{const text=optionalText(item,200,'experiment');if(!text?.trim())throw new Error('Invalid graph experiment');return text;});
  const spec:GraphSpec={title:optionalText(v.title,80,'title'),caption,expressions,params,x,y:range(v.y,'y'),shade,point,experiments};
  const scope=paramScope(spec);let visible=false;
  const curves=expressions.map(({expr})=>{
    try{return compileCurve(expr);}catch(error){throw error instanceof ExpressionError?error:new Error('Invalid graph expression');}
  });
  curves.forEach(curve=>{
    const allowed=new Set(['x',...(curve.kind==='implicit'?['y']:[]),...Object.keys(CONSTANTS),...params.map(p=>p.name)]);
    for(const name of curve.vars)if(!allowed.has(name))throw new Error(`Graph uses "${name}", which is not ${curve.kind==='implicit'?'x, y':'x'} or a declared parameter`);
    if(visible)return;
    if(curve.kind==='implicit')visible=implicitSegments(curve.evaluate,{...scope},{x0:spec.x[0],x1:spec.x[1],y0:spec.y[0],y1:spec.y[1]},50,50).length>0;
    else for(let i=0;i<=40&&!visible;i++){scope.x=spec.x[0]+(spec.x[1]-spec.x[0])*i/40;if(Number.isFinite(curve.evaluate(scope)))visible=true;}
  });
  for(const item of [...shade.flatMap(sh=>[sh.above,sh.below]),point?.expression])if(item!==undefined&&curves[item].kind!=='function')throw new Error('Shading and movable points need an expression of the form y = f(x)');
  if(!visible)throw new Error('Graph expressions are undefined across the whole window');
  return spec;
}
