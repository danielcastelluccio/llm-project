import {validateGuideRequest} from '../../../lib/guide/contract';
import {requestGuide} from '../../../lib/guide/provider';
import type {TutorImage} from '../../../lib/tutor/contract';
import {assertOrigin,readLimited,failure,WorkRequestError} from '../../../lib/work-check/http';
import {imageUploadError,MAX_IMAGE_BYTES} from '../../../lib/uploads/limits';
export async function POST(request:Request){
 try{
  assertOrigin(request);
  const multipart=request.headers.get('content-type')?.startsWith('multipart/form-data');
  const bytes=await readLimited(request,multipart?6*1024*1024:90000);
  let input,image:TutorImage|undefined;
  try{
   if(multipart){
    const form=await new Request(request.url,{method:'POST',headers:request.headers,body:bytes}).formData();
    const uploads=form.getAll('image');if(uploads.length>1)throw new WorkRequestError('Attach one photo at a time.');
    const file=uploads[0];
    if(file!==undefined){
     if(typeof file==='string')throw new WorkRequestError('Invalid photo attachment.');
     const error=imageUploadError(file);if(error)throw new WorkRequestError(error,file.size>MAX_IMAGE_BYTES?413:400);
     image={dataUrl:`data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`};
    }
    input=validateGuideRequest({problem:form.get('problem')??'',action:form.get('action'),message:form.get('message')??'',hint_level:form.get('hint_level')??undefined,history:JSON.parse(String(form.get('history')??'[]'))},Boolean(image));
   }else input=validateGuideRequest(JSON.parse(new TextDecoder().decode(bytes)));
  }catch(error){
   if(error instanceof WorkRequestError)throw error;
   throw new WorkRequestError(error instanceof SyntaxError?'Invalid request data.':error instanceof Error?error.message:'Invalid request.');
  }
  const response=await requestGuide(input.problem,input.action,input.message,input.hintLevel,input.history,image);
  return Response.json({response},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return failure(error);}
}
