import test from 'node:test';
import assert from 'node:assert/strict';
import {POST as dispute} from '../app/api/work-check/dispute/route.ts';
import {validateDispute,assessmentText} from '../lib/work-check/contract.ts';
const t=value=>[{type:'text',value}];
const m=value=>[{type:'display_math',value}];
const interpretation={status:'ready',problem:m('2x+3=11'),steps:[{content:m('2x=8')},{content:m('x=4.0')}],submitted_answer:m('x=4.0'),clarification:[]};
const response={kind:'solution',title:'Solution',formatted_problem:m('2x+3=11'),intro:[],steps:[{title:'Isolate x',content:m('x=4')}],answer:m('x=4'),closing:[]};
const review=(overall,assessment,final)=>({overall_status:overall,summary:t('Reassessed.'),steps:[{id:'step_1',assessment:'correct',feedback:t('Fine.')},{id:'step_2',assessment,feedback:t('Checked.')}],final_answer_status:final,final_answer_feedback:t('Checked.'),next_hint:[],weak_spots:[]});
const overturned={interpretation,response,review:review('correct','correct','correct'),ruling:{verdict:'revised',explanation:t('4.0 equals 4, so the answer is correct.')}};
const upheld={interpretation,response,review:review('needs_correction','incorrect','incorrect'),ruling:{verdict:'original_stands',explanation:t('The error in line 2 still stands.')}};
const body={problem:'Solve 2x+3=11',work:'2x=8\nx=4.0',previous:'Overall: needs_correction. x=4.0 is not an integer.',reason:'4.0 is the same as 4'};
const req=(payload,origin='http://localhost')=>new Request('http://localhost/api/work-check/dispute',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(payload)});
const output=value=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]});
async function mocked(callback,run){const prior=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-placeholder';globalThis.fetch=callback;try{await run();}finally{globalThis.fetch=prior;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}}

test('a dispute is one model call carrying the work, the earlier assessment and the objection',async()=>{
 let calls=0;
 await mocked(async(_url,options)=>{
  calls++;const sent=JSON.parse(options.body),text=sent.input[0].content[0].text;
  assert.equal(sent.text.format.name,'math_dispute');
  assert.match(sent.instructions,/DISPUTE:/);assert.match(sent.instructions,/Do not defer to the earlier assessment or to the learner/);
  assert.match(text,/x=4\.0/);assert.match(text,/not an integer/);assert.match(text,/4\.0 is the same as 4/);
  return output(overturned);
 },async()=>{const res=await dispute(req(body));assert.equal(res.status,200);const data=await res.json();assert.equal(data.review.overall_status,'correct');assert.equal(data.ruling.verdict,'revised');assert.equal(calls,1);});
});
test('an upheld dispute returns the explanation and the standing review',async()=>{
 await mocked(async()=>output(upheld),async()=>{const data=await (await dispute(req(body))).json();assert.equal(data.ruling.verdict,'original_stands');assert.equal(data.review.overall_status,'needs_correction');});
});
test('dispute rulings must be consistent and reviewable',()=>{
 assert.equal(validateDispute(overturned).ruling.verdict,'revised');
 assert.throws(()=>validateDispute({...overturned,ruling:{...overturned.ruling,verdict:'original_stands'}}),/contradicts/);
 assert.throws(()=>validateDispute({...upheld,ruling:{verdict:'maybe',explanation:t('x')}}),/Invalid ruling/);
 assert.throws(()=>validateDispute({...upheld,ruling:{verdict:'revised',explanation:[]}}),/explain/);
 assert.throws(()=>validateDispute({...upheld,ruling:undefined}));
 assert.throws(()=>validateDispute({interpretation:{...interpretation,steps:[],submitted_answer:[]},response,review:null,ruling:upheld.ruling}),/could not review/);
});
test('invalid or foreign dispute requests never reach the model',async()=>{
 let calls=0;
 await mocked(async()=>{calls++;return output(overturned);},async()=>{
  for(const bad of [{...body,reason:' '},{...body,work:''},{...body,previous:''},{...body,problem:'x'.repeat(9001)},{...body,reason:'x'.repeat(2001)},{...body,reason:5}])assert.equal((await dispute(req(bad))).status,400);
  assert.equal((await dispute(req(body,'https://other.example'))).status,403);
  assert.equal(calls,0);
 });
});
test('the earlier assessment is flattened to text for reconsideration',()=>{
 const text=assessmentText(upheld.review);
 assert.match(text,/Overall: needs_correction/);assert.match(text,/Line 2 \(incorrect\)/);assert.match(text,/Final answer \(incorrect\)/);
});
test('a disputed photo attempt is sent to the model and may omit the work text',async()=>{
 let images=0;
 await mocked(async(_url,options)=>{const content=JSON.parse(options.body).input[0].content;images=content.filter(item=>item.type==='input_image').length;assert.match(content[0].text,/Learner work text: \(none\)/);return output(overturned);},async()=>{
  const form=new FormData();for(const [k,v] of Object.entries({...body,work:''}))form.set(k,v);form.set('work_image',new File(['attempt'],'w.png',{type:'image/png'}));
  const res=await dispute(new Request('http://localhost/api/work-check/dispute',{method:'POST',body:form}));assert.equal(res.status,200);assert.equal(images,1);
  const noWork=new FormData();for(const [k,v] of Object.entries({...body,work:''}))noWork.set(k,v);
  assert.equal((await dispute(new Request('http://localhost/api/work-check/dispute',{method:'POST',body:noWork}))).status,400);
  const bad=new FormData();for(const [k,v] of Object.entries(body))bad.set(k,v);bad.set('work_image',new File(['x'],'w.gif',{type:'image/gif'}));
  assert.equal((await dispute(new Request('http://localhost/api/work-check/dispute',{method:'POST',body:bad}))).status,400);
 });
});
