import {assertOrigin,readLimited,failure,WorkRequestError} from '../../../lib/work-check/http';
import {validatePracticeRequest} from '../../../lib/practice/contract';
import {generatePractice} from '../../../lib/practice/provider';
export async function POST(request:Request){
 try{
  assertOrigin(request);
  let input;try{input=validatePracticeRequest(JSON.parse(new TextDecoder().decode(await readLimited(request,20000))));}
  catch(error){throw error instanceof WorkRequestError?error:new WorkRequestError(error instanceof SyntaxError?'Invalid request data.':error instanceof Error?error.message:'Invalid request.');}
  return Response.json(await generatePractice(input),{headers:{'Cache-Control':'no-store'}});
 }catch(error){return failure(error);}
}
