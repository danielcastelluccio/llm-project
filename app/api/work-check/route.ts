import {readInterpretationRequest,failure} from '../../../lib/work-check/http';
import {evaluateSubmission} from '../../../lib/work-check/provider';
export async function POST(request:Request){
 try{
  const input=await readInterpretationRequest(request);
  const result=await evaluateSubmission(input.problem,input.work,input.problemImage,input.workImage,input.mode);
  return Response.json(result,{headers:{'Cache-Control':'no-store'}});
 }catch(error){return failure(error);}
}
