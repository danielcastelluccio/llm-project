import katex from 'katex';
import {spaceInlineMath,type Content} from '../lib/tutor/contract';

function Equation({text,display=false}:{text:string;display?:boolean}) {
  const normalized=text.replace(/²/g,'^2').replace(/−/g,'-').replace(/⇒/g,'\\Rightarrow ');
  try {
    const html=katex.renderToString(normalized,{throwOnError:true,trust:false,strict:'error',displayMode:display,output:'htmlAndMathml',maxExpand:100});
    return <span className={display?'math math-display':'math-inline'} dangerouslySetInnerHTML={{__html:html}}/>;
  }catch{return <span className="text-content">{text}</span>;}
}

// The response explicitly tags every segment. No detection or delimiter parsing.
export function RichContent({content}:{content:Content}) {
  return <span className="text-content">{spaceInlineMath(content).map((part,index)=>{
    switch(part.type){
      case 'text': return <span key={index}>{part.value}</span>;
      case 'line_break': return <br key={index}/>;
      case 'paragraph_break': return <span key={index} className="paragraph-break" aria-hidden="true"/>;
      case 'inline_math': case 'display_math': return <Equation key={index} text={part.value} display={part.type==='display_math'}/>;
    }
  })}</span>;
}
