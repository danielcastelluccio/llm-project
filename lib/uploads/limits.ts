export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_SIZE_ERROR = 'Image file is too large (max 5 MB).';
export function imageUploadError(file:{type:string;size:number}):string|null {
  if(!IMAGE_TYPES.includes(file.type))return 'Please upload a JPEG, PNG, or WebP image.';
  if(file.size>MAX_IMAGE_BYTES)return IMAGE_SIZE_ERROR;
  if(file.size===0)return 'The image file is empty. Please choose another photo.';
  return null;
}
