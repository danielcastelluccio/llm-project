import {parseGraphSpec,MAX_GRAPHS_PER_CONTENT} from '../graph/spec';
import {parseDiagramSpec,MAX_DIAGRAMS_PER_CONTENT} from '../diagram/spec';
import {parseTableSpec,tableText,MAX_TABLES_PER_CONTENT} from '../table/spec';
export class ResponseFormattingError extends Error {}

export type ContentPart = {type:'text'|'inline_math'|'display_math'|'line_break'|'paragraph_break'|'graph'|'diagram'|'table';value:string};
export type Content = ContentPart[];
export type TutorResponse = {kind:'solution'|'clarification'|'explanation';title:string;formatted_problem:Content;intro:Content;steps:{title?:string;content:Content}[];answer:Content;intuition:Content;closing:Content};
export type TutorImage={dataUrl:string};
export type Turn={role:'user'|'assistant';content:string};
export const contentSchema={type:'array',items:{type:'object',additionalProperties:false,required:['type','value'],properties:{type:{type:'string',enum:['text','inline_math','display_math','line_break','paragraph_break','graph','diagram','table']},value:{type:'string'}}}};
export const schema={type:'object',additionalProperties:false,required:['kind','title','formatted_problem','intro','steps','answer','intuition','closing'],properties:{kind:{type:'string',enum:['solution','clarification','explanation']},title:{type:'string'},formatted_problem:contentSchema,intro:contentSchema,steps:{type:'array',items:{type:'object',additionalProperties:false,required:['title','content'],properties:{title:{type:'string'},content:contentSchema}}},answer:contentSchema,intuition:contentSchema,closing:contentSchema}};
const joinParts=(content:Content)=>content.map(part=>part.type==='line_break'?'\n':part.type==='paragraph_break'?'\n\n':part.type==='graph'||part.type==='diagram'?'':part.type==='table'?`\n${tableText(part.value)}\n`:part.value).join('');
// The model sometimes omits the space around inline math ("Solvex = 7"); add one unless punctuation makes it wrong.
const NO_GAP_AFTER_TEXT=/[\s(\[{"'“‘\-\/]$/,NO_GAP_BEFORE_TEXT=/^[\s)\]}.,;:!?'"”’\-\/]/;
export function spaceInlineMath(content:Content):Content {
  return content.map((part,index)=>{
    if(part.type!=='text'||!part.value)return part;
    let value=part.value;
    if(content[index+1]?.type==='inline_math'&&!NO_GAP_AFTER_TEXT.test(value))value+=' ';
    if(content[index-1]?.type==='inline_math'&&!NO_GAP_BEFORE_TEXT.test(value))value=' '+value;
    return value===part.value?part:{type:'text',value};
  });
}
export function plainText(content:Content):string {return joinParts(spaceInlineMath(content));}
// Whether content says anything at all. A graph or diagram counts: a truth table or a figure can be the whole answer.
export const hasContent=(content:Content)=>content.some(part=>part.type==='graph'||part.type==='diagram'||part.type==='table'||(part.type!=='line_break'&&part.type!=='paragraph_break'&&part.value.trim().length>0));
// Graphs and diagrams are optional extras: one that fails validation or exceeds its per-field limit is removed in place
// so the rest of the explanation still displays.
function dropBadVisuals(content:Content) {
  const parsers={graph:parseGraphSpec,diagram:parseDiagramSpec,table:parseTableSpec},limits={graph:MAX_GRAPHS_PER_CONTENT,diagram:MAX_DIAGRAMS_PER_CONTENT,table:MAX_TABLES_PER_CONTENT},kept={graph:0,diagram:0,table:0};
  for(let i=0;i<content.length;i++){
    const type=content[i].type;
    if(type!=='graph'&&type!=='diagram'&&type!=='table')continue;
    try{parsers[type](content[i].value);}
    catch(error){
      if(typeof process!=='undefined'&&process.env?.LOG_DROPPED_VISUALS)console.warn(`Dropped ${type}: ${error instanceof Error?error.message:error}\n${content[i].value}`);
      content.splice(i--,1);continue;
    }
    if(++kept[type]>limits[type])content.splice(i--,1);
  }
}
export function validateContent(value:unknown):asserts value is Content {
    if(!Array.isArray(value)||value.length>100)throw Error('Invalid content segments');
    let length=0;
    for(const part of value){
      if(!part||!['text','inline_math','display_math','line_break','paragraph_break','graph','diagram','table'].includes(part.type)||typeof part.value!=='string'||Object.keys(part).some(key=>!['type','value'].includes(key)))throw Error('Invalid content segment');
      if(['line_break','paragraph_break'].includes(part.type)&&part.value!=='')throw Error('Break segments must have an empty value');
      if(part.type!=='graph'&&part.type!=='diagram'&&part.type!=='table')length+=part.value.length;
    }
    dropBadVisuals(value as Content);
    if(length>8000)throw Error('Content is too long');
    if(/}[A-Za-z]\{/.test(joinParts(value as Content)))throw new ResponseFormattingError('Invalid formatting: reversed braces around a symbol. Use a bare symbol in its own inline_math segment and plain prose in text segments.');
  }

export function validateResponse(value:unknown):TutorResponse {
  if(!value || typeof value!=='object')throw Error('Invalid tutor response');
  const v=value as Record<string,unknown>;
  if(!['solution','clarification','explanation'].includes(String(v.kind)))throw Error('Invalid response kind');
  if(typeof v.title!=='string'||v.title.length>500)throw Error('Invalid title');
  if(v.intuition===undefined)v.intuition=[];// responses from before the intuition section existed
  for(const field of ['formatted_problem','intro','answer','intuition','closing'])validateContent(v[field]);
  // The answer box is only for solving a problem. An explanation, hint or clarification that fills `answer` anyway keeps
  // that text, but as ordinary content at the end of the response.
  if(v.kind!=='solution'&&Array.isArray(v.answer)&&v.answer.length){
    const closing=Array.isArray(v.closing)?v.closing as Content:[];
    v.closing=[...(v.answer as Content),...(closing.length?[{type:'paragraph_break',value:''} as ContentPart,...closing]:[])];
    v.answer=[];
  }
  if(!(v.formatted_problem as Content).length||!plainText(v.formatted_problem as Content).trim())throw Error('Missing formatted problem');
  if(!Array.isArray(v.steps)||v.steps.length>20)throw Error('Invalid steps');
  for(const step of v.steps){if(!step||Object.keys(step).some(key=>!['title','content'].includes(key))||(step.title!==undefined&&(typeof step.title!=='string'||step.title.length>200)))throw Error('Invalid step');validateContent(step.content);}
  return v as unknown as TutorResponse;
}
export function validateRequest(body:unknown,hasImage=false):{problem:string;message:string;history:Turn[]} {
  if(!body||typeof body!=='object')throw Error('Invalid request');const b=body as Record<string,unknown>;
  if(typeof b.problem!=='string'||(!b.problem.trim()&&!hasImage)||b.problem.length>9000)throw Error('Enter a problem or attach a photo. Text must be at most 9,000 characters.');
  if(typeof b.message!=='string'||!b.message.trim()||b.message.length>3000)throw Error('Enter a message of up to 3,000 characters.');
  if(!Array.isArray(b.history)||b.history.length>20)throw Error('Conversation is too long. Start a new problem.');
  let total=0;const history:Turn[]=b.history.map(t=>{if(!t||!['user','assistant'].includes(t.role)||typeof t.content!=='string'||t.content.length>12000)throw Error('Invalid conversation.');total+=t.content.length;return {role:t.role,content:t.content};});
  if(total>24000)throw Error('Conversation is too long. Start a new problem.');
  return {problem:b.problem.trim(),message:b.message.trim(),history};
}
