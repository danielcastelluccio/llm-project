import {contentSchema,validateContent,hasContent,plainText,type Content,type Turn} from '../tutor/contract';
export const guideActions=['start','reply','hint'] as const;
export type GuideAction=typeof guideActions[number];
export const guideVerdicts=['none','correct','partly_correct','incorrect','question'] as const;
export type GuideVerdict=typeof guideVerdicts[number];
export const MAX_HINT_LEVEL=3;
// One guided turn. `feedback` reacts to the learner's last message, `prompt` asks for the next step, and `answer` stays
// empty until the learner has reached it.
export type GuideResponse={kind:'guide'|'clarification';formatted_problem:Content;feedback:Content;verdict:GuideVerdict;prompt:Content;steps_done:number;steps_total:number;finished:boolean;established:Content[];answer:Content;closing:Content};
export type GuideEntry={learner:string;action:GuideAction;response:GuideResponse};
const object=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const guideSchema=object({kind:{type:'string',enum:['guide','clarification']},formatted_problem:contentSchema,feedback:contentSchema,verdict:{type:'string',enum:guideVerdicts},prompt:contentSchema,steps_done:{type:'integer'},steps_total:{type:'integer'},finished:{type:'boolean'},established:{type:'array',items:contentSchema},answer:contentSchema,closing:contentSchema});
// The user turn the model sees; the client stores the same string in its history so earlier turns read identically.
export function guideMessage(action:GuideAction,message:string,hintLevel:number):string{
 if(action==='start')return 'ACTION start. The learner just submitted the problem and wants to be guided through it.';
 if(action==='hint')return `ACTION hint. The learner asked for a hint at hint level ${Math.min(Math.max(hintLevel,1),MAX_HINT_LEVEL)}.`;
 return `ACTION reply. Hints already given for the current step: ${hintLevel}. The learner says: ${message}`;
}
export function validateGuideResponse(value:unknown,action:GuideAction):GuideResponse{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid guide response.');
 const v=value as Record<string,unknown>;
 if(!['guide','clarification'].includes(String(v.kind))||!guideVerdicts.includes(v.verdict as GuideVerdict)||typeof v.finished!=='boolean')throw Error('Invalid guide response.');
 for(const field of ['formatted_problem','feedback','prompt','answer','closing'])validateContent(v[field]);
 if(!Array.isArray(v.established)||v.established.length>12)throw Error('Invalid list of completed steps.');
 for(const item of v.established)validateContent(item);
 v.established=(v.established as Content[]).filter(hasContent);
 const r=v as unknown as GuideResponse;
 if(!plainText(r.formatted_problem).trim())throw Error('Missing formatted problem.');
 if(!Number.isInteger(r.steps_total)||r.steps_total<1||r.steps_total>12||!Number.isInteger(r.steps_done)||r.steps_done<0||r.steps_done>r.steps_total)throw Error('Invalid guide progress.');
 if(r.kind==='clarification'){
  if(r.finished||hasContent(r.answer)||!hasContent(r.prompt))throw Error('A clarification must ask a question and nothing else.');
  return {...r,verdict:'none',steps_done:0,steps_total:1,established:[]};
 }
 if(r.finished){
  if(!hasContent(r.answer))throw Error('A finished guide must state the final answer.');
  return {...r,prompt:[],steps_done:r.steps_total};
 }
 if(hasContent(r.answer))throw Error('The guide revealed the answer before the learner reached it.');
 if(!hasContent(r.prompt))throw Error('The guide did not say what to try next.');
 return {...r,verdict:action==='reply'?r.verdict:'none',steps_done:action==='start'?0:r.steps_done,established:action==='start'?[]:r.established};
}
export function validateGuideRequest(body:unknown,hasImage=false):{problem:string;action:GuideAction;message:string;hintLevel:number;history:Turn[]}{
 if(!body||typeof body!=='object')throw Error('Invalid request');const b=body as Record<string,unknown>;
 if(typeof b.problem!=='string'||(!b.problem.trim()&&!hasImage)||b.problem.length>9000)throw Error('Enter a problem or attach a photo. Text must be at most 9,000 characters.');
 if(!guideActions.includes(b.action as GuideAction))throw Error('Invalid guide action.');
 const action=b.action as GuideAction;
 const message=typeof b.message==='string'?b.message.trim():'';
 if(message.length>3000||(action==='reply'&&!message))throw Error('Enter a message of up to 3,000 characters.');
 const hintLevel=b.hint_level===undefined?0:Number(b.hint_level);
 if(!Number.isInteger(hintLevel)||hintLevel<0||hintLevel>20)throw Error('Invalid hint level.');
 if(!Array.isArray(b.history)||b.history.length>60||(action==='start')!==(b.history.length===0))throw Error('Invalid guided conversation. Start a new problem.');
 let total=0;const history:Turn[]=b.history.map(t=>{if(!t||!['user','assistant'].includes(t.role)||typeof t.content!=='string'||t.content.length>12000)throw Error('Invalid conversation.');total+=t.content.length;return {role:t.role,content:t.content};});
 if(total>60000)throw Error('This guided session is too long. Use Finish it to see the full solution.');
 return {problem:b.problem.trim(),action,message,hintLevel,history};
}
