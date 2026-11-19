import {readDisputeRequest,failure} from '../../../../lib/work-check/http';
import {evaluateDispute} from '../../../../lib/work-check/provider';
export async function POST(request:Request){
 try{
  const input=await readDisputeRequest(request);
  return Response.json(await evaluateDispute(input.problem,input.work,input.previous,input.reason,input.workImage),{headers:{'Cache-Control':'no-store'}});
 }catch(error){return failure(error);}
}
