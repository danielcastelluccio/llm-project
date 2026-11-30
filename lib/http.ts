// Infrastructure can return plain text or HTML before an API handler runs.
export async function readApiResponse<T>(response:Response,fallback:string):Promise<T> {
  const raw=await response.text();
  let data:unknown;
  try {data=JSON.parse(raw);}catch {
    if(response.status===413)throw Error('Image file is too large (max 5 MB). Choose a smaller photo.');
    throw Error(`${fallback} The server returned an unexpected response (HTTP ${response.status}). Please try again.`);
  }
  if(!response.ok){
    const error=data&&typeof data==='object'&&'error' in data?(data as {error?:unknown}).error:undefined;
    throw Error(typeof error==='string'?error:fallback);
  }
  return data as T;
}

// POST the fields as JSON, or as multipart when a photo is attached; the routes read the same names either way.
export async function postApi<T>(url:string,fields:Record<string,unknown>,image:{field:string;file:File}|null,fallback:string):Promise<T> {
  let init:RequestInit;
  if(image){
    const form=new FormData();
    for(const [key,value] of Object.entries(fields))form.set(key,typeof value==='string'?value:JSON.stringify(value));
    form.set(image.field,image.file);
    init={method:'POST',body:form};
  }else init={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields)};
  return readApiResponse<T>(await fetch(url,init),fallback);
}
