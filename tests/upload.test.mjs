import test from 'node:test';
import assert from 'node:assert/strict';
import {readApiResponse} from '../lib/http.ts';
import {imageUploadError,MAX_IMAGE_BYTES} from '../lib/uploads/limits.ts';
import {POST} from '../app/api/tutor/route.ts';
test('plain text 413 becomes an actionable size error instead of JSON.parse',async()=>{
 await assert.rejects(readApiResponse(new Response('Payload Too Large',{status:413}),'Upload failed'),/max 5 MB/);
});
test('non-JSON server errors are handled without displaying HTML',async()=>{
 await assert.rejects(readApiResponse(new Response('<html>internal error</html>',{status:500}),'Upload failed'),/unexpected response \(HTTP 500\)/);
});
test('JSON errors and successful responses are preserved',async()=>{
 await assert.rejects(readApiResponse(Response.json({error:'Try a clearer photo.'},{status:400}),'Upload failed'),/clearer photo/);
 assert.deepEqual(await readApiResponse(Response.json({response:'x=4'}),'Upload failed'),{response:'x=4'});
});
test('client and server share image size and type validation',()=>{
 assert.equal(imageUploadError({type:'image/png',size:MAX_IMAGE_BYTES}),null);
 assert.match(imageUploadError({type:'image/png',size:MAX_IMAGE_BYTES+1}),/max 5 MB/);
 assert.match(imageUploadError({type:'text/plain',size:10}),/JPEG/);
 assert.match(imageUploadError({type:'image/png',size:0}),/empty/);
});
test('multipart route returns JSON for absent, invalid, and oversized images',async()=>{
 for(const [value,status] of [[null,400],['not a file',400],[new File(['abc'],'x.txt',{type:'text/plain'}),400],[new File([new Uint8Array(MAX_IMAGE_BYTES+1)],'big.png',{type:'image/png'}),413]]){
  const data=new FormData();data.set('problem','');data.set('message','Explain this problem.');data.set('history','[]');if(value!==null)data.set('image',value);const response=await POST(new Request('http://localhost/api/tutor',{method:'POST',body:data}));assert.equal(response.status,status);assert.ok((await response.json()).error);
 }
});

test('malformed multipart history is a JSON validation error',async()=>{
 const form=new FormData();form.set('problem','x=4');form.set('message','Explain');form.set('history','not JSON');
 const response=await POST(new Request('http://localhost/api/tutor',{method:'POST',body:form}));assert.equal(response.status,400);assert.equal((await response.json()).error,'Invalid request data.');
});
