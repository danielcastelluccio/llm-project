const RETRYABLE=[500,502,503,504];
export const retry={attempts:2,delayMs:1000};
// OpenAI occasionally returns a transient 5xx ("servers are currently overloaded"); retry those a couple of times.
export async function fetchOpenAI(body:string,key:string,timeoutMs:number):Promise<Response>{
 for(let attempt=0;;attempt++){
  const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},signal:AbortSignal.timeout(timeoutMs),body});
  if(response.ok||!RETRYABLE.includes(response.status)||attempt>=retry.attempts)return response;
  await new Promise(resolve=>setTimeout(resolve,retry.delayMs*(attempt+1)));
 }
}
export async function openAIFailure(response:Response,label='AI service'):Promise<Error>{
 const error=await response.json().catch(()=>({})) as {error?:{code?:string;type?:string}};
 if(error.error?.type==='insufficient_quota'||['insufficient_quota','credit_balance_exhausted'].includes(error.error?.code??''))return Error('The OpenAI account has no available API credits. Add credits in API billing, then try again.');
 if(response.status===429)return Error('The AI service is temporarily rate limited. Please try again later.');
 if(RETRYABLE.includes(response.status))return Error('The AI service is overloaded right now. Please try again in a moment.');
 return Error(`The ${label} could not complete this request. Please try again.`);
}
