import test from 'node:test';
import assert from 'node:assert/strict';
import {POST as guide} from '../app/api/guide/route.ts';
import {validateGuideResponse,validateGuideRequest,guideMessage} from '../lib/guide/contract.ts';
const t=value=>[{type:'text',value}];
const m=value=>[{type:'inline_math',value}];
const turn={kind:'guide',formatted_problem:[...t('Solve '),...m('2x+3=11')],feedback:[],verdict:'none',prompt:t('What would you do first?'),steps_done:0,steps_total:3,finished:false,established:[],answer:[],closing:[]};
const req=body=>new Request('http://localhost/api/guide',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost'},body:JSON.stringify(body)});
const output=value=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]});
async function mocked(callback,run){const prior=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-placeholder';globalThis.fetch=callback;try{await run();}finally{globalThis.fetch=prior;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}}
test('an unfinished guided turn may not reveal the answer and must say what to try next',()=>{
 assert.equal(validateGuideResponse(turn,'start').prompt.length,1);
 assert.throws(()=>validateGuideResponse({...turn,answer:m('x=4')},'reply'),/revealed the answer/);
 assert.throws(()=>validateGuideResponse({...turn,prompt:[]},'reply'));
 assert.throws(()=>validateGuideResponse({...turn,steps_done:4},'reply'));
});
test('a finished turn states the answer, drops the prompt and completes the progress',()=>{
 const done=validateGuideResponse({...turn,verdict:'correct',finished:true,answer:m('x=4'),closing:t('Nice work.'),steps_done:2},'reply');
 assert.equal(done.steps_done,3);assert.deepEqual(done.prompt,[]);
 assert.throws(()=>validateGuideResponse({...turn,finished:true},'reply'));
});
test('start and hint turns never carry a grading verdict or progress jump',()=>{
 assert.equal(validateGuideResponse({...turn,verdict:'correct',steps_done:2},'start').steps_done,0);
 assert.equal(validateGuideResponse({...turn,verdict:'correct'},'start').verdict,'none');
 assert.equal(validateGuideResponse({...turn,verdict:'incorrect',feedback:t('Try the idea of inverse operations.')},'hint').verdict,'none');
});
test('a clarification asks a question without progress or an answer',()=>{
 const c=validateGuideResponse({...turn,kind:'clarification',steps_done:0,steps_total:5},'start');assert.equal(c.steps_total,1);
 assert.throws(()=>validateGuideResponse({...turn,kind:'clarification',answer:m('x=4')},'start'));
});
test('requests need a start with empty history, a reply with a message and a bounded hint level',()=>{
 assert.equal(validateGuideRequest({problem:'2x+3=11',action:'start',history:[]}).action,'start');
 assert.throws(()=>validateGuideRequest({problem:'2x+3=11',action:'start',history:[{role:'user',content:'x'}]}));
 assert.throws(()=>validateGuideRequest({problem:'2x+3=11',action:'reply',message:' ',history:[{role:'user',content:'x'}]}));
 assert.throws(()=>validateGuideRequest({problem:'2x+3=11',action:'reply',message:'x',history:[]}));
 assert.throws(()=>validateGuideRequest({problem:'2x+3=11',action:'dance',history:[]}));
 assert.throws(()=>validateGuideRequest({problem:'2x+3=11',action:'hint',hint_level:-1,history:[{role:'user',content:'x'}]}));
 assert.match(guideMessage('hint','',9),/level 3/);
});
test('the route sends the problem, history and action to the model and returns one validated turn',async()=>{
 const history=[{role:'user',content:guideMessage('start','',0)},{role:'assistant',content:JSON.stringify(turn)}];
 let calls=0;
 await mocked(async(_url,options)=>{
  calls++;const sent=JSON.parse(options.body);
  assert.equal(sent.text.format.name,'math_guide');assert.match(sent.instructions,/never reveal the final answer/);
  assert.match(sent.input[0].content,/2x\+3=11/);assert.deepEqual(sent.input.slice(1,3),history);assert.match(sent.input.at(-1).content,/ACTION reply.*2x=8/);
  return output({...turn,verdict:'correct',feedback:t('Right.'),steps_done:1});
 },async()=>{
  const res=await guide(req({problem:'2x+3=11',action:'reply',message:'2x=8',hint_level:0,history}));
  assert.equal(res.status,200);const data=await res.json();assert.equal(data.response.verdict,'correct');assert.equal(data.response.steps_done,1);assert.equal(calls,1);
 });
});
test('a model reply that leaks the answer mid-guide is rejected',async()=>{
 await mocked(async()=>output({...turn,answer:m('x=4')}),async()=>{
  const res=await guide(req({problem:'2x+3=11',action:'start',history:[]}));assert.equal(res.status,503);assert.match((await res.json()).error,/revealed the answer/);
 });
});
test('cross-origin and invalid guide requests are refused',async()=>{
 assert.equal((await guide(new Request('http://localhost/api/guide',{method:'POST',headers:{Origin:'https://elsewhere.example'},body:'{}'}))).status,403);
 assert.equal((await guide(req({problem:'',action:'start',history:[]}))).status,400);
});

test('the running record of completed steps is cumulative, cleared on start and must be well-formed',()=>{
 const sofar=[m('x(x-2)=8'),m('x^2-2x-8=0')];
 const r=validateGuideResponse({...turn,verdict:'correct',established:[...sofar,[]],steps_done:2},'reply');
 assert.deepEqual(r.established,sofar);
 assert.deepEqual(validateGuideResponse({...turn,established:sofar},'start').established,[]);
 assert.throws(()=>validateGuideResponse({...turn,established:'x=4'},'reply'));
 assert.throws(()=>validateGuideResponse({...turn,established:Array(13).fill(m('x'))},'reply'));
 const old={...turn};delete old.established;assert.throws(()=>validateGuideResponse(old,'reply'));
});
