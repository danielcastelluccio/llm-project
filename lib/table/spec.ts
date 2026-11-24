import {compileExpression,CONSTANTS,ExpressionError,type Compiled} from '../graph/expression';
import {optionalText,record} from '../graph/spec';

// A table is ordinary content, not a picture: rows of cells, each plain text or inline math.
export type Cell={text:string}|{math:string};
// `rowHeader` styles the first column like the header row, for tables whose first column labels the rows.
export type TableSpec={caption?:string;header:Cell[];rows:Cell[][];align:('left'|'center'|'right')[];highlight:[number,number][];rowHeader:boolean};

export const MAX_TABLE_JSON=8000,MAX_TABLES_PER_CONTENT=3;
const LIMITS={columns:12,rows:40,highlight:60,text:80,math:100,axis:12};
const fail=(what:string):never=>{throw new Error(`Invalid table ${what}`);};

function cell(value:unknown):Cell {
  if(typeof value==='string'){
    if(value.length>LIMITS.text)fail('cell');
    return {text:value};
  }
  const v=record(value,['math'],'cell');
  if(typeof v.math!=='string'||!v.math.trim()||v.math.length>LIMITS.math)fail('math cell');
  return {math:v.math as string};
}

const formatCell=(v:number)=>!Number.isFinite(v)?'?':Number.isInteger(v)?String(v):String(+v.toFixed(4));

// A grid whose cells follow from a formula in R (the row value) and C (the column value), such as the sums of two dice.
// It is expanded here into the same rows, header and highlights as a hand-written table, so it renders identically.
function expandGrid(value:unknown):Pick<TableSpec,'header'|'rows'|'highlight'>&{count:number;total:number} {
  const g=record(value,['rows','cols','cell','highlight','corner'],'grid');
  const axis=(raw:unknown)=>{
    if(!Array.isArray(raw)||!raw.length||raw.length>LIMITS.axis||raw.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e6))fail('grid axis');
    return raw as number[];
  };
  const rows=axis(g.rows),cols=axis(g.cols);
  const compile=(source:unknown,what:string):Compiled=>{
    if(typeof source!=='string'||!source.trim()||source.length>80)return fail(what);
    let c:Compiled;
    try{c=compileExpression(source);}catch(error){throw error instanceof ExpressionError?error:new Error(`Invalid table ${what}`);}
    for(const name of c.vars)if(name!=='R'&&name!=='C'&&!(name in CONSTANTS))throw new Error(`A grid formula may only use R and C, not "${name}"`);
    return c;
  };
  const cell=compile(g.cell,'grid cell formula'),hit=g.highlight===undefined?null:compile(g.highlight,'grid highlight');
  const corner=optionalText(g.corner,24,'corner')??'';
  const body:Cell[][]=[],highlight:[number,number][]=[];
  rows.forEach((R,r)=>{
    body.push([{text:formatCell(R)},...cols.map((C,c)=>{
      if(hit){const h=hit.evaluate({...CONSTANTS,R,C});if(Number.isFinite(h)&&h!==0)highlight.push([r,c+1]);}
      return {text:formatCell(cell.evaluate({...CONSTANTS,R,C}))};
    })]);
  });
  return {header:[{text:corner},...cols.map(C=>({text:formatCell(C)}))],rows:body,highlight,count:highlight.length,total:rows.length*cols.length};
}

export function parseTableSpec(json:string):TableSpec {
  if(typeof json!=='string'||json.length>MAX_TABLE_JSON)throw new Error('Table specification is too long');
  let data:unknown;try{data=JSON.parse(json);}catch{throw new Error('Table specification is not valid JSON');}
  const v=record(data,['caption','header','rows','align','highlight','grid','rowHeader'],'specification');
  if(v.rowHeader!==undefined&&typeof v.rowHeader!=='boolean')fail('rowHeader');
  if(v.grid!==undefined){
    if(v.rows!==undefined||v.header!==undefined||v.highlight!==undefined)fail('grid: use either a grid or rows, not both');
    const g=expandGrid(v.grid),alignRaw=v.align===undefined?[]:v.align,columns=g.header.length;
    if(!Array.isArray(alignRaw)||alignRaw.length>columns||alignRaw.some(a=>!['left','center','right'].includes(a as string)))fail('alignment');
    const note=g.count?`${g.count} of ${g.total} highlighted`:'';
    const caption=optionalText(v.caption,120,'caption');
    return {caption:caption?(note?`${caption} (${note})`:caption):note||undefined,header:g.header,rows:g.rows,align:Array.from({length:columns},(_,i)=>((alignRaw as string[])[i]??'center') as 'left'|'center'|'right'),highlight:g.highlight,rowHeader:v.rowHeader===undefined?true:v.rowHeader as boolean};
  }
  const rawRows=v.rows;
  if(!Array.isArray(rawRows)||!rawRows.length||rawRows.length>LIMITS.rows)fail('rows');
  const rows=(rawRows as unknown[]).map(row=>{if(!Array.isArray(row))return fail('row');return row.map(cell);});
  const header=v.header===undefined?[]:(Array.isArray(v.header)?v.header.map(cell):fail('header'));
  const columns=header.length||rows[0].length;
  if(columns<1||columns>LIMITS.columns||rows.some(row=>row.length!==columns))fail('shape: every row needs the same number of cells');
  const alignRaw=v.align===undefined?[]:v.align;
  if(!Array.isArray(alignRaw)||alignRaw.length>columns||alignRaw.some(a=>!['left','center','right'].includes(a as string)))fail('alignment');
  const align=Array.from({length:columns},(_,i)=>((alignRaw as string[])[i]??'center') as 'left'|'center'|'right');
  const rawHit=v.highlight===undefined?[]:v.highlight;
  if(!Array.isArray(rawHit)||rawHit.length>LIMITS.highlight)fail('highlight');
  const highlight=(rawHit as unknown[]).map(pair=>{
    if(!Array.isArray(pair)||pair.length!==2||!Number.isInteger(pair[0])||!Number.isInteger(pair[1])||pair[0]<0||pair[0]>=rows.length||pair[1]<0||pair[1]>=columns)return fail('highlight cell');
    return [pair[0],pair[1]] as [number,number];
  });
  return {caption:optionalText(v.caption,120,'caption'),header,rows,align,highlight,rowHeader:v.rowHeader===true};
}

const cellText=(c:Cell)=>'text' in c?c.text:c.math;
// Plain-text form for places that flatten content (conversation history, practice prompts).
export function tableText(json:string):string {
  try{
    const spec=parseTableSpec(json);
    return [...(spec.caption?[spec.caption]:[]),...(spec.header.length?[spec.header.map(cellText).join(' | ')]:[]),...spec.rows.map(row=>row.map(cellText).join(' | '))].join('\n');
  }catch{return '';}
}
