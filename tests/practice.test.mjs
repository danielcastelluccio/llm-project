import test from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../app/api/practice/route.ts';
import {validatePracticeBatch,validatePracticeRequest} from '../lib/practice/contract.ts';
import {recordWeak,resolveWeak,topWeak} from '../lib/practice/weak.ts';
import {INITIAL_MASTERY,batchLevels,levelForMastery,guidedScore,masteryLabel,pickNext,problemScore,updateMastery} from '../lib/practice/mastery.ts';
const q=value=>[{type:'text',value:'Solve '},{type:'inline_math',value}];
const batch=(...values)=>({skill:'Two-step equations',problems:values.map((v,i)=>({variation:'structure '+i,question:q(v)}))});
const req=body=>new Request('http://localhost/api/practice',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost'},body:JSON.stringify(body)});
const body={problem:'Solve 2x + 3 = 11',levels:[2,3,4]};
async function mocked(callback,run){const prior=globalThis.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='test-placeholder';globalThis.fetch=callback;try{await run();}finally{globalThis.fetch=prior;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key;}}
const output=value=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]});

test('practice requests need one to eight levels between 1 and 5',()=>{
 assert.deepEqual(validatePracticeRequest(body).levels,[2,3,4]);
 for(const levels of [[],[0],[6],[1.5],['3'],[1,1,1,1,1,1,1,1,1],'3'])assert.throws(()=>validatePracticeRequest({...body,levels}));
 assert.throws(()=>validatePracticeRequest({...body,problem:' '}));
 assert.throws(()=>validatePracticeRequest({...body,avoid:Array(21).fill('x')}));
 assert.deepEqual(validatePracticeRequest({...body,weakSpots:['sign errors'],avoidVariations:['a']}).weakSpots,['sign errors']);
 assert.deepEqual(validatePracticeRequest(body).weakSpots,[]);
 assert.throws(()=>validatePracticeRequest({...body,weakSpots:Array(6).fill('x')}));
 assert.throws(()=>validatePracticeRequest({...body,avoidVariations:[3]}));
});
test('a batch needs one distinct, nonempty problem per requested level and tags levels itself',()=>{
 const ok=validatePracticeBatch(batch('3x+5=20','5x-1=9','x/2+1=4'),[2,3,4],'Solve 2x + 3 = 11');
 assert.deepEqual(ok.problems.map(p=>p.level),[2,3,4]);
 assert.throws(()=>validatePracticeBatch(batch('3x+5=20'),[2,3],'x'));
 assert.throws(()=>validatePracticeBatch(batch('3x+5=20','3x + 5 = 20'),[2,3],'x'));
 assert.throws(()=>validatePracticeBatch(batch('2x+3=11'),[2],'Solve 2x + 3 = 11'),/repeated/);
 assert.throws(()=>validatePracticeBatch(batch('3x+5=20'),[2],'x',['Solve 3x+5=20']),/repeated/);
 assert.throws(()=>validatePracticeBatch(batch('3x+5=20'),[2],'x',[],['Structure 0']),/same structure/);
 assert.equal(validatePracticeBatch(batch('3x+5=20'),[2],'x').problems[0].variation,'structure 0');
 assert.throws(()=>validatePracticeBatch({skill:'s',problems:[{variation:'a',question:[]}]},[1],'x'),/empty/);
 assert.throws(()=>validatePracticeBatch({skill:'s',problems:[{variation:'a',question:q('x'),answer:'4'}]},[1],'y'));
 assert.throws(()=>validatePracticeBatch({...batch('3x'),skill:''},[1],'y'));
 assert.throws(()=>validatePracticeBatch({skill:'s',problems:[{question:q('x')}]},[1],'y'));
 assert.throws(()=>validatePracticeBatch({skill:'s',problems:[{variation:'Same',question:q('x')},{variation:' same ',question:q('y')}]},[1,2],'z'),/same structure/);
});
test('batch generation is one model call that sends each level, the skill and earlier problems, and returns no answers',async()=>{
 let calls=0;
 await mocked(async(_url,options)=>{
  calls++;const sent=JSON.parse(options.body),prompt=sent.input[0].content;
  assert.equal(sent.text.format.name,'practice_set');
  assert.match(prompt,/Problem 1: level 2/);assert.match(prompt,/Problem 3: level 4/);assert.match(prompt,/Skill name: Linear/);assert.match(prompt,/- Solve 9x=18/);assert.match(prompt,/Structures already used[^]*- saddle with exponentials/);assert.match(prompt,/weak spots[^]*- sign errors when distributing/);
  return output(batch('3x+5=20','5x-1=9','x/2+1=4'));
 },async()=>{const res=await POST(req({...body,skill:'Linear',avoid:['Solve 9x=18'],avoidVariations:['saddle with exponentials'],weakSpots:['sign errors when distributing']}));assert.equal(res.status,200);const data=await res.json();assert.equal(data.problems.length,3);assert.equal(JSON.stringify(data).includes('answer'),false);assert.equal(calls,1);});
});
test('invalid, cross-origin, and malformed practice responses are rejected',async()=>{
 assert.equal((await POST(req({...body,levels:[9]}))).status,400);
 assert.equal((await POST(new Request('http://localhost/api/practice',{method:'POST',headers:{Origin:'https://other.example'},body:JSON.stringify(body)}))).status,403);
 await mocked(async()=>output(batch('3x+5=20')),async()=>{const res=await POST(req(body));assert.equal(res.status,503);assert.match((await res.json()).error,/wrong number/);});
});

test('problem scores reward unaided solves and give nothing for reveals',()=>{
 assert.equal(problemScore({hints:0,wrong:0}),1);
 assert.equal(problemScore({hints:1,wrong:0}),0.75);
 assert.ok(Math.abs(problemScore({hints:3,wrong:0})-0.55)<1e-9);
 assert.equal(problemScore({hints:5,wrong:0}),0.4);
 assert.equal(problemScore({hints:0,wrong:2}),0.5);
 assert.equal(problemScore({hints:3,wrong:1}),0.5);
 assert.equal(problemScore({hints:0,wrong:0,revealed:true}),0);
});
test('mastery rises more for harder problems and falls more for failing easy ones',()=>{
 const gain=level=>updateMastery(INITIAL_MASTERY,level,1).score-INITIAL_MASTERY.score;
 assert.ok(gain(5)>gain(3)&&gain(3)>gain(1)&&gain(1)>0);
 const loss=level=>INITIAL_MASTERY.score-updateMastery(INITIAL_MASTERY,level,0).score;
 assert.ok(loss(1)>loss(3)&&loss(3)>loss(5)&&loss(5)>0);
 assert.equal(updateMastery(INITIAL_MASTERY,3,1).attempts,1);
 assert.equal(updateMastery({score:99,attempts:0},5,1).score<=100,true);
 assert.equal(updateMastery({score:1,attempts:0},1,0).score>=0,true);
});
test('better mastery selects harder levels, and batches are a single problem at the target level',()=>{
 assert.deepEqual([0,19,20,59,60,100].map(levelForMastery),[1,1,2,3,4,5]);
 assert.deepEqual(batchLevels(3),[3]);assert.deepEqual(batchLevels(0),[1]);assert.deepEqual(batchLevels(9),[5]);
 assert.equal(masteryLabel(10),'Getting started');assert.equal(masteryLabel(80),'Mastered');
});
test('the next problem is the pooled one closest to the target level, preferring easier on a tie',()=>{
 assert.equal(pickNext([],3),-1);
 assert.equal(pickNext([{level:2},{level:4},{level:3}],3),2);
 assert.equal(pickNext([{level:4},{level:2}],3),1);
 assert.equal(pickNext([{level:1},{level:5}],4),1);
});

test('weak spots accumulate by recurrence, rank by frequency, and are resolved by clean targeted solves',()=>{
 let weak=recordWeak([],['Sign errors','  forgetting the second derivative ']);
 weak=recordWeak(weak,['sign  ERRORS','Dropping a factor']);
 assert.deepEqual(weak.map(w=>[w.label,w.count]),[['Dropping a factor',1],['Sign errors',2],['forgetting the second derivative',1]]);
 assert.deepEqual(topWeak(weak,2),['Sign errors','Dropping a factor']);
 weak=resolveWeak(weak,['sign errors']);assert.equal(weak.find(w=>w.label==='Sign errors').count,1);
 weak=resolveWeak(weak,['SIGN ERRORS','Dropping a factor']);assert.deepEqual(weak.map(w=>w.label),['forgetting the second derivative']);
 assert.deepEqual(recordWeak([],['','   ']),[]);
 assert.equal(recordWeak([],Array.from({length:12},(_,i)=>'w'+i)).length,8);
});

test('a guided solve scores below an unaided one, drops with each guide hint and never below the floor',()=>{
 assert.equal(guidedScore(0),0.75);assert.ok(guidedScore(0)<problemScore({hints:0,wrong:0}));
 assert.ok(guidedScore(2)<guidedScore(1));assert.equal(guidedScore(10),0.4);
});
