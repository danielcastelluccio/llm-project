import {validateRequest} from '../../../lib/tutor/contract';
import {requestTutor} from '../../../lib/tutor/provider';
export async function POST(request:Request) {
  try {
    const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Invalid request origin.'},{status:403});
    if(Number(request.headers.get('content-length')||0)>40000)return Response.json({error:'Request too large.'},{status:413});
    const raw=await request.text();if(raw.length>40000)return Response.json({error:'Request too large.'},{status:413});
    let input;try{input=validateRequest(JSON.parse(raw));}catch(e){return Response.json({error:e instanceof Error?e.message:'Invalid input.'},{status:400});}
    const response=await requestTutor(input.problem,input.message,input.history);
    return Response.json({response},{headers:{'Cache-Control':'no-store'}});
  }catch(e){return Response.json({error:e instanceof Error&&e.name==='TimeoutError'?'The tutor took too long. Please try again.':e instanceof Error?e.message:'Something went wrong.'},{status:503});}
}
