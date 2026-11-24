import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseTableSpec,tableText} from '../lib/table/spec.ts';
import {validateContent,plainText,hasContent,validateResponse} from '../lib/tutor/contract.ts';
import {RichContent} from '../components/MathText.tsx';
import {tableInstructions} from '../lib/table/instructions.ts';

const table=over=>JSON.stringify({header:['x','y'],rows:[['1','2'],['3','4']],...over});
const render=value=>renderToStaticMarkup(createElement(RichContent,{content:[{type:'table',value}]}));

test('tables parse into text and math cells with sensible defaults',()=>{
  const spec=parseTableSpec(table({header:['x',{math:'x^2'}],rows:[['1',{math:'\\frac{1}{2}'}]],caption:'Squares'}));
  assert.deepEqual(spec.header,[{text:'x'},{math:'x^2'}]);assert.deepEqual(spec.rows[0],[{text:'1'},{math:'\\frac{1}{2}'}]);assert.equal(spec.caption,'Squares');
  assert.deepEqual(spec.align,['center','center']);assert.deepEqual(spec.highlight,[]);
  assert.deepEqual(parseTableSpec(table({align:['left','right']})).align,['left','right']);assert.deepEqual(parseTableSpec(table({align:['left']})).align,['left','center']);
  assert.equal(parseTableSpec(JSON.stringify({rows:[['a','b','c']]})).header.length,0);assert.deepEqual(parseTableSpec(table({highlight:[[1,0],[0,1]]})).highlight,[[1,0],[0,1]]);
});
test('malformed tables are rejected',()=>{
  const wide=n=>Array.from({length:n},(_,i)=>String(i));
  const bad=[table({rows:[]}),table({rows:[['1','2'],['3']]}),table({header:['a'],rows:[['1','2']]}),table({extra:1}),table({rows:[[1,2]]}),table({rows:[['1',{math:''}]]}),table({rows:[['1',{math:5}]]}),table({rows:[['1',{text:'x'}]]}),
    table({header:wide(13),rows:[wide(13)]}),table({rows:Array.from({length:41},()=>['1','2'])}),table({rows:[['x'.repeat(81),'1']]}),table({align:['left','middle']}),table({align:['left','left','left']}),
    table({highlight:[[2,0]]}),table({highlight:[[0,2]]}),table({highlight:[[-1,0]]}),table({highlight:[[0.5,0]]}),table({highlight:[[0]]}),table({caption:'c'.repeat(121)}),table({rows:'nope'}),'not json','[]','x'.repeat(9000)];
  bad.forEach((b,i)=>assert.throws(()=>parseTableSpec(b),`case ${i}`));
});
test('tables render as accessible, escaped content with math cells and highlights',()=>{
  const html=render(table({caption:'A <b>table</b>',header:['Input',{math:'x^2'}],rows:[['<script>alert(1)</script>',{math:'\\frac{1}{2}'}],['2','4']],align:['left','right'],highlight:[[1,1]]}));
  assert.ok(html.includes('role="table"')&&html.includes('role="columnheader"')&&html.includes('role="cell"')&&html.includes('role="row"'));assert.ok(!html.includes('<table'));
  assert.ok(html.includes('aria-label="A &lt;b&gt;table&lt;/b&gt;"'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('katex'));assert.ok(html.includes('text-align:left')&&html.includes('text-align:right'));
  assert.equal((html.match(/ct-hit/g)??[]).length,1);assert.equal((html.match(/role="columnheader"/g)??[]).length,2);assert.equal((html.match(/role="cell"/g)??[]).length,4);
  assert.ok(render(table({rows:[]})).includes('could not be shown'));assert.ok(!render(JSON.stringify({rows:[['a']]})).includes('role="columnheader"'));
});
test('a table survives where content is flattened to plain text',()=>{
  const spec=table({caption:'Values',header:['x',{math:'x^2'}],rows:[['1','1'],['2','4']]});
  assert.equal(tableText(spec),'Values\nx | x^2\n1 | 1\n2 | 4');assert.equal(tableText('nope'),'');
  const content=[{type:'text',value:'Use this table:'},{type:'table',value:spec},{type:'text',value:'Then compare.'}];
  assert.ok(plainText(content).includes('x | x^2\n1 | 1\n2 | 4'));assert.ok(plainText(content).startsWith('Use this table:'));assert.equal(hasContent([{type:'table',value:spec}]),true);
});
test('tables are validated per segment and never fail the whole response',()=>{
  const good={type:'table',value:table()},bad={type:'table',value:'{"rows":[["a"],["b","c"]]}'};
  const content=[{type:'text',value:'See '},bad,good,good,good,good];validateContent(content);
  assert.deepEqual(content.map(p=>p.type),['text','table','table','table']);
  const alone=[good];validateContent(alone);assert.equal(alone.length,1);assert.throws(()=>validateContent([{type:'table',value:5}]));
  const base={kind:'solution',title:'T',formatted_problem:[{type:'text',value:'Q'}],intro:[],steps:[{content:[good]}],answer:[good],intuition:[],closing:[]};
  const r=validateResponse(base);assert.equal(r.steps[0].content.length,1);assert.equal(r.answer.length,1);
  const long=validateResponse({...base,intro:[{type:'text',value:'t'.repeat(7000)},good]});assert.equal(long.intro.length,2);// a table does not count against the text limit
});
test('every example in the table prompt is valid',()=>{
  const found=[...tableInstructions.matchAll(/\{"type":"table","value":"(?:\\.|[^"\\])*"\}/g)].map(m=>JSON.parse(m[0]).value);
  assert.equal(found.length,2);
  const [hand,computed]=found.map(parseTableSpec);
  assert.equal(hand.rows.length,4);assert.equal(hand.highlight.length,1);assert.ok(hand.header.some(c=>'math' in c));
  assert.equal(computed.rows.length,6);assert.equal(computed.highlight.length,6);assert.match(computed.caption,/6 of 36 highlighted/);
});
test('a grid is computed from a formula, with the highlighted cells counted',()=>{
  const dice=[1,2,3,4,5,6],spec=parseTableSpec(JSON.stringify({grid:{rows:dice,cols:dice,cell:'R+C',highlight:'if(R+C==7,1,0)',corner:'+'}}));
  assert.deepEqual(spec.header.map(c=>c.text),['+','1','2','3','4','5','6']);assert.deepEqual(spec.rows[0].map(c=>c.text),['1','2','3','4','5','6','7']);assert.deepEqual(spec.rows[5].map(c=>c.text),['6','7','8','9','10','11','12']);
  assert.equal(spec.highlight.length,6);for(const [r,c] of spec.highlight)assert.equal(Number(spec.rows[r][c].text),7);assert.equal(spec.caption,'6 of 36 highlighted');
  assert.deepEqual(spec.align,Array(7).fill('center'));
  const html=render(JSON.stringify({caption:'Two dice',grid:{rows:dice,cols:dice,cell:'R+C',highlight:'if(R+C==7,1,0)'}}));
  assert.equal((html.match(/role="cell"/g)??[]).length,36);assert.equal((html.match(/role="rowheader"/g)??[]).length,6);assert.equal((html.match(/ct-hit/g)??[]).length,6);assert.ok(html.includes('Two dice (6 of 36 highlighted)'));assert.ok(!html.includes('<table'));
  const product=parseTableSpec(JSON.stringify({grid:{rows:[2,3],cols:[4,5,6],cell:'R*C',highlight:'if(R*C==2*floor(R*C/2),1,0)'}}));
  assert.deepEqual(product.rows.map(r=>r.slice(1).map(c=>c.text)),[['8','10','12'],['12','15','18']]);assert.equal(product.highlight.length,5);
  assert.deepEqual(parseTableSpec(JSON.stringify({grid:{rows:[1,2],cols:[1,2],cell:'R/C'}})).rows[0].map(c=>c.text),['1','1','0.5']);assert.equal(parseTableSpec(JSON.stringify({grid:{rows:[1],cols:[0],cell:'R/C'}})).rows[0][1].text,'?');
  assert.equal(parseTableSpec(JSON.stringify({caption:'Sums',grid:{rows:[1],cols:[1],cell:'R+C'}})).caption,'Sums');
  assert.equal(parseTableSpec(JSON.stringify({caption:'Hits',grid:{rows:[1,2],cols:[1,2],cell:'R+C',highlight:'if(R==C,1,0)'}})).caption,'Hits (2 of 4 highlighted)');
  for(const bad of [{grid:{rows:[],cols:[1],cell:'R'}},{grid:{rows:[1],cols:[1]}},{grid:{rows:[1],cols:[1],cell:'R+Z'}},{grid:{rows:[1],cols:[1],cell:'R+'}},{grid:{rows:[1],cols:[1],cell:'R',highlight:'k'}},{grid:{rows:[1],cols:['a'],cell:'R'}},{grid:{rows:Array(13).fill(1),cols:[1],cell:'R'}},{grid:{rows:[1],cols:[1],cell:'R',extra:1}},{grid:{rows:[1],cols:[1],cell:'R'},rows:[['a']]},{grid:{rows:[1],cols:[1],cell:'R'},header:['a']},{grid:{rows:[1],cols:[1],cell:'R'},align:['left','left','left']}])
    assert.throws(()=>parseTableSpec(JSON.stringify(bad)),JSON.stringify(bad).slice(0,70));
});

test('the model controls whether the first column is styled as row labels',()=>{
  const heads=html=>(html.match(/ct-cell ct-head/g)??[]).length,rowHeaders=html=>(html.match(/role="rowheader"/g)??[]).length;
  const plain=table();                                    // 2 columns, header row of 2, body of 2 rows
  assert.equal(parseTableSpec(plain).rowHeader,false);assert.equal(heads(render(plain)),2);assert.equal(rowHeaders(render(plain)),0);
  const labelled=table({rowHeader:true});
  assert.equal(parseTableSpec(labelled).rowHeader,true);assert.equal(rowHeaders(render(labelled)),2);assert.equal(heads(render(labelled)),4);
  const noHeaderRow=JSON.stringify({rows:[['a','1'],['b','2']],rowHeader:true});assert.equal(rowHeaders(render(noHeaderRow)),2);assert.equal(heads(render(noHeaderRow)),2);
  const dice=[1,2,3],grid=over=>JSON.stringify({grid:{rows:dice,cols:dice,cell:'R+C',highlight:'if(R+C==4,1,0)'},...over});
  assert.equal(parseTableSpec(grid()).rowHeader,true);assert.equal(rowHeaders(render(grid())),3);assert.equal(heads(render(grid())),4+3);
  assert.equal(parseTableSpec(grid({rowHeader:false})).rowHeader,false);assert.equal(rowHeaders(render(grid({rowHeader:false}))),0);assert.equal(heads(render(grid({rowHeader:false}))),4);
  // a highlighted cell is never also a label, so highlights stay distinguishable from the label column
  const html=render(grid());assert.equal((html.match(/ct-hit/g)??[]).length,3);assert.ok(!/class="[^"]*ct-head[^"]*ct-hit[^"]*"/.test(html));
  for(const bad of [{rowHeader:'yes'},{rowHeader:1},{rowHeader:null}])assert.throws(()=>parseTableSpec(table(bad)),JSON.stringify(bad));
  assert.match(tableInstructions,/rowHeader/);
});
