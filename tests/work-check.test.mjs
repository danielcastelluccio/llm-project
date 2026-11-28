import test from 'node:test';
import assert from 'node:assert/strict';
import {POST as check} from '../app/api/work-check/route.ts';
import {validateInterpretation,validateInterpretedWork,validateReview,validateEvaluation,finalAnswerStatuses} from '../lib/work-check/contract.ts';
const t=value=>[{type:'text',value}];
const m=value=>[{type:'display_math',value}];
const raw={status:'ready',problem:m('2x+3=11'),steps:[{content:m('2x=8')},{content:m('x=6')}],submitted_answer:m('x=6'),clarification:[]};
const work=validateInterpretation(raw);
const explanation={kind:'solution',title:'Solution',formatted_problem:work.problem,intro:[],steps:[{content:m('2x=8')},{content:m('x=4')}],answer:m('x=4'),intuition:[],closing:[]};
const assessment={overall_status:'needs_correction',summary:t('The division in line 2 is incorrect.'),steps:[{id:'step_1',assessment:'correct',feedback:t('Subtracting 3 preserves equality.')},{id:'step_2',assessment:'incorrect',feedback:t('Divide 8 by 2 again.')}],final_answer_status:'incorrect',final_answer_feedback:t('The stated value does not satisfy the equation.'),next_hint:t('What is 8 divided by 2?')};
const req=(path,body)=>new Request('http://localhost/api/work-check/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost'},body:JSON.stringify(body)});
const output=value=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]});
async function mocked(callback,run){const prior=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-placeholder';globalThis.fetch=callback;try{await run();}finally{globalThis.fetch=prior;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}}
test('interpretation assigns stable IDs without altering student mistakes',()=>{assert.deepEqual(work.steps.map(s=>s.id),['step_1','step_2']);assert.deepEqual(work.steps[1].content,m('x=6'));assert.equal(work.status,'ready');});
test('unreadable or incomplete interpretation requests clarification rather than grading',()=>{assert.equal(validateInterpretation({...raw,problem:[]}).status,'needs_clarification');assert.equal(validateInterpretation({...raw,steps:[]}).status,'ready');assert.equal(validateInterpretation({...raw,status:'needs_clarification',clarification:t('Is that a 6 or 8?')}).status,'needs_clarification');});
test('interpreted work requires a problem, readable steps and unique stable IDs',()=>{assert.throws(()=>validateInterpretedWork({...work,problem:[]}));assert.throws(()=>validateInterpretedWork({...work,steps:[]}));assert.throws(()=>validateInterpretedWork({...work,steps:[work.steps[0],work.steps[0]]}));assert.throws(()=>validateInterpretedWork({...work,steps:[{id:'step_1',content:[]}]}));const edited={...work,steps:[work.steps[0],{id:'step_3',content:m('x=4')}]};assert.deepEqual(validateInterpretedWork(edited).steps.map(s=>s.id),['step_1','step_3']);});
test('every richer final-answer status is accepted with a distinct explanation',()=>{for(const status of finalAnswerStatuses)assert.equal(validateReview({...assessment,final_answer_status:status},work).final_answer_status,status);assert.throws(()=>validateReview({...assessment,final_answer_status:'maybe'},work));});
test('correct final answer can coexist with an incorrect derivation',()=>{assert.equal(validateReview({...assessment,overall_status:'needs_correction',final_answer_status:'correct',final_answer_feedback:t('The answer is right, but the derivation is invalid.')},work).final_answer_status,'correct');});
test('review must cover the exact submitted steps and has no first-error pointer',()=>{assert.throws(()=>validateReview({...assessment,steps:assessment.steps.slice(1)},work));assert.throws(()=>validateReview({...assessment,steps:[...assessment.steps].reverse()},work));assert.throws(()=>validateReview({...assessment,first_error_step_id:'step_2'},work));assert.equal('first_error_step_id' in validateReview(assessment,work),false);});

const combined={interpretation:raw,response:explanation,review:assessment};
test('a combined submission is interpreted, solved and assessed in exactly one model call',async()=>{
 let calls=0;
 await mocked(async(_url,options)=>{
  calls++;const body=JSON.parse(options.body);
  assert.equal(body.text.format.name,'math_evaluation');
  assert.match(body.input[0].content[0].text,/2x=8/);
  assert.match(body.instructions,/Follow the learner's method/);
  assert.match(body.instructions,/do not call the submitted final answer correct if it differs mathematically/);
  assert.match(body.instructions,/Never treat equations, givens/);
  return output(combined);
 },async()=>{
  const response=await check(req('',{problem:'Solve 2x+3=11. My work: 2x=8, x=6'}));
  assert.equal(response.status,200);assert.equal(calls,1);
  const data=await response.json();assert.deepEqual(data.interpretation,work);assert.deepEqual(data.response,explanation);assert.deepEqual(data.review,{...assessment,weak_spots:[]});
 });
});
test('problem-only submissions get a full solution with no work assessment in one call',async()=>{
 let calls=0;await mocked(async()=>{calls++;return output({...combined,interpretation:{...raw,steps:[],submitted_answer:[]},review:null});},async()=>{
  const response=await check(req('',{problem:'Solve 2x+3=11',mode:'solve'}));
  assert.equal(response.status,200);assert.equal(calls,1);const data=await response.json();assert.equal(data.review,null);assert.deepEqual(data.response,explanation);
 });
});
test('unclear input asks for clarification without a speculative assessment or solution',async()=>{
 const clarification={...raw,status:'needs_clarification',clarification:t('Is that a 6 or 8?')};
 let calls=0;await mocked(async()=>{calls++;return output({interpretation:clarification,response:{...explanation,kind:'clarification',intro:clarification.clarification,steps:[],answer:[]},review:null});},async()=>{
  const response=await check(req('',{problem:'Solve the equation',work:'x = ? / ?'}));assert.equal(response.status,200);assert.equal(calls,1);const data=await response.json();assert.equal(data.review,null);assert.equal(data.response.kind,'clarification');
 });
 assert.throws(()=>validateEvaluation({...combined,interpretation:clarification}));
});
test('both photos and accompanying text go into the same evaluation call',async()=>{
 let calls=0;await mocked(async(_url,options)=>{
  calls++;const content=JSON.parse(options.body).input[0].content;assert.equal(content.filter(item=>item.type==='input_image').length,2);assert.match(content[0].text,/question 3/);return output(combined);
 },async()=>{
  const form=new FormData();form.set('problem','question 3');form.set('work','');form.set('problem_image',new File(['problem'],'p.png',{type:'image/png'}));form.set('work_image',new File(['attempt'],'w.png',{type:'image/png'}));
  const response=await check(new Request('http://localhost/api/work-check',{method:'POST',body:form}));assert.equal(response.status,200);assert.equal(calls,1);assert.deepEqual((await response.json()).review,{...assessment,weak_spots:[]});
 });
});
test('misaligned feedback is rejected without another model call',async()=>{
 let calls=0;await mocked(async()=>{calls++;return output({...combined,review:{...assessment,steps:[...assessment.steps].reverse()}});},async()=>{
  const response=await check(req('',{problem:'Solve 2x+3=11. My work: 2x=8, x=6'}));assert.equal(response.status,503);assert.equal(calls,1);assert.equal((await response.json()).review,undefined);
 });
});
test('overall correctness cannot contradict step or final-answer assessments',()=>{
 assert.throws(()=>validateEvaluation({...combined,review:{...assessment,overall_status:'correct'}}));
 assert.throws(()=>validateEvaluation({...combined,review:{...assessment,overall_status:'correct',final_answer_status:'correct'}}));
 assert.throws(()=>validateEvaluation({...combined,review:{...assessment,overall_status:'correct',steps:assessment.steps.map(step=>({...step,assessment:'correct'}))}}));
 const valid={...combined,interpretation:{...raw,steps:[{content:m('2x=8')},{content:m('x=4')}],submitted_answer:m('x=4')},review:{...assessment,overall_status:'correct',final_answer_status:'correct',steps:assessment.steps.map(step=>({...step,assessment:'correct'}))}};
 assert.equal(validateEvaluation(valid).review.overall_status,'correct');
});
test('no-work, submitted-answer, and complete-solution contracts are enforced',()=>{
 assert.throws(()=>validateEvaluation({...combined,interpretation:{...raw,steps:[],submitted_answer:[]}}));
 assert.throws(()=>validateEvaluation({...combined,interpretation:{...raw,steps:[]},review:null}));
 assert.throws(()=>validateEvaluation({...combined,response:{...explanation,answer:[]}}));
 assert.throws(()=>validateEvaluation({...combined,review:null}));
});
test('invalid submissions, oversized photos and foreign origins never call the model',async()=>{
 await mocked(async()=>{throw Error('Must not call API');},async()=>{
  assert.equal((await check(req('',{problem:'',work:''}))).status,400);
  assert.equal((await check(new Request('http://localhost/api/work-check',{method:'POST',headers:{Origin:'https://elsewhere.example'},body:JSON.stringify({problem:'x=4',work:'x=4'})}))).status,403);
  const form=new FormData();form.set('work_image',new File([new Uint8Array(5*1024*1024+1)],'large.png',{type:'image/png'}));assert.equal((await check(new Request('http://localhost/api/work-check',{method:'POST',body:form}))).status,413);
 });
});

test('review weak spots are optional, default to empty, and are bounded',()=>{
 assert.deepEqual(validateReview(assessment,work).weak_spots,[]);
 assert.deepEqual(validateReview({...assessment,weak_spots:['sign errors']},work).weak_spots,['sign errors']);
 assert.throws(()=>validateReview({...assessment,weak_spots:[3]},work));
 assert.throws(()=>validateReview({...assessment,weak_spots:Array(6).fill('x')},work));
});

test('mode is explicit: solve rejects assessed work, evaluate rejects a missing attempt, and unknown modes are refused',async()=>{
 const noAttempt={...combined,interpretation:{...raw,steps:[],submitted_answer:[]},review:null};
 assert.throws(()=>validateEvaluation(combined,'solve'));
 assert.throws(()=>validateEvaluation(noAttempt,'evaluate'));
 assert.equal(validateEvaluation(noAttempt,'solve').review,null);
 assert.equal(validateEvaluation(combined,'evaluate').review.overall_status,assessment.overall_status);
 await mocked(async(_url,options)=>{assert.match(JSON.parse(options.body).instructions,/MODE: solve/);return output(noAttempt);},async()=>{
  assert.equal((await check(req('',{problem:'Solve 2x+3=11',mode:'solve'}))).status,200);
 });
 await mocked(async(_url,options)=>{assert.match(JSON.parse(options.body).instructions,/MODE: evaluate/);return output(combined);},async()=>{
  assert.equal((await check(req('',{problem:'Solve 2x+3=11',work:'2x=8, x=6',mode:'evaluate'}))).status,200);
 });
 assert.equal((await check(req('',{problem:'x',mode:'guess'}))).status,400);
});
