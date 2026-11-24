import {spaceInlineMath,type Content} from '../lib/tutor/contract';
import {Equation} from './Equation';
import GraphPanel from './GraphPanel';
import DiagramPanel from './DiagramPanel';
import TableView from './TableView';

// The response explicitly tags every segment. No detection or delimiter parsing.
export function RichContent({content}:{content:Content}) {
  return <span className="text-content">{spaceInlineMath(content).map((part,index)=>{
    switch(part.type){
      case 'text': return <span key={index}>{part.value}</span>;
      case 'line_break': return <br key={index}/>;
      case 'paragraph_break': return <span key={index} className="paragraph-break" aria-hidden="true"/>;
      case 'inline_math': case 'display_math': return <Equation key={index} text={part.value} display={part.type==='display_math'}/>;
      case 'graph': return <GraphPanel key={index} json={part.value}/>;
      case 'diagram': return <DiagramPanel key={index} json={part.value}/>;
      case 'table': return <TableView key={index} json={part.value}/>;
    }
  })}</span>;
}
