import {contentSchema,validateContent,plainText,hasContent, schema as tutorSchema,validateResponse,type Content} from '../tutor/contract';
export const stepAssessments=['correct','incorrect','missing_justification','dependent_on_error','unable_to_assess'] as const;
export const finalAnswerStatuses=['correct','incorrect','incomplete','missing','equivalent_but_unfinished','conflicting_answers','unable_to_assess','not_applicable'] as const;
export const overallStatuses=['correct','needs_correction','incomplete','needs_clarification'] as const;
export type WorkStep={id:string;content:Content};
export type Interpretation={status:'ready'|'needs_clarification';problem:Content;steps:WorkStep[];submitted_answer:Content;clarification:Content};
export type InterpretedWork=Pick<Interpretation,'problem'|'steps'|'submitted_answer'>;
export type Review={overall_status:typeof overallStatuses[number];summary:Content;steps:{id:string;assessment:typeof stepAssessments[number];feedback:Content}[];final_answer_status:typeof finalAnswerStatuses[number];final_answer_feedback:Content;next_hint:Content;weak_spots?:string[]};
const object=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const enumeration=(values:readonly string[])=>({type:'string',enum:values});
export const interpretationSchema=object({status:enumeration(['ready','needs_clarification']),problem:contentSchema,steps:{type:'array',items:object({content:contentSchema})},submitted_answer:contentSchema,clarification:contentSchema});
export const reviewSchema=object({overall_status:enumeration(overallStatuses),summary:contentSchema,steps:{type:'array',items:object({id:{type:'string'},assessment:enumeration(stepAssessments),feedback:contentSchema})},final_answer_status:enumeration(finalAnswerStatuses),final_answer_feedback:contentSchema,next_hint:contentSchema,weak_spots:{type:'array',items:{type:'string'}}});
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid work data.');return value as Record<string,unknown>;}
function checkTotal(value:unknown){if(JSON.stringify(value).length>60000)throw Error('Work is too long. Please submit a shorter solution.');}
export function validateInterpretation(value:unknown):Interpretation{
 checkTotal(value);const v=record(value);
 if(!['ready','needs_clarification'].includes(String(v.status)))throw Error('Invalid interpretation status.');
 for(const field of ['problem','submitted_answer','clarification'])validateContent(v[field]);
 if(!Array.isArray(v.steps)||v.steps.length>40)throw Error('Submit at most 40 steps.');
 const steps=v.steps.map((step,index)=>{const item=record(step);validateContent(item.content);if(!plainText(item.content).trim())throw Error('The tutor returned an empty work step.');return {id:`step_${index+1}`,content:item.content};});
 const needsClarification=v.status==='needs_clarification'||!plainText(v.problem as Content).trim();
 return {status:needsClarification?'needs_clarification':'ready',problem:v.problem as Content,steps,submitted_answer:v.submitted_answer as Content,clarification:v.clarification as Content};
}
export function validateInterpretedWork(value:unknown):InterpretedWork{
 checkTotal(value);const v=record(value);validateContent(v.problem);validateContent(v.submitted_answer);
 if(!plainText(v.problem).trim())throw Error('The original problem could not be read. Please supply it and try again.');
 if(!Array.isArray(v.steps)||!v.steps.length||v.steps.length>40)throw Error('Add between 1 and 40 attempted steps.');
 const ids=new Set<string>();
 const steps=v.steps.map(step=>{const item=record(step);if(typeof item.id!=='string'||!/^step_[1-9]\d*$/.test(item.id)||ids.has(item.id))throw Error('Invalid or duplicate step ID.');ids.add(item.id);validateContent(item.content);if(!plainText(item.content).trim())throw Error('The submission contains an empty step. Please provide readable work.');return {id:item.id,content:item.content};});
 return {problem:v.problem,steps,submitted_answer:v.submitted_answer};
}
export function validateReview(value:unknown,work:InterpretedWork):Review{
 checkTotal(value);const v=record(value);
 if(!overallStatuses.includes(v.overall_status as Review['overall_status'])||!finalAnswerStatuses.includes(v.final_answer_status as Review['final_answer_status']))throw Error('Invalid review status.');
 for(const field of ['summary','final_answer_feedback','next_hint'])validateContent(v[field]);
 if(!Array.isArray(v.steps)||v.steps.length!==work.steps.length)throw Error('The review did not cover every submitted step.');
 v.steps.forEach((step,index)=>{const item=record(step);if(item.id!==work.steps[index].id||!stepAssessments.includes(item.assessment as typeof stepAssessments[number]))throw Error('The review did not match the submitted steps.');validateContent(item.feedback);});
 if('first_error_step_id' in v)throw Error('Unexpected first-error pointer.');
 if(v.weak_spots!==undefined&&(!Array.isArray(v.weak_spots)||v.weak_spots.length>5||v.weak_spots.some(item=>typeof item!=='string'||item.length>200)))throw Error('Invalid weak spots.');
 return {...v,weak_spots:(v.weak_spots as string[]|undefined)??[]} as unknown as Review;
}
export const statusLabels:Record<string,string>={correct:'Correct',incorrect:'Incorrect',needs_correction:'Needs correction',incomplete:'Incomplete',missing:'Not provided',equivalent_but_unfinished:'Equivalent, but unfinished',conflicting_answers:'Conflicting answers',unable_to_assess:'Unable to assess',not_applicable:'Not applicable',missing_justification:'Needs justification',dependent_on_error:'Depends on an earlier error',needs_clarification:'Needs clarification'};

export const submissionModes=['solve','evaluate'] as const;
export type SubmissionMode=typeof submissionModes[number];
export const evaluationSchema=object({interpretation:interpretationSchema,response:tutorSchema,review:{anyOf:[reviewSchema,{type:'null'}]}});
export function validateEvaluation(value:unknown,mode?:SubmissionMode){
 const v=record(value);
 const interpretation=validateInterpretation(v.interpretation);
 const response=validateResponse(v.response);
 if(interpretation.status==='needs_clarification'){
  if(v.review!==null||response.kind!=='clarification'||response.steps.length||response.answer.length)throw Error('Unclear submissions must request clarification without grading or solving.');
  return {interpretation,response,review:null};
 }
 if(response.kind!=='solution'||!hasContent(response.answer))throw Error('The evaluation must include a complete solution and final answer.');
 if(mode==='solve'&&(interpretation.steps.length||v.review!==null))throw Error('A solve request must not assess attempted work.');
 if(mode==='evaluate'&&!interpretation.steps.length)throw Error('No attempted work was found to evaluate. Add your attempt and try again.');
 if(!interpretation.steps.length){
  if(v.review!==null)throw Error('No attempted work was provided to review.');
  if(plainText(interpretation.submitted_answer).trim())throw Error('The submitted answer must also be preserved as an attempted step.');
  return {interpretation,response,review:null};
 }
 const review=validateReview(v.review,validateInterpretedWork(interpretation));
 if(review.overall_status==='correct'&&(review.steps.some(step=>step.assessment!=='correct')||!['correct','not_applicable'].includes(review.final_answer_status)))throw Error('The overall assessment conflicts with the step or final-answer assessments.');
 return {interpretation,response,review};
}

export const verdicts=['original_stands','revised'] as const;
export type Ruling={verdict:typeof verdicts[number];explanation:Content};
export const disputeSchema=object({interpretation:interpretationSchema,response:tutorSchema,review:{anyOf:[reviewSchema,{type:'null'}]},ruling:object({verdict:enumeration(verdicts),explanation:contentSchema})});
// The disputed assessment, flattened to plain text so the model can reconsider it.
export function assessmentText(review:Review):string{
 const lines=[`Overall: ${review.overall_status}. ${plainText(review.summary)}`];
 review.steps.forEach((step,index)=>lines.push(`Line ${index+1} (${step.assessment}): ${plainText(step.feedback)}`));
 lines.push(`Final answer (${review.final_answer_status}): ${plainText(review.final_answer_feedback)}`);
 return lines.join('\n');
}
export function validateDispute(value:unknown){
 const evaluation=validateEvaluation(value);
 const ruling=record(record(value).ruling);
 if(!verdicts.includes(ruling.verdict as typeof verdicts[number]))throw Error('Invalid ruling.');
 validateContent(ruling.explanation);
 if(!plainText(ruling.explanation as Content).trim())throw Error('The reassessment must explain its ruling.');
 if(!evaluation.review)throw Error('The reassessment could not review the work. Please try again.');
 // Only an assessment that was not correct can be disputed, so a correct review is necessarily a revision.
 if(evaluation.review.overall_status==='correct'&&ruling.verdict==='original_stands')throw Error('The ruling contradicts the reassessment. Please try again.');
 return {...evaluation,review:evaluation.review,ruling:{verdict:ruling.verdict as Ruling['verdict'],explanation:ruling.explanation as Content}};
}
