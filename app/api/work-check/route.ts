import {readInterpretationRequest,failure} from '../../../lib/work-check/http';
import {interpretWork,reviewWork} from '../../../lib/work-check/provider';
import {plainText} from '../../../lib/tutor/contract';
import {requestTutor} from '../../../lib/tutor/provider';
import {validateInterpretedWork} from '../../../lib/work-check/contract';
export async function POST(request:Request){
 try{
  const input=await readInterpretationRequest(request);
  const interpretation=await interpretWork(input.problem,input.work,input.problemImage,input.workImage);
  // Never turn unreadable/ambiguous input into a mathematical accusation.
  if(interpretation.status==='needs_clarification')return Response.json({interpretation,review:null,response:{kind:'clarification',title:'A little more information',formatted_problem:interpretation.problem.length?interpretation.problem:[{type:'text',value:'Your submitted problem'}],intro:interpretation.clarification.length?interpretation.clarification:[{type:'text',value:'Please provide the complete problem or a clearer photo, then submit again.'}],steps:[],answer:[],closing:[]}},{headers:{'Cache-Control':'no-store'}});
  const [response,review]=await Promise.all([
   requestTutor(plainText(interpretation.problem),'Explain this problem with a complete solution and the complete final answer. The original question is separate from the learner attempt. Do not treat incorrect attempted steps as givens.',[]),
   interpretation.steps.length?reviewWork(validateInterpretedWork(interpretation)):Promise.resolve(null)
  ]);
  return Response.json({interpretation,review,response},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return failure(error);}
}
