/** A saved picture, read so a canvas can draw it. Storage is another origin:
    where it will not allow the read, this throws, and the card does without. */
import { fetchAttachmentUrl } from './api';

export async function cardPhotoFile(id: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(await fetchAttachmentUrl(id, signal), { signal });
  if (!response.ok) throw new Error('photo unavailable');
  return response.blob();
}

export async function cardPhoto(id: string, signal: AbortSignal): Promise<ImageBitmap> {
  const image = await createImageBitmap(await cardPhotoFile(id, signal));
  if (signal.aborted) { image.close?.(); throw new Error('photo timed out'); }
  return image;
}
