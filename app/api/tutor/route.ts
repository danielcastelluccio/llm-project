import {validateRequest,type TutorImage} from '../../../lib/tutor/contract';
import {requestTutor} from '../../../lib/tutor/provider';
import {imageUploadError,MAX_IMAGE_BYTES} from '../../../lib/uploads/limits';
const MAX_MULTIPART_BYTES=6*1024*1024;
export async function POST(request:Request) {
  try {
    const origin=request.headers.get('origin');
    if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Invalid request origin.'},{status:403});
    const multipart=request.headers.get('content-type')?.startsWith('multipart/form-data');
    const limit=multipart?MAX_MULTIPART_BYTES:40000;
    if(Number(request.headers.get('content-length')||0)>limit)return Response.json({error:'Request too large.'},{status:413});
    let input;let image:TutorImage|undefined;
    try {
      if(multipart){
        const form=await request.formData();
        const uploads=form.getAll('image');
        if(uploads.length>1)return Response.json({error:'Attach one photo at a time.'},{status:400});
        const file=uploads[0];
        if(file!==undefined){
          if(typeof file==='string')return Response.json({error:'Invalid photo attachment.'},{status:400});
          const error=imageUploadError(file);
          if(error)return Response.json({error},{status:file.size>MAX_IMAGE_BYTES?413:400});
          image={dataUrl:`data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`};
        }
        input=validateRequest({problem:form.get('problem')??'',message:form.get('message'),history:JSON.parse(String(form.get('history')??'[]'))},Boolean(image));
      } else {
        const raw=await request.text();
        if(raw.length>limit)return Response.json({error:'Request too large.'},{status:413});
        input=validateRequest(JSON.parse(raw));
      }
    }catch(error){return Response.json({error:error instanceof SyntaxError?'Invalid request data.':error instanceof Error?error.message:'Invalid request.'},{status:400});}
    const response=await requestTutor(input.problem,input.message,input.history,image);
    return Response.json({response},{headers:{'Cache-Control':'no-store'}});
  }catch(e){return Response.json({error:e instanceof Error&&e.name==='TimeoutError'?'The tutor took too long. Please try again.':e instanceof Error?e.message:'Something went wrong.'},{status:503});}
}
