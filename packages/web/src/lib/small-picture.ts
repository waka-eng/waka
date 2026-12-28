/**
 * A PICTURE, SMALL ENOUGH FOR A LIST (seven months of use, 2026-12-28: one
 * scroll down the list fetched 28.9 MB of photographs to show them 90 points
 * wide). Made here, where the picture already is, and sent beside it; it is
 * kept on the picture's own row, so whoever may see the one may see the other
 * and both go together. Drawn afresh, so it carries nothing but what is seen.
 *
 * Null, never a failure: a picture this browser cannot open, one that is
 * small already, one with see-through parts (a JPEG has none). The list then
 * shows the picture itself. One saved before this gets its small one the first
 * time it is opened whole for a list (`older-small-pictures.ts`).
 */
const EDGE = 360, WORTH_IT = 40_000;
/** `SMALL_PICTURE_MAX` on the server. */
const MAX = 24_000;

export async function smallPicture(picture: Blob): Promise<string | null> {
  if (!picture.type.startsWith('image/') || picture.type === 'image/svg+xml' || picture.size < WORTH_IT) return null;
  let image: ImageBitmap | undefined;
  try {
    image = await createImageBitmap(picture);
    return drawSmall(image, image.width, image.height, picture.type !== 'image/jpeg');
  } catch { return null; } finally { image?.close?.(); }
}

/** The small one of a picture already open, or null where it can have none. Throws where the picture may not be read. */
export function drawSmall(image: CanvasImageSource, width: number, height: number, seeThrough = true): string | null {
  const canvas = document.createElement('canvas'), draw = canvas.getContext('2d', { willReadFrequently: true });
  if (!draw || !width || !height) return null;
  for (const [edge, quality] of [[EDGE, 0.72], [EDGE, 0.5], [240, 0.5]] as const) {
    /* A long strip is cut to its middle by the tile, so its short side counts too. */
    const by = Math.min(1, Math.max(edge / Math.max(width, height), edge / 2 / Math.min(width, height)));
    canvas.width = Math.max(1, Math.round(width * by));
    canvas.height = Math.max(1, Math.round(height * by));
    draw.imageSmoothingQuality = 'high';
    draw.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (seeThrough) {
      const { data } = draw.getImageData(0, 0, canvas.width, canvas.height);
      for (let at = 3; at < data.length; at += 4) if (data[at]! < 250) return null;
    }
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.startsWith('data:image/jpeg;base64,/9j/') && url.length <= MAX) return url;
  }
  return null;
}
