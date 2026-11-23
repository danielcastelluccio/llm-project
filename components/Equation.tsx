import katex from 'katex';

export function Equation({text,display=false}:{text:string;display?:boolean}) {
  const normalized=text.replace(/²/g,'^2').replace(/−/g,'-').replace(/⇒/g,'\\Rightarrow ');
  try {
    const html=katex.renderToString(normalized,{throwOnError:true,trust:false,strict:'error',displayMode:display,output:'htmlAndMathml',maxExpand:100});
    return <span className={display?'math math-display':'math-inline'} dangerouslySetInnerHTML={{__html:html}}/>;
  }catch{return <span className="text-content">{text}</span>;}
}
