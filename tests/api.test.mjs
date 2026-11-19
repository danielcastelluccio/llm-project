import test from 'node:test';
import assert from 'node:assert/strict';
import {plainText} from '../lib/tutor/contract.ts';
import {POST} from '../app/api/tutor/route.ts';
const request=body=>new Request('http://localhost/api/tutor',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost'},body:JSON.stringify(body)});
const body={problem:'2x+3=11',message:'Explain this problem.',history:[]};
const result={kind:'solution',title:'Solve',formatted_problem:[{type:'inline_math',value:'2x+3=11'}],intro:[],steps:[],answer:[{type:'display_math',value:'x = 4'}],closing:[]};
async function withProvider(callback,run){
 const old=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-placeholder';globalThis.fetch=callback;
 try{await run();}finally{globalThis.fetch=old;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}
}
test('tutor returns the structured live model response',async()=>{
 let calls=0;await withProvider(async()=>{calls++;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]});},async()=>{
 const res=await POST(request(body));assert.equal(res.status,200);const data=await res.json();assert.equal(plainText(data.response.answer),'x = 4');assert.deepEqual(Object.keys(data),['response']);assert.equal(calls,1);
 });
});
test('follow-up requests preserve the original problem and conversation',async()=>{
 const history=[{role:'user',content:'Explain this problem.'},{role:'assistant',content:JSON.stringify(result)}];
 await withProvider(async(_url,options)=>{const sent=JSON.parse(options.body);assert.match(sent.input[0].content,/2x\+3=11/);assert.deepEqual(sent.input.slice(1,3),history);assert.equal(sent.input.at(-1).content,'Why divide by 2?');return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({...result,kind:'explanation',answer:[]})}]}]});},async()=>{assert.equal((await POST(request({...body,message:'Why divide by 2?',history}))).status,200);});
});
test('invalid input and cross-origin requests are rejected',async()=>{
 assert.equal((await POST(request({...body,problem:''}))).status,400);
 assert.equal((await POST(new Request('http://localhost/api/tutor',{method:'POST',headers:{Origin:'https://other.example'},body:JSON.stringify(body)}))).status,403);
});
test('missing credentials return a setup error without any local fallback',async()=>{
 const key=process.env.OPENAI_API_KEY;delete process.env.OPENAI_API_KEY;
 try{const res=await POST(request(body));assert.equal(res.status,503);assert.match((await res.json()).error,/Configure OPENAI_API_KEY/);}finally{if(key!==undefined)process.env.OPENAI_API_KEY=key;}
});
test('malformed model output is rejected',async()=>{
 await withProvider(async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({...result,answer:'invalid string'})}]}]}),async()=>{const res=await POST(request(body));assert.equal(res.status,503);assert.equal((await res.json()).response,undefined);});
});

test('malformed symbol formatting is retried once and corrected',async()=>{
 let calls=0;await withProvider(async(_url,options)=>{
 calls++;if(calls===2)assert.match(JSON.parse(options.body).instructions,/Formatting correction:/);
 const response={...result,intro:calls===1?[{type:'text',value:'where }a{ is the height'}]:[{type:'text',value:'where '},{type:'inline_math',value:'a'},{type:'text',value:' is the height'}]};
 return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(response)}]}]});
 },async()=>{const res=await POST(request(body));assert.equal(res.status,200);assert.equal(calls,2);assert.equal(plainText((await res.json()).response.intro),'where a is the height');});
});
test('persistent malformed symbol formatting is withheld after one retry',async()=>{
 let calls=0;await withProvider(async()=>{calls++;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({...result,intro:[{type:'text',value:'where }a{ is the height'}]})}]}]});},async()=>{const res=await POST(request(body));assert.equal(res.status,503);assert.equal(calls,2);assert.match((await res.json()).error,/malformed formatting/);});
});

function photoRequest(problem='',history=[]){
 const form=new FormData();form.set('problem',problem);form.set('message','Explain this problem.');form.set('history',JSON.stringify(history));form.set('image',new File(['photo-bytes'],'question.png',{type:'image/png'}));
 return new Request('http://localhost/api/tutor',{method:'POST',body:form});
}
test('photo-only submission sends the original image directly to the tutor',async()=>{
 await withProvider(async(_url,options)=>{
  const sent=JSON.parse(options.body);assert.equal(sent.input[0].content[0].type,'input_text');assert.match(sent.input[0].content[0].text,/\(none\)/);
  assert.equal(sent.input[0].content[1].type,'input_image');assert.equal(sent.input[0].content[1].image_url,'data:image/png;base64,'+Buffer.from('photo-bytes').toString('base64'));
  assert.match(sent.instructions,/interpret the original photo and accompanying text TOGETHER/i);
  return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]});
 },async()=>{const res=await POST(photoRequest());assert.equal(res.status,200);assert.deepEqual((await res.json()).response.formatted_problem,result.formatted_problem);});
});
test('photo plus text selection and follow-up corrections retain both original inputs',async()=>{
 const history=[{role:'user',content:'Explain question 3.'},{role:'assistant',content:JSON.stringify(result)}];
 await withProvider(async(_url,options)=>{
  const sent=JSON.parse(options.body);assert.match(sent.input[0].content[0].text,/Explain question 3/);assert.equal(sent.input[0].content[1].type,'input_image');assert.deepEqual(sent.input.slice(1,3),history);
  return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({...result,kind:'clarification',steps:[],answer:[]})}]}]});
 },async()=>{const res=await POST(photoRequest('Explain question 3.',history));assert.equal(res.status,200);assert.equal((await res.json()).response.kind,'clarification');});
});
test('step titles are optional in validation but strict output requires them',async()=>{
 const {validateResponse,schema}=await import('../lib/tutor/contract.ts');
 assert.deepEqual(schema.properties.steps.items.required,['title','content']);
 assert.equal(validateResponse({...result,steps:[{title:'Overview',content:[{type:'text',value:'x'}]}]}).steps[0].title,'Overview');
 assert.equal(validateResponse({...result,steps:[{content:[{type:'text',value:'x'}]}]}).steps.length,1);
 assert.throws(()=>validateResponse({...result,steps:[{title:5,content:[]}]}));
 assert.throws(()=>validateResponse({...result,steps:[{title:'t',content:[],extra:1}]}));
});
