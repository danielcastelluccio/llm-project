// Weak spots are short labels of mistakes or struggles, ranked by how often they recur.
export type Weak={label:string;count:number};
const key=(label:string)=>label.trim().toLowerCase().replace(/\s+/g,' ');
const MAX_WEAK=8;
export function recordWeak(list:Weak[],labels:string[]):Weak[]{
 let next=[...list];
 for(const raw of labels){
  const label=raw.trim().slice(0,160);if(!label)continue;
  const found=next.find(item=>key(item.label)===key(label));
  next=found?[{...found,count:found.count+1},...next.filter(item=>item!==found)]:[{label,count:1},...next];
 }
 return next.slice(0,MAX_WEAK);
}
// A clean solve of a problem built to target a weak spot counts against it; at zero it is dropped.
export function resolveWeak(list:Weak[],labels:string[]):Weak[]{
 const targeted=new Set(labels.map(key));
 return list.map(item=>targeted.has(key(item.label))?{...item,count:item.count-1}:item).filter(item=>item.count>0);
}
// Most frequent first, most recent first among ties (the list is kept most recent first).
export const topWeak=(list:Weak[],limit=3)=>list.map((item,index)=>({item,index})).sort((a,b)=>b.item.count-a.item.count||a.index-b.index).slice(0,limit).map(entry=>entry.item.label);
