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
