import test from 'node:test';
import assert from 'node:assert/strict';
import {retry} from '../lib/openai.ts';
import {POST} from '../app/api/tutor/route.ts';
const request=()=>new Request('http://localhost/api/tutor',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost'},body:JSON.stringify({problem:'2x+3=11',message:'Explain.',history:[]})});
const good={kind:'solution',title:'Solve',formatted_problem:[{type:'inline_math',value:'2x+3=11'}],intro:[],steps:[],answer:[{type:'display_math',value:'x=4'}],closing:[]};
const overloaded=()=>Response.json({error:{type:'service_unavailable_error',code:'server_is_overloaded'}},{status:503});
async function mocked(callback,run){const prior=globalThis.fetch,key=process.env.OPENAI_API_KEY,delay=retry.delayMs;process.env.OPENAI_API_KEY='test-placeholder';retry.delayMs=0;globalThis.fetch=callback;try{await run();}finally{globalThis.fetch=prior;retry.delayMs=delay;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}}
test('a transient overload is retried and then succeeds',async()=>{
 let calls=0;
 await mocked(async()=>{calls++;return calls<3?overloaded():Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(good)}]}]});},async()=>{assert.equal((await POST(request())).status,200);assert.equal(calls,3);});
});
test('persistent overload gives a clear message after bounded retries',async()=>{
 let calls=0;
 await mocked(async()=>{calls++;return overloaded();},async()=>{const res=await POST(request());assert.equal(res.status,503);assert.match((await res.json()).error,/overloaded right now/);assert.equal(calls,3);});
});
test('client errors and rate limits are not retried',async()=>{
 let calls=0;
 await mocked(async()=>{calls++;return Response.json({error:{code:'invalid_request'}},{status:400});},async()=>{const res=await POST(request());assert.equal(res.status,503);assert.match((await res.json()).error,/could not complete/);assert.equal(calls,1);});
 calls=0;
 await mocked(async()=>{calls++;return Response.json({error:{}},{status:429});},async()=>{assert.match((await (await POST(request())).json()).error,/rate limited/);assert.equal(calls,1);});
});
