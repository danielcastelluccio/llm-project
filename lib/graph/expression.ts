// Safe expression language for graphs. Text is tokenized and parsed against a fixed grammar and function
// allowlist, then compiled to a closure. Nothing is ever passed to eval or Function.
export class ExpressionError extends Error {}

export type Node =
  |{t:'num';v:number}
  |{t:'var';name:string}
  |{t:'neg';a:Node}
  |{t:'bin';op:'+'|'-'|'*'|'/'|'^';a:Node;b:Node}
  |{t:'fn';name:string;a:Node}
  |{t:'fn2';name:'max'|'min';a:Node;b:Node}
  |{t:'cmp';op:'<'|'>'|'<='|'>='|'==';a:Node;b:Node}
  |{t:'if';c:Node;a:Node;b:Node};
export type Scope=Record<string,number>;
export type Compiled={node:Node;vars:Set<string>;evaluate:(scope:Scope)=>number};
// A curve is either a function y = f(x) or an implicit relation F(x, y) = 0 such as a circle; for the latter
// `node` is lhs - rhs, so the curve is where `evaluate` is zero.
export type Curve=Compiled&{kind:'function'|'implicit';lhs?:Node;rhs?:Node};

const FUNCTIONS:Record<string,(x:number)=>number>={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,ln:Math.log,log:Math.log10,exp:Math.exp,sqrt:Math.sqrt,abs:Math.abs,floor:Math.floor,ceil:Math.ceil,sign:Math.sign};
const MULTI_ARITY:Record<string,number>={if:3,max:2,min:2};
const FUNCTION_NAMES=[...Object.keys(FUNCTIONS),...Object.keys(MULTI_ARITY)].sort((a,b)=>b.length-a.length);
export const CONSTANTS:Scope={pi:Math.PI,e:Math.E};
const MAX_LENGTH=200,MAX_NODES=300,MAX_DEPTH=40;

type Compare='<'|'>'|'<='|'>='|'==';
type Token={k:'num';v:number}|{k:'id';name:string}|{k:'fn';name:string}|{k:'op';op:string}|{k:'cmp';op:Compare}|{k:'lp'}|{k:'rp'}|{k:'bar'}|{k:'comma'};

function tokenize(source:string):Token[] {
  const text=source.replace(/−/g,'-').replace(/[×·]/g,'*').replace(/²/g,'^2').replace(/³/g,'^3').replace(/\*\*/g,'^').replace(/≤/g,'<=').replace(/≥/g,'>=');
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
    if(c==='<'||c==='>'){
      const two=text[i+1]==='=';
      tokens.push({k:'cmp',op:(c+(two?'=':'')) as Compare});i+=two?2:1;continue;
    }
    if(c==='='&&text[i+1]==='='){tokens.push({k:'cmp',op:'=='});i+=2;continue;}
    if('+-*/^'.includes(c)){tokens.push({k:'op',op:c});i++;continue;}
    if(c==='('){tokens.push({k:'lp'});i++;continue;}
    if(c===')'){tokens.push({k:'rp'});i++;continue;}
    if(c==='|'){tokens.push({k:'bar'});i++;continue;}
    if(c===','){tokens.push({k:'comma'});i++;continue;}
    throw new ExpressionError(`Unsupported character "${c}" in expression`);
  }
  return tokens;
}

function parseTokens(tokens:Token[]):{node:Node;vars:Set<string>} {
  let pos=0,nodes=0,depth=0,bars=0;const vars=new Set<string>();
  const peek=()=>tokens[pos];
  const make=<T extends Node>(node:T):T=>{if(++nodes>MAX_NODES)throw new ExpressionError('Expression is too complex');return node;};
  const nested=<T,>(parse:()=>T):T=>{if(++depth>MAX_DEPTH)throw new ExpressionError('Expression is nested too deeply');try{return parse();}finally{depth--;}};
  // Inside |...| a bar closes the value; outside it opens one, so "2|x|" multiplies.
  const startsOperand=(token?:Token)=>!!token&&(token.k==='num'||token.k==='id'||token.k==='fn'||token.k==='lp'||(token.k==='bar'&&bars===0));
  const startsArgument=(token?:Token)=>!!token&&(token.k==='num'||token.k==='id'||token.k==='lp'||(token.k==='bar'&&bars===0));
  const isOp=(token:Token|undefined,...ops:string[])=>token?.k==='op'&&ops.includes(token.op);
  const expect=(kind:Token['k'],message:string)=>{if(tokens[pos++]?.k!==kind)throw new ExpressionError(message);};
  // Parentheses start a fresh context for bars.
  const grouped=<T,>(parse:()=>T):T=>{const saved=bars;bars=0;try{return nested(parse);}finally{bars=saved;}};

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
  function condition():Node {
    const left=expression(),token=peek();
    if(token?.k==='cmp'){pos++;return make({t:'cmp',op:token.op,a:left,b:expression()});}
    return left;
  }
  // "sin x", "sin 2x" and "cos x^2" take the implicit product that follows; it stops at + - * / or another function.
  function implicitArgument():Node {
    let arg=power();
    while(startsArgument(peek()))arg=make({t:'bin',op:'*',a:arg,b:power()});
    return arg;
  }
  function exponentOperand():Node {
    const negative=isOp(peek(),'-');if(negative)pos++;
    const token=tokens[pos++];let node:Node;
    if(token?.k==='num')node=make({t:'num',v:token.v});
    else if(token?.k==='lp'){node=grouped(expression);expect('rp','Missing closing parenthesis');}
    else throw new ExpressionError('Unexpected symbol in expression');
    return negative?make({t:'neg',a:node}):node;
  }
  function call(fnName:string):Node {
    let name=fnName;
    const arity=MULTI_ARITY[name];
    if(arity){
      if(tokens[pos]?.k!=='lp')throw new ExpressionError(`Write ${name} with parentheses, as in ${name}(...)`);
      pos++;
      const args=grouped(()=>{
        const list:Node[]=[name==='if'?condition():expression()];
        for(let i=1;i<arity;i++){expect('comma',`${name} needs ${arity} comma-separated arguments`);list.push(expression());}
        return list;
      });
      expect('rp','Missing closing parenthesis');
      return name==='if'?make({t:'if',c:args[0],a:args[1],b:args[2]}):make({t:'fn2',name:name as 'max'|'min',a:args[0],b:args[1]});
    }
    // sin^2(x) and sin^2 x mean (sin x)^2.
    let exponent:Node|null=null;
    if(isOp(peek(),'^')){pos++;exponent=exponentOperand();}
    // By textbook convention sin^-1(x) is the inverse function, not 1/sin(x).
    if(exponent?.t==='neg'&&exponent.a.t==='num'&&exponent.a.v===1&&['sin','cos','tan'].includes(name)){name='a'+name;exponent=null;}
    let arg:Node;
    if(tokens[pos]?.k==='lp'){pos++;arg=grouped(expression);expect('rp','Missing closing parenthesis');}
    else arg=implicitArgument();
    const result=make({t:'fn',name,a:arg});
    return exponent?make({t:'bin',op:'^',a:result,b:exponent}):result;
  }
  function primary():Node {
    const token=tokens[pos++];
    if(!token)throw new ExpressionError('Expression ended unexpectedly');
    if(token.k==='num')return make({t:'num',v:token.v});
    if(token.k==='id'){vars.add(token.name);return make({t:'var',name:token.name});}
    if(token.k==='fn')return call(token.name);
    if(token.k==='bar'){
      bars++;
      try{const inner=nested(expression);expect('bar','Missing closing |');return make({t:'fn',name:'abs',a:inner});}
      finally{bars--;}
    }
    if(token.k==='lp'){
      const inner=grouped(expression);
      expect('rp','Missing closing parenthesis');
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
    case 'fn2': {const a=compileNode(node.a),b=compileNode(node.b),f=node.name==='max'?Math.max:Math.min;return scope=>f(a(scope),b(scope));}
    case 'cmp': {
      const a=compileNode(node.a),b=compileNode(node.b),op=node.op;
      return scope=>{
        const l=a(scope),r=b(scope);
        if(Number.isNaN(l)||Number.isNaN(r))return NaN;
        return (op==='<'?l<r:op==='>'?l>r:op==='<='?l<=r:op==='>='?l>=r:l===r)?1:0;
      };
    }
    // Only the chosen branch is evaluated, so if(x>0, ln(x), 0) is defined for every x.
    case 'if': {
      const c=compileNode(node.c),a=compileNode(node.a),b=compileNode(node.b);
      return scope=>{const v=c(scope);return Number.isNaN(v)?NaN:v!==0?a(scope):b(scope);};
    }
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

const checkSource=(source:string)=>{
  if(typeof source!=='string'||!source.trim())throw new ExpressionError('Empty expression');
  if(source.length>MAX_LENGTH)throw new ExpressionError('Expression is too long');
};

// Accepts "y = ..." and "f(x) = ..." prefixes, which models often include.
export function compileExpression(source:string):Compiled {
  checkSource(source);
  const body=source.replace(/^\s*(?:y|f\(x\))\s*=(?!=)/,'');
  const {node,vars}=parseTokens(tokenize(body));
  return {node,vars,evaluate:compileNode(node)};
}

// "y = f(x)" and bare expressions are functions; any other single "=" is an implicit relation such as x^2+y^2=25.
export function compileCurve(source:string):Curve {
  checkSource(source);
  const parts=source.split(/(?<![<>=!])=(?!=)/);
  if(parts.length>2)throw new ExpressionError('An expression can contain at most one "="');
  if(parts.length===1||/^\s*(?:y|f\(x\))\s*$/.test(parts[0]))return {...compileExpression(source),kind:'function'};
  const left=parseTokens(tokenize(parts[0])),right=parseTokens(tokenize(parts[1]));
  const node:Node={t:'bin',op:'-',a:left.node,b:right.node};
  return {node,vars:new Set([...left.vars,...right.vars]),evaluate:compileNode(node),kind:'implicit',lhs:left.node,rhs:right.node};
}

// Replaces parameter variables by their current values so the equation can be shown with live numbers.
export function substitute(node:Node,values:Scope):Node {
  switch(node.t){
    case 'num': return node.v<0?{t:'neg',a:{t:'num',v:-node.v}}:node;
    case 'var': {const v=values[node.name];return v===undefined?node:substitute({t:'num',v},{});}
    case 'neg': return {t:'neg',a:substitute(node.a,values)};
    case 'fn': return {...node,a:substitute(node.a,values)};
    case 'fn2': case 'cmp': case 'bin': return {...node,a:substitute(node.a,values),b:substitute(node.b,values)};
    case 'if': return {t:'if',c:substitute(node.c,values),a:substitute(node.a,values),b:substitute(node.b,values)};
  }
}

const TEX_FUNCTIONS:Record<string,string>={sin:'\\sin',cos:'\\cos',tan:'\\tan',asin:'\\arcsin',acos:'\\arccos',atan:'\\arctan',ln:'\\ln',log:'\\log',exp:'\\exp'};
const TEX_COMPARE:Record<Compare,string>={'<':'<','>':'>','<=':'\\le ','>=':'\\ge ','==':'='};
const formatNumber=(v:number)=>String(+v.toPrecision(4));
// Precedence: piecewise 0.9, sum 1, negation 1.5, product 2, atom 5. A child is wrapped when it binds more loosely than its context.
export function toLatex(node:Node,context=0):string {
  const wrap=(precedence:number,text:string)=>precedence<context?`\\left(${text}\\right)`:text;
  switch(node.t){
    case 'num': return formatNumber(node.v);
    case 'var': return node.name==='pi'?'\\pi':node.name;
    case 'neg': return wrap(1.5,`-${toLatex(node.a,1.5)}`);
    case 'fn': {
      if(node.name==='sqrt')return `\\sqrt{${toLatex(node.a)}}`;
      if(node.name==='abs')return `\\left|${toLatex(node.a)}\\right|`;
      if(node.name==='floor')return `\\lfloor ${toLatex(node.a)}\\rfloor `;
      if(node.name==='ceil')return `\\lceil ${toLatex(node.a)}\\rceil `;
      if(node.name==='sign')return wrap(4.9,`\\operatorname{sign}\\left(${toLatex(node.a)}\\right)`);
      return wrap(4.9,`${TEX_FUNCTIONS[node.name]}\\left(${toLatex(node.a)}\\right)`);
    }
    case 'fn2': return wrap(4.9,`\\${node.name}\\left(${toLatex(node.a)},${toLatex(node.b)}\\right)`);
    case 'cmp': return `${toLatex(node.a)}${TEX_COMPARE[node.op]}${toLatex(node.b)}`;
    case 'if': {
      // A chain of nested ifs reads as one piecewise definition.
      const rows:string[]=[];let current:Node=node;
      while(current.t==='if'){rows.push(`${toLatex(current.a)} & \\text{if } ${toLatex(current.c)}`);current=current.b;}
      rows.push(`${toLatex(current)} & \\text{otherwise}`);
      return wrap(.9,`\\begin{cases}${rows.join('\\\\ ')}\\end{cases}`);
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
