import test from 'node:test';
import assert from 'node:assert/strict';
import {postApi} from '../lib/http.ts';

const stub=(reply)=>{const calls=[];globalThis.fetch=async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify(reply),{status:200});};return calls;};

test('postApi sends JSON without a photo',async()=>{
  const calls=stub({ok:1});
  const data=await postApi('/api/guide',{problem:'x',hint_level:2,history:[{role:'user',content:'a'}]},null,'fail');
  assert.deepEqual(data,{ok:1});
  assert.equal(calls[0].init.headers['Content-Type'],'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body),{problem:'x',hint_level:2,history:[{role:'user',content:'a'}]});
});

test('postApi sends the same fields as multipart with the photo under its own field name',async()=>{
  const calls=stub({ok:1});
  const file=new File(['x'],'p.png',{type:'image/png'});
  await postApi('/api/guide',{problem:'x',hint_level:2,history:[{role:'user',content:'a'}]},{field:'problem_image',file},'fail');
  const form=calls[0].init.body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get('problem'),'x');
  assert.equal(form.get('hint_level'),'2');
  assert.equal(form.get('history'),'[{"role":"user","content":"a"}]');
  assert.equal(form.get('problem_image').name,'p.png');
  assert.equal(calls[0].init.headers,undefined);
});

test('postApi surfaces the server error message',async()=>{
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Too many requests.'}),{status:429});
  await assert.rejects(()=>postApi('/api/guide',{},null,'fail'),/Too many requests\./);
});
