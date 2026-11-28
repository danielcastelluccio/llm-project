// Mastery is an ability estimate from 0 to 100 per skill, kept in browser memory only.
export const LEVELS=[
 {level:1,name:'Warm-up',guide:'much easier: a single step with small whole numbers, same core concept and method'},
 {level:2,name:'Easier',guide:'noticeably easier: fewer steps or simpler numbers, same core concept and method'},
 {level:3,name:'Similar',guide:'about the same difficulty as the original, with different numbers, coefficients or context'},
 {level:4,name:'Challenging',guide:'harder: an extra step, less convenient numbers (negatives, fractions) or a mild twist, still the same core concepts'},
 {level:5,name:'Stretch',guide:'much harder: several stages, awkward numbers or a non-obvious setup, still solvable with the same core concepts'}
] as const;
export type Mastery={score:number;attempts:number};
export const INITIAL_MASTERY:Mastery={score:40,attempts:0};
export const MAX_HINTS=5;
const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value));
export const skillKey=(skill:string)=>skill.trim().toLowerCase().replace(/\s+/g,' ');
export const levelForMastery=(score:number)=>clamp(1+Math.floor(score/20),1,5);
export const masteryLabel=(score:number)=>score<25?'Getting started':score<50?'Developing':score<75?'Proficient':'Mastered';
const difficulty=(level:number)=>level*20-10;
// Elo-style update: solving a problem above your estimate raises mastery more than solving one below it.
export function updateMastery(mastery:Mastery,level:number,score:number):Mastery{
 const expected=1/(1+Math.exp(-(mastery.score-difficulty(level))/15));
 return {score:clamp(mastery.score+25*(score-expected),0,100),attempts:mastery.attempts+1};
}
// A solved problem scores 1 if done unaided, less with hints or after a wrong check; revealing earns nothing.
export function problemScore({hints,wrong,revealed=false}:{hints:number;wrong:number;revealed?:boolean}){
 if(revealed)return 0;
 const hintScore=hints===0?1:Math.max(0.4,0.75-0.1*(hints-1));
 return Math.min(hintScore,wrong>0?0.5:1);
}
// Reaching the answer with the guide scores like a single hint, less 0.1 for each guide hint used.
export const guidedScore=(hints:number)=>Math.max(0.4,0.75-0.1*hints);
// Problems are generated one at a time so each can reflect the latest mastery and weak spots.
export const batchLevels=(target:number)=>[clamp(target,1,5)];
export function pickNext(pool:{level:number}[],target:number){
 let best=-1;
 pool.forEach((item,index)=>{
  if(best<0)best=index;
  else{const a=Math.abs(item.level-target),b=Math.abs(pool[best].level-target);if(a<b||(a===b&&item.level<pool[best].level))best=index;}
 });
 return best;
}
