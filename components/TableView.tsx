import {parseTableSpec,type Cell} from '../lib/table/spec';
import {Equation} from './Equation';

const render=(c:Cell)=>'text' in c?<span>{c.text}</span>:<Equation text={c.math}/>;

// Spans with table roles rather than a <table>: tables can appear inside paragraphs, where a real table is not allowed.
export default function TableView({json}:{json:string}) {
  let spec;
  try{spec=parseTableSpec(json);}catch{return <span className="graph-error" role="note">This table could not be shown.</span>;}
  const hit=new Set(spec.highlight.map(([r,c])=>`${r}:${c}`));
  return <span className="content-table" role="table" aria-label={spec.caption||'Table'}>
    {spec.caption&&<span className="ct-caption">{spec.caption}</span>}
    <span className="ct-scroll"><span className="ct-grid">
      {spec.header.length>0&&<span className="ct-row" role="row">{spec.header.map((c,i)=><span key={i} className="ct-cell ct-head" role="columnheader" style={{textAlign:spec.align[i]}}>{render(c)}</span>)}</span>}
      {spec.rows.map((row,r)=><span key={r} className="ct-row" role="row">{row.map((c,i)=>{
        const label=spec.rowHeader&&i===0;
        return <span key={i} className={['ct-cell',label&&'ct-head',hit.has(`${r}:${i}`)&&'ct-hit'].filter(Boolean).join(' ')} role={label?'rowheader':'cell'} style={{textAlign:spec.align[i]}}>{render(c)}</span>;
      })}</span>)}
    </span></span>
  </span>;
}
