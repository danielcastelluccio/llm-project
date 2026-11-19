import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {RichContent} from '../components/MathText.tsx';
import {validateResponse,plainText} from '../lib/tutor/contract.ts';
const render=(content)=>renderToStaticMarkup(createElement(RichContent,{content}));
const text=value=>({type:'text',value});
const math=value=>({type:'inline_math',value});
test('text segment stays text even if it looks like an equation or has delimiters',()=>{
 for(const value of ['No real solutions','Subtract 3 from both sides.','x = 4',String.raw`Use \(x\) here.`]){
  const html=render([text(value)]);assert.ok(html.includes(value));assert.ok(!html.includes('katex'));
 }
});
test('pure math content supports inline and display layout',()=>{
 assert.ok(render([math(String.raw`\frac{1}{2}`)]).includes('katex'));
 assert.ok(render([{type:'display_math',value:'x = 4'}]).includes('katex-display'));
 assert.ok(!render([math('x')]).includes('katex-display'));
});
test('mixed content preserves prose spaces, punctuation, and segment order',()=>{
 const content=[text('Subtract '),math('3'),text(' from both sides to get '),math('2x = 8'),text('.')];
 const html=render(content);assert.ok(html.includes('Subtract '));assert.ok(html.includes(' from both sides to get '));assert.ok(html.indexOf('Subtract ')<html.indexOf('katex'));assert.equal(plainText(content),'Subtract 3 from both sides to get 2x = 8.');
});
test('mixed final answers use the same renderer as explanations',()=>{
 const html=render([text('The distance is '),math('5'),text(' meters.')]);assert.ok(html.includes('The distance is '));assert.ok(html.includes(' meters.'));assert.ok(html.includes('katex'));
});
test('invalid TeX falls back safely and text HTML remains escaped',()=>{
 assert.ok(render([text('<script>alert(1)</script>')]).includes('&lt;script&gt;'));
 const html=render([math(String.raw`\unknowncommand{x}`)]);assert.ok(!html.includes('katex'));assert.ok(html.includes('unknowncommand'));
 assert.doesNotMatch(render([math(String.raw`\href{javascript:alert(1)}{click}`)]),/<a(?:\s|>)/);
});
test('response validation requires explicit segment types in every rich field',()=>{
 const valid={kind:'solution',title:'Solve',formatted_problem:[text('Solve '),math('2x+3=11')],intro:[text('Start with '),math('x')],steps:[{content:[{type:'display_math',value:'x=4'},text('This isolates x.')]}],answer:[text('Thus '),math('x=4'),text('.')],closing:[]};
 assert.deepEqual(validateResponse(valid),valid);
 for(const field of ['formatted_problem','intro','answer','closing']){
  assert.throws(()=>validateResponse({...valid,[field]:'legacy string'}));
  assert.throws(()=>validateResponse({...valid,[field]:[{type:'html',value:'<b>x</b>'}]}));
 }
 assert.throws(()=>validateResponse({...valid,steps:[{content:[{type:'inline_math',value:42}]}]}));
 assert.throws(()=>validateResponse({...valid,answer:[{type:'text',value:'x',unexpected:true}]}));
});

test('problem formatting uses explicit segments and cannot be empty',()=>{
 const formatted_problem=[text('Find '),math('x'),text(' given '),{type:'display_math',value:'2x + 3 = 11'}];
 const html=render(formatted_problem);assert.ok(html.includes('Find '));assert.ok(html.includes(' given '));assert.ok(html.includes('katex-display'));
 const valid={kind:'solution',title:'Solve',formatted_problem,intro:[],steps:[],answer:[],closing:[]};
 assert.deepEqual(validateResponse(valid).formatted_problem,formatted_problem);
 assert.throws(()=>validateResponse({...valid,formatted_problem:[]}));
});

test('model-directed line and paragraph breaks structure longer steps',()=>{
 const content=[text('First idea.'),{type:'paragraph_break',value:''},text('Second idea:'),{type:'line_break',value:''},math('x = 4')];
 const html=render(content);assert.ok(html.includes('class="paragraph-break"'));assert.ok(html.includes('<br/>'));assert.ok(html.indexOf('First idea.')<html.indexOf('paragraph-break'));assert.ok(html.indexOf('paragraph-break')<html.indexOf('Second idea:'));assert.equal(plainText(content),'First idea.\n\nSecond idea:\nx = 4');
 const response={kind:'solution',title:'Solve',formatted_problem:[text('Solve x=4')],intro:content,steps:[{content}],answer:content,closing:content};assert.deepEqual(validateResponse(response),response);
 assert.throws(()=>validateResponse({...response,answer:[{type:'line_break',value:'hidden content'}]}));
});
test('multi-line display equations use aligned KaTeX without losing surrounding prose',()=>{
 const html=render([text('Simplify:'),{type:'display_math',value:String.raw`\begin{aligned}2x + 3 &= 11 \\ 2x &= 8 \\ x &= 4\end{aligned}`},text('Now check the result.')]);
 assert.ok(html.includes('katex-display'));assert.ok(html.includes('Simplify:'));assert.ok(html.includes('Now check the result.'));assert.ok(html.includes('mtable'));
});

test('reversed symbol braces are rejected, including across segment boundaries',()=>{
 const valid={kind:'explanation',title:'Symbols',formatted_problem:[text('Triangle')],intro:[],steps:[],answer:[],closing:[]};
 for(const content of [[text('where }a{ is the height')],[text('where }'),math('a'),text('{ is the height')],[math('}a{')]])assert.throws(()=>validateResponse({...valid,intro:content}),/reversed braces/);
 assert.doesNotThrow(()=>validateResponse({...valid,intro:[text('where '),math('a'),text(' is the height')]}));
 assert.doesNotThrow(()=>validateResponse({...valid,intro:[math(String.raw`\frac{a}{b}`),math(String.raw`\{a,b,c\}`),text('The set {a, b, c}.')]}));
});
test('inline math gets a space from adjacent prose unless punctuation makes one wrong',async()=>{
 const {spaceInlineMath,plainText}=await import('../lib/tutor/contract.ts');
 const t=value=>({type:'text',value}),m=value=>({type:'inline_math',value});
 assert.equal(plainText([t('Solve'),m('x=7'),t('for the value')]),'Solve x=7 for the value');
 assert.equal(plainText([t('Solve '),m('x=7'),t(' now')]),'Solve x=7 now');
 assert.equal(plainText([t('Find ('),m('x'),t('), then '),m('y'),t('.')]),'Find (x), then y.');
 assert.equal(plainText([t('the '),m('x'),t("'s value"),t(' and '),m('y'),t('-axis')]),"the x's value and y-axis");
 assert.equal(plainText([t('Solve'),{type:'display_math',value:'x=7'},t('done')]),'Solvex=7done');
 const original=[t('a'),m('x')];spaceInlineMath(original);assert.equal(original[0].value,'a');
});
