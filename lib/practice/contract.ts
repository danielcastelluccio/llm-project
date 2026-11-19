import {contentSchema,validateContent,plainText,type Content} from '../tutor/contract';
export type PracticeProblem={level:number;variation:string;question:Content};
export type PracticeBatch={skill:string;problems:PracticeProblem[]};
export type PracticeRequest={problem:string;levels:number[];skill:string;avoid:string[];avoidVariations:string[];weakSpots:string[]};
export const practiceSchema={type:'object',additionalProperties:false,required:['skill','problems'],properties:{skill:{type:'string'},problems:{type:'array',items:{type:'object',additionalProperties:false,required:['variation','question'],properties:{variation:{type:'string'},question:contentSchema}}}}};
export function validatePracticeRequest(body:unknown):PracticeRequest{
 if(!body||typeof body!=='object')throw Error('Invalid request');const b=body as Record<string,unknown>;
 if(typeof b.problem!=='string'||!b.problem.trim()||b.problem.length>9000)throw Error('Practice needs an original problem of at most 9,000 characters.');
 if(!Array.isArray(b.levels)||b.levels.length<1||b.levels.length>8||b.levels.some(level=>!Number.isInteger(level)||level<1||level>5))throw Error('Request one to eight problems at levels 1 to 5.');
 const skill=b.skill??'';if(typeof skill!=='string'||skill.length>200)throw Error('Invalid skill name.');
 const avoid=b.avoid??[];if(!Array.isArray(avoid)||avoid.length>20||avoid.some(item=>typeof item!=='string'||item.length>600))throw Error('Invalid list of earlier problems.');
 const list=(name:string,limit:number,max:number)=>{const value=b[name]??[];if(!Array.isArray(value)||value.length>limit||value.some(item=>typeof item!=='string'||item.length>max))throw Error('Invalid '+name+'.');return value as string[];};
 return {problem:b.problem.trim(),levels:b.levels as number[],skill:skill.trim(),avoid:avoid as string[],avoidVariations:list('avoidVariations',20,300),weakSpots:list('weakSpots',5,200)};
}
const normalize=(text:string)=>text.replace(/\s+/g,'').toLowerCase();
export function validatePracticeBatch(value:unknown,levels:number[],original:string,avoid:string[]=[],avoidVariations:string[]=[]):PracticeBatch{
 if(!value||typeof value!=='object')throw Error('Invalid practice set.');
 const v=value as {skill?:unknown;problems?:unknown};
 if(typeof v.skill!=='string'||!v.skill.trim()||v.skill.length>200||!Array.isArray(v.problems))throw Error('Invalid practice set.');
 if(v.problems.length!==levels.length)throw Error('The tutor returned the wrong number of practice problems. Please try again.');
 const seen=new Set([original,...avoid].map(normalize)),variations=new Set<string>(avoidVariations.map(normalize));
 return {skill:v.skill.trim(),problems:v.problems.map((item,index)=>{
  if(!item||typeof item!=='object'||Object.keys(item).some(key=>!['variation','question'].includes(key)))throw Error('Invalid practice problem.');
  const {question,variation}=item as {question:unknown;variation:unknown};
  if(typeof variation!=='string'||!variation.trim()||variation.length>300)throw Error('Invalid practice problem.');validateContent(question);const text=plainText(question).trim();
  if(!text)throw Error('The tutor returned an empty practice problem. Please try again.');
  if(seen.has(normalize(text)))throw Error('The tutor repeated a problem. Please try again.');
  if(variations.has(normalize(variation)))throw Error('The tutor returned problems with the same structure. Please try again.');
  variations.add(normalize(variation));seen.add(normalize(text));return {level:levels[index],variation:variation.trim(),question};
 })};
}
