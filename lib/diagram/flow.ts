export type FlowKind='start'|'step'|'decision'|'end';
export type FlowNode={id:string;label:string;kind:FlowKind};
export type FlowEdge={from:string;to:string;label?:string};
export type Placed={id:string;label:string;kind:FlowKind;x:number;y:number;w:number;h:number};

const PITCH_Y=82,GAP_X=36;
const widthOf=(n:FlowNode)=>Math.max(72,n.label.length*8+(n.kind==='decision'?56:30));
const heightOf=(n:FlowNode)=>n.kind==='decision'?58:36;

// Top-down layout. Edges that return to a node already on the path are loops: they are routed round the side and do not
// count when layering, so the main flow reads straight down. Same-layer nodes are ordered by their parents' positions.
export function layoutFlow(nodes:FlowNode[],edges:FlowEdge[]):{placed:Placed[];loops:Set<number>} {
  const index=new Map(nodes.map((n,i)=>[n.id,i]));
  const out=nodes.map(()=>[] as {to:number;edge:number}[]);
  edges.forEach((e,edge)=>{const a=index.get(e.from),b=index.get(e.to);if(a!==undefined&&b!==undefined)out[a].push({to:b,edge});});
  const state=nodes.map(()=>0),order:number[]=[],loops=new Set<number>();
  const visit=(u:number)=>{
    state[u]=1;
    for(const {to,edge} of out[u]){if(state[to]===1)loops.add(edge);else if(state[to]===0)visit(to);}
    state[u]=2;order.push(u);
  };
  visit(0);
  nodes.forEach((_,i)=>{if(state[i]===0)visit(i);});
  const level=nodes.map(()=>0);
  for(const u of [...order].reverse())for(const {to,edge} of out[u])if(!loops.has(edge))level[to]=Math.max(level[to],level[u]+1);
  const parents=nodes.map(()=>[] as number[]);
  edges.forEach((e,edge)=>{if(loops.has(edge))return;const a=index.get(e.from),b=index.get(e.to);if(a!==undefined&&b!==undefined)parents[b].push(a);});
  const cx=nodes.map(()=>0),layers=new Map<number,number[]>();
  nodes.forEach((_,i)=>layers.set(level[i],[...(layers.get(level[i])??[]),i]));
  for(const l of [...layers.keys()].sort((a,b)=>a-b)){
    const members=layers.get(l)!;
    const bary=(i:number)=>parents[i].length?parents[i].reduce((n,p)=>n+cx[p],0)/parents[i].length:0;
    members.sort((a,b)=>bary(a)-bary(b)||a-b);
    const colW=Math.max(...members.map(i=>widthOf(nodes[i])))+GAP_X,mean=members.length?members.reduce((n,i)=>n+bary(i),0)/members.length:0;
    members.forEach((i,k)=>{cx[i]=mean+(k-(members.length-1)/2)*colW;});
  }
  const placed=nodes.map((n,i)=>({id:n.id,label:n.label,kind:n.kind,x:cx[i],y:-level[i]*PITCH_Y,w:widthOf(n),h:heightOf(n)}));
  return {placed,loops};
}
