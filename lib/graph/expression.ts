// Safe expression language for graphs. Text is tokenized and parsed against a fixed grammar and function
// allowlist, then compiled to a closure. Nothing is ever passed to eval or Function.
export class ExpressionError extends Error {}

export type Node =
  |{t:'num';v:number}
  |{t:'var';name:string}
  |{t:'neg';a:Node}
  |{t:'bin';op:'+'|'-'|'*'|'/'|'^';a:Node;b:Node}
  |{t:'fn';name:string;a:Node};
export type Scope=Record<string,number>;
export type Compiled={node:Node;vars:Set<string>;evaluate:(scope:Scope)=>number};

const FUNCTIONS:Record<string,(x:number)=>number>={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,ln:Math.log,log:Math.log10,exp:Math.exp,sqrt:Math.sqrt,abs:Math.abs};
const FUNCTION_NAMES=Object.keys(FUNCTIONS).sort((a,b)=>b.length-a.length);
export const CONSTANTS:Scope={pi:Math.PI,e:Math.E};
const MAX_LENGTH=200,MAX_NODES=300,MAX_DEPTH=40;

type Token={k:'num';v:number}|{k:'id';name:string}|{k:'fn';name:string}|{k:'op';op:string}|{k:'lp'}|{k:'rp'};

function tokenize(source:string):Token[] {
  const text=source.replace(/−/g,'-').replace(/[×·]/g,'*').replace(/²/g,'^2').replace(/³/g,'^3').replace(/\*\*/g,'^');
  const tokens:Token[]=[];
  for(let i=0;i<text.length;){
    const c=text[i];
    if(/\s/.test(c)){i++;continue;}
    const number=/^(?:\d+\.?\d*|\.\d+)/.exec(text.slice(i));
    if(number){tokens.push({k:'num',v:Number(number[0])});i+=number[0].length;continue;}
    if(/[a-zA-Z]/.test(c)){
      const rest=text.slice(i);
      const fn=FUNCTION_NAMES.find(name=>rest.startsWith(name));
      if(fn){tokens.push({k:'fn',name:fn});i+=fn.length;}
      else if(rest.startsWith('pi')){tokens.push({k:'id',name:'pi'});i+=2;}
      else{tokens.push({k:'id',name:c});i++;}
      continue;
    }
    if('+-*/^'.includes(c)){tokens.push({k:'op',op:c});i++;continue;}
    if(c==='('){tokens.push({k:'lp'});i++;continue;}
    if(c===')'){tokens.push({k:'rp'});i++;continue;}
    throw new ExpressionError(`Unsupported character "${c}" in expression`);
  }
  return tokens;
}

function parseTokens(tokens:Token[]):{node:Node;vars:Set<string>} {
  let pos=0,nodes=0,depth=0;const vars=new Set<string>();
  const peek=()=>tokens[pos];
  const make=<T extends Node>(node:T):T=>{if(++nodes>MAX_NODES)throw new ExpressionError('Expression is too complex');return node;};
  const nested=<T,>(parse:()=>T):T=>{if(++depth>MAX_DEPTH)throw new ExpressionError('Expression is nested too deeply');try{return parse();}finally{depth--;}};
  const startsOperand=(token?:Token)=>!!token&&(token.k==='num'||token.k==='id'||token.k==='fn'||token.k==='lp');
  const isOp=(token:Token|undefined,...ops:string[])=>token?.k==='op'&&ops.includes(token.op);

  function expression():Node {
    let left=term();
    while(isOp(peek(),'+','-')){const op=(tokens[pos++] as {op:'+'|'-'}).op;left=make({t:'bin',op,a:left,b:term()});}
    return left;
  }
  function term():Node {
    let left=unary();
    for(;;){
      if(isOp(peek(),'*','/')){const op=(tokens[pos++] as {op:'*'|'/'}).op;left=make({t:'bin',op,a:left,b:unary()});}
      else if(startsOperand(peek()))left=make({t:'bin',op:'*',a:left,b:unary()});
      else return left;
    }
  }
  function unary():Node {
    return nested(()=>{
      if(isOp(peek(),'-')){pos++;return make({t:'neg',a:unary()});}
      if(isOp(peek(),'+')){pos++;return unary();}
      return power();
    });
  }
  function power():Node {
    const base=primary();
    if(isOp(peek(),'^')){pos++;return make({t:'bin',op:'^',a:base,b:unary()});}
    return base;
  }
  function primary():Node {
    const token=tokens[pos++];
    if(!token)throw new ExpressionError('Expression ended unexpectedly');
    if(token.k==='num')return make({t:'num',v:token.v});
    if(token.k==='id'){vars.add(token.name);return make({t:'var',name:token.name});}
    if(token.k==='fn'){
      if(tokens[pos]?.k!=='lp')throw new ExpressionError(`Write ${token.name} with parentheses, as in ${token.name}(x)`);
      pos++;const a=nested(expression);
      if(tokens[pos++]?.k!=='rp')throw new ExpressionError('Missing closing parenthesis');
      return make({t:'fn',name:token.name,a});
    }
    if(token.k==='lp'){
      const inner=nested(expression);
      if(tokens[pos++]?.k!=='rp')throw new ExpressionError('Missing closing parenthesis');
      return inner;
    }
    throw new ExpressionError('Unexpected symbol in expression');
  }

  const node=expression();
  if(pos<tokens.length)throw new ExpressionError('Unexpected symbol in expression');
  return {node,vars};
}

function compileNode(node:Node):(scope:Scope)=>number {
  switch(node.t){
    case 'num': {const v=node.v;return()=>v;}
    case 'var': {const name=node.name;return scope=>scope[name]??CONSTANTS[name]??NaN;}
    case 'neg': {const a=compileNode(node.a);return scope=>-a(scope);}
    case 'fn': {const a=compileNode(node.a),f=FUNCTIONS[node.name];return scope=>f(a(scope));}
    case 'bin': {
      const a=compileNode(node.a),b=compileNode(node.b);
      switch(node.op){
        case '+': return scope=>a(scope)+b(scope);
        case '-': return scope=>a(scope)-b(scope);
        case '*': return scope=>a(scope)*b(scope);
        case '/': return scope=>a(scope)/b(scope);
        case '^': return scope=>Math.pow(a(scope),b(scope));
      }
    }
  }
}

// Accepts "y = ..." and "f(x) = ..." prefixes, which models often include.
export function compileExpression(source:string):Compiled {
  if(typeof source!=='string'||!source.trim())throw new ExpressionError('Empty expression');
  if(source.length>MAX_LENGTH)throw new ExpressionError('Expression is too long');
  const body=source.replace(/^\s*(?:y|f\(x\))\s*=(?!=)/,'');
  const {node,vars}=parseTokens(tokenize(body));
  return {node,vars,evaluate:compileNode(node)};
}

// Replaces parameter variables by their current values so the equation can be shown with live numbers.
export function substitute(node:Node,values:Scope):Node {
  switch(node.t){
    case 'num': return node.v<0?{t:'neg',a:{t:'num',v:-node.v}}:node;
    case 'var': {const v=values[node.name];return v===undefined?node:substitute({t:'num',v},{});}
    case 'neg': return {t:'neg',a:substitute(node.a,values)};
    case 'fn': return {...node,a:substitute(node.a,values)};
    case 'bin': return {...node,a:substitute(node.a,values),b:substitute(node.b,values)};
  }
}

const TEX_FUNCTIONS:Record<string,string>={sin:'\\sin',cos:'\\cos',tan:'\\tan',asin:'\\arcsin',acos:'\\arccos',atan:'\\arctan',ln:'\\ln',log:'\\log',exp:'\\exp'};
const formatNumber=(v:number)=>String(+v.toPrecision(4));
// Precedence: sum 1, negation 1.5, product 2, atom 5. A child is wrapped when it binds more loosely than its context.
export function toLatex(node:Node,context=0):string {
  const wrap=(precedence:number,text:string)=>precedence<context?`\\left(${text}\\right)`:text;
  switch(node.t){
    case 'num': return formatNumber(node.v);
    case 'var': return node.name==='pi'?'\\pi':node.name;
    case 'neg': return wrap(1.5,`-${toLatex(node.a,1.5)}`);
    case 'fn': {
      if(node.name==='sqrt')return `\\sqrt{${toLatex(node.a)}}`;
      if(node.name==='abs')return `\\left|${toLatex(node.a)}\\right|`;
      return wrap(4.9,`${TEX_FUNCTIONS[node.name]}\\left(${toLatex(node.a)}\\right)`);
    }
    case 'bin': {
      switch(node.op){
        case '+': return wrap(1,`${toLatex(node.a,1)}${node.b.t==='neg'?`-${toLatex(node.b.a,2)}`:`+${toLatex(node.b,1)}`}`);
        case '-': return wrap(1,`${toLatex(node.a,1)}-${toLatex(node.b,2)}`);
        case '*': {
          const right=toLatex(node.b,2);
          return wrap(2,`${toLatex(node.a,2)}${/^[\d.]/.test(right)?'\\cdot ':''}${right}`);
        }
        case '/': return wrap(4.9,`\\frac{${toLatex(node.a)}}{${toLatex(node.b)}}`);
        case '^': return wrap(4.9,`${toLatex(node.a,5)}^{${toLatex(node.b)}}`);
      }
    }
  }
}
